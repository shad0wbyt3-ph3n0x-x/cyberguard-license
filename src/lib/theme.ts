import { supabase } from "@/integrations/supabase/client";

export type ThemeName = "sentinel" | "phoenix" | "azure";

export const THEMES: { value: ThemeName; label: string; description: string }[] = [
  { value: "sentinel", label: "Sentinel", description: "Cyber green terminal — the original" },
  { value: "phoenix",  label: "Phoenix",  description: "Fiery red, orange & gold" },
  { value: "azure",    label: "Azure",    description: "Blue futuristic neon" },
];

export function applyTheme(theme: ThemeName) {
  const html = document.documentElement;
  html.setAttribute("data-theme", theme);
  try { localStorage.setItem("site_theme", theme); } catch {}
}

export function getCachedTheme(): ThemeName {
  try {
    const v = localStorage.getItem("site_theme");
    if (v === "sentinel" || v === "phoenix" || v === "azure") return v;
  } catch {}
  return "sentinel";
}

export async function fetchActiveTheme(): Promise<ThemeName> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "theme")
    .maybeSingle();
  const v = data?.value as unknown as string | null;
  if (v === "sentinel" || v === "phoenix" || v === "azure") return v;
  return "sentinel";
}

export async function setActiveTheme(theme: ThemeName) {
  const { data: userRes } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("app_settings")
    .upsert(
      { key: "theme", value: theme as unknown as never, updated_by: userRes.user?.id ?? null, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) throw error;
}
