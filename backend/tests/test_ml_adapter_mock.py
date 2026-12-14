from collections.abc import Generator
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.ml.contracts import (
    CANONICAL_LABELS,
    ArtifactLoadError,
    EmptyInputError,
    ProbabilityValidationError,
    compute_review_signals,
    validate_probability_vector,
)
from app.ml.hinemo_adapter import HinEmoPredictorAdapter
from app.ml.mock_predictor import DeterministicMockPredictor
from app.ml.registry import predictor_registry


@pytest.fixture()
def ml_mock_client(
    migrated_db_url: str, tmp_path: Path
) -> Generator[TestClient, None, None]:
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
            yield tc
    finally:
        predictor_registry.set_predictor_for_testing(None)


def test_probability_validation_rules() -> None:
    valid = validate_probability_vector([0.1, 0.2, 0.6, 0.1], CANONICAL_LABELS)
    assert list(valid.keys()) == ["anger", "disgust", "joy", "sadness"]

    with pytest.raises(ProbabilityValidationError):
        validate_probability_vector([0.5, 0.5, 0.5], CANONICAL_LABELS)

    with pytest.raises(ProbabilityValidationError):
        validate_probability_vector([math.nan, 0.2, 0.6, 0.2], CANONICAL_LABELS)

    with pytest.raises(ProbabilityValidationError):
        validate_probability_vector([-0.1, 0.3, 0.6, 0.2], CANONICAL_LABELS)

    with pytest.raises(ProbabilityValidationError):
        validate_probability_vector([0.1, 0.1, 0.1, 0.1], CANONICAL_LABELS)


def test_fusion_math_and_branch_disagreement() -> None:
    mock = DeterministicMockPredictor(alpha_lexical=0.53)
    out = mock.predict_one("disagree example")
    assert out.lexical_branch is not None
    assert out.xlmr_branch is not None
    assert out.branch_disagreement is True
    assert out.review_reason is not None
    assert "branch_disagreement" in out.review_reason

    for label in CANONICAL_LABELS:
        expected = (
            0.53 * out.lexical_branch.probabilities[label]
            + 0.47 * out.xlmr_branch.probabilities[label]
        )
        assert math.isclose(out.probabilities[label], expected, rel_tol=1e-6)


def test_empty_input_rejected_and_emojis_preserved() -> None:
    mock = DeterministicMockPredictor()
    with pytest.raises(EmptyInputError):
        mock.predict_one("   ")

    # Known review signal calculation
    pred, top_p, margin, disagree, reason = compute_review_signals(
        {"anger": 0.4, "disgust": 0.35, "joy": 0.15, "sadness": 0.1},
        "anger",
        "disgust",
    )
    assert pred == "anger"
    assert math.isclose(top_p, 0.4)
    assert math.isclose(margin, 0.05)
    assert disagree is True
    assert reason == "low_probability,small_margin,branch_disagreement"


def test_missing_artifacts_error_and_503_when_not_loaded(
    migrated_db_url: str, tmp_path: Path
) -> None:
    with pytest.raises(ArtifactLoadError):
        HinEmoPredictorAdapter(model_dir=tmp_path / "does_not_exist")

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(
        database_url=migrated_db_url, ml_enabled=False
    )
    predictor_registry.set_predictor_for_testing(None)
    with TestClient(app) as tc:
        resp = tc.post("/api/v1/predict", json={"text": "hello"})
        assert resp.status_code == 503
        assert resp.json()["error"]["code"] == "ML_MODEL_NOT_READY"


def test_batch_inference_persistence_and_alignment_with_mock(
    ml_mock_client: TestClient,
) -> None:
    tc = ml_mock_client

    # Single prediction endpoint
    r_single = tc.post(
        "/api/v1/predict",
        json={"text": "Naya update mast hai 🔥😊"},
    )
    assert r_single.status_code == 200
    single_data = r_single.json()
    assert single_data["predicted_emotion"] == "joy"
    assert single_data["lexical_branch"] is not None
    assert single_data["xlmr_branch"] is not None

    # Upload & confirm dataset
    csv_bytes = (
        "text,source\n"
        "\"Sab badhiya hai 🔥\",Discord\n"
        "\"Login bug bahut irritating hai 😡\",Reddit\n"
        "\"Bahut dukh hua sunke 😔\",Discord\n"
    ).encode("utf-8")

    stage = tc.post(
        "/api/v1/datasets",
        files={"file": ("batch.csv", csv_bytes, "text/csv")},
    ).json()
    dataset_id = stage["dataset"]["id"]

    confirm = tc.post(
        f"/api/v1/datasets/{dataset_id}/confirm",
        json={"text_column": "text", "source_column": "source"},
    )
    assert confirm.status_code == 200

    # Start analysis run
    run_resp = tc.post(
        f"/api/v1/datasets/{dataset_id}/runs",
        json={"batch_size": 2},
    )
    assert run_resp.status_code == 201
    run_data = run_resp.json()
    run_id = run_data["id"]
    assert run_data["status"] == "completed"
    assert run_data["total_count"] == 3
    assert run_data["processed_count"] == 3
    assert run_data["failed_count"] == 0

    # Poll run status
    status_resp = tc.get(f"/api/v1/runs/{run_id}")
    assert status_resp.status_code == 200
    assert status_resp.json()["processed_count"] == 3

    # Fetch predictions & verify alignment
    preds_resp = tc.get(f"/api/v1/runs/{run_id}/predictions?page=1&page_size=10")
    assert preds_resp.status_code == 200
    items = preds_resp.json()["items"]
    assert len(items) == 3
    assert [it["source_row_number"] for it in items] == [2, 3, 4]
    assert items[0]["text_original"] == "Sab badhiya hai 🔥"
    assert items[0]["predicted_emotion"] == "joy"
    assert items[1]["predicted_emotion"] == "anger"
    assert items[2]["predicted_emotion"] == "sadness"
