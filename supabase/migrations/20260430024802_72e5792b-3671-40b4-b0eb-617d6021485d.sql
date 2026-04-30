-- 1. Auto-grant super_admin to first ever user (via handle_new_user)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  user_count int;
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.subscriptions (user_id, tier, status)
  VALUES (NEW.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;

  -- Grant super_admin to the very first user
  SELECT COUNT(*) INTO user_count FROM public.profiles;
  IF user_count <= 1 THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'super_admin')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- Make sure the trigger exists on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Sub-users: parent linkage on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS parent_user_id uuid;

CREATE INDEX IF NOT EXISTS idx_profiles_parent ON public.profiles(parent_user_id);

-- 3. Sub-user invitations + per-duration quotas
CREATE TABLE IF NOT EXISTS public.sub_user_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_user_id uuid NOT NULL,
  email text NOT NULL,
  child_user_id uuid,                    -- filled when invitee signs up
  status text NOT NULL DEFAULT 'pending', -- pending | accepted | revoked
  -- per-duration count quotas (null = 0)
  quota_day int NOT NULL DEFAULT 0,
  quota_week int NOT NULL DEFAULT 0,
  quota_month int NOT NULL DEFAULT 0,
  quota_3month int NOT NULL DEFAULT 0,
  quota_lifetime int NOT NULL DEFAULT 0,
  used_day int NOT NULL DEFAULT 0,
  used_week int NOT NULL DEFAULT 0,
  used_month int NOT NULL DEFAULT 0,
  used_3month int NOT NULL DEFAULT 0,
  used_lifetime int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(parent_user_id, email)
);

ALTER TABLE public.sub_user_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "parent manages own invites"
ON public.sub_user_invites
FOR ALL TO authenticated
USING (auth.uid() = parent_user_id)
WITH CHECK (auth.uid() = parent_user_id);

CREATE POLICY "child views own invite"
ON public.sub_user_invites
FOR SELECT TO authenticated
USING (auth.uid() = child_user_id);

CREATE POLICY "staff view all invites"
ON public.sub_user_invites
FOR SELECT TO authenticated
USING (public.has_staff_role(auth.uid()));

CREATE TRIGGER update_sub_user_invites_updated_at
BEFORE UPDATE ON public.sub_user_invites
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Auto-link new signup to a pending invite (by email)
CREATE OR REPLACE FUNCTION public.link_sub_user_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  inv record;
BEGIN
  SELECT * INTO inv FROM public.sub_user_invites
   WHERE lower(email) = lower(NEW.email)
     AND status = 'pending'
     AND child_user_id IS NULL
   ORDER BY created_at ASC LIMIT 1;

  IF FOUND THEN
    UPDATE public.sub_user_invites
       SET child_user_id = NEW.user_id, status = 'accepted', updated_at = now()
     WHERE id = inv.id;
    UPDATE public.profiles
       SET parent_user_id = inv.parent_user_id, updated_at = now()
     WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS link_sub_user_on_profile ON public.profiles;
CREATE TRIGGER link_sub_user_on_profile
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.link_sub_user_invite();

-- 5. Helpers
CREATE OR REPLACE FUNCTION public.get_parent_user(_user_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT parent_user_id FROM public.profiles WHERE user_id = _user_id $$;

-- Map duration_days -> quota bucket key
CREATE OR REPLACE FUNCTION public.duration_bucket(_days int)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN _days IS NULL OR _days = 0 THEN 'lifetime'
    WHEN _days = 1 THEN 'day'
    WHEN _days = 7 THEN 'week'
    WHEN _days = 30 THEN 'month'
    WHEN _days = 90 THEN '3month'
    ELSE NULL
  END
$$;

-- 6. Atomic license generator that enforces sub-user quotas
CREATE OR REPLACE FUNCTION public.generate_license(
  _app_id uuid,
  _license_key text,
  _customer_email text,
  _notes text,
  _duration_days int
)
RETURNS public.licenses
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  parent uuid;
  bucket text;
  inv record;
  new_lic public.licenses;
  app_owner uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;

  SELECT user_id INTO app_owner FROM public.apps WHERE id = _app_id;
  IF app_owner IS NULL THEN RAISE EXCEPTION 'app_not_found'; END IF;

  parent := public.get_parent_user(uid);

  IF parent IS NOT NULL THEN
    -- sub-user: must operate on parent's app
    IF app_owner <> parent THEN RAISE EXCEPTION 'app_not_owned_by_parent'; END IF;

    bucket := public.duration_bucket(_duration_days);
    IF bucket IS NULL THEN RAISE EXCEPTION 'invalid_duration_for_sub_user'; END IF;

    SELECT * INTO inv FROM public.sub_user_invites
      WHERE parent_user_id = parent AND child_user_id = uid AND status = 'accepted'
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'no_active_invite'; END IF;

    -- check + increment quota for this bucket
    IF bucket = 'day' THEN
      IF inv.used_day >= inv.quota_day THEN RAISE EXCEPTION 'quota_exceeded_day'; END IF;
      UPDATE public.sub_user_invites SET used_day = used_day + 1, updated_at = now() WHERE id = inv.id;
    ELSIF bucket = 'week' THEN
      IF inv.used_week >= inv.quota_week THEN RAISE EXCEPTION 'quota_exceeded_week'; END IF;
      UPDATE public.sub_user_invites SET used_week = used_week + 1, updated_at = now() WHERE id = inv.id;
    ELSIF bucket = 'month' THEN
      IF inv.used_month >= inv.quota_month THEN RAISE EXCEPTION 'quota_exceeded_month'; END IF;
      UPDATE public.sub_user_invites SET used_month = used_month + 1, updated_at = now() WHERE id = inv.id;
    ELSIF bucket = '3month' THEN
      IF inv.used_3month >= inv.quota_3month THEN RAISE EXCEPTION 'quota_exceeded_3month'; END IF;
      UPDATE public.sub_user_invites SET used_3month = used_3month + 1, updated_at = now() WHERE id = inv.id;
    ELSIF bucket = 'lifetime' THEN
      IF inv.used_lifetime >= inv.quota_lifetime THEN RAISE EXCEPTION 'quota_exceeded_lifetime'; END IF;
      UPDATE public.sub_user_invites SET used_lifetime = used_lifetime + 1, updated_at = now() WHERE id = inv.id;
    END IF;

    -- Insert license under PARENT ownership so parent sees it
    INSERT INTO public.licenses (app_id, user_id, license_key, customer_email, notes, duration_days, expires_at)
    VALUES (_app_id, parent, _license_key, _customer_email, _notes, NULLIF(_duration_days, 0), NULL)
    RETURNING * INTO new_lic;
  ELSE
    -- regular owner: must own the app
    IF app_owner <> uid THEN RAISE EXCEPTION 'app_not_owned'; END IF;
    INSERT INTO public.licenses (app_id, user_id, license_key, customer_email, notes, duration_days, expires_at)
    VALUES (_app_id, uid, _license_key, _customer_email, _notes, NULLIF(_duration_days, 0), NULL)
    RETURNING * INTO new_lic;
  END IF;

  RETURN new_lic;
END;
$$;

-- 7. Allow sub-users to SELECT their parent's apps (so they can pick one to mint against)
CREATE POLICY "sub users view parent apps"
ON public.apps
FOR SELECT TO authenticated
USING (user_id = public.get_parent_user(auth.uid()));

-- And see parent's licenses (read-only)
CREATE POLICY "sub users view parent licenses"
ON public.licenses
FOR SELECT TO authenticated
USING (user_id = public.get_parent_user(auth.uid()));