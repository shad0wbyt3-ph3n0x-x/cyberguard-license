// Stripe webhook — updates subscription tier based on Checkout / Subscription events.
// Uses owner-configured secret_key + webhook_secret from integration_credentials.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import Stripe from "https://esm.sh/stripe@17.7.0?target=denonext";
import { decryptSecret, unpackSecretBytea } from "../_shared/security.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MASTER = Deno.env.get("LICENSE_HMAC_SECRET")!;

function tierFromAmount(amount: number | null | undefined): "pro" | "business" | null {
  if (amount === 1000) return "pro";
  if (amount === 2499) return "business";
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const { data: integ } = await admin
    .from("integration_credentials")
    .select("config, config_enc, enabled")
    .eq("provider", "stripe")
    .maybeSingle();

  let secretKey: string | undefined;
  let webhookSecret: string | undefined;
  if (integ?.config_enc) {
    try {
      const blob = JSON.parse(await decryptSecret(MASTER, unpackSecretBytea(integ.config_enc)));
      secretKey = blob.secret_key; webhookSecret = blob.webhook_secret;
    } catch { /* */ }
  }
  const cfg = (integ?.config as Record<string, string> | null) ?? {};
  secretKey ??= cfg.secret_key;
  webhookSecret ??= cfg.webhook_secret;
  if (!secretKey || !webhookSecret) return new Response("stripe_not_configured", { status: 503 });

  const stripe = new Stripe(secretKey, { apiVersion: "2024-11-20.acacia" });
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  if (!sig) return new Response("no_signature", { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(raw, sig, webhookSecret);
  } catch (e) {
    console.error("signature verification failed:", e);
    return new Response("invalid_signature", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const userId = s.metadata?.user_id ?? s.client_reference_id;
        const tier = (s.metadata?.tier ?? "pro") as "pro" | "business";
        if (userId) {
          await admin.from("subscriptions").update({
            tier, status: "active",
            stripe_customer_id: typeof s.customer === "string" ? s.customer : null,
            stripe_subscription_id: typeof s.subscription === "string" ? s.subscription : null,
            cancel_at_period_end: false,
            updated_at: new Date().toISOString(),
          }).eq("user_id", userId);
        }
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.created": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        const amount = sub.items.data[0]?.price.unit_amount;
        const tier = tierFromAmount(amount);
        const periodEnd = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
        const status = sub.status === "active" || sub.status === "trialing" ? "active" : sub.status;
        const update: Record<string, unknown> = {
          status, current_period_end: periodEnd,
          cancel_at_period_end: !!sub.cancel_at_period_end,
          stripe_subscription_id: sub.id,
          stripe_customer_id: typeof sub.customer === "string" ? sub.customer : null,
          updated_at: new Date().toISOString(),
        };
        if (tier) update.tier = tier;
        if (userId) await admin.from("subscriptions").update(update).eq("user_id", userId);
        else if (typeof sub.customer === "string") {
          await admin.from("subscriptions").update(update).eq("stripe_customer_id", sub.customer);
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        const update = { tier: "free", status: "canceled", cancel_at_period_end: false, updated_at: new Date().toISOString() };
        if (userId) await admin.from("subscriptions").update(update).eq("user_id", userId);
        else if (typeof sub.customer === "string") {
          await admin.from("subscriptions").update(update).eq("stripe_customer_id", sub.customer);
        }
        break;
      }
    }
  } catch (e) {
    console.error("handler error:", e);
    return new Response("handler_error", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200, headers: { "Content-Type": "application/json" },
  });
});
