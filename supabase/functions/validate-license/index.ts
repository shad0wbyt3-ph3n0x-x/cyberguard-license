// Multi-tenant license validation
// Lookup app by api_key_id, decrypt its HMAC secret, verify request, enforce HWID + expiry.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MASTER_KEY = Deno.env.get("LICENSE_HMAC_SECRET")!; // master encryption key
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TIMESTAMP_WINDOW_SEC = 30;

// ---- crypto helpers ----
async function hmacHex(secret: string, msg: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function deriveAesKey(master: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(master));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function decryptSecret(packed: Uint8Array): Promise<string> {
  // Layout: iv(12) || ciphertext+tag
  const iv = packed.slice(0, 12);
  const data = packed.slice(12);
  const key = await deriveAesKey(MASTER_KEY);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plain);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  const log = async (
    appId: string | null,
    userId: string | null,
    key: string | null,
    hwid: string | null,
    success: boolean,
    reason: string,
  ) => {
    await supabase.from("validation_logs").insert({
      app_id: appId, user_id: userId, license_key: key, hwid, ip, success, reason,
    });
  };

  const respond = async (
    status: number,
    payload: Record<string, unknown>,
    nonce: string | null,
    secret: string | null,
  ) => {
    const body: Record<string, unknown> = { ...payload, server_time: Math.floor(Date.now() / 1000) };
    if (nonce && secret) {
      const sigPayload = `${nonce}|${JSON.stringify(payload)}|${body.server_time}`;
      body.signature = await hmacHex(secret, sigPayload);
      body.nonce = nonce;
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  };

  try {
    const { api_key_id, license_key, hwid, nonce, timestamp, signature } = await req.json();

    if (!api_key_id || !license_key || !hwid || !nonce || !timestamp || !signature) {
      return respond(400, { valid: false, error: "missing_fields" }, null, null);
    }

    // Lookup app + encrypted secret via service role (bypasses column REVOKE)
    const { data: app } = await supabase
      .from("apps")
      .select("id, user_id, status, hmac_secret_enc")
      .eq("api_key_id", api_key_id)
      .maybeSingle();

    if (!app) {
      await log(null, null, license_key, hwid, false, "unknown_api_key");
      return respond(404, { valid: false, error: "unknown_api_key" }, null, null);
    }
    if (app.status !== "active") {
      await log(app.id, app.user_id, license_key, hwid, false, "app_revoked");
      return respond(403, { valid: false, error: "app_revoked" }, null, null);
    }

    // Decrypt secret. Supabase returns bytea as "\\x..." hex string.
    let secret: string;
    try {
      const hex = String(app.hmac_secret_enc).replace(/^\\?x/, "");
      const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
      secret = await decryptSecret(bytes);
    } catch (e) {
      console.error("decrypt failed", e);
      await log(app.id, app.user_id, license_key, hwid, false, "secret_decrypt_failed");
      return respond(500, { valid: false, error: "server_error" }, null, null);
    }

    // 1. Timestamp freshness
    const ts = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_WINDOW_SEC) {
      await log(app.id, app.user_id, license_key, hwid, false, "stale_timestamp");
      return respond(401, { valid: false, error: "stale_timestamp" }, nonce, secret);
    }

    // 2. HMAC verification (over api_key_id|license_key|hwid|nonce|timestamp)
    const expected = await hmacHex(secret, `${api_key_id}|${license_key}|${hwid}|${nonce}|${timestamp}`);
    if (!timingSafeEqual(expected, String(signature).toLowerCase())) {
      await log(app.id, app.user_id, license_key, hwid, false, "bad_signature");
      return respond(401, { valid: false, error: "bad_signature" }, null, null);
    }

    // 3. Nonce anti-replay (per-app unique)
    const { error: nonceErr } = await supabase.from("nonces").insert({
      app_id: app.id, nonce, license_key,
    });
    if (nonceErr) {
      await log(app.id, app.user_id, license_key, hwid, false, "replayed_nonce");
      return respond(401, { valid: false, error: "replayed_nonce" }, nonce, secret);
    }
    // Best-effort cleanup
    await supabase.from("nonces").delete().lt("expires_at", new Date().toISOString());

    // 4. License lookup (must belong to this app)
    const { data: lic } = await supabase
      .from("licenses")
      .select("*")
      .eq("license_key", license_key)
      .eq("app_id", app.id)
      .maybeSingle();

    if (!lic) {
      await log(app.id, app.user_id, license_key, hwid, false, "not_found");
      return respond(404, { valid: false, error: "not_found" }, nonce, secret);
    }
    if (lic.status !== "active") {
      await log(app.id, app.user_id, license_key, hwid, false, `status_${lic.status}`);
      return respond(403, { valid: false, error: `status_${lic.status}` }, nonce, secret);
    }
    if (lic.expires_at && new Date(lic.expires_at).getTime() < Date.now()) {
      await log(app.id, app.user_id, license_key, hwid, false, "expired");
      return respond(403, { valid: false, error: "expired", expires_at: lic.expires_at }, nonce, secret);
    }

    // 5. HWID lock — start the expiration clock on FIRST bind only.
    //    After an HWID reset, expires_at + activated_at are preserved so the
    //    clock keeps running from the original first bind.
    if (!lic.hwid) {
      const nowIso = new Date().toISOString();
      const isFirstEverBind = !lic.expires_at && !lic.activated_at;
      const computedExpiry = isFirstEverBind && lic.duration_days
        ? new Date(Date.now() + Number(lic.duration_days) * 86400_000).toISOString()
        : lic.expires_at;
      await supabase.from("licenses").update({
        hwid,
        activated_at: lic.activated_at ?? nowIso,
        last_validated_at: nowIso,
        expires_at: computedExpiry,
      }).eq("id", lic.id);
      lic.expires_at = computedExpiry;
    } else if (lic.hwid !== hwid) {
      await log(app.id, app.user_id, license_key, hwid, false, "hwid_mismatch");
      return respond(403, { valid: false, error: "hwid_mismatch" }, nonce, secret);
    } else {
      await supabase.from("licenses").update({ last_validated_at: new Date().toISOString() }).eq("id", lic.id);
    }

    await log(app.id, app.user_id, license_key, hwid, true, "ok");
    return respond(200, { valid: true, expires_at: lic.expires_at }, nonce, secret);
  } catch (e) {
    console.error("validate-license error", e);
    return respond(500, { valid: false, error: "server_error" }, null, null);
  }
});
