from datetime import datetime, timezone
import logging
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.db.session import get_session_factory
from app.ml.contracts import (
    CANONICAL_LABELS,
    EmotionPredictor,
    EmptyInputError,
    MlInferenceError,
    PredictionOutput,
)
from app.models import (
    AnalysisRun,
    Dataset,
    HumanCorrection,
    Message,
    ModelVersion,
    Prediction,
)
from app.schemas.common import EmotionLabel, HumanCorrectionRead, ProbabilityVector
from app.schemas.inference import (
    AnalysisRunRead,
    BranchPredictionRead,
    PaginatedPredictionsResponse,
    PredictResponse,
    PredictionItemRead,
)

logger = logging.getLogger(__name__)


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _to_predict_response(output: PredictionOutput) -> PredictResponse:
    return PredictResponse(
        predicted_emotion=EmotionLabel(output.predicted_emotion),
        probabilities=ProbabilityVector(**output.probabilities),
        lexical_branch=(
            BranchPredictionRead(
                predicted_emotion=EmotionLabel(output.lexical_branch.predicted_emotion),
                probabilities=ProbabilityVector(**output.lexical_branch.probabilities),
            )
            if output.lexical_branch
            else None
        ),
        xlmr_branch=(
            BranchPredictionRead(
                predicted_emotion=EmotionLabel(output.xlmr_branch.predicted_emotion),
                probabilities=ProbabilityVector(**output.xlmr_branch.probabilities),
            )
            if output.xlmr_branch
            else None
        ),
        top_probability=output.top_probability,
        top_two_margin=output.top_two_margin,
        branch_disagreement=output.branch_disagreement,
        review_reason=output.review_reason,
        model_version=output.model_version,
        inference_timestamp=output.inference_timestamp,
    )


def predict_single_message(text: str, predictor: EmotionPredictor) -> PredictResponse:
    try:
        output = predictor.predict_one(text)
    except EmptyInputError as exc:
        raise AppError("EMPTY_MESSAGE_TEXT", str(exc), 400) from exc
    except MlInferenceError as exc:
        raise AppError("INFERENCE_ERROR", str(exc), 500) from exc
    return _to_predict_response(output)


def ensure_model_version(
    db: Session, settings: Settings, predictor: EmotionPredictor
) -> ModelVersion:
    existing = db.scalar(
        select(ModelVersion).where(ModelVersion.name == predictor.model_version)
    )
    if existing is not None:
        return existing

    mv = ModelVersion(
        name=predictor.model_version,
        artifact_checksum="hinemo-exported-artifacts",
        class_order=list(CANONICAL_LABELS),
        fusion_tfidf_weight=settings.fusion_alpha_lexical,
        fusion_xlmr_weight=1.0 - settings.fusion_alpha_lexical,
        preprocessing_version="raw-utf8-preserved-v1",
        metadata_json={"device": predictor.device_name},
    )
    db.add(mv)
    db.flush()
    return mv


def _serialize_run(run: AnalysisRun, model_version_name: str | None) -> AnalysisRunRead:
    data = AnalysisRunRead.model_validate(run)
    data.model_version_name = model_version_name
    return data


