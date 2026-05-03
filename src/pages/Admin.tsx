import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Shield, ArrowLeft, Users, Boxes, Key as KeyIcon, Activity,
  Search, ShieldOff, RefreshCw, Crown, UserCog, Plus, X, RotateCcw, Palette, Plug,
} from "lucide-react";
import { Link } from "react-router-dom";
import { THEMES, applyTheme, fetchActiveTheme, setActiveTheme, type ThemeName } from "@/lib/theme";
import IntegrationsPanel from "@/components/IntegrationsPanel";
import { useRealtime } from "@/hooks/useRealtime";

type ProfileRow = { user_id: string; email: string | null; display_name: string | null; created_at: string };
type SubRow = { user_id: string; tier: string; status: string; current_period_end: string | null };
type AppRow = { id: string; user_id: string; name: string; api_key_id: string; status: string; secret_version: number; created_at: string };
type LicRow = { id: string; user_id: string; app_id: string; license_key: string; status: string; hwid: string | null; expires_at: string | null; customer_email: string | null; created_at: string };
type LogRow = { id: string; user_id: string | null; app_id: string | null; license_key: string | null; success: boolean; reason: string | null; ip: string | null; created_at: string };
type RoleRow = { id: string; user_id: string; role: "super_admin" | "admin"; created_at: string };

