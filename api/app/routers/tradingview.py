"""
TradingView alerts -> paper bot.

POST /api/tradingview/webhook   TradingView alert webhook (JSON body, passphrase inside)
GET  /api/tradingview/info      is it configured + the alert message to paste

TradingView can't send custom headers, so the shared secret rides in the body
and is compared in constant time. Fails closed when TRADINGVIEW_SECRET is unset.
Webhook URLs must be public on port 80/443 and need a paid TradingView plan.
"""
from __future__ import annotations

import hmac
import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError

from ..bot.runner import bot_engine
from ..config import settings

router = APIRouter(prefix="/api/tradingview", tags=["tradingview"])

TEMPLATE = json.dumps({
    "passphrase": "PASSPHRASE",
    "ticker": "{{ticker}}",
    "action": "{{strategy.order.action}}",
    "price": "{{close}}",
    "note": "{{strategy.order.comment}}",
}, indent=2)


class Alert(BaseModel):
    passphrase: str = Field(max_length=256)
    ticker: str = Field(min_length=1, max_length=32)
    action: str = Field(min_length=1, max_length=16)   # buy | sell | exit
    price: Optional[float] = None
    note: str = Field("", max_length=200)


@router.post("/webhook")
async def webhook(request: Request) -> Dict[str, Any]:
    if not settings.tradingview_secret:
        raise HTTPException(status_code=503, detail="TradingView alerts are not configured")
    raw = await request.body()
    if len(raw) > 4096:
        raise HTTPException(status_code=413, detail="alert too large")
    try:
        data = json.loads(raw)
        # TradingView fills {{close}} as a bare number or, quoted, a string
        if isinstance(data.get("price"), str):
            data["price"] = float(data["price"]) if data["price"].strip() else None
        alert = Alert.model_validate(data)
    except (ValueError, AttributeError, ValidationError) as e:
        raise HTTPException(status_code=400, detail=f"bad alert body: {e}") from e
    if not hmac.compare_digest(alert.passphrase.encode(), settings.tradingview_secret.encode()):
        raise HTTPException(status_code=401, detail="wrong passphrase")
    return bot_engine.on_alert(alert.ticker, alert.action, alert.price, alert.note)


@router.get("/info")
def info() -> Dict[str, Any]:
    return {
        "configured": bool(settings.tradingview_secret),
        "webhook_path": "/api/tradingview/webhook",
        "template": TEMPLATE,
    }
