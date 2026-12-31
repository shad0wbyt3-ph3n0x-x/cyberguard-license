// Exercise the real edge handler with an in-memory service client, never live data.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import ts from "typescript";

async function harness(expired = false, appStatus = "active") {
  const mutations: string[] = [];
  const session = {
    id: "session-id", session_token: "known-session", current_signing_key: "session-secret",
    license_id: "license-id", app_id: "app-id", hwid: "device",
    bound_ip: "192.0.2.1", bound_ua_hash: "fingerprint", bound_country: null,
    expires_at: new Date(Date.now() + (expired ? -60000 : 60000)).toISOString(),
    revoked: false, request_count: 0,
  };
  const client = {
    from(table: string) {
      const chain = {
        select: () => chain, eq: () => chain,
        maybeSingle: async () => ({
          data: table === "license_sessions" ? session
            : table === "apps" ? { status: appStatus }
            : { license_key: "TEST-KEY", status: "active", expires_at: null, hwid: "device" },
        }),
        update: () => { mutations.push(`${table}:update`); return chain; },
        insert: async () => { mutations.push(`${table}:insert`); return { error: null }; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
      };
      return chain;
    },
  };
  async function hmacHex(secret: string, message: string) {
    const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signature = await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
    return Buffer.from(signature).toString("hex");
  }
  let handler: (req: Request) => Promise<Response>;
  const source = readFileSync("supabase/functions/license-heartbeat/index.ts", "utf8")
    .replace(/import \{ createClient \} from "[^"]+";/, "const createClient = deps.createClient;")
    .replace(/import \{([\s\S]*?)\} from "\.\.\/_shared\/security.ts";/, "const {$1} = deps.security;");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("Deno", "deps", compiled)({
    env: { get: () => "test-only" }, serve: (fn: typeof handler) => { handler = fn; },
  }, {
    createClient: () => client,
    security: {
      corsHeaders: {}, hmacHex, timingSafeEqual: (a: string, b: string) => a === b,
      randHex: () => "next-key", getClientIp: () => session.bound_ip,
      getCountry: () => null, fingerprintHash: async () => session.bound_ua_hash,
      runProxyHeuristics: () => [], readJsonStrict: (req: Request) => req.json(),
      isHex: (s: unknown) => typeof s === "string" && /^[a-f0-9]{16,128}$/i.test(s),
      isToken: (s: unknown) => typeof s === "string" && /^[A-Za-z0-9._-]+$/.test(s),
      rateLimit: vi.fn().mockResolvedValue(true),
    },
  });
  async function request(valid: boolean) {
    const timestamp = Math.floor(Date.now() / 1000);
    const nonce = "a".repeat(32);
    const signature = valid ? await hmacHex(session.current_signing_key,
      `${session.session_token}|${nonce}|${timestamp}`) : "0".repeat(64);
    return handler(new Request("https://test.invalid/heartbeat", { method: "POST",
      body: JSON.stringify({ session_token: session.session_token, nonce, timestamp, signature }) }));
  }
  return { request, mutations };
}

describe("heartbeat proof of possession", () => {
  it("rejects a bad signature without revoking, blocking, or consuming a nonce", async () => {
    const h = await harness();
    const response = await h.request(false);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "bad_signature" });
    expect(h.mutations).toEqual([]);
  });
  it("does not mutate an expired session before verifying the signature", async () => {
    const h = await harness(true);
    expect((await h.request(false)).status).toBe(401);
    expect(h.mutations).toEqual([]);
  });
  it("revokes a session when its app has been revoked", async () => {
    const h = await harness(false, "revoked");
    const response = await h.request(true);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ valid: false, error: "app_status_revoked" });
    expect(h.mutations).toEqual(["license_sessions:update"]);
  });
  it("still rotates the key on an authenticated heartbeat", async () => {
    const h = await harness();
    const response = await h.request(true);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ valid: true, next_signing_key: "next-key" });
    expect(h.mutations).toEqual(["nonces:insert", "license_sessions:update", "licenses:update"]);
  });
});