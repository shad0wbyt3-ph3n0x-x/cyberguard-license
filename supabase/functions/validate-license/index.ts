// Multi-tenant license validation — initial handshake.
// Verifies HMAC, enforces HWID + expiry, runs anti-proxy heuristics, and issues
// a session_token bound to license+hwid+ip+UA. Subsequent requests use
// /license-heartbeat which rotates the signing key on every call.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  corsHeaders, hmacHex, timingSafeEqual, decryptSecret, unpackSecretBytea,
  randHex, getClientIp, getCountry, fingerprintHash, runProxyHeuristics,
  readJsonStrict, isHex, isToken, isLicenseKey, isShortStr, rateLimit,
} from "../_shared/security.ts";

const MASTER_KEY = Deno.env.get("LICENSE_HMAC_SECRET")!;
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
    // Per-IP rate limit (60 req / 60 sec) before parsing — cheap DoS shield
    if (!(await rateLimit(supabase, `vl:ip:${ip}`, 60, 60))) {
      return respond(429, { valid: false, error: "rate_limited" }, null, null);
    }

    const body = await readJsonStrict(req) as Record<string, unknown>;
    const { api_key_id, license_key, hwid, nonce, timestamp, signature, sub_app } = body ?? {};

    if (!isToken(api_key_id, 128) || !isLicenseKey(license_key) || !isToken(hwid, 256)
      || !isHex(nonce, 16, 128) || !isHex(signature, 32, 128)) {
      return respond(400, { valid: false, error: "missing_fields" }, null, null);
    }
    if (typeof timestamp !== "number" && typeof timestamp !== "string") {
      return respond(400, { valid: false, error: "missing_fields" }, null, null);
    }
    if (sub_app !== undefined && sub_app !== null && !isShortStr(sub_app, 64)) {
      return respond(400, { valid: false, error: "bad_sub_app" }, null, null);
    }

    // Per-key rate limit (30 req / 60 sec)
    if (!(await rateLimit(supabase, `vl:key:${license_key}`, 30, 60))) {
      return respond(429, { valid: false, error: "rate_limited" }, null, null);
    }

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

    let secret: string;
    try {
      secret = await decryptSecret(MASTER_KEY, unpackSecretBytea(app.hmac_secret_enc));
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

    // 2. HMAC verification — sub_app (or empty) is part of the signed payload
    const subAppStr = (sub_app ?? "") as string;
    const expected = await hmacHex(secret, `${api_key_id}|${license_key}|${hwid}|${subAppStr}|${nonce}|${timestamp}`);
    if (!timingSafeEqual(expected, String(signature).toLowerCase())) {
      await log(app.id, app.user_id, license_key, hwid, false, "bad_signature");
      return respond(401, { valid: false, error: "bad_signature" }, null, null);
    }

    // 3. Nonce anti-replay
    const { error: nonceErr } = await supabase.from("nonces").insert({
      app_id: app.id, nonce, license_key,
    });
    if (nonceErr) {
      await log(app.id, app.user_id, license_key, hwid, false, "replayed_nonce");
      return respond(401, { valid: false, error: "replayed_nonce" }, nonce, secret);
    }
    await supabase.from("nonces").delete().lt("expires_at", new Date().toISOString());

    // 4. Blocklist check
    const { data: blocked } = await supabase.from("license_blocklist")
      .select("id, reason").eq("license_key", license_key).eq("hwid", hwid).maybeSingle();
    if (blocked) {
      await log(app.id, app.user_id, license_key, hwid, false, `blocked_${blocked.reason}`);
      return respond(403, { valid: false, error: "device_blocked", reason: blocked.reason }, nonce, secret);
    }

    // 5. License lookup
    const { data: lic } = await supabase
      .from("licenses").select("*").eq("license_key", license_key).eq("app_id", app.id).maybeSingle();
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

    // 6. Anti-proxy heuristics — HARD BLOCK
    const proxyFlags = runProxyHeuristics(ip);
    if (proxyFlags.length > 0) {
      const reason = proxyFlags[0];
      // permanent block for this device
      await supabase.from("license_blocklist").insert({
        license_key, hwid, ip, reason,
      });
      await log(app.id, app.user_id, license_key, hwid, false, `flag_${reason}`);
      return respond(403, { valid: false, error: "anti_proxy_block", flag: reason }, nonce, secret);
    }

    // 7. HWID bind / verify (preserves expires_at on re-bind)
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

    // 7b. Sub-app verification — only enforced if app has any sub-apps defined
    const { data: subApps } = await supabase
      .from("sub_apps").select("id, slug, status").eq("app_id", app.id);
    let resolvedSubAppId: string | null = null;
    if (subApps && subApps.length > 0) {
      if (!subAppStr) {
        await log(app.id, app.user_id, license_key, hwid, false, "sub_app_required");
        return respond(400, { valid: false, error: "sub_app_required" }, nonce, secret);
      }
      const match = subApps.find((s: { slug: string; status: string }) =>
        s.slug.toLowerCase() === subAppStr.toLowerCase() && s.status === "active");
      if (!match) {
        await log(app.id, app.user_id, license_key, hwid, false, "unknown_sub_app");
        return respond(404, { valid: false, error: "unknown_sub_app" }, nonce, secret);
      }
      resolvedSubAppId = (match as { id: string }).id;

      // license-level binding (if license has any links, must include this sub_app)
      const { data: links } = await supabase
        .from("license_sub_apps").select("sub_app_id").eq("license_id", lic.id);
      if (links && links.length > 0) {
        const allowed = (links as { sub_app_id: string }[]).some((l) => l.sub_app_id === resolvedSubAppId);
        if (!allowed) {
          await log(app.id, app.user_id, license_key, hwid, false, "sub_app_not_allowed");
          return respond(403, { valid: false, error: "sub_app_not_allowed" }, nonce, secret);
        }
      }
    }

    // 8. Issue session token + initial rotating signing key
    await supabase.from("license_sessions").update({ revoked: true, revoked_reason: "superseded" })
      .eq("license_id", lic.id).eq("hwid", hwid).eq("revoked", false);

    const session_token = randHex(32);
    const signing_key = randHex(32);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MIN * 60_000).toISOString();
    await supabase.from("license_sessions").insert({
      license_id: lic.id,
      app_id: app.id,
      user_id: app.user_id,
      session_token,
      current_signing_key: signing_key,
      hwid,
      bound_ip: ip,
      bound_country: country,
      bound_ua_hash: fpHash,
      bound_sub_app: subAppStr || null,
      expires_at: expiresAt,
    });

    await log(app.id, app.user_id, license_key, hwid, true, "ok");
    return respond(200, {
      valid: true,
      expires_at: lic.expires_at,
      sub_app: subAppStr || null,
      session_token,
      next_signing_key: signing_key,
      session_expires_at: expiresAt,
      heartbeat_path: "/functions/v1/license-heartbeat",
    }, nonce, secret);
  } catch (e) {
    console.error("validate-license error", e);
    return respond(500, { valid: false, error: "server_error" }, null, null);
  }
});
