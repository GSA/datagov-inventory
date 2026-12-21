import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = None


def run_migrations_offline():
    raise RuntimeError(
        "Offline migrations are not supported by this spike. "
        "PostgreSQL-Audit requires a live database connection "
        "to execute its DDL listeners."
    )


def run_migrations_online():
    engine = create_engine(
        os.environ["AUDIT_DATABASE_URL"],
        poolclass=pool.NullPool,
    )

    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )

        with context.begin_transaction():
            context.run_migrations()

    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
