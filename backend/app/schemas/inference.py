from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import EmotionLabel, HumanCorrectionRead, ProbabilityVector


class PredictRequest(BaseModel):
    text: str = Field(min_length=1, max_length=10000)


class BranchPredictionRead(BaseModel):
    predicted_emotion: EmotionLabel
    probabilities: ProbabilityVector


class PredictResponse(BaseModel):
    predicted_emotion: EmotionLabel
    probabilities: ProbabilityVector
    lexical_branch: BranchPredictionRead | None = None
    xlmr_branch: BranchPredictionRead | None = None
    top_probability: float
    top_two_margin: float
    branch_disagreement: bool
    review_reason: str | None = None
    model_version: str
    inference_timestamp: datetime


class AnalysisRunCreate(BaseModel):
    batch_size: int = Field(default=16, ge=1, le=128)
    background: bool = False


class AnalysisRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    dataset_id: UUID
    model_version_id: UUID
    model_version_name: str | None = None
    status: str
    started_at: datetime
    completed_at: datetime | None
    total_count: int
    processed_count: int
    skipped_count: int
    failed_count: int
    error_summary: str | None


class PredictionItemRead(BaseModel):
    prediction_id: UUID
    message_id: UUID
    source_row_number: int
    text_original: str
    timestamp_utc: datetime | None
    source: str | None
    topic: str | None
    predicted_emotion: EmotionLabel
    probabilities: ProbabilityVector
    lexical_branch: BranchPredictionRead | None = None
    xlmr_branch: BranchPredictionRead | None = None
    top_probability: float
    top_two_margin: float
    review_reason: str | None
    latest_correction: HumanCorrectionRead | None = None
    created_at: datetime


class PredictionDetailResponse(PredictionItemRead):
    model_version_name: str
    corrections: list[HumanCorrectionRead] = Field(default_factory=list)


class PaginatedPredictionsResponse(BaseModel):
    run_id: UUID
    items: list[PredictionItemRead]
    total: int
    page: int
    page_size: int
