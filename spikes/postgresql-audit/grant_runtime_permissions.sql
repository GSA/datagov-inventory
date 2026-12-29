-- Execute as the application object owner.
-- Apply the audit migrations before running these grants.
-- The inventory_runtime role must already exist.

GRANT USAGE ON SCHEMA public
TO inventory_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.audit_test_dataset
TO inventory_runtime;

GRANT INSERT, SELECT
ON public.activity, public.transaction
TO inventory_runtime;

GRANT USAGE, SELECT
ON SEQUENCE
    public.audit_test_dataset_id_seq,
    public.activity_id_seq,
    public.transaction_id_seq
TO inventory_runtime;

-- Future migrations must explicitly grant access
-- to additional sequences when required.
