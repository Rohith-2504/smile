"""Runtime configuration — everything comes from environment variables (see .env.example). No secrets in code."""
from __future__ import annotations

import ipaddress
import os
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv() -> None:
    """Load backend/.env if present (skipped under pytest so tests run isolated)."""
    if os.environ.get("PYTEST_CURRENT_TEST") or "pytest" in sys.modules or os.environ.get("SMILE_SKIP_DOTENV"):
        return  # tests and the browser tests run isolated from the developer's .env
    env_file = Path(__file__).resolve().parents[1] / ".env"
    if not env_file.is_file():
        return
    override = not os.environ.get("VERCEL")
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if override:
            os.environ[k.strip()] = v.strip()
        else:
            os.environ.setdefault(k.strip(), v.strip())


_load_dotenv()


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    return default if v is None else v.strip().lower() in ("1", "true", "yes", "on")


def _list(name: str, default: str = "") -> list[str]:
    return [x.strip() for x in os.environ.get(name, default).split(",") if x.strip()]


def on_vercel() -> bool:
    """Vercel sets VERCEL=1 in builds and functions."""
    return os.environ.get("VERCEL") == "1"


def _platform_origins() -> list[str]:
    """This deployment's own https origins on Vercel (production domain, branch URL, deployment URL)."""
    if not on_vercel():
        return []
    hosts = [os.environ.get(k, "") for k in ("VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_BRANCH_URL", "VERCEL_URL")]
    origins = [f"https://{h}" for h in hosts if h]
    if "https://smile-bangaram.vercel.app" not in origins:
        origins.append("https://smile-bangaram.vercel.app")
    return origins


def _price(name: str, claude_default: str) -> float:
    if os.environ.get(name):
        return float(os.environ[name])
    return 0.0 if os.environ.get("SMILE_AI_PROVIDER", "").strip().lower() == "gemini" else float(claude_default)


def _database_url() -> str:
    """PostgreSQL connection URL (e.g. Supabase). Empty = use the local SQLite file."""
    for k in ("SMILE_DATABASE_URL", "DATABASE_URL", "POSTGRES_URL"):
        if os.environ.get(k, "").strip():
            return os.environ[k].strip()
    return ""


def _default_db() -> Path:
    if os.environ.get("SMILE_DB_PATH"):
        return Path(os.environ["SMILE_DB_PATH"])
    if on_vercel():
        # the deployed bundle is read-only; only the temp folder is writable (and it is NOT persistent)
        return Path(tempfile.gettempdir()) / "smile.db"
    return Path(__file__).resolve().parent.parent / "data" / "smile.db"


