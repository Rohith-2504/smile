"""Serves the built visitor website (frontend/apps/smile/dist) from the API process, so production is one origin:
the site at /, the API at /api, the owner dashboard at /me.

- Hashed build assets (/assets/*) are cached for a year; index.html is always revalidated.
- Client-side routes (/mave/chat, /thoughts …) get index.html. Missing *files* (anything with an extension, e.g. a
  character model that isn't deployed) get a real 404, so the site can tell that a feature's asset is absent.
- Unknown /api paths keep returning JSON 404s.
"""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response

CSP = (
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com; worker-src 'self' blob:; "
    "object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)


def mount_website(app: FastAPI, root: Path) -> bool:
    if not (root / "index.html").is_file():
        return False
    root = root.resolve()
    index = root / "index.html"

    def page() -> Response:
        r = FileResponse(index, media_type="text/html")
        r.headers["Cache-Control"] = "no-cache"
        r.headers["Content-Security-Policy"] = CSP
        return r

    @app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
    def home() -> Response:
        return page()

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def files(path: str, request: Request) -> Response:
        if path.startswith(("api/", "me/")) or path in ("api", "me"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        target = (root / path).resolve()
        if root in target.parents and target.is_file():
            r = FileResponse(target)
            r.headers["Cache-Control"] = "public, max-age=31536000, immutable" if path.startswith("assets/") and "/character/" not in path else "public, max-age=3600"
            return r
        if "." in path.rsplit("/", 1)[-1]:
            return JSONResponse({"detail": "Not Found"}, status_code=404)  # a missing file, not a page
        return page()

    return True
