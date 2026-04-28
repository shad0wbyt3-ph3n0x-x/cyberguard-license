CREATE OR REPLACE FUNCTION public.has_staff_role(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('super_admin', 'admin')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.has_staff_role(UUID) FROM PUBLIC, anon;

DROP POLICY IF EXISTS "super admins view all profiles" ON public.profiles;
CREATE POLICY "staff view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.has_staff_role(auth.uid()));

DROP POLICY IF EXISTS "super admins view all subscriptions" ON public.subscriptions;
CREATE POLICY "staff view all subscriptions" ON public.subscriptions
  FOR SELECT TO authenticated USING (public.has_staff_role(auth.uid()));

DROP POLICY IF EXISTS "super admins view all apps" ON public.apps;
CREATE POLICY "staff view all apps" ON public.apps
  FOR SELECT TO authenticated USING (public.has_staff_role(auth.uid()));

DROP POLICY IF EXISTS "super admins view all licenses" ON public.licenses;
CREATE POLICY "staff view all licenses" ON public.licenses
  FOR SELECT TO authenticated USING (public.has_staff_role(auth.uid()));

DROP POLICY IF EXISTS "super admins view all logs" ON public.validation_logs;
CREATE POLICY "staff view all logs" ON public.validation_logs
  FOR SELECT TO authenticated USING (public.has_staff_role(auth.uid()));