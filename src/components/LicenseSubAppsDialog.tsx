import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import type { SubApp } from "./SubAppsPanel";

export default function LicenseSubAppsDialog({
  open, onOpenChange, licenseId, appId, licenseKey,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  licenseId: string | null;
  appId: string | null;
  licenseKey?: string;
}) {
  const [subs, setSubs] = useState<SubApp[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !licenseId || !appId) return;
    (async () => {
      const [sa, links] = await Promise.all([
        supabase.from("sub_apps").select("*").eq("app_id", appId).order("slug"),
        supabase.from("license_sub_apps").select("sub_app_id").eq("license_id", licenseId),
      ]);
      setSubs((sa.data ?? []) as SubApp[]);
      setSelected(new Set((links.data ?? []).map((l: { sub_app_id: string }) => l.sub_app_id)));
    })();
  }, [open, licenseId, appId]);

  function toggle(id: string) {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    setSelected(n);
  }

  async function save() {
    if (!licenseId) return;
    setSaving(true);
    const { error } = await supabase.rpc("set_license_sub_apps", {
      _license_id: licenseId,
      _sub_app_ids: Array.from(selected),
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("license_sub_apps_updated");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-mono">// license_sub_apps</DialogTitle>
          {licenseKey && <div className="font-mono text-[10px] text-muted-foreground break-all">{licenseKey}</div>}
        </DialogHeader>
        {subs.length === 0 ? (
          <div className="font-mono text-xs text-muted-foreground py-4">// this app has no sub_apps defined — license is valid for any context</div>
        ) : (
          <>
            <div className="font-mono text-[10px] text-muted-foreground mb-2">
              // select sub_apps this license can validate against. leave all unchecked = valid for any sub_app.
            </div>
            <div className="max-h-72 overflow-y-auto border border-border divide-y divide-border">
              {subs.map((s) => (
                <label key={s.id} className="flex items-center gap-3 p-2 cursor-pointer hover:bg-muted/30">
                  <Checkbox checked={selected.has(s.id)} onCheckedChange={() => toggle(s.id)} />
                  <div className="font-mono text-xs flex-1 min-w-0">
                    <div className="text-primary truncate">{s.slug}</div>
                    <div className="text-muted-foreground truncate">{s.name}</div>
                  </div>
                  {s.status === "revoked" && <span className="text-destructive font-mono text-[10px]">revoked</span>}
                </label>
              ))}
            </div>
          </>
        )}
        <DialogFooter>
          <Button variant="ghost" className="font-mono" onClick={() => onOpenChange(false)}>cancel</Button>
          <Button onClick={save} disabled={saving || subs.length === 0} className="font-mono shadow-neon">{saving ? "..." : "commit"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
