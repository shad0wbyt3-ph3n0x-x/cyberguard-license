-- ============ sub_apps ============
CREATE TABLE public.sub_apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (app_id, slug)
);
CREATE INDEX idx_sub_apps_app ON public.sub_apps(app_id);
ALTER TABLE public.sub_apps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages sub_apps" ON public.sub_apps
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "sub users view parent sub_apps" ON public.sub_apps
  FOR SELECT TO authenticated
  USING (user_id = public.get_parent_user(auth.uid()));

CREATE POLICY "staff view all sub_apps" ON public.sub_apps
  FOR SELECT TO authenticated
  USING (public.has_staff_role(auth.uid()));

CREATE TRIGGER trg_sub_apps_updated
  BEFORE UPDATE ON public.sub_apps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ license_sub_apps ============
CREATE TABLE public.license_sub_apps (
  license_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE CASCADE,
  sub_app_id uuid NOT NULL REFERENCES public.sub_apps(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (license_id, sub_app_id)
);
CREATE INDEX idx_lsa_license ON public.license_sub_apps(license_id);
CREATE INDEX idx_lsa_sub_app ON public.license_sub_apps(sub_app_id);
ALTER TABLE public.license_sub_apps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages license sub_apps" ON public.license_sub_apps
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.licenses l WHERE l.id = license_id AND l.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.licenses l WHERE l.id = license_id AND l.user_id = auth.uid()));

CREATE POLICY "sub users view parent license sub_apps" ON public.license_sub_apps
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.licenses l WHERE l.id = license_id AND l.user_id = public.get_parent_user(auth.uid())));

CREATE POLICY "staff view all license sub_apps" ON public.license_sub_apps
  FOR SELECT TO authenticated
  USING (public.has_staff_role(auth.uid()));

-- ============ session binding ============
ALTER TABLE public.license_sessions ADD COLUMN bound_sub_app text;

-- ============ RPC: set_license_sub_apps ============
CREATE OR REPLACE FUNCTION public.set_license_sub_apps(_license_id uuid, _sub_app_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  lic_owner uuid;
  lic_app uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT user_id, app_id INTO lic_owner, lic_app FROM public.licenses WHERE id = _license_id;
  IF lic_owner IS NULL THEN RAISE EXCEPTION 'license_not_found'; END IF;
  IF lic_owner <> uid THEN RAISE EXCEPTION 'not_owner'; END IF;

  -- Validate every sub_app_id belongs to the same app
  IF _sub_app_ids IS NOT NULL AND array_length(_sub_app_ids, 1) > 0 THEN
    IF EXISTS (
      SELECT 1 FROM unnest(_sub_app_ids) sid
      WHERE NOT EXISTS (SELECT 1 FROM public.sub_apps s WHERE s.id = sid AND s.app_id = lic_app)
    ) THEN RAISE EXCEPTION 'sub_app_mismatch'; END IF;
  END IF;

  DELETE FROM public.license_sub_apps WHERE license_id = _license_id;
  IF _sub_app_ids IS NOT NULL AND array_length(_sub_app_ids, 1) > 0 THEN
    INSERT INTO public.license_sub_apps (license_id, sub_app_id)
    SELECT _license_id, sid FROM unnest(_sub_app_ids) sid;
  END IF;
END;
$$;

-- ============ rate_limits (server-side ad-hoc) ============
CREATE TABLE public.rate_limits (
  key text PRIMARY KEY,
  count int NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
-- no policies = service role only

CREATE OR REPLACE FUNCTION public.check_rate_limit(_key text, _max int, _window_seconds int)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur record;
BEGIN
  INSERT INTO public.rate_limits (key, count, window_start)
  VALUES (_key, 1, now())
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
                  WHEN public.rate_limits.window_start < now() - make_interval(secs => _window_seconds)
                    THEN 1
                  ELSE public.rate_limits.count + 1
                END,
        window_start = CASE
                         WHEN public.rate_limits.window_start < now() - make_interval(secs => _window_seconds)
                           THEN now()
                         ELSE public.rate_limits.window_start
                       END
  RETURNING * INTO cur;
  RETURN cur.count <= _max;
END;
$$;

-- realtime
ALTER TABLE public.sub_apps REPLICA IDENTITY FULL;
ALTER TABLE public.license_sub_apps REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.sub_apps;
ALTER PUBLICATION supabase_realtime ADD TABLE public.license_sub_apps;