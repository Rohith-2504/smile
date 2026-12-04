"""Expanded performance libraries:
- dance_routines (112)
- singing_performances (110)
- playful_reactions (115)
Each entry is structured with mood, BPM/speed/clip mappings, and distinct contextual copy.
"""
from __future__ import annotations

from .library_parts_studio import _item


# ------------------------------------------------------------------ 18. DANCE ROUTINES (112)
_DANCE_BASES = [
    ("dance_mocap_cool", "street_mocap", "happy", 108, 1.0, "Smooth Street Groove", "Relaxed shoulder isolate and easy rhythm step from motion capture."),
    ("dance_mocap_neutral", "street_mocap", "calm", 102, 1.0, "Easy Party Step", "Lightweight weight-shift step that fits any chill playlist."),
    ("dance_mocap_silly", "playful", "playful", 118, 1.0, "No-Rules Freestyle", "Playful bouncy freestyle for laughing off tedious afternoons."),
    ("dance_mocap_freestyle", "freestyle", "excited", 120, 1.0, "Studio Spotlight Loop", "Clean full-body CC0 studio dance loop with crisp footwork."),
    ("dance_groove", "chill_grooves", "calm", 100, 1.0, "Evening Pocket Sway", "Unhurried hip-to-shoulder groove right on the pocket beat."),
    ("dance_happy", "celebration", "happy", 120, 1.0, "Clap & Celebrate", "Step-touch with double claps on 2 and 4 and victory V arms."),
    ("dance_bhangra_inspired", "bhangra_festive", "excited", 122, 1.05, "Bhangra Shoulder Hop", "Lively alternating raised-shoulder bounce and rhythmic foot step."),
    ("dance_celebration", "celebration", "excited", 124, 1.0, "Trophy Room Triple", "Fist pumps into sky palms and a celebratory chorus groove."),
    ("dance_goofy", "playful", "goofy", 112, 1.0, "Chicken-Wing Boogie", "Shamelessly silly elbow-flap bop guaranteed to break serious silences."),
    ("dance_sway", "chill_grooves", "calm", 96, 0.95, "Two-Step Acoustic Sway", "Gentle left-right cross-arm sway suited for monsoon tea sessions."),
    ("dance_shoulder", "chill_grooves", "happy", 104, 1.0, "Collar Pop Bounce", "Crisp isolated shoulder pops stacked atop soft knee bends."),
    ("dance_rhythm", "freestyle", "inspired", 106, 1.0, "Full-Spine Body Wave", "Fluid spine ripple flowing cleanly into alternating arm accents."),
    ("dance_cute", "playful", "playful", 116, 1.0, "Bunny-Hop Toe Tap", "Light springy toe taps with playful head-tilts and cheek waves."),
    ("dance_sing_along", "chill_grooves", "caring", 88, 0.95, "Heart-on-Sleeve Sway", "Slow concert-encore sway with open-hearted stage presence."),
]
_DANCE_SETTINGS = [
    ("Morning Warmup", "Early Chai Energy", 1.0),
    ("Living Room", "Zero Audience Confidence", 1.0),
    ("Cafe Corner", "Lo-Fi Espresso Beat", 0.92),
    ("Rainy Garden", "Monsoon Porch Breeze", 0.95),
    ("Friday Night", "Weekend Release Mode", 1.08),
    ("Quick Reset", "Post-Screen Stretch Break", 1.0),
    ("Encore Cut", "High-Tempo Crowd Pleaser", 1.15),
    ("Moonlight", "Soft Low-Key Rhythm", 0.88),
]

DANCE_ROUTINES = []
for idx in range(1, 113):
    clip, cat, mood, bpm, base_speed, base_title, base_body = _DANCE_BASES[(idx - 1) % len(_DANCE_BASES)]
    round_i = (idx - 1) // len(_DANCE_BASES)
    setting_name, flavor, speed_mul = _DANCE_SETTINGS[round_i % len(_DANCE_SETTINGS)]
    title = base_title if round_i == 0 else f"{base_title} · {setting_name}"
    eff_bpm = max(72, round(bpm * speed_mul))
    speed = round(base_speed * speed_mul, 2)
    body = f"{base_body} ({flavor}, {eff_bpm} BPM)."
    DANCE_ROUTINES.append(
        _item(
            "dance_routines",
            idx,
            title,
            cat,
            body,
            tags=f"dance,{clip},{cat},{mood}",
            mood=mood,
            meta={"clip": clip, "bpm": eff_bpm, "speed": speed, "mood": mood},
        )
    )


