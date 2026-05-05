import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useRealtime } from "@/hooks/useRealtime";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { MessageSquare, Plus, Pin, Lock, ChevronUp, ChevronDown, ArrowLeft, Hash } from "lucide-react";

type Category = { id: string; slug: string; name: string; description: string | null; sort_order: number };
type Thread = {
  id: string; category_id: string; user_id: string; title: string;
  pinned: boolean; locked: boolean; hidden: boolean;
  reply_count: number; score: number; last_activity_at: string; created_at: string;
};
type Author = { user_id: string; email: string | null; display_name: string | null };

export default function Forum() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const activeSlug = params.get("c") ?? "all";

  const [cats, setCats] = useState<Category[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [postingCat, setPostingCat] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!loading && !user) nav("/auth"); }, [loading, user, nav]);
  useEffect(() => { load(); }, []);
  useRealtime("forum_list", ["forum_threads", "forum_categories", "forum_votes"], () => load(), !!user);

  async function load() {
    const [c, t] = await Promise.all([
      supabase.from("forum_categories").select("*").order("sort_order"),
      supabase.from("forum_threads").select("*").eq("hidden", false)
        .order("pinned", { ascending: false })
        .order("last_activity_at", { ascending: false })
        .limit(200),
    ]);
    const cs = (c.data ?? []) as Category[];
    const ts = (t.data ?? []) as Thread[];
    setCats(cs);
    setThreads(ts);
    if (!postingCat && cs.length) setPostingCat(cs[0].id);
    const ids = Array.from(new Set(ts.map((x) => x.user_id)));
    if (ids.length) {
      const { data } = await supabase.from("profiles")
        .select("user_id, email, display_name").in("user_id", ids);
      const m: Record<string, Author> = {};
      (data ?? []).forEach((p) => { m[p.user_id] = p as Author; });
      setAuthors(m);
    }
  }

  const filtered = useMemo(() => {
    if (activeSlug === "all") return threads;
    const cat = cats.find((c) => c.slug === activeSlug);
    return cat ? threads.filter((t) => t.category_id === cat.id) : threads;
  }, [threads, cats, activeSlug]);

  async function createThread() {
    if (!user) return;
    const tt = title.trim(), bb = body.trim();
    if (tt.length < 3 || tt.length > 200) return toast.error("title 3–200 chars");
    if (bb.length < 1 || bb.length > 20000) return toast.error("body 1–20000 chars");
    if (!postingCat) return toast.error("select a category");
    setBusy(true);
    const { data, error } = await supabase.from("forum_threads")
      .insert({ user_id: user.id, category_id: postingCat, title: tt, body: bb })
      .select("id").single();
    setBusy(false);
    if (error) return toast.error(error.message);
    setTitle(""); setBody(""); setOpen(false);
    nav(`/forum/${data.id}`);
  }

  return (
    <div className="min-h-screen scanline">
      <Header />
      <main className="container py-8 max-w-6xl">
        <Link to="/dashboard" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary font-mono text-sm mb-6 transition-colors">
          <ArrowLeft className="h-4 w-4" /> back_to_panel
        </Link>

        <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <div className="text-secondary font-mono text-sm">// community</div>
            <h1 className="text-3xl md:text-4xl font-mono font-bold text-glow">forum<span className="text-primary">.</span>sentinel</h1>
            <p className="text-xs font-mono text-muted-foreground mt-1">// help · coding · security · showcase — markdown + ```code``` blocks supported</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="font-mono shadow-neon"><Plus className="h-4 w-4 mr-1" /> new_thread</Button>
            </DialogTrigger>
            <DialogContent className="font-mono max-w-2xl">
              <DialogHeader><DialogTitle>new_thread</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <select value={postingCat} onChange={(e) => setPostingCat(e.target.value)}
                        className="w-full bg-background border border-border px-3 py-2 font-mono text-sm">
                  {cats.map((c) => <option key={c.id} value={c.id}>#{c.slug}</option>)}
                </select>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200}
                       placeholder="title (3–200 chars)" className="font-mono" />
                <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={20000} rows={10}
                          placeholder="markdown supported. wrap code in ```lang ... ```" className="font-mono" />
                <div className="text-[10px] text-muted-foreground">{body.length}/20000</div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(false)} className="font-mono">cancel</Button>
                <Button onClick={createThread} disabled={busy} className="font-mono">{busy ? "posting..." : "post"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          <button
            onClick={() => setParams({})}
            className={`px-3 py-1 border font-mono text-xs transition-colors ${activeSlug === "all" ? "border-primary text-primary bg-primary/10" : "border-border text-muted-foreground hover:border-primary/60"}`}
          >
            <Hash className="h-3 w-3 inline mr-1" />all
          </button>
          {cats.map((c) => (
            <button
              key={c.id}
              onClick={() => setParams({ c: c.slug })}
              className={`px-3 py-1 border font-mono text-xs transition-colors ${activeSlug === c.slug ? "border-primary text-primary bg-primary/10" : "border-border text-muted-foreground hover:border-primary/60"}`}
            >
              <Hash className="h-3 w-3 inline mr-1" />{c.slug}
            </button>
          ))}
        </div>

        <div className="border border-border bg-card divide-y divide-border">
          {filtered.length === 0 && (
            <div className="p-8 text-center font-mono text-muted-foreground text-sm">// no_threads_yet · be the first to post</div>
          )}
          {filtered.map((t) => {
            const cat = cats.find((c) => c.id === t.category_id);
            const a = authors[t.user_id];
            return (
              <Link key={t.id} to={`/forum/${t.id}`} className="flex items-start gap-4 p-4 hover:bg-muted/20 transition-colors">
                <div className="flex flex-col items-center w-12 text-center font-mono">
                  <ChevronUp className="h-3 w-3 text-muted-foreground" />
                  <span className={`text-sm font-bold ${t.score > 0 ? "text-primary" : t.score < 0 ? "text-destructive" : ""}`}>{t.score}</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {t.pinned && <Pin className="h-3 w-3 text-secondary" />}
                    {t.locked && <Lock className="h-3 w-3 text-destructive" />}
                    <span className="font-mono font-bold truncate">{t.title}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-muted-foreground mt-1">
                    {cat && <Badge variant="outline" className="font-mono text-[10px]">#{cat.slug}</Badge>}
                    <span>by {a?.display_name ?? a?.email?.split("@")[0] ?? t.user_id.slice(0, 6)}</span>
                    <span>· {new Date(t.last_activity_at).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                  <MessageSquare className="h-4 w-4" /> {t.reply_count}
                </div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}
