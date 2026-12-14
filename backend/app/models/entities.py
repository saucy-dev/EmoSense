from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

JSONVariant = JSON().with_variant(JSONB(), "postgresql")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Dataset(Base):
    __tablename__ = "datasets"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(512), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    row_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="uploaded")
    metadata_schema: Mapped[dict[str, Any]] = mapped_column(
        JSONVariant, nullable=False, default=dict
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    messages: Mapped[list["Message"]] = relationship(
        back_populates="dataset", cascade="all, delete-orphan"
    )
    analysis_runs: Mapped[list["AnalysisRun"]] = relationship(
        back_populates="dataset", cascade="all, delete-orphan"
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_dataset_id", "dataset_id"),
        Index("ix_messages_timestamp_utc", "timestamp_utc"),
        Index("ix_messages_dataset_row", "dataset_id", "source_row_number"),
        Index("ix_messages_dataset_source", "dataset_id", "source"),
        Index("ix_messages_dataset_topic", "dataset_id", "topic"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    dataset_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False
    )
    source_row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    external_message_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    text_original: Mapped[str] = mapped_column(Text, nullable=False)
    timestamp_utc: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    source: Mapped[str | None] = mapped_column(String(128), nullable=True)
    topic: Mapped[str | None] = mapped_column(String(128), nullable=True)
    author_pseudonym: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    dataset: Mapped["Dataset"] = relationship(back_populates="messages")
    predictions: Mapped[list["Prediction"]] = relationship(
        back_populates="message", cascade="all, delete-orphan"
    )


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    artifact_checksum: Mapped[str] = mapped_column(String(128), nullable=False)
    class_order: Mapped[list[str]] = mapped_column(JSONVariant, nullable=False)
    fusion_tfidf_weight: Mapped[float] = mapped_column(Float, nullable=False)
    fusion_xlmr_weight: Mapped[float] = mapped_column(Float, nullable=False)
    preprocessing_version: Mapped[str] = mapped_column(String(64), nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONVariant, nullable=False, default=dict
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    analysis_runs: Mapped[list["AnalysisRun"]] = relationship(
        back_populates="model_version"
    )


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"
    __table_args__ = (
        Index("ix_analysis_runs_dataset_id", "dataset_id"),
        Index("ix_analysis_runs_status", "status"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    dataset_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False
    )
    model_version_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("model_versions.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    total_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    processed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    skipped_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    dataset: Mapped["Dataset"] = relationship(back_populates="analysis_runs")
    model_version: Mapped["ModelVersion"] = relationship(back_populates="analysis_runs")
    predictions: Mapped[list["Prediction"]] = relationship(
        back_populates="run", cascade="all, delete-orphan"
    )


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (
        UniqueConstraint("run_id", "message_id", name="uq_predictions_run_message"),
        Index("ix_predictions_run_id", "run_id"),
        Index("ix_predictions_predicted_emotion", "predicted_emotion"),
        Index("ix_predictions_review_reason", "review_reason"),
        Index("ix_predictions_run_top_prob", "run_id", "top_probability"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    run_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("analysis_runs.id", ondelete="CASCADE"), nullable=False
    )
    message_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False
    )
    predicted_emotion: Mapped[str] = mapped_column(String(32), nullable=False)
    anger_probability: Mapped[float] = mapped_column(Float, nullable=False)
    disgust_probability: Mapped[float] = mapped_column(Float, nullable=False)
    joy_probability: Mapped[float] = mapped_column(Float, nullable=False)
    sadness_probability: Mapped[float] = mapped_column(Float, nullable=False)
    tfidf_label: Mapped[str | None] = mapped_column(String(32), nullable=True)
    tfidf_probabilities: Mapped[dict[str, float] | None] = mapped_column(
        JSONVariant, nullable=True
    )
    xlmr_label: Mapped[str | None] = mapped_column(String(32), nullable=True)
    xlmr_probabilities: Mapped[dict[str, float] | None] = mapped_column(
        JSONVariant, nullable=True
    )
    top_probability: Mapped[float] = mapped_column(Float, nullable=False)
    top_two_margin: Mapped[float] = mapped_column(Float, nullable=False)
    review_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    run: Mapped["AnalysisRun"] = relationship(back_populates="predictions")
    message: Mapped["Message"] = relationship(back_populates="predictions")
    corrections: Mapped[list["HumanCorrection"]] = relationship(
        back_populates="prediction", cascade="all, delete-orphan"
    )


class HumanCorrection(Base):
    __tablename__ = "human_corrections"
    __table_args__ = (
        Index("ix_human_corrections_prediction_id", "prediction_id"),
        Index("ix_human_corrections_created_at", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    prediction_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("predictions.id", ondelete="CASCADE"), nullable=False
    )
    corrected_emotion: Mapped[str] = mapped_column(String(32), nullable=False)
    reviewer_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    prediction: Mapped["Prediction"] = relationship(back_populates="corrections")
