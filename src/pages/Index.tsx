import { Link } from "react-router-dom";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Shield, Lock, Key, Activity, Cpu, Clock, Code2, ArrowRight, CheckCircle2 } from "lucide-react";
import PhoenixHero from "@/components/PhoenixHero";

const features = [
  { icon: Key, title: "license_keys", desc: "Generate cryptographically random keys with custom expiration windows. Revoke instantly." },
  { icon: Cpu, title: "hwid_binding", desc: "First validation locks the key to a hardware fingerprint. Sharing becomes impossible." },
  { icon: Clock, title: "expiration", desc: "Per-key expiry enforced server-side. No client clock trust." },
  { icon: Activity, title: "audit_log", desc: "Every validation attempt logged: IP, HWID, success, failure reason." },
];

const cppSnippet = `// Sentinel C++ Client — minimal HMAC-SHA256 + nonce auth
#include <openssl/hmac.h>
#include <curl/curl.h>
#include <chrono>
#include <random>
#include <sstream>
#include <iomanip>
#include <string>

static std::string hmac_sha256_hex(const std::string& key, const std::string& msg) {
    unsigned char out[EVP_MAX_MD_SIZE]; unsigned int len = 0;
    HMAC(EVP_sha256(),
         key.data(), (int)key.size(),
         (const unsigned char*)msg.data(), msg.size(),
         out, &len);
    std::ostringstream ss;
    for (unsigned i = 0; i < len; ++i)
        ss << std::hex << std::setw(2) << std::setfill('0') << (int)out[i];
    return ss.str();
}

static std::string random_nonce() {
    std::random_device rd; std::mt19937_64 gen(rd());
    std::uniform_int_distribution<uint64_t> d;
    std::ostringstream ss;
    ss << std::hex << d(gen) << d(gen);
    return ss.str();
}

// hwid: e.g. hash of MAC + CPU ID + motherboard serial
bool validate_license(const std::string& api_key_id,   // public, identifies your app
                      const std::string& key,
                      const std::string& hwid,
                      const std::string& shared_secret, // your per-app HMAC secret
                      const std::string& endpoint) {
    auto ts = std::chrono::duration_cast<std::chrono::seconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    std::string nonce = random_nonce();
    std::string payload = api_key_id + "|" + key + "|" + hwid + "|" + nonce + "|" + std::to_string(ts);
    std::string sig = hmac_sha256_hex(shared_secret, payload);

    std::ostringstream body;
    body << "{\\"api_key_id\\":\\"" << api_key_id
         << "\\",\\"license_key\\":\\"" << key
         << "\\",\\"hwid\\":\\"" << hwid
         << "\\",\\"nonce\\":\\"" << nonce
         << "\\",\\"timestamp\\":" << ts
         << ",\\"signature\\":\\"" << sig << "\\"}";

    CURL* curl = curl_easy_init();
    if (!curl) return false;
    std::string response;
    struct curl_slist* h = nullptr;
    h = curl_slist_append(h, "Content-Type: application/json");
    curl_easy_setopt(curl, CURLOPT_URL, endpoint.c_str());
    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, body.str().c_str());
    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, h);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION,
        +[](char* p, size_t s, size_t n, void* u) -> size_t {
            ((std::string*)u)->append(p, s*n); return s*n;
        });
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &response);
    CURLcode rc = curl_easy_perform(curl);
    long code = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &code);
    curl_slist_free_all(h);
    curl_easy_cleanup(curl);

    // TODO: parse JSON, verify response.signature == HMAC(secret, nonce|payload|server_time)
    return rc == CURLE_OK && code == 200;
}`;

