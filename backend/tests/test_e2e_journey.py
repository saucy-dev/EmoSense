import csv
from collections.abc import Generator
import io
import os
from pathlib import Path
import time

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.ml.mock_predictor import DeterministicMockPredictor
from app.ml.registry import predictor_registry
from app.services.datasets import cleanup_expired_staged_uploads


@pytest.fixture()
def e2e_client(
    migrated_db_url: str, tmp_path: Path
) -> Generator[tuple[TestClient, Settings], None, None]:
    app = create_app()
    test_settings = Settings(
        database_url=migrated_db_url,
        upload_temp_dir=str(tmp_path / "staged"),
        model_dir=str(Path(__file__).resolve().parents[2]),
        staged_upload_ttl_seconds=60,
        ml_enabled=False,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    predictor_registry.set_predictor_for_testing(DeterministicMockPredictor())
    try:
        with TestClient(app) as tc:
            yield tc, test_settings
    finally:
        predictor_registry.set_predictor_for_testing(None)


def test_complete_end_to_end_user_journey(
    e2e_client: tuple[TestClient, Settings],
) -> None:
    tc, _ = e2e_client

    # 1. Health check
    health = tc.get("/api/v1/health").json()
    assert health["status"] == "ok"
    assert health["database"]["connected"] is True

    # 2. Import Hinglish CSV
    csv_bytes = (
        "msg,ts,src,topic\n"
        "\"Naya update kaafi smooth hai 🔥😊\",2026-12-08T10:00:00Z,Discord,UI\n"
        "\"disagree example on login bug 😡\",2026-12-09T14:00:00Z,Reddit,Auth\n"
        "\"Bahut sad lag raha hai 😔\",2026-12-10T09:00:00Z,Discord,Support\n"
    ).encode("utf-8")
    stage = tc.post(
        "/api/v1/datasets",
        files={"file": ("e2e_hinglish.csv", csv_bytes, "text/csv")},
        data={"name": "E2E Hinglish Journey"},
    )
    assert stage.status_code == 201
    dataset_id = stage.json()["dataset"]["id"]

    # 3. Preview & validate
    preview = tc.post(
        f"/api/v1/datasets/{dataset_id}/preview",
        json={
            "text_column": "msg",
            "timestamp_column": "ts",
            "source_column": "src",
            "topic_column": "topic",
        },
    )
    assert preview.status_code == 200
    assert preview.json()["validation_report"]["valid_rows"] == 3

    # 4. Confirm dataset import
    confirm = tc.post(
        f"/api/v1/datasets/{dataset_id}/confirm",
        json={
            "text_column": "msg",
            "timestamp_column": "ts",
            "source_column": "src",
            "topic_column": "topic",
        },
    )
    assert confirm.status_code == 200
    assert confirm.json()["dataset"]["status"] == "imported"

    # 5 & 6. Start analysis & poll status
    run_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/runs",
        json={"batch_size": 2, "background": True},
    )
    assert run_resp.status_code == 201
    run_id = run_resp.json()["id"]
    polled = tc.get(f"/api/v1/runs/{run_id}").json()
    assert polled["status"] == "completed"
    assert polled["processed_count"] == 3

    # 7. Overview summary
    summary = tc.get(f"/api/v1/runs/{run_id}/summary").json()
    assert summary["total_predictions"] == 3
    assert summary["has_topics"] is True

    # 8. Emotion Trends
    trends = tc.get(f"/api/v1/runs/{run_id}/trends?granularity=day").json()
    assert len(trends["buckets"]) == 3

    # 9 & 10. Search messages & inspect TF-IDF, XLM-R, fused predictions
    search = tc.get(f"/api/v1/runs/{run_id}/predictions?q=disagree").json()
    assert search["total"] == 1
    pred_id = search["items"][0]["prediction_id"]

    detail = tc.get(f"/api/v1/predictions/{pred_id}").json()
    original_emotion = detail["predicted_emotion"]
    assert detail["lexical_branch"] is not None
    assert detail["xlmr_branch"] is not None

    # 11. Correct prediction & verify original model prediction preserved
    corr = tc.post(
        f"/api/v1/predictions/{pred_id}/corrections",
        json={"corrected_emotion": "anger", "notes": "E2E human review"},
    )
    assert corr.status_code == 201
    detail_after = tc.get(f"/api/v1/predictions/{pred_id}").json()
    assert detail_after["predicted_emotion"] == original_emotion
    assert detail_after["latest_correction"]["corrected_emotion"] == "anger"

    # 12. Export filtered analysis
    exp = tc.get(f"/api/v1/runs/{run_id}/export?source=Reddit")
    assert exp.status_code == 200
    rows = list(csv.DictReader(io.StringIO(exp.content.decode("utf-8"))))
    assert len(rows) == 1
    assert rows[0]["human_corrected_emotion"] == "anger"

    # 13. Delete dataset & verify cascade cleanup
    delete_resp = tc.delete(f"/api/v1/datasets/{dataset_id}")
    assert delete_resp.status_code == 204
    assert tc.get(f"/api/v1/datasets/{dataset_id}").status_code == 404
    assert tc.get(f"/api/v1/runs/{run_id}").status_code == 404


def test_staged_upload_ttl_cleanup(tmp_path: Path) -> None:
    staging_dir = tmp_path / "staged"
    staging_dir.mkdir(parents=True, exist_ok=True)
    stale_file = staging_dir / "old_upload.csv"
    fresh_file = staging_dir / "new_upload.csv"
    stale_file.write_text("text\nold", encoding="utf-8")
    fresh_file.write_text("text\nfresh", encoding="utf-8")

    old_time = time.time() - 120
    os.utime(stale_file, (old_time, old_time))

    settings = Settings(upload_temp_dir=str(staging_dir), staged_upload_ttl_seconds=60)
    removed = cleanup_expired_staged_uploads(settings)
    assert removed == 1
    assert not stale_file.exists()
    assert fresh_file.exists()
