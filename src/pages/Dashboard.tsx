import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { TIER_LIMITS, formatLimit } from "@/lib/tiers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Shield, LogOut, Plus, Copy, Trash2, Activity, Key as KeyIcon,
  RefreshCw, ShieldOff, Boxes, Crown, ChevronRight, Settings, RotateCcw, Wand2, Layers, BarChart3,
} from "lucide-react";
import { Link } from "react-router-dom";
import SecretRevealDialog from "@/components/SecretRevealDialog";
import SubAppsPanel from "@/components/SubAppsPanel";
import LicenseSubAppsDialog from "@/components/LicenseSubAppsDialog";
import { useRealtime } from "@/hooks/useRealtime";
import UsageAnalytics from "@/components/UsageAnalytics";
import {
  DEFAULT_MASK, DEFAULT_PREFIX, MAX_MASK, MAX_PREFIX,
  generateKey, previewKey, validateMask, validatePrefix,
} from "@/lib/keyFormat";

type App = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  api_key_id: string;
  status: string;
  secret_version: number;
  secret_set_at: string;
  created_at: string;
  key_prefix: string;
  key_mask: string;
};

type License = {
  id: string;
  app_id: string;
  license_key: string;
  customer_email: string | null;
  notes: string | null;
  hwid: string | null;
  status: string;
  expires_at: string | null;
  duration_days: number | null;
  activated_at: string | null;
  last_validated_at: string | null;
  created_at: string;
};

type Log = {
  id: string;
  app_id: string | null;
  license_key: string | null;
  hwid: string | null;
  ip: string | null;
  success: boolean;
  reason: string | null;
  created_at: string;
};