export default function Index() {
  return (
    <div className="min-h-screen scanline">
      <Header />

      {/* Hero */}
      <section className="relative bg-hero overflow-hidden">
        {/* Phoenix sits behind the copy on the right side; full-bleed on mobile */}
        <div className="absolute inset-0 md:left-1/3 lg:left-1/2 opacity-80 md:opacity-100">
          <PhoenixHero />
        </div>
        {/* Soft fade so text on the left stays readable on mobile */}
        <div className="absolute inset-y-0 left-0 w-full md:w-2/3 bg-gradient-to-r from-background via-background/85 md:via-background/70 to-transparent pointer-events-none" />

        <div className="container py-24 md:py-32 relative z-10">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 border border-primary/40 bg-primary/5 text-primary text-xs font-mono mb-8 animate-flicker">
              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              SYS_STATUS: OPERATIONAL
            </div>
            <h1 className="text-5xl md:text-7xl font-mono font-bold leading-tight mb-6">
              <span className="text-foreground">License keys</span>
              <br />
              <span className="text-primary text-glow">that can't</span>
              <br />
              <span className="text-secondary">be shared.</span>
              <span className="inline-block w-3 h-12 md:h-16 bg-primary ml-2 animate-blink align-middle" />
            </h1>
            <p className="text-lg text-muted-foreground max-w-xl mb-10 font-mono">
              HWID-bound license validation with HMAC-SHA256 signing and
              nonce-based replay protection. Built for indie devs and studios who
              ship native software.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link to="/auth">
                <Button size="lg" className="font-mono shadow-neon group">
                  initialize_panel
                  <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" />
                </Button>
              </Link>
              <a href="#sdk">
                <Button size="lg" variant="outline" className="font-mono border-secondary/60 text-secondary hover:bg-secondary hover:text-secondary-foreground">
                  <Code2 className="mr-2 h-4 w-4" />
                  view_sdk
                </Button>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-6 mt-16 max-w-lg">
              {[
                { v: "HMAC", l: "SHA-256" },
                { v: "30s", l: "replay window" },
                { v: "0", l: "client trust" },
              ].map((s) => (
                <div key={s.l} className="border-l-2 border-primary/60 pl-4">
                  <div className="font-mono text-2xl font-bold text-primary text-glow">{s.v}</div>
                  <div className="text-xs text-muted-foreground font-mono mt-1">// {s.l}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-border/60 py-24">
        <div className="container">
          <div className="mb-16">
            <div className="text-secondary font-mono text-sm mb-2">// 01_features</div>
            <h2 className="text-4xl font-mono font-bold">
              The <span className="text-primary text-glow">stack</span>.
            </h2>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((f) => (
              <div
                key={f.title}
                className="group border border-border bg-card p-6 hover:border-primary hover:shadow-neon transition-all"
              >
                <f.icon className="h-8 w-8 text-primary mb-4 group-hover:scale-110 transition-transform" />
                <h3 className="font-mono font-bold text-foreground mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground font-mono leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className="border-t border-border/60 py-24 bg-muted/20">
        <div className="container grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <div className="text-secondary font-mono text-sm mb-2">// 02_security_model</div>
            <h2 className="text-4xl font-mono font-bold mb-6">
              Anti-replay by <span className="text-primary text-glow">design</span>.
            </h2>
            <p className="text-muted-foreground font-mono mb-8 leading-relaxed">
              Every request carries a fresh nonce, a timestamp, and an HMAC
              signature over the payload. The server rejects stale timestamps,
              reused nonces, mismatched HWIDs, and bad signatures — in that
              order, before touching the database.
            </p>
            <ul className="space-y-3 font-mono text-sm">
              {[
                "HMAC-SHA256 over license_key|hwid|nonce|timestamp",
                "30-second timestamp window",
                "Nonces stored server-side; reuse → 401",
                "HWID locked on first validation",
                "Signed responses — clients can verify authenticity",
                "Constant-time signature comparison",
              ].map((x) => (
                <li key={x} className="flex items-start gap-3">
                  <CheckCircle2 className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
                  <span className="text-foreground/90">{x}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-border bg-card p-6 font-mono text-xs shadow-neon">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border">
              <div className="flex gap-1.5">
                <div className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
                <div className="h-2.5 w-2.5 rounded-full bg-secondary/60" />
                <div className="h-2.5 w-2.5 rounded-full bg-primary/60" />
              </div>
              <span className="text-muted-foreground ml-2">request_flow.log</span>
            </div>
            <div className="space-y-2">
              {[
                ["[client]", "→ POST /validate-license", "primary"],
                ["[server]", "✓ timestamp fresh (Δ=4s)", "muted"],
                ["[server]", "✓ HMAC verified", "muted"],
                ["[server]", "✓ nonce unique → stored", "muted"],
                ["[server]", "✓ license active, not expired", "muted"],
                ["[server]", "✓ HWID match", "muted"],
                ["[server]", "← 200 { valid: true, signature: ... }", "primary"],
                ["[attacker]", "↻ replays same request", "destructive"],
                ["[server]", "✗ replayed_nonce → 401", "destructive"],
              ].map(([who, msg, color], i) => (
                <div key={i} className="flex gap-3">
                  <span className={`text-${color === "destructive" ? "destructive" : color === "primary" ? "primary" : "muted-foreground"}`}>
                    {who}
                  </span>
                  <span className={color === "destructive" ? "text-destructive" : "text-foreground/80"}>
                    {msg}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SDK */}
      <section id="sdk" className="border-t border-border/60 py-24">
        <div className="container">
          <div className="mb-12">
            <div className="text-secondary font-mono text-sm mb-2">// 03_client_sdk</div>
            <h2 className="text-4xl font-mono font-bold">
              Drop into your <span className="text-primary text-glow">C++</span> binary.
            </h2>
            <p className="text-muted-foreground font-mono mt-4 max-w-2xl">
              Requires OpenSSL + libcurl. Compute the HMAC client-side, send the
              request, parse the signed response. That's it.
            </p>
          </div>

          <div className="border border-border bg-card overflow-hidden shadow-neon">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
              <span className="font-mono text-xs text-muted-foreground">~/sentinel_client.cpp</span>
              <span className="font-mono text-xs text-primary">cpp · openssl · libcurl</span>
            </div>
            <pre className="p-6 overflow-x-auto text-xs font-mono leading-relaxed">
              <code className="text-foreground/90">{cppSnippet}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-border/60 py-24 bg-hero">
        <div className="container text-center max-w-2xl">
          <Lock className="h-12 w-12 text-primary mx-auto mb-6 animate-pulse-glow rounded" />
          <h2 className="text-4xl font-mono font-bold mb-4">
            Stop leaking <span className="text-primary text-glow">revenue</span>.
          </h2>
          <p className="text-muted-foreground font-mono mb-8">
            Spin up an admin panel. Generate keys. Ship. The protocol does the rest.
          </p>
          <Link to="/auth">
            <Button size="lg" className="font-mono shadow-neon">
              <Shield className="mr-2 h-4 w-4" />
              get_started
            </Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border/60 py-8">
        <div className="container text-center text-xs font-mono text-muted-foreground">
          SENTINEL_LICENSING_v1.0 · all systems nominal
        </div>
      </footer>
    </div>
  );
}
