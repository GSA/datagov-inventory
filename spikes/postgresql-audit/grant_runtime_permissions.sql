-- Execute as the application object owner.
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
ON ALL SEQUENCES IN SCHEMA public
TO inventory_runtime;
