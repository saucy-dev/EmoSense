from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import EmotionLabel


class EmotionCountStat(BaseModel):
    emotion: EmotionLabel
    count: int
    percentage: float


class TopicBreakdownItem(BaseModel):
    topic: str
    total: int
    counts: dict[str, int]
    percentages: dict[str, float]
    review_count: int


class RunSummaryResponse(BaseModel):
    dataset_id: UUID
    dataset_name: str
    original_filename: str
    run_id: UUID
    run_status: str
    model_version: str
    started_at: datetime
    completed_at: datetime | None
    total_messages_in_run: int
    processed_count: int
    skipped_count: int
    failed_count: int
    error_summary: str | None
    total_predictions: int
    distribution: list[EmotionCountStat]
    review_queue_count: int
    branch_disagreement_count: int
    branch_disagreement_rate: float | None
    has_timestamps: bool
    missing_timestamp_count: int
    date_range_start: datetime | None
    date_range_end: datetime | None
    has_topics: bool
    has_sources: bool
    available_sources: list[str]
    available_topics: list[str]
    topic_breakdown: list[TopicBreakdownItem] = Field(default_factory=list)


class TrendBucketItem(BaseModel):
    bucket_label: str
    bucket_start: datetime
    total: int
    counts: dict[str, int]
    percentages: dict[str, float]


class RunTrendsResponse(BaseModel):
    run_id: UUID
    granularity: Literal["day", "week", "month"]
    excluded_missing_timestamps: int
    total_included: int
    buckets: list[TrendBucketItem]