export default function Admin() {
  const nav = useNavigate();
  const { user, isSuperAdmin, loading } = useAuth();

  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [subs, setSubs] = useState<Record<string, SubRow>>({});
  const [apps, setApps] = useState<AppRow[]>([]);
  const [licenses, setLicenses] = useState<LicRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [q, setQ] = useState("");
  const [roleQ, setRoleQ] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [theme, setTheme] = useState<ThemeName>("sentinel");
  const [savingTheme, setSavingTheme] = useState(false);

  // Owner = the very first super_admin (sorted by created_at). Only owner manages payment integrations.
  const ownerId = roles
    .filter((r) => r.role === "super_admin")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.user_id;
  const isOwner = !!user && !!ownerId && user.id === ownerId;

  useEffect(() => { fetchActiveTheme().then(setTheme).catch(() => {}); }, []);

  async function saveTheme(next: ThemeName) {
    const prev = theme;
    setTheme(next);
    applyTheme(next); // optimistic local
    setSavingTheme(true);
    try {
      await setActiveTheme(next);
      toast.success(`theme set to ${next}`);
    } catch (e: unknown) {
      setTheme(prev);
      applyTheme(prev);
      toast.error(e instanceof Error ? e.message : "failed to save theme");
    } finally {
      setSavingTheme(false);
    }
  }

  useEffect(() => {
    if (loading) return;
    if (!user) { nav("/auth"); return; }
    if (!isSuperAdmin) { nav("/dashboard"); return; }
    loadAll();
  }, [user, isSuperAdmin, loading, nav]);

  // Live auto-update across every admin tab
  useRealtime(
    "admin_all",
    ["profiles", "subscriptions", "apps", "licenses", "validation_logs", "user_roles", "integration_credentials"],
    () => loadAll(),
    !!isSuperAdmin,
  );

  async function loadAll() {
    setRefreshing(true);
    const [p, s, a, l, lg, r] = await Promise.all([
      supabase.from("profiles").select("user_id, email, display_name, created_at").order("created_at", { ascending: false }),
      supabase.from("subscriptions").select("user_id, tier, status, current_period_end"),
      supabase.from("apps").select("id, user_id, name, api_key_id, status, secret_version, created_at").order("created_at", { ascending: false }),
      supabase.from("licenses").select("id, user_id, app_id, license_key, status, hwid, expires_at, customer_email, created_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("validation_logs").select("id, user_id, app_id, license_key, success, reason, ip, created_at").order("created_at", { ascending: false }).limit(200),
      supabase.from("user_roles").select("id, user_id, role, created_at"),
    ]);
    setProfiles((p.data ?? []) as ProfileRow[]);
    const subMap: Record<string, SubRow> = {};
    ((s.data ?? []) as SubRow[]).forEach((row) => { subMap[row.user_id] = row; });
    setSubs(subMap);
    setApps((a.data ?? []) as AppRow[]);
    setLicenses((l.data ?? []) as LicRow[]);
    setLogs((lg.data ?? []) as LogRow[]);
    setRoles((r.data ?? []) as RoleRow[]);
    setRefreshing(false);
  }

  async function grantRole(userId: string, role: "super_admin" | "admin") {
    if (role === "super_admin") {
      const typed = prompt(`Granting SUPER_ADMIN to this user gives them full platform control.\n\nType GRANT (uppercase) to confirm:`);
      if (typed !== "GRANT") { toast.error("cancelled"); return; }
    }
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) {
      if (error.code === "23505") toast.error("user already has this role");
      else toast.error(error.message);
      return;
    }
    toast.success(`granted ${role}`);
    loadAll();
  }

  async function revokeRole(roleRow: RoleRow) {
    if (roleRow.user_id === user?.id && roleRow.role === "super_admin") {
      const others = roles.filter((r) => r.role === "super_admin" && r.id !== roleRow.id).length;
      if (others === 0) {
        toast.error("cannot revoke last super_admin");
        return;
      }
      if (!confirm("Revoke YOUR OWN super_admin? You will lose admin access.")) return;
    } else if (!confirm(`Revoke ${roleRow.role}?`)) return;
    const { error } = await supabase.from("user_roles").delete().eq("id", roleRow.id);
    if (error) return toast.error(error.message);
    toast.success("revoked");
    loadAll();
  }


  async function changeTier(userId: string, tier: "free" | "pro" | "business") {
    const { error } = await supabase
      .from("subscriptions")
      .update({ tier, status: "active", updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (error) return toast.error(error.message);
    toast.success(`tier_set: ${tier}`);
    loadAll();
  }

  async function toggleApp(app: AppRow) {
    const next = app.status === "active" ? "revoked" : "active";
    const { error } = await supabase.from("apps").update({ status: next }).eq("id", app.id);
    if (error) return toast.error(error.message);
    toast.success(next === "revoked" ? "app_revoked" : "app_reactivated");
    loadAll();
  }
  async function toggleLicense(l: LicRow) {
    const next = l.status === "active" ? "revoked" : "active";
    const { error } = await supabase.from("licenses").update({ status: next }).eq("id", l.id);
    if (error) return toast.error(error.message);
    toast.success(next === "revoked" ? "license_revoked" : "license_reactivated");
    loadAll();
  }
  async function resetHwid(l: LicRow) {
    if (!l.hwid) return toast.error("hwid_already_unbound");
    if (!confirm(`reset hwid for ${l.license_key.slice(0, 16)}...? (expiration clock keeps running from first bind)`)) return;
    const { error } = await supabase.from("licenses")
      .update({ hwid: null })
      .eq("id", l.id);
    if (error) return toast.error(error.message);
    toast.success("hwid_reset");
    loadAll();
  }

  if (loading || !isSuperAdmin) {
    return <div className="min-h-screen flex items-center justify-center font-mono text-muted-foreground">verifying_clearance...</div>;
  }

  const ql = q.trim().toLowerCase();
  const fProfiles = profiles.filter((p) => !ql || p.email?.toLowerCase().includes(ql) || p.user_id.includes(ql));
  const fApps = apps.filter((a) => !ql || a.name.toLowerCase().includes(ql) || a.api_key_id.toLowerCase().includes(ql) || a.user_id.includes(ql));
  const fLicenses = licenses.filter((l) => !ql || l.license_key.toLowerCase().includes(ql) || l.customer_email?.toLowerCase().includes(ql) || l.user_id.includes(ql));
  const fLogs = logs.filter((g) => !ql || g.license_key?.toLowerCase().includes(ql) || g.ip?.includes(ql) || g.reason?.includes(ql));

  const totals = {
    users: profiles.length,
    apps: apps.length,
    licenses: licenses.length,
    paid: Object.values(subs).filter((s) => s.tier !== "free").length,
  };

  function emailFor(uid: string | null) {
    if (!uid) return "—";
    return profiles.find((p) => p.user_id === uid)?.email ?? uid.slice(0, 8);
  }

  return (
    <div className="min-h-screen scanline">
      <header className="border-b border-destructive/40 backdrop-blur-sm bg-background/70 sticky top-0 z-40">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <Crown className="h-6 w-6 text-destructive" />
            <div>
              <div className="font-mono font-bold text-destructive">SUPER_ADMIN</div>
              <div className="text-xs font-mono text-muted-foreground">// platform overview</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={loadAll} variant="ghost" size="sm" className="font-mono" disabled={refreshing}>
              <RefreshCw className={`h-4 w-4 mr-1 ${refreshing ? "animate-spin" : ""}`} /> refresh
            </Button>
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" className="font-mono">
                <ArrowLeft className="h-4 w-4 mr-1" /> back_to_panel
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container py-8 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "users", value: totals.users, icon: Users, color: "primary" },
            { label: "paid_subs", value: totals.paid, icon: Crown, color: "secondary" },
            { label: "apps", value: totals.apps, icon: Boxes, color: "primary" },
            { label: "licenses", value: totals.licenses, icon: KeyIcon, color: "secondary" },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-muted-foreground">// {s.label}</span>
                  <Icon className={`h-4 w-4 text-${s.color}`} />
                </div>
                <div className="font-mono text-3xl font-bold text-glow mt-2">{s.value}</div>
              </div>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="search email / api_key_id / license / ip / user_id..."
            className="font-mono pl-10"
          />
        </div>

        <Tabs defaultValue="users">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="users" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Users className="h-4 w-4 mr-2" /> users ({fProfiles.length})
            </TabsTrigger>
            <TabsTrigger value="apps" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Boxes className="h-4 w-4 mr-2" /> apps ({fApps.length})
            </TabsTrigger>
            <TabsTrigger value="licenses" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <KeyIcon className="h-4 w-4 mr-2" /> licenses ({fLicenses.length})
            </TabsTrigger>
            <TabsTrigger value="logs" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <Activity className="h-4 w-4 mr-2" /> logs ({fLogs.length})
            </TabsTrigger>
            <TabsTrigger value="roles" className="font-mono data-[state=active]:bg-destructive data-[state=active]:text-destructive-foreground">
              <UserCog className="h-4 w-4 mr-2" /> roles ({roles.length})
            </TabsTrigger>
            <TabsTrigger value="settings" className="font-mono data-[state=active]:bg-secondary data-[state=active]:text-secondary-foreground">
              <Palette className="h-4 w-4 mr-2" /> settings
            </TabsTrigger>
            {isOwner && (
              <TabsTrigger value="integrations" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Plug className="h-4 w-4 mr-2" /> integrations
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="users">
            <div className="border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">email</th>
                    <th className="text-left p-3">tier</th>
                    <th className="text-left p-3">status</th>
                    <th className="text-left p-3">apps</th>
                    <th className="text-left p-3">licenses</th>
                    <th className="text-left p-3">joined</th>
                  </tr>
                </thead>
                <tbody>
                  {fProfiles.map((p) => {
                    const sub = subs[p.user_id];
                    const userApps = apps.filter((a) => a.user_id === p.user_id).length;
                    const userLics = licenses.filter((l) => l.user_id === p.user_id).length;
                    const tier = sub?.tier ?? "free";
                    return (
                      <tr key={p.user_id} className="border-b border-border/60 hover:bg-muted/20">
                        <td className="p-3">
                          <div>{p.email}</div>
                          <div className="text-[10px] text-muted-foreground">{p.user_id.slice(0, 8)}</div>
                        </td>
                        <td className="p-3">
                          <select
                            value={tier}
                            onChange={(e) => changeTier(p.user_id, e.target.value as "free" | "pro" | "business")}
                            className={`font-mono text-xs bg-background border px-2 py-1 cursor-pointer ${tier === "free" ? "border-muted-foreground/40" : tier === "pro" ? "border-primary/60 text-primary" : "border-secondary/60 text-secondary"}`}
                          >
                            <option value="free">free</option>
                            <option value="pro">pro</option>
                            <option value="business">business</option>
                          </select>
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">{sub?.status ?? "active"}</td>
                        <td className="p-3 text-xs">{userApps}</td>
                        <td className="p-3 text-xs">{userLics}</td>
                        <td className="p-3 text-xs text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {fProfiles.length === 0 && <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no users</div>}
            </div>
          </TabsContent>

          <TabsContent value="apps">
            <div className="border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">app</th>
                    <th className="text-left p-3">owner</th>
                    <th className="text-left p-3">api_key_id</th>
                    <th className="text-left p-3">v</th>
                    <th className="text-left p-3">status</th>
                    <th className="text-right p-3">action</th>
                  </tr>
                </thead>
                <tbody>
                  {fApps.map((a) => (
                    <tr key={a.id} className="border-b border-border/60 hover:bg-muted/20">
                      <td className="p-3">{a.name}</td>
                      <td className="p-3 text-xs text-muted-foreground">{emailFor(a.user_id)}</td>
                      <td className="p-3 text-xs text-secondary">{a.api_key_id}</td>
                      <td className="p-3 text-xs">v{a.secret_version}</td>
                      <td className="p-3">
                        {a.status === "revoked"
                          ? <Badge variant="destructive" className="font-mono">revoked</Badge>
                          : <Badge className="font-mono bg-primary/20 text-primary border border-primary/40 hover:bg-primary/20">active</Badge>}
                      </td>
                      <td className="p-3 text-right">
                        <Button onClick={() => toggleApp(a)} variant="ghost" size="sm" title={a.status === "active" ? "revoke" : "reactivate"}>
                          {a.status === "active"
                            ? <ShieldOff className="h-4 w-4 text-destructive" />
                            : <RefreshCw className="h-4 w-4 text-primary" />}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {fApps.length === 0 && <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no apps</div>}
            </div>
          </TabsContent>

          <TabsContent value="licenses">
            <div className="border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">key</th>
                    <th className="text-left p-3">owner</th>
                    <th className="text-left p-3">customer</th>
                    <th className="text-left p-3">status</th>
                    <th className="text-left p-3">hwid</th>
                    <th className="text-left p-3">expires</th>
                    <th className="text-right p-3">action</th>
                  </tr>
                </thead>
                <tbody>
                  {fLicenses.map((l) => {
                    const expired = l.expires_at && new Date(l.expires_at) < new Date();
                    return (
                      <tr key={l.id} className="border-b border-border/60 hover:bg-muted/20">
                        <td className="p-3 text-xs text-primary">{l.license_key.slice(0, 24)}...</td>
                        <td className="p-3 text-xs text-muted-foreground">{emailFor(l.user_id)}</td>
                        <td className="p-3 text-xs text-muted-foreground">{l.customer_email ?? "—"}</td>
                        <td className="p-3">
                          {l.status === "revoked"
                            ? <Badge variant="destructive" className="font-mono">revoked</Badge>
                            : expired
                              ? <Badge variant="destructive" className="font-mono">expired</Badge>
                              : <Badge className="font-mono bg-primary/20 text-primary border border-primary/40 hover:bg-primary/20">active</Badge>}
                        </td>
                        <td className="p-3 text-xs">{l.hwid ? <span className="text-secondary">{l.hwid.slice(0, 10)}...</span> : <span className="text-muted-foreground">unbound</span>}</td>
                        <td className="p-3 text-xs text-muted-foreground">{l.expires_at ? new Date(l.expires_at).toLocaleDateString() : "never"}</td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {l.hwid && (
                              <Button onClick={() => resetHwid(l)} variant="ghost" size="sm" title="reset hwid">
                                <RotateCcw className="h-4 w-4 text-secondary" />
                              </Button>
                            )}
                            <Button onClick={() => toggleLicense(l)} variant="ghost" size="sm" title={l.status === "active" ? "revoke" : "reactivate"}>
                              {l.status === "active"
                                ? <ShieldOff className="h-4 w-4 text-destructive" />
                                : <RefreshCw className="h-4 w-4 text-primary" />}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {fLicenses.length === 0 && <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no licenses</div>}
            </div>
          </TabsContent>

          <TabsContent value="logs">
            <div className="border border-border bg-card overflow-x-auto">
              <table className="w-full text-sm font-mono">
                <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">timestamp</th>
                    <th className="text-left p-3">owner</th>
                    <th className="text-left p-3">result</th>
                    <th className="text-left p-3">reason</th>
                    <th className="text-left p-3">key</th>
                    <th className="text-left p-3">ip</th>
                  </tr>
                </thead>
                <tbody>
                  {fLogs.map((g) => (
                    <tr key={g.id} className="border-b border-border/60 hover:bg-muted/20">
                      <td className="p-3 text-xs text-muted-foreground">{new Date(g.created_at).toLocaleString()}</td>
                      <td className="p-3 text-xs text-muted-foreground">{emailFor(g.user_id)}</td>
                      <td className="p-3">
                        {g.success ? <span className="text-primary">✓ ok</span> : <span className="text-destructive">✗ fail</span>}
                      </td>
                      <td className="p-3 text-xs">{g.reason}</td>
                      <td className="p-3 text-xs text-secondary">{g.license_key?.slice(0, 16) ?? "—"}...</td>
                      <td className="p-3 text-xs text-muted-foreground">{g.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {fLogs.length === 0 && <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no logs</div>}
            </div>
          </TabsContent>

          <TabsContent value="roles">
            <div className="space-y-4">
              {/* Current staff list */}
              <div className="border border-destructive/40 bg-card">
                <div className="border-b border-border p-3 font-mono text-xs text-muted-foreground flex items-center gap-2">
                  <UserCog className="h-3.5 w-3.5 text-destructive" /> // current_staff ({roles.length})
                </div>
                {roles.length === 0 ? (
                  <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no staff assigned</div>
                ) : (
                  <table className="w-full text-sm font-mono">
                    <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                      <tr>
                        <th className="text-left p-3">user</th>
                        <th className="text-left p-3">role</th>
                        <th className="text-left p-3">granted</th>
                        <th className="text-right p-3">action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roles.map((r) => {
                        const p = profiles.find((pp) => pp.user_id === r.user_id);
                        const isMe = r.user_id === user?.id;
                        return (
                          <tr key={r.id} className="border-b border-border/60 hover:bg-muted/20">
                            <td className="p-3">
                              <div>{p?.email ?? r.user_id.slice(0, 8)}</div>
                              <div className="text-[10px] text-muted-foreground">{r.user_id.slice(0, 12)}{isMe && " · YOU"}</div>
                            </td>
                            <td className="p-3">
                              {r.role === "super_admin" ? (
                                <Badge className="font-mono bg-destructive/20 text-destructive border border-destructive/40 hover:bg-destructive/20">
                                  <Crown className="h-3 w-3 mr-1" /> super_admin
                                </Badge>
                              ) : (
                                <Badge className="font-mono bg-secondary/20 text-secondary border border-secondary/40 hover:bg-secondary/20">
                                  <Shield className="h-3 w-3 mr-1" /> admin
                                </Badge>
                              )}
                            </td>
                            <td className="p-3 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</td>
                            <td className="p-3 text-right">
                              <Button onClick={() => revokeRole(r)} variant="ghost" size="sm" title="revoke role">
                                <X className="h-4 w-4 text-destructive" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Grant role section */}
              <div className="border border-border bg-card">
                <div className="border-b border-border p-3 font-mono text-xs text-muted-foreground flex items-center gap-2">
                  <Plus className="h-3.5 w-3.5 text-primary" /> // grant_role
                </div>
                <div className="p-3 border-b border-border">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={roleQ} onChange={(e) => setRoleQ(e.target.value)}
                      placeholder="search user by email..."
                      className="font-mono pl-10"
                    />
                  </div>
                </div>
                <div className="max-h-96 overflow-y-auto">
                  {(() => {
                    const ql = roleQ.trim().toLowerCase();
                    const candidates = profiles
                      .filter((p) => !ql || p.email?.toLowerCase().includes(ql) || p.user_id.includes(ql))
                      .slice(0, 50);
                    if (candidates.length === 0) {
                      return <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no users match</div>;
                    }
                    return (
                      <table className="w-full text-sm font-mono">
                        <tbody>
                          {candidates.map((p) => {
                            const userRoles = roles.filter((r) => r.user_id === p.user_id).map((r) => r.role);
                            const hasSuper = userRoles.includes("super_admin");
                            const hasAdmin = userRoles.includes("admin");
                            return (
                              <tr key={p.user_id} className="border-b border-border/60 hover:bg-muted/20">
                                <td className="p-3">
                                  <div>{p.email}</div>
                                  <div className="text-[10px] text-muted-foreground">{p.user_id.slice(0, 12)}</div>
                                </td>
                                <td className="p-3 text-right">
                                  <div className="inline-flex gap-2">
                                    <Button
                                      onClick={() => grantRole(p.user_id, "admin")}
                                      disabled={hasAdmin || hasSuper}
                                      size="sm" variant="outline"
                                      className="font-mono border-secondary/60 text-secondary hover:bg-secondary/10"
                                    >
                                      <Shield className="h-3.5 w-3.5 mr-1.5" />
                                      {hasAdmin ? "is_admin" : "+ admin"}
                                    </Button>
                                    <Button
                                      onClick={() => grantRole(p.user_id, "super_admin")}
                                      disabled={hasSuper}
                                      size="sm" variant="outline"
                                      className="font-mono border-destructive/60 text-destructive hover:bg-destructive/10"
                                      title="requires typing GRANT to confirm"
                                    >
                                      <Crown className="h-3.5 w-3.5 mr-1.5" />
                                      {hasSuper ? "is_super" : "+ super_admin"}
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </div>

              <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-xs text-muted-foreground space-y-1">
                <div className="text-secondary"><Shield className="inline h-3.5 w-3.5 mr-1" /> role_reference:</div>
                <div>· <span className="text-destructive">super_admin</span> — full read + revoke + manage roles. First-ever user gets this automatically. Granting requires typing <span className="text-destructive">GRANT</span>.</div>
                <div>· <span className="text-secondary">admin</span> — read-only access to all accounts (cannot revoke or grant)</div>
                <div className="text-muted-foreground/60 pt-1">// last super_admin cannot be revoked (safety lock)</div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="settings">
            <div className="border border-border bg-card p-6 space-y-6">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Palette className="h-4 w-4 text-secondary" />
                  <h3 className="font-mono font-bold text-glow">site_theme</h3>
                </div>
                <p className="text-xs font-mono text-muted-foreground">
                  // applies globally to every visitor in real-time, including the auth page
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {THEMES.map((t) => {
                  const active = theme === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      disabled={savingTheme}
                      onClick={() => saveTheme(t.value)}
                      data-theme={t.value}
                      className={`text-left border p-4 font-mono transition-all ${
                        active
                          ? "border-primary shadow-neon bg-[hsl(var(--card))]"
                          : "border-border hover:border-primary/60 bg-[hsl(var(--card))]"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-sm font-bold" style={{ color: "hsl(var(--primary))", textShadow: "var(--glow-text)" }}>
                          {t.label.toLowerCase()}
                        </span>
                        {active && (
                          <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 border" style={{ color: "hsl(var(--primary))", borderColor: "hsl(var(--primary))" }}>
                            active
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2 mb-3">
                        <span className="h-6 w-6 rounded-sm border" style={{ background: "hsl(var(--primary))", borderColor: "hsl(var(--border))" }} />
                        <span className="h-6 w-6 rounded-sm border" style={{ background: "hsl(var(--secondary))", borderColor: "hsl(var(--border))" }} />
                        <span className="h-6 w-6 rounded-sm border" style={{ background: "hsl(var(--background))", borderColor: "hsl(var(--border))" }} />
                        <span className="h-6 w-6 rounded-sm border" style={{ background: "hsl(var(--muted))", borderColor: "hsl(var(--border))" }} />
                      </div>
                      <div className="text-[11px] text-muted-foreground">{t.description}</div>
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] font-mono text-muted-foreground border-t border-border/60 pt-3">
                // change is broadcast via realtime — every open tab restyles within ~1s
              </div>
            </div>
          </TabsContent>

          <TabsContent value="integrations">
            <IntegrationsPanel isOwner={isOwner} />
          </TabsContent>
        </Tabs>

        <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-xs text-muted-foreground">
          <Shield className="inline h-3.5 w-3.5 mr-1 text-secondary" />
          super_admin_mode — all actions on this page are logged in the database audit trail.
        </div>
      </main>
    </div>
  );
}
