"use client";

import { useEffect, useRef, useState } from "react";
import { api, type BotGate, type SignalSource, type SimPreset } from "@/lib/api";
import { healthOf, plainDecision, plainName } from "@/lib/bot-status";
import { asSnap, useBotStatus } from "@/lib/use-bot-status";
import { HealthChecks, Unreachable, Verdict } from "@/components/bot/StatusBits";
import { TradingViewCard } from "@/components/bot/TradingViewCard";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle,
} from "@/components/ui/dialog";
import { cn, fmtCurrency, fmtGain, fmtPct, pnlClass } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatGroup } from "@/components/ui/stat";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import {
  RiErrorWarningFill,
  RiFileList3Line,
  RiLoader4Line,
  RiPlayFill,
  RiRobot2Line,
  RiShieldCheckFill,
  RiShieldFlashFill,
  RiStackLine,
  RiStopFill,
} from "@remixicon/react";
import { NewsAnalystCard } from "@/components/sim/NewsAnalystCard";
import { SymbolChip } from "@/components/sim/SymbolChip";
import { EquityCurveChart } from "@/components/backtest/EquityCurveChart";

const TIMEFRAMES = ["15m", "30m", "1h", "4h", "1d"];

type BadgeVariant = React.ComponentProps<typeof Badge>["variant"];

const KIND_VARIANT: Record<string, BadgeVariant> = {
  entry: "up",
  exit: "default",
  blocked: "warning",
  news: "muted",
  data: "muted",
  error: "down",
  lifecycle: "accent",
  alert: "accent",
};

const KIND_LABEL: Record<string, string> = {
  entry: "Buy", exit: "Sell", blocked: "Skipped", news: "News", data: "Prices",
  error: "Problem", lifecycle: "Robot", alert: "Alert", regime: "Market",
};

type Confirm = "stop" | "force" | "reset";

type LogFilter = "all" | "trades" | "blocked" | "system";

const fmtStamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function BotPanel() {
  const { snap, setSnap, offline, lastOkAt, refresh } = useBotStatus(5000);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [source, setSource] = useState<SignalSource>("builtin");
  const [gate, setGate] = useState<BotGate | null>(null);
  const [presets, setPresets] = useState<SimPreset[]>([]);
  const [busy, setBusy] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>("all");

  // config (editable while stopped)
  const [symbols, setSymbols] = useState<string[]>([]);
  const [symbolInput, setSymbolInput] = useState("");
  const [timeframe, setTimeframe] = useState("1h");
  const [preset, setPreset] = useState("confluence-core");
  const [capital, setCapital] = useState(100_000);
  const [maxPositions, setMaxPositions] = useState(3);
  const [newsGate, setNewsGate] = useState(true);
  const seededRef = useRef(false);

  // Fill the form from the robot's own settings, once.
  useEffect(() => {
    if (!snap || seededRef.current) return;
    seededRef.current = true;
    setSymbols(snap.config.symbols);
    setTimeframe(snap.config.timeframe);
    setPreset(snap.config.preset);
    setCapital(snap.config.initial_capital);
    setMaxPositions(snap.config.max_positions);
    setNewsGate(snap.config.news_gate);
    setSource(snap.config.signal_source ?? "builtin");
  }, [snap]);

  useEffect(() => {
    api.simPresets().then((p) => setPresets(Array.isArray(p?.presets) ? p.presets : [])).catch(() => {});
  }, []);

  useEffect(() => {
    api.botGate(preset, timeframe).then(setGate).catch(() => setGate(null));
  }, [preset, timeframe]);

  const running = snap?.status === "running";
  const tv = source === "tradingview";

  const start = async (force = false) => {
    setBusy(true);
    try {
      const s = await api.botStart({
        symbols, timeframe, preset, initial_capital: capital,
        max_positions: maxPositions, news_gate: newsGate, force, signal_source: source,
      });
      setSnap(asSnap(s));
      toast.success("Robot started", { description: "Practice money only." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("409")) {
        toast.error("Not started", {
          description: "This setup has no passing test run yet (or the robot is already running).",
        });
      } else {
        toast.error("The robot didn't start", { description: plainError(msg) });
      }
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      setSnap(asSnap(await api.botStop()));
      toast("Robot stopped");
    } catch (e) {
      toast.error("The robot didn't stop", { description: plainError(e instanceof Error ? e.message : "") });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    try {
      setSnap(asSnap(await api.botReset()));
      toast("Practice account reset");
    } catch (e) {
      toast.error("Not reset", { description: plainError(e instanceof Error ? e.message : "") });
    }
  };

  const addSymbol = () => {
    const s = symbolInput.trim().toUpperCase();
    if (s && !symbols.includes(s) && symbols.length < 12) setSymbols([...symbols, s]);
    setSymbolInput("");
  };

  const positions = snap ? Object.entries(snap.positions ?? {}) : [];
  const decisions = (snap?.decisions ?? [])
    .filter((d) => {
      if (logFilter === "all") return true;
      if (logFilter === "trades") return d.kind === "entry" || d.kind === "exit";
      if (logFilter === "blocked") return d.kind === "blocked";
      return d.kind === "lifecycle" || d.kind === "error" || d.kind === "data" || d.kind === "news";
    })
    .slice()
    .reverse();

  if (offline) {
    return (
      <div className="mx-auto max-w-[640px] p-3">
        <h1 className="sr-only">Robot</h1>
        <Unreachable lastOkAt={lastOkAt} onRetry={refresh} />
      </div>
    );
  }
  if (!snap) {
    return (
      <div className="grid gap-3 p-3 lg:grid-cols-[20rem_1fr]" aria-busy>
        <Skeleton className="h-96 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  const source_ = snap.config.signal_source ?? "builtin";
  const health = healthOf(snap);
  const confirmCopy = {
    stop: { title: "Stop the robot?", body: "Open positions will no longer be watched for stops.", action: "Stop robot" },
    force: { title: "Start without a test run?", body: "This setup has not passed a test run, so it may lose practice money.", action: "Start anyway" },
    reset: { title: "Reset the practice account?", body: `This permanently erases the trade history and starts again with ${fmtCurrency(snap.config.initial_capital)}.`, action: "Reset account" },
  };
  const runConfirmed = () => {
    const c = confirm;
    setConfirm(null);
    if (c === "stop") stop();
    if (c === "force") start(true);
    if (c === "reset") reset();
  };

  return (
    // One column that scrolls on phones; two fixed columns from lg up.
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-1 lg:flex-row lg:overflow-hidden lg:p-3">
      <h1 className="sr-only">Robot</h1>
      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        {confirm && (
          <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
            <DialogTitle>{confirmCopy[confirm].title}</DialogTitle>
            <DialogDescription className="text-body-regular">{confirmCopy[confirm].body}</DialogDescription>
            <DialogFooter>
              <DialogClose asChild>
                <Button size="lg">Cancel</Button>
              </DialogClose>
              <Button size="lg" variant="destructive" onClick={runConfirmed}>{confirmCopy[confirm].action}</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* control: below the status on phones */}
      <div className="order-2 flex shrink-0 flex-col gap-3 lg:order-1 lg:w-80 lg:min-h-0 lg:overflow-y-auto">
        <Card className="shrink-0">
          <CardHeader>
            <CardTitle>Practice robot</CardTitle>
            <Badge variant={!running ? "muted" : health.verdict === "ok" ? "up" : "warning"}>
              {!running ? "Stopped" : health.verdict === "ok" ? "Running" : "Needs attention"}
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Field label="What decides the trades">
              <ToggleGroup
                ariaLabel="Signal source"
                className={cn("self-start", running && "opacity-60 pointer-events-none")}
                value={running ? source_ : source}
                onChange={(v) => !running && setSource(v)}
                options={[
                  { value: "builtin", label: "Built-in signals" },
                  { value: "tradingview", label: "TradingView alerts" },
                ]}
              />
            </Field>

            {/* sim gate */}
            {!tv && <div className="flex items-start gap-2 text-body-2-regular text-text-secondary">
              {gate?.validated
                ? <RiShieldCheckFill size={16} className="mt-px shrink-0 text-status-lime-text" aria-hidden />
                : <RiShieldFlashFill size={16} className="mt-px shrink-0 text-status-yellow-text" aria-hidden />}
              {gate?.validated && gate.run ? (
                <div>
                  <span>This setup passed a test run.</span>
                  <Details>
                    Run {gate.run.id}: profit factor {gate.run.aggregate.profit_factor.toFixed(2)}, average return{" "}
                    {fmtPct(gate.run.aggregate.avg_return_pct)}
                  </Details>
                </div>
              ) : (
                <span>Not tested yet. Run it on the Simulate page first.</span>
              )}
            </div>}

            <Field label="Strategy">
              <Select value={presets.some((p) => p.id === preset) ? preset : ""} onValueChange={setPreset} disabled={running}>
                <SelectTrigger aria-label="Strategy"><SelectValue placeholder="Choose a strategy" /></SelectTrigger>
                <SelectContent>
                  {presets.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label={`Symbols (${symbols.length} of 12)`}>
              {symbols.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {symbols.map((s) => (
                    <SymbolChip
                      key={s}
                      symbol={s}
                      onRemove={running ? undefined : () => setSymbols(symbols.filter((x) => x !== s))}
                    />
                  ))}
                </div>
              )}
              {!running && (
                <Input
                  value={symbolInput}
                  placeholder="Add a symbol and press Enter"
                  aria-label="Add a symbol"
                  onChange={(e) => setSymbolInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addSymbol()}
                  onBlur={addSymbol}
                />
              )}
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Price bars">
                <Select value={timeframe} onValueChange={setTimeframe} disabled={running}>
                  <SelectTrigger aria-label="Price bar length"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Most holdings">
                <Input aria-label="Most holdings" type="number" className="tabular" value={maxPositions} disabled={running}
                  onChange={(e) => setMaxPositions(Math.max(1, Math.min(12, +e.target.value)))} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Starting money ($)">
                <Input aria-label="Starting money in dollars" type="number" className="tabular" value={capital} disabled={running}
                  onChange={(e) => setCapital(+e.target.value)} />
              </Field>
              <Field label="News check">
                <div className={cn("flex h-8 items-center", running && "opacity-60 pointer-events-none")}>
                  <ToggleGroup
                    ariaLabel="News check"
                    value={newsGate ? "on" : "off"}
                    onChange={(v) => !running && setNewsGate(v === "on")}
                    options={[
                      { value: "on", label: "On" },
                      { value: "off", label: "Off" },
                    ]}
                  />
                </div>
              </Field>
            </div>

            {running ? (
              <Button size="lg" onClick={() => setConfirm("stop")} disabled={busy} variant="destructive">
                {busy ? <RiLoader4Line className="animate-spin" /> : <RiStopFill />}
                Stop robot
              </Button>
            ) : (
              <Button size="lg" onClick={() => start(false)} disabled={busy || symbols.length === 0} variant="default">
                {busy ? <RiLoader4Line className="animate-spin" /> : <RiPlayFill />}
                Start practice robot
              </Button>
            )}
            {!running && ((!tv && !gate?.validated) || snap.trade_count > 0) && (
              <div className="flex items-center justify-between gap-2">
                {!tv && !gate?.validated ? (
                  <Button variant="ghost" onClick={() => setConfirm("force")}>
                    Start anyway
                  </Button>
                ) : <span />}
                {snap.trade_count > 0 && (
                  <Button variant="ghost" onClick={() => setConfirm("reset")}>
                    Reset account
                  </Button>
                )}
              </div>
            )}
          </CardContent>
          <CardFooter className="h-auto py-3">
            <p className="text-caption-1-regular text-text-tertiary">
              Practice money only. No real orders are sent.
            </p>
          </CardFooter>
        </Card>

        {/* AI read for the first held symbol */}
        {positions.length > 0 && <NewsAnalystCard symbol={positions[0][0]} />}
      </div>

      {/* status, holdings, history */}
      <div className="order-1 flex min-w-0 shrink-0 flex-col gap-3 lg:order-2 lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-y-auto 2xl:overflow-hidden">
        <Card className="shrink-0">
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="accent">{snap.mode === "live" ? "Real money" : "Practice money"}</Badge>
              <a href="/status" className="text-body-2-medium text-text-secondary underline underline-offset-4">Simple view</a>
            </div>
            <div className="grid gap-3 xl:grid-cols-2 xl:items-start">
              <Verdict snap={snap} />
              <HealthChecks checks={health.checks} />
            </div>
            <StatGroup>
              <Stat label="Practice account" value={fmtCurrency(snap.equity)} />
              <Stat
                label="Total return"
                value={fmtPct(snap.total_return_pct)}
                tone={snap.total_return_pct > 0 ? "up" : snap.total_return_pct < 0 ? "down" : "default"}
              />
              {snap.today && <Stat label="Today" value={fmtGain(snap.today.pnl)} tone={snap.today.pnl > 0 ? "up" : snap.today.pnl < 0 ? "down" : "default"} />}
              <Stat label="Cash" value={fmtCurrency(snap.cash)} />
              <Stat label="Holdings" value={`${snap.open_count} of ${snap.config.max_positions}`} />
              <Stat label="Finished trades" value={snap.trade_count} />
              <Stat label="Winning trades" value={snap.trade_count ? `${snap.win_rate.toFixed(0)}%` : "None yet"} />
            </StatGroup>
            {snap.last_error && (
              <div className="flex items-start gap-2 text-body-2-regular text-text-secondary">
                <RiErrorWarningFill size={16} className="shrink-0 mt-0.5 text-status-rose-text" aria-hidden />
                <div className="min-w-0">
                  The last check had a problem. It will try again in a minute.
                  <Details>{snap.last_error}</Details>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* two columns: live state | activity feed */}
        <div className="flex flex-col gap-3 2xl:min-h-0 2xl:flex-1 2xl:flex-row">
          {/* left: positions + equity + closed trades */}
          <div className="flex min-w-0 flex-col gap-3 2xl:flex-1 2xl:overflow-y-auto">
            <Card className="shrink-0">
              <CardHeader>
                <CardTitle>Holding now</CardTitle>
                <span className="text-caption-1-regular text-text-tertiary tabular">{positions.length} of {snap.config.max_positions}</span>
              </CardHeader>
              {positions.length === 0 ? (
                <EmptyState
                  size="sm"
                  icon={RiStackLine}
                  title="Nothing right now"
                  description={!running ? "The robot is off." : source_ === "tradingview" ? "Waiting for a TradingView alert." : "Waiting for a buy signal."}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Symbol</TableHead>
                      <TableHead className="text-right">Shares</TableHead>
                      <TableHead className="hidden sm:table-cell text-right">Bought at</TableHead>
                      <TableHead className="hidden sm:table-cell text-right">Now</TableHead>
                      <TableHead className="text-right">Gain or loss</TableHead>
                      <TableHead className="text-right">Sells below</TableHead>
                      <TableHead className="text-right">Sells above</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positions.map(([sym, p]) => {
                      const upnl = (p.last_price - p.entry_price) * p.qty;
                      return (
                        <TableRow key={sym}>
                          <TableCell title={plainName(sym) ?? undefined}>{sym}</TableCell>
                          <TableCell className="text-right">{p.qty}</TableCell>
                          <TableCell className="hidden sm:table-cell text-right">{fmtCurrency(p.entry_price)}</TableCell>
                          <TableCell className="hidden sm:table-cell text-right">{fmtCurrency(p.last_price)}</TableCell>
                          <TableCell className={cn("text-right whitespace-nowrap", pnlClass(upnl))}>{fmtGain(upnl)}</TableCell>
                          <TableCell className="text-right">{fmtCurrency(p.stop)}</TableCell>
                          <TableCell className="text-right">{p.target == null ? "On alert" : fmtCurrency(p.target)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Card>

            {snap.equity_history.length > 2 && (
              <Card className="shrink-0">
                <CardHeader>
                  <CardTitle>Practice account over time</CardTitle>
                  <span className="text-caption-1-regular tabular text-text-tertiary">
                    {fmtCurrency(snap.config.initial_capital)} to {fmtCurrency(snap.equity)}
                  </span>
                </CardHeader>
                <CardContent>
                  <EquityCurveChart equity={snap.equity_history} initialCapital={snap.config.initial_capital} height={150} ddHeight={80} />
                </CardContent>
              </Card>
            )}

            <Card className="shrink-0">
              <CardHeader>
                <CardTitle>Finished trades</CardTitle>
                {!!snap?.trade_count && <span className="text-caption-1-regular text-text-tertiary tabular">{snap.trade_count}</span>}
              </CardHeader>
              {(snap?.closed_trades.length ?? 0) === 0 ? (
                <EmptyState
                  size="sm"
                  icon={RiFileList3Line}
                  title="No finished trades"
                  description="Each sale shows here with its gain or loss."
                />
              ) : (
                <div className="overflow-auto max-h-64">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Symbol</TableHead>
                        <TableHead>Sold</TableHead>
                        <TableHead className="text-right">Shares</TableHead>
                        <TableHead className="text-right">Bought at</TableHead>
                        <TableHead className="text-right">Sold at</TableHead>
                        <TableHead className="text-right">Gain or loss</TableHead>
                        <TableHead>Reason</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(snap?.closed_trades ?? []).slice().reverse().map((t, i) => (
                        <TableRow key={i}>
                          <TableCell>{t.symbol}</TableCell>
                          <TableCell className="text-text-tertiary whitespace-nowrap">{fmtStamp(t.exit_time)}</TableCell>
                          <TableCell className="text-right">{t.qty}</TableCell>
                          <TableCell className="text-right">{fmtCurrency(t.entry_price)}</TableCell>
                          <TableCell className="text-right">{fmtCurrency(t.exit_price)}</TableCell>
                          <TableCell className={cn("text-right whitespace-nowrap", pnlClass(t.pnl))}>
                            {fmtGain(t.pnl)} <span className="text-caption-1-regular">({fmtPct(t.pnl_pct)})</span>
                          </TableCell>
                          <TableCell className="text-text-tertiary">{t.reason}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>

            <TradingViewCard alerts={snap.alerts ?? []} />
          </div>

          {/* activity log, full height on wide screens */}
          <Card className="flex max-h-[32rem] shrink-0 flex-col 2xl:max-h-none 2xl:w-[380px]">
            <CardHeader>
              <CardTitle>Activity</CardTitle>
              <ToggleGroup
                size="xs"
                ariaLabel="Log filter"
                value={logFilter}
                onChange={setLogFilter}
                options={[
                  { value: "all", label: "All" },
                  { value: "trades", label: "Trades" },
                  { value: "blocked", label: "Skipped" },
                  { value: "system", label: "System" },
                ]}
              />
            </CardHeader>
            <div className="flex-1 overflow-y-auto">
              {decisions.length === 0 && (
                <EmptyState
                  size="sm"
                  icon={RiFileList3Line}
                  title={logFilter === "all" ? "No activity yet" : "Nothing in this filter"}
                  description={logFilter === "all" ? "Buys, sells and skipped trades show here." : undefined}
                />
              )}
              {decisions.map((d, i) => {
                const a = plainDecision(d);
                return (
                  <div key={i} className="px-4 py-2.5 border-b border-separator-border flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={KIND_VARIANT[d.kind] ?? "muted"}>{KIND_LABEL[d.kind] ?? d.kind}</Badge>
                      <span className="ml-auto text-caption-1-regular tabular text-text-tertiary whitespace-nowrap">
                        {fmtStamp(d.time)}
                      </span>
                    </div>
                    <p className="text-body-2-regular text-text-primary">{a.text}</p>
                    {a.why && <p className="text-body-2-regular text-text-secondary">{a.why}</p>}
                    <Details>{d.message}</Details>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <span className="text-caption-1-medium text-text-tertiary">{label}</span>
      {children}
    </div>
  );
}

// Server wording stays one tap away instead of on the page.
function Details({ children }: { children: React.ReactNode }) {
  return (
    <details className="text-caption-1-regular text-text-tertiary">
      <summary className="cursor-pointer select-none py-0.5">Details</summary>
      <p className="break-words">{children}</p>
    </details>
  );
}

function plainError(message: string) {
  if (/40[13]/.test(message)) return "This login isn't allowed to control the robot.";
  return "The server didn't accept it. Try again in a moment.";
}
