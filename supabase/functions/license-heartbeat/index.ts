// License heartbeat — rotating-key, session-bound anti-replay.
// Client signs each request with the signing_key the server returned LAST time.
// Server verifies, immediately rotates the key (one-time-use), enforces
// device + IP + fingerprint binding, and runs anti-proxy heuristics.
// Only authenticated session requests may change session or license state.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  corsHeaders, hmacHex, timingSafeEqual, randHex,
  getClientIp, getCountry, fingerprintHash, runProxyHeuristics,
  readJsonStrict, isHex, isToken, rateLimit,
} from "../_shared/security.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TIMESTAMP_WINDOW_SEC = 30;
const SESSION_TTL_MIN = 15;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);
  const ip = getClientIp(req);
  const country = getCountry(req);
  const fpHash = await fingerprintHash(req);

  const json = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify({ ...body, server_time: Math.floor(Date.now() / 1000) }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const block = async (license_key: string, hwid: string, reason: string) => {
    await supabase.from("license_blocklist").insert({ license_key, hwid, ip, reason });
    await supabase.from("validation_logs").insert({
      license_key, hwid, ip, success: false, reason: `flag_${reason}`,
    });
  };

  try {
    if (!(await rateLimit(supabase, `hb:ip:${ip}`, 120, 60))) {
      return json(429, { valid: false, error: "rate_limited" });
    }
    const body = await readJsonStrict(req) as Record<string, unknown>;
    const { session_token, nonce, timestamp, signature } = body ?? {};
    if (!isToken(session_token, 256) || !isHex(nonce, 16, 128) || !isHex(signature, 32, 128)
      || (typeof timestamp !== "number" && typeof timestamp !== "string")) {
      return json(400, { valid: false, error: "missing_fields" });
    }
    if (!(await rateLimit(supabase, `hb:sess:${session_token}`, 60, 60))) {
      return json(429, { valid: false, error: "rate_limited" });
    }

    // Lookup session
    const { data: sess } = await supabase
      .from("license_sessions").select("*").eq("session_token", session_token).maybeSingle();
    if (!sess) return json(404, { valid: false, error: "unknown_session" });
    // Timestamp freshness
    const ts = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_WINDOW_SEC) {
      return json(401, { valid: false, error: "stale_timestamp" });
    }

    // Verify signature using current signing_key (per-request rotating)
    const expected = await hmacHex(sess.current_signing_key, `${session_token}|${nonce}|${timestamp}`);
    if (!timingSafeEqual(expected, String(signature).toLowerCase())) {
      // Knowing a token is not proof of possession of its signing key.
      // Reject without revoking, blocking, or consuming a nonce.
      return json(401, { valid: false, error: "bad_signature" });
    }

    if (sess.revoked) return json(403, { valid: false, error: "revoked_session", reason: sess.revoked_reason });
    if (new Date(sess.expires_at).getTime() < Date.now()) {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: "expired" }).eq("id", sess.id);
      return json(403, { valid: false, error: "expired_session" });
    }

    // App revocation takes effect immediately, even for an otherwise valid session.
    const { data: app } = await supabase.from("apps").select("status").eq("id", sess.app_id).maybeSingle();
    if (!app) return json(404, { valid: false, error: "app_gone" });
    if (app.status !== "active") {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: `app_${app.status}` }).eq("id", sess.id);
      return json(403, { valid: false, error: `app_status_${app.status}` });
    }

    // Nonce anti-replay (per-app)
    const { error: nonceErr } = await supabase.from("nonces").insert({
      app_id: sess.app_id, nonce, license_key: session_token,
    });
    if (nonceErr) return json(401, { valid: false, error: "replayed_nonce" });

    // Device binding: IP must match (hard rule), fingerprint must match.
    const { data: lic } = await supabase.from("licenses").select("license_key, status, expires_at, hwid")
      .eq("id", sess.license_id).maybeSingle();
    if (!lic) return json(404, { valid: false, error: "license_gone" });
    if (lic.status !== "active") return json(403, { valid: false, error: `status_${lic.status}` });
    if (lic.expires_at && new Date(lic.expires_at).getTime() < Date.now()) {
      return json(403, { valid: false, error: "expired" });
    }

    if (sess.bound_ip !== ip) {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: "ip_change" }).eq("id", sess.id);
      await block(lic.license_key, sess.hwid, "ip_change_within_session");
      return json(403, { valid: false, error: "ip_change" });
    }
    if (sess.bound_ua_hash !== fpHash) {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: "fingerprint_change" }).eq("id", sess.id);
      await block(lic.license_key, sess.hwid, "fingerprint_change");
      return json(403, { valid: false, error: "fingerprint_change" });
    }
    if (sess.bound_country && country && sess.bound_country !== country) {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: "country_switch" }).eq("id", sess.id);
      await block(lic.license_key, sess.hwid, "country_switch");
      return json(403, { valid: false, error: "country_switch" });
    }

    // Anti-proxy heuristics
    const flags = runProxyHeuristics(ip);
    if (flags.length > 0) {
      await supabase.from("license_sessions").update({ revoked: true, revoked_reason: flags[0] }).eq("id", sess.id);
      await block(lic.license_key, sess.hwid, flags[0]);
      return json(403, { valid: false, error: "anti_proxy_block", flag: flags[0] });
    }

    // Rotate the signing key + extend session
    const next_signing_key = randHex(32);
    const newExpires = new Date(Date.now() + SESSION_TTL_MIN * 60_000).toISOString();
    await supabase.from("license_sessions").update({
      current_signing_key: next_signing_key,
      request_count: (sess.request_count ?? 0) + 1,
      last_seen_at: new Date().toISOString(),
      expires_at: newExpires,
    }).eq("id", sess.id);
    await supabase.from("licenses").update({ last_validated_at: new Date().toISOString() }).eq("id", sess.license_id);

    return json(200, {
      valid: true,
      next_signing_key,
      session_expires_at: newExpires,
    });
  } catch (e) {
    console.error("license-heartbeat error", e);
    return json(500, { valid: false, error: "server_error" });
  }
});
