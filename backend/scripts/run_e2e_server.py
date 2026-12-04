"""Isolated real FastAPI + built @smile/web + built @smile/me server for Playwright E2E tests."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB_FILE = ROOT / ".pytest_cache" / "e2e_smile.db"
DB_FILE.parent.mkdir(parents=True, exist_ok=True)
if DB_FILE.exists():
    DB_FILE.unlink()

for _k in ("SMILE_ADMIN_PASSWORD_HASH", "SMILE_DATABASE_URL", "DATABASE_URL", "POSTGRES_URL", "VERCEL"):
    os.environ.pop(_k, None)

os.environ["SMILE_SKIP_DOTENV"] = "1"
os.environ["SMILE_DB_PATH"] = str(DB_FILE)
os.environ["SMILE_AI_PROVIDER"] = "offline"
os.environ["SMILE_ADMIN_PASSWORD"] = "smile-e2e-owner-pw"
os.environ["SMILE_ADMIN_IP_GATE"] = "0"
os.environ["SMILE_COOKIE_SECURE"] = "0"
os.environ["SMILE_ADMIN_ORIGINS"] = "http://127.0.0.1:8010,http://localhost:8010"
os.environ["SMILE_ALLOWED_ORIGINS"] = "http://127.0.0.1:8010,http://localhost:8010"
os.environ["SMILE_CHAT_RATE_PER_MIN"] = "120"
os.environ["SMILE_API_RATE_PER_MIN"] = "600"

sys.path.insert(0, str(ROOT))

import uvicorn  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="127.0.0.1", port=8010, log_level="warning")