export default function Dashboard() {
  const nav = useNavigate();
  const { user, subscription, isSuperAdmin, loading } = useAuth();
  const [apps, setApps] = useState<App[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [licenses, setLicenses] = useState<License[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // key-format dialog
  const [keyFormatOpen, setKeyFormatOpen] = useState(false);
  const [editPrefix, setEditPrefix] = useState(DEFAULT_PREFIX);
  const [editMask, setEditMask] = useState(DEFAULT_MASK);
  const [savingFormat, setSavingFormat] = useState(false);
  const [previewSample, setPreviewSample] = useState("");

  // dialogs
  const [appDialogOpen, setAppDialogOpen] = useState(false);
  const [licDialogOpen, setLicDialogOpen] = useState(false);
  const [secretReveal, setSecretReveal] = useState<{ secret: string; apiKeyId: string | null; title: string } | null>(null);
  const [licSubAppLicenseId, setLicSubAppLicenseId] = useState<string | null>(null);
  const [licSubAppKey, setLicSubAppKey] = useState<string>("");

  // app form
  const [appName, setAppName] = useState("");
  const [appDesc, setAppDesc] = useState("");
  const [customSecret, setCustomSecret] = useState("");
  const [useCustomSecret, setUseCustomSecret] = useState(false);

  // license form
  const [customerEmail, setCustomerEmail] = useState("");
  const [days, setDays] = useState("30");
  const [licNotes, setLicNotes] = useState("");

  useEffect(() => { if (!loading && !user) nav("/auth"); }, [user, loading, nav]);
  useEffect(() => { if (user) loadApps(); }, [user]);
  useEffect(() => { if (selectedAppId) loadAppData(selectedAppId); }, [selectedAppId]);

  // Live auto-update: any change to apps/licenses/logs refreshes silently
  useRealtime("dashboard_apps", ["apps"], () => loadApps(), !!user);
  useRealtime(
    `dashboard_app_${selectedAppId ?? "none"}`,
    ["licenses", "validation_logs"],
    () => { if (selectedAppId) loadAppData(selectedAppId); },
    !!selectedAppId,
  );

  const tier = subscription?.tier ?? "free";
  const limits = TIER_LIMITS[tier];

  async function loadApps() {
    setRefreshing(true);
    const { data } = await supabase.from("apps").select("*").order("created_at", { ascending: false });
    const list = (data ?? []) as App[];
    setApps(list);
    if (list.length && !selectedAppId) setSelectedAppId(list[0].id);
    if (list.length === 0) { setLicenses([]); setLogs([]); }
    setRefreshing(false);
  }

  async function loadAppData(appId: string) {
    const [lic, lg] = await Promise.all([
      supabase.from("licenses").select("*").eq("app_id", appId).order("created_at", { ascending: false }),
      supabase.from("validation_logs").select("*").eq("app_id", appId).order("created_at", { ascending: false }).limit(100),
    ]);
    setLicenses((lic.data ?? []) as License[]);
    setLogs((lg.data ?? []) as Log[]);
  }

  async function createApp(e: React.FormEvent) {
    e.preventDefault();
    if (apps.length >= limits.apps) {
      toast.error(`tier_limit: ${limits.label} allows ${formatLimit(limits.apps)} apps`);
      return;
    }
    const { data, error } = await supabase.functions.invoke("manage-app", {
      body: {
        action: "create_app",
        name: appName,
        description: appDesc || undefined,
        custom_secret: useCustomSecret && customSecret ? customSecret : undefined,
      },
    });
    if (error || !data?.ok) {
      toast.error(data?.error ?? error?.message ?? "create_failed");
      return;
    }
    toast.success("app_created");
    setAppDialogOpen(false);
    setAppName(""); setAppDesc(""); setCustomSecret(""); setUseCustomSecret(false);
    await loadApps();
    setSelectedAppId(data.app.id);
    setSecretReveal({ secret: data.hmac_secret, apiKeyId: data.app.api_key_id, title: "app_secret_generated" });
  }

  async function rotateSecret(app: App) {
    if (!confirm(`Rotate secret for "${app.name}"? Existing clients will fail until you redeploy with the new secret.`)) return;
    const { data, error } = await supabase.functions.invoke("manage-app", {
      body: { action: "rotate_secret", app_id: app.id },
    });
    if (error || !data?.ok) { toast.error(data?.error ?? error?.message ?? "rotate_failed"); return; }
    toast.success("secret_rotated");
    await loadApps();
    setSecretReveal({ secret: data.hmac_secret, apiKeyId: app.api_key_id, title: `secret_rotated // ${app.name}` });
  }

  function openKeyFormat(app: App) {
    setEditPrefix(app.key_prefix ?? DEFAULT_PREFIX);
    setEditMask(app.key_mask ?? DEFAULT_MASK);
    setPreviewSample(previewKey(app.key_prefix ?? DEFAULT_PREFIX, app.key_mask ?? DEFAULT_MASK));
    setKeyFormatOpen(true);
  }

  async function saveKeyFormat(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAppId) return;
    const pErr = validatePrefix(editPrefix);
    const mErr = validateMask(editMask);
    if (pErr) return toast.error(pErr);
    if (mErr) return toast.error(mErr);
    setSavingFormat(true);
    const { error } = await supabase.from("apps")
      .update({ key_prefix: editPrefix.trim(), key_mask: editMask })
      .eq("id", selectedAppId);
    setSavingFormat(false);
    if (error) return toast.error(error.message);
    toast.success("key_format_saved");
    setKeyFormatOpen(false);
    loadApps();
  }

  async function toggleAppStatus(app: App) {
    const next = app.status === "active" ? "revoked" : "active";
    const { error } = await supabase.from("apps").update({ status: next }).eq("id", app.id);
    if (error) return toast.error(error.message);
    toast.success(next === "revoked" ? "app_revoked" : "app_reactivated");
    loadApps();
  }

  async function deleteApp(app: App) {
    if (!confirm(`Delete "${app.name}" and all its licenses? This cannot be undone.`)) return;
    const { error } = await supabase.from("apps").delete().eq("id", app.id);
    if (error) return toast.error(error.message);
    toast.success("app_deleted");
    setSelectedAppId(null);
    loadApps();
  }

  async function createLicense(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAppId || !user) return;
    if (limits.licenses !== Infinity && licenses.length >= limits.licenses) {
      toast.error(`tier_limit: ${limits.label} allows ${formatLimit(limits.licenses)} licenses per app`);
      return;
    }
    const dur = days && Number(days) > 0 ? Number(days) : 0; // 0 = lifetime
    const app = apps.find((a) => a.id === selectedAppId);
    const prefix = app?.key_prefix ?? DEFAULT_PREFIX;
    const mask = app?.key_mask ?? DEFAULT_MASK;
    const { error } = await supabase.rpc("generate_license", {
      _app_id: selectedAppId,
      _license_key: generateKey(prefix, mask),
      _customer_email: customerEmail || null,
      _notes: licNotes || null,
      _duration_days: dur,
    });
    if (error) { toast.error(error.message); return; }
    toast.success("license_generated");
    setLicDialogOpen(false);
    setCustomerEmail(""); setLicNotes("");
    loadAppData(selectedAppId);
  }

  async function licenseAction(id: string, patch: Partial<License>) {
    const { error } = await supabase.from("licenses").update(patch).eq("id", id);
    if (error) return toast.error(error.message);
    if (selectedAppId) loadAppData(selectedAppId);
  }

  async function deleteLicense(id: string) {
    if (!confirm("delete license?")) return;
    const { error } = await supabase.from("licenses").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("deleted");
    if (selectedAppId) loadAppData(selectedAppId);
  }

  function copy(text: string) {
    navigator.clipboard.writeText(text);
    toast.success("copied");
  }

  async function signOut() {
    await supabase.auth.signOut();
    nav("/");
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center font-mono text-muted-foreground">loading_session...</div>;
  }

  const selectedApp = apps.find((a) => a.id === selectedAppId) ?? null;

  return (
    <div className="min-h-screen scanline">
      <SecretRevealDialog
        open={!!secretReveal}
        onOpenChange={(v) => !v && setSecretReveal(null)}
        secret={secretReveal?.secret ?? null}
        apiKeyId={secretReveal?.apiKeyId ?? null}
        title={secretReveal?.title ?? ""}
      />
      <LicenseSubAppsDialog
        open={!!licSubAppLicenseId}
        onOpenChange={(v) => !v && setLicSubAppLicenseId(null)}
        licenseId={licSubAppLicenseId}
        appId={selectedAppId}
        licenseKey={licSubAppKey}
      />

      <Dialog open={keyFormatOpen} onOpenChange={setKeyFormatOpen}>
        <DialogContent className="bg-card border-border max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-mono">// configure_key_format</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveKeyFormat} className="space-y-4">
            <div>
              <Label className="font-mono text-xs">$ prefix (max {MAX_PREFIX} chars, A-Z 0-9 _)</Label>
              <Input
                value={editPrefix}
                onChange={(e) => { setEditPrefix(e.target.value); setPreviewSample(previewKey(e.target.value, editMask)); }}
                maxLength={MAX_PREFIX}
                className="font-mono mt-1"
                placeholder={DEFAULT_PREFIX}
              />
            </div>
            <div>
              <Label className="font-mono text-xs">$ mask (max {MAX_MASK} chars)</Label>
              <Input
                value={editMask}
                onChange={(e) => { setEditMask(e.target.value); setPreviewSample(previewKey(editPrefix, e.target.value)); }}
                maxLength={MAX_MASK}
                className="font-mono mt-1"
                placeholder={DEFAULT_MASK}
              />
              <div className="text-[10px] font-mono text-muted-foreground mt-2 space-y-0.5">
                <div>// X = random hex (0-9 A-F)</div>
                <div>// N = random digit · A = random letter · * = random alphanumeric</div>
                <div>// any other char (e.g. - / _) is kept literally</div>
              </div>
            </div>
            <div className="border border-border bg-muted/20 p-3 font-mono text-xs">
              <div className="text-muted-foreground mb-1">// preview</div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-primary text-glow break-all">{previewSample || previewKey(editPrefix, editMask)}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewSample(previewKey(editPrefix, editMask))}>
                  <RefreshCw className="h-3 w-3" />
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" className="font-mono" onClick={() => { setEditPrefix(DEFAULT_PREFIX); setEditMask(DEFAULT_MASK); setPreviewSample(previewKey(DEFAULT_PREFIX, DEFAULT_MASK)); }}>
                reset_default
              </Button>
              <Button type="submit" className="font-mono shadow-neon" disabled={savingFormat}>
                {savingFormat ? "saving..." : "commit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <header className="border-b border-border/60 backdrop-blur-sm bg-background/70 sticky top-0 z-40">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="h-6 w-6 text-primary" />
            <div>
              <div className="font-mono font-bold text-glow">SENTINEL_PANEL</div>
              <div className="text-xs font-mono text-muted-foreground">// {user?.email}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isSuperAdmin && (
              <Link to="/admin">
                <Badge variant="outline" className="font-mono border-destructive/60 text-destructive cursor-pointer hover:bg-destructive/10">
                  <Crown className="h-3 w-3 mr-1" /> SUPER_ADMIN
                </Badge>
              </Link>
            )}
            <Link to="/pricing">
              <Badge variant="outline" className="font-mono border-secondary/60 text-secondary cursor-pointer hover:bg-secondary/10">
                <Crown className="h-3 w-3 mr-1" /> {limits.label}
              </Badge>
            </Link>
            <Link to="/sub-users">
              <Button variant="ghost" size="sm" className="font-mono">
                <Crown className="h-4 w-4 mr-1" /> sub_users
              </Button>
            </Link>
            <Link to="/api-tester">
              <Button variant="ghost" size="sm" className="font-mono">
                <Activity className="h-4 w-4 mr-1" /> api_tester
              </Button>
            </Link>
            <Link to="/docs">
              <Button variant="ghost" size="sm" className="font-mono">docs</Button>
            </Link>
            <Button onClick={loadApps} variant="ghost" size="sm" className="font-mono" disabled={refreshing}>
              <RefreshCw className={`h-4 w-4 mr-1 ${refreshing ? "animate-spin" : ""}`} /> refresh
            </Button>
            <Button onClick={signOut} variant="ghost" size="sm" className="font-mono">
              <LogOut className="h-4 w-4 mr-1" /> logout
            </Button>
          </div>
        </div>
      </header>

      <main className="container py-8 grid lg:grid-cols-[280px_1fr] gap-6">
        {/* Sidebar — Apps */}
        <aside className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-mono text-xs text-muted-foreground">// apps ({apps.length}/{formatLimit(limits.apps)})</div>
            <Dialog open={appDialogOpen} onOpenChange={setAppDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="ghost" className="h-7 px-2 font-mono">
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-card border-border">
                <DialogHeader><DialogTitle className="font-mono">// register_app</DialogTitle></DialogHeader>
                <form onSubmit={createApp} className="space-y-4">
                  <div>
                    <Label className="font-mono text-xs">$ name</Label>
                    <Input value={appName} onChange={(e) => setAppName(e.target.value)} required maxLength={100} className="font-mono mt-1" placeholder="MyGame v2" />
                  </div>
                  <div>
                    <Label className="font-mono text-xs">$ description</Label>
                    <Textarea value={appDesc} onChange={(e) => setAppDesc(e.target.value)} maxLength={500} className="font-mono mt-1" rows={2} />
                  </div>
                  <div>
                    <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground cursor-pointer">
                      <input type="checkbox" checked={useCustomSecret} onChange={(e) => setUseCustomSecret(e.target.checked)} className="accent-primary" />
                      provide my own HMAC secret (advanced)
                    </label>
                    {useCustomSecret && (
                      <Input
                        value={customSecret} onChange={(e) => setCustomSecret(e.target.value)}
                        minLength={32} maxLength={256}
                        className="font-mono mt-2" placeholder="32-256 char secret"
                      />
                    )}
                    {!useCustomSecret && (
                      <div className="text-xs font-mono text-muted-foreground mt-2">// 256-bit cryptographically random secret will be generated</div>
                    )}
                  </div>
                  <DialogFooter>
                    <Button type="submit" className="font-mono shadow-neon">commit</Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          {apps.length === 0 && (
            <div className="border border-border bg-card p-4 font-mono text-xs text-muted-foreground text-center">
              <Boxes className="h-6 w-6 mx-auto mb-2 opacity-50" />
              // no apps yet
            </div>
          )}

          {apps.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelectedAppId(a.id)}
              className={`w-full text-left border p-3 transition-all ${
                selectedAppId === a.id
                  ? "border-primary bg-primary/5 shadow-neon"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sm truncate">{a.name}</span>
                {a.status === "revoked" ? (
                  <Badge variant="destructive" className="font-mono text-[10px] py-0">revoked</Badge>
                ) : (
                  <ChevronRight className="h-3 w-3 text-primary flex-shrink-0" />
                )}
              </div>
              <div className="text-[10px] font-mono text-muted-foreground mt-1 truncate">{a.api_key_id}</div>
            </button>
          ))}
        </aside>

        {/* Main */}
        <section>
          {!selectedApp ? (
            <div className="border border-border bg-card p-12 text-center font-mono text-muted-foreground">
              {apps.length === 0
                ? "// register your first app to begin →"
                : "// select an app from the sidebar"}
            </div>
          ) : (
            <>
              {/* App header */}
              <div className="border border-border bg-card p-5 mb-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <h2 className="font-mono text-xl font-bold text-glow">{selectedApp.name}</h2>
                    {selectedApp.description && <p className="font-mono text-sm text-muted-foreground mt-1">{selectedApp.description}</p>}
                    <div className="mt-3 space-y-1 font-mono text-xs">
                      <button onClick={() => copy(selectedApp.api_key_id)} className="flex items-center gap-2 text-secondary hover:text-glow group">
                        <span className="text-muted-foreground">api_key_id:</span>
                        <span>{selectedApp.api_key_id}</span>
                        <Copy className="h-3 w-3 opacity-60 group-hover:opacity-100" />
                      </button>
                      <div className="text-muted-foreground">
                        secret_version: <span className="text-foreground">v{selectedApp.secret_version}</span>
                        <span className="ml-3">last_rotated: {new Date(selectedApp.secret_set_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => openKeyFormat(selectedApp)} className="font-mono">
                      <Wand2 className="h-3.5 w-3.5 mr-1.5" /> key_format
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => rotateSecret(selectedApp)} className="font-mono">
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> rotate_secret
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => toggleAppStatus(selectedApp)} className="font-mono">
                      <ShieldOff className="h-3.5 w-3.5 mr-1.5" />
                      {selectedApp.status === "active" ? "revoke" : "reactivate"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => deleteApp(selectedApp)} className="font-mono text-destructive hover:text-destructive border-destructive/40">
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" /> delete
                    </Button>
                  </div>
                </div>
              </div>

              <div className="mb-4">
                <SubAppsPanel appId={selectedApp.id} ownerId={selectedApp.user_id ?? user!.id} />
              </div>

              <Tabs defaultValue="licenses">
                <div className="flex items-center justify-between mb-4">
                  <TabsList className="bg-card border border-border">
                    <TabsTrigger value="licenses" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                      <KeyIcon className="h-4 w-4 mr-2" /> keys ({licenses.length}{limits.licenses === Infinity ? "" : `/${limits.licenses}`})
                    </TabsTrigger>
                    <TabsTrigger value="logs" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                      <Activity className="h-4 w-4 mr-2" /> audit_log
                    </TabsTrigger>
                    <TabsTrigger value="analytics" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                      <BarChart3 className="h-4 w-4 mr-2" /> analytics
                    </TabsTrigger>
                  </TabsList>

                  <Dialog open={licDialogOpen} onOpenChange={setLicDialogOpen}>
                    <DialogTrigger asChild>
                      <Button className="font-mono shadow-neon">
                        <Plus className="h-4 w-4 mr-2" /> generate_key
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="bg-card border-border">
                      <DialogHeader><DialogTitle className="font-mono">// generate_license</DialogTitle></DialogHeader>
                      <form onSubmit={createLicense} className="space-y-4">
                        <div>
                          <Label className="font-mono text-xs">$ customer_email (optional)</Label>
                          <Input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="font-mono mt-1" />
                        </div>
                        <div>
                          <Label className="font-mono text-xs">$ duration_days (0 = lifetime, counts from first device bind)</Label>
                          <Input type="number" min="0" value={days} onChange={(e) => setDays(e.target.value)} className="font-mono mt-1" />
                        </div>
                        <div>
                          <Label className="font-mono text-xs">$ notes</Label>
                          <Textarea value={licNotes} onChange={(e) => setLicNotes(e.target.value)} className="font-mono mt-1" rows={2} />
                        </div>
                        <DialogFooter><Button type="submit" className="font-mono shadow-neon">commit</Button></DialogFooter>
                      </form>
                    </DialogContent>
                  </Dialog>
                </div>

                <TabsContent value="licenses">
                  <div className="border border-border bg-card overflow-hidden">
                    {licenses.length === 0 ? (
                      <div className="p-12 text-center font-mono text-muted-foreground text-sm">// no keys for this app</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm font-mono">
                          <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                            <tr>
                              <th className="text-left p-3">key</th>
                              <th className="text-left p-3">status</th>
                              <th className="text-left p-3">hwid</th>
                              <th className="text-left p-3">expires</th>
                              <th className="text-left p-3">customer</th>
                              <th className="text-right p-3">actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {licenses.map((l) => {
                              const expired = l.expires_at && new Date(l.expires_at) < new Date();
                              return (
                                <tr key={l.id} className="border-b border-border/60 hover:bg-muted/20">
                                  <td className="p-3">
                                    <button onClick={() => copy(l.license_key)} className="text-primary hover:text-glow flex items-center gap-1 text-xs">
                                      {l.license_key.slice(0, 24)}...
                                      <Copy className="h-3 w-3" />
                                    </button>
                                  </td>
                                  <td className="p-3">
                                    {l.status === "revoked" ? (
                                      <Badge variant="destructive" className="font-mono">revoked</Badge>
                                    ) : expired ? (
                                      <Badge variant="destructive" className="font-mono">expired</Badge>
                                    ) : (
                                      <Badge className="font-mono bg-primary/20 text-primary border border-primary/40 hover:bg-primary/20">active</Badge>
                                    )}
                                  </td>
                                  <td className="p-3 text-xs">
                                    {l.hwid ? <span className="text-secondary" title={l.hwid}>{l.hwid.slice(0, 12)}...</span> : <span className="text-muted-foreground">unbound</span>}
                                  </td>
                                  <td className="p-3 text-xs text-muted-foreground">
                                    {l.expires_at
                                      ? new Date(l.expires_at).toLocaleDateString()
                                      : l.duration_days
                                        ? <span className="text-muted-foreground/70">{l.duration_days}d on bind</span>
                                        : "never"}
                                  </td>
                                  <td className="p-3 text-xs text-muted-foreground">{l.customer_email ?? "—"}</td>
                                  <td className="p-3 text-right">
                                    <div className="inline-flex gap-1">
                                      <Button onClick={() => { setLicSubAppLicenseId(l.id); setLicSubAppKey(l.license_key); }} variant="ghost" size="sm" title="sub_apps">
                                        <Layers className="h-4 w-4 text-secondary" />
                                      </Button>
                                      {l.hwid && (
                                        <Button onClick={() => licenseAction(l.id, { hwid: null })} variant="ghost" size="sm" title="reset hwid (expiry keeps running)">
                                          <RotateCcw className="h-4 w-4 text-secondary" />
                                        </Button>
                                      )}
                                      {l.status === "active" ? (
                                        <Button onClick={() => licenseAction(l.id, { status: "revoked" })} variant="ghost" size="sm" title="revoke">
                                          <ShieldOff className="h-4 w-4 text-destructive" />
                                        </Button>
                                      ) : (
                                        <Button onClick={() => licenseAction(l.id, { status: "active" })} variant="ghost" size="sm" title="reactivate">
                                          <RefreshCw className="h-4 w-4 text-primary" />
                                        </Button>
                                      )}
                                      <Button onClick={() => deleteLicense(l.id)} variant="ghost" size="sm" title="delete">
                                        <Trash2 className="h-4 w-4 text-destructive" />
                                      </Button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="analytics">
                  <UsageAnalytics logs={logs} licenses={licenses} />
                </TabsContent>

                <TabsContent value="logs">
                  <div className="border border-border bg-card overflow-hidden">
                    {logs.length === 0 ? (
                      <div className="p-12 text-center font-mono text-muted-foreground text-sm">// no validation attempts logged for this app</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm font-mono">
                          <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                            <tr>
                              <th className="text-left p-3">timestamp</th>
                              <th className="text-left p-3">result</th>
                              <th className="text-left p-3">reason</th>
                              <th className="text-left p-3">key</th>
                              <th className="text-left p-3">hwid</th>
                              <th className="text-left p-3">ip</th>
                            </tr>
                          </thead>
                          <tbody>
                            {logs.map((g) => (
                              <tr key={g.id} className="border-b border-border/60 hover:bg-muted/20">
                                <td className="p-3 text-xs text-muted-foreground">{new Date(g.created_at).toLocaleString()}</td>
                                <td className="p-3">
                                  {g.success ? <span className="text-primary">✓ ok</span> : <span className="text-destructive">✗ fail</span>}
                                </td>
                                <td className="p-3 text-xs text-foreground/80">{g.reason}</td>
                                <td className="p-3 text-xs text-secondary">{g.license_key?.slice(0, 16) ?? "—"}...</td>
                                <td className="p-3 text-xs text-muted-foreground">{g.hwid?.slice(0, 12) ?? "—"}</td>
                                <td className="p-3 text-xs text-muted-foreground">{g.ip}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
