CREATE TABLE public.cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_by_email text,
  title text NOT NULL DEFAULT 'Fall',
  letter text NOT NULL,
  setting text NOT NULL,
  system text NOT NULL,
  service_at text,
  result jsonb NOT NULL,
  checked_ids text[] NOT NULL DEFAULT '{}',
  euro_total numeric,
  code_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cases TO authenticated;
GRANT ALL ON public.cases TO service_role;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read cases" ON public.cases FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert cases" ON public.cases FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "auth update cases" ON public.cases FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth delete cases" ON public.cases FOR DELETE TO authenticated USING (true);
CREATE INDEX cases_created_at_idx ON public.cases (created_at DESC);