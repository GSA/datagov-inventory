# PostgreSQL-Audit Spike - ADR 0011

Related issue: #10

## Objective

Validate whether PostgreSQL-Audit can support Inventory's
audit history requirements on cloud.gov RDS without
requiring superuser privileges or SECURITY DEFINER functions.

## Test environment

- cloud.gov development space
- Dedicated RDS service: inventory-audit-test-db
- Service plan: micro-psql
- PostgreSQL: 16.13
- PostgreSQL-Audit: 0.18.0
- Python: 3.12.10
- SQLAlchemy: 2.1.10
- Alembic: 1.20.1

The existing Inventory database was not modified.

## Implementation

The spike uses separate database roles for migrations
and runtime operations.

PostgreSQL-Audit creates the activity and transaction
tables and the triggers responsible for capturing
INSERT, UPDATE and DELETE operations.

The initial Alembic migration changes create_activity()
from SECURITY DEFINER to SECURITY INVOKER.

A second migration adds a status column to demonstrate
schema changes without losing existing audit history.

## Validation results

| Test | Result |
| --- | --- |
| Non-superuser infrastructure creation | Passed |
| INSERT audit capture | Passed |
| UPDATE audit capture | Passed |
| DELETE audit capture | Passed |
| old_data and changed_data | Passed |
| ORM actor attribution | Passed |
| Transaction ID attribution | Passed |
| Restricted runtime permissions | Passed |
| SECURITY INVOKER | Passed |
| Direct SQL audit capture | Passed; transaction_id was NULL |
| Audit bypass | Confirmed |
| Migration history preservation | Passed |
| Migration rollback | Passed |
| Fresh database migration | Passed |
| Fresh database audit capture | Passed |
| Fresh database actor attribution | Passed |

All six generated functions were verified to have
SECURITY DEFINER disabled.

All three audit triggers remained enabled.

## Database permissions

The application role owns the schema objects and runs
database migrations.

The runtime role has SELECT, INSERT, UPDATE and DELETE
permissions on the sample dataset table.

The runtime role has only INSERT and SELECT permissions
on the activity and transaction tables, together with
the sequence permissions required for inserts.

UPDATE, DELETE and TRUNCATE permissions on the audit
tables were verified to be unavailable.

## Performance

A single bulk INSERT of 2,000 records was tested with
auditing enabled and disabled.

| Measurement | Result |
| --- | --- |
| Auditing enabled | 89.243 ms |
| Auditing disabled | 69.807 ms |
| Additional time | 19.436 ms |
| Observed elapsed-time overhead | 27.84% |
| Audit records generated when enabled | 2,000 |
| Audit records generated when disabled | 0 |

Both transactions were rolled back after testing.

The original two dataset records and eight audit
records remained intact.

These measurements include SSH tunnel latency and
represent a single database-level bulk INSERT test,
not a full application import benchmark.

## Security findings and limitations

1. PostgreSQL-Audit creates create_activity() with
   SECURITY DEFINER by default. The initial migration
   explicitly switches the function to SECURITY INVOKER.

2. The direct SQL INSERT test generated an activity
   record with a NULL transaction_id. The change was
   captured, but actor attribution was unavailable because
   the ORM transaction mechanism was bypassed.

3. The runtime role can disable auditing through
   postgresql_audit.enable_versioning.

4. INSERT permissions prevent neither fabricated audit
   records nor deliberate omission of actor attribution.

5. The audit history is therefore not fully tamper-proof
   against a compromised runtime role.

## Recommendation

PostgreSQL-Audit is technically viable on cloud.gov RDS
with the SECURITY INVOKER migration adjustment.

Production adoption should be conditional on addressing
or formally accepting the identified audit integrity
and actor attribution limitations.

Further application-level testing is recommended when
the Inventory backend is implemented.

## Reproducing the spike

Use a dedicated test database. Do not run the spike
against an existing Inventory database.

Install the pinned dependencies:

    python -m venv .venv

Windows (Git Bash):

    source .venv/Scripts/activate

macOS/Linux:

    source .venv/bin/activate

Install dependencies:

    python -m pip install -r requirements.txt

Configure AUDIT_DATABASE_URL with the application
role's PostgreSQL connection URL.

Supply the password securely through PGPASSWORD.
Do not commit database credentials.

Run the initial migration:

    python -m alembic upgrade 0001

Apply grant_runtime_permissions.sql as inventory_app
after running the migration.

Configure AUDIT_RUNTIME_DATABASE_URL with the connection
URL for the inventory_runtime role and securely supply
that role's password.

Run the validation scripts as inventory_runtime:

    python validate_audit.py
    python validate_actor.py

The scripts require the audit infrastructure to exist.
They do not create tables or run migrations.

Before applying further Alembic migrations, restore the
inventory_app password and use AUDIT_DATABASE_URL.

Apply the schema migration:

    python -m alembic upgrade head

Verify the current revision:

    python -m alembic current

Test rollback and restore:

    python -m alembic downgrade 0001
    python -m alembic upgrade head

The actor attribution validation intentionally rolls
back its test transaction.
