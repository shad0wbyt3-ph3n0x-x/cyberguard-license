import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plug, ShoppingBag, CreditCard, Eye, EyeOff, Save, Trash2 } from "lucide-react";

type Item = {
  provider: string;
  enabled: boolean;
  updated_at: string;
  meta: Record<string, string | boolean>;
};

const PROVIDERS = [
  {
    id: "stripe",
    label: "Stripe",
    icon: CreditCard,
    accent: "primary" as const,
    fields: [
      { key: "publishable_key",   placeholder: "pk_live_...",  secret: false },
      { key: "secret_key",        placeholder: "sk_live_...",  secret: true  },
      { key: "webhook_secret",    placeholder: "whsec_...",    secret: true  },
      { key: "price_id_pro",      placeholder: "price_... (PRO tier)",      secret: false },
      { key: "price_id_business", placeholder: "price_... (BUSINESS tier)", secret: false },
    ],
  },
  {
    id: "shopify",
    label: "Shopify",
    icon: ShoppingBag,
    accent: "secondary" as const,
    fields: [
      { key: "shop_domain",      placeholder: "your-store.myshopify.com", secret: false },
      { key: "admin_token",      placeholder: "shpat_...",                secret: true  },
      { key: "storefront_token", placeholder: "shpsa_...",                secret: true  },
    ],
  },
] as const;

