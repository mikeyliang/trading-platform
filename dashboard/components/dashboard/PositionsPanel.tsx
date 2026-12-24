"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { List, type RowComponentProps } from "react-window";
import { api, type Spread } from "@/lib/api";
import { useStore } from "@/lib/store";
import { fmt, fmtCurrency, fmtPct, pnlClass, cn } from "@/lib/utils";
import type { Position, Trade } from "@/types";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  TableEmpty,
  SortableTableHead,
  useTableSort,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { EmptyState } from "@/components/ui/empty-state";
import { useHealth } from "@/lib/health";
import { Logo } from "@/components/ui/logo";

import { TableSkeletonRows } from "@/components/ui/skeleton";
import { RiBriefcaseLine as Briefcase, RiStackLine as Layers, RiPulseLine as Activity, RiFocus3Line as Target, RiSearchLine as Search, RiCloseLine as X } from "@remixicon/react";

type Tab = "positions" | "spreads" | "trades";
type SideFilter = "all" | "long" | "short";
type KindFilter = "all" | "stock" | "option" | "leg";

interface Props {
  /** When set, pre-fills the symbol filter so the panel narrows to this symbol.
   *  Use on /chart/[symbol] so the trader sees their exposure in that name. */
  symbolFilter?: string;
}

export const PositionsPanel = memo(function PositionsPanel({ symbolFilter: initialSymbol = "" }: Props = {}) {
  const [tab, setTab] = useState<Tab>("positions");
  // Positions are WS-pushed via the store snapshot. Slow REST poll is the
  // safety net for cold start + stale-WS recovery.
  const positions = useStore((s) => s.positions);
  const setStorePositions = useStore((s) => s.setPositions);
  const [spreads, setSpreads] = useState<Spread[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);

  // Unreachable is not the same as empty.
  const { apiReachable } = useHealth();
  const offline = apiReachable === false;

  const [loaded, setLoaded] = useState({ positions: false, spreads: false, trades: false });

  // Filter state, reset when the parent re-feeds a different symbol prop.
  const [symbolQ, setSymbolQ] = useState(initialSymbol.toUpperCase());
  const [side, setSide] = useState<SideFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");

  useEffect(() => {
    setSymbolQ(initialSymbol.toUpperCase());
  }, [initialSymbol]);

  useEffect(() => {
    const markLoaded = (k: "positions" | "spreads" | "trades") =>
      setLoaded((l) => (l[k] ? l : { ...l, [k]: true }));
    const load = () => {

      api.positions()
        .then((p) => { setStorePositions(p); })
        .catch(() => null)
        .finally(() => setLoaded((l) => (l.positions ? l : { ...l, positions: true })));
      api.spreads()
        .then(setSpreads)
        .catch(() => null)
        .finally(() => setLoaded((l) => (l.spreads ? l : { ...l, spreads: true })));
      // "Trades" = the logged trade history (same source as the chart
      // markers), NOT /api/trades (live IBKR fills, which is empty outside
      // an active session). Map the rich history rows down to the Trade
      // shape this table renders, carrying option contract metadata.
      api.tradeHistory({ page: 1, page_size: 500 })
        .then((r) =>
          setTrades(
            r.trades.map((t) => {
              const m = (t.metadata ?? {}) as Record<string, unknown>;
              const isOption =
                m.asset_category === "OPT" || m.asset_category === "FOP";
              return {
                id: String(t.id),
                symbol: t.symbol,
                side: String(t.side).toUpperCase().startsWith("S") ? "SELL" : "BUY",
                quantity: t.quantity,
                price: t.price,
                pnl: t.pnl ?? undefined,
                timestamp: t.timestamp,
                strategy: t.strategy ?? undefined,
                is_option: isOption,
                strike: typeof m.option_strike === "number" ? m.option_strike : undefined,
                right: m.option_right === "C" || m.option_right === "P" ? m.option_right : undefined,
                expiry: typeof m.option_expiry === "string" ? m.option_expiry : undefined,
              } as Trade;
            })
          )
        )
        .catch(() => null)
        .finally(() => setLoaded((l) => (l.trades ? l : { ...l, trades: true })));
    };
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [setStorePositions]);

  const kinds = useMemo(() => classifyPositions(positions), [positions]);

  const filteredPositions = useMemo(() => {
    return positions.filter((p, i) => {
      if (symbolQ && !p.symbol.toUpperCase().includes(symbolQ)) return false;
      if (side === "long" && p.quantity <= 0) return false;
      if (side === "short" && p.quantity >= 0) return false;
      if (kind !== "all" && kinds[i] !== kind) return false;
      return true;
    });
  }, [positions, kinds, symbolQ, side, kind]);
  const filteredKinds = useMemo(
    () =>
      positions
        .map((_, i) => kinds[i])
        .filter((_, i) => filteredPositions.includes(positions[i])),
    [positions, kinds, filteredPositions]
  );
  const filteredSpreads = useMemo(
    () => spreads.filter((s) => !symbolQ || s.symbol.toUpperCase().includes(symbolQ)),
    [spreads, symbolQ]
  );
  const filteredTrades = useMemo(
    () => trades.filter((t) => !symbolQ || t.symbol.toUpperCase().includes(symbolQ)),
    [trades, symbolQ]
  );

  const activeFilterCount =
    (symbolQ ? 1 : 0) + (side !== "all" ? 1 : 0) + (kind !== "all" ? 1 : 0);

  const clearAll = () => {
    setSymbolQ("");
    setSide("all");
    setKind("all");
  };

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as Tab)}
      className="flex flex-col h-full bg-background-primary-default"
    >
      {/* One toolbar: tabs on the left, filters on the right. Wraps to two
          rows on narrow screens. */}
      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 pl-2 pr-3 border-b border-separator-border bg-background-primary-default shrink-0">
        <TabsList className="shrink-0 border-0 bg-transparent">
          <TabTriggerWithCount value="positions" label="Positions" count={filteredPositions.length} total={positions.length} />
          <TabTriggerWithCount value="spreads" label="Spreads" count={filteredSpreads.length} total={spreads.length} />
          <TabTriggerWithCount value="trades" label="Trades" count={filteredTrades.length} total={trades.length} />
        </TabsList>

        <div className="ml-auto flex items-center flex-wrap gap-x-3 gap-y-1 py-1">
        {/* Symbol search, magnifier + input + inline clear */}
        <div className={cn(
          "flex items-center gap-1.5 h-7 px-2 rounded-lg bg-background-tertiary-default ring-2 ring-inset transition-[box-shadow,background-color]",
          symbolQ ? "ring-border-focus-ring bg-background-primary-default" : "ring-transparent focus-within:ring-border-focus-ring focus-within:bg-background-primary-default"
        )}>
          <Search size={14} className="text-foreground-icon-tertiary shrink-0" aria-hidden />
          <input
            id="positions-symbol-filter"
            value={symbolQ}
            onChange={(e) => setSymbolQ(e.target.value.toUpperCase())}
            placeholder="Symbol"
            aria-label="Filter by symbol"
            className="w-16 bg-transparent text-body-2-regular tabular text-text-primary placeholder:text-text-tertiary outline-none"
          />
          {symbolQ && (
            <button
              type="button"
              onClick={() => setSymbolQ("")}
              className="text-foreground-icon-tertiary hover:text-text-primary"
              aria-label="Clear symbol filter"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Side and type filters only earn their space on a long book. */}
        {positions.length > 8 && (
        <>
        <FilterGroup
          label="Side"
          value={side}
          options={[
            { v: "all", label: "Any" },
            { v: "long", label: "Long" },
            { v: "short", label: "Short" },
          ]}
          onChange={(v) => setSide(v as SideFilter)}
        />

        <FilterGroup
          label="Type"
          value={kind}
          options={[
            { v: "all", label: "Any" },
            { v: "stock", label: "Stock" },
            { v: "option", label: "Option" },
            { v: "leg", label: "Leg" },
          ]}
          onChange={(v) => setKind(v as KindFilter)}
        />
        </>
        )}

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-caption-1-medium text-text-secondary hover:text-text-primary hover:bg-background-secondary-hover transition-colors"
          >
            <X size={14} />
            Clear {activeFilterCount}
          </button>
        )}
        </div>
      </div>

      <TabsContent value="positions" className="flex-1 overflow-auto mt-0">
        {!loaded.positions && positions.length === 0 ? (

          <PositionsTableSkeleton />
        ) : positions.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title={offline ? "Can't reach the server" : "No open positions"}
            description={offline ? "We don't know what you hold right now." : "They show here as soon as you open one."}
          />
        ) : filteredPositions.length === 0 ? (
          <FilterEmpty
            label={`No positions match ${[symbolQ && `"${symbolQ}"`, side !== "all" && side, kind !== "all" && kind].filter(Boolean).join(", ")}`}
            onClear={clearAll}
          />
        ) : (
          <PositionsTable positions={filteredPositions} kinds={filteredKinds} />
        )}
      </TabsContent>
      <TabsContent value="spreads" className="flex-1 overflow-auto mt-0">
        {!loaded.spreads && spreads.length === 0 ? (

          <SpreadsTableSkeleton />
        ) : spreads.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={offline ? "Can't reach the server" : "No open spreads"}
            description={offline ? "We don't know what is open right now." : "The Rule One card on RUT or SPX shows the next strike."}
            action={
              <Link
                href="/chart/RUT"
                className="inline-flex items-center gap-1.5 px-3 h-7 rounded-md bg-accent-500 hover:bg-status-blue-background text-text-white text-caption-1-regular font-medium"
              >
                View RUT cycle
              </Link>
            }
          />
        ) : filteredSpreads.length === 0 ? (
          <FilterEmpty label={`No spreads match "${symbolQ}"`} onClear={clearAll} />
        ) : (
          <SpreadsTable spreads={filteredSpreads} />
        )}
      </TabsContent>
      <TabsContent value="trades" className="flex-1 overflow-auto mt-0">
        {!loaded.trades && trades.length === 0 ? (

          <TradesTableSkeleton />
        ) : trades.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={offline ? "Can't reach the server" : "No trades yet"}
            description={offline ? "We don't know what you hold right now." : "Fills from your connected broker show up here."}
          />
        ) : filteredTrades.length === 0 ? (
          <FilterEmpty label={`No trades match "${symbolQ}"`} onClear={clearAll} />
        ) : (
          <TradesTable trades={filteredTrades} />
        )}
      </TabsContent>
    </Tabs>
  );
});

