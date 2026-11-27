import { useMemo } from "react";
import { Activity, CheckCircle2, XCircle, Cpu, Globe, AlertTriangle } from "lucide-react";

type Log = { success: boolean; reason: string | null; ip: string | null; hwid: string | null; created_at: string };
type License = { id: string; license_key: string; status: string; expires_at: string | null; customer_email: string | null };

export default function UsageAnalytics({ logs, licenses }: { logs: Log[]; licenses: License[] }) {
  const s = useMemo(() => {
    const ok = logs.filter((l) => l.success).length;
    const fail = logs.length - ok;
    const devices = new Set(logs.filter((l) => l.hwid).map((l) => l.hwid)).size;
    const count = (arr: (string | null)[]) => {
      const m = new Map<string, number>();
      arr.forEach((v) => v && m.set(v, (m.get(v) ?? 0) + 1));
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    };
    const days: { label: string; ok: number; fail: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      const next = new Date(d); next.setDate(d.getDate() + 1);
      const inDay = logs.filter((l) => { const t = new Date(l.created_at); return t >= d && t < next; });
      days.push({ label: d.toLocaleDateString(undefined, { weekday: "short" }), ok: inDay.filter((l) => l.success).length, fail: inDay.filter((l) => !l.success).length });
    }
    const soon = Date.now() + 7 * 86400000;
    const expiring = licenses.filter((l) => l.status === "active" && l.expires_at && new Date(l.expires_at).getTime() > Date.now() && new Date(l.expires_at).getTime() < soon);
    return { ok, fail, devices, topIps: count(logs.map((l) => l.ip)), topFails: count(logs.filter((l) => !l.success).map((l) => l.reason)), days, expiring };
  }, [logs, licenses]);
  const max = Math.max(1, ...s.days.map((d) => d.ok + d.fail));
  const rate = logs.length ? Math.round((s.ok / logs.length) * 100) : 0;

  const Stat = ({ icon: I, label, value, tone }: { icon: typeof Activity; label: string; value: string | number; tone: string }) => (
    <div className="border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground"><I className={`h-3.5 w-3.5 ${tone}`} />{label}</div>
      <div className={`font-mono text-2xl font-bold mt-1 ${tone}`}>{value}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {s.expiring.length > 0 && (
        <div className="border border-destructive/50 bg-destructive/5 p-4 font-mono text-xs">
          <div className="flex items-center gap-2 text-destructive font-bold mb-2"><AlertTriangle className="h-4 w-4" /> {s.expiring.length} key(s) expire within 7 days</div>
          {s.expiring.map((l) => (
            <div key={l.id} className="text-muted-foreground">▸ {l.license_key.slice(0, 20)}… · {l.customer_email ?? "no email"} · {new Date(l.expires_at!).toLocaleDateString()}</div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat icon={CheckCircle2} label="successful" value={s.ok} tone="text-primary" />
        <Stat icon={XCircle} label="failed" value={s.fail} tone="text-destructive" />
        <Stat icon={Activity} label="success_rate" value={`${rate}%`} tone="text-secondary" />
        <Stat icon={Cpu} label="unique_devices" value={s.devices} tone="text-foreground" />
      </div>
      <div className="border border-border bg-card p-4">
        <div className="text-xs font-mono text-muted-foreground mb-3">// validations · last 7 days</div>
        <div className="flex items-end gap-3 h-32">
          {s.days.map((d) => (
            <div key={d.label} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full flex flex-col justify-end h-24">
                <div className="bg-destructive/70" style={{ height: `${(d.fail / max) * 100}%` }} title={`${d.fail} failed`} />
                <div className="bg-primary/80" style={{ height: `${(d.ok / max) * 100}%` }} title={`${d.ok} ok`} />
              </div>
              <div className="text-[10px] font-mono text-muted-foreground">{d.label}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        {[{ t: "top_ips", I: Globe, rows: s.topIps }, { t: "top_failure_reasons", I: XCircle, rows: s.topFails }].map(({ t, I, rows }) => (
          <div key={t} className="border border-border bg-card p-4">
            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground mb-2"><I className="h-3.5 w-3.5" /> // {t}</div>
            {rows.length === 0 ? <div className="text-xs font-mono text-muted-foreground">— none —</div> : rows.map(([k, v]) => (
              <div key={k} className="flex justify-between text-xs font-mono py-1 border-b border-border/40"><span className="truncate">{k}</span><span className="text-secondary">{v}</span></div>
            ))}
          </div>
        ))}
      </div>
      <div className="text-[10px] font-mono text-muted-foreground">// based on the latest 100 validation attempts for this app</div>
    </div>
  );
}
