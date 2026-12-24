// Turns a bot snapshot into plain English. Pure functions, type-only imports,
// so `node --test lib/bot-status.test.mjs` runs it directly.
import type { BotCheck, BotDecision, BotHealth, BotSnapshot } from "./api";

/** The bot checks about once a minute; past this it has gone quiet. */
export const STALE_MS = 5 * 60_000;

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "1 day ago" : `${d} days ago`;
}

export function isStale(snap: BotSnapshot, now = Date.now()): boolean {
  if (snap.status !== "running") return false;
  const last = snap.last_cycle_at ?? snap.started_at;
  return !last || now - Date.parse(last) > STALE_MS;
}

/** The server's verdict, never rosier than what the timestamps show. */
export function healthOf(snap: BotSnapshot, now = Date.now()): BotHealth {
  const running = snap.status === "running";
  const checks: BotCheck[] = snap.health?.checks ?? [
    {
      id: "robot",
      label: "Robot",
      ok: running ? !snap.last_error : null,
      detail: !running ? "Turned off" : snap.last_error ? "Running, last check had a problem" : `Checked ${ago(snap.last_cycle_at, now)}`,
    },
  ];
  const verdict =
    snap.health?.verdict ?? (!running ? "off" : checks.some((c) => c.ok === false) ? "attention" : "ok");
  if (!isStale(snap, now)) return { verdict, checks };
  const detail = `Running, but last check was ${ago(snap.last_cycle_at, now)}`;
  return {
    verdict: "attention",
    checks: checks.map((c) => (c.id === "robot" ? { ...c, ok: false, detail } : c)),
  };
}

const NAMES: Record<string, string> = {
  SOXL: "Chip stocks ×3 up",
  SOXS: "Chip stocks ×3 down",
};
export const plainName = (symbol: string): string | null => NAMES[symbol] ?? null;

export interface Activity {
  time: string;
  text: string;
  why?: string;
  /** The server's own wording, for a details disclosure. */
  raw?: string;
}

const money = (n: string | number) => `$${Number(n).toFixed(2)}`;
const shares = (n: string | number) => `${n} ${Number(n) === 1 ? "share" : "shares"}`;

function exitWhy(m: string): string {
  if (/switched to/i.test(m)) return "It switched to the opposite fund.";
  if (/stop/i.test(m)) return "The price fell to the safety limit.";
  if (/partial target/i.test(m)) return "It locked in part of the gain.";
  if (/target/i.test(m)) return "The price reached the goal.";
  if (/tradingview/i.test(m)) return "TradingView sent a sell alert.";
  return "The trend turned.";
}

export function plainDecision(d: BotDecision): Activity {
  const base = { time: d.time, raw: d.message };
  const m = d.message;
  const price = m.match(/@ ([\d.]+)/)?.[1];
  const qty = d.qty ?? m.match(/(?:LONG|closed|scaled out) (\d+)/)?.[1];
  const at = price ? ` at ${money(price)}` : "";
  const some = qty != null ? shares(qty) : "shares";
  switch (d.kind) {
    case "entry":
      return { ...base, text: `Bought ${some} of ${d.symbol}${at}`, why: /tradingview/i.test(m) ? "TradingView sent a buy alert." : "Its buy signal appeared." };
    case "exit": {
      const pnl = d.pnl == null ? "" : d.pnl >= 0 ? `, gaining ${money(d.pnl)}` : `, losing ${money(-d.pnl)}`;
      return { ...base, text: `Sold ${some} of ${d.symbol}${at}${pnl}`, why: exitWhy(m) };
    }
    case "blocked":
      return { ...base, text: `Skipped buying ${d.symbol}`, why: /news/i.test(m) ? "The news looked bad." : "Market conditions looked unfavorable." };
    case "lifecycle":
      return {
        ...base,
        text: /stopped/i.test(m) ? "Robot was turned off" : /reset/i.test(m) ? "Practice account was reset" : /resumed/i.test(m) ? "Robot restarted by itself" : "Robot was turned on",
      };
    case "error":
      return { ...base, text: "A check had a problem" };
    case "data":
      return { ...base, text: `Couldn't get prices for ${d.symbol}` };
    case "alert":
      return { ...base, text: `TradingView alert for ${d.symbol}` };
    default:
      return { ...base, text: d.symbol === "*" ? "Note" : `Note about ${d.symbol}`, why: "See details." };
  }
}

const sameDay = (iso: string, now: number) => new Date(iso).toDateString() === new Date(now).toDateString();

/** Today's trades, skips and unfilled alerts, newest first. */
export function todayActivity(snap: BotSnapshot, now = Date.now()): Activity[] {
  const trades = (snap.decisions ?? []).filter(
    (d) => (d.kind === "entry" || d.kind === "exit" || d.kind === "blocked") && sameDay(d.time, now),
  );
  // A filled alert already shows as its buy or sell.
  const alerts: Activity[] = (snap.alerts ?? [])
    .filter((a) => sameDay(a.time, now))
    .filter(
      (a) =>
        a.result !== "filled" ||
        !trades.some((d) => d.symbol === a.ticker && Math.abs(Date.parse(d.time) - Date.parse(a.time)) < 90_000),
    )
    .map((a) => ({
      time: a.time,
      text: `TradingView said ${a.action === "buy" ? "buy" : "sell"} ${a.ticker}`,
      why:
        a.result === "filled" ? "Done." : a.result === "ignored" ? `Nothing done: ${a.message}.` : `Could not do it: ${a.message}.`,
      raw: a.message,
    }));
  return [...trades.map(plainDecision), ...alerts].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}