export default function IntegrationsPanel({ isOwner }: { isOwner: boolean }) {
  const [items, setItems] = useState<Record<string, Item>>({});
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { if (isOwner) load(); else setLoading(false); }, [isOwner]);

  async function call(action: string, provider: string, fields?: Record<string, string>, enabled?: boolean) {
    const { data, error } = await supabase.functions.invoke("manage-integration", {
      body: { action, provider, fields, enabled },
    });
    if (error) throw new Error(error.message);
    if (!data?.ok) throw new Error(data?.error ?? "request_failed");
    return data;
  }

  async function load() {
    setLoading(true);
    try {
      const data = await call("list", "stripe");
      const map: Record<string, Item> = {};
      (data.items ?? []).forEach((it: Item) => { map[it.provider] = it; });
      setItems(map);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "load_failed");
    } finally { setLoading(false); }
  }

  function setField(provider: string, key: string, value: string) {
    setDrafts((d) => ({ ...d, [provider]: { ...(d[provider] ?? {}), [key]: value } }));
  }
  function valueFor(provider: string, key: string, isSecret: boolean) {
    const draft = drafts[provider]?.[key];
    if (typeof draft === "string") return draft;
    if (isSecret) {
      const m = items[provider]?.meta?.[`${key}_set`];
      return m ? "" : "";
    }
    return (items[provider]?.meta?.[key] as string) ?? "";
  }

  async function save(providerId: string) {
    setBusy(providerId);
    try {
      await call("save", providerId, drafts[providerId] ?? {});
      toast.success(`${providerId}_saved`);
      setDrafts((d) => ({ ...d, [providerId]: {} }));
      load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "save_failed"); }
    finally { setBusy(null); }
  }

  async function toggleEnabled(providerId: string, enabled: boolean) {
    setBusy(providerId);
    try {
      await call("toggle", providerId, undefined, enabled);
      toast.success(enabled ? `${providerId}_enabled` : `${providerId}_disabled`);
      load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "toggle_failed"); }
    finally { setBusy(null); }
  }

  async function clearProvider(providerId: string) {
    if (!confirm(`Delete ${providerId} keys? This cannot be undone.`)) return;
    setBusy(providerId);
    try {
      await call("clear", providerId);
      toast.success(`${providerId}_cleared`);
      setDrafts((d) => ({ ...d, [providerId]: {} }));
      load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "clear_failed"); }
    finally { setBusy(null); }
  }

  if (!isOwner) {
    return (
      <div className="border border-destructive/40 bg-destructive/5 p-6 font-mono text-sm text-destructive">
        <div className="font-bold mb-1">access_denied</div>
        <div className="text-xs text-muted-foreground">// integrations are owner-only — only the platform owner can view or edit payment provider keys.</div>
      </div>
    );
  }

  if (loading) return <div className="font-mono text-muted-foreground text-sm">loading_integrations...</div>;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Plug className="h-4 w-4 text-primary" />
          <h3 className="font-mono font-bold text-glow">payment_integrations</h3>
        </div>
        <p className="text-xs font-mono text-muted-foreground">
          // bring-your-own-key — secrets are AES-GCM encrypted server-side and never returned to the browser
        </p>
      </div>

      {PROVIDERS.map((p) => {
        const item = items[p.id];
        const Icon = p.icon;
        const dirty = Object.keys(drafts[p.id] ?? {}).length > 0;
        return (
          <div key={p.id} className={`border bg-card p-5 space-y-4 border-${p.accent}/40`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Icon className={`h-5 w-5 text-${p.accent}`} />
                <div>
                  <div className={`font-mono font-bold text-${p.accent}`}>{p.label.toLowerCase()}</div>
                  <div className="text-[10px] font-mono text-muted-foreground">
                    {item ? `// updated ${new Date(item.updated_at).toLocaleString()}` : "// not_configured"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {item?.enabled
                  ? <Badge className={`font-mono bg-${p.accent}/20 text-${p.accent} border border-${p.accent}/40 hover:bg-${p.accent}/20`}>enabled</Badge>
                  : <Badge variant="outline" className="font-mono">disabled</Badge>}
                <Switch
                  checked={!!item?.enabled}
                  disabled={busy === p.id || !item}
                  onCheckedChange={(v) => toggleEnabled(p.id, v)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {p.fields.map((f) => {
                const isRevealed = reveal[`${p.id}.${f.key}`];
                const v = valueFor(p.id, f.key, f.secret);
                const placeholder = f.secret && item?.meta?.[`${f.key}_set`]
                  ? `set · ${item.meta[`${f.key}_mask` as string] ?? "configured"} (enter new to replace)`
                  : f.placeholder;
                const isMasked = f.secret && !isRevealed;
                return (
                  <div key={f.key} className="space-y-1">
                    <label className="text-[11px] font-mono text-muted-foreground">{f.key}</label>
                    <div className="relative">
                      <Input
                        value={v}
                        type={isMasked ? "password" : "text"}
                        onChange={(e) => setField(p.id, f.key, e.target.value)}
                        placeholder={placeholder}
                        className="font-mono pr-10"
                        autoComplete="off"
                        maxLength={512}
                      />
                      {f.secret && (
                        <button
                          type="button"
                          onClick={() => setReveal((r) => ({ ...r, [`${p.id}.${f.key}`]: !isRevealed }))}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                          aria-label={isRevealed ? "hide" : "reveal"}
                        >
                          {isRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
              {item && (
                <Button
                  type="button" variant="ghost" size="sm" className="font-mono text-destructive hover:text-destructive"
                  disabled={busy === p.id}
                  onClick={() => clearProvider(p.id)}
                >
                  <Trash2 className="h-4 w-4 mr-1" /> clear
                </Button>
              )}
              <Button
                type="button" size="sm" className="font-mono"
                disabled={busy === p.id || !dirty}
                onClick={() => save(p.id)}
              >
                <Save className="h-4 w-4 mr-1" /> {busy === p.id ? "saving..." : "save"}
              </Button>
            </div>
          </div>
        );
      })}

      <div className="border border-primary/40 bg-primary/5 p-4 font-mono text-xs space-y-2">
        <div className="text-primary font-bold">// stripe_webhook_setup (required for auto plan activation)</div>
        <div className="text-muted-foreground">1. Stripe → Developers → Webhooks → Add endpoint, paste this URL:</div>
        <div className="flex items-center gap-2">
          <code className="bg-background border border-border px-2 py-1 break-all text-secondary">{`https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/stripe-webhook`}</code>
          <Button type="button" size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(`https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/stripe-webhook`); toast.success("copied"); }}>copy</Button>
        </div>
        <div className="text-muted-foreground">2. Events: checkout.session.completed, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted</div>
        <div className="text-muted-foreground">3. Copy the signing secret (whsec_...) into <span className="text-primary">webhook_secret</span> above and save.</div>
        <div className={items.stripe?.meta?.webhook_secret_set ? "text-primary" : "text-destructive"}>
          status: {items.stripe?.meta?.webhook_secret_set ? "webhook_secret saved ✓" : "webhook_secret missing — paid plans will not auto-activate"}
        </div>
      </div>

      <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-xs text-muted-foreground space-y-1">
        <div className="text-secondary">// owner_only_zone</div>
        <div>· secrets are encrypted with AES-GCM before storage and only decrypted by edge functions</div>
        <div>· the browser only sees the last 4 characters of each saved secret</div>
        <div>· toggle <span className="text-primary">enabled</span> to activate a provider for checkout flows</div>
      </div>
    </div>
  );
}
