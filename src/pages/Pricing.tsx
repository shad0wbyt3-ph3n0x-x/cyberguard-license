import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Check, X, Crown, ArrowLeft, Zap, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Tier = {
  id: string; name: string; price: string; period: string;
  popular?: boolean;
  features: readonly (readonly [string, boolean])[];
  cta: string; accent: string;
};
const tiers: readonly Tier[] = [
  {
    id: "free",
    name: "FREE",
    price: "$0",
    period: "forever",
    features: [
      ["1 application", true],
      ["25 license keys", true],
      ["HWID binding", true],
      ["HMAC + nonce anti-replay", true],
      ["Audit log", true],
      ["Multiple apps", false],
      ["Priority support", false],
    ],
    cta: "current_tier",
    accent: "muted",
  },
  {
    id: "pro",
    name: "PRO",
    price: "$10",
    period: "/ month",
    popular: true,
    features: [
      ["5 applications", true],
      ["Unlimited license keys", true],
      ["Per-app secret rotation", true],
      ["HWID binding", true],
      ["HMAC + nonce anti-replay", true],
      ["Audit log", true],
      ["Email support", true],
    ],
    cta: "upgrade_to_pro",
    accent: "primary",
  },
  {
    id: "business",
    name: "BUSINESS",
    price: "$24.99",
    period: "/ month",
    features: [
      ["Unlimited applications", true],
      ["Unlimited license keys", true],
      ["Per-app secret rotation", true],
      ["HWID binding", true],
      ["HMAC + nonce anti-replay", true],
      ["Audit log retention", true],
      ["Priority support", true],
    ],
    cta: "upgrade_to_business",
    accent: "secondary",
  },
] as const;

export default function Pricing() {
  const { subscription, user } = useAuth();
  const currentTier = subscription?.tier ?? "free";

  return (
    <div className="min-h-screen scanline">
      <Header />
      <section className="container py-16 max-w-6xl">
        {user && (
          <Link to="/dashboard" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary font-mono text-sm mb-8 transition-colors">
            <ArrowLeft className="h-4 w-4" /> back_to_dashboard
          </Link>
        )}

        <div className="text-center mb-16">
          <div className="text-secondary font-mono text-sm mb-2">// subscriptions</div>
          <h1 className="text-4xl md:text-5xl font-mono font-bold mb-4">
            Pick your <span className="text-primary text-glow">tier</span>.
          </h1>
          <p className="text-muted-foreground font-mono max-w-xl mx-auto">
            Cancel anytime. Free forever for solo devs.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {tiers.map((t) => {
            const isCurrent = t.id === currentTier;
            const accent = t.accent;
            return (
              <div
                key={t.id}
                className={`relative border bg-card p-8 transition-all ${
                  t.popular
                    ? "border-primary shadow-neon md:scale-105"
                    : `border-border hover:border-${accent}/60`
                }`}
              >
                {t.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-primary text-primary-foreground font-mono text-xs animate-pulse-glow">
                    most_popular
                  </div>
                )}
                <div className={`font-mono text-${accent === "muted" ? "muted-foreground" : accent} text-sm mb-2`}>// {t.name}</div>
                <div className="flex items-baseline gap-1 mb-6">
                  <span className="font-mono text-4xl font-bold text-glow">{t.price}</span>
                  <span className="font-mono text-sm text-muted-foreground">{t.period}</span>
                </div>

                <ul className="space-y-3 mb-8">
                  {t.features.map(([f, ok]) => (
                    <li key={f as string} className="flex items-start gap-2 font-mono text-sm">
                      {ok
                        ? <Check className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
                        : <X className="h-4 w-4 text-muted-foreground/40 mt-0.5 flex-shrink-0" />}
                      <span className={ok ? "text-foreground/90" : "text-muted-foreground/60 line-through"}>{f}</span>
                    </li>
                  ))}
                </ul>

                {isCurrent ? (
                  <Button disabled className="w-full font-mono">
                    <Crown className="h-4 w-4 mr-2" /> active_tier
                  </Button>
                ) : t.id === "free" ? (
                  <Button variant="outline" disabled className="w-full font-mono">free_tier</Button>
                ) : (
                  <Link to={user ? "/dashboard" : "/auth"}>
                    <Button className={`w-full font-mono ${t.popular ? "shadow-neon" : ""}`}>
                      <Zap className="h-4 w-4 mr-2" /> {t.cta}
                    </Button>
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-12 text-center font-mono text-xs text-muted-foreground">
          // billing powered by Stripe · cancel any time from the customer portal
        </div>
      </section>
    </div>
  );
}
