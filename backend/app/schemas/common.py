from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class EmotionLabel(StrEnum):
    ANGER = "anger"
    DISGUST = "disgust"
    JOY = "joy"
    SADNESS = "sadness"


CANONICAL_CLASS_ORDER: list[str] = [
    EmotionLabel.ANGER.value,
    EmotionLabel.DISGUST.value,
    EmotionLabel.JOY.value,
    EmotionLabel.SADNESS.value,
]


class ProbabilityVector(BaseModel):
    anger: float = Field(ge=0.0, le=1.0)
    disgust: float = Field(ge=0.0, le=1.0)
    joy: float = Field(ge=0.0, le=1.0)
    sadness: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_sum(self) -> "ProbabilityVector":
        total = self.anger + self.disgust + self.joy + self.sadness
        if abs(total - 1.0) > 1e-2:
            raise ValueError(
                f"Probability vector must sum to approximately 1.0 (got {total:.4f})."
            )
        return self


class DatabaseHealth(BaseModel):
    connected: bool
    status: str


class MlReadiness(BaseModel):
    ready: bool
    status: str
    detail: str


class HealthResponse(BaseModel):
    status: str
    api: str
    version: str
    database: DatabaseHealth
    ml: MlReadiness
    timestamp_utc: datetime


class ModelInfoResponse(BaseModel):
    model_name: str
    model_version: str
    base_transformer: str
    ml_ready: bool
    class_order: list[str]
    fusion_weights: dict[str, float]
    max_length: int
    limitations: list[str]
    reported_metrics: dict[str, Any] | None = None
    paper_reported_metrics: dict[str, Any] | None = None
    provenance: dict[str, Any] | None = None


class DatasetCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    original_filename: str = Field(min_length=1, max_length=512)
    row_count: int = Field(ge=0)
    metadata_schema: dict[str, Any] = Field(default_factory=dict)


class DatasetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    original_filename: str
    created_at: datetime
    row_count: int
    status: str
    metadata_schema: dict[str, Any]


class HumanCorrectionCreate(BaseModel):
    corrected_emotion: EmotionLabel
    reviewer_id: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=2000)


class HumanCorrectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    prediction_id: UUID
    corrected_emotion: EmotionLabel
    reviewer_id: str | None
    notes: str | None
    created_at: datetime
