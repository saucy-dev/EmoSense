from collections.abc import Iterator
import csv
from datetime import datetime
import io
import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    AnalysisRun,
    HumanCorrection,
    Message,
    ModelVersion,
    Prediction,
)
from app.schemas.common import (
    EmotionLabel,
    HumanCorrectionCreate,
    HumanCorrectionRead,
    ProbabilityVector,
)
from app.schemas.inference import BranchPredictionRead, PredictionDetailResponse
from app.services.inference import _build_prediction_filters

logger = logging.getLogger(__name__)


def create_human_correction(
    db: Session,
    prediction_id: UUID,
    payload: HumanCorrectionCreate,
) -> HumanCorrectionRead:
    """
    Persist a human correction separately from the original model prediction.
    Duplicate policy: reject identical consecutive (corrected_emotion, notes)
    submissions on the same prediction with 409 DUPLICATE_CORRECTION.
    """
    prediction = db.get(Prediction, prediction_id)
    if prediction is None:
        raise AppError("PREDICTION_NOT_FOUND", "Prediction not found.", 404)

    clean_notes = payload.notes.strip() if payload.notes and payload.notes.strip() else None
    clean_reviewer = (
        payload.reviewer_id.strip()
        if payload.reviewer_id and payload.reviewer_id.strip()
        else None
    )

    latest = db.scalar(
        select(HumanCorrection)
        .where(HumanCorrection.prediction_id == prediction_id)
        .order_by(HumanCorrection.created_at.desc())
        .limit(1)
    )
    if (
        latest is not None
        and latest.corrected_emotion == payload.corrected_emotion.value
        and (latest.notes or None) == clean_notes
    ):
        raise AppError(
            "DUPLICATE_CORRECTION",
            "An identical correction has already been recorded for this prediction.",
            409,
        )

    correction = HumanCorrection(
        prediction_id=prediction_id,
        corrected_emotion=payload.corrected_emotion.value,
        reviewer_id=clean_reviewer,
        notes=clean_notes,
    )
    db.add(correction)
    db.commit()
    db.refresh(correction)

    logger.info(
        "Recorded human correction",
        extra={
            "extra_data": {
                "prediction_id": str(prediction_id),
                "correction_id": str(correction.id),
                "corrected_emotion": correction.corrected_emotion,
            }
        },
    )
    return HumanCorrectionRead.model_validate(correction)


def get_prediction_detail(db: Session, prediction_id: UUID) -> PredictionDetailResponse:
    row = db.execute(
        select(Prediction, Message, ModelVersion.name)
        .join(Message, Prediction.message_id == Message.id)
        .join(AnalysisRun, Prediction.run_id == AnalysisRun.id)
        .join(ModelVersion, AnalysisRun.model_version_id == ModelVersion.id)
        .where(Prediction.id == prediction_id)
    ).first()
    if row is None:
        raise AppError("PREDICTION_NOT_FOUND", "Prediction not found.", 404)

    pred, msg, mv_name = row
    corrections = list(
        db.scalars(
            select(HumanCorrection)
            .where(HumanCorrection.prediction_id == prediction_id)
            .order_by(HumanCorrection.created_at.desc())
        ).all()
    )
    correction_reads = [HumanCorrectionRead.model_validate(c) for c in corrections]

    return PredictionDetailResponse(
        prediction_id=pred.id,
        message_id=msg.id,
        source_row_number=msg.source_row_number,
        text_original=msg.text_original,
        timestamp_utc=msg.timestamp_utc,
        source=msg.source,
        topic=msg.topic,
        predicted_emotion=EmotionLabel(pred.predicted_emotion),
        probabilities=ProbabilityVector(
            anger=pred.anger_probability,
            disgust=pred.disgust_probability,
            joy=pred.joy_probability,
            sadness=pred.sadness_probability,
        ),
        lexical_branch=(
            BranchPredictionRead(
                predicted_emotion=EmotionLabel(pred.tfidf_label),
                probabilities=ProbabilityVector(**pred.tfidf_probabilities),
            )
            if pred.tfidf_label and pred.tfidf_probabilities
            else None
        ),
        xlmr_branch=(
            BranchPredictionRead(
                predicted_emotion=EmotionLabel(pred.xlmr_label),
                probabilities=ProbabilityVector(**pred.xlmr_probabilities),
            )
            if pred.xlmr_label and pred.xlmr_probabilities
            else None
        ),
        top_probability=pred.top_probability,
        top_two_margin=pred.top_two_margin,
        review_reason=pred.review_reason,
        latest_correction=correction_reads[0] if correction_reads else None,
        created_at=pred.created_at,
        model_version_name=mv_name,
        corrections=correction_reads,
    )


