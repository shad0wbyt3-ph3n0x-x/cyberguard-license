// Owner-only management of payment provider credentials.
// Encrypts the secret config with AES-GCM (LICENSE_HMAC_SECRET) before storing.
// Never returns plaintext secrets back to the client.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  corsHeaders, encryptSecret, toHexBytea, readJsonStrict, rateLimit,
} from "../_shared/security.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;
const MASTER = Deno.env.get("LICENSE_HMAC_SECRET")!;

const ALLOWED: Record<string, { secret: string[]; pub: string[] }> = {
  stripe:  { secret: ["secret_key", "webhook_secret"], pub: ["publishable_key", "price_id_pro", "price_id_business"] },
  shopify: { secret: ["admin_token", "storefront_token"], pub: ["shop_domain"] },
};

function isValidStripePriceId(value: string) {
  return value === "" || /^price_[A-Za-z0-9_]+$/.test(value.trim());
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ ok: false, error: "no_auth" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
    const { data: u } = await userClient.auth.getUser();
    const user = u?.user;
    if (!user) return json({ ok: false, error: "invalid_session" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { data: isOwner } = await admin.rpc("is_platform_owner", { _user_id: user.id });
    if (!isOwner) return json({ ok: false, error: "not_owner" }, 403);

    if (!(await rateLimit(admin, `integ:${user.id}`, 30, 60))) return json({ ok: false, error: "rate_limited" }, 429);

    const body = await readJsonStrict(req) as Record<string, unknown>;
    const action = String(body.action ?? "");
    const provider = String(body.provider ?? "");
    if (!ALLOWED[provider]) return json({ ok: false, error: "invalid_provider" }, 400);

    if (action === "list") {
      const { data } = await admin
        .from("integration_credentials")
        .select("provider, enabled, updated_at, config");
      const safe = (data ?? []).map((r) => {
        const cfg = (r.config ?? {}) as Record<string, string>;
        const meta: Record<string, string | boolean> = {};
        for (const k of ALLOWED[r.provider]?.pub ?? []) if (cfg[k]) meta[k] = cfg[k];
        for (const k of ALLOWED[r.provider]?.secret ?? []) meta[`${k}_set`] = !!cfg[`${k}_mask`];
        return { provider: r.provider, enabled: r.enabled, updated_at: r.updated_at, meta };
      });
      return json({ ok: true, items: safe });
    }

    if (action === "save") {
      const fields = (body.fields ?? {}) as Record<string, string>;
      const allow = ALLOWED[provider];

      // Load existing row
      const { data: existing } = await admin
        .from("integration_credentials").select("*").eq("provider", provider).maybeSingle();

      const cfg: Record<string, string> = { ...((existing?.config as Record<string, string>) ?? {}) };
      const secretsBlob: Record<string, string> = {};

      // Decrypt existing if present so we preserve unmodified secrets
      if (existing?.config_enc) {
        try {
          const { decryptSecret, unpackSecretBytea } = await import("../_shared/security.ts");
          const plain = await decryptSecret(MASTER, unpackSecretBytea(existing.config_enc));
          Object.assign(secretsBlob, JSON.parse(plain));
        } catch (_) { /* ignore */ }
      }

      // Public fields go in cfg JSON (non-sensitive)
      for (const k of allow.pub) {
        if (typeof fields[k] === "string") {
          if (fields[k].length > 512) return json({ ok: false, error: `too_long:${k}` }, 400);
          const value = fields[k].trim();
          if (provider === "stripe" && k.startsWith("price_id_") && !isValidStripePriceId(value)) {
            return json({ ok: false, error: `${k}_must_start_with_price_` }, 400);
          }
          cfg[k] = value;
        }
      }
      // Secret fields go encrypted; store only a "_mask" marker (last 4) in cfg
      for (const k of allow.secret) {
        const v = fields[k];
        if (typeof v === "string" && v.length > 0) {
          if (v.length > 512) return json({ ok: false, error: `too_long:${k}` }, 400);
          secretsBlob[k] = v;
          cfg[`${k}_mask`] = "****" + v.slice(-4);
        }
      }

      const enc = await encryptSecret(MASTER, JSON.stringify(secretsBlob));
      const { error } = await admin
        .from("integration_credentials")
        .upsert({
          provider,
          enabled: existing?.enabled ?? false,
          config: cfg,
          config_enc: toHexBytea(enc) as unknown as string,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: "provider" });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "toggle") {
      const enabled = !!body.enabled;
      const { error } = await admin
        .from("integration_credentials")
        .update({ enabled, updated_by: user.id, updated_at: new Date().toISOString() })
        .eq("provider", provider);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "clear") {
      const { error } = await admin.from("integration_credentials").delete().eq("provider", provider);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ ok: false, error: "invalid_action" }, 400);
  } catch (e) {
    console.error("manage-integration error", e);
    return json({ ok: false, error: e instanceof Error ? e.message : "server_error" }, 500);
  }
});
