import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Shield, ArrowLeft } from "lucide-react";

const schema = z.object({
  email: z.string().trim().email().max(255),
  code: z.string().trim().regex(/^\d{6}$/, { message: "code must be 6 digits" }),
  password: z.string().min(8, { message: "min 8 chars" }).max(128),
});

export default function ResetPassword() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const e = params.get("email");
    if (e) setEmail(e);
  }, [params]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ email, code, password });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    if (password !== confirm) {
      toast.error("passwords_mismatch");
      return;
    }
    setBusy(true);
    try {
      const { error: vErr } = await supabase.auth.verifyOtp({
        email: parsed.data.email,
        token: parsed.data.code,
        type: "recovery",
      });
      if (vErr) throw vErr;
      const { error: uErr } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (uErr) throw uErr;
      toast.success("password_updated");
      nav("/dashboard");
    } catch (err: any) {
      toast.error(err.message ?? "reset_failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen scanline bg-hero flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Link to="/auth" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary font-mono text-sm mb-8 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          back_to_auth
        </Link>

        <div className="border border-border bg-card p-8 shadow-neon">
          <div className="flex items-center gap-3 mb-8">
            <Shield className="h-7 w-7 text-primary animate-pulse-glow rounded" />
            <div>
              <div className="font-mono font-bold text-lg text-glow">SENTINEL</div>
              <div className="text-xs font-mono text-muted-foreground">// reset_password</div>
            </div>
          </div>

          <p className="font-mono text-xs text-muted-foreground mb-5">
            // enter the 6-digit code from your reset email + new password
          </p>

          <form onSubmit={submit} className="space-y-5">
            <div>
              <Label htmlFor="email" className="font-mono text-xs text-muted-foreground">$ email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                required
              />
            </div>
            <div>
              <Label htmlFor="code" className="font-mono text-xs text-muted-foreground">$ code</Label>
              <Input
                id="code"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary tracking-widest text-center"
                placeholder="000000"
                required
              />
            </div>
            <div>
              <Label htmlFor="password" className="font-mono text-xs text-muted-foreground">$ new_password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                minLength={8}
                required
              />
            </div>
            <div>
              <Label htmlFor="confirm" className="font-mono text-xs text-muted-foreground">$ confirm_password</Label>
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                minLength={8}
                required
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full font-mono shadow-neon">
              {busy ? "..." : "verify_and_update"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
