CREATE POLICY "super admins update all subscriptions"
ON public.subscriptions
FOR UPDATE
TO authenticated
USING (public.is_super_admin(auth.uid()))
WITH CHECK (public.is_super_admin(auth.uid()));