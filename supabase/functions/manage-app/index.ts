// App management: create, rotate secret, revoke
// Returns the plaintext HMAC secret EXACTLY ONCE on create or rotate.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MASTER_KEY = Deno.env.get("LICENSE_HMAC_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

// Tier limits
const LIMITS = {
  free: { apps: 1, licenses: 25 },
  pro: { apps: 5, licenses: Infinity },
  business: { apps: Infinity, licenses: Infinity },
} as const;

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function deriveAesKey(master: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(master));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptSecret(plaintext: string): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(MASTER_KEY);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return out;
}

function toHexLiteral(bytes: Uint8Array): string {
  // Postgres bytea hex format: "\\x..."
  return "\\x" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonErr(401, "no_auth");

    // Verify caller identity using anon client + JWT
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: u } = await userClient.auth.getUser();
    const user = u?.user;
    if (!user) return jsonErr(401, "invalid_session");

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const body = await req.json();
    const action = body.action as string;

    if (action === "create_app") {
      // Enforce tier limit
      const { data: sub } = await admin.from("subscriptions").select("tier, status")
        .eq("user_id", user.id).maybeSingle();
      const tier = (sub?.tier ?? "free") as keyof typeof LIMITS;
      const { count } = await admin.from("apps").select("id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if ((count ?? 0) >= LIMITS[tier].apps) {
        return jsonErr(403, `tier_limit_apps_${tier}`);
      }

      const name = String(body.name ?? "").trim().slice(0, 100);
      const description = String(body.description ?? "").trim().slice(0, 500) || null;
      const customSecret = body.custom_secret ? String(body.custom_secret) : null;
      if (!name) return jsonErr(400, "name_required");
      if (customSecret && (customSecret.length < 32 || customSecret.length > 256)) {
        return jsonErr(400, "secret_must_be_32_to_256_chars");
      }

      const apiKeyId = "stnl_" + randomHex(12);
      const plaintext = customSecret ?? randomHex(32); // 64-char hex = 256 bits
      const enc = await encryptSecret(plaintext);

      const { data: created, error } = await admin.from("apps").insert({
        user_id: user.id,
        name, description,
        api_key_id: apiKeyId,
        hmac_secret_enc: toHexLiteral(enc),
      }).select("id, name, api_key_id").single();
      if (error) return jsonErr(500, error.message);

      return json({
        ok: true,
        app: created,
        // PLAINTEXT — show once in UI
        hmac_secret: plaintext,
      });
    }

    if (action === "rotate_secret") {
      const appId = String(body.app_id ?? "");
      const customSecret = body.custom_secret ? String(body.custom_secret) : null;
      if (customSecret && (customSecret.length < 32 || customSecret.length > 256)) {
        return jsonErr(400, "secret_must_be_32_to_256_chars");
      }
      // Confirm ownership
      const { data: app } = await admin.from("apps").select("id, secret_version")
        .eq("id", appId).eq("user_id", user.id).maybeSingle();
      if (!app) return jsonErr(404, "app_not_found");

      const plaintext = customSecret ?? randomHex(32);
      const enc = await encryptSecret(plaintext);
      const { error } = await admin.from("apps").update({
        hmac_secret_enc: toHexLiteral(enc),
        secret_version: app.secret_version + 1,
        secret_set_at: new Date().toISOString(),
      }).eq("id", appId);
      if (error) return jsonErr(500, error.message);

      return json({ ok: true, hmac_secret: plaintext });
    }

    return jsonErr(400, "unknown_action");
  } catch (e) {
    console.error(e);
    return jsonErr(500, "server_error");
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function jsonErr(status: number, error: string) {
  return json({ ok: false, error }, status);
}
