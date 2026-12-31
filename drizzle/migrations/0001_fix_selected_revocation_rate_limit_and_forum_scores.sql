CREATE OR REPLACE FUNCTION public.get_parent_user(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p.parent_user_id
  FROM public.profiles p
  JOIN public.sub_user_invites i
    ON i.parent_user_id = p.parent_user_id
   AND i.child_user_id = p.user_id
   AND i.status = 'accepted'
  WHERE p.user_id = _user_id
    AND _user_id = auth.uid()
  LIMIT 1
$function$;

REVOKE EXECUTE ON FUNCTION public.get_parent_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_parent_user(uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.revoke_sub_user_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.child_user_id IS NOT NULL THEN
    UPDATE public.profiles
       SET parent_user_id = NULL, updated_at = now()
     WHERE user_id = OLD.child_user_id
       AND parent_user_id = OLD.parent_user_id;
  END IF;
  RETURN OLD;
END;
$function$;

CREATE TRIGGER revoke_sub_user_access_on_invite_delete
AFTER DELETE ON public.sub_user_invites
FOR EACH ROW EXECUTE FUNCTION public.revoke_sub_user_membership();

UPDATE public.profiles p
   SET parent_user_id = NULL, updated_at = now()
 WHERE p.parent_user_id IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.sub_user_invites i
      WHERE i.child_user_id = p.user_id
        AND i.parent_user_id = p.parent_user_id
        AND i.status = 'accepted'
   );

REVOKE INSERT, UPDATE ON public.forum_threads FROM authenticated;
REVOKE INSERT, UPDATE ON public.forum_replies FROM authenticated;

GRANT INSERT (user_id, category_id, title, body) ON public.forum_threads TO authenticated;
GRANT UPDATE (title, body, pinned, locked, hidden) ON public.forum_threads TO authenticated;
GRANT INSERT (thread_id, user_id, body) ON public.forum_replies TO authenticated;
GRANT UPDATE (body, hidden) ON public.forum_replies TO authenticated;