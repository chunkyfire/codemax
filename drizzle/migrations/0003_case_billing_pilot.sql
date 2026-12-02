ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS copied_ids text[];
ALTER TABLE public.cases ADD COLUMN IF NOT EXISTS copied_at timestamptz;

CREATE TABLE public.case_billing (
  case_id uuid PRIMARY KEY REFERENCES public.cases(id) ON DELETE CASCADE,
  billed text[] NOT NULL DEFAULT '{}'::text[],
  raw text NOT NULL DEFAULT '',
  independent boolean NOT NULL DEFAULT true,
  review jsonb NOT NULL DEFAULT '{}'::jsonb,
  billed_by uuid,
  billed_by_email text,
  billed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.case_billing TO authenticated;
GRANT ALL ON public.case_billing TO service_role;
ALTER TABLE public.case_billing ENABLE ROW LEVEL SECURITY;

CREATE POLICY "approved read billing" ON public.case_billing FOR SELECT TO authenticated USING (public.is_approved());
CREATE POLICY "approved insert billing" ON public.case_billing FOR INSERT TO authenticated WITH CHECK (public.is_approved());
CREATE POLICY "approved update billing" ON public.case_billing FOR UPDATE TO authenticated USING (public.is_approved()) WITH CHECK (public.is_approved());
CREATE POLICY "own or admin delete billing" ON public.case_billing FOR DELETE TO authenticated
  USING (public.is_approved() AND (billed_by = auth.uid() OR public.is_admin()));

CREATE OR REPLACE FUNCTION public.case_billing_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.billed_by := auth.uid();
    NEW.billed_by_email := (SELECT email FROM auth.users WHERE id = auth.uid());
    NEW.billed_at := now();
  ELSE
    NEW.case_id := OLD.case_id;
    NEW.billed_by := OLD.billed_by; NEW.billed_by_email := OLD.billed_by_email;
    NEW.billed_at := OLD.billed_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER case_billing_guard BEFORE INSERT OR UPDATE ON public.case_billing FOR EACH ROW EXECUTE FUNCTION public.case_billing_guard();