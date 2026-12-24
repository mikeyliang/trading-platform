"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type BotSnapshot } from "@/lib/api";

// Anything without `config` (empty body while the bot boots, a proxy error
// page) is not a snapshot.
export const asSnap = (v: unknown): BotSnapshot | null =>
  v && typeof v === "object" && "config" in v ? (v as BotSnapshot) : null;

/** Polls bot status. `offline` means the latest poll failed: show no facts. */
export function useBotStatus(intervalMs: number) {
  const [snap, setSnap] = useState<BotSnapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [lastOkAt, setLastOkAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = asSnap(await api.botStatus());
      if (!s) throw new Error("not a bot snapshot");
      setSnap(s);
      setOffline(false);
      setLastOkAt(new Date().toISOString());
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, intervalMs);
    // A phone waking up should not show the screen from an hour ago.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, intervalMs]);

  return { snap, setSnap, offline, lastOkAt, refresh };
}