/**
 * Labeled segmented control: a small uppercase label sits to the left of a
 * row of segment buttons. The label tells the user what dimension is being
 * filtered (Side, Type…) so segment values don't have to carry that meaning
 * by themselves, no more "stk/opt/leg" cipher.
 *
 * The first option (typically "Any") is the no-filter state; it stays in
 * the segmented control rather than being implicit so the off-state is
 * always visible and clickable.
 */
function FilterGroup<T extends string>({
  label, value, options, onChange,
}: {
  label: string;
  value: T;
  options: { v: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <span className="text-caption-1-medium text-text-tertiary">{label}</span>
      <ToggleGroup size="xs" ariaLabel={label} value={value} onChange={onChange} options={options.map((o) => ({ value: o.v, label: o.label }))} />
    </div>
  );
}

function FilterEmpty({ label, onClear }: { label: string; onClear?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-3 py-10 text-center animate-fade-in">
      <div className="w-7 h-7 rounded-md bg-background-secondary-default border border-separator-border flex items-center justify-center">
        <Search size={13} className="text-text-tertiary" aria-hidden="true" />
      </div>
      <p className="text-caption-1-regular text-text-secondary max-w-xs">{label}</p>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          className="mt-0.5 inline-flex items-center gap-1 h-6 px-2 rounded-md border border-separator-border bg-background-secondary-default hover:bg-background-secondary-hover text-caption-2-regular text-text-secondary hover:text-text-primary transition-colors"
        >
          <X size={9} />
          Clear filters
        </button>
      )}
    </div>
  );
}

