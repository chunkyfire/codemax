CREATE TABLE public.app_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','blocked')),
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.app_users TO authenticated;
GRANT ALL ON public.app_users TO service_role;
REVOKE ALL ON public.app_users FROM anon;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_approved() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.app_users WHERE user_id = auth.uid() AND status = 'approved')
$$;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.app_users WHERE user_id = auth.uid() AND status = 'approved' AND is_admin)
$$;
REVOKE ALL ON FUNCTION public.is_approved() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

CREATE POLICY "own row" ON public.app_users FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "admin update" ON public.app_users FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- admins may change only status
CREATE OR REPLACE FUNCTION public.app_users_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id := OLD.user_id; NEW.email := OLD.email; NEW.is_admin := OLD.is_admin; NEW.created_at := OLD.created_at;
    IF OLD.user_id = auth.uid() THEN NEW.status := OLD.status; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER app_users_guard BEFORE UPDATE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.app_users_guard();

CREATE OR REPLACE FUNCTION public.handle_new_app_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.app_users (user_id, email, status) VALUES (NEW.id, NEW.email, 'pending')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created_app_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_app_user();

INSERT INTO public.app_users (user_id, email, status, is_admin)
SELECT id, email, 'approved', lower(email) = 'admin@example.org' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

DROP POLICY IF EXISTS "auth delete cases" ON public.cases;
DROP POLICY IF EXISTS "auth insert cases" ON public.cases;
DROP POLICY IF EXISTS "auth read cases" ON public.cases;
DROP POLICY IF EXISTS "auth update cases" ON public.cases;
REVOKE ALL ON public.cases FROM anon;
CREATE POLICY "approved read cases" ON public.cases FOR SELECT TO authenticated USING (public.is_approved());
CREATE POLICY "approved insert cases" ON public.cases FOR INSERT TO authenticated WITH CHECK (public.is_approved() AND created_by = auth.uid());
CREATE POLICY "approved update cases" ON public.cases FOR UPDATE TO authenticated USING (public.is_approved()) WITH CHECK (public.is_approved());
CREATE POLICY "own or admin delete cases" ON public.cases FOR DELETE TO authenticated USING (public.is_approved() AND (created_by = auth.uid() OR public.is_admin()));

CREATE OR REPLACE FUNCTION public.cases_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.created_by := auth.uid();
      NEW.created_by_email := (SELECT email FROM auth.users WHERE id = auth.uid());
    END IF;
    NEW.created_at := now();
  ELSE
    NEW.created_by := OLD.created_by; NEW.created_by_email := OLD.created_by_email;
    NEW.created_at := OLD.created_at; NEW.letter := OLD.letter;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER cases_guard BEFORE INSERT OR UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.cases_guard();