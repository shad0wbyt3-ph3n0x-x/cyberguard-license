import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useRealtime } from "@/hooks/useRealtime";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash2, ShieldOff, RefreshCw, Boxes } from "lucide-react";
import { toast } from "sonner";

export type SubApp = {
  id: string;
  app_id: string;
  slug: string;
  name: string;
  description: string | null;
  status: string;
};

const SLUG_RE = /^[a-z0-9_-]{1,64}$/;

export default function SubAppsPanel({ appId, ownerId }: { appId: string; ownerId: string }) {
  const [items, setItems] = useState<SubApp[]>([]);
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data } = await supabase.from("sub_apps").select("*").eq("app_id", appId).order("created_at");
    setItems((data ?? []) as SubApp[]);
  }
  useEffect(() => { load(); }, [appId]);
  useRealtime(`sub_apps_${appId}`, ["sub_apps"], load, !!appId);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const s = slug.trim().toLowerCase();
    if (!SLUG_RE.test(s)) return toast.error("slug must be a-z 0-9 _ - (max 64)");
    if (!name.trim()) return toast.error("name required");
    setSaving(true);
    const { error } = await supabase.from("sub_apps").insert({
      app_id: appId, user_id: ownerId, slug: s, name: name.trim(), description: desc.trim() || null,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("sub_app_created");
    setSlug(""); setName(""); setDesc(""); setOpen(false);
    load();
  }

  async function toggle(s: SubApp) {
    const next = s.status === "active" ? "revoked" : "active";
    const { error } = await supabase.from("sub_apps").update({ status: next }).eq("id", s.id);
    if (error) return toast.error(error.message);
  }
  async function remove(s: SubApp) {
    if (!confirm(`Delete sub-app "${s.slug}"? Licenses linked to it will lose that link.`)) return;
    const { error } = await supabase.from("sub_apps").delete().eq("id", s.id);
    if (error) return toast.error(error.message);
  }

  return (
    <div className="border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between p-3 border-b border-border bg-muted/30">
        <div className="font-mono text-xs text-muted-foreground flex items-center gap-2">
          <Boxes className="h-3.5 w-3.5" /> // sub_applications ({items.length})
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="font-mono h-7"><Plus className="h-3 w-3 mr-1" /> add</Button>
          </DialogTrigger>
          <DialogContent className="bg-card border-border">
            <DialogHeader><DialogTitle className="font-mono">// new_sub_app</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-4">
              <div>
                <Label className="font-mono text-xs">$ slug (sent by SDK, lowercase a-z 0-9 _ -)</Label>
                <Input value={slug} onChange={(e) => setSlug(e.target.value)} maxLength={64} required className="font-mono mt-1" placeholder="loader" />
              </div>
              <div>
                <Label className="font-mono text-xs">$ name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required className="font-mono mt-1" placeholder="Loader" />
              </div>
              <div>
                <Label className="font-mono text-xs">$ description (optional)</Label>
                <Input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} className="font-mono mt-1" />
              </div>
              <DialogFooter><Button type="submit" disabled={saving} className="font-mono shadow-neon">{saving ? "..." : "commit"}</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {items.length === 0 ? (
        <div className="p-6 text-center font-mono text-xs text-muted-foreground">
          // none — leave empty to skip sub-app verification
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((s) => (
            <li key={s.id} className="flex items-center justify-between p-3 font-mono text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-primary text-glow truncate">{s.slug}</span>
                <span className="text-muted-foreground truncate">{s.name}</span>
                {s.status === "revoked" && <Badge variant="destructive" className="font-mono text-[9px]">revoked</Badge>}
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => toggle(s)} title="toggle status">
                  {s.status === "active" ? <ShieldOff className="h-3.5 w-3.5 text-destructive" /> : <RefreshCw className="h-3.5 w-3.5 text-primary" />}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => remove(s)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
