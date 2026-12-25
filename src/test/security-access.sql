-- Read-only regression checks for the selected access-control fixes.
-- All result columns must be true on Lovable Cloud.
SELECT
  NOT has_column_privilege('authenticated', 'public.profiles', 'parent_user_id', 'UPDATE') AS membership_protected,
  NOT has_column_privilege('authenticated', 'public.profiles', 'user_id', 'UPDATE') AS profile_owner_protected,
  has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE') AS profile_editing_preserved,
  NOT has_table_privilege('authenticated', 'public.licenses', 'INSERT') AS direct_license_insert_denied,
  has_function_privilege('authenticated', 'public.generate_license(uuid,text,text,text,integer)', 'EXECUTE') AS generation_preserved,
  position('pg_advisory_xact_lock' in pg_get_functiondef('public.generate_license(uuid,text,text,text,integer)'::regprocedure)) > 0 AS concurrent_quota_lock,
  position('user_roles' in pg_get_functiondef('public.handle_new_user()'::regprocedure)) = 0 AS signup_does_not_grant_roles,
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('forum_votes', 'app_settings') AND cmd IN ('SELECT', 'ALL') AND qual = 'true') AS broad_read_policies_removed;