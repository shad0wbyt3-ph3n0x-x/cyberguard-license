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

-- Selected revocation, helper-function, payment, and forum-score fixes.
SELECT
  NOT has_function_privilege('anon', 'public.get_parent_user(uuid)', 'EXECUTE') AS parent_lookup_anonymous_denied,
  has_function_privilege('authenticated', 'public.get_parent_user(uuid)', 'EXECUTE') AS parent_lookup_rls_preserved,
  position('sub_user_invites' in pg_get_functiondef('public.get_parent_user(uuid)'::regprocedure)) > 0 AS parent_lookup_requires_invite,
  position('auth.uid()' in pg_get_functiondef('public.get_parent_user(uuid)'::regprocedure)) > 0 AS parent_lookup_bound_to_caller,
  NOT has_function_privilege('anon', 'public.check_rate_limit(text,integer,integer)', 'EXECUTE') AS rate_limit_anonymous_denied,
  NOT has_function_privilege('authenticated', 'public.check_rate_limit(text,integer,integer)', 'EXECUTE') AS rate_limit_users_denied,
  has_function_privilege('service_role', 'public.check_rate_limit(text,integer,integer)', 'EXECUTE') AS rate_limit_server_preserved,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'revoke_sub_user_access_on_invite_delete') AS removal_trigger_present,
  NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.parent_user_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.sub_user_invites i
        WHERE i.child_user_id = p.user_id
          AND i.parent_user_id = p.parent_user_id
          AND i.status = 'accepted'
      )
  ) AS stale_parent_links_removed,
  NOT has_column_privilege('authenticated', 'public.forum_threads', 'score', 'INSERT') AS thread_score_insert_denied,
  NOT has_column_privilege('authenticated', 'public.forum_threads', 'score', 'UPDATE') AS thread_score_update_denied,
  has_column_privilege('authenticated', 'public.forum_threads', 'body', 'INSERT') AS thread_posting_preserved,
  has_column_privilege('authenticated', 'public.forum_threads', 'body', 'UPDATE') AS thread_editing_preserved,
  NOT has_column_privilege('authenticated', 'public.forum_replies', 'score', 'INSERT') AS reply_score_insert_denied,
  NOT has_column_privilege('authenticated', 'public.forum_replies', 'score', 'UPDATE') AS reply_score_update_denied,
  has_column_privilege('authenticated', 'public.forum_replies', 'body', 'INSERT') AS reply_posting_preserved,
  has_column_privilege('authenticated', 'public.forum_replies', 'body', 'UPDATE') AS reply_editing_preserved;
