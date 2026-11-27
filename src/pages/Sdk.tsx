import { Link } from "react-router-dom";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download, FileCode, Terminal, Shield } from "lucide-react";

export default function Sdk() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container py-12 max-w-4xl">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-mono text-muted-foreground hover:text-primary mb-8">
          <ArrowLeft className="h-4 w-4" /> back
        </Link>

        <div className="mb-12">
          <div className="flex items-center gap-3 mb-4">
            <Shield className="h-8 w-8 text-primary text-glow" />
            <h1 className="text-4xl font-mono font-bold tracking-tight text-glow">
              ./client_sdks
            </h1>
          </div>
          <p className="text-muted-foreground font-mono text-sm">
            Production-ready clients implementing the full Sentinel anti-replay protocol —
            HMAC signing, rotating session keys, hardware binding.
          </p>
        </div>

        {/* C++ / VS card */}
        <article className="border border-border bg-card p-8 hover:shadow-neon transition-shadow">
          <div className="flex items-start justify-between mb-6 flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <FileCode className="h-5 w-5 text-secondary" />
                <span className="text-xs font-mono text-secondary uppercase tracking-widest">
                  c++ &middot; visual studio 2022
                </span>
              </div>
              <h2 className="text-2xl font-mono font-bold text-glow mb-2">
                SentinelLicenseClient.sln
              </h2>
              <p className="text-sm text-muted-foreground font-mono max-w-xl">
                Drop-in C++17 client for Windows. Zero third-party dependencies — uses WinHTTP + BCrypt.
                Includes a runnable demo project.
              </p>
            </div>
            <Button asChild size="lg" className="font-mono shadow-neon">
              <a href="/sdk/SentinelLicenseClient-cpp-vs2022.zip" download>
                <Download className="h-4 w-4 mr-2" />
                download .zip
              </a>
            </Button>
          </div>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6 text-xs font-mono text-muted-foreground">
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> HMAC-SHA256 request signing</li>
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> Rotating per-request signing keys</li>
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> Stable HWID (MachineGUID + volume serial)</li>
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> Session-bound to license + IP + UA</li>
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> WinHTTP + BCrypt only (no OpenSSL)</li>
            <li className="border border-border/60 p-3"><span className="text-primary">▸</span> x64 Debug + Release configurations</li>
          </ul>

          <div className="border border-border bg-background/60 p-4 font-mono text-xs">
            <div className="text-muted-foreground mb-2">// usage</div>
            <pre className="overflow-x-auto"><code>{`#include "LicenseClient.h"

sentinel::LicenseClient client(BASE_URL, API_KEY_ID, HMAC_SECRET);
auto v = client.validate(licenseKey, sentinel::LicenseClient::getHardwareId());
if (!v.ok) { /* show v.reason and exit */ }

// every N seconds:
auto h = client.heartbeat();
if (!h.ok) { /* server revoked the session */ }`}</code></pre>
          </div>

          <div className="mt-6 flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <Terminal className="h-3.5 w-3.5" />
            <span>Open <code className="text-secondary">SentinelLicenseClient.sln</code> in Visual Studio 2022, edit credentials in <code className="text-secondary">main.cpp</code>, build Release|x64.</span>
          </div>
        </article>

        <div className="mt-8 grid md:grid-cols-2 gap-4">
          {SNIPPETS.map((x) => (
            <article key={x.lang} className="border border-border bg-card p-5">
              <div className="text-xs font-mono text-secondary uppercase tracking-widest mb-2">{x.lang}</div>
              <pre className="border border-border bg-background/60 p-3 text-[11px] font-mono overflow-x-auto"><code>{x.code}</code></pre>
            </article>
          ))}
        </div>
        <p className="mt-6 text-xs font-mono text-muted-foreground">Full protocol reference: <Link to="/docs" className="text-primary hover:underline">./docs</Link></p>
      </main>
    </div>
  );
}

const SNIPPETS = [
  { lang: "python", code: `import hmac, hashlib, json, time, secrets, requests

def validate(base, api_key_id, secret, key, hwid, sub_app=""):
    ts, nonce = str(int(time.time())), secrets.token_hex(16)
    msg = "|".join([api_key_id, key, hwid, sub_app, nonce, ts])
    sig = hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()
    r = requests.post(f"{base}/validate-license", json={
        "api_key_id": api_key_id, "license_key": key, "hwid": hwid,
        "timestamp": ts, "nonce": nonce, "sub_app": sub_app, "signature": sig})
    return r.json()` },
  { lang: "c# (.net 6+)", code: `using System.Security.Cryptography; using System.Text;
using System.Net.Http.Json;

var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLower();
var msg = string.Join("|", apiKeyId, key, hwid, subApp, nonce, ts);
using var h = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
var sig = Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(msg))).ToLower();
var res = await new HttpClient().PostAsJsonAsync($"{baseUrl}/validate-license",
  new { api_key_id = apiKeyId, license_key = key, hwid, timestamp = ts,
        nonce, sub_app = subApp, signature = sig });` },
  { lang: "node.js", code: `import crypto from "node:crypto";

const ts = String(Math.floor(Date.now() / 1000));
const nonce = crypto.randomBytes(16).toString("hex");
const msg = [apiKeyId, key, hwid, subApp, nonce, ts].join("|");
const signature = crypto.createHmac("sha256", secret).update(msg).digest("hex");
const res = await fetch(\`\${base}/validate-license\`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ api_key_id: apiKeyId, license_key: key, hwid,
    timestamp: ts, nonce, sub_app: subApp, signature }) });` },
  { lang: "heartbeat (any language)", code: `// after validate() returns session_token + signing_key:
POST {base}/license-heartbeat
{ session_token, timestamp, nonce, signature }
// signature = HMAC-SHA256(signing_key, "session_token|nonce|timestamp")
// response returns a NEW signing_key — use it next time` },
];
