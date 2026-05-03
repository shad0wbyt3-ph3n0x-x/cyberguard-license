import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Subscribe to one or more Postgres tables and call `onChange` (debounced)
 * whenever any row changes. Used to power silent auto-refresh across the app.
 */
export function useRealtime(
  channelName: string,
  tables: string[],
  onChange: () => void,
  enabled = true,
) {
  const cbRef = useRef(onChange);
  cbRef.current = onChange;

  useEffect(() => {
    if (!enabled || tables.length === 0) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const trigger = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => cbRef.current(), 250);
    };

    let channel = supabase.channel(channelName) as ReturnType<typeof supabase.channel>;
    for (const table of tables) {
      channel = (channel as unknown as {
        on: (e: string, f: Record<string, string>, cb: () => void) => typeof channel;
      }).on("postgres_changes", { event: "*", schema: "public", table }, trigger);
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, tables.join(","), enabled]);
}
