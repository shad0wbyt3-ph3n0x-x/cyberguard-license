import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Shield, ArrowLeft } from "lucide-react";

const schema = z.object({
  email: z.string().trim().email({ message: "invalid email" }).max(255),
  password: z.string().min(8, { message: "min 8 chars" }).max(128),
});

export default function Auth() {
  const nav = useNavigate();
  const { session, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendReset() {
    const emailParse = z.string().trim().email().max(255).safeParse(email);
    if (!emailParse.success) {
      toast.error("invalid email");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(emailParse.data, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success("code_sent // check your email");
      nav(`/reset-password?email=${encodeURIComponent(emailParse.data)}`);
    } catch (err: any) {
      toast.error(err.message ?? "reset_failure");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!loading && session) nav("/dashboard");
  }, [session, loading, nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: { emailRedirectTo: `${window.location.origin}/dashboard` },
        });
        if (error) throw error;
        toast.success("account_created // check email if confirmation required");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (error) throw error;
        toast.success("authenticated");
        nav("/dashboard");
      }
    } catch (err: any) {
      toast.error(err.message ?? "auth_failure");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen scanline bg-hero flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Link to="/" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary font-mono text-sm mb-8 transition-colors">
          <ArrowLeft className="h-4 w-4" />
          back_to_root
        </Link>

        <div className="border border-border bg-card p-8 shadow-neon">
          <div className="flex items-center gap-3 mb-8">
            <Shield className="h-7 w-7 text-primary animate-pulse-glow rounded" />
            <div>
              <div className="font-mono font-bold text-lg text-glow">SENTINEL</div>
              <div className="text-xs font-mono text-muted-foreground">
                {mode === "signin" ? "// authenticate" : mode === "signup" ? "// register_operator" : "// recover_password"}
              </div>
            </div>
          </div>

          {mode === "forgot" ? (
            <div className="space-y-5">
              <div>
                <Label htmlFor="email" className="font-mono text-xs text-muted-foreground">$ email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                  placeholder="operator@domain.tld"
                  required
                />
              </div>
              <Button onClick={sendReset} disabled={busy} className="w-full font-mono shadow-neon">
                {busy ? "..." : "send_reset_link"}
              </Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              <div>
                <Label htmlFor="email" className="font-mono text-xs text-muted-foreground">$ email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                  placeholder="operator@domain.tld"
                  required
                />
              </div>
              <div>
                <Label htmlFor="password" className="font-mono text-xs text-muted-foreground">$ password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 font-mono bg-background border-border focus:border-primary focus:ring-primary"
                  placeholder="••••••••"
                  minLength={8}
                  required
                />
              </div>
              <Button type="submit" disabled={busy} className="w-full font-mono shadow-neon">
                {busy ? "..." : mode === "signin" ? "execute_login" : "create_account"}
              </Button>
            </form>
          )}

          <div className="mt-6 pt-6 border-t border-border text-center space-y-2">
            <button
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="block w-full font-mono text-xs text-muted-foreground hover:text-primary transition-colors"
            >
              {mode === "signin" ? "// no account? register →" : mode === "signup" ? "// have account? sign in →" : "// back to sign in →"}
            </button>
            {mode === "signin" && (
              <button
                onClick={() => setMode("forgot")}
                className="block w-full font-mono text-xs text-muted-foreground hover:text-primary transition-colors"
              >
                // forgot password? →
              </button>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-xs font-mono text-muted-foreground">
          // first registered user should be granted admin via the database
        </p>
      </div>
    </div>
  );
}
