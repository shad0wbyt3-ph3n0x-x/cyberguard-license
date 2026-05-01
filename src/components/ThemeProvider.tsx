import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyTheme, fetchActiveTheme, getCachedTheme, type ThemeName } from "@/lib/theme";

/**
 * Loads the global site theme on mount and live-updates when a super-admin
 * changes it from the admin panel.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Apply cached theme instantly to avoid flash
    applyTheme(getCachedTheme());

    // Then sync from server
    fetchActiveTheme().then(applyTheme).catch(() => {});

    // Live updates
    const channel = supabase
      .channel("app_settings_theme")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings", filter: "key=eq.theme" },
        (payload) => {
          const v = (payload.new as { value?: unknown } | null)?.value as ThemeName | undefined;
          if (v) applyTheme(v);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return <>{children}</>;
}
