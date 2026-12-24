"use client";

import { useEffect, useRef } from "react";
import { toast } from "@/components/ui/toaster";
import { useConnectionStatus, type ConnState } from "@/lib/connection";

// Fires sonner toasts when a connection line transitions. Stays silent at app
// start, only reports state changes once a line has been observed up or
// down, so opening the dashboard doesn't spam the corner.
export function ConnectionToasts() {
  const { ib, ws, api } = useConnectionStatus();
  const prev = useRef<{ ib: ConnState; ws: ConnState; api: ConnState } | null>(null);
  const wasDown = useRef({ ib: false, ws: false, api: false });

  useEffect(() => {
    const previous = prev.current;
    prev.current = { ib, ws, api };

    handle("Broker", previous?.ib, ib, "ib", wasDown.current,
      "Live prices are back.",
      "Lost the broker connection, trying again.",
      "Live prices are paused until the broker reconnects.");
    handle("Live prices", previous?.ws, ws, "ws", wasDown.current,
      "Updating live again.",
      "Live updates dropped, trying again.",
      "Updating more slowly for now.");
    handle("Server", previous?.api, api, "api", wasDown.current,
      "The trading server is back.",
      "Can't reach the trading server, trying again.",
      "Can't reach the trading server.");
  }, [ib, ws, api]);

  return null;
}

type LineKey = "ib" | "ws" | "api";

function handle(
  label: string,
  from: ConnState | undefined,
  to: ConnState,
  key: LineKey,
  wasDownMap: Record<LineKey, boolean>,
  recoveredMsg: string,
  reconnectingMsg: string,
  disconnectedMsg: string,
) {
  if (from === undefined || from === to) return;

  if (to === "disconnected") {
    toast.error(`${label} disconnected`, {
      description: disconnectedMsg,
      duration: 8000,
      id: `conn-${key}`,
    });
    wasDownMap[key] = true;
  } else if (to === "reconnecting" && from === "connected") {
    toast.warning(`${label} reconnecting…`, {
      description: reconnectingMsg,
      duration: 5000,
      id: `conn-${key}`,
    });
    wasDownMap[key] = true;
  } else if (to === "connected" && wasDownMap[key]) {
    toast.success(`${label} reconnected`, {
      description: recoveredMsg,
      duration: 4000,
      id: `conn-${key}`,
    });
    wasDownMap[key] = false;
  }
}
