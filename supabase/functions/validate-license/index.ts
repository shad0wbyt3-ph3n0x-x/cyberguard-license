// License validation endpoint with HMAC + nonce anti-replay
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const HMAC_SECRET = Deno.env.get("LICENSE_HMAC_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TIMESTAMP_WINDOW_SEC = 30;

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  const log = async (key: string | null, hwid: string | null, success: boolean, reason: string) => {
    await supabase.from("validation_logs").insert({ license_key: key, hwid, ip, success, reason });
  };

  const respond = async (status: number, payload: Record<string, unknown>, nonce?: string) => {
    const body: Record<string, unknown> = { ...payload, server_time: Math.floor(Date.now() / 1000) };
    if (nonce) {
      // Sign the response so the client can verify authenticity
      const sigPayload = `${nonce}|${JSON.stringify(payload)}|${body.server_time}`;
      body.signature = await hmacHex(HMAC_SECRET, sigPayload);
      body.nonce = nonce;
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  };

  try {
    const { license_key, hwid, nonce, timestamp, signature } = await req.json();

    if (!license_key || !hwid || !nonce || !timestamp || !signature) {
      await log(license_key ?? null, hwid ?? null, false, "missing_fields");
      return respond(400, { valid: false, error: "missing_fields" });
    }

    // 1. Timestamp freshness
    const ts = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_WINDOW_SEC) {
      await log(license_key, hwid, false, "stale_timestamp");
      return respond(401, { valid: false, error: "stale_timestamp" });
    }

    // 2. HMAC verification
    const expected = await hmacHex(HMAC_SECRET, `${license_key}|${hwid}|${nonce}|${timestamp}`);
    if (!timingSafeEqual(expected, String(signature).toLowerCase())) {
      await log(license_key, hwid, false, "bad_signature");
      return respond(401, { valid: false, error: "bad_signature" });
    }

    // 3. Nonce anti-replay (insert; unique constraint rejects reuse)
    const { error: nonceErr } = await supabase
      .from("nonces")
      .insert({ nonce, license_key });
    if (nonceErr) {
      await log(license_key, hwid, false, "replayed_nonce");
      return respond(401, { valid: false, error: "replayed_nonce" }, nonce);
    }

    // Best-effort cleanup of expired nonces
    await supabase.from("nonces").delete().lt("expires_at", new Date().toISOString());

    // 4. Look up license
    const { data: lic, error: licErr } = await supabase
      .from("licenses")
      .select("*")
      .eq("license_key", license_key)
      .maybeSingle();

    if (licErr || !lic) {
      await log(license_key, hwid, false, "not_found");
      return respond(404, { valid: false, error: "not_found" }, nonce);
    }

    if (lic.status !== "active") {
      await log(license_key, hwid, false, `status_${lic.status}`);
      return respond(403, { valid: false, error: `status_${lic.status}` }, nonce);
    }

    if (lic.expires_at && new Date(lic.expires_at).getTime() < Date.now()) {
      await log(license_key, hwid, false, "expired");
      return respond(403, { valid: false, error: "expired", expires_at: lic.expires_at }, nonce);
    }

    // 5. HWID lock
    if (!lic.hwid) {
      await supabase
        .from("licenses")
        .update({ hwid, activated_at: new Date().toISOString(), last_validated_at: new Date().toISOString() })
        .eq("id", lic.id);
    } else if (lic.hwid !== hwid) {
      await log(license_key, hwid, false, "hwid_mismatch");
      return respond(403, { valid: false, error: "hwid_mismatch" }, nonce);
    } else {
      await supabase
        .from("licenses")
        .update({ last_validated_at: new Date().toISOString() })
        .eq("id", lic.id);
    }

    await log(license_key, hwid, true, "ok");
    return respond(200, {
      valid: true,
      product: lic.product,
      expires_at: lic.expires_at,
    }, nonce);
  } catch (e) {
    console.error("validate-license error", e);
    return respond(500, { valid: false, error: "server_error" });
  }
});
