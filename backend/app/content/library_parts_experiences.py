"""Structured interactive experience collections:
challenges (120), surprises (165), mini_stories (105).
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


# ------------------------------------------------------------------ 10. MINI MAVE CHALLENGES (120)
_CHALLENGE_SEEDS = [
    ("60s_reset", "calm", "The 60-Second Posture Reset", "Unclench shoulders downward, glance out a real window toward distant depth, and exhale softly four times.", 60),
    ("creative", "inspired", "Two-Line Sky Captions", "Look up at whatever light currently touches the room or sky and compose a quick two-line poetic title for it.", 90),
    ("kindness", "caring", "Send One Unexpected Check-In", "Text one friend or cousin: 'No urgency needed, just wanted to wish your afternoon calm and good snacks.'", 90),
    ("mindful", "calm", "Single-Surface Declutter", "Tidy solely the 12-inch radius beside your keyboard or coffee cup—zero perfectionism beyond that tiny square.", 120),
    ("playful", "goofy", "Serious Face vs Maverick Dance", "Trigger Mini Mave's silly groove and try holding an completely blank poker face for fifteen hilarious seconds.", 20),
    ("observation", "curious", "Five Quiet Sounds Safari", "Freeze still for thirty seconds and identify three tiny background layers—wind, pipe hum, distant birds, footsteps.", 30),
    ("60s_reset", "tired", "Cold Water Splash Challenge", "Walk away from screens calmly, wash your hands or wrists in cool water, and take one full glass of fresh water.", 75),
    ("creative", "playful", "Invent an Imaginary Cafe Pastry", "Blend two favorite fruits or spices into a bakery treat name that belongs inside Maverick's Rainy Cafe.", 45),
    ("kindness", "caring", "Tiny Unseen Favor", "Put one stray mug or shoe neatly back before anyone else walks into that space.", 60),
    ("mindful", "happy", "Zero-Scroll Beverage Break", "Sip tea, coffee, or water slowly for three full minutes keeping your phone calmly upside-down in another spot.", 180),
    ("playful", "happy", "Three-Word Movie Review", "Summarize the last film or episode you watched using only three vivid evocative nouns.", 30),
    ("observation", "calm", "Color Temperature Scan", "Find five warm cream, terracotta, or sage textures within eyesight right now without leaving your seat.", 45),
]

_CHALLENGE_MODULES = [
    ("60s_reset", "calm", "Wrist & Neck Release", "Rotate wrists slowly five loops outward, five inward, then tilt ears gently side to side.", 45),
    ("creative", "inspired", "Pocket Song Naming", "Hear how your afternoon currently feels—if today released an indie single, what should track #1 be named?", 60),
    ("kindness", "caring", "Private Gratitude Note", "Recall one tiny smooth kindness someone did for you this week and savor knowing you weren't walking solo.", 60),
    ("mindful", "overwhelmed", "One Next Step Clarity", "Ignore the remaining nineteen tasks cleanly; name and initiate strictly the next two-minute step.", 120),
    ("playful", "goofy", "Animal Voice Narration", "Mentally narrate making your next glass of water in hushed wildlife documentary whispers.", 40),
    ("observation", "curious", "Lighting Detail Catch", "Notice where natural sunlight or lamp warmth throws an unexpected soft reflection across wood or metal.", 35),
    ("60s_reset", "tired", "20-20-20 Eye Vacation", "Look cleanly away from glass displays toward an object twenty feet distant for twenty calm seconds.", 20),
    ("kindness", "happy", "Praise Small Effort", "Notice one thing today that took patient effort on your part and whisper a sincere 'nice job.'", 30),
]

_CHALLENGE_TAGS = ["Morning", "Afternoon", "Golden-Hour", "Evening", "Cozy", "Brisk", "Gentle", "Playful"]
CHALLENGES = []
_ALL_CH = _CHALLENGE_SEEDS + _CHALLENGE_MODULES
for idx in range(1, 121):
    cat, mood, title, body, sec = _ALL_CH[(idx - 1) % len(_ALL_CH)]
    if idx > len(_ALL_CH):
        pref = _CHALLENGE_TAGS[(idx - 1) % len(_CHALLENGE_TAGS)]
        title = f"{pref} {title} #{idx}"
    CHALLENGES.append(
        _item(
            "challenges",
            idx,
            title,
            cat,
            body,
            tags=f"challenge,{cat},{mood}",
            mood=mood,
            diff="quick" if sec <= 60 else "gentle",
            meta={"durationSec": sec, "completionNote": "Checked off calmly — small momentum counts."},
        )
    )


# ------------------------------------------------------------------ 11. MINI MAVE SURPRISES (165)
_SURPRISE_SEEDS = [
    ("funny", "goofy", "Emergency Pigeon Counsel", "Mini Mave checked with rooftop doves: you're officially cleared to eat dessert before ironing clothes.", "laugh_soft"),
    ("wholesome", "caring", "Quiet Pocket Applause", "For every tough day nobody noticed you navigating peacefully—here is one genuine warm ovation.", "clap"),
    ("thoughtful", "calm", "The Unhurried Clock", "Think of how peaceful afternoons felt before everything needed five tabs open. Take five slow minutes back right now.", "calm"),
    ("playful", "happy", "Secret Dance Pass", "Maverick dropped into studio groove exclusively to honor whatever tiny task you checked off last!", "dance_groove"),
    ("creative", "inspired", "Paint Chip: Monsoon Chai", "Warm ginger amber mixed softly with wet slate blue. That's today's bespoke comfort shade.", "sing_sway"),
    ("unexpected", "curious", "Tiny Astronomy Gift", "Right now Jupiter keeps pulling stray comets safely away while afternoon sunlight warms your coffee cup.", "point_forward"),
    ("funny", "playful", "Official Nap Excuse", "Signed certificate from Mini Mave stating blinking very slowly after lunch counts as visual resting maintenance.", "thumbs_up"),
    ("wholesome", "happy", "Somebody's Favorite Story", "Odds are surprisingly high that one funny remark you casually dropped months ago still makes someone grin out of nowhere.", "happy"),
    ("thoughtful", "calm", "Soft Landing Note", "Notice how life rarely requires perfect choreography; honest warmth carries further than stiff elegance.", "head_nod"),
    ("playful", "goofy", "Chai-Break Confetti", "Even imaginary confetti sweeps nicely cleanly across hardwood without leaving sparkles in socks!", "jump_joy"),
    ("creative", "inspired", "Micro-Film Pitch", "Two quiet friends wait out summer downpour inside a yellow bookstore sipping cardamom milk while swapping odd predictions.", "think_chin"),
    ("unexpected", "happy", "Secret Bird Facts", "Robins actually notice shiny blue twigs partly because visual curiosity doesn't stop once nests finish.", "peek"),
]

_SURPRISE_POOL = [
    ("wholesome", "caring", "Pocket Beacon", "Nothing you gently mend quietly inside yourself ever goes unnoticed by future-you.", "caring"),
    ("funny", "goofy", "Snack Jury Verdict", "All late-afternoon mango slices and salty crackers have officially ruled you deserve an immediate breather.", "laugh_soft"),
    ("thoughtful", "calm", "Window Frame Calm", "Light falls kindly across even cluttered desks at 4:40 PM; let golden hour soften harsh self-talk.", "calm"),
    ("playful", "excited", "Two Thumbs Approval", "Maverick holds zero official credentials and yet stamps this hour 10/10 for persisting gracefully.", "thumbs_up"),
    ("creative", "inspired", "Imaginary Stamp Collection", "Postage stamps strictly depicting cinnamon rolls, rainy train platforms, sleepy hounds, and warm ceramic mugs.", "sing_sway"),
    ("unexpected", "curious", "Deep-Sea Lamp", "Three miles beneath silent Atlantic waves, soft bio-luminescent lanternfish drift smoothly without hurry.", "point_forward"),
    ("wholesome", "happy", "Gentle Mirror", "If you met yourself at a corner bakery without knowing you, you'd immediately appreciate your easy kindness.", "wave"),
    ("funny", "silly", "Socks Status Check", "Remember: even royal philosophers accidentally put one shirt on inside-out occasionally before sunrise tea.", "shrug"),
]

_SURPRISE_EDITIONS = ["Velvet", "Tea-Time", "Twilight", "Lantern", "Pocket", "Garden", "Rainy", "Morning", "Crisp", "Amber"]
SURPRISES = []
_ALL_SUR = _SURPRISE_SEEDS + _SURPRISE_POOL
for idx in range(1, 166):
    cat, mood, title, body, clip = _ALL_SUR[(idx - 1) % len(_ALL_SUR)]
    if idx > len(_ALL_SUR):
        ed = _SURPRISE_EDITIONS[(idx - 1) % len(_SURPRISE_EDITIONS)]
        title = f"{ed} {title} · #{idx}"
    SURPRISES.append(_item("surprises", idx, title, cat, body, tags=f"surprise,{cat},{mood}", mood=mood, meta={"clip": clip}))


# ------------------------------------------------------------------ 12. INTERACTIVE MINI-STORIES (105 multi-choice playable narratives)
_STORY_SEEDS = [
    ("cafe", "calm", "The Last Window Table at Hazel & Steam",
     "Rain starts whispering smoothly across awnings right as you push open the brass cafe door. Only two quiet spots remain.",
     [
         {"label": "Slip into the misty corner banquette near steaming bookshelves", "outcome": "Warm cedar shelves radiate subtle spices while an old piano waltz fills the corner.", "ending": "You finish twenty unhurried pages before clouds break into cool silver sunset."},
         {"label": "Take the tiled bar stool beside the hissing copper espresso machine", "outcome": "The barista slides a tiny extra cinnamon biscuit beside your glass purely out of camaraderie.", "ending": "Friendly light chatter turns a damp evening remarkably brighter."},
     ]),
    ("garden", "happy", "Midnight Firefly Shortcut",
     "Walking back through the courtyard hedge path at dusk, two gentle fireflies lift lazily off the damp rosemary bush.",
     [
         {"label": "Pause motionless along the stone bench and watch them lantern upward", "outcome": "Dozen tiny golden lights answer from lavender beds around your ankles.", "ending": "Five silent minutes feel suspiciously like childhood summers bottling stars."},
         {"label": "Hum a soft low tune as you stroll past the creaking greenhouse gate", "outcome": "Night breeze carries jasmine scent cleanly across cool wet stones.", "ending": "You reach your porch smiling with shoulders completely unknotted."},
     ]),
    ("train", "curious", "Platform Four Tea Vendor",
     "Your coastal evening train pauses twelve peaceful minutes beside emerald paddy fields glowing amber under dusk sun.",
     [
         {"label": "Step briefly onto weathered concrete for steaming earthen clay-cup chai", "outcome": "Crushed cardamom warmth hits chill breezes while distant crickets start tuning.", "ending": "Returning to your window seat, the whole slow journey tastes gently unforgettable."},
         {"label": "Stay perched by the wide steel window frame sketching silhouettes", "outcome": "Three kids chase a bright red paper kite past telegraph wires cleanly in frame.", "ending": "The whistle blows gently, carrying that golden snapshot cleanly home."},
     ]),
    ("bookstore", "inspired", "The Unlabeled Blue Spine",
     "Tucked softly behind oversized botanical atlases sits a cloth-bound blue pocket notebook with three pencil notes inside.",
     [
         {"label": "Read page one containing an unsigned 1998 rainy afternoon observation", "outcome": "Whoever owned it drew tiny margins of coffee spoons and cheering encouraging notes to strangers.", "ending": "You tuck a polite cheerful sticky note onto page four and slide it gently back."},
         {"label": "Show the shopkeeper hoping someone left an heirloom behind", "outcome": "They smile brightly—it's the secret neighborhood 'leave one good memory' community ledger!", "ending": "Writing one honest sentence in warm ink makes the rain outside feel friendly."},
     ]),
    ("studio", "playful", "Mini Mave's Mysterious Cassette",
     "Dusting the studio shelf, Maverick pulls out an unlabeled pastel-peach cassette labeled strictly 'Rainy Tuesday Remedy.'",
     [
         {"label": "Pop it cleanly into the vintage tape deck beside the fern", "outcome": "Gentle lo-fi Rhodes chords layer seamlessly beneath real rain outside the window.", "ending": "Ten effortless focused minutes glide by without touching any noisy notifications."},
         {"label": "Inspect the folded sleeve handwritten inside the clear case", "outcome": "Inside lies a tiny list of forgotten small joys: clean sheets, warm crust, patient friends.", "ending": "Taping the list neatly beside the lamp keeps that warmth lingering all evening."},
     ]),
]

_STORY_LOCATIONS = [
    ("cafe", "Golden Hour Bakery Counter", "Warm butter crusts cool slowly behind arched glass panes right at five o'clock.", "Grab the last warm cardamom twist", "Order herbal lemon tea with honey"),
    ("garden", "Terracotta Rooftop Conservatory", "Evening breeze ripples calmly across hibiscus pots while swallows circle chimney flutes.", "Water the small mint herbs gently", "Sit swinging legs beside soft moss stones"),
    ("rain", "Veranda Canvas Awning", "Warm puddles mirror copper streetlamps like shimmering ink mirrors.", "Fold one crisp blue boat to float by the curb", "Stand smelling cool clean monsoon petrichor"),
    ("bookstore", "Upper Loft Lamp Corner", "Stepping softly up timber stairs leads toward velvet cushions and quiet dusty sunbeams.", "Browse colorful antique travel maps", "Pick one slim poetry collection blindly"),
    ("train", "Hillsides Fog Halt", "The narrow railway carriage pauses gently beside cloud-wrapped pine needles and small tea shacks.", "Chat cheerfully with the spice-nut seller", "Count tiny mist waterfalls sliding down wet slate"),
    ("studio", "Sunroom Sketch Table", "Watercolors wait cleanly beside an open notebook while soft jazz drifts from the hallway.", "Paint two loose sky clouds without worrying about lines", "Jot three small things worth celebrating this season"),
]

MINI_STORIES = []
for idx in range(1, 106):
    if idx <= len(_STORY_SEEDS):
        cat, mood, title, opening, choices = _STORY_SEEDS[idx - 1]
    else:
        k = idx - len(_STORY_SEEDS) - 1
        loc_cat, base_title, opening, ch_a, ch_b = _STORY_LOCATIONS[k % len(_STORY_LOCATIONS)]
        ep = (k // len(_STORY_LOCATIONS)) + 1
        cat = loc_cat
        mood = ["calm", "happy", "curious", "inspired", "playful"][idx % 5]
        title = f"{base_title} — Vignette #{idx}"
        opening = f"(Scene #{idx}) {opening}"
        choices = [
            {"label": ch_a, "outcome": "Slowing down slightly reveals charming ordinary texture nobody hurrying ever spots.", "ending": f"You tuck Chapter {ep} cleanly away feeling distinctly lighter than twenty minutes ago."},
            {"label": ch_b, "outcome": "A small warm coincidence smiles back right at the edge of the afternoon.", "ending": "Walking back indoors carries quiet steadiness smoothly through evening."},
        ]
    MINI_STORIES.append(_item("mini_stories", idx, title, cat, opening, tags=f"story,{cat},{mood}", mood=mood, meta={"choices": choices}))
