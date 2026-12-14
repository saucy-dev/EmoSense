from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ColumnMappingRequest(BaseModel):
    text_column: str = Field(min_length=1, max_length=255)
    timestamp_column: str | None = Field(default=None, max_length=255)
    source_column: str | None = Field(default=None, max_length=255)
    topic_column: str | None = Field(default=None, max_length=255)
    external_id_column: str | None = Field(default=None, max_length=255)
    author_pseudonym_column: str | None = Field(default=None, max_length=255)

    @field_validator(
        "timestamp_column",
        "source_column",
        "topic_column",
        "external_id_column",
        "author_pseudonym_column",
        mode="before",
    )
    @classmethod
    def empty_str_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and v.strip() == "":
            return None
        return v


class DatasetConfirmRequest(ColumnMappingRequest):
    name: str | None = Field(default=None, min_length=1, max_length=255)


class PreviewRow(BaseModel):
    source_row_number: int
    text_original: str
    timestamp_utc: datetime | None = None
    source: str | None = None
    topic: str | None = None
    external_message_id: str | None = None
    author_pseudonym: str | None = None
    warnings: list[str] = Field(default_factory=list)


class CsvValidationReport(BaseModel):
    total_rows: int
    valid_rows: int
    invalid_rows: int
    skipped_rows: int
    duplicate_text_count: int
    invalid_timestamp_count: int
    detected_encoding: str
    detected_delimiter: str
    detected_columns: list[str]
    selected_mapping: ColumnMappingRequest
    warnings: list[str] = Field(default_factory=list)


class DatasetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    original_filename: str
    created_at: datetime
    row_count: int
    status: str
    metadata_schema: dict[str, Any]


class DatasetStageResponse(BaseModel):
    dataset: DatasetRead
    detected_encoding: str
    detected_delimiter: str
    detected_columns: list[str]
    total_rows: int
    suggested_mapping: ColumnMappingRequest
    raw_preview_rows: list[dict[str, Any]]


class DatasetPreviewResponse(BaseModel):
    dataset_id: UUID
    validation_report: CsvValidationReport
    preview_rows: list[PreviewRow]


class DatasetConfirmResponse(BaseModel):
    dataset: DatasetRead
    validation_report: CsvValidationReport


class MessageSampleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_row_number: int
    external_message_id: str | None
    text_original: str
    timestamp_utc: datetime | None
    source: str | None
    topic: str | None
    author_pseudonym: str | None


class DatasetDetailResponse(BaseModel):
    dataset: DatasetRead
    message_count: int
    has_timestamps: bool
    has_topics: bool
    has_sources: bool
    sample_messages: list[MessageSampleRead]