@dataclass(frozen=True)
class Settings:
    version: str = "0.1.0"
    db_path: Path = field(default_factory=_default_db)
    # PostgreSQL (e.g. Supabase's "Transaction pooler" connection string). When set, it's used instead of db_path.
    database_url: str = field(default_factory=_database_url, repr=False)
    # "offline" (default: free, local, rule-based and clearly labelled), "claude" (server-side Anthropic API)
    # or "gemini" (server-side Google Gemini API — has a free tier)
    ai_provider: str = field(default_factory=lambda: os.environ.get("SMILE_AI_PROVIDER", "offline").strip().lower())
    claude_model: str = field(default_factory=lambda: os.environ.get("SMILE_CLAUDE_MODEL", "claude-opus-5-5"))
    claude_effort: str = field(default_factory=lambda: os.environ.get("SMILE_CLAUDE_EFFORT", "low"))
    # "auto" = ask Google which models the key can use and take the newest standard Flash model;
    # or an exact model id to pin one (if Google ever reports it missing, "auto" is used instead)
    gemini_model: str = field(
        default_factory=lambda: (os.environ.get("SMILE_GEMINI_MODEL") or os.environ.get("GEMINI_MODEL") or "auto").strip() or "auto"
    )
    gemini_temperature: float = field(
        default_factory=lambda: float(os.environ.get("SMILE_GEMINI_TEMPERATURE") or os.environ.get("GEMINI_TEMPERATURE") or "0.8")
    )
    gemini_max_output_tokens: int = field(
        default_factory=lambda: int(os.environ.get("SMILE_GEMINI_MAX_OUTPUT_TOKENS") or os.environ.get("GEMINI_MAX_OUTPUT_TOKENS") or "1200")
    )
    allowed_origins: list[str] = field(
        default_factory=lambda: _list("SMILE_ALLOWED_ORIGINS", "http://localhost:5174,http://127.0.0.1:5174") + _platform_origins()
    )
    # Only these direct peers may set X-Forwarded-For (e.g. your reverse proxy). Empty = trust no header.
    trusted_proxies: list[str] = field(default_factory=lambda: _list("SMILE_TRUSTED_PROXIES", ""))
    cookie_secure: bool = field(default_factory=lambda: _bool("SMILE_COOKIE_SECURE", on_vercel()))
    # A request header that carries the real client IP and that the hosting platform always overwrites (so a visitor
    # can't fake it). Vercel overwrites x-vercel-forwarded-for / x-forwarded-for, so it is used automatically there.
    # Leave empty elsewhere: then X-Forwarded-For is trusted only from SMILE_TRUSTED_PROXIES.
    client_ip_header: str = field(
        default_factory=lambda: os.environ.get("SMILE_CLIENT_IP_HEADER", "x-vercel-forwarded-for" if on_vercel() else "").strip().lower()
    )
    # requests per minute, per client
    chat_rate_per_min: int = field(default_factory=lambda: int(os.environ.get("SMILE_CHAT_RATE_PER_MIN", "20")))
    api_rate_per_min: int = field(default_factory=lambda: int(os.environ.get("SMILE_API_RATE_PER_MIN", "120")))
    # YouTube Data API v3 key for Music Corner's song search (server-side only; never sent to the browser).
    youtube_api_key: str = field(default_factory=lambda: os.environ.get("YOUTUBE_API_KEY", "").strip(), repr=False)
    youtube_search_per_min: int = field(default_factory=lambda: int(os.environ.get("SMILE_YOUTUBE_SEARCH_PER_MIN", "12")))
    # analytics events older than this are deleted (days)
    event_retention_days: int = field(default_factory=lambda: int(os.environ.get("SMILE_EVENT_RETENTION_DAYS", "90")))
    # owner dashboard (/me): only allow-listed networks may reach it (off by default: password sign-in from anywhere)
    admin_ip_gate: bool = field(default_factory=lambda: _bool("SMILE_ADMIN_IP_GATE", False))
    # owner dashboard (/me): browser origins allowed to make state-changing admin requests
    admin_origins: list[str] = field(
        default_factory=lambda: _list(
            "SMILE_ADMIN_ORIGINS", "http://localhost:5175,http://127.0.0.1:5175,http://localhost:8000,http://127.0.0.1:8000"
        )
        + _platform_origins()
    )
    # built dashboard served at /me behind the IP gate (frontend/apps/me/dist)
    admin_static_dir: Path = field(
        default_factory=lambda: Path(os.environ.get("SMILE_ADMIN_STATIC", Path(__file__).resolve().parents[2] / "frontend" / "apps" / "me" / "dist"))
    )
    # built visitor website (frontend/apps/smile/dist), served at / when present — one origin for site, API and /me
    web_static_dir: Path = field(
        default_factory=lambda: Path(os.environ.get("SMILE_WEB_STATIC", Path(__file__).resolve().parents[2] / "frontend" / "apps" / "smile" / "dist"))
    )
    # cost estimate only (USD per million tokens) — set to your provider's current prices.
    # Gemini defaults to 0 (its free tier); set real prices if you turn on billing.
    price_in_per_mtok: float = field(default_factory=lambda: _price("SMILE_PRICE_IN_PER_MTOK", "4.00"))
    price_out_per_mtok: float = field(default_factory=lambda: _price("SMILE_PRICE_OUT_PER_MTOK", "20.00"))

    @property
    def ai_model(self) -> str | None:
        """The model the chat uses, for the owner dashboard (None when offline)."""
        return {"claude": self.claude_model, "gemini": self.gemini_model}.get(self.ai_provider)

    def proxy_networks(self) -> list[ipaddress._BaseNetwork]:
        nets = []
        for p in self.trusted_proxies:
            try:
                nets.append(ipaddress.ip_network(p, strict=False))
            except ValueError:
                continue
        return nets


settings = Settings()
