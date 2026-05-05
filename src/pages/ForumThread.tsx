import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useRealtime } from "@/hooks/useRealtime";
import Header from "@/components/Header";
import Markdown from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  ArrowLeft, ChevronUp, ChevronDown, Pin, Lock, Flag, Trash2, ShieldOff, Pencil, X, Check,
} from "lucide-react";

type Thread = {
  id: string; category_id: string; user_id: string; title: string; body: string;
  pinned: boolean; locked: boolean; hidden: boolean; reply_count: number; score: number;
  created_at: string; last_activity_at: string;
};
type Reply = { id: string; thread_id: string; user_id: string; body: string; hidden: boolean; score: number; created_at: string };
type Author = { user_id: string; email: string | null; display_name: string | null };
type Vote = { target_type: "thread" | "reply"; target_id: string; value: number };

export default function ForumThread() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const { user, isSuperAdmin, loading } = useAuth();

  const [thread, setThread] = useState<Thread | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [authors, setAuthors] = useState<Record<string, Author>>({});
  const [catName, setCatName] = useState("");
  const [myVotes, setMyVotes] = useState<Record<string, number>>({});
  const [reply, setReply] = useState("");
  const [posting, setPosting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [reportFor, setReportFor] = useState<{ type: "thread" | "reply"; id: string } | null>(null);
  const [reportReason, setReportReason] = useState("");

  useEffect(() => { if (!loading && !user) nav("/auth"); }, [loading, user, nav]);
  useEffect(() => { if (id) load(); }, [id]);
  useRealtime(`forum_thread_${id}`, ["forum_threads", "forum_replies", "forum_votes"], () => id && load(), !!id);

  async function load() {
    if (!id) return;
    const [tRes, rRes] = await Promise.all([
      supabase.from("forum_threads").select("*").eq("id", id).maybeSingle(),
      supabase.from("forum_replies").select("*").eq("thread_id", id).order("created_at"),
    ]);
    const t = tRes.data as Thread | null;
    const rs = (rRes.data ?? []) as Reply[];
    if (!t) { toast.error("thread_not_found"); nav("/forum"); return; }
    setThread(t);
    setReplies(rs);

    const ids = Array.from(new Set([t.user_id, ...rs.map((r) => r.user_id)]));
    const [profRes, catRes, voteRes] = await Promise.all([
      supabase.from("profiles").select("user_id, email, display_name").in("user_id", ids),
      supabase.from("forum_categories").select("slug").eq("id", t.category_id).maybeSingle(),
      user ? supabase.from("forum_votes").select("target_type, target_id, value").eq("user_id", user.id) : Promise.resolve({ data: [] }),
    ]);
    const am: Record<string, Author> = {};
    (profRes.data ?? []).forEach((p) => { am[p.user_id] = p as Author; });
    setAuthors(am);
    setCatName(catRes.data?.slug ?? "");
    const vm: Record<string, number> = {};
    ((voteRes.data ?? []) as Vote[]).forEach((v) => { vm[`${v.target_type}:${v.target_id}`] = v.value; });
    setMyVotes(vm);
  }

  async function vote(type: "thread" | "reply", targetId: string, value: 1 | -1) {
    if (!user) return;
    const k = `${type}:${targetId}`;
    const current = myVotes[k] ?? 0;
    if (current === value) {
      await supabase.from("forum_votes").delete().match({ user_id: user.id, target_type: type, target_id: targetId });
    } else {
      await supabase.from("forum_votes").upsert({ user_id: user.id, target_type: type, target_id: targetId, value });
    }
    load();
  }

  async function postReply() {
    if (!user || !thread) return;
    const b = reply.trim();
    if (!b) return;
    if (b.length > 20000) return toast.error("reply_too_long");
    if (thread.locked && !isSuperAdmin) return toast.error("thread_locked");
    setPosting(true);
    const { error } = await supabase.from("forum_replies").insert({
      thread_id: thread.id, user_id: user.id, body: b,
    });
    setPosting(false);
    if (error) return toast.error(error.message);
    setReply("");
    load();
  }

  async function saveEdit() {
    if (!editingId) return;
    const b = editingBody.trim();
    if (!b) return toast.error("empty");
    const isThread = editingId === thread?.id;
    const { error } = isThread
      ? await supabase.from("forum_threads").update({ body: b }).eq("id", editingId)
      : await supabase.from("forum_replies").update({ body: b }).eq("id", editingId);
    if (error) return toast.error(error.message);
    setEditingId(null); setEditingBody(""); load();
  }

  async function del(type: "thread" | "reply", targetId: string) {
    if (!confirm(`delete this ${type}?`)) return;
    const { error } = type === "thread"
      ? await supabase.from("forum_threads").delete().eq("id", targetId)
      : await supabase.from("forum_replies").delete().eq("id", targetId);
    if (error) return toast.error(error.message);
    if (type === "thread") nav("/forum");
    else load();
  }

  async function staffHide(type: "thread" | "reply", targetId: string, hidden: boolean) {
    const { error } = type === "thread"
      ? await supabase.from("forum_threads").update({ hidden }).eq("id", targetId)
      : await supabase.from("forum_replies").update({ hidden }).eq("id", targetId);
    if (error) return toast.error(error.message);
    toast.success(hidden ? "hidden" : "unhidden");
    load();
  }

  async function staffToggle(field: "pinned" | "locked", value: boolean) {
    if (!thread) return;
    const update = field === "pinned" ? { pinned: value } : { locked: value };
    const { error } = await supabase.from("forum_threads").update(update).eq("id", thread.id);
    if (error) return toast.error(error.message);
    load();
  }

  async function submitReport() {
    if (!user || !reportFor) return;
    const r = reportReason.trim();
    if (r.length < 1) return toast.error("reason_required");
    const { error } = await supabase.from("forum_reports").insert({
      reporter_id: user.id, target_type: reportFor.type, target_id: reportFor.id, reason: r,
    });
    if (error) return toast.error(error.message);
    toast.success("report_submitted");
    setReportFor(null); setReportReason("");
  }

  const authorName = (uid: string) => {
    const a = authors[uid];
    return a?.display_name ?? a?.email?.split("@")[0] ?? uid.slice(0, 6);
  };

  const sortedReplies = useMemo(() => replies.slice().sort((a, b) => a.created_at.localeCompare(b.created_at)), [replies]);

  if (!thread) return <div className="min-h-screen flex items-center justify-center font-mono text-muted-foreground">loading_thread...</div>;

  const canEditThread = user?.id === thread.user_id;

  return (
    <div className="min-h-screen scanline">
      <Header />
      <main className="container py-8 max-w-4xl">
        <Link to="/forum" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary font-mono text-sm mb-4 transition-colors">
          <ArrowLeft className="h-4 w-4" /> back_to_forum
        </Link>

        {/* Thread */}
        <article className="border border-primary/40 bg-card p-6 mb-6">
          <div className="flex items-start gap-4">
            <VoteButtons
              up={myVotes[`thread:${thread.id}`] === 1}
              down={myVotes[`thread:${thread.id}`] === -1}
              score={thread.score}
              onVote={(v) => vote("thread", thread.id, v)}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                {catName && <Badge variant="outline" className="font-mono text-[10px]">#{catName}</Badge>}
                {thread.pinned && <Badge className="font-mono bg-secondary/20 text-secondary border border-secondary/40 text-[10px]"><Pin className="h-3 w-3 mr-1" />pinned</Badge>}
                {thread.locked && <Badge variant="destructive" className="font-mono text-[10px]"><Lock className="h-3 w-3 mr-1" />locked</Badge>}
                {thread.hidden && <Badge variant="destructive" className="font-mono text-[10px]">hidden</Badge>}
              </div>
              <h1 className="font-mono text-2xl font-bold text-glow mb-1">{thread.title}</h1>
              <div className="text-[11px] font-mono text-muted-foreground mb-4">
                by {authorName(thread.user_id)} · {new Date(thread.created_at).toLocaleString()}
              </div>

              {editingId === thread.id ? (
                <EditBox value={editingBody} onChange={setEditingBody} onSave={saveEdit} onCancel={() => setEditingId(null)} />
              ) : (
                <Markdown>{thread.body}</Markdown>
              )}

              <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-border/50">
                {canEditThread && editingId !== thread.id && (
                  <Button size="sm" variant="ghost" className="font-mono" onClick={() => { setEditingId(thread.id); setEditingBody(thread.body); }}>
                    <Pencil className="h-3 w-3 mr-1" /> edit
                  </Button>
                )}
                {(canEditThread || isSuperAdmin) && (
                  <Button size="sm" variant="ghost" className="font-mono text-destructive hover:text-destructive" onClick={() => del("thread", thread.id)}>
                    <Trash2 className="h-3 w-3 mr-1" /> delete
                  </Button>
                )}
                {!canEditThread && (
                  <Button size="sm" variant="ghost" className="font-mono" onClick={() => setReportFor({ type: "thread", id: thread.id })}>
                    <Flag className="h-3 w-3 mr-1" /> report
                  </Button>
                )}
                {isSuperAdmin && (
                  <>
                    <Button size="sm" variant="ghost" className="font-mono" onClick={() => staffToggle("pinned", !thread.pinned)}>
                      <Pin className="h-3 w-3 mr-1" /> {thread.pinned ? "unpin" : "pin"}
                    </Button>
                    <Button size="sm" variant="ghost" className="font-mono" onClick={() => staffToggle("locked", !thread.locked)}>
                      <Lock className="h-3 w-3 mr-1" /> {thread.locked ? "unlock" : "lock"}
                    </Button>
                    <Button size="sm" variant="ghost" className="font-mono text-destructive hover:text-destructive" onClick={() => staffHide("thread", thread.id, !thread.hidden)}>
                      <ShieldOff className="h-3 w-3 mr-1" /> {thread.hidden ? "unhide" : "hide"}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </article>

        {/* Replies */}
        <h2 className="font-mono text-sm text-muted-foreground mb-2">// {sortedReplies.length} replies</h2>
        <div className="space-y-3 mb-6">
          {sortedReplies.map((r) => {
            const canEdit = user?.id === r.user_id;
            return (
              <div key={r.id} className={`border bg-card p-4 ${r.hidden ? "border-destructive/40 opacity-60" : "border-border"}`}>
                <div className="flex items-start gap-4">
                  <VoteButtons
                    up={myVotes[`reply:${r.id}`] === 1}
                    down={myVotes[`reply:${r.id}`] === -1}
                    score={r.score}
                    onVote={(v) => vote("reply", r.id, v)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-mono text-muted-foreground mb-2">
                      {authorName(r.user_id)} · {new Date(r.created_at).toLocaleString()}
                      {r.hidden && <span className="ml-2 text-destructive">[hidden by staff]</span>}
                    </div>
                    {editingId === r.id ? (
                      <EditBox value={editingBody} onChange={setEditingBody} onSave={saveEdit} onCancel={() => setEditingId(null)} />
                    ) : (
                      <Markdown>{r.body}</Markdown>
                    )}
                    <div className="flex flex-wrap gap-2 mt-3">
                      {canEdit && editingId !== r.id && (
                        <Button size="sm" variant="ghost" className="font-mono" onClick={() => { setEditingId(r.id); setEditingBody(r.body); }}>
                          <Pencil className="h-3 w-3 mr-1" /> edit
                        </Button>
                      )}
                      {(canEdit || isSuperAdmin) && (
                        <Button size="sm" variant="ghost" className="font-mono text-destructive hover:text-destructive" onClick={() => del("reply", r.id)}>
                          <Trash2 className="h-3 w-3 mr-1" /> delete
                        </Button>
                      )}
                      {!canEdit && (
                        <Button size="sm" variant="ghost" className="font-mono" onClick={() => setReportFor({ type: "reply", id: r.id })}>
                          <Flag className="h-3 w-3 mr-1" /> report
                        </Button>
                      )}
                      {isSuperAdmin && (
                        <Button size="sm" variant="ghost" className="font-mono text-destructive hover:text-destructive" onClick={() => staffHide("reply", r.id, !r.hidden)}>
                          <ShieldOff className="h-3 w-3 mr-1" /> {r.hidden ? "unhide" : "hide"}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Reply box */}
        {thread.locked && !isSuperAdmin ? (
          <div className="border border-destructive/40 bg-destructive/5 p-4 font-mono text-sm text-destructive text-center">
            // thread is locked — replies disabled
          </div>
        ) : (
          <div className="border border-border bg-card p-4">
            <div className="font-mono text-xs text-muted-foreground mb-2">// reply · markdown + ```code``` blocks</div>
            <Textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={20000} rows={6}
                      placeholder="write your reply..." className="font-mono mb-2" />
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground font-mono">{reply.length}/20000</span>
              <Button onClick={postReply} disabled={posting || !reply.trim()} className="font-mono">
                {posting ? "posting..." : "post_reply"}
              </Button>
            </div>
          </div>
        )}

        {/* Report dialog */}
        <Dialog open={!!reportFor} onOpenChange={(v) => { if (!v) { setReportFor(null); setReportReason(""); } }}>
          <DialogContent className="font-mono">
            <DialogHeader><DialogTitle>report {reportFor?.type}</DialogTitle></DialogHeader>
            <Input value={reportReason} onChange={(e) => setReportReason(e.target.value)} maxLength={500}
                   placeholder="reason (spam, abuse, off-topic, ...)" className="font-mono" />
            <DialogFooter>
              <Button variant="ghost" onClick={() => setReportFor(null)} className="font-mono">cancel</Button>
              <Button onClick={submitReport} className="font-mono">submit</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}

function VoteButtons({ up, down, score, onVote }: { up: boolean; down: boolean; score: number; onVote: (v: 1 | -1) => void }) {
  return (
    <div className="flex flex-col items-center gap-1 w-10 shrink-0">
      <button onClick={() => onVote(1)} className={`p-1 rounded hover:bg-primary/10 ${up ? "text-primary" : "text-muted-foreground"}`} aria-label="upvote">
        <ChevronUp className="h-5 w-5" />
      </button>
      <span className={`font-mono text-sm font-bold ${score > 0 ? "text-primary" : score < 0 ? "text-destructive" : ""}`}>{score}</span>
      <button onClick={() => onVote(-1)} className={`p-1 rounded hover:bg-destructive/10 ${down ? "text-destructive" : "text-muted-foreground"}`} aria-label="downvote">
        <ChevronDown className="h-5 w-5" />
      </button>
    </div>
  );
}

function EditBox({ value, onChange, onSave, onCancel }: { value: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <div>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} maxLength={20000} rows={8} className="font-mono mb-2" />
      <div className="flex gap-2">
        <Button size="sm" onClick={onSave} className="font-mono"><Check className="h-3 w-3 mr-1" /> save</Button>
        <Button size="sm" variant="ghost" onClick={onCancel} className="font-mono"><X className="h-3 w-3 mr-1" /> cancel</Button>
      </div>
    </div>
  );
}
