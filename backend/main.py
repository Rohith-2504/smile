"""Entrypoint for hosts that import a top-level `main:app` (Vercel's `api` service, see /vercel.json).

The application itself lives in the `app` package (app/main.py); locally you can keep using
`python -m uvicorn app.main:app`.
"""
from app.main import app

__all__ = ["app"]
