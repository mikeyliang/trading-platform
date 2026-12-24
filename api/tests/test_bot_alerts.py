"""TradingView alerts, the write gate, and the bot's safety rules.

No database, gateway or network: bot state lives in a temp dir and the
regime test feeds synthetic closes.
"""
import importlib
from datetime import datetime, timezone

import pandas as pd
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def engine(tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_DIR", str(tmp_path))
    from app.bot import runner
    runner = importlib.reload(runner)
    eng = runner.BotEngine()
    eng.state["status"] = "running"
    eng.state["config"].update(symbols=["SOXL", "SOXS"], signal_source="tradingview",
                               max_positions=2, initial_capital=10_000.0)
    eng.state["cash"] = 10_000.0
    return eng


def test_buy_then_switch_sides_never_holds_both(engine):
    r = engine.on_alert("NASDAQ:SOXL", "buy", 20.0)
    assert r["result"] == "filled" and "SOXL" in engine.state["positions"]
    r = engine.on_alert("SOXS", "buy", 10.0)
    assert r["result"] == "filled"
    assert set(engine.state["positions"]) == {"SOXS"}
    assert engine.state["closed_trades"][-1]["reason"] == "switched to SOXS"


def test_alert_rejections(engine):
    assert engine.on_alert("SOXL", "buy", None)["result"] == "rejected"
    assert engine.on_alert("TSLA", "buy", 5.0)["result"] == "rejected"
    assert engine.on_alert("SOXL", "hodl", 5.0)["result"] == "rejected"
    assert engine.on_alert("SOXL", "sell", 5.0)["result"] == "ignored"  # not holding
    engine.state["config"]["signal_source"] = "builtin"
    assert engine.on_alert("SOXL", "buy", 5.0)["result"] == "ignored"
    engine.state["config"]["signal_source"] = "tradingview"
    engine.state["status"] = "stopped"
    assert engine.on_alert("SOXL", "buy", 5.0)["result"] == "ignored"
    assert engine.state["positions"] == {}


def test_duplicate_alert_ignored_and_exit_fills(engine):
    assert engine.on_alert("SOXL", "buy", 20.0)["result"] == "filled"
    assert engine.on_alert("SOXL", "buy", 20.0)["result"] == "ignored"
    r = engine.on_alert("SOXL", "exit", 22.0)
    assert r["result"] == "filled" and engine.state["positions"] == {}
    assert engine.state["closed_trades"][-1]["pnl"] > 0


def test_gap_through_stop_fills_at_open(engine):
    engine.state["config"]["signal_source"] = "builtin"
    engine.state["positions"]["SOXL"] = {
        "qty": 10, "entry_price": 50.0, "entry_time": datetime.now(timezone.utc).isoformat(),
        "stop": 47.0, "target": 60.0, "r_dist": 3.0, "scaled": False, "last_price": 50.0}
    row = pd.Series({"open": 40.0, "high": 41.0, "low": 39.0, "close": 40.5, "atr": 1.0})
    engine._manage_position("SOXL", engine.state["positions"]["SOXL"], row, 40.5, {})
    assert engine.state["closed_trades"][-1]["exit_price"] == 40.0


def test_health_flags_stale_robot(engine):
    engine.state["last_cycle_at"] = "2020-01-01T00:00:00+00:00"
    h = engine.health(broker_connected=False)
    assert h["verdict"] == "attention"
    robot = next(c for c in h["checks"] if c["id"] == "robot")
    assert robot["ok"] is False
    engine.state["status"] = "stopped"
    assert engine.health()["verdict"] == "off"


def test_inverse_etf_sector_gate_is_flipped(monkeypatch):
    from app.backtest import regime
    idx = pd.date_range("2025-01-01", periods=60, freq="D", tz="UTC")
    rising = pd.Series(range(100, 160), index=idx, dtype=float)   # SOXX outperforming
    flat = pd.Series(100.0, index=idx)                            # SPY flat
    monkeypatch.setattr(regime, "_daily_closes",
                        lambda sym, index, pad_days=0: rising if sym == "SOXX" else flat)
    assert regime.sector_rs_mask("SOXL", idx).iloc[-1]
    assert not regime.sector_rs_mask("SOXS", idx).iloc[-1]


@pytest.fixture()
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("BOT_DIR", str(tmp_path))
    from app import main
    from app.config import settings
    monkeypatch.setattr(settings, "tradingview_secret", "s3cret")
    for m in main.app.user_middleware:
        if m.cls.__name__ == "ControlKeyMiddleware":
            monkeypatch.setitem(m.kwargs, "key", "k")
    main.app.middleware_stack = None  # rebuild with the patched key
    return TestClient(main.app)


def test_writes_need_control_key(client):
    assert client.post("/api/bot/stop").status_code == 401
    assert client.post("/api/bot/stop", headers={"X-Control-Key": "nope"}).status_code == 401
    assert client.post("/api/strategies/bull-put-spy/start", json={}).status_code == 401
    assert client.post("/api/bot/stop", headers={"X-Control-Key": "k"}).status_code == 200
    assert client.get("/api/tradingview/info").json()["configured"] is True


def test_webhook_checks_passphrase(client):
    body = {"passphrase": "wrong", "ticker": "SOXL", "action": "buy", "price": "20"}
    assert client.post("/api/tradingview/webhook", json=body).status_code == 401
    body["passphrase"] = "s3cret"
    r = client.post("/api/tradingview/webhook", json=body)
    assert r.status_code == 200 and r.json()["result"] in ("ignored", "rejected", "filled")
