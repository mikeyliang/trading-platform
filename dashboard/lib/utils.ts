import { clsx, type ClassValue } from "clsx";
import { cx } from "@/utils/cx";

// BoardUI's merger knows its composite text utilities, so `text-body-medium`
// survives next to a colour class.
export function cn(...inputs: ClassValue[]) {
  return cx(clsx(inputs));
}

export function fmt(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtCurrency(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n);
}

export function fmtPct(n: number | null | undefined, showSign = true): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  const s = Math.abs(n).toFixed(2) + "%";
  if (!showSign) return s;
  // A value that rounds to zero gets no sign, so a flat day never reads "-0.00%".
  if (Number(s.slice(0, -1)) === 0) return s;
  return (n >= 0 ? "+" : "-") + s;
}

/** Signed number with a fixed number of decimals: "+1.25", "-0.40", "0.00". */
export function fmtSigned(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  const abs = fmt(Math.abs(n), decimals);
  if (Number(Math.abs(n).toFixed(decimals)) === 0) return abs;
  return (n > 0 ? "+" : "-") + abs;
}

export function fmtCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  if (Math.abs(n) >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (Math.abs(n) >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return n.toFixed(0);
}

export function pnlClass(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "text-text-secondary";
  // Anything that prints as 0.00 stays neutral, so a flat line is never green.
  if (Math.abs(n) < 0.005) return "text-text-secondary";
  if (n > 0) return "text-status-lime-text";
  if (n < 0) return "text-status-rose-text";
  return "text-text-secondary";
}

export function signalColor(signal: string): string {
  if (signal === "BUY") return "text-status-lime-text";
  if (signal === "SELL") return "text-status-rose-text";
  return "text-text-tertiary";
}

/** Gain or loss in dollars with an explicit sign: "+$12.00", "-$3.10", "$0.00". */
export function fmtGain(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  if (Math.abs(n) < 0.005) return "$0.00";
  return (n > 0 ? "+" : "") + fmtCurrency(n);
}
