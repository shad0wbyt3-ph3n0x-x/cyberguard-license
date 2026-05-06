
-- 1. Remove sensitive tables from realtime publication (no-op if not present)
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.license_sessions; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.integration_credentials; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.nonces; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.license_blocklist; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.validation_logs; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.rate_limits; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.subscriptions; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.user_roles; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime DROP TABLE public.app_settings; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- 2. Encrypted integration credentials
ALTER TABLE public.integration_credentials
  ADD COLUMN IF NOT EXISTS config_enc bytea;

-- Wipe plaintext to remove the leaked-secret risk; owner must re-enter keys via the secured edge function
UPDATE public.integration_credentials SET config = '{}'::jsonb WHERE config <> '{}'::jsonb;

-- 3. Fix function search_path
CREATE OR REPLACE FUNCTION public.duration_bucket(_days integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN _days IS NULL OR _days = 0 THEN 'lifetime'
    WHEN _days = 1 THEN 'day'
    WHEN _days = 7 THEN 'week'
    WHEN _days = 30 THEN 'month'
    WHEN _days = 90 THEN '3month'
    ELSE NULL
  END
$function$;

-- 4. Server-side license quota enforcement in generate_license
CREATE OR REPLACE FUNCTION public.generate_license(_app_id uuid, _license_key text, _customer_email text, _notes text, _duration_days integer)
 RETURNS licenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  parent uuid;
  bucket text;
  inv record;
  new_lic public.licenses;
  app_owner uuid;
  owner_uid uuid;
  owner_tier text;
  owner_status text;
  current_count int;
  max_licenses int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;

  SELECT user_id INTO app_owner FROM public.apps WHERE id = _app_id;
  IF app_owner IS NULL THEN RAISE EXCEPTION 'app_not_found'; END IF;

  parent := public.get_parent_user(uid);
  owner_uid := COALESCE(parent, uid);

  -- Look up the owning account's plan
  SELECT tier::text, status::text INTO owner_tier, owner_status
    FROM public.subscriptions WHERE user_id = owner_uid;
  IF owner_tier IS NULL THEN owner_tier := 'free'; END IF;

  max_licenses := CASE owner_tier
    WHEN 'free'     THEN 10
    WHEN 'pro'      THEN 1000
    WHEN 'business' THEN 100000
    ELSE 10
  END;

  SELECT COUNT(*) INTO current_count FROM public.licenses WHERE user_id = owner_uid;
  IF current_count >= max_licenses THEN
    RAISE EXCEPTION 'tier_quota_exceeded:licenses:%:%', owner_tier, max_licenses;
  END IF;

  IF parent IS NOT NULL THEN
    IF app_owner <> parent THEN RAISE EXCEPTION 'app_not_owned_by_parent'; END IF;

    bucket := public.duration_bucket(_duration_days);
    IF bucket IS NULL THEN RAISE EXCEPTION 'invalid_duration_for_sub_user'; END IF;

    SELECT * INTO inv FROM public.sub_user_invites
      WHERE parent_user_id = parent AND child_user_id = uid AND status = 'accepted'
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'no_active_invite'; END IF;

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

    INSERT INTO public.licenses (app_id, user_id, license_key, customer_email, notes, duration_days, expires_at)
    VALUES (_app_id, parent, _license_key, _customer_email, _notes, NULLIF(_duration_days, 0), NULL)
    RETURNING * INTO new_lic;
  ELSE
    IF app_owner <> uid THEN RAISE EXCEPTION 'app_not_owned'; END IF;
    INSERT INTO public.licenses (app_id, user_id, license_key, customer_email, notes, duration_days, expires_at)
    VALUES (_app_id, uid, _license_key, _customer_email, _notes, NULLIF(_duration_days, 0), NULL)
    RETURNING * INTO new_lic;
  END IF;

  RETURN new_lic;
END;
$function$;

-- 5. Server-side sub-user invite quota: enforce a max per tier via trigger on insert
CREATE OR REPLACE FUNCTION public.enforce_sub_user_invite_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  parent_tier text;
  current_count int;
  max_invites int;
BEGIN
  SELECT tier::text INTO parent_tier FROM public.subscriptions WHERE user_id = NEW.parent_user_id;
  IF parent_tier IS NULL THEN parent_tier := 'free'; END IF;

  max_invites := CASE parent_tier
    WHEN 'free'     THEN 0
    WHEN 'pro'      THEN 5
    WHEN 'business' THEN 50
    ELSE 0
  END;

  SELECT COUNT(*) INTO current_count
    FROM public.sub_user_invites
    WHERE parent_user_id = NEW.parent_user_id;

  IF current_count >= max_invites THEN
    RAISE EXCEPTION 'tier_quota_exceeded:sub_users:%:%', parent_tier, max_invites;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_sub_user_invite_quota ON public.sub_user_invites;
CREATE TRIGGER trg_enforce_sub_user_invite_quota
  BEFORE INSERT ON public.sub_user_invites
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sub_user_invite_quota();

-- 6. Restrictive policies preventing child users from ever writing to sub_user_invites
DROP POLICY IF EXISTS "deny child writes" ON public.sub_user_invites;
CREATE POLICY "deny child writes"
  ON public.sub_user_invites
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() <> COALESCE(child_user_id, '00000000-0000-0000-0000-000000000000'::uuid)
         OR auth.uid() = parent_user_id)
  WITH CHECK (auth.uid() = parent_user_id);
