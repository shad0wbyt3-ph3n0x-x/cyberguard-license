CREATE TABLE IF NOT EXISTS public.license_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL,
  app_id uuid NOT NULL,
  user_id uuid NOT NULL,
  session_token text NOT NULL UNIQUE,
  current_signing_key text NOT NULL,
  hwid text NOT NULL,
  bound_ip text NOT NULL,
  bound_country text,
  bound_ua_hash text NOT NULL,
  request_count int NOT NULL DEFAULT 0,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  revoked boolean NOT NULL DEFAULT false,
  revoked_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_license ON public.license_sessions(license_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON public.license_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_sessions_active ON public.license_sessions(license_id, revoked, expires_at);

ALTER TABLE public.license_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users view own sessions"
ON public.license_sessions FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "staff view all sessions"
ON public.license_sessions FOR SELECT TO authenticated
USING (public.has_staff_role(auth.uid()));

-- Permanent device blocklist
CREATE TABLE IF NOT EXISTS public.license_blocklist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key text NOT NULL,
  hwid text,
  ip text,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_blocklist_license_hwid ON public.license_blocklist(license_key, hwid);

ALTER TABLE public.license_blocklist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff view blocklist"
ON public.license_blocklist FOR SELECT TO authenticated
USING (public.has_staff_role(auth.uid()));

CREATE POLICY "owner views own license blocks"
ON public.license_blocklist FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.licenses l WHERE l.license_key = license_blocklist.license_key AND l.user_id = auth.uid()));