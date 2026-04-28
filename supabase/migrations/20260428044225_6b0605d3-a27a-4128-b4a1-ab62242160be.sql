-- ============================================
-- TEAR DOWN previous single-tenant model
-- ============================================
DROP TABLE IF EXISTS public.validation_logs CASCADE;
DROP TABLE IF EXISTS public.nonces CASCADE;
DROP TABLE IF EXISTS public.licenses CASCADE;
DROP TABLE IF EXISTS public.user_roles CASCADE;
DROP TYPE IF EXISTS public.app_role CASCADE;

-- pgcrypto for AES encryption of stored HMAC secrets
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- ============================================
-- SUBSCRIPTIONS
-- ============================================
CREATE TYPE public.subscription_tier AS ENUM ('free', 'pro', 'business');
CREATE TYPE public.subscription_status AS ENUM ('active', 'past_due', 'canceled', 'incomplete');

CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  tier subscription_tier NOT NULL DEFAULT 'free',
  status subscription_status NOT NULL DEFAULT 'active',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users view own subscription" ON public.subscriptions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- INSERT/UPDATE happen through service role only (webhook + new-user trigger)

CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- APPS (per-tenant, per-application)
-- ============================================
CREATE TABLE public.apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  api_key_id TEXT NOT NULL UNIQUE,        -- public; clients send this
  hmac_secret_enc BYTEA NOT NULL,         -- AES-encrypted plaintext (server only)
  secret_version INT NOT NULL DEFAULT 1,
  secret_set_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'active',  -- active | revoked
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_apps_user ON public.apps(user_id);
CREATE INDEX idx_apps_api_key_id ON public.apps(api_key_id);

-- IMPORTANT: do not expose hmac_secret_enc through PostgREST. Revoke column access.
REVOKE SELECT (hmac_secret_enc) ON public.apps FROM anon, authenticated;

CREATE POLICY "users view own apps" ON public.apps
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users insert own apps" ON public.apps
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own apps" ON public.apps
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users delete own apps" ON public.apps
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER update_apps_updated_at BEFORE UPDATE ON public.apps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- LICENSES (now scoped to an app)
-- ============================================
CREATE TABLE public.licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  license_key TEXT NOT NULL UNIQUE,
  customer_email TEXT,
  notes TEXT,
  hwid TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  last_validated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_licenses_app ON public.licenses(app_id);
CREATE INDEX idx_licenses_user ON public.licenses(user_id);
CREATE INDEX idx_licenses_key ON public.licenses(license_key);

CREATE POLICY "users view own licenses" ON public.licenses
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users insert own licenses" ON public.licenses
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own licenses" ON public.licenses
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users delete own licenses" ON public.licenses
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER update_licenses_updated_at BEFORE UPDATE ON public.licenses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================
-- NONCES (anti-replay) — scoped per app
-- ============================================
CREATE TABLE public.nonces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  license_key TEXT NOT NULL,
  used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '5 minutes'),
  UNIQUE (app_id, nonce)
);
ALTER TABLE public.nonces ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_nonces_expires ON public.nonces(expires_at);
-- service role only

-- ============================================
-- VALIDATION LOGS (per app)
-- ============================================
CREATE TABLE public.validation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID REFERENCES public.apps(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  license_key TEXT,
  hwid TEXT,
  ip TEXT,
  success BOOLEAN NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.validation_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_logs_app_created ON public.validation_logs(app_id, created_at DESC);

CREATE POLICY "users view own logs" ON public.validation_logs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- ============================================
-- New-user signup: create profile + free subscription
-- ============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.subscriptions (user_id, tier, status)
  VALUES (NEW.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END; $$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Backfill subscriptions for any existing users
INSERT INTO public.subscriptions (user_id, tier, status)
SELECT id, 'free', 'active' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- Drop old admin-only policy on profiles (no admin role anymore)
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;