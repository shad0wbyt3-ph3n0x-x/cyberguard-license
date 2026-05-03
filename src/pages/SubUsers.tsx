import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { TIER_LIMITS, formatLimit } from "@/lib/tiers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2, Users, RefreshCw, Mail, Crown } from "lucide-react";
import { useRealtime } from "@/hooks/useRealtime";

type Invite = {
  id: string;
  parent_user_id: string;
  email: string;
  child_user_id: string | null;
  status: string;
  quota_day: number; quota_week: number; quota_month: number; quota_3month: number; quota_lifetime: number;
  used_day: number; used_week: number; used_month: number; used_3month: number; used_lifetime: number;
  created_at: string;
};

const BUCKETS = [
  { key: "day", label: "1-day", q: "quota_day", u: "used_day" },
  { key: "week", label: "1-week", q: "quota_week", u: "used_week" },
  { key: "month", label: "1-month", q: "quota_month", u: "used_month" },
  { key: "3month", label: "3-month", q: "quota_3month", u: "used_3month" },
  { key: "lifetime", label: "lifetime", q: "quota_lifetime", u: "used_lifetime" },
] as const;

export default function SubUsers() {
  const nav = useNavigate();
  const { user, subscription, loading } = useAuth();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);

  // form
  const [email, setEmail] = useState("");
  const [qDay, setQDay] = useState("0");
  const [qWeek, setQWeek] = useState("0");
  const [qMonth, setQMonth] = useState("0");
  const [q3Month, setQ3Month] = useState("0");
  const [qLifetime, setQLifetime] = useState("0");

  const tier = subscription?.tier ?? "free";
  const limits = TIER_LIMITS[tier];

  useEffect(() => {
    if (loading) return;
    if (!user) { nav("/auth"); return; }
    load();
  }, [user, loading, nav]);

  useRealtime("sub_user_invites_live", ["sub_user_invites"], () => load(), !!user);

  async function load() {
    setRefreshing(true);
    const { data } = await supabase
      .from("sub_user_invites")
      .select("*")
      .eq("parent_user_id", user!.id)
      .order("created_at", { ascending: false });
    setInvites((data ?? []) as Invite[]);
    setRefreshing(false);
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (limits.subUsers === 0) { toast.error("upgrade to PRO or BUSINESS to add sub-users"); return; }
    if (limits.subUsers !== Infinity && invites.length >= limits.subUsers) {
      toast.error(`tier_limit: ${limits.label} allows ${formatLimit(limits.subUsers)} sub-users`);
      return;
    }
    const { error } = await supabase.from("sub_user_invites").insert({
      parent_user_id: user!.id,
      email: email.trim().toLowerCase(),
      quota_day: Number(qDay) || 0,
      quota_week: Number(qWeek) || 0,
      quota_month: Number(qMonth) || 0,
      quota_3month: Number(q3Month) || 0,
      quota_lifetime: Number(qLifetime) || 0,
    });
    if (error) { toast.error(error.code === "23505" ? "already invited" : error.message); return; }
    toast.success("sub_user_invited");
    setOpen(false);
    setEmail(""); setQDay("0"); setQWeek("0"); setQMonth("0"); setQ3Month("0"); setQLifetime("0");
    load();
  }

  async function remove(id: string) {
    if (!confirm("revoke this sub-user invite?")) return;
    const { error } = await supabase.from("sub_user_invites").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("removed");
    load();
  }

  async function updateQuota(inv: Invite, field: string, value: number) {
    const { error } = await supabase.from("sub_user_invites").update({ [field]: value } as never).eq("id", inv.id);
    if (error) return toast.error(error.message);
    load();
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center font-mono text-muted-foreground">loading_session...</div>;
  }

  const canAdd = limits.subUsers > 0;

  return (
    <div className="min-h-screen scanline">
      <header className="border-b border-border/60 backdrop-blur-sm bg-background/70 sticky top-0 z-40">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="h-6 w-6 text-primary" />
            <div>
              <div className="font-mono font-bold text-glow">SUB_USERS</div>
              <div className="text-xs font-mono text-muted-foreground">// delegate license generation</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono border-secondary/60 text-secondary">
              <Crown className="h-3 w-3 mr-1" /> {limits.label}
            </Badge>
            <Button onClick={load} variant="ghost" size="sm" className="font-mono" disabled={refreshing}>
              <RefreshCw className={`h-4 w-4 mr-1 ${refreshing ? "animate-spin" : ""}`} /> refresh
            </Button>
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" className="font-mono">
                <ArrowLeft className="h-4 w-4 mr-1" /> back
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container py-8 space-y-6">
        {!canAdd && (
          <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-sm">
            <div className="text-secondary mb-1">// upgrade required</div>
            <div className="text-muted-foreground">
              Sub-users are available on <Link to="/pricing" className="text-primary underline">PRO (3 sub-users) or BUSINESS (unlimited)</Link>.
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="font-mono text-xs text-muted-foreground">
            // sub-users ({invites.length}{limits.subUsers === Infinity ? "" : `/${limits.subUsers}`})
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="font-mono shadow-neon" disabled={!canAdd}>
                <Plus className="h-4 w-4 mr-2" /> invite_sub_user
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-card border-border max-w-lg">
              <DialogHeader><DialogTitle className="font-mono">// invite_sub_user</DialogTitle></DialogHeader>
              <form onSubmit={invite} className="space-y-4">
                <div>
                  <Label className="font-mono text-xs">$ email</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="font-mono mt-1" placeholder="user@example.com" />
                  <div className="text-[10px] font-mono text-muted-foreground mt-1">// they'll be auto-linked when they sign up with this email</div>
                </div>
                <div className="space-y-2">
                  <Label className="font-mono text-xs">$ key_quotas (max keys they can mint per duration)</Label>
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { l: "day", v: qDay, set: setQDay },
                      { l: "week", v: qWeek, set: setQWeek },
                      { l: "month", v: qMonth, set: setQMonth },
                      { l: "3-month", v: q3Month, set: setQ3Month },
                      { l: "lifetime", v: qLifetime, set: setQLifetime },
                    ].map((b) => (
                      <div key={b.l}>
                        <div className="text-[10px] font-mono text-muted-foreground mb-1">{b.l}</div>
                        <Input type="number" min="0" value={b.v} onChange={(e) => b.set(e.target.value)} className="font-mono" />
                      </div>
                    ))}
                  </div>
                </div>
                <DialogFooter><Button type="submit" className="font-mono shadow-neon">commit</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm font-mono">
            <thead className="bg-muted/30 border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="text-left p-3">email</th>
                <th className="text-left p-3">status</th>
                {BUCKETS.map((b) => <th key={b.key} className="text-left p-3">{b.label}</th>)}
                <th className="text-right p-3">action</th>
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => (
                <tr key={inv.id} className="border-b border-border/60 hover:bg-muted/20">
                  <td className="p-3">
                    <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-muted-foreground" />{inv.email}</div>
                    {inv.child_user_id && <div className="text-[10px] text-muted-foreground mt-0.5">linked: {inv.child_user_id.slice(0, 8)}</div>}
                  </td>
                  <td className="p-3">
                    {inv.status === "accepted"
                      ? <Badge className="font-mono bg-primary/20 text-primary border border-primary/40 hover:bg-primary/20">active</Badge>
                      : <Badge variant="outline" className="font-mono">pending</Badge>}
                  </td>
                  {BUCKETS.map((b) => {
                    const used = inv[b.u as keyof Invite] as number;
                    const quota = inv[b.q as keyof Invite] as number;
                    return (
                      <td key={b.key} className="p-3 text-xs">
                        <div className="flex items-center gap-1">
                          <span className={used >= quota && quota > 0 ? "text-destructive" : "text-foreground"}>{used}</span>
                          <span className="text-muted-foreground">/</span>
                          <Input
                            type="number" min={used} value={quota}
                            onChange={(e) => updateQuota(inv, b.q, Number(e.target.value) || 0)}
                            className="font-mono h-7 w-16 text-xs"
                          />
                        </div>
                      </td>
                    );
                  })}
                  <td className="p-3 text-right">
                    <Button onClick={() => remove(inv.id)} variant="ghost" size="sm" title="revoke">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {invites.length === 0 && <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no sub-users yet</div>}
        </div>

        <div className="border border-secondary/40 bg-secondary/5 p-4 font-mono text-xs text-muted-foreground space-y-1">
          <div className="text-secondary">// how_it_works:</div>
          <div>· enter sub-user's email and quotas per duration bucket</div>
          <div>· when they sign up with that email, they're auto-linked to your account</div>
          <div>· they can generate licenses on YOUR apps, but only within their quota</div>
          <div>· duration buckets: day=1d, week=7d, month=30d, 3-month=90d, lifetime=never</div>
          <div>· you can adjust quotas anytime; setting to 0 blocks that bucket</div>
        </div>
      </main>
    </div>
  );
}
