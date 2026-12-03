"""Structured studio & character customization collections:
outfits (110), accessories (105), expressions_moods (110), character_actions (110), environments_themes (110).
Every entry maps to real Maverick 3D rig states, textures/tints, accessories, clips, moods, or scenes.
"""
from __future__ import annotations


def _item(col: str, idx: int, title: str, cat: str, body: str, tags: str = "", mood: str = "happy", diff: str = "light", meta: dict | None = None) -> dict:
    return {
        "id": f"{col}-{idx:03d}",
        "collection": col,
        "title": title,
        "category": cat,
        "body": body,
        "tags": tags,
        "mood": mood,
        "difficulty": diff,
        "meta": meta or {},
        "sort_order": idx,
    }


# ------------------------------------------------------------------ 13. OUTFITS & CLOTHING COMBINATIONS (110)
_OUTFIT_BASES = ["signature", "jacket", "casual", "hoodie", "festive"]
_OUTFIT_PALETTES = [
    ("Cream Linen & Warm Indigo", "#f2ece1", "#3e5370", "#f8f4ed", "signature", "clean"),
    ("Peach Dusk & Raw Denim", "#f0c8b0", "#354962", "#fff9f4", "casual", "warm"),
    ("Sage Meadow & Soft Slate", "#c7d8c6", "#46515c", "#f3efe6", "jacket", "calm"),
    ("Lavender Fog & Midnight Jeans", "#d7cfe8", "#2d3748", "#f7f4fb", "hoodie", "cozy"),
    ("Warm Terracotta & Charcoal", "#d89c80", "#3a3538", "#f5ede4", "festive", "bold"),
    ("Ivory Collar & Sky Wash", "#fbf7ef", "#5d7fa3", "#ffffff", "signature", "crisp"),
    ("Sandstone Overshirt & Moss", "#decbb0", "#455346", "#f2ebe0", "jacket", "earthy"),
    ("Blush Mist & Washed Pewter", "#ecd2d5", "#51555e", "#fbf6f6", "casual", "soft"),
    ("Espresso Knit & Oatmeal", "#7a5e4d", "#a89b8d", "#f6efe8", "hoodie", "cozy"),
    ("Saffron Glow & Clean Denim", "#ebd195", "#3f5573", "#fcfaf2", "festive", "bright"),
    ("Cloud White & Pebble Grey", "#f4f2ee", "#6d7178", "#faf8f4", "signature", "minimal"),
]
_OUTFIT_TITLES = [
    "Morning Cafe Press", "Rainy Balcony Fit", "Sunday Bookstore", "Golden Hour Stroll", "Cozy Study Kit",
    "Garden Breeze Linen", "Twilight Guitar Look", "Fresh Start Crisp", "Weekend Errand Blend", "Lantern Loungewear",
]

