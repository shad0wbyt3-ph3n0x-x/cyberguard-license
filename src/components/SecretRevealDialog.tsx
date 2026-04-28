import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Copy, AlertTriangle, Check } from "lucide-react";
import { toast } from "sonner";

export default function SecretRevealDialog({
  open, onOpenChange, secret, apiKeyId, title,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  secret: string | null;
  apiKeyId: string | null;
  title: string;
}) {
  const [acked, setAcked] = useState(false);

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  }

  function close() {
    setAcked(false);
    onOpenChange(false);
  }

  if (!secret) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setAcked(false); onOpenChange(v); }}>
      <DialogContent className="bg-card border-border max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-mono text-primary text-glow">// {title}</DialogTitle>
        </DialogHeader>

        <div className="border border-destructive/60 bg-destructive/10 p-3 flex gap-3 items-start">
          <AlertTriangle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
          <div className="font-mono text-xs text-destructive">
            This is the ONLY time you will see the secret.
            Store it in your app's secure config now.
            We only keep an encrypted copy server-side.
          </div>
        </div>

        {apiKeyId && (
          <div>
            <div className="font-mono text-xs text-muted-foreground mb-1">$ api_key_id (public)</div>
            <button
              onClick={() => copy(apiKeyId, "API key ID")}
              className="w-full text-left p-3 border border-border bg-background font-mono text-sm text-secondary hover:border-secondary flex items-center justify-between gap-2 group"
            >
              <span className="break-all">{apiKeyId}</span>
              <Copy className="h-4 w-4 opacity-60 group-hover:opacity-100 flex-shrink-0" />
            </button>
          </div>
        )}

        <div>
          <div className="font-mono text-xs text-muted-foreground mb-1">$ hmac_secret (private)</div>
          <button
            onClick={() => copy(secret, "HMAC secret")}
            className="w-full text-left p-3 border border-primary/60 bg-background font-mono text-sm text-primary hover:border-primary flex items-center justify-between gap-2 group shadow-neon"
          >
            <span className="break-all">{secret}</span>
            <Copy className="h-4 w-4 opacity-60 group-hover:opacity-100 flex-shrink-0" />
          </button>
        </div>

        <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={acked}
            onChange={(e) => setAcked(e.target.checked)}
            className="accent-primary"
          />
          I have saved this secret in a secure location
        </label>

        <DialogFooter>
          <Button onClick={close} disabled={!acked} className="font-mono shadow-neon">
            <Check className="h-4 w-4 mr-2" /> done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
