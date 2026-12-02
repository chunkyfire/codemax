-- Shared-password gate replaces accounts: only service_role (server functions
-- behind requireGate) may reach the data tables. RLS stays enabled with no
-- permissive policies, so anon/authenticated get nothing.
DROP POLICY IF EXISTS "approved insert cases" ON public.cases;
DROP POLICY IF EXISTS "approved read cases" ON public.cases;
DROP POLICY IF EXISTS "approved update cases" ON public.cases;
DROP POLICY IF EXISTS "own or admin delete cases" ON public.cases;
DROP POLICY IF EXISTS "approved insert billing" ON public.case_billing;
DROP POLICY IF EXISTS "approved read billing" ON public.case_billing;
DROP POLICY IF EXISTS "approved update billing" ON public.case_billing;
DROP POLICY IF EXISTS "own or admin delete billing" ON public.case_billing;
DROP POLICY IF EXISTS "admin update" ON public.app_users;
DROP POLICY IF EXISTS "own row" ON public.app_users;
REVOKE ALL ON public.cases FROM anon, authenticated;
REVOKE ALL ON public.case_billing FROM anon, authenticated;
REVOKE ALL ON public.app_users FROM anon, authenticated;
GRANT ALL ON public.cases TO service_role;
GRANT ALL ON public.case_billing TO service_role;
GRANT ALL ON public.app_users TO service_role;
-- created_by was tied to auth.uid(); server-side inserts have no auth user.
ALTER TABLE public.cases ALTER COLUMN created_by DROP DEFAULT;
ALTER TABLE public.cases ALTER COLUMN created_by DROP NOT NULL;