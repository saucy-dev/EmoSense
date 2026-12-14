"""Add query-pattern indexes for filtering, sorting, and corrections

Revision ID: 0002_hardening_indexes
Revises: 0001_initial_schema
Create Date: 2026-12-14 01:00:00.000000
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0002_hardening_indexes"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index("ix_messages_dataset_source", "messages", ["dataset_id", "source"])
    op.create_index("ix_messages_dataset_topic", "messages", ["dataset_id", "topic"])
    op.create_index(
        "ix_predictions_run_top_prob", "predictions", ["run_id", "top_probability"]
    )
    op.create_index(
        "ix_human_corrections_created_at", "human_corrections", ["created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_human_corrections_created_at", table_name="human_corrections")
    op.drop_index("ix_predictions_run_top_prob", table_name="predictions")
    op.drop_index("ix_messages_dataset_topic", table_name="messages")
    op.drop_index("ix_messages_dataset_source", table_name="messages")
