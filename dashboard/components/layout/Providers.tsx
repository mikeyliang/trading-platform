"use client";

import { usePathname } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { WSProvider } from "@/components/layout/WSProvider";
import { HealthProvider } from "@/lib/health";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { ConnectionToasts } from "@/components/layout/ConnectionToasts";
import { ChatDrawer } from "@/components/chat/ChatDrawer";
import { Toaster } from "@/components/ui/toaster";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";

// /status is the family view: no navigation, live streams or account calls
// (a view-only login is refused those anyway).
export function Providers({ children }: { children: React.ReactNode }) {
  if (usePathname() === "/status") return <>{children}</>;
  return (
    <HealthProvider>
      <WSProvider>
        <AppShell>{children}</AppShell>
        <CommandPalette />
        <ChatDrawer />
        <ConnectionToasts />
        <Toaster />
        <ErrorBoundary />
      </WSProvider>
    </HealthProvider>
  );
}
