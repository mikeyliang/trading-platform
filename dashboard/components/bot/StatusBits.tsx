// Pieces shared by /status (parents) and /bot, so both say the same thing.
//   <Verdict snap={snap} />  <HealthChecks checks={healthOf(snap).checks} />
//   <Unreachable lastOkAt={lastOkAt} onRetry={refresh} />
import { RiAlertLine, RiCheckLine, RiPauseCircleLine, RiSubtractLine, RiWifiOffLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { ago, healthOf } from "@/lib/bot-status";
import type { BotCheck, BotSnapshot } from "@/lib/api";
import { cn } from "@/lib/utils";

const VERDICT = {
  ok: { title: "All good", Icon: RiCheckLine, tone: "bg-status-lime-background text-status-lime-text" },
  attention: { title: "Needs attention", Icon: RiAlertLine, tone: "bg-status-yellow-background text-status-yellow-text" },
  off: { title: "Off", Icon: RiPauseCircleLine, tone: "bg-background-tertiary-default text-text-secondary" },
};

export function Verdict({ snap, className }: { snap: BotSnapshot; className?: string }) {
  const { verdict } = healthOf(snap);
  const { title, Icon, tone } = VERDICT[verdict] ?? VERDICT.attention;
  return (
    <div className={cn("flex items-center gap-4 rounded-3xl p-5", tone, className)}>
      <Icon className="size-10 shrink-0" aria-hidden />
      <div className="min-w-0">
        {/* Only the verdict is announced, not the ticking time. */}
        <p role="status" className="text-title-2-semibold">{title}</p>
        <p className="text-body-regular text-text-secondary">
          {snap.status === "running" ? `Last checked ${ago(snap.last_cycle_at)}` : "The robot is not trading"}
        </p>
      </div>
    </div>
  );
}

export function HealthChecks({ checks }: { checks: BotCheck[] }) {
  return (
    <ul className="flex flex-col divide-y divide-separator-border">
      {checks.map((c) => {
        const Icon = c.ok === true ? RiCheckLine : c.ok === false ? RiAlertLine : RiSubtractLine;
        return (
          <li key={c.id} className="flex items-start gap-3 py-2.5">
            <Icon
              className={cn(
                "mt-0.5 size-5 shrink-0",
                c.ok === true ? "text-status-lime-text" : c.ok === false ? "text-status-yellow-text" : "text-text-tertiary",
              )}
              aria-label={c.ok === true ? "OK" : c.ok === false ? "Problem" : "Not needed now"}
              role="img"
            />
            <p className="min-w-0 text-body-regular">
              <span className="text-text-primary font-medium">{c.label}</span>
              <span className="block text-text-secondary">{c.detail}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function Unreachable({ lastOkAt, onRetry }: { lastOkAt: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-8 text-center">
      <RiWifiOffLine className="size-10 text-status-yellow-text" aria-hidden />
      <h2 className="text-title-3-semibold text-text-primary">Can&apos;t reach the robot right now</h2>
      <p className="max-w-sm text-body-regular text-text-secondary">
        We don&apos;t know what it is doing or holding. This page keeps trying.
        {lastOkAt && ` Last heard from it ${ago(lastOkAt)}.`}
      </p>
      <Button size="lg" onClick={onRetry}>Try again</Button>
    </div>
  );
}
