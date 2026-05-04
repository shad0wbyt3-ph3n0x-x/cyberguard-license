import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Play, Wand2 } from "lucide-react";
import { toast } from "sonner";

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/validate-license`;
const HB_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/license-heartbeat`;
const ANON = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

async function hmacHex(secret: string, msg: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function ApiTester() {
  const [apiKeyId, setApiKeyId] = useState("");
  const [secret, setSecret] = useState("");
  const [licenseKey, setLicenseKey] = useState("");
  const [hwid, setHwid] = useState("TEST-HWID-001");
  const [subApp, setSubApp] = useState("");
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState("");
  const [response, setResponse] = useState("");
  const [status, setStatus] = useState<number | null>(null);
  const [latency, setLatency] = useState<number | null>(null);

  const [sessionToken, setSessionToken] = useState("");
  const [signingKey, setSigningKey] = useState("");
  const [sessionExp, setSessionExp] = useState("");
  const [hbCount, setHbCount] = useState(0);

  async function buildBody() {
    const nonce = randomHex(16);
    const timestamp = Math.floor(Date.now() / 1000);
    const sigInput = `${apiKeyId}|${licenseKey}|${hwid}|${subApp}|${nonce}|${timestamp}`;
    const signature = await hmacHex(secret, sigInput);
    return { api_key_id: apiKeyId, license_key: licenseKey, hwid, sub_app: subApp || undefined, nonce, timestamp, signature };
  }

  async function send() {
    if (!apiKeyId || !secret || !licenseKey || !hwid) { toast.error("fill_all_fields"); return; }
    setBusy(true); setResponse(""); setStatus(null); setLatency(null);
    try {
      const body = await buildBody();
      setRequest(JSON.stringify(body, null, 2));
      const t0 = performance.now();
      const res = await fetch(FN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": ANON, "Authorization": `Bearer ${ANON}` },
        body: JSON.stringify(body),
      });
      const t1 = performance.now();
      const text = await res.text();
      setStatus(res.status); setLatency(Math.round(t1 - t0));
      try {
        const parsed = JSON.parse(text);
        setResponse(JSON.stringify(parsed, null, 2));
        if (parsed.session_token) {
          setSessionToken(parsed.session_token);
          setSigningKey(parsed.next_signing_key);
          setSessionExp(parsed.session_expires_at ?? "");
          setHbCount(0);
          toast.success("session_opened — heartbeat ready");
        }
      } catch { setResponse(text); }
    } catch (e) { setResponse(String(e)); }
    finally { setBusy(false); }
  }

  async function heartbeat() {
    if (!sessionToken || !signingKey) { toast.error("no_session — run validate first"); return; }
    setBusy(true);
    try {
      const nonce = randomHex(16);
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = await hmacHex(signingKey, `${sessionToken}|${nonce}|${timestamp}`);
      const body = { session_token: sessionToken, nonce, timestamp, signature };
      setRequest(JSON.stringify(body, null, 2));
      const t0 = performance.now();
      const res = await fetch(HB_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": ANON, "Authorization": `Bearer ${ANON}` },
        body: JSON.stringify(body),
      });
      const t1 = performance.now();
      const text = await res.text();
      setStatus(res.status); setLatency(Math.round(t1 - t0));
      const parsed = JSON.parse(text);
      setResponse(JSON.stringify(parsed, null, 2));
      if (parsed.next_signing_key) {
        setSigningKey(parsed.next_signing_key);
        setSessionExp(parsed.session_expires_at ?? "");
        setHbCount((n) => n + 1);
      } else {
        setSessionToken(""); setSigningKey("");
        toast.error(`session_terminated: ${parsed.error}`);
      }
    } catch (e) { setResponse(String(e)); }
    finally { setBusy(false); }
  }

  async function preview() {
    if (!apiKeyId || !secret || !licenseKey || !hwid) { toast.error("fill_all_fields"); return; }
    const body = await buildBody();
    setRequest(JSON.stringify(body, null, 2));
  }

  const curl = request
    ? `curl -X POST '${FN_URL}' \\
  -H 'Content-Type: application/json' \\
  -H 'apikey: ${ANON.slice(0, 20)}...' \\
  -d '${request.replace(/\n\s*/g, " ")}'`
    : "";

  return (
    <div className="min-h-screen scanline">
      <header className="border-b border-border bg-background/70 backdrop-blur-sm sticky top-0 z-40">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <Wand2 className="h-6 w-6 text-primary" />
            <div>
              <div className="font-mono font-bold">API_TESTER</div>
              <div className="text-xs font-mono text-muted-foreground">// validate-license + heartbeat sandbox</div>
            </div>
          </div>
          <Link to="/dashboard">
            <Button variant="ghost" size="sm" className="font-mono">
              <ArrowLeft className="h-4 w-4 mr-1" /> back
            </Button>
          </Link>
        </div>
      </header>

      <main className="container py-8 grid gap-6 lg:grid-cols-2">
        <section className="border border-border bg-card p-6 space-y-4">
          <h2 className="font-mono text-sm text-muted-foreground">// REQUEST_INPUTS</h2>

          <div className="space-y-1">
            <Label className="font-mono text-xs">api_key_id</Label>
            <Input value={apiKeyId} onChange={(e) => setApiKeyId(e.target.value)} placeholder="stnl_xxxxxxxxxxxx" className="font-mono" />
          </div>

          <div className="space-y-1">
            <Label className="font-mono text-xs">hmac_secret (plaintext, shown once at app create/rotate)</Label>
            <Input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="64-char hex" className="font-mono" type="password" />
          </div>

          <div className="space-y-1">
            <Label className="font-mono text-xs">license_key</Label>
            <Input value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} placeholder="STNL-XXXX-..." className="font-mono" />
          </div>

          <div className="space-y-1">
            <Label className="font-mono text-xs">hwid</Label>
            <Input value={hwid} onChange={(e) => setHwid(e.target.value)} className="font-mono" />
          </div>

          <div className="space-y-1">
            <Label className="font-mono text-xs">sub_app (optional — required only if app has sub_apps defined)</Label>
            <Input value={subApp} onChange={(e) => setSubApp(e.target.value)} placeholder="loader" className="font-mono" />
          </div>

          <div className="flex gap-2 pt-2 flex-wrap">
            <Button onClick={preview} variant="outline" className="font-mono" disabled={busy}>
              <Wand2 className="h-4 w-4 mr-1" /> preview_body
            </Button>
            <Button onClick={send} className="font-mono" disabled={busy}>
              <Play className="h-4 w-4 mr-1" /> {busy ? "sending..." : "validate_license"}
            </Button>
            <Button onClick={heartbeat} variant="outline" className="font-mono border-secondary/60 text-secondary hover:bg-secondary/10" disabled={busy || !sessionToken}>
              <Play className="h-4 w-4 mr-1" /> heartbeat #{hbCount + 1}
            </Button>
          </div>

          {sessionToken && (
            <div className="text-xs font-mono pt-3 border-t border-secondary/30 space-y-1 bg-secondary/5 p-3">
              <div className="text-secondary">// LIVE_SESSION (rotating key)</div>
              <div className="text-muted-foreground">token: <span className="text-foreground">{sessionToken.slice(0, 20)}...</span></div>
              <div className="text-muted-foreground">key_v{hbCount}: <span className="text-foreground">{signingKey.slice(0, 20)}...</span> (one-time-use)</div>
              <div className="text-muted-foreground">expires: <span className="text-foreground">{sessionExp ? new Date(sessionExp).toLocaleTimeString() : "—"}</span></div>
            </div>
          )}

          <div className="text-xs font-mono text-muted-foreground pt-2 border-t border-border space-y-1">
            <div>// validate sig = HMAC_SHA256(secret, "api_key_id|license_key|hwid|sub_app|nonce|timestamp")</div>
            <div>// heartbeat sig = HMAC_SHA256(rotating_key, "session_token|nonce|timestamp")</div>
            <div>// session: 15min TTL, key rotates every request, IP+UA+country bound</div>
            <div>// hard-blocks on: datacenter/Tor IP, IP/UA/country change, replay, bad sig</div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="border border-border bg-card p-6">
            <h2 className="font-mono text-sm text-muted-foreground mb-2">// REQUEST_BODY</h2>
            <Textarea value={request} readOnly rows={10} className="font-mono text-xs bg-background" placeholder="// click preview_body or send_request" />
          </div>

          <div className="border border-border bg-card p-6">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-mono text-sm text-muted-foreground">// RESPONSE</h2>
              {status !== null && (
                <span className={`font-mono text-xs px-2 py-1 border ${status === 200 ? "border-primary text-primary" : "border-destructive text-destructive"}`}>
                  {status} • {latency}ms
                </span>
              )}
            </div>
            <Textarea value={response} readOnly rows={12} className="font-mono text-xs bg-background" placeholder="// awaiting request" />
          </div>

          {curl && (
            <div className="border border-border bg-card p-6">
              <h2 className="font-mono text-sm text-muted-foreground mb-2">// CURL</h2>
              <Textarea value={curl} readOnly rows={6} className="font-mono text-xs bg-background" />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
