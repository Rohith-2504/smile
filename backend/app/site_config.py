"""Owner-managed, public site settings (greeting, what's switched on) and the character asset manifest.

The manifest is honest by construction: every outfit / accessory / prop the specs ask for is listed, with `status`:
  "ready"      — a real 3D asset exists and works
  "simple"     — works, but is a simple built-in model (geometry made in code), not a detailed asset
  "planned"    — not made yet; the website shows it as "coming later" and never pretends it works
"""
from __future__ import annotations

import json

from . import db

SITE_DEFAULTS: dict[str, str] = {
    "greeting": "Heyyy, you made it! ♡",
    "intro": "Nothing important to figure out here. Just a little place for a few smiles, random moments, and unexpected happiness.",
    "disabled_clips": "[]",      # animation ids hidden from visitors
    "disabled_items": "[]",      # outfit / accessory / prop ids hidden from visitors
    "disabled_features": "[]",   # e.g. "games", "music", "thoughts", "chat"
    "bunny": "{}",               # Mini Bunny character settings (see BUNNY_DEFAULTS)
}

# Mini Bunny's behaviour, set by the owner in /me -> Bunny Character Controls. Ranges are enforced here and again in
# the browser (normalizeBunnySettings), so a bad value can never reach the 3D character.
BUNNY_DEFAULTS: dict = {
    "transitionSpeed": 1.0,
    "idleFrequency": 1.0,
    "intensity": 1.0,
    "chatReactions": True,
    "touchReactions": True,
    "musicReactions": True,
    "effects": True,
}
BUNNY_RANGES: dict[str, tuple[float, float]] = {"transitionSpeed": (0.5, 2.0), "idleFrequency": (0.0, 2.0), "intensity": (0.3, 1.3)}


def clean_bunny(raw: object) -> dict:
    """Any value -> complete, valid bunny settings (unknown keys dropped, numbers clamped, bad types -> default)."""
    src = raw if isinstance(raw, dict) else {}
    out = dict(BUNNY_DEFAULTS)
    for key, default in BUNNY_DEFAULTS.items():
        v = src.get(key)
        if isinstance(default, bool):
            if isinstance(v, bool):
                out[key] = v
        elif isinstance(v, (int, float)) and not isinstance(v, bool) and v == v:
            lo, hi = BUNNY_RANGES[key]
            out[key] = round(min(hi, max(lo, float(v))), 3)
    return out
FEATURES = ["character", "chat", "thoughts", "moments", "games", "surprises", "music", "wardrobe", "reminders"]


def get_site() -> dict:
    s = dict(SITE_DEFAULTS)
    for r in db.q("SELECT key, value FROM settings WHERE key LIKE 'site.%'"):
        s[r["key"][5:]] = r["value"]
    return {
        "greeting": s["greeting"],
        "intro": s["intro"],
        "disabledClips": json.loads(s["disabled_clips"]),
        "disabledItems": json.loads(s["disabled_items"]),
        "disabledFeatures": json.loads(s["disabled_features"]),
        "bunny": clean_bunny(_json(s["bunny"])),
    }


def _json(raw: str) -> object:
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return {}


def set_site(key: str, value: str) -> None:
    if key not in SITE_DEFAULTS:
        raise KeyError(key)
    db.x(
        "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (f"site.{key}", value, db.now()),
    )


OUTFITS = [
    ("signature", "Signature casual", "Fitted cotton overshirt, light-wash jeans, white canvas sneakers", "ready"),
    ("everyday_casual", "Everyday casual", "Soft sage/chambray button-up paired with clean denim", "ready"),
    ("smart_casual", "Smart casual", "Crisp ivory oxford shirt with deep slate jeans", "ready"),
    ("college", "College outfit", "Micro-check shirt layered casually with sneakers", "ready"),
    ("office", "Office outfit", "Tailored light-blue oxford & dark indigo trousers", "ready"),
    ("travel", "Travel outfit", "Earth-tone sandstone shirt with rugged washed trousers", "ready"),
    ("winter", "Winter layers (scarf)", "Warm espresso knit weave & wool scarf accessory (coat mesh planned)", "ready"),
    ("formal", "Formal crisp shirt", "Pure ivory dress shirt & obsidian trousers (blazer mesh planned)", "ready"),
    ("streetwear", "Streetwear", "Requires dedicated oversized hoodie/streetwear 3D garment mesh", "planned"),
    ("traditional_indian", "Traditional Indian", "Requires dedicated kurta & pyjama 3D garment mesh", "planned"),
    ("festive", "Festive", "Requires dedicated embroidered bandhgala/kurta 3D garment mesh", "planned"),
    ("sporty", "Sporty", "Requires dedicated athletic jersey & track 3D garment mesh", "planned"),
    ("homewear", "Relaxed homewear", "Requires dedicated crewneck tee & loungewear 3D garment mesh", "planned"),
    ("vacation", "Vacation", "Requires dedicated camp-collar resort shirt & shorts 3D mesh", "planned"),
]
ACCESSORIES = [
    ("acc_glasses", "Signature glasses", "ready"),
    ("acc_watch", "Wristwatch", "simple"),
    ("acc_scarf", "Scarf", "simple"),
    ("acc_headphones", "Headphones", "ready"),
    ("acc_backpack", "Backpack", "simple"),
    ("acc_earbuds", "Earbuds", "simple"),
    ("acc_helmet", "Motorcycle helmet", "planned"),
]
PROPS = [
    ("prop_phone", "Smartphone", "simple"),
    ("prop_laptop", "Laptop", "ready"),
    ("prop_guitar", "Guitar", "simple"),
    ("prop_microphone", "Microphone", "simple"),
    ("prop_coffee_cup", "Coffee cup", "simple"),
    ("prop_book", "Book", "simple"),
    ("prop_pillow", "Pillow", "planned"),
    ("prop_map", "Map", "simple"),
    ("prop_seat", "Armchair", "ready"),
]
BIKE = {
    "id": "prop_bike",
    "label": "Motorcycle",
    "status": "planned",
    "note": "No motorcycle model is in the project right now (it was removed earlier). Add a bike GLB and it can appear beside "
            "Maverick — only when chosen, never automatically. Riding needs a model whose seat and handlebars line up with "
            "Maverick's skeleton; until then there is no fake riding animation.",
}


def character_config() -> dict:
    site = get_site()
    hidden = set(site["disabledItems"])
    item = lambda i, label, status, kind: {"id": i, "label": label, "status": status, "kind": kind, "enabled": i not in hidden}  # noqa: E731
    return {
        "outfits": [dict(item(i, label, status, "outfit"), description=d) for i, label, d, status in OUTFITS],
        "accessories": [item(i, label, status, "accessory") for i, label, status in ACCESSORIES],
        "props": [item(i, label, status, "prop") for i, label, status in PROPS],
        "bike": dict(BIKE, enabled="prop_bike" not in hidden),
        "disabledClips": site["disabledClips"],
        "statusLegend": {
            "ready": "Works with a real 3D asset",
            "simple": "Works, using a simple built-in model",
            "planned": "Not made yet — coming later",
        },
    }
