REVOKE UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT attname FROM pg_attribute WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped LOOP
    EXECUTE format('REVOKE UPDATE (%I) ON public.profiles FROM PUBLIC, anon, authenticated', c.attname);
  END LOOP;
END $$;
GRANT UPDATE (display_name, email, updated_at) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.subscriptions (user_id, tier, status)
  VALUES (NEW.id, 'free', 'active') ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "users insert own licenses" ON public.licenses;
REVOKE INSERT ON public.licenses FROM PUBLIC, anon, authenticated;
-- The generation function retains its existing plan limits and sub-user quotas.
-- Serialize the count and insert for each owning account to prevent concurrent bypass.
DO $$
DECLARE definition text;
BEGIN
  definition := pg_get_functiondef('public.generate_license(uuid,text,text,text,integer)'::regprocedure);
  IF position('owner_uid := COALESCE(parent, uid);' in definition) = 0 THEN
    RAISE EXCEPTION 'Expected generation function not found';
  END IF;
  definition := replace(definition,
    'owner_uid := COALESCE(parent, uid);',
    'owner_uid := COALESCE(parent, uid);' || E'\n  PERFORM pg_advisory_xact_lock(hashtextextended(owner_uid::text, 0));');
  EXECUTE definition;
END $$;
REVOKE EXECUTE ON FUNCTION public.generate_license(uuid,text,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_license(uuid,text,text,text,integer) TO authenticated, service_role;

DROP POLICY IF EXISTS "auth read votes" ON public.forum_votes;
-- The existing user-manages-own-vote policy still permits reading one's own votes.
DROP POLICY IF EXISTS "anyone reads settings" ON public.app_settings;
CREATE POLICY "public reads theme" ON public.app_settings FOR SELECT TO anon USING (key = 'theme');
CREATE POLICY "members read theme or administer settings" ON public.app_settings FOR SELECT TO authenticated
USING (key = 'theme' OR (select public.is_super_admin((select auth.uid()))));

-- Regression assertions run against the effective database privileges.
DO $$
BEGIN
  IF has_column_privilege('authenticated', 'public.profiles', 'parent_user_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.profiles', 'user_id', 'UPDATE') THEN
    RAISE EXCEPTION 'Account membership remains client writable';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE') THEN
    RAISE EXCEPTION 'Display name editing must remain allowed';
  END IF;
  IF has_table_privilege('authenticated', 'public.licenses', 'INSERT') THEN
    RAISE EXCEPTION 'Direct license inserts remain allowed';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.generate_license(uuid,text,text,text,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Normal license generation must remain allowed';
  END IF;
  IF position('user_roles' in pg_get_functiondef('public.handle_new_user()'::regprocedure)) > 0 THEN
    RAISE EXCEPTION 'Signup must not award roles';
  END IF;
END $$;