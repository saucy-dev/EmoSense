from collections.abc import Generator
import math
from pathlib import Path
from typing import Sequence

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.main import create_app
from app.ml.contracts import CANONICAL_LABELS, MlInferenceError, PredictionOutput
from app.ml.mock_predictor import DeterministicMockPredictor
from app.ml.registry import predictor_registry
from app.models import AnalysisRun, Dataset, ModelVersion


@pytest.fixture()
def analytics_client(
    migrated_db_url: str, tmp_path: Path
) -> Generator[tuple[TestClient, str], None, None]:
    app = create_app()
    test_settings = Settings(
        database_url=migrated_db_url,
        upload_temp_dir=str(tmp_path / "staged"),
        ml_enabled=False,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    predictor_registry.set_predictor_for_testing(DeterministicMockPredictor())
    try:
        with TestClient(app) as tc:
            yield tc, migrated_db_url
    finally:
        predictor_registry.set_predictor_for_testing(None)


def _import_sample_dataset(tc: TestClient) -> str:
    csv_bytes = (
        "text,timestamp,source,topic\n"
        "\"Naya UI mast hai 🔥\",2026-12-01T10:00:00Z,Discord,UI\n"
        "\"Bug bahut irritating hai 😡\",2026-12-01T15:00:00Z,Reddit,Bugs\n"
        "\"Bahut sad lag raha hai 😔\",2026-12-03T12:00:00Z,Discord,Support\n"
        "\"disagree example with no timestamp\",,YouTube,UI\n"
        "\"Another joy message 😊\",2026-12-10T09:00:00Z,Discord,Release\n"
    ).encode("utf-8")

    stage = tc.post(
        "/api/v1/datasets",
        files={"file": ("analytics.csv", csv_bytes, "text/csv")},
        data={"name": "Analytics Dataset"},
    ).json()
    dataset_id = stage["dataset"]["id"]
    confirm = tc.post(
        f"/api/v1/datasets/{dataset_id}/confirm",
        json={
            "text_column": "text",
            "timestamp_column": "timestamp",
            "source_column": "source",
            "topic_column": "topic",
        },
    )
    assert confirm.status_code == 200
    return dataset_id


def test_summary_trends_and_filtered_predictions(
    analytics_client: tuple[TestClient, str],
) -> None:
    tc, _ = analytics_client
    dataset_id = _import_sample_dataset(tc)

    run_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/runs",
        json={"batch_size": 2, "background": False},
    )
    assert run_resp.status_code == 201
    run_id = run_resp.json()["id"]

    # 1. Summary checks
    sum_resp = tc.get(f"/api/v1/runs/{run_id}/summary")
    assert sum_resp.status_code == 200
    summary = sum_resp.json()
    assert summary["total_predictions"] == 5
    assert summary["processed_count"] == 5
    assert summary["missing_timestamp_count"] == 1
    assert summary["has_topics"] is True
    assert summary["has_sources"] is True
    assert summary["review_queue_count"] >= 1
    assert summary["branch_disagreement_count"] == 1
    assert math.isclose(summary["branch_disagreement_rate"], 0.2)
    pct_sum = sum(item["percentage"] for item in summary["distribution"])
    assert math.isclose(pct_sum, 1.0, abs_tol=1e-6)
    assert len(summary["topic_breakdown"]) == 4

    # 2. Trends (day & week) exclude missing timestamps and do not interpolate
    day_trends = tc.get(f"/api/v1/runs/{run_id}/trends?granularity=day").json()
    assert day_trends["excluded_missing_timestamps"] == 1
    assert day_trends["total_included"] == 4
    assert len(day_trends["buckets"]) == 3  # Dec 01, Dec 03, Dec 10 (no Dec 02!)

    week_trends = tc.get(f"/api/v1/runs/{run_id}/trends?granularity=week").json()
    assert week_trends["total_included"] == 4
    assert len(week_trends["buckets"]) == 2

    # 3. Filtered predictions & pagination
    p_search = tc.get(f"/api/v1/runs/{run_id}/predictions?q=mast").json()
    assert p_search["total"] == 1
    assert p_search["items"][0]["text_original"] == "Naya UI mast hai 🔥"

    p_source = tc.get(f"/api/v1/runs/{run_id}/predictions?source=Discord").json()
    assert p_source["total"] == 3

    p_review = tc.get(
        f"/api/v1/runs/{run_id}/predictions?review_status=needs_review"
    ).json()
    assert p_review["total"] >= 1

    p_page = tc.get(
        f"/api/v1/runs/{run_id}/predictions?page=2&page_size=2"
    ).json()
    assert len(p_page["items"]) == 2

    # 4. List runs for dataset
    runs_list = tc.get(f"/api/v1/datasets/{dataset_id}/runs").json()
    assert len(runs_list) == 1
    assert runs_list[0]["model_version_name"] == "mock-hinemo-test-v1"


def test_background_run_polling_and_zero_predictions_summary(
    analytics_client: tuple[TestClient, str],
) -> None:
    tc, db_url = analytics_client
    dataset_id = _import_sample_dataset(tc)

    bg_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/runs",
        json={"batch_size": 2, "background": True},
    )
    assert bg_resp.status_code == 201
    run_id = bg_resp.json()["id"]

    # TestClient executes BackgroundTasks before returning, so polling sees completed
    polled = tc.get(f"/api/v1/runs/{run_id}").json()
    assert polled["status"] == "completed"
    assert polled["processed_count"] == 5

    # Zero-predictions run summary edge case
    engine = create_engine(db_url)
    with sessionmaker(bind=engine)() as session:
        mv = session.query(ModelVersion).first()
        ds = session.query(Dataset).first()
        assert mv is not None and ds is not None
        empty_run = AnalysisRun(
            dataset_id=ds.id,
            model_version_id=mv.id,
            status="failed",
            total_count=5,
            processed_count=0,
            failed_count=5,
            error_summary="Simulated worker failure",
        )
        session.add(empty_run)
        session.commit()
        empty_run_id = str(empty_run.id)
    engine.dispose()

    empty_sum = tc.get(f"/api/v1/runs/{empty_run_id}/summary").json()
    assert empty_sum["total_predictions"] == 0
    assert empty_sum["run_status"] == "failed"
    assert empty_sum["failed_count"] == 5
    assert all(item["count"] == 0 for item in empty_sum["distribution"])


def test_partially_completed_run_preserves_counts(
    analytics_client: tuple[TestClient, str],
) -> None:
    tc, _ = analytics_client
    dataset_id = _import_sample_dataset(tc)

    class FlakyPredictor(DeterministicMockPredictor):
        def predict_batch(
            self, texts: Sequence[str], batch_size: int = 16
        ) -> list[PredictionOutput]:
            if any("disagree" in t for t in texts):
                raise MlInferenceError("Simulated chunk failure")
            return super().predict_batch(texts, batch_size=batch_size)

    predictor_registry.set_predictor_for_testing(FlakyPredictor())
    run_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/runs",
        json={"batch_size": 2, "background": False},
    )
    assert run_resp.status_code == 201
    data = run_resp.json()
    assert data["status"] == "completed"
    assert data["processed_count"] == 3
    assert data["failed_count"] == 2
    assert data["error_summary"] is not None
