"""Initialize audit infrastructure.

Revision ID: 0001
Revises:
"""

from alembic import op
from postgresql_audit import VersioningManager
from sqlalchemy import Column, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import configure_mappers, declarative_base

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

Base = declarative_base()

manager = VersioningManager()
manager.init(Base)


class Dataset(Base):
    __tablename__ = "audit_test_dataset"
    __versioned__ = {}

    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    metadata_json = Column(JSONB, nullable=False)


configure_mappers()


def upgrade():
    connection = op.get_bind()

    manager.transaction_cls.__table__.create(connection)
    manager.activity_cls.__table__.create(connection)

    op.execute(
        "ALTER FUNCTION public.create_activity() SECURITY INVOKER"
    )

    Dataset.__table__.create(connection)


def downgrade():
    connection = op.get_bind()

    Dataset.__table__.drop(connection)

    op.execute("DROP FUNCTION IF EXISTS public.create_activity()")
    op.execute(
        "DROP FUNCTION IF EXISTS public.audit_table(regclass)"
    )
    op.execute(
        "DROP FUNCTION IF EXISTS public.audit_table(regclass, text[])"
    )

    manager.activity_cls.__table__.drop(connection)
    manager.transaction_cls.__table__.drop(connection)

    op.execute(
        "DROP FUNCTION IF EXISTS public.get_setting(text, text)"
    )
    op.execute(
        "DROP FUNCTION IF EXISTS public.jsonb_change_key_name"
        "(jsonb, text, text)"
    )
    op.execute(
        "DROP OPERATOR IF EXISTS public.- (jsonb, jsonb)"
    )
    op.execute(
        "DROP FUNCTION IF EXISTS public.jsonb_subtract(jsonb, jsonb)"
    )
