import os

from sqlalchemy import create_engine, text


def create_runtime_engine():
    url = os.environ.get("AUDIT_RUNTIME_DATABASE_URL")

    if not url:
        raise RuntimeError(
            "Set AUDIT_RUNTIME_DATABASE_URL to the inventory_runtime "
            "database connection."
        )

    engine = create_engine(url)

    try:
        with engine.connect() as conn:
            user, login_user, superuser = conn.execute(
                text("""
                    SELECT current_user,
                           session_user,
                           current_setting('is_superuser')
                """)
            ).one()

            if superuser != "off":
                raise RuntimeError(
                    "Validation must not run as a superuser."
                )

            if user != "inventory_runtime" or login_user != user:
                raise RuntimeError(
                    f"Expected inventory_runtime connection, got {user}."
                )

            required_tables = (
                "public.alembic_version",
                "public.activity",
                "public.transaction",
                "public.audit_test_dataset",
            )

            for table in required_tables:
                exists = conn.execute(
                    text("SELECT to_regclass(:name) IS NOT NULL"),
                    {"name": table},
                ).scalar_one()

                if not exists:
                    raise RuntimeError(
                        f"Missing {table}. Run alembic upgrade 0001 "
                        "as inventory_app and apply the runtime grants first."
                    )

            security = conn.execute(
                text("""
                    SELECT prosecdef
                    FROM pg_proc
                    WHERE oid = to_regprocedure(
                        'public.create_activity()'
                    )
                """)
            ).scalar_one_or_none()

            if security is not False:
                raise RuntimeError(
                    "Missing audit function or SECURITY INVOKER "
                    "configuration. Apply the audit migration first."
                )

            print(f"Database role: {user}")
            print("Superuser: off")
            print("PASS: Audit infrastructure prerequisites verified.")

    except Exception:
        engine.dispose()
        raise

    return engine
