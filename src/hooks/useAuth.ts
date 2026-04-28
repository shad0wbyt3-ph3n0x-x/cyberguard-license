import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Session, User } from "@supabase/supabase-js";

export type Subscription = {
  tier: "free" | "pro" | "business";
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) setTimeout(() => loadProfile(s.user.id), 0);
      else { setSubscription(null); setIsSuperAdmin(false); setLoading(false); }
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) loadProfile(data.session.user.id);
      else setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function loadProfile(userId: string) {
    const [subRes, roleRes] = await Promise.all([
      supabase.from("subscriptions").select("tier, status, current_period_end, cancel_at_period_end").eq("user_id", userId).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin").maybeSingle(),
    ]);
    setSubscription((subRes.data as Subscription) ?? { tier: "free", status: "active", current_period_end: null, cancel_at_period_end: false });
    setIsSuperAdmin(!!roleRes.data);
    setLoading(false);
  }

  return { session, user, subscription, isSuperAdmin, loading, reloadSubscription: () => user && loadProfile(user.id) };
}
