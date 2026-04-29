import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Play, Wand2 } from "lucide-react";
import { toast } from "sonner";

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/validate-license`;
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
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState("");
  const [response, setResponse] = useState("");
  const [status, setStatus] = useState<number | null>(null);
  const [latency, setLatency] = useState<number | null>(null);

  async function buildBody() {
    const nonce = randomHex(16);
    const timestamp = Math.floor(Date.now() / 1000);
    const sigInput = `${apiKeyId}|${licenseKey}|${hwid}|${nonce}|${timestamp}`;
    const signature = await hmacHex(secret, sigInput);
    return { api_key_id: apiKeyId, license_key: licenseKey, hwid, nonce, timestamp, signature };
  }

  async function send() {
    if (!apiKeyId || !secret || !licenseKey || !hwid) {
      toast.error("fill_all_fields");
      return;
    }
    setBusy(true);
    setResponse("");
    setStatus(null);
    setLatency(null);
    try {
      const body = await buildBody();
      setRequest(JSON.stringify(body, null, 2));
      const t0 = performance.now();
      const res = await fetch(FN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": ANON,
          "Authorization": `Bearer ${ANON}`,
        },
        body: JSON.stringify(body),
      });
      const t1 = performance.now();
      const text = await res.text();
      setStatus(res.status);
      setLatency(Math.round(t1 - t0));
      try { setResponse(JSON.stringify(JSON.parse(text), null, 2)); }
      catch { setResponse(text); }
    } catch (e) {
      setResponse(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    if (!apiKeyId || !secret || !licenseKey || !hwid) {
      toast.error("fill_all_fields");
      return;
    }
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
              <div className="text-xs font-mono text-muted-foreground">// validate-license sandbox</div>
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
        {/* Inputs */}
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
            <Input value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" className="font-mono" />
          </div>

          <div className="space-y-1">
            <Label className="font-mono text-xs">hwid</Label>
            <Input value={hwid} onChange={(e) => setHwid(e.target.value)} className="font-mono" />
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={preview} variant="outline" className="font-mono" disabled={busy}>
              <Wand2 className="h-4 w-4 mr-1" /> preview_body
            </Button>
            <Button onClick={send} className="font-mono" disabled={busy}>
              <Play className="h-4 w-4 mr-1" /> {busy ? "sending..." : "send_request"}
            </Button>
          </div>

          <div className="text-xs font-mono text-muted-foreground pt-2 border-t border-border space-y-1">
            <div>// endpoint:</div>
            <div className="break-all text-secondary">{FN_URL}</div>
            <div className="pt-2">// signature = HMAC_SHA256(secret, "api_key_id|license_key|hwid|nonce|timestamp")</div>
            <div>// timestamp window: ±30s</div>
          </div>
        </section>

        {/* Output */}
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
