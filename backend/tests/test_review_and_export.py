import csv
from collections.abc import Generator
import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.ml.mock_predictor import DeterministicMockPredictor
from app.ml.registry import predictor_registry


@pytest.fixture()
def review_client(
    migrated_db_url: str, tmp_path: Path
) -> Generator[TestClient, None, None]:
    app = create_app()
    test_settings = Settings(
        database_url=migrated_db_url,
        upload_temp_dir=str(tmp_path / "staged"),
        model_dir=str(Path(__file__).resolve().parents[2]),
        ml_enabled=False,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    predictor_registry.set_predictor_for_testing(DeterministicMockPredictor())
    try:
        with TestClient(app) as tc:
            yield tc
    finally:
        predictor_registry.set_predictor_for_testing(None)


def _seed_run(tc: TestClient) -> str:
    csv_bytes = (
        "text,timestamp,source,topic\n"
        "\"Sab badhiya hai, mast update! 🔥😊\",2026-12-08T10:00:00Z,Discord,UI\n"
        "\"disagree example with comma, and quotes\",2026-12-09T12:00:00Z,Reddit,Bugs\n"
        "\"Bahut sad lag raha hai 😔\",2026-12-10T14:00:00Z,Discord,Support\n"
    ).encode("utf-8")

    stage = tc.post(
        "/api/v1/datasets",
        files={"file": ("review.csv", csv_bytes, "text/csv")},
        data={"name": "Review Test Dataset"},
    ).json()
    ds_id = stage["dataset"]["id"]
    tc.post(
        f"/api/v1/datasets/{ds_id}/confirm",
        json={
            "text_column": "text",
            "timestamp_column": "timestamp",
            "source_column": "source",
            "topic_column": "topic",
        },
    ).raise_for_status()
    run = tc.post(
        f"/api/v1/datasets/{ds_id}/runs",
        json={"batch_size": 4, "background": False},
    ).json()
    return run["id"]


def test_human_correction_lifecycle_and_preservation(review_client: TestClient) -> None:
    tc = review_client
    run_id = _seed_run(tc)

    preds = tc.get(f"/api/v1/runs/{run_id}/predictions").json()["items"]
    target = preds[1]  # disagree example
    pred_id = target["prediction_id"]
    original_emotion = target["predicted_emotion"]

    # Reject invalid emotion
    bad_resp = tc.post(
        f"/api/v1/predictions/{pred_id}/corrections",
        json={"corrected_emotion": "excited"},
    )
    assert bad_resp.status_code == 422

    # Create correction
    corr_resp = tc.post(
        f"/api/v1/predictions/{pred_id}/corrections",
        json={
            "corrected_emotion": "disgust",
            "reviewer_id": "mod_1",
            "notes": "Branch disagreement resolved by reviewer.",
        },
    )
    assert corr_resp.status_code == 201
    corr_data = corr_resp.json()
    assert corr_data["corrected_emotion"] == "disgust"
    assert corr_data["reviewer_id"] == "mod_1"

    # Duplicate identical submission rejected (409)
    dup_resp = tc.post(
        f"/api/v1/predictions/{pred_id}/corrections",
        json={
            "corrected_emotion": "disgust",
            "reviewer_id": "mod_1",
            "notes": "Branch disagreement resolved by reviewer.",
        },
    )
    assert dup_resp.status_code == 409
    assert dup_resp.json()["error"]["code"] == "DUPLICATE_CORRECTION"

    # Retrieve prediction detail & verify original model prediction preserved
    detail = tc.get(f"/api/v1/predictions/{pred_id}").json()
    assert detail["predicted_emotion"] == original_emotion
    assert detail["latest_correction"]["corrected_emotion"] == "disgust"
    assert len(detail["corrections"]) == 1

    # Filter by review_status=corrected & corrected_emotion=disgust
    corrected_list = tc.get(
        f"/api/v1/runs/{run_id}/predictions?review_status=corrected&corrected_emotion=disgust"
    ).json()
    assert corrected_list["total"] == 1
    assert corrected_list["items"][0]["prediction_id"] == pred_id


def test_review_sorting_and_model_info_provenance(review_client: TestClient) -> None:
    tc = review_client
    run_id = _seed_run(tc)

    sorted_asc = tc.get(
        f"/api/v1/runs/{run_id}/predictions?sort_by=top_probability_asc"
    ).json()["items"]
    probs = [item["top_probability"] for item in sorted_asc]
    assert probs == sorted(probs)

    info = tc.get("/api/v1/model/info").json()
    assert info["reported_metrics"]["test"]["Fusion"]["macro_f1"] == pytest.approx(
        0.7636459476571149
    )
    assert info["paper_reported_metrics"]["test"]["Fusion"]["macro_f1"] == pytest.approx(
        0.7896
    )
    assert info["provenance"]["data_rows"]["train"] == 32321


def test_csv_export_filters_escaping_and_emoji_preservation(
    review_client: TestClient,
) -> None:
    tc = review_client
    run_id = _seed_run(tc)

    preds = tc.get(f"/api/v1/runs/{run_id}/predictions").json()["items"]
    disagree_id = preds[1]["prediction_id"]
    tc.post(
        f"/api/v1/predictions/{disagree_id}/corrections",
        json={"corrected_emotion": "anger", "notes": "Confirmed anger"},
    ).raise_for_status()

    # Export all
    export_all = tc.get(f"/api/v1/runs/{run_id}/export")
    assert export_all.status_code == 200
    assert "text/csv" in export_all.headers["content-type"]

    reader = list(csv.DictReader(io.StringIO(export_all.content.decode("utf-8"))))
    assert len(reader) == 3
    assert reader[0]["text_original"] == "Sab badhiya hai, mast update! 🔥😊"
    assert reader[1]["text_original"] == "disagree example with comma, and quotes"
    assert reader[1]["human_corrected_emotion"] == "anger"
    assert reader[1]["tfidf_label"] != ""
    assert reader[1]["xlmr_label"] != ""

    # Export with source filter
    export_reddit = tc.get(f"/api/v1/runs/{run_id}/export?source=Reddit")
    reddit_rows = list(
        csv.DictReader(io.StringIO(export_reddit.content.decode("utf-8")))
    )
    assert len(reddit_rows) == 1
    assert reddit_rows[0]["source"] == "Reddit"