def create_pending_run(
    db: Session,
    settings: Settings,
    dataset_id: UUID,
    predictor: EmotionPredictor,
) -> tuple[AnalysisRun, str]:
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)
    if dataset.status != "imported":
        raise AppError(
            "DATASET_NOT_IMPORTED",
            "Dataset must be confirmed and imported before running emotion analysis.",
            409,
        )

    total_messages = int(
        db.scalar(
            select(func.count(Message.id)).where(Message.dataset_id == dataset_id)
        )
        or 0
    )
    if total_messages == 0:
        raise AppError(
            "DATASET_EMPTY",
            "Dataset contains no messages to analyze.",
            400,
        )

    mv = ensure_model_version(db, settings, predictor)
    run = AnalysisRun(
        dataset_id=dataset.id,
        model_version_id=mv.id,
        status="running",
        total_count=total_messages,
        processed_count=0,
        skipped_count=0,
        failed_count=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run, mv.name


def process_run_chunks(
    db: Session,
    run_id: UUID,
    predictor: EmotionPredictor,
    batch_size: int = 16,
) -> AnalysisRun:
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise AppError("RUN_NOT_FOUND", "Analysis run not found.", 404)

    messages = list(
        db.scalars(
            select(Message)
            .where(Message.dataset_id == run.dataset_id)
            .order_by(Message.source_row_number.asc())
        ).all()
    )

    valid_messages: list[Message] = []
    skipped_count = 0
    for msg in messages:
        if not msg.text_original or msg.text_original.strip() == "":
            skipped_count += 1
        else:
            valid_messages.append(msg)

    run.skipped_count = skipped_count
    db.commit()

    processed_count = 0
    failed_count = 0
    error_notes: list[str] = []

    for start in range(0, len(valid_messages), batch_size):
        chunk_msgs = valid_messages[start : start + batch_size]
        chunk_texts = [m.text_original for m in chunk_msgs]
        try:
            outputs = predictor.predict_batch(chunk_texts, batch_size=batch_size)
        except MlInferenceError as exc:
            failed_count += len(chunk_msgs)
            error_notes.append(f"Chunk {start}: {exc}")
            run.failed_count = failed_count
            db.commit()
            continue

        if len(outputs) != len(chunk_msgs):
            failed_count += len(chunk_msgs)
            error_notes.append(f"Chunk {start}: output alignment mismatch.")
            run.failed_count = failed_count
            db.commit()
            continue

        for msg, out in zip(chunk_msgs, outputs, strict=True):
            prediction = Prediction(
                run_id=run.id,
                message_id=msg.id,
                predicted_emotion=out.predicted_emotion,
                anger_probability=out.probabilities["anger"],
                disgust_probability=out.probabilities["disgust"],
                joy_probability=out.probabilities["joy"],
                sadness_probability=out.probabilities["sadness"],
                tfidf_label=(
                    out.lexical_branch.predicted_emotion
                    if out.lexical_branch
                    else None
                ),
                tfidf_probabilities=(
                    out.lexical_branch.probabilities if out.lexical_branch else None
                ),
                xlmr_label=(
                    out.xlmr_branch.predicted_emotion if out.xlmr_branch else None
                ),
                xlmr_probabilities=(
                    out.xlmr_branch.probabilities if out.xlmr_branch else None
                ),
                top_probability=out.top_probability,
                top_two_margin=out.top_two_margin,
                review_reason=out.review_reason,
            )
            db.add(prediction)
            processed_count += 1

        run.processed_count = processed_count
        db.commit()

    run.processed_count = processed_count
    run.skipped_count = skipped_count
    run.failed_count = failed_count
    run.completed_at = datetime.now(timezone.utc)
    if processed_count == 0 and failed_count > 0:
        run.status = "failed"
    else:
        run.status = "completed"
    run.error_summary = "; ".join(error_notes[:5]) if error_notes else None

    db.commit()
    db.refresh(run)

    logger.info(
        "Completed analysis run",
        extra={
            "extra_data": {
                "run_id": str(run.id),
                "dataset_id": str(run.dataset_id),
                "status": run.status,
                "processed": processed_count,
                "skipped": skipped_count,
                "failed": failed_count,
            }
        },
    )
    return run


def run_background_analysis_task(
    database_url: str,
    run_id: UUID,
    predictor: EmotionPredictor,
    batch_size: int,
) -> None:
    factory = get_session_factory(database_url)
    db = factory()
    try:
        process_run_chunks(db, run_id, predictor, batch_size=batch_size)
    except Exception as exc:
        logger.exception(
            "Background analysis run failed",
            extra={"extra_data": {"run_id": str(run_id), "error": type(exc).__name__}},
        )
        run = db.get(AnalysisRun, run_id)
        if run is not None and run.status == "running":
            run.status = "failed"
            run.completed_at = datetime.now(timezone.utc)
            run.error_summary = "Unexpected error during background inference."
            db.commit()
    finally:
        db.close()


def execute_analysis_run(
    db: Session,
    settings: Settings,
    dataset_id: UUID,
    predictor: EmotionPredictor,
    batch_size: int = 16,
) -> AnalysisRunRead:
    run, mv_name = create_pending_run(db, settings, dataset_id, predictor)
    completed = process_run_chunks(db, run.id, predictor, batch_size=batch_size)
    return _serialize_run(completed, mv_name)


def list_dataset_runs(db: Session, dataset_id: UUID) -> list[AnalysisRunRead]:
    dataset = db.get(Dataset, dataset_id)
    if dataset is None or dataset.deleted_at is not None:
        raise AppError("DATASET_NOT_FOUND", "Dataset not found.", 404)

    stmt = (
        select(AnalysisRun, ModelVersion.name)
        .join(ModelVersion, AnalysisRun.model_version_id == ModelVersion.id)
        .where(AnalysisRun.dataset_id == dataset_id)
        .order_by(AnalysisRun.started_at.desc())
    )
    rows = db.execute(stmt).all()
    return [_serialize_run(run, mv_name) for run, mv_name in rows]


def get_analysis_run(db: Session, run_id: UUID) -> AnalysisRunRead:
    row = db.execute(
        select(AnalysisRun, ModelVersion.name)
        .join(ModelVersion, AnalysisRun.model_version_id == ModelVersion.id)
        .where(AnalysisRun.id == run_id)
    ).first()
    if row is None:
        raise AppError("RUN_NOT_FOUND", "Analysis run not found.", 404)
    run, mv_name = row
    return _serialize_run(run, mv_name)


def _build_prediction_filters(
    emotion: EmotionLabel | None = None,
    q: str | None = None,
    source: str | None = None,
    topic: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    review_status: str | None = None,
    review_reason: str | None = None,
    corrected_emotion: EmotionLabel | None = None,
) -> list:
    filters = []
    if emotion is not None:
        filters.append(Prediction.predicted_emotion == emotion.value)
    if q and q.strip():
        filters.append(Message.text_original.ilike(f"%{q.strip()}%"))
    if source and source.strip():
        filters.append(Message.source == source.strip())
    if topic and topic.strip():
        filters.append(Message.topic == topic.strip())
    if date_from is not None:
        filters.append(Message.timestamp_utc >= _ensure_utc(date_from))
    if date_to is not None:
        filters.append(Message.timestamp_utc <= _ensure_utc(date_to))
    if review_reason and review_reason.strip():
        filters.append(Prediction.review_reason.ilike(f"%{review_reason.strip()}%"))

    corrected_exists = (
        select(HumanCorrection.id)
        .where(HumanCorrection.prediction_id == Prediction.id)
        .exists()
    )
    if review_status == "needs_review":
        filters.append(Prediction.review_reason.is_not(None))
        filters.append(~corrected_exists)
    elif review_status == "corrected":
        filters.append(corrected_exists)
    elif review_status == "unflagged":
        filters.append(Prediction.review_reason.is_(None))

    if corrected_emotion is not None:
        filters.append(
            select(HumanCorrection.id)
            .where(
                HumanCorrection.prediction_id == Prediction.id,
                HumanCorrection.corrected_emotion == corrected_emotion.value,
            )
            .exists()
        )
    return filters


def list_run_predictions(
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
    sort_by: str = "row",
    page: int = 1,
    page_size: int = 25,
) -> PaginatedPredictionsResponse:
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise AppError("RUN_NOT_FOUND", "Analysis run not found.", 404)

    base_stmt = (
        select(Prediction, Message)
        .join(Message, Prediction.message_id == Message.id)
        .where(Prediction.run_id == run_id)
    )
    count_stmt = (
        select(func.count(Prediction.id))
        .join(Message, Prediction.message_id == Message.id)
        .where(Prediction.run_id == run_id)
    )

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

    if filters:
        base_stmt = base_stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    order_clause = Message.source_row_number.asc()
    if sort_by == "top_probability_asc":
        order_clause = Prediction.top_probability.asc()
    elif sort_by == "top_probability_desc":
        order_clause = Prediction.top_probability.desc()
    elif sort_by == "review_reason":
        order_clause = Prediction.review_reason.asc()

    total = int(db.scalar(count_stmt) or 0)
    offset = (page - 1) * page_size
    rows = db.execute(
        base_stmt.order_by(order_clause, Message.source_row_number.asc())
        .offset(offset)
        .limit(page_size)
    ).all()

    pred_ids = [pred.id for pred, _ in rows]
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

    items: list[PredictionItemRead] = []
    for pred, msg in rows:
        corr = latest_corrections.get(pred.id)
        items.append(
            PredictionItemRead(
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
                latest_correction=(
                    HumanCorrectionRead.model_validate(corr) if corr else None
                ),
                created_at=pred.created_at,
            )
        )

    return PaginatedPredictionsResponse(
        run_id=run_id,
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )
