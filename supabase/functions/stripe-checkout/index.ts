// Creates a Stripe Checkout session for tier upgrades using the owner-configured Stripe secret_key.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import Stripe from "https://esm.sh/stripe@17.7.0?target=denonext";
import { decryptSecret, unpackSecretBytea } from "../_shared/security.ts";
import { getCheckoutOrigin } from "./origin.ts";

const MASTER = Deno.env.get("LICENSE_HMAC_SECRET")!;
async function loadStripeSecrets(admin: ReturnType<typeof createClient>) {
  const { data: integ } = await admin.from("integration_credentials")
    .select("config, config_enc, enabled").eq("provider", "stripe").maybeSingle();
  if (!integ?.enabled) return null;
  let blob: Record<string, string> = {};
  if (integ.config_enc) {
    try { blob = JSON.parse(await decryptSecret(MASTER, unpackSecretBytea(integ.config_enc))); } catch { /* */ }
  }
  // Fall back to legacy plaintext config (pre-migration)
  const cfg = (integ.config as Record<string, string>) ?? {};
  return { ...cfg, ...blob };
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

const TIER_PRICES = {
  pro: { amount: 1000, name: "Sentinel PRO (Yearly)" },            // $10.00/yr
  business: { amount: 2499, name: "Sentinel BUSINESS (Yearly)" },  // $24.99/yr
} as const;

type Tier = keyof typeof TIER_PRICES;

function validStripePriceId(value: unknown) {
  const id = typeof value === "string" ? value.trim() : "";
  return /^price_[A-Za-z0-9_]+$/.test(id) ? id : undefined;
}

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

    const body = await req.json().catch(() => ({}));
    const tier = String(body.tier ?? "") as Tier;
    if (!TIER_PRICES[tier]) return json({ ok: false, error: "invalid_tier" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    const secrets = await loadStripeSecrets(admin);
    const secretKey = secrets?.secret_key;
    if (!secretKey) {
      return json({ ok: false, error: "stripe_not_configured" }, 503);
    }

    const stripe = new Stripe(secretKey, { apiVersion: "2024-11-20.acacia" });

    // Reuse existing customer if any
    let customerId: string | undefined;
    const { data: sub } = await admin
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();
    customerId = sub?.stripe_customer_id ?? undefined;
    if (!customerId) {
      const list = await stripe.customers.list({ email: user.email, limit: 1 });
      customerId = list.data[0]?.id;
    }

    const origin = getCheckoutOrigin(req);
    const tierInfo = TIER_PRICES[tier];

    const configuredPriceId = tier === "pro" ? secrets?.price_id_pro : secrets?.price_id_business;
    const priceId = validStripePriceId(configuredPriceId);
    if (configuredPriceId && !priceId) {
      console.warn(`Ignoring invalid Stripe price id for ${tier}; expected price_...`);
    }
    const lineItem = priceId
      ? { quantity: 1, price: priceId }
      : {
          quantity: 1,
          price_data: {
            currency: "usd",
            recurring: { interval: "year" as const },
            unit_amount: tierInfo.amount,
            product_data: { name: tierInfo.name },
          },
        };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      line_items: [lineItem],
      client_reference_id: user.id,
      metadata: { user_id: user.id, tier },
      subscription_data: { metadata: { user_id: user.id, tier } },
      success_url: `${origin}/dashboard?upgraded=${tier}`,
      cancel_url: `${origin}/pricing?canceled=1`,
      allow_promotion_codes: true,
    });

    return json({ ok: true, url: session.url });
  } catch (e) {
    console.error("stripe-checkout error:", e);
    return json({ ok: false, error: e instanceof Error ? e.message : "server_error" }, 500);
  }
});
