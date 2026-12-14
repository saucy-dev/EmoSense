from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.session import get_db
from app.ml.contracts import EmotionPredictor
from app.ml.registry import predictor_registry
from app.schemas.analytics import RunSummaryResponse, RunTrendsResponse
from app.schemas.common import (
    EmotionLabel,
    HumanCorrectionCreate,
    HumanCorrectionRead,
)
from app.schemas.inference import (
    AnalysisRunCreate,
    AnalysisRunRead,
    PaginatedPredictionsResponse,
    PredictRequest,
    PredictResponse,
    PredictionDetailResponse,
)
from app.services.analytics import compute_run_summary, compute_run_trends
from app.services.inference import (
    create_pending_run,
    execute_analysis_run,
    get_analysis_run,
    list_dataset_runs,
    list_run_predictions,
    predict_single_message,
    run_background_analysis_task,
)
from app.services.review_export import (
    create_human_correction,
    get_prediction_detail,
    stream_filtered_run_csv,
)

router = APIRouter(tags=["inference"])


def require_predictor() -> EmotionPredictor:
    predictor = predictor_registry.get_predictor()
    if predictor is None or not predictor.is_ready:
        raise AppError(
            "ML_MODEL_NOT_READY",
            predictor_registry.detail,
            503,
        )
    return predictor


@router.post("/predict", response_model=PredictResponse)
def predict_endpoint(
    payload: PredictRequest,
    predictor: EmotionPredictor = Depends(require_predictor),
) -> PredictResponse:
    """Run single-message Hinglish emotion inference using the loaded model."""
    return predict_single_message(payload.text, predictor)


@router.get("/datasets/{dataset_id}/runs", response_model=list[AnalysisRunRead])
def list_dataset_runs_endpoint(
    dataset_id: UUID,
    db: Session = Depends(get_db),
) -> list[AnalysisRunRead]:
    """List all analysis runs for a dataset ordered newest first."""
    return list_dataset_runs(db, dataset_id)


@router.post(
    "/datasets/{dataset_id}/runs",
    response_model=AnalysisRunRead,
    status_code=status.HTTP_201_CREATED,
)
def start_analysis_run_endpoint(
    dataset_id: UUID,
    background_tasks: BackgroundTasks,
    payload: AnalysisRunCreate = AnalysisRunCreate(),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    predictor: EmotionPredictor = Depends(require_predictor),
) -> AnalysisRunRead:
    """Start batch emotion inference for an imported dataset."""
    if payload.background:
        run, mv_name = create_pending_run(db, settings, dataset_id, predictor)
        background_tasks.add_task(
            run_background_analysis_task,
            settings.database_url,
            run.id,
            predictor,
            payload.batch_size,
        )
        res = AnalysisRunRead.model_validate(run)
        res.model_version_name = mv_name
        return res

    return execute_analysis_run(
        db=db,
        settings=settings,
        dataset_id=dataset_id,
        predictor=predictor,
        batch_size=payload.batch_size,
    )


@router.get("/runs/{run_id}", response_model=AnalysisRunRead)
def get_run_endpoint(
    run_id: UUID,
    db: Session = Depends(get_db),
) -> AnalysisRunRead:
    """Retrieve analysis run progress and summary counts."""
    return get_analysis_run(db, run_id)


@router.get("/runs/{run_id}/summary", response_model=RunSummaryResponse)
def get_run_summary_endpoint(
    run_id: UUID,
    emotion: EmotionLabel | None = Query(default=None),
    source: str | None = Query(default=None),
    topic: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
) -> RunSummaryResponse:
    """Return aggregate emotion counts, shares, review queue counts, and topic metadata."""
    return compute_run_summary(
        db=db,
        run_id=run_id,
        emotion=emotion,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/runs/{run_id}/trends", response_model=RunTrendsResponse)
def get_run_trends_endpoint(
    run_id: UUID,
    granularity: Literal["day", "week", "month"] = Query(default="day"),
    emotion: EmotionLabel | None = Query(default=None),
    source: str | None = Query(default=None),
    topic: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
) -> RunTrendsResponse:
    """Return time-bucketed emotion trends excluding missing timestamps."""
    return compute_run_trends(
        db=db,
        run_id=run_id,
        granularity=granularity,
        emotion=emotion,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/runs/{run_id}/predictions", response_model=PaginatedPredictionsResponse)
def list_run_predictions_endpoint(
    run_id: UUID,
    emotion: EmotionLabel | None = Query(default=None),
    q: str | None = Query(default=None),
    source: str | None = Query(default=None),
    topic: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    review_status: Literal["needs_review", "corrected", "unflagged"] | None = Query(
        default=None
    ),
    review_reason: str | None = Query(default=None),
    corrected_emotion: EmotionLabel | None = Query(default=None),
    sort_by: Literal[
        "row", "top_probability_asc", "top_probability_desc", "review_reason"
    ] = Query(default="row"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> PaginatedPredictionsResponse:
    """Retrieve paginated, filtered predictions for an analysis run."""
    return list_run_predictions(
        db=db,
        run_id=run_id,
        emotion=emotion,
        q=q,
        source=source,
        topic=topic,
        date_from=date_from,
        date_to=date_to,
        review_status=review_status,
        review_reason=review_reason,
        corrected_emotion=corrected_emotion,
        sort_by=sort_by,
        page=page,
        page_size=page_size,
    )


@router.get("/runs/{run_id}/export")
def export_run_predictions_endpoint(
    run_id: UUID,
    emotion: EmotionLabel | None = Query(default=None),
    q: str | None = Query(default=None),
    source: str | None = Query(default=None),
    topic: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    review_status: Literal["needs_review", "corrected", "unflagged"] | None = Query(
        default=None
    ),
    review_reason: str | None = Query(default=None),
    corrected_emotion: EmotionLabel | None = Query(default=None),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Stream filtered predictions as UTF-8 CSV including branch outputs and human corrections."""
    stream = stream_filtered_run_csv(
        db=db,
        run_id=run_id,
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
    return StreamingResponse(
        stream,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="run_{run_id}_export.csv"'
        },
    )


@router.get("/predictions/{prediction_id}", response_model=PredictionDetailResponse)
def get_prediction_detail_endpoint(
    prediction_id: UUID,
    db: Session = Depends(get_db),
) -> PredictionDetailResponse:
    """Retrieve prediction detail with branch outputs and human correction history."""
    return get_prediction_detail(db, prediction_id)


@router.post(
    "/predictions/{prediction_id}/corrections",
    response_model=HumanCorrectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_human_correction_endpoint(
    prediction_id: UUID,
    payload: HumanCorrectionCreate,
    db: Session = Depends(get_db),
) -> HumanCorrectionRead:
    """Record a human correction separately from the original model prediction."""
    return create_human_correction(db, prediction_id, payload)
