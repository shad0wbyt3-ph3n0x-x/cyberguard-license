-- Global app settings (single-row keyed table) for site-wide theme
CREATE TABLE public.app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Anyone (including anon) can read settings so theme loads on auth/public pages
CREATE POLICY "anyone reads settings"
ON public.app_settings FOR SELECT
USING (true);

CREATE POLICY "super admins insert settings"
ON public.app_settings FOR INSERT
TO authenticated
WITH CHECK (public.is_super_admin(auth.uid()));

CREATE POLICY "super admins update settings"
ON public.app_settings FOR UPDATE
TO authenticated
USING (public.is_super_admin(auth.uid()))
WITH CHECK (public.is_super_admin(auth.uid()));

CREATE TRIGGER update_app_settings_updated_at
BEFORE UPDATE ON public.app_settings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Seed default theme
INSERT INTO public.app_settings (key, value) VALUES ('theme', '"sentinel"'::jsonb)
ON CONFLICT (key) DO NOTHING;