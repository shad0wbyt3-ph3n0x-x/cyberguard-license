import Header from "@/components/Header";
import { Link } from "react-router-dom";
import { BookOpen } from "lucide-react";

const BASE = `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1`;

const Block = ({ children }: { children: string }) => (
  <pre className="border border-border bg-background/60 p-4 text-xs font-mono overflow-x-auto my-3"><code>{children}</code></pre>
);

const ERRORS: [string, string][] = [
  ["invalid_license", "Key does not exist for this app"],
  ["revoked", "Key or app has been revoked"],
  ["expired", "Duration has passed since first device bind"],
  ["hwid_mismatch", "Key is bound to a different device — reset HWID in the panel"],
  ["bad_signature", "HMAC did not match — wrong secret or wrong field order"],
  ["stale_timestamp", "Client clock is off by more than the allowed window"],
  ["nonce_reused", "Replay detected — always use a fresh random nonce"],
  ["sub_app_required / sub_app_not_allowed", "App has sub-apps; send a valid slug the key is allowed to use"],
  ["proxy_blocked", "Request came from a datacenter, VPN or Tor network"],
  ["rate_limited", "Too many requests — back off and retry"],
];

export default function Docs() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container py-12 max-w-4xl font-mono">
        <div className="flex items-center gap-3 mb-2"><BookOpen className="h-7 w-7 text-primary" /><h1 className="text-3xl font-bold text-glow">./api_docs</h1></div>
        <p className="text-sm text-muted-foreground mb-10">Everything your app needs to check a license key. Ready-made clients are on the <Link to="/sdk" className="text-primary hover:underline">SDK page</Link>.</p>

        <h2 className="text-xl font-bold text-secondary mt-8">1. validate a license</h2>
        <Block>{`POST ${BASE}/validate-license
Content-Type: application/json

{
  "api_key_id":  "stnl_...",          // from your app in the panel
  "license_key": "STNL-XXXXX-...",
  "hwid":        "unique-device-id",
  "sub_app":     "",                  // optional slug, "" if unused
  "nonce":       "32+ random hex chars, never reused",
  "timestamp":   1760000000,          // unix seconds
  "signature":   "hex HMAC-SHA256"
}`}</Block>
        <p className="text-sm text-muted-foreground">Signature = HMAC-SHA256 with your app's secret over:</p>
        <Block>{`api_key_id|license_key|hwid|sub_app|nonce|timestamp`}</Block>
        <p className="text-sm text-muted-foreground">Success returns <span className="text-primary">valid: true</span>, the expiry, a <span className="text-primary">session_token</span> and a <span className="text-primary">signing_key</span>. Responses are signed by the server so your app can detect tampering: <span className="text-secondary">HMAC(secret, nonce|JSON(payload)|server_time)</span>.</p>

        <h2 className="text-xl font-bold text-secondary mt-10">2. heartbeat (keep the session alive)</h2>
        <Block>{`POST ${BASE}/license-heartbeat
{ "session_token": "...", "nonce": "...", "timestamp": 1760000060, "signature": "..." }

signature = HMAC-SHA256(signing_key, "session_token|nonce|timestamp")`}</Block>
        <p className="text-sm text-muted-foreground">Each response gives a <b>new</b> signing_key — use it for the next heartbeat. Sessions last 15 minutes and are tied to the device, IP and network fingerprint.</p>

        <h2 className="text-xl font-bold text-secondary mt-10">3. error codes</h2>
        <div className="border border-border mt-3">
          {ERRORS.map(([c, d]) => (
            <div key={c} className="grid grid-cols-[220px_1fr] text-xs border-b border-border/50 last:border-0">
              <div className="p-3 text-destructive">{c}</div><div className="p-3 text-muted-foreground">{d}</div>
            </div>
          ))}
        </div>

        <h2 className="text-xl font-bold text-secondary mt-10">4. best practices</h2>
        <ul className="text-sm text-muted-foreground space-y-2 mt-3 list-none">
          <li>▸ Never ship the HMAC secret in plain text — obfuscate it and rotate it if leaked.</li>
          <li>▸ Verify the server's response signature before trusting <span className="text-primary">valid: true</span>.</li>
          <li>▸ Run a heartbeat every 1–5 minutes and exit if it fails.</li>
          <li>▸ Use the <Link to="/api-tester" className="text-primary hover:underline">API tester</Link> to debug signatures.</li>
        </ul>
      </main>
    </div>
  );
}
