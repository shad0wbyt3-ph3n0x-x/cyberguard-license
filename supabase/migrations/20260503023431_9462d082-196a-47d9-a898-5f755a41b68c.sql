-- Enable realtime for all user-facing tables so the UI auto-updates
ALTER TABLE public.apps REPLICA IDENTITY FULL;
ALTER TABLE public.licenses REPLICA IDENTITY FULL;
ALTER TABLE public.validation_logs REPLICA IDENTITY FULL;
ALTER TABLE public.sub_user_invites REPLICA IDENTITY FULL;
ALTER TABLE public.profiles REPLICA IDENTITY FULL;
ALTER TABLE public.subscriptions REPLICA IDENTITY FULL;
ALTER TABLE public.user_roles REPLICA IDENTITY FULL;
ALTER TABLE public.integration_credentials REPLICA IDENTITY FULL;
ALTER TABLE public.license_sessions REPLICA IDENTITY FULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['apps','licenses','validation_logs','sub_user_invites','profiles','subscriptions','user_roles','integration_credentials','license_sessions']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END$$;