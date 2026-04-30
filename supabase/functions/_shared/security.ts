// Shared anti-replay / fingerprinting / anti-proxy helpers.
// Used by validate-license (initial handshake) and license-heartbeat (rotating sessions).

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ============= crypto =============
export async function hmacHex(secret: string, msg: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export function randHex(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ============= AES-GCM secret unwrap (matches manage-app/validate-license) =============
async function deriveAesKey(master: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(master));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
export async function decryptSecret(master: string, packed: Uint8Array): Promise<string> {
  const iv = packed.slice(0, 12);
  const data = packed.slice(12);
  const key = await deriveAesKey(master);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plain);
}
export function unpackSecretBytea(value: unknown): Uint8Array {
  const hex = String(value).replace(/^\\?x/, "");
  return new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
}

// ============= request fingerprinting =============
export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}
export function getCountry(req: Request): string | null {
  // Cloudflare / Supabase edge headers
  return req.headers.get("cf-ipcountry") ?? req.headers.get("x-vercel-ip-country") ?? null;
}
export async function fingerprintHash(req: Request): Promise<string> {
  const ua = req.headers.get("user-agent") ?? "";
  const al = req.headers.get("accept-language") ?? "";
  const ae = req.headers.get("accept-encoding") ?? "";
  return await sha256Hex(`${ua}|${al}|${ae}`);
}

// ============= anti-proxy heuristics =============
// Known datacenter / hosting ASN-tagged IP CIDR prefixes (compact list of major offenders).
// Not exhaustive; meant as a free baseline. Add IPQualityScore later for real coverage.
const DATACENTER_PREFIXES: string[] = [
  // AWS
  "3.", "13.", "15.", "18.", "34.", "35.", "52.", "54.",
  // GCP
  "34.64.", "34.65.", "34.66.", "34.67.", "34.68.", "34.69.", "34.70.", "34.71.",
  "34.72.", "34.73.", "34.74.", "34.75.", "34.76.", "34.77.", "34.78.", "34.79.",
  "34.80.", "34.81.", "34.82.", "34.83.", "34.84.", "34.85.", "34.86.", "34.87.",
  "34.88.", "34.89.", "34.90.", "34.91.", "34.92.", "34.93.", "34.94.", "34.95.",
  // Azure
  "20.", "40.74.", "40.75.", "40.76.", "40.77.", "40.78.", "40.79.", "40.80.",
  "40.81.", "40.82.", "40.83.", "40.84.", "40.85.", "40.86.", "40.87.", "40.88.",
  "40.89.", "40.90.", "40.91.", "40.92.", "40.93.", "40.94.", "40.95.", "40.96.",
  // DigitalOcean
  "104.131.", "104.236.", "104.248.", "138.197.", "138.68.", "139.59.", "142.93.",
  "143.110.", "143.198.", "146.190.", "157.230.", "157.245.", "159.203.", "159.223.",
  "159.65.", "159.89.", "161.35.", "164.90.", "164.92.", "165.227.", "165.232.",
  "167.172.", "167.71.", "167.99.", "170.64.", "174.138.", "178.128.", "188.166.",
  "188.226.", "192.241.", "198.199.", "198.211.",
  // Linode / Akamai
  "139.144.", "139.162.", "139.177.", "172.104.", "172.105.", "176.58.",
  // OVH
  "51.38.", "51.68.", "51.75.", "51.79.", "51.81.", "51.83.", "51.89.", "51.91.",
  "51.210.", "51.222.", "51.250.", "51.254.", "51.255.",
  // Hetzner
  "5.9.", "78.46.", "88.198.", "94.130.", "116.202.", "138.201.", "148.251.",
  "176.9.", "188.40.", "213.133.", "213.239.",
  // Vultr
  "45.32.", "45.63.", "45.76.", "45.77.", "108.61.", "144.202.",
  // Choopa
  "207.246.",
];
// Common Tor exit prefixes (small static seed list — refresh via cron later).
const TOR_PREFIXES: string[] = [
  "185.220.", "192.42.116.", "199.249.", "23.129.64.", "204.85.191.", "171.25.193.",
];

export function isDatacenterIp(ip: string): boolean {
  return DATACENTER_PREFIXES.some((p) => ip.startsWith(p));
}
export function isTorExit(ip: string): boolean {
  return TOR_PREFIXES.some((p) => ip.startsWith(p));
}

export type RiskFlag =
  | "datacenter_ip"
  | "tor_exit"
  | "country_switch"
  | "ip_velocity"
  | "fingerprint_change"
  | "ip_change_within_session"
  | "expired_session"
  | "revoked_session"
  | "unknown_session"
  | "bad_session_signature";

export function runProxyHeuristics(ip: string): RiskFlag[] {
  const flags: RiskFlag[] = [];
  if (isDatacenterIp(ip)) flags.push("datacenter_ip");
  if (isTorExit(ip)) flags.push("tor_exit");
  return flags;
}
