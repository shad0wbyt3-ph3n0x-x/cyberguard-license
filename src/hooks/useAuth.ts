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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) setTimeout(() => loadSub(s.user.id), 0);
      else { setSubscription(null); setLoading(false); }
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) loadSub(data.session.user.id);
      else setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function loadSub(userId: string) {
    const { data } = await supabase
      .from("subscriptions")
      .select("tier, status, current_period_end, cancel_at_period_end")
      .eq("user_id", userId)
      .maybeSingle();
    setSubscription((data as Subscription) ?? { tier: "free", status: "active", current_period_end: null, cancel_at_period_end: false });
    setLoading(false);
  }

  return { session, user, subscription, loading, reloadSubscription: () => user && loadSub(user.id) };
}
