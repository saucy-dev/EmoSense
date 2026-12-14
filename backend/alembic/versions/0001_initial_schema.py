"""Initial schema for Community Emotion Intelligence

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-14 00:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "datasets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("original_filename", sa.String(length=512), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("row_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("metadata_schema", JSON_TYPE, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "model_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("artifact_checksum", sa.String(length=128), nullable=False),
        sa.Column("class_order", JSON_TYPE, nullable=False),
        sa.Column("fusion_tfidf_weight", sa.Float(), nullable=False),
        sa.Column("fusion_xlmr_weight", sa.Float(), nullable=False),
        sa.Column("preprocessing_version", sa.String(length=64), nullable=False),
        sa.Column("metadata", JSON_TYPE, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )

    op.create_table(
        "messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("dataset_id", sa.Uuid(), nullable=False),
        sa.Column("source_row_number", sa.Integer(), nullable=False),
        sa.Column("external_message_id", sa.String(length=255), nullable=True),
        sa.Column("text_original", sa.Text(), nullable=False),
        sa.Column("timestamp_utc", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source", sa.String(length=128), nullable=True),
        sa.Column("topic", sa.String(length=128), nullable=True),
        sa.Column("author_pseudonym", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["dataset_id"], ["datasets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_messages_dataset_id", "messages", ["dataset_id"])
    op.create_index("ix_messages_timestamp_utc", "messages", ["timestamp_utc"])
    op.create_index(
        "ix_messages_dataset_row", "messages", ["dataset_id", "source_row_number"]
    )

    op.create_table(
        "analysis_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("dataset_id", sa.Uuid(), nullable=False),
        sa.Column("model_version_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("total_count", sa.Integer(), nullable=False),
        sa.Column("processed_count", sa.Integer(), nullable=False),
        sa.Column("skipped_count", sa.Integer(), nullable=False),
        sa.Column("failed_count", sa.Integer(), nullable=False),
        sa.Column("error_summary", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["dataset_id"], ["datasets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["model_version_id"], ["model_versions.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_analysis_runs_dataset_id", "analysis_runs", ["dataset_id"])
    op.create_index("ix_analysis_runs_status", "analysis_runs", ["status"])

    op.create_table(
        "predictions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("predicted_emotion", sa.String(length=32), nullable=False),
        sa.Column("anger_probability", sa.Float(), nullable=False),
        sa.Column("disgust_probability", sa.Float(), nullable=False),
        sa.Column("joy_probability", sa.Float(), nullable=False),
        sa.Column("sadness_probability", sa.Float(), nullable=False),
        sa.Column("tfidf_label", sa.String(length=32), nullable=True),
        sa.Column("tfidf_probabilities", JSON_TYPE, nullable=True),
        sa.Column("xlmr_label", sa.String(length=32), nullable=True),
        sa.Column("xlmr_probabilities", JSON_TYPE, nullable=True),
        sa.Column("top_probability", sa.Float(), nullable=False),
        sa.Column("top_two_margin", sa.Float(), nullable=False),
        sa.Column("review_reason", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["run_id"], ["analysis_runs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_id", "message_id", name="uq_predictions_run_message"),
    )
    op.create_index("ix_predictions_run_id", "predictions", ["run_id"])
    op.create_index(
        "ix_predictions_predicted_emotion", "predictions", ["predicted_emotion"]
    )
    op.create_index("ix_predictions_review_reason", "predictions", ["review_reason"])

    op.create_table(
        "human_corrections",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("prediction_id", sa.Uuid(), nullable=False),
        sa.Column("corrected_emotion", sa.String(length=32), nullable=False),
        sa.Column("reviewer_id", sa.String(length=128), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["prediction_id"], ["predictions.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_human_corrections_prediction_id", "human_corrections", ["prediction_id"]
    )


def downgrade() -> None:
    op.drop_index(
        "ix_human_corrections_prediction_id", table_name="human_corrections"
    )
    op.drop_table("human_corrections")
    op.drop_index("ix_predictions_review_reason", table_name="predictions")
    op.drop_index("ix_predictions_predicted_emotion", table_name="predictions")
    op.drop_index("ix_predictions_run_id", table_name="predictions")
    op.drop_table("predictions")
    op.drop_index("ix_analysis_runs_status", table_name="analysis_runs")
    op.drop_index("ix_analysis_runs_dataset_id", table_name="analysis_runs")
    op.drop_table("analysis_runs")
    op.drop_index("ix_messages_dataset_row", table_name="messages")
    op.drop_index("ix_messages_timestamp_utc", table_name="messages")
    op.drop_index("ix_messages_dataset_id", table_name="messages")
    op.drop_table("messages")
    op.drop_table("model_versions")
    op.drop_table("datasets")
