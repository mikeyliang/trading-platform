// node --test lib/bot-status.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { healthOf, todayActivity } from "./bot-status.ts";

const now = Date.parse("2026-12-24T15:00:00Z");
const iso = (minAgo) => new Date(now - minAgo * 60_000).toISOString();
const snap = (over) => ({ status: "running", last_cycle_at: iso(1), decisions: [], ...over });

test("a quiet running bot is never 'ok', whatever the server said", () => {
  const h = healthOf(snap({ last_cycle_at: iso(180), health: { verdict: "ok", checks: [{ id: "robot", ok: true }] } }), now);
  assert.equal(h.verdict, "attention");
  assert.equal(h.checks[0].ok, false);
  assert.match(h.checks[0].detail, /3 h ago/);
});

test("older API: verdict comes from status", () => {
  assert.equal(healthOf(snap({}), now).verdict, "ok");
  assert.equal(healthOf(snap({ status: "stopped" }), now).verdict, "off");
  assert.equal(healthOf(snap({ last_error: "boom" }), now).verdict, "attention");
});

test("a filled alert is not listed twice, a rejected one is shown", () => {
  const list = todayActivity(
    snap({
      decisions: [{ time: iso(5), kind: "entry", symbol: "SOXL", message: "LONG 10 @ 62.41 (TradingView alert)", qty: 10 }],
      alerts: [
        { time: iso(5), ticker: "SOXL", action: "buy", result: "filled", message: "bought" },
        { time: iso(2), ticker: "SOXS", action: "buy", result: "rejected", message: "not enough cash" },
      ],
    }),
    now,
  );
  assert.equal(list.length, 2);
  assert.equal(list[1].text, "Bought 10 shares of SOXL at $62.41");
});
