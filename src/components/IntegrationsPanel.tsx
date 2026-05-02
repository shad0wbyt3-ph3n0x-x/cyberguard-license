import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plug, ShoppingBag, CreditCard, Eye, EyeOff, Save, Trash2 } from "lucide-react";

type Row = {
  id: string;
  provider: string;
  enabled: boolean;
  config: Record<string, string>;
  updated_at: string;
};

const PROVIDERS = [
  {
    id: "stripe",
    label: "Stripe",
    icon: CreditCard,
    accent: "primary" as const,
    fields: [
      { key: "publishable_key", label: "publishable_key", placeholder: "pk_live_...", secret: false },
      { key: "secret_key",      label: "secret_key",      placeholder: "sk_live_...", secret: true  },
      { key: "webhook_secret",  label: "webhook_secret",  placeholder: "whsec_...",   secret: true  },
    ],
  },
  {
    id: "shopify",
    label: "Shopify",
    icon: ShoppingBag,
    accent: "secondary" as const,
    fields: [
      { key: "shop_domain",    label: "shop_domain",    placeholder: "your-store.myshopify.com", secret: false },
      { key: "admin_token",    label: "admin_api_token", placeholder: "shpat_...",               secret: true  },
      { key: "storefront_token", label: "storefront_token", placeholder: "shpsa_...",            secret: true  },
    ],
  },
] as const;

export default function IntegrationsPanel({ isOwner }: { isOwner: boolean }) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { if (isOwner) load(); else setLoading(false); }, [isOwner]);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase.from("integration_credentials").select("*");
    if (error) { toast.error(error.message); setLoading(false); return; }
    const map: Record<string, Row> = {};
    (data ?? []).forEach((r) => { map[r.provider] = r as Row; });
    setRows(map);
    setLoading(false);
  }

  function setField(provider: string, key: string, value: string) {
    setDrafts((d) => ({ ...d, [provider]: { ...(d[provider] ?? {}), [key]: value } }));
  }

  function valueFor(provider: string, key: string) {
    return drafts[provider]?.[key] ?? rows[provider]?.config?.[key] ?? "";
  }

  async function save(providerId: string) {
    setBusy(providerId);
    const merged = { ...(rows[providerId]?.config ?? {}), ...(drafts[providerId] ?? {}) };
    const { error } = await supabase
      .from("integration_credentials")
      .upsert(
        { provider: providerId, config: merged, enabled: rows[providerId]?.enabled ?? false, updated_by: (await supabase.auth.getUser()).data.user?.id ?? null, updated_at: new Date().toISOString() },
        { onConflict: "provider" }
      );
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(`${providerId}_saved`);
    setDrafts((d) => ({ ...d, [providerId]: {} }));
    load();
  }

  async function toggleEnabled(providerId: string, enabled: boolean) {
    setBusy(providerId);
    const existing = rows[providerId];
    const { error } = await supabase
      .from("integration_credentials")
      .upsert(
        { provider: providerId, enabled, config: existing?.config ?? {}, updated_by: (await supabase.auth.getUser()).data.user?.id ?? null, updated_at: new Date().toISOString() },
        { onConflict: "provider" }
      );
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(enabled ? `${providerId}_enabled` : `${providerId}_disabled`);
    load();
  }

  async function clearProvider(providerId: string) {
    if (!confirm(`Delete ${providerId} keys? This cannot be undone.`)) return;
    setBusy(providerId);
    const { error } = await supabase.from("integration_credentials").delete().eq("provider", providerId);
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success(`${providerId}_cleared`);
    setDrafts((d) => ({ ...d, [providerId]: {} }));
    load();
  }

  if (!isOwner) {
    return (
      <div className="border border-destructive/40 bg-destructive/5 p-6 font-mono text-sm text-destructive">
        <div className="font-bold mb-1">access_denied</div>
        <div className="text-xs text-muted-foreground">// integrations are owner-only — only the platform owner can view or edit payment provider keys.</div>
      </div>
    );
  }

  if (loading) {
    return <div className="font-mono text-muted-foreground text-sm">loading_integrations...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Plug className="h-4 w-4 text-primary" />
          <h3 className="font-mono font-bold text-glow">payment_integrations</h3>
        </div>
        <p className="text-xs font-mono text-muted-foreground">
          // bring-your-own-key — keys are stored encrypted at rest and only readable by the owner account
        </p>
      </div>

      {PROVIDERS.map((p) => {
        const row = rows[p.id];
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
                    {row ? `// updated ${new Date(row.updated_at).toLocaleString()}` : "// not_configured"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {row?.enabled
                  ? <Badge className={`font-mono bg-${p.accent}/20 text-${p.accent} border border-${p.accent}/40 hover:bg-${p.accent}/20`}>enabled</Badge>
                  : <Badge variant="outline" className="font-mono">disabled</Badge>}
                <Switch
                  checked={!!row?.enabled}
                  disabled={busy === p.id || !row}
                  onCheckedChange={(v) => toggleEnabled(p.id, v)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {p.fields.map((f) => {
                const isRevealed = reveal[`${p.id}.${f.key}`];
                const v = valueFor(p.id, f.key);
                const isSecret = f.secret && !isRevealed;
                return (
                  <div key={f.key} className="space-y-1">
                    <label className="text-[11px] font-mono text-muted-foreground">{f.label}</label>
                    <div className="relative">
                      <Input
                        value={v}
                        type={isSecret ? "password" : "text"}
                        onChange={(e) => setField(p.id, f.key, e.target.value)}
                        placeholder={f.placeholder}
                        className="font-mono pr-10"
                        autoComplete="off"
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
              {row && (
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

      <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-xs text-muted-foreground space-y-1">
        <div className="text-secondary">// owner_only_zone</div>
        <div>· keys are protected by row-level security — only the platform owner (first super_admin) can read or modify them</div>
        <div>· toggle <span className="text-primary">enabled</span> to activate a provider for checkout flows</div>
        <div>· clearing keys revokes the integration immediately on next request</div>
      </div>
    </div>
  );
}