const POSITION_HEADERS = ["Symbol", "Type", "Sector", "Qty", "Avg", "Price", "Unrealized", "Unr. %"] as const;
const SPREAD_HEADERS = ["Symbol", "Type", "Expiry", "Strikes", "Qty", "Credit", "Max profit", "Max loss"] as const;
const TRADE_HEADERS = ["Symbol", "Side", "Qty", "Price", "P&L", "Strategy", "Time"] as const;

/**
 * Loading state for tabular data. Matches the real table chrome (sticky
 * header, column count, row density) so the layout doesn't shift when data
 * arrives. Renders a fixed batch of skeleton rows, enough to fill a
 * typical viewport without overflowing if data lands quickly.
 */
function TableSkeleton({ cols, headers, rows = 6 }: { cols: number; headers: readonly string[]; rows?: number }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {headers.map((h, i) => (
            <th
              key={h}
              className={cn(
                "h-8 px-3 align-middle font-medium text-caption-2-regular text-text-tertiary",
                i >= cols - 2 ? "text-right" : "text-left"
              )}
            >
              {h}
            </th>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableSkeletonRows rows={rows} cols={cols} />
      </TableBody>
    </Table>
  );
}

function TabTriggerWithCount({
  value, label, count, total,
}: {
  value: string;
  label: string;
  count: number;
  total?: number;
}) {
  const showTotal = total != null && total !== count;
  return (
    <TabsTrigger value={value}>
      {label}
      {(count > 0 || showTotal) && (
        <span className="px-1.5 rounded-full bg-background-tertiary-default text-caption-2-regular text-text-secondary tabular leading-4">
          {showTotal ? `${count}/${total}` : count}
        </span>
      )}
    </TabsTrigger>
  );
}

type PositionKind = "stock" | "option" | "leg";

function classifyPositions(positions: Position[]): PositionKind[] {
  // Two or more option positions sharing the same underlying + expiry are
  // treated as legs of a spread. Single options remain "option".
  const groupCounts = new Map<string, number>();
  for (const p of positions) {
    if (!p.is_option || !p.expiry) continue;
    const key = `${p.symbol}|${p.expiry}`;
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
  }
  return positions.map((p) => {
    if (!p.is_option) return "stock";
    const key = `${p.symbol}|${p.expiry ?? ""}`;
    return (groupCounts.get(key) ?? 0) >= 2 ? "leg" : "option";
  });
}

type PositionSortKey =
  | "symbol"
  | "type"
  | "sector"
  | "qty"
  | "avg"
  | "price"
  | "pnl"
  | "pnl_pct";

const POSITION_ACCESSORS: Record<
  PositionSortKey,
  (row: { p: Position; kind: PositionKind }) => string | number | null | undefined
> = {
  symbol: (r) => r.p.symbol,
  type: (r) => r.kind,
  sector: (r) => r.p.sector ?? null,
  qty: (r) => r.p.quantity,
  avg: (r) => r.p.avg_price,
  price: (r) => r.p.current_price,
  pnl: (r) => r.p.unrealized_pnl,
  pnl_pct: (r) => r.p.unrealized_pnl_pct,
};

const POSITION_NUMERIC: PositionSortKey[] = ["qty", "avg", "price", "pnl", "pnl_pct"];

function PositionsTable({ positions, kinds }: { positions: Position[]; kinds: PositionKind[] }) {
  const router = useRouter();
  const rows = useMemo(
    () => positions.map((p, i) => ({ p, kind: kinds[i] })),
    [positions, kinds]
  );
  const { sorted, sort, toggleSort } = useTableSort<typeof rows[number], PositionSortKey>(
    rows,
    POSITION_ACCESSORS,
    { key: "pnl", direction: "desc" },
    POSITION_NUMERIC
  );
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <SortableTableHead sortKey="symbol" sort={sort} onSort={toggleSort}>Symbol</SortableTableHead>
          <SortableTableHead sortKey="type" sort={sort} onSort={toggleSort}>Type</SortableTableHead>
          <SortableTableHead sortKey="sector" sort={sort} onSort={toggleSort}>Sector</SortableTableHead>
          <SortableTableHead sortKey="qty" sort={sort} onSort={toggleSort} align="right">Qty</SortableTableHead>
          <SortableTableHead sortKey="avg" sort={sort} onSort={toggleSort} align="right">Avg</SortableTableHead>
          <SortableTableHead sortKey="price" sort={sort} onSort={toggleSort} align="right">Price</SortableTableHead>
          <SortableTableHead sortKey="pnl" sort={sort} onSort={toggleSort} align="right">Unrealized</SortableTableHead>
          <SortableTableHead sortKey="pnl_pct" sort={sort} onSort={toggleSort} align="right">Unr. %</SortableTableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.length === 0 ? (
          <TableEmpty colSpan={8}>No open positions</TableEmpty>
        ) : (
          sorted.map(({ p, kind }, i) => {
            const pnlUp = p.unrealized_pnl > 0;
            const pnlDown = p.unrealized_pnl < 0;
            return (
            <TableRow
              key={`${p.symbol}-${p.strike ?? ""}-${p.expiry ?? ""}-${p.right ?? ""}-${i}`}
              onClick={() => router.push(positionHref(p))}
              className={cn(
                "cursor-pointer group relative",
                // Subtle left accent on hover, signals "row is the click target"
                // without shifting layout. Uses box-shadow inset so the row stays
                // the same height.
                "hover:shadow-[inset_2px_0_0_0_var(--color-accent)]",
                "hover:bg-background-secondary-hover transition-[background,box-shadow] duration-100"
              )}
              title={p.is_option ? "Open in option analyzer" : "Analyze position"}
            >
              <TableCell className="font-medium">
                <div className="inline-flex items-center gap-2.5">
                  <Logo symbol={p.symbol} size={18} />
                  <div className="flex flex-col leading-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="group-hover:text-accent-600 transition-colors">{p.symbol}</span>
                      {p.is_option && (
                        // Call or put is the contract, not a gain or loss, so it stays neutral.
                        <span className="text-caption-2-regular font-medium leading-4 text-text-tertiary">
                          {p.right === "C" ? "Call" : "Put"}
                        </span>
                      )}
                      <Target size={9} className="opacity-0 group-hover:opacity-100 text-accent-600 transition-opacity" />
                    </span>
                    {p.is_option && (
                      <span className="text-caption-2-regular text-text-tertiary tabular">
                        {formatExpiry(p.expiry)} {Number(p.strike ?? 0).toFixed(0)}{p.right}
                      </span>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <KindPill kind={kind} />
              </TableCell>
              <TableCell className="text-text-tertiary">{p.sector ?? "n/a"}</TableCell>

              <TableCell className="text-right tabular">{p.quantity}</TableCell>
              <TableCell className="text-right tabular">{fmt(p.avg_price)}</TableCell>
              <TableCell className="text-right tabular">
                <span className="inline-flex items-center gap-1 justify-end">
                  {p.mark_source && p.mark_source !== "live" && (
                    <span
                      title={p.mark_source === "modeled"
                        ? "Modeled mark, Black-Scholes theoretical; no live quote available"
                        : "Stale mark, last good quote; this refresh missed"}
                      className={cn(
                        "inline-flex items-center h-5 px-1.5 rounded-md text-caption-1-medium",
                        p.mark_source === "modeled"
                          ? "bg-status-yellow-background text-status-yellow-text"
                          : "bg-background-tertiary-default text-text-secondary",
                      )}
                    >
                      {p.mark_source === "modeled" ? "model" : "stale"}
                    </span>
                  )}
                  {fmt(p.current_price)}
                </span>
              </TableCell>
              <TableCell className={cn("text-right tabular font-medium", pnlClass(p.unrealized_pnl))}>
                {pnlUp ? "+" : pnlDown ? "−" : ""}{fmtCurrency(Math.abs(p.unrealized_pnl))}
              </TableCell>
              <TableCell className="text-right">

                {p.unrealized_pnl_pct == null || !Number.isFinite(p.unrealized_pnl_pct) ? (
                  <span className="tabular text-text-tertiary">n/a</span>
                ) : (
                  <span className={cn("tabular", pnlClass(p.unrealized_pnl_pct))}>
                    {fmtPct(p.unrealized_pnl_pct)}
                  </span>
                )}
              </TableCell>
            </TableRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}

function KindPill({ kind }: { kind: PositionKind }) {
  const styles: Record<PositionKind, string> = {
    stock: "text-text-secondary",
    option: "text-text-secondary",
    leg: "text-text-secondary",
  };
  const label = kind === "stock" ? "Stock" : kind === "option" ? "Option" : "Leg";
  return <span className={cn("text-body-2-regular", styles[kind])}>{label}</span>;
}

type SpreadSortKey =
  | "symbol"
  | "spread_type"
  | "expiry"
  | "short_strike"
  | "qty"
  | "credit"
  | "max_profit"
  | "max_loss";

const SPREAD_ACCESSORS: Record<
  SpreadSortKey,
  (row: Spread) => string | number | null | undefined
> = {
  symbol: (s) => s.symbol,
  spread_type: (s) => s.spread_type,
  expiry: (s) => s.expiry,
  short_strike: (s) => s.short_strike,
  qty: (s) => s.quantity,
  credit: (s) => s.credit_received,
  max_profit: (s) => s.max_profit,
  max_loss: (s) => s.max_loss,
};

const SPREAD_NUMERIC: SpreadSortKey[] = [
  "short_strike",
  "qty",
  "credit",
  "max_profit",
  "max_loss",
];

function SpreadsTable({ spreads }: { spreads: Spread[] }) {
  const router = useRouter();
  const { sorted, sort, toggleSort } = useTableSort<Spread, SpreadSortKey>(
    spreads,
    SPREAD_ACCESSORS,
    { key: "expiry", direction: "asc" },
    SPREAD_NUMERIC
  );
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <SortableTableHead sortKey="symbol" sort={sort} onSort={toggleSort}>Symbol</SortableTableHead>
          <SortableTableHead sortKey="spread_type" sort={sort} onSort={toggleSort}>Type</SortableTableHead>
          <SortableTableHead sortKey="expiry" sort={sort} onSort={toggleSort}>Expiry</SortableTableHead>
          <SortableTableHead sortKey="short_strike" sort={sort} onSort={toggleSort}>Strikes</SortableTableHead>
          <SortableTableHead sortKey="qty" sort={sort} onSort={toggleSort} align="right">Qty</SortableTableHead>
          <SortableTableHead sortKey="credit" sort={sort} onSort={toggleSort} align="right">Credit</SortableTableHead>
          <SortableTableHead sortKey="max_profit" sort={sort} onSort={toggleSort} align="right">Max profit</SortableTableHead>
          <SortableTableHead sortKey="max_loss" sort={sort} onSort={toggleSort} align="right">Max loss</SortableTableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.length === 0 ? (
          <TableEmpty colSpan={8}>No open spreads</TableEmpty>
        ) : (
          sorted.map((s) => (
            <TableRow
              key={s.id}
              onClick={() => router.push(`/chart/${s.symbol}`)}
              className={cn(
                "cursor-pointer group relative",
                "hover:shadow-[inset_2px_0_0_0_var(--color-accent)]",
                "hover:bg-background-secondary-hover transition-[background,box-shadow] duration-100"
              )}
              title="Open chart with cycle overlay"
            >
              <TableCell className="font-medium">
                <span className="inline-flex items-center gap-2">
                  <Logo symbol={s.symbol} size={16} />
                  <span className="group-hover:text-accent-600 transition-colors">{s.symbol}</span>
                  <Target size={9} className="opacity-0 group-hover:opacity-100 text-accent-600 transition-opacity" />
                </span>
              </TableCell>
              <TableCell>
                <span className="text-text-secondary">{s.spread_type}</span>
              </TableCell>
              <TableCell className="tabular text-text-secondary">{formatExpiry(s.expiry)}</TableCell>
              <TableCell className="tabular">
                {/* Strikes are levels, not gains or losses: plain text, short first. */}
                <span>{s.short_strike}</span>
                <span className="text-text-tertiary mx-1">/</span>
                <span className="text-text-secondary">{s.long_strike}</span>
              </TableCell>
              <TableCell className="text-right tabular">{s.quantity}</TableCell>

              <TableCell className="text-right tabular">{fmt(s.credit_received)}</TableCell>
              <TableCell className="text-right tabular">{fmtCurrency(s.max_profit)}</TableCell>
              <TableCell className="text-right tabular text-text-secondary">
                {fmtCurrency(-Math.abs(s.max_loss))}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

type TradeSortKey =
  | "symbol"
  | "side"
  | "qty"
  | "price"
  | "pnl"
  | "strategy"
  | "timestamp";

const TRADE_ACCESSORS: Record<
  TradeSortKey,
  (row: Trade) => string | number | null | undefined
> = {
  symbol: (t) => t.symbol,
  side: (t) => t.side,
  qty: (t) => t.quantity,
  price: (t) => t.price,
  pnl: (t) => t.pnl ?? null,
  strategy: (t) => t.strategy ?? null,
  timestamp: (t) => Date.parse(t.timestamp) || 0,
};

const TRADE_NUMERIC: TradeSortKey[] = ["qty", "price", "pnl", "timestamp"];

function TradesTable({ trades }: { trades: Trade[] }) {
  const { sorted, sort, toggleSort } = useTableSort<Trade, TradeSortKey>(
    trades,
    TRADE_ACCESSORS,
    { key: "timestamp", direction: "desc" },
    TRADE_NUMERIC
  );
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <SortableTableHead sortKey="symbol" sort={sort} onSort={toggleSort}>Symbol</SortableTableHead>
          <SortableTableHead sortKey="side" sort={sort} onSort={toggleSort}>Side</SortableTableHead>
          <SortableTableHead sortKey="qty" sort={sort} onSort={toggleSort} align="right">Qty</SortableTableHead>
          <SortableTableHead sortKey="price" sort={sort} onSort={toggleSort} align="right">Price</SortableTableHead>
          <SortableTableHead sortKey="pnl" sort={sort} onSort={toggleSort} align="right">P&amp;L</SortableTableHead>
          <SortableTableHead sortKey="strategy" sort={sort} onSort={toggleSort}>Strategy</SortableTableHead>
          <SortableTableHead sortKey="timestamp" sort={sort} onSort={toggleSort}>Time</SortableTableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.length === 0 ? (
          <TableEmpty colSpan={7}>No trades yet</TableEmpty>
        ) : (
          sorted.map((t) => (
            <TableRow
              key={t.id}
              className="group hover:bg-background-secondary-hover hover:shadow-[inset_2px_0_0_0_var(--color-accent)] transition-[background,box-shadow] duration-100"
            >
              <TableCell className="font-medium">
                {t.symbol}
                {t.is_option && t.strike != null && t.right && (
                  <span className="ml-1.5 text-caption-2-regular font-normal text-text-tertiary tabular">
                    {Number(t.strike).toFixed(0)}{t.right}
                    {t.expiry ? ` ${t.expiry.slice(4, 6)}/${t.expiry.slice(6, 8)}` : ""}
                  </span>
                )}
              </TableCell>
              <TableCell>
                <span className="text-text-secondary">{t.side === "BUY" ? "Buy" : t.side === "SELL" ? "Sell" : t.side}</span>
              </TableCell>
              <TableCell className="text-right tabular">{t.quantity}</TableCell>

              <TableCell className="text-right tabular">{fmt(t.price)}</TableCell>
              <TableCell className={cn("text-right tabular", pnlClass(t.pnl))}>
                {fmtCurrency(t.pnl)}
              </TableCell>
              <TableCell className="text-text-tertiary">{t.strategy ?? "n/a"}</TableCell>
              <TableCell className="text-text-tertiary tabular">{new Date(t.timestamp).toLocaleString()}</TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function PositionsTableSkeleton() {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Symbol</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Sector</TableHead>
          <TableHead className="text-right">Qty</TableHead>
          <TableHead className="text-right">Avg</TableHead>
          <TableHead className="text-right">Price</TableHead>
          <TableHead className="text-right">Unrealized</TableHead>
          <TableHead className="text-right">Unr. %</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableSkeletonRows
          rows={4}
          cols={8}
          widths={["w-16", "w-10", "w-14", "w-8", "w-12", "w-12", "w-16", "w-12"]}
        />
      </TableBody>
    </Table>
  );
}

function SpreadsTableSkeleton() {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Symbol</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Expiry</TableHead>
          <TableHead>Strikes</TableHead>
          <TableHead className="text-right">Qty</TableHead>
          <TableHead className="text-right">Credit</TableHead>
          <TableHead className="text-right">Max profit</TableHead>
          <TableHead className="text-right">Max loss</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableSkeletonRows
          rows={3}
          cols={8}
          widths={["w-16", "w-12", "w-16", "w-20", "w-8", "w-12", "w-16", "w-16"]}
        />
      </TableBody>
    </Table>
  );
}

function TradesTableSkeleton() {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Symbol</TableHead>
          <TableHead>Side</TableHead>
          <TableHead className="text-right">Qty</TableHead>
          <TableHead className="text-right">Price</TableHead>
          <TableHead className="text-right">P&amp;L</TableHead>
          <TableHead>Strategy</TableHead>
          <TableHead>Time</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableSkeletonRows
          rows={4}
          cols={7}
          widths={["w-16", "w-10", "w-8", "w-12", "w-12", "w-16", "w-24"]}
        />
      </TableBody>
    </Table>
  );
}

function formatExpiry(yyyymmdd: string | undefined): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd ?? "";
  return `${yyyymmdd.slice(4, 6)}/${yyyymmdd.slice(6, 8)}/${yyyymmdd.slice(2, 4)}`;
}

function positionHref(p: Position): string {
  if (p.is_option && p.expiry && p.strike != null && p.right) {
    const qty = Math.abs(p.quantity);
    return `/monitor/analyzer?symbol=${encodeURIComponent(p.symbol)}` +
      `&expiry=${p.expiry}&strike=${p.strike}&right=${p.right}` +
      `&qty=${qty}&entry=${p.avg_price}`;
  }
  return `/chart/${encodeURIComponent(p.symbol)}`;
}
