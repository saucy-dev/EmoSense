from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.main import create_app
from app.models import Message


@pytest.fixture()
def import_client(
    migrated_db_url: str, tmp_path: Path
) -> Generator[tuple[TestClient, str, Path], None, None]:
    temp_upload_dir = tmp_path / "staged"
    app = create_app()
    test_settings = Settings(
        database_url=migrated_db_url,
        upload_temp_dir=str(temp_upload_dir),
        max_upload_size_bytes=4096,
        max_csv_rows=10,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    with TestClient(app) as tc:
        yield tc, migrated_db_url, temp_upload_dir


def test_full_staged_import_preserves_hinglish_emojis_and_duplicates(
    import_client: tuple[TestClient, str, Path],
) -> None:
    tc, db_url, _ = import_client
    hinglish_1 = "Naya update bahuttttt accha hai!! 🔥😊"
    hinglish_2 = "Kya bakwas bug hai yaar... 😡😡"

    csv_content = (
        "\ufeffmsg_id,body,created_at,channel,topic,author\n"
        f"ext-1,\"{hinglish_1}\",2026-12-10T10:00:00Z,Discord,UI,user_1\n"
        f"ext-2,\"{hinglish_2}\",not-a-valid-date,Reddit,Bugs,user_2\n"
        "ext-3,\"   \",2026-12-10T12:00:00Z,Discord,UI,user_3\n"
        f"ext-4,\"{hinglish_1}\",2026-12-11 09:30:00,Discord,UI,user_4\n"
    ).encode("utf-8")

    # 1. Stage upload
    stage_resp = tc.post(
        "/api/v1/datasets",
        files={"file": ("hinglish_feedback.csv", csv_content, "text/csv")},
        data={"name": "Hinglish Feedback"},
    )
    assert stage_resp.status_code == 201
    stage_data = stage_resp.json()
    dataset_id = stage_data["dataset"]["id"]
    assert stage_data["dataset"]["status"] == "staged"
    assert stage_data["detected_encoding"] == "utf-8"
    assert stage_data["total_rows"] == 4

    mapping = {
        "text_column": "body",
        "timestamp_column": "created_at",
        "source_column": "channel",
        "topic_column": "topic",
        "external_id_column": "msg_id",
        "author_pseudonym_column": "author",
    }

    # 2. Preview & validate
    preview_resp = tc.post(f"/api/v1/datasets/{dataset_id}/preview", json=mapping)
    assert preview_resp.status_code == 200
    report = preview_resp.json()["validation_report"]
    assert report["total_rows"] == 4
    assert report["valid_rows"] == 3
    assert report["skipped_rows"] == 1
    assert report["invalid_timestamp_count"] == 1
    assert report["duplicate_text_count"] == 1
    assert any("invalid timestamp" in w.lower() for w in report["warnings"])

    # 3. Confirm import
    confirm_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/confirm",
        json={**mapping, "name": "Hinglish Feedback Final"},
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["dataset"]["status"] == "imported"
    assert confirm_resp.json()["dataset"]["row_count"] == 3

    # 4. Verify persistence & exact text/row preservation
    detail_resp = tc.get(f"/api/v1/datasets/{dataset_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["message_count"] == 3
    samples = detail["sample_messages"]
    assert samples[0]["source_row_number"] == 2
    assert samples[0]["text_original"] == hinglish_1
    assert samples[1]["source_row_number"] == 3
    assert samples[1]["text_original"] == hinglish_2
    assert samples[1]["timestamp_utc"] is None  # Invalid timestamp not coerced
    assert samples[2]["source_row_number"] == 5
    assert samples[2]["text_original"] == hinglish_1  # Duplicate kept

    # 5. List datasets
    list_resp = tc.get("/api/v1/datasets")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    # 6. Delete dataset & verify cascade deletion
    del_resp = tc.delete(f"/api/v1/datasets/{dataset_id}")
    assert del_resp.status_code == 204
    assert tc.get(f"/api/v1/datasets/{dataset_id}").status_code == 404

    engine = create_engine(db_url)
    with sessionmaker(bind=engine)() as session:
        remaining = session.scalars(select(Message)).all()
        assert remaining == []
    engine.dispose()


def test_missing_message_mapping_and_malformed_rows(
    import_client: tuple[TestClient, str, Path],
) -> None:
    tc, _, _ = import_client
    csv_bytes = (
        "id;text;note\n"
        "1;\"Sab theek hai\";ok\n"
        "2\n"  # Malformed row missing mapped text column
    ).encode("utf-8")

    stage_resp = tc.post(
        "/api/v1/datasets",
        files={"file": ("semicolon.csv", csv_bytes, "text/csv")},
    )
    assert stage_resp.status_code == 201
    dataset_id = stage_resp.json()["dataset"]["id"]
    assert stage_resp.json()["detected_delimiter"] == ";"

    bad_map_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/preview",
        json={"text_column": "nonexistent_col"},
    )
    assert bad_map_resp.status_code == 400
    assert bad_map_resp.json()["error"]["code"] == "INVALID_CSV_MAPPING"

    good_map_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/preview",
        json={"text_column": "text"},
    )
    assert good_map_resp.status_code == 200
    rep = good_map_resp.json()["validation_report"]
    assert rep["valid_rows"] == 1
    assert rep["invalid_rows"] == 1


def test_upload_limits_and_invalid_files(
    import_client: tuple[TestClient, str, Path],
) -> None:
    tc, _, _ = import_client

    # Empty file
    r_empty = tc.post(
        "/api/v1/datasets",
        files={"file": ("empty.csv", b"   \n", "text/csv")},
    )
    assert r_empty.status_code == 400
    assert r_empty.json()["error"]["code"] == "EMPTY_FILE"

    # Invalid binary encoding
    r_bin = tc.post(
        "/api/v1/datasets",
        files={"file": ("bad.csv", b"col\n\x00\xff\xfe", "text/csv")},
    )
    assert r_bin.status_code == 400
    assert r_bin.json()["error"]["code"] == "INVALID_ENCODING"

    # File-size limit (> 4096 bytes)
    oversized = ("text\n" + ("a" * 5000) + "\n").encode("utf-8")
    r_size = tc.post(
        "/api/v1/datasets",
        files={"file": ("big.csv", oversized, "text/csv")},
    )
    assert r_size.status_code == 413
    assert r_size.json()["error"]["code"] == "FILE_TOO_LARGE"

    # Row-count limit (> 10 rows)
    many_rows = ("text\n" + "\n".join(f"msg {i}" for i in range(12))).encode("utf-8")
    r_rows = tc.post(
        "/api/v1/datasets",
        files={"file": ("many.csv", many_rows, "text/csv")},
    )
    assert r_rows.status_code == 400
    assert r_rows.json()["error"]["code"] == "ROW_LIMIT_EXCEEDED"
