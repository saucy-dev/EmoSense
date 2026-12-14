from datetime import datetime, timezone

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    AnalysisRun,
    Dataset,
    HumanCorrection,
    Message,
    ModelVersion,
    Prediction,
)
from app.schemas.common import (
    CANONICAL_CLASS_ORDER,
    DatasetCreate,
    EmotionLabel,
    HumanCorrectionCreate,
    ProbabilityVector,
)


def test_probability_vector_validation() -> None:
    vec = ProbabilityVector(anger=0.1, disgust=0.05, joy=0.8, sadness=0.05)
    assert vec.joy == 0.8

    with pytest.raises(ValidationError):
        ProbabilityVector(anger=0.5, disgust=0.5, joy=0.5, sadness=0.0)

    with pytest.raises(ValidationError):
        ProbabilityVector(anger=-0.1, disgust=0.1, joy=0.9, sadness=0.1)


def test_schema_validation_rejects_invalid_inputs() -> None:
    with pytest.raises(ValidationError):
        DatasetCreate(name="", original_filename="data.csv", row_count=10)

    with pytest.raises(ValidationError):
        HumanCorrectionCreate(corrected_emotion="excited")  # type: ignore[arg-type]


def test_orm_persistence_relationships_and_preserves_original_text(
    db_session: Session,
) -> None:
    original_hinglish = "Naya update bahut badhiya hai! 🔥😊"

    dataset = Dataset(
        name="December Community Export",
        original_filename="community.csv",
        row_count=1,
        status="uploaded",
        metadata_schema={"text_column": "message"},
    )
    model_version = ModelVersion(
        name="hinemo-fusion-v1",
        artifact_checksum="sha256-placeholder",
        class_order=CANONICAL_CLASS_ORDER,
        fusion_tfidf_weight=0.53,
        fusion_xlmr_weight=0.47,
        preprocessing_version="raw-utf8-v1",
        metadata_json={"base_transformer": "FacebookAI/xlm-roberta-base"},
    )
    db_session.add_all([dataset, model_version])
    db_session.flush()

    message = Message(
        dataset_id=dataset.id,
        source_row_number=2,
        external_message_id="msg-1001",
        text_original=original_hinglish,
        timestamp_utc=datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc),
        source="Discord",
        topic="Release",
        author_pseudonym="member_42",
    )
    run = AnalysisRun(
        dataset_id=dataset.id,
        model_version_id=model_version.id,
        status="completed",
        total_count=1,
        processed_count=1,
        skipped_count=0,
        failed_count=0,
    )
    db_session.add_all([message, run])
    db_session.flush()

    prediction = Prediction(
        run_id=run.id,
        message_id=message.id,
        predicted_emotion=EmotionLabel.JOY.value,
        anger_probability=0.02,
        disgust_probability=0.01,
        joy_probability=0.91,
        sadness_probability=0.06,
        tfidf_label=EmotionLabel.JOY.value,
        tfidf_probabilities={"anger": 0.03, "disgust": 0.01, "joy": 0.9, "sadness": 0.06},
        xlmr_label=EmotionLabel.JOY.value,
        xlmr_probabilities={"anger": 0.01, "disgust": 0.01, "joy": 0.92, "sadness": 0.06},
        top_probability=0.91,
        top_two_margin=0.85,
        review_reason=None,
    )
    db_session.add(prediction)
    db_session.flush()

    correction = HumanCorrection(
        prediction_id=prediction.id,
        corrected_emotion=EmotionLabel.SADNESS.value,
        reviewer_id="mod_1",
        notes="Testing separate correction storage",
    )
    db_session.add(correction)
    db_session.commit()

    persisted_msg = db_session.get(Message, message.id)
    assert persisted_msg is not None
    assert persisted_msg.text_original == original_hinglish

    persisted_pred = db_session.get(Prediction, prediction.id)
    assert persisted_pred is not None
    # Human correction must not overwrite the original model prediction
    assert persisted_pred.predicted_emotion == EmotionLabel.JOY.value
    assert len(persisted_pred.corrections) == 1
    assert persisted_pred.corrections[0].corrected_emotion == EmotionLabel.SADNESS.value


def test_unique_prediction_per_run_and_message(db_session: Session) -> None:
    dataset = Dataset(name="DS", original_filename="a.csv", row_count=1)
    mv = ModelVersion(
        name="hinemo-v1-test",
        artifact_checksum="abc",
        class_order=CANONICAL_CLASS_ORDER,
        fusion_tfidf_weight=0.53,
        fusion_xlmr_weight=0.47,
        preprocessing_version="v1",
    )
    db_session.add_all([dataset, mv])
    db_session.flush()

    msg = Message(dataset_id=dataset.id, source_row_number=1, text_original="test")
    run = AnalysisRun(dataset_id=dataset.id, model_version_id=mv.id, status="running")
    db_session.add_all([msg, run])
    db_session.flush()

    p1 = Prediction(
        run_id=run.id,
        message_id=msg.id,
        predicted_emotion="joy",
        anger_probability=0.1,
        disgust_probability=0.1,
        joy_probability=0.7,
        sadness_probability=0.1,
        top_probability=0.7,
        top_two_margin=0.6,
    )
    p2 = Prediction(
        run_id=run.id,
        message_id=msg.id,
        predicted_emotion="joy",
        anger_probability=0.1,
        disgust_probability=0.1,
        joy_probability=0.7,
        sadness_probability=0.1,
        top_probability=0.7,
        top_two_margin=0.6,
    )
    db_session.add(p1)
    db_session.flush()
    db_session.add(p2)

    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()