def stream_filtered_run_csv(
    db: Session,
    run_id: UUID,
    emotion: EmotionLabel | None = None,
    q: str | None = None,
    source: str | None = None,
    topic: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    review_status: str | None = None,
    review_reason: str | None = None,
    corrected_emotion: EmotionLabel | None = None,
    batch_size: int = 500,
) -> Iterator[bytes]:
    """Stream filtered predictions as UTF-8 CSV chunks without buffering the entire export."""
    run_row = db.execute(
        select(AnalysisRun, ModelVersion.name)
        .join(ModelVersion, AnalysisRun.model_version_id == ModelVersion.id)
        .where(AnalysisRun.id == run_id)
    ).first()
    if run_row is None:
        raise AppError("RUN_NOT_FOUND", "Analysis run not found.", 404)
    _, mv_name = run_row

    filters = _build_prediction_filters(
        emotion=emotion,
        q=q,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
        review_status=review_status,
        review_reason=review_reason,
        corrected_emotion=corrected_emotion,
    )

    stmt = (
        select(Prediction, Message)
        .join(Message, Prediction.message_id == Message.id)
        .where(Prediction.run_id == run_id, *filters)
        .order_by(Message.source_row_number.asc())
    )

    def _generate() -> Iterator[bytes]:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "source_row_number",
                "external_message_id",
                "author_pseudonym",
                "timestamp_utc",
                "source",
                "topic",
                "text_original",
                "predicted_emotion",
                "top_probability",
                "top_two_margin",
                "prob_anger",
                "prob_disgust",
                "prob_joy",
                "prob_sadness",
                "tfidf_label",
                "tfidf_prob_anger",
                "tfidf_prob_disgust",
                "tfidf_prob_joy",
                "tfidf_prob_sadness",
                "xlmr_label",
                "xlmr_prob_anger",
                "xlmr_prob_disgust",
                "xlmr_prob_joy",
                "xlmr_prob_sadness",
                "review_reason",
                "human_corrected_emotion",
                "human_correction_notes",
                "human_corrected_at",
                "model_version",
            ]
        )
        yield buf.getvalue().encode("utf-8")
        buf.seek(0)
        buf.truncate(0)

        result_stream = db.execute(stmt).yield_per(batch_size)
        for partition in result_stream.partitions(batch_size):
            pred_ids = [pred.id for pred, _ in partition]
            latest_corrections: dict[UUID, HumanCorrection] = {}
            if pred_ids:
                corr_rows = db.scalars(
                    select(HumanCorrection)
                    .where(HumanCorrection.prediction_id.in_(pred_ids))
                    .order_by(HumanCorrection.created_at.desc())
                ).all()
                for c in corr_rows:
                    if c.prediction_id not in latest_corrections:
                        latest_corrections[c.prediction_id] = c

            for pred, msg in partition:
                corr = latest_corrections.get(pred.id)
                lex_p = pred.tfidf_probabilities or {}
                xlmr_p = pred.xlmr_probabilities or {}
                writer.writerow(
                    [
                        msg.source_row_number,
                        msg.external_message_id or "",
                        msg.author_pseudonym or "",
                        msg.timestamp_utc.isoformat() if msg.timestamp_utc else "",
                        msg.source or "",
                        msg.topic or "",
                        msg.text_original,
                        pred.predicted_emotion,
                        f"{pred.top_probability:.6f}",
                        f"{pred.top_two_margin:.6f}",
                        f"{pred.anger_probability:.6f}",
                        f"{pred.disgust_probability:.6f}",
                        f"{pred.joy_probability:.6f}",
                        f"{pred.sadness_probability:.6f}",
                        pred.tfidf_label or "",
                        f"{lex_p['anger']:.6f}" if "anger" in lex_p else "",
                        f"{lex_p['disgust']:.6f}" if "disgust" in lex_p else "",
                        f"{lex_p['joy']:.6f}" if "joy" in lex_p else "",
                        f"{lex_p['sadness']:.6f}" if "sadness" in lex_p else "",
                        pred.xlmr_label or "",
                        f"{xlmr_p['anger']:.6f}" if "anger" in xlmr_p else "",
                        f"{xlmr_p['disgust']:.6f}" if "disgust" in xlmr_p else "",
                        f"{xlmr_p['joy']:.6f}" if "joy" in xlmr_p else "",
                        f"{xlmr_p['sadness']:.6f}" if "sadness" in xlmr_p else "",
                        pred.review_reason or "",
                        corr.corrected_emotion if corr else "",
                        corr.notes or "" if corr else "",
                        corr.created_at.isoformat() if corr else "",
                        mv_name,
                    ]
                )
            yield buf.getvalue().encode("utf-8")
            buf.seek(0)
            buf.truncate(0)

    return _generate()
