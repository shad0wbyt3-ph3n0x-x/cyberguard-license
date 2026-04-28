import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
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
  RefreshCw, AlertTriangle, ShieldOff,
} from "lucide-react";

type License = {
  id: string;
  license_key: string;
  product: string;
  customer_email: string | null;
  notes: string | null;
  hwid: string | null;
  status: string;
  expires_at: string | null;
  activated_at: string | null;
  last_validated_at: string | null;
  created_at: string;
};

type Log = {
  id: string;
  license_key: string | null;
  hwid: string | null;
  ip: string | null;
  success: boolean;
  reason: string | null;
  created_at: string;
};

function genKey() {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `STNL-${hex.slice(0, 5)}-${hex.slice(5, 10)}-${hex.slice(10, 15)}-${hex.slice(15, 20)}-${hex.slice(20, 25)}-${hex.slice(25, 30)}-${hex.slice(30, 40)}`;
}

export default function Dashboard() {
  const nav = useNavigate();
  const { user, isAdmin, loading } = useAuth();
  const [licenses, setLicenses] = useState<License[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // form
  const [product, setProduct] = useState("default");
  const [customerEmail, setCustomerEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [days, setDays] = useState<string>("30");

  useEffect(() => {
    if (!loading && !user) nav("/auth");
  }, [user, loading, nav]);

  useEffect(() => {
    if (user && isAdmin) load();
  }, [user, isAdmin]);

  async function load() {
    setRefreshing(true);
    const [lic, lg] = await Promise.all([
      supabase.from("licenses").select("*").order("created_at", { ascending: false }),
      supabase.from("validation_logs").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    if (lic.data) setLicenses(lic.data as License[]);
    if (lg.data) setLogs(lg.data as Log[]);
    setRefreshing(false);
  }

  async function createLicense(e: React.FormEvent) {
    e.preventDefault();
    const expires_at = days && Number(days) > 0
      ? new Date(Date.now() + Number(days) * 86400_000).toISOString()
      : null;
    const { error } = await supabase.from("licenses").insert({
      license_key: genKey(),
      product,
      customer_email: customerEmail || null,
      notes: notes || null,
      expires_at,
      created_by: user!.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("license_generated");
    setOpen(false);
    setCustomerEmail(""); setNotes("");
    load();
  }

  async function revoke(id: string) {
    const { error } = await supabase.from("licenses").update({ status: "revoked" }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("revoked");
    load();
  }
  async function reactivate(id: string) {
    const { error } = await supabase.from("licenses").update({ status: "active" }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("reactivated");
    load();
  }
  async function unbindHwid(id: string) {
    const { error } = await supabase.from("licenses").update({ hwid: null, activated_at: null }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("hwid_cleared");
    load();
  }
  async function remove(id: string) {
    if (!confirm("delete this license permanently?")) return;
    const { error } = await supabase.from("licenses").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("deleted");
    load();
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
    return (
      <div className="min-h-screen flex items-center justify-center font-mono text-muted-foreground">
        loading_session...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center scanline bg-hero p-4">
        <div className="max-w-md text-center border border-destructive/60 bg-card p-8">
          <AlertTriangle className="h-10 w-10 text-destructive mx-auto mb-4" />
          <h1 className="font-mono font-bold text-xl mb-2">ACCESS_DENIED</h1>
          <p className="font-mono text-sm text-muted-foreground mb-6">
            Your account ({user?.email}) does not have admin privileges.
            <br /><br />
            Grant admin via SQL:
            <br />
            <code className="text-primary block mt-2 text-xs break-all">
              INSERT INTO user_roles (user_id, role) VALUES ('{user?.id}', 'admin');
            </code>
          </p>
          <Button onClick={signOut} variant="outline" className="font-mono">
            <LogOut className="h-4 w-4 mr-2" /> sign_out
          </Button>
        </div>
      </div>
    );
  }

  const stats = {
    total: licenses.length,
    active: licenses.filter((l) => l.status === "active").length,
    bound: licenses.filter((l) => l.hwid).length,
    expired: licenses.filter((l) => l.expires_at && new Date(l.expires_at) < new Date()).length,
  };

  return (
    <div className="min-h-screen scanline">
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
            <Button onClick={load} variant="ghost" size="sm" className="font-mono" disabled={refreshing}>
              <RefreshCw className={`h-4 w-4 mr-1 ${refreshing ? "animate-spin" : ""}`} /> refresh
            </Button>
            <Button onClick={signOut} variant="ghost" size="sm" className="font-mono">
              <LogOut className="h-4 w-4 mr-1" /> logout
            </Button>
          </div>
        </div>
      </header>

      <main className="container py-8">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { l: "total_keys", v: stats.total, c: "primary" },
            { l: "active", v: stats.active, c: "primary" },
            { l: "hwid_bound", v: stats.bound, c: "secondary" },
            { l: "expired", v: stats.expired, c: "destructive" },
          ].map((s) => (
            <div key={s.l} className="border border-border bg-card p-5">
              <div className="text-xs font-mono text-muted-foreground mb-1">// {s.l}</div>
              <div className={`text-3xl font-mono font-bold text-${s.c}`}>{s.v}</div>
            </div>
          ))}
        </div>

        <Tabs defaultValue="licenses">
          <div className="flex items-center justify-between mb-4">
            <TabsList className="bg-card border border-border">
              <TabsTrigger value="licenses" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <KeyIcon className="h-4 w-4 mr-2" /> licenses
              </TabsTrigger>
              <TabsTrigger value="logs" className="font-mono data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                <Activity className="h-4 w-4 mr-2" /> audit_log
              </TabsTrigger>
            </TabsList>

            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button className="font-mono shadow-neon">
                  <Plus className="h-4 w-4 mr-2" /> generate_key
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle className="font-mono">// generate_license</DialogTitle>
                </DialogHeader>
                <form onSubmit={createLicense} className="space-y-4">
                  <div>
                    <Label className="font-mono text-xs">$ product</Label>
                    <Input value={product} onChange={(e) => setProduct(e.target.value)} className="font-mono mt-1" required />
                  </div>
                  <div>
                    <Label className="font-mono text-xs">$ customer_email (optional)</Label>
                    <Input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="font-mono mt-1" />
                  </div>
                  <div>
                    <Label className="font-mono text-xs">$ expires_in_days (0 = never)</Label>
                    <Input type="number" min="0" value={days} onChange={(e) => setDays(e.target.value)} className="font-mono mt-1" />
                  </div>
                  <div>
                    <Label className="font-mono text-xs">$ notes</Label>
                    <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="font-mono mt-1" rows={2} />
                  </div>
                  <DialogFooter>
                    <Button type="submit" className="font-mono shadow-neon">commit</Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <TabsContent value="licenses">
            <div className="border border-border bg-card overflow-hidden">
              {licenses.length === 0 ? (
                <div className="p-12 text-center font-mono text-muted-foreground text-sm">
                  // no licenses yet — generate your first key
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm font-mono">
                    <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
                      <tr>
                        <th className="text-left p-3">key</th>
                        <th className="text-left p-3">product</th>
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
                            <td className="p-3 text-foreground/80">{l.product}</td>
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
                              {l.hwid ? (
                                <span className="text-secondary" title={l.hwid}>{l.hwid.slice(0, 12)}...</span>
                              ) : (
                                <span className="text-muted-foreground">unbound</span>
                              )}
                            </td>
                            <td className="p-3 text-xs text-muted-foreground">
                              {l.expires_at ? new Date(l.expires_at).toLocaleDateString() : "never"}
                            </td>
                            <td className="p-3 text-xs text-muted-foreground">{l.customer_email ?? "—"}</td>
                            <td className="p-3 text-right">
                              <div className="inline-flex gap-1">
                                {l.hwid && (
                                  <Button onClick={() => unbindHwid(l.id)} variant="ghost" size="sm" title="unbind hwid">
                                    <ShieldOff className="h-4 w-4 text-secondary" />
                                  </Button>
                                )}
                                {l.status === "active" ? (
                                  <Button onClick={() => revoke(l.id)} variant="ghost" size="sm" title="revoke">
                                    <ShieldOff className="h-4 w-4 text-destructive" />
                                  </Button>
                                ) : (
                                  <Button onClick={() => reactivate(l.id)} variant="ghost" size="sm" title="reactivate">
                                    <RefreshCw className="h-4 w-4 text-primary" />
                                  </Button>
                                )}
                                <Button onClick={() => remove(l.id)} variant="ghost" size="sm" title="delete">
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

          <TabsContent value="logs">
            <div className="border border-border bg-card overflow-hidden">
              {logs.length === 0 ? (
                <div className="p-12 text-center font-mono text-muted-foreground text-sm">
                  // no validation attempts logged yet
                </div>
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
                            {g.success ? (
                              <span className="text-primary">✓ ok</span>
                            ) : (
                              <span className="text-destructive">✗ fail</span>
                            )}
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
      </main>
    </div>
  );
}