OUTFITS = []
for idx in range(1, 111):
    pal = _OUTFIT_PALETTES[(idx - 1) % len(_OUTFIT_PALETTES)]
    p_name, shirt, jeans, shoes, base_id, cat = pal
    style_title = _OUTFIT_TITLES[((idx - 1) // len(_OUTFIT_PALETTES)) % len(_OUTFIT_TITLES)]
    acc_choice = ["none", "glasses", "watches", "headphones", "coffee", "book", "camera"][idx % 7]
    mood_choice = ["calm", "happy", "goofy", "caring", "thinking", "chill"][idx % 6]
    title = f"{style_title}: {p_name}" if idx <= len(_OUTFIT_PALETTES) * len(_OUTFIT_TITLES) else f"{style_title} #{idx}"
    body = f"Styled {base_id.title()} silhouette pairing {p_name.lower()} tones with {acc_choice if acc_choice != 'none' else 'clean bare'} trim."
    OUTFITS.append(
        _item(
            "outfits",
            idx,
            title,
            cat,
            body,
            tags=f"outfit,{base_id},{cat}",
            mood=mood_choice,
            meta={
                "outfitId": base_id,
                "acc": acc_choice,
                "mood": mood_choice,
                "shirtTint": shirt,
                "jeansTint": jeans,
                "shoesTint": shoes,
            },
        )
    )


# ------------------------------------------------------------------ 14. ACCESSORIES (105)
_REAL_ACCESSORIES = [
    ("glasses", "optics", "Tortoiseshell Thinker Glasses", "Warm scholar frames tailored for reading thoughts & puzzling mysteries.", "thinking"),
    ("headphones", "audio", "Velvet Lofi Headphones", "Soft ear-cups for unhurried vinyl sessions in Music Corner.", "calm"),
    ("watches", "everyday", "Slim Brass Wristwatch", "Tactile vintage timepiece catching gentle afternoon lamplight.", "chill"),
    ("coffee", "cafe", "Steaming Espresso Mug", "Warm stoneware cup held effortlessly during cozy cafe chatter.", "happy"),
    ("book", "reading", "Cloth-Bound Field Journal", "Ivory ribbon notebook tucked neatly beside your morning companion.", "thoughtful"),
    ("camera", "creative", "Rangefinder Film Camera", "Vintage silver-and-tan snapshot companion for bright skies.", "curious"),
    ("guitar", "music", "Warm Spruce Acoustic", "Rich open chords waiting right on standby for Twilight sway mode.", "excited"),
    ("speaker", "audio", "Retro Ivory Speaker", "Warm matte countertop box pulsing gently with ambient lo-fi tracks.", "happy"),
    ("lamp", "cozy", "Soft Amber Desk Lamp", "Gentle peach-glowing shade anchoring evening study corners.", "caring"),
    ("cap", "outdoor", "Sun-Washed Canvas Cap", "Relaxed weekend shade paired cleanly with garden walks.", "playful"),
    ("none", "minimal", "Zero-Clutter Clean Slate", "Strip back extra props cleanly to appreciate posture and silhouette.", "calm"),
]
_ACC_EDITIONS = ["Classic", "Amber", "Sage", "Monsoon", "Twilight", "Sunlit", "Midnight", "Artisan", "Traveler", "Studio"]

ACCESSORIES = []
for idx in range(1, 106):
    acc_key, cat, base_title, body, mood = _REAL_ACCESSORIES[(idx - 1) % len(_REAL_ACCESSORIES)]
    round_i = (idx - 1) // len(_REAL_ACCESSORIES)
    ed = _ACC_EDITIONS[round_i % len(_ACC_EDITIONS)]
    title = base_title if round_i == 0 else f"{ed} Edition · {base_title}"
    body = body if round_i == 0 else f"[{ed} curation] {body}"
    ACCESSORIES.append(_item("accessories", idx, title, cat, body, tags=f"accessory,{acc_key},{cat}", mood=mood, meta={"acc": acc_key, "mood": mood}))


# ------------------------------------------------------------------ 15. EXPRESSIONS & MOODS (110)
_EXPR_MODES = [
    ("happy", "bright", "Warm Morning Smile", "Soft relaxed cheeks and bright sunlit eyes ready for light company.", "wave"),
    ("calm", "serene", "Unbothered Monsoon Stillness", "Unclenched shoulders, measured breathing, zero nervous fidgeting.", "head_nod"),
    ("goofy", "playful", "Full Silliest Grin", "Eyebrows popped cheerfully up with zero dignified restraint.", "dance_silly"),
    ("caring", "warm", "Gentle Listening Gaze", "Soft compassionate head tilt tuned completely to how your day went.", "thumbs_up"),
    ("mischievous", "playful", "Dry Secret Smirk", "Half-cocked brow signaling an incoming cheeky joke or riddle.", "laugh_soft"),
    ("thinking", "curious", "Puzzle Solver Chin Tilt", "Concentrated focus weighing three clues at a gentle detective pace.", "think_chin"),
    ("excited", "bright", "Small-Win Celebration", "Bright posture lift cheering loud inside for good sudden news.", "jump_joy"),
    ("sleepy", "cozy", "Cozy Late-Night Blink", "Warm slow lids drifting softly toward early-bedroom lamplight.", "shrug"),
    ("dramatic", "playful", "Theatrical Stage Shock", "Expressive storybook astonishment reserved exclusively for spilled chai.", "clap"),
    ("neutral", "serene", "Grounded Resting Poise", "Natural balanced stance with soft organic weight shift.", "wave"),
]
_EXPR_FLAVORS = ["Sunday", "Cafe", "Rainy-Window", "Golden-Hour", "Chai-Break", "Starlight", "Breezy", "Twilight", "Quiet", "Gentle", "Playful"]

EXPRESSIONS_MOODS = []
for idx in range(1, 111):
    mood_key, cat, base_title, body, clip = _EXPR_MODES[(idx - 1) % len(_EXPR_MODES)]
    round_i = (idx - 1) // len(_EXPR_MODES)
    flav = _EXPR_FLAVORS[round_i % len(_EXPR_FLAVORS)]
    title = base_title if round_i == 0 else f"{flav} {base_title}"
    EXPRESSIONS_MOODS.append(_item("expressions_moods", idx, title, cat, body, tags=f"expression,{mood_key},{cat}", mood=mood_key, meta={"mood": mood_key, "clip": clip}))


# ------------------------------------------------------------------ 16. CHARACTER ACTIONS (110)
_ACTION_CLIPS = [
    ("wave", "greeting", "happy", "Friendly Welcome Wave", "Easy natural elbow arc welcoming you back across the room."),
    ("dance_bounce", "dance", "excited", "Lighthearted Bounce Step", "Clean upbeat knees-and-shoulders bounce lifting sluggish air."),
    ("dance_groove", "dance", "happy", "Smooth Pocket Groove", "Laid-back shoulder sway tuned tightly to twilight instrumentals."),
    ("dance_silly", "dance", "goofy", "Zero-Shame Goofball Shake", "Cheerfully dramatic goofy wiggle guaranteed to crack blank faces."),
    ("sing_sway", "music", "calm", "Quiet Vocalist Sway", "Unhurried slow torso rhythm drifting peacefully beside lyrics."),
    ("clap", "celebrate", "happy", "Warm Encouragement Claps", "Bright crisp applause celebrating every modest personal checkoff."),
    ("thumbs_up", "react", "happy", "Crisp Approval Thumb", "Relaxed confident gesture backing whatever good plan you picked."),
    ("point_forward", "react", "curious", "Curious Look-There Point", "Playful deliberate cue nudging attention right toward a new clue."),
    ("head_nod", "listen", "calm", "Empathetic Patient Nod", "Calm gentle reassurance while listening quietly to longer stories."),
    ("think_chin", "think", "thinking", "Detective Chin Ponder", "Thoughtful slow lean-back weighing tricky quiz hints."),
    ("shrug", "react", "playful", "Easy-Going Shrug", "Soft palms-up smile saying 'honestly, who keeps track of Mondays anyway?'"),
    ("laugh_soft", "react", "happy", "Natural Soft Chuckle", "Warm quiet laugh with loose shoulders—zero stiff robot loops."),
    ("bow", "celebrate", "playful", "Mock Royal Curtain Bow", "Sweeping playful stage bow after crisp comedy punchlines."),
    ("jump_joy", "celebrate", "excited", "Confetti Mini Leap", "Bouncy celebratory hop celebrating huge puzzle victories."),
    ("peek", "playful", "curious", "Playful Curiosity Peek", "Gentle shy head-lean checking whether you brought good snacks."),
]
_ACT_TIMES = ["Morning", "Noon", "Tea-Hour", "Dusk", "Night", "Monsoon", "Sunny", "Weekend"]

CHARACTER_ACTIONS = []
for idx in range(1, 111):
    clip, cat, mood, base_title, body = _ACTION_CLIPS[(idx - 1) % len(_ACTION_CLIPS)]
    round_i = (idx - 1) // len(_ACTION_CLIPS)
    tm = _ACT_TIMES[round_i % len(_ACT_TIMES)]
    title = base_title if round_i == 0 else f"{tm} · {base_title}"
    CHARACTER_ACTIONS.append(_item("character_actions", idx, title, cat, body, tags=f"action,{clip},{cat}", mood=mood, meta={"clip": clip, "mood": mood}))


# ------------------------------------------------------------------ 17. ENVIRONMENT VARIATIONS & THEMES (110)
_ENV_PRESETS = [
    ("room", "Warm Living Room · Sunlit Morning", "Soft cream curtains, oak sideboard textures, and natural morning shadow lines.", "calm"),
    ("room", "Warm Living Room · Amber Lamp Dusk", "Cozy golden table lamp glow washing softly across warm sofa linen.", "caring"),
    ("cafe", "Corner Cafe · Fresh Morning Roast", "Rich walnut espresso counter, clean cream tabletops, and peaceful brass pendant pools.", "happy"),
    ("cafe", "Corner Cafe · Twilight Jazz Corner", "Velvet booth calm paired softly with warm coffee aroma.", "chill"),
    ("garden", "Green Garden · Crisp Meadow Breeze", "Restrained swaying emerald blades under bright clean sunlit skies.", "calm"),
    ("garden", "Green Garden · Afternoon Botanics", "Earthy timber paths beside quiet blooming clover patches.", "inspired"),
    ("rainy", "Rainy Garden · Soft Monsoon Drizzle", "Gentle silver drizzle drifting steadily outside green garden paths.", "thoughtful"),
    ("rainy", "Rainy Garden · Cool Monsoon Porch", "Soft rain mist across slate pebbles inviting slow ginger tea.", "tired"),
]
_ENV_NOTES = [
    "Slow down three notches and enjoy steady light.",
    "Pairs naturally with acoustic ambience in Music Corner.",
    "Built with soft low-motion realism so focus stays effortlessly clear.",
    "Ideal backdrop when unwinding after noisy busy tabs.",
    "Matches warm peach, cream, and sage accents seamlessly.",
]

ENVIRONMENTS_THEMES = []
for idx in range(1, 111):
    env_key, base_title, base_body, mood = _ENV_PRESETS[(idx - 1) % len(_ENV_PRESETS)]
    round_i = (idx - 1) // len(_ENV_PRESETS)
    note = _ENV_NOTES[idx % len(_ENV_NOTES)]
    title = base_title if round_i == 0 else f"{base_title} (Palette {round_i + 1})"
    body = f"{base_body} {note}"
    ENVIRONMENTS_THEMES.append(_item("environments_themes", idx, title, env_key, body, tags=f"environment,{env_key},{mood}", mood=mood, meta={"env": env_key, "mood": mood}))
