"""Public experience APIs: site config, activities, character config + interaction events."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from ..config import settings
from ..content import activities as act
from ..security import public_cache, rate_limit
from .. import site_config
from .events import record

router = APIRouter()


def _session():
    return Field(alias="sessionId", pattern=r"^[A-Za-z0-9_-]{8,64}$")


@router.get("/api/site")
def site(request: Request, response: Response) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    public_cache(response)
    s = site_config.get_site()
    return {"greeting": s["greeting"], "intro": s["intro"], "disabledFeatures": s["disabledFeatures"], "features": site_config.FEATURES, "bunny": s["bunny"]}


@router.get("/api/activities")
def activities(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    return act.catalogue()


class ActivityEvent(BaseModel):
    session_id: str = _session()
    activity: str = Field(pattern=r"^[a-z_]{2,30}$")
    result: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_.:-]{1,40}$")


@router.post("/api/activities/start", status_code=204)
def start(body: ActivityEvent, request: Request) -> Response:
    rate_limit(request, "events", settings.api_rate_per_min)
    if body.activity in act.ACTIVITY_IDS:
        record(request, body.session_id, [("activity_started", {"activity": body.activity})])
    return Response(status_code=204)


@router.post("/api/activities/complete", status_code=204)
def complete(body: ActivityEvent, request: Request) -> Response:
    rate_limit(request, "events", settings.api_rate_per_min)
    if body.activity in act.ACTIVITY_IDS:
        props = {"activity": body.activity, **({"result": body.result} if body.result else {})}
        record(request, body.session_id, [("activity_completed", props)])
    return Response(status_code=204)


@router.get("/api/character/config")
def character_config(request: Request, response: Response) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    public_cache(response)
    return site_config.character_config()


class CharacterEvent(BaseModel):
    session_id: str = _session()
    event: Literal["animation_triggered", "expression_triggered", "outfit_selected", "accessory_toggled", "character_clicked", "camera_changed"]
    props: dict = Field(default_factory=dict)


@router.post("/api/character/events", status_code=204)
def character_event(body: CharacterEvent, request: Request) -> Response:
    rate_limit(request, "events", settings.api_rate_per_min)
    record(request, body.session_id, [(body.event, body.props)])
    return Response(status_code=204)