# ------------------------------------------------------------------ 19. SINGING PERFORMANCES (110)
_SING_TEMPLATES = [
    ("song_bangaladumpa_boogie", "silly", "playful", "Bangaladumpa Boogie · Potato Groove", "sing_gesture", 120, "Upbeat English-Telugu jingle celebrating round crispy snacks and silly twirls."),
    ("song_chinna_cloud", "cheer_up", "caring", "Chinna Cloud · Em Kaadu Verse", "sing_idle", 96, "Soft reassuring refrain reminding cloudy afternoons that clear light returns."),
    ("song_padukko_lullaby", "lullabies", "tired", "Padukko Lullaby · Chandamama Rest", "sing_idle", 72, "Gentle crescent-moon cadence made for late-night slow breathing."),
    ("song_chai_ready", "chai_jingles", "happy", "Chai Ready · Morning Sunrise Verse", "sing_mic", 112, "Crisp wake-up duet between steaming filter coffee and fresh sunlight."),
    ("sing_idle", "telugu_hooks", "calm", "Nannu Palimpa · Acoustic Hum", "sing_idle", 84, "Soft Carnatic-inspired acoustic melody paired with gentle vocal expression."),
    ("sing_gesture", "telugu_hooks", "thoughtful", "Vennela Raagam · Evening Bell Chorus", "sing_gesture", 78, "Starlight phrasing anchored by slow expressive hand gestures."),
    ("sing_mic", "celebration", "excited", "Utsavam Encore · Stage Mic Solo", "sing_mic", 124, "Full-microphone celebration chorus punctuated by bright smiles."),
    ("sing_gesture", "freestyle_hum", "happy", "Chai & Monsoon · Windowpane Ballad", "sing_gesture", 90, "Warm acoustic chords matched to rhythmic rain outside the garden."),
    ("sing_mic", "freestyle_hum", "playful", "Navvu Chime · Kalimba Hook", "sing_mic", 108, "Bright kalimba motif turning ordinary to-do lists into mini musicals."),
    ("sing_idle", "lullabies", "calm", "Nidra Lullaby · Quiet Midnight Drift", "sing_idle", 68, "Ultra-soft late-hour vocalise lowering shoulders and racing thoughts."),
]
_SING_MODES = [
    "Unplugged Acoustic",
    "Kitchen Stage Mic",
    "Rainy Window Take",
    "Living Room Encore",
    "Tea Break Serenade",
    "Twilight Porch Version",
    "Harmony Hum",
    "Cheer-Up Solo",
    "Weekend Jam",
    "Moonlit Cut",
    "Studio Warmup",
]

SINGING_PERFORMANCES = []
for idx in range(1, 111):
    song_or_clip, cat, mood, base_title, clip, bpm, base_body = _SING_TEMPLATES[(idx - 1) % len(_SING_TEMPLATES)]
    round_i = (idx - 1) // len(_SING_TEMPLATES)
    edition = _SING_MODES[round_i % len(_SING_MODES)]
    title = base_title if round_i == 0 else f"{base_title} ({edition})"
    SINGING_PERFORMANCES.append(
        _item(
            "singing_performances",
            idx,
            title,
            cat,
            f"{base_body} Mode: {edition} · {bpm} BPM.",
            tags=f"sing,{cat},{mood},{clip}",
            mood=mood,
            meta={"songId": song_or_clip if song_or_clip.startswith("song_") else None, "clip": clip, "bpm": bpm, "mood": mood},
        )
    )


# ------------------------------------------------------------------ 20. PLAYFUL REACTIONS (115)
_REACTION_BASES = [
    ("mocap_wave", "friendly", "greetings", "Double-Take Welcome Wave", "Caught you opening the app! Here is a genuinely enthusiastic wave."),
    ("mocap_cheer", "happy", "teasing", "Playful Eyebrow Cheer", "Boss raises both brows with a cheerful celebratory wave."),
    ("mocap_cheer", "excited", "confetti_cheers", "Full Arms-Up Hype Cheer", "Loud indoor stadium energy for whatever small task you just finished."),
    ("mocap_clap", "happy", "confetti_cheers", "Standing Ovation Claps", "Unironic applause specifically honoring getting through a slow afternoon."),
    ("shrug_playful", "mischievous", "teasing", "Cheeky Innocent Shrug", "Hey, nobody saw you take a third snack break — your secret is safe."),
    ("heart_hands", "caring", "encouragement", "Pocket Heart Hands", "Zero melodrama, just a real quick sign reminding you you're appreciated."),
    ("facepalm", "surprised", "dramatic_gasps", "Dramatic Tea-Spill Facepalm", "For those classic moments when a tiny typo causes maximum chaos."),
    ("thumbs_up", "happy", "encouragement", "Solid Co-Sign Thumb", "Clean, certified approval stamp from Boss on today's decision."),
    ("peace_sign", "playful", "chai_moments", "Relaxed Cafe Peace Sign", "Smooth laid-back pose next to an imaginary cup of hot Irani chai."),
    ("head_nod", "caring", "warm_nods", "Attentive Listening Nod", "Calm eye contact and slow nod when words matter more than jokes."),
    ("greet_namaste", "friendly", "warm_nods", "Warm Humble Namaste", "Respectful everyday greeting mixed with bright hospitality."),
    ("mocap_think", "thoughtful", "teasing", "Suspiciously Clever Ponder", "Scratching chin thoughtfully while plotting your next lucky dare."),
]
_REACTION_TAGS = ["Quick", "Classic", "Dramatic", "Soft", "Chaotic", "Warm", "Late-Night", "Sunny", "Tea-Time", "Weekend"]

PLAYFUL_REACTIONS = []
for idx in range(1, 116):
    clip, expr, cat, base_title, base_body = _REACTION_BASES[(idx - 1) % len(_REACTION_BASES)]
    round_i = (idx - 1) // len(_REACTION_BASES)
    pref = _REACTION_TAGS[round_i % len(_REACTION_TAGS)]
    title = base_title if round_i == 0 else f"{pref} {base_title}"
    PLAYFUL_REACTIONS.append(
        _item(
            "playful_reactions",
            idx,
            title,
            cat,
            base_body,
            tags=f"reaction,{cat},{clip},{expr}",
            mood=expr,
            meta={"clip": clip, "expression": expr, "category": cat},
        )
    )
