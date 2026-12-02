"""Runtime configuration — everything comes from environment variables (see .env.example). No secrets in code."""
from __future__ import annotations

import ipaddress
import os
from dataclasses import dataclass, field
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    return default if v is None else v.strip().lower() in ("1", "true", "yes", "on")


def _list(name: str, default: str = "") -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    version: str = "0.1.0"
    db_path: Path = field(default_factory=lambda: Path(os.environ.get("SMILE_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "smile.db")))
    # "offline" (default: free, local, rule-based and clearly labelled) or "claude" (server-side Anthropic API)
    ai_provider: str = field(default_factory=lambda: os.environ.get("SMILE_AI_PROVIDER", "offline").strip().lower())
    claude_model: str = field(default_factory=lambda: os.environ.get("SMILE_CLAUDE_MODEL", "claude-opus-5-5"))
    claude_effort: str = field(default_factory=lambda: os.environ.get("SMILE_CLAUDE_EFFORT", "low"))
    allowed_origins: list[str] = field(default_factory=lambda: _list("SMILE_ALLOWED_ORIGINS", "http://localhost:5174,http://127.0.0.1:5174"))
    # Only these direct peers may set X-Forwarded-For (e.g. your reverse proxy). Empty = trust no header.
    trusted_proxies: list[str] = field(default_factory=lambda: _list("SMILE_TRUSTED_PROXIES", ""))
    cookie_secure: bool = field(default_factory=lambda: _bool("SMILE_COOKIE_SECURE", False))
    # requests per minute, per client
    chat_rate_per_min: int = field(default_factory=lambda: int(os.environ.get("SMILE_CHAT_RATE_PER_MIN", "20")))
    api_rate_per_min: int = field(default_factory=lambda: int(os.environ.get("SMILE_API_RATE_PER_MIN", "120")))
    # analytics events older than this are deleted (days)
    event_retention_days: int = field(default_factory=lambda: int(os.environ.get("SMILE_EVENT_RETENTION_DAYS", "90")))
    # owner dashboard (/me): browser origins allowed to make state-changing admin requests
    admin_origins: list[str] = field(
        default_factory=lambda: _list(
            "SMILE_ADMIN_ORIGINS", "http://localhost:5175,http://127.0.0.1:5175,http://localhost:8000,http://127.0.0.1:8000"
        )
    )
    # built dashboard served at /me behind the IP gate (frontend/apps/me/dist)
    admin_static_dir: Path = field(
        default_factory=lambda: Path(os.environ.get("SMILE_ADMIN_STATIC", Path(__file__).resolve().parents[2] / "frontend" / "apps" / "me" / "dist"))
    )
    # built visitor website (frontend/apps/smile/dist), served at / when present — one origin for site, API and /me
    web_static_dir: Path = field(
        default_factory=lambda: Path(os.environ.get("SMILE_WEB_STATIC", Path(__file__).resolve().parents[2] / "frontend" / "apps" / "smile" / "dist"))
    )
    # cost estimate only (USD per million tokens) — set to your provider's current prices
    price_in_per_mtok: float = field(default_factory=lambda: float(os.environ.get("SMILE_PRICE_IN_PER_MTOK", "4.00")))
    price_out_per_mtok: float = field(default_factory=lambda: float(os.environ.get("SMILE_PRICE_OUT_PER_MTOK", "20.00")))

    def proxy_networks(self) -> list[ipaddress._BaseNetwork]:
        nets = []
        for p in self.trusted_proxies:
            try:
                nets.append(ipaddress.ip_network(p, strict=False))
            except ValueError:
                continue
        return nets


settings = Settings()
