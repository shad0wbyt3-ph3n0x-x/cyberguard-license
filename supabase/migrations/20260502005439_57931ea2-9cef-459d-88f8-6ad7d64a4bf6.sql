-- Integration credentials table (owner-only)
CREATE TABLE public.integration_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL UNIQUE,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_credentials ENABLE ROW LEVEL SECURITY;

-- Helper: is the caller the platform owner (the very first super_admin)?
CREATE OR REPLACE FUNCTION public.is_platform_owner(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ur.role = 'super_admin'
      AND ur.created_at = (
        SELECT MIN(created_at) FROM public.user_roles WHERE role = 'super_admin'
      )
  )
$$;

CREATE POLICY "owner reads integrations"
  ON public.integration_credentials FOR SELECT
  TO authenticated
  USING (public.is_platform_owner(auth.uid()));

CREATE POLICY "owner inserts integrations"
  ON public.integration_credentials FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_owner(auth.uid()));

CREATE POLICY "owner updates integrations"
  ON public.integration_credentials FOR UPDATE
  TO authenticated
  USING (public.is_platform_owner(auth.uid()))
  WITH CHECK (public.is_platform_owner(auth.uid()));

CREATE POLICY "owner deletes integrations"
  ON public.integration_credentials FOR DELETE
  TO authenticated
  USING (public.is_platform_owner(auth.uid()));

CREATE TRIGGER trg_integration_credentials_updated
  BEFORE UPDATE ON public.integration_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();