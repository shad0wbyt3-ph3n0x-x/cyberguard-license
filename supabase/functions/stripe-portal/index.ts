// Opens a Stripe Billing Portal session for the current user (cancel / update payment method).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import Stripe from "https://esm.sh/stripe@17.7.0?target=denonext";
import { decryptSecret, unpackSecretBytea } from "../_shared/security.ts";

const MASTER = Deno.env.get("LICENSE_HMAC_SECRET")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ ok: false, error: "no_auth" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: u } = await userClient.auth.getUser();
    const user = u?.user;
    if (!user?.email) return json({ ok: false, error: "invalid_session" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { data: integ } = await admin
      .from("integration_credentials")
      .select("config, config_enc, enabled")
      .eq("provider", "stripe")
      .maybeSingle();

    let secretKey: string | undefined;
    if (integ?.enabled) {
      if (integ.config_enc) {
        try {
          const blob = JSON.parse(await decryptSecret(MASTER, unpackSecretBytea(integ.config_enc)));
          secretKey = blob.secret_key;
        } catch { /* */ }
      }
      if (!secretKey) secretKey = (integ.config as Record<string, string> | null)?.secret_key;
    }
    if (!secretKey) return json({ ok: false, error: "stripe_not_configured" }, 503);

    const { data: sub } = await admin
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();

    const stripe = new Stripe(cfg.secret_key, { apiVersion: "2024-11-20.acacia" });
    let customerId = sub?.stripe_customer_id;
    if (!customerId) {
      const list = await stripe.customers.list({ email: user.email, limit: 1 });
      customerId = list.data[0]?.id ?? null;
    }
    if (!customerId) return json({ ok: false, error: "no_customer" }, 404);

    const origin = req.headers.get("origin") ?? "https://cyberguard-license.lovable.app";
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/dashboard`,
    });
    return json({ ok: true, url: portal.url });
  } catch (e) {
    console.error("billing-portal error:", e);
    return json({ ok: false, error: e instanceof Error ? e.message : "server_error" }, 500);
  }
});
