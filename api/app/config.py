from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List


class Settings(BaseSettings):
    """Single source of truth for runtime config.

    IBKR Gateway is the only market-data + brokerage source. No Polygon /
    Massive / Finnhub / yfinance fallbacks — chains, bars, and quotes come
    from the gateway. ``mock_mode`` enables synthetic data when the gateway
    is unavailable (development only).
    """

    model_config = SettingsConfigDict(env_file=".env", case_sensitive=False, extra="ignore")

    # IBKR Gateway
    ib_gateway_host: str = "ib-gateway"
    ib_gateway_port: int = 4003
    ib_client_id: int = 1
    trading_mode: str = "paper"

    secret_key: str = "dev-secret-key"
    cors_origins_raw: str = Field(
        default="http://localhost:3000,http://localhost:3001",
        alias="CORS_ORIGINS",
    )

    log_level: str = "INFO"
    mock_mode: bool = True

    # Security: when True, CORS uses the cors_origins allowlist and credentials
    # are permitted. When False (development), allows all origins with no creds.
    production_mode: bool = False

    # Rate limit: max requests per client IP per ``rate_limit_window_seconds``.
    # Counts are in-process, so this is per-uvicorn-worker. For multi-worker
    # deployment use a Redis-backed limiter instead.
    rate_limit_requests: int = 120
    rate_limit_window_seconds: int = 60
    # Paths excluded from rate limiting — health/probe endpoints and the WS
    # endpoint (which handles its own subscription throttling).
    rate_limit_exempt_paths: str = "/health,/,/ws"

    # Input sanitization: hard cap on any single string field/query param. Stops
    # accidental and adversarial megabyte-string payloads from reaching pydantic.
    max_string_length: int = 10_000

    # Postgres connection for scan history + future durable state.
    database_url: str = "postgresql://trading:trading@postgres:5432/trading"

    # MinIO (S3-compatible) for asset caching — logos today, more later.
    minio_endpoint: str = "http://minio:9000"
    minio_access_key: str = "minio"
    minio_secret_key: str = "minio12345"
    minio_bucket: str = "logos"

    # Claude API for the assistant / multi-agent debate
    anthropic_api_key: str = ""
    chat_model: str = "claude-opus-4-7"

    # Shared secret that callers of /api/agent/* must send as X-Agent-Key.
    # Empty disables auth (dev only) — production deployments must set this.
    agent_api_key: str = ""

    # Shared secret every non-GET /api/* call must send as X-Control-Key
    # (the dashboard's server injects it; browsers never see it). Empty =
    # all writes refused: fail closed, since several routes place orders.
    control_api_key: str = ""

    # Passphrase TradingView alerts must carry in their JSON body (TradingView
    # can't send headers). Empty = webhook disabled.
    tradingview_secret: str = ""

    # IBKR Flex Web Service — used by the trade-history backfill endpoint to
    # pull full execution history from IBKR (the live TWS API only returns
    # same-day executions). Token + query ID are generated once in Client
    # Portal → Performance & Reports → Flex Queries. Token rotates yearly.
    ibkr_flex_token: str = ""
    ibkr_flex_query_id: str = ""
    # Delay between Flex requests in a multi-slice sweep. IBKR rate-limits
    # the Flex Web Service per token; 2s tripped 1025 ("too many failed
    # attempts"). 8s leaves plenty of headroom.
    ibkr_flex_slice_delay_sec: float = 8.0

    # IBKR Web API (api.ibkr.com) over OAuth 1.0a. When enabled, account,
    # positions, quotes, history and option chains come from here first and
    # fall back to the Gateway; the tape, depth and bot orders stay on
    # ib_async. Credentials come from Client Portal > Settings > OAuth; see
    # docs/ibkr-web-api.md for the setup.
    ibkr_web_enabled: bool = False
    ibkr_web_base_url: str = "https://api.ibkr.com/v1/api"
    ibkr_web_consumer_key: str = ""
    ibkr_web_access_token: str = ""
    ibkr_web_access_token_secret: str = ""
    ibkr_web_dh_prime: str = ""
    ibkr_web_signature_key_fp: str = ""
    ibkr_web_encryption_key_fp: str = ""
    ibkr_web_realm: str = "limited_poa"
    # Pin the account when the login owns several; empty picks the first.
    ibkr_web_account_id: str = ""
    # Chain discovery probes this many expiry months, and a chain for one
    # expiry covers this many strikes either side of spot.
    ibkr_web_chain_months: int = 6
    ibkr_web_chain_window: int = 12

    @property
    def cors_origins(self) -> List[str]:
        return [s.strip() for s in self.cors_origins_raw.split(",") if s.strip()]


settings = Settings()
