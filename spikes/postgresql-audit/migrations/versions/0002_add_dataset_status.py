"""Add dataset status.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "audit_test_dataset",
        sa.Column(
            "status",
            sa.String(),
            nullable=False,
            server_default="draft",
        ),
    )


def downgrade():
    op.drop_column("audit_test_dataset", "status")
