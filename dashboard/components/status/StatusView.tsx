"use client";

// The read-only "is everything OK?" page for family. No controls, no jargon,
// 16px type or larger. Usage: <StatusView /> (app/status/page.tsx).
import { useEffect, useState } from "react";
import Link from "next/link";
import { HealthChecks, Unreachable, Verdict } from "@/components/bot/StatusBits";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { healthOf, plainName, todayActivity } from "@/lib/bot-status";
import { useBotStatus } from "@/lib/use-bot-status";
import type { BotSnapshot } from "@/lib/api";
import { cn, fmtCurrency, fmtGain, fmtPct, pnlClass } from "@/lib/utils";

const card = "rounded-3xl border border-border-button-default bg-background-primary-default p-5";

export function StatusView() {
  const { snap, offline, lastOkAt, refresh } = useBotStatus(30_000);
  const [admin, setAdmin] = useState(false);
  // Cosmetic only: the middleware enforces who may do what.
  useEffect(() => setAdmin(document.cookie.includes("role=admin")), []);

  return (
    <div className="h-screen w-full overflow-y-auto">
      <main className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-4 py-6">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-title-3-semibold text-text-primary">Trading robot</h1>
          {snap && !offline && (
            <span className="rounded-full bg-status-blue-background px-3 py-1 text-body-medium text-status-blue-text">
              {snap.mode === "live" ? "Real money" : "Practice money"}
            </span>
          )}
        </header>

        {offline ? (
          <Unreachable lastOkAt={lastOkAt} onRetry={refresh} />
        ) : !snap ? (
          <div className="flex flex-col gap-4" aria-busy>
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-40 rounded-3xl" />
            <Skeleton className="h-28 rounded-3xl" />
          </div>
        ) : (
          <Report snap={snap} />
        )}

        <footer className="flex flex-col items-center gap-2 py-2 text-body-regular text-text-secondary">
          <p>Something look wrong? Call Michael.</p>
          {admin && <Link href="/bot" className="underline underline-offset-4">Open controls</Link>}
        </footer>
      </main>
    </div>
  );
}

function Report({ snap }: { snap: BotSnapshot }) {
  const [all, setAll] = useState(false);
  const positions = Object.entries(snap.positions ?? {});
  const activity = todayActivity(snap);
  const today = snap.today;
  const pct = today && (today.pnl_pct ?? (snap.equity - today.pnl ? (today.pnl / (snap.equity - today.pnl)) * 100 : 0));

  return (
    <>
      <Verdict snap={snap} />

      <section aria-label="Checks" className={cn(card, "py-2")}>
        <HealthChecks checks={healthOf(snap).checks} />
      </section>

      <Section title="Today">
        {today ? (
          <>
            <p className={cn("text-title-1-semibold tabular", pnlClass(today.pnl))}>
              {fmtGain(today.pnl)} <span className="text-title-3-semibold">({fmtPct(pct)})</span>
            </p>
            <p className="text-body-regular text-text-secondary">
              {today.pnl > 0.005 ? "Up" : today.pnl < -0.005 ? "Down" : "No change"} today.{" "}
              {today.entries + today.exits === 0
                ? "No buying or selling."
                : `Bought ${today.entries} ${today.entries === 1 ? "time" : "times"}, sold ${today.exits}.`}{" "}
              Account value {fmtCurrency(snap.equity)}.
            </p>
          </>
        ) : (
          <p className="text-body-regular text-text-secondary">
            Today&apos;s result isn&apos;t available yet. Account value {fmtCurrency(snap.equity)}.
          </p>
        )}
      </Section>

      <Section title="What it holds now">
        {positions.length === 0 ? (
          <p className="text-body-regular text-text-secondary">Nothing. The money is in cash.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-separator-border">
            {positions.map(([symbol, p]) => {
              const gain = (p.last_price - p.entry_price) * p.qty;
              return (
                <li key={symbol} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-headline-semibold text-text-primary">{symbol}</p>
                    {plainName(symbol) && <p className="text-body-regular text-text-secondary">{plainName(symbol)}</p>}
                    <p className="text-body-regular text-text-secondary">{p.qty} {p.qty === 1 ? "share" : "shares"}</p>
                  </div>
                  <div className="text-right tabular">
                    <p className="text-headline-semibold text-text-primary">{fmtCurrency(p.qty * p.last_price)}</p>
                    <p className={cn("text-body-regular", pnlClass(gain))}>
                      {fmtGain(gain)} ({fmtPct((p.last_price / p.entry_price - 1) * 100)})
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="What it did today">
        {activity.length === 0 ? (
          <p className="text-body-regular text-text-secondary">
            {snap.status === "running" ? "Nothing yet. It is waiting for the right moment." : "Nothing. The robot is off."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-separator-border">
            {(all ? activity : activity.slice(0, 10)).map((a, i) => (
              <li key={`${a.time}-${i}`} className="flex gap-3 py-2.5 first:pt-0 text-body-regular">
                <time dateTime={a.time} className="w-[4.75rem] shrink-0 text-text-secondary tabular">
                  {new Date(a.time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                </time>
                <p className="min-w-0 break-words">
                  <span className="text-text-primary">{a.text}</span>
                  {a.why && <span className="block text-text-secondary">{a.why}</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
        {activity.length > 10 && (
          <Button size="lg" className="mt-2 w-full" onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? "Show less" : `Show more (${activity.length - 10})`}
          </Button>
        )}
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={card}>
      <h2 className="mb-2 text-body-semibold text-text-secondary">{title}</h2>
      {children}
    </section>
  );
}
