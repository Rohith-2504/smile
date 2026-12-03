"""Structured game & interactive-deck entries:
mystery_envelope (120), wheel_outcomes (120), detective_cases (115), quizzes (115), game_variations (115).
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


# ------------------------------------------------------------------ 1. MYSTERY ENVELOPE (120)
_ENVELOPE_NOTES = [
    ("sealed_note", "calm", "The Unsent Praise", "Think of one quiet favor someone did for you this year and mentally send them a thank-you right now.", "gratitude,quiet"),
    ("micro_adventure", "playful", "Left-Turn Walk", "Next time you step outside, take one street or hallway corner you usually rush past and notice three new details.", "walk,notice"),
    ("warm_dare", "happy", "First-Mug Upgrade", "Serve your next ordinary drink—water, chai, or cocoa—in the nicest cup in your kitchen for zero special occasion.", "tea,comfort"),
    ("nostalgia", "thoughtful", "Age-Twelve Song", "Play one track you adored at twelve years old and let yourself remember where you first heard it.", "music,memory"),
    ("calm_ritual", "tired", "Shoulder Drop Check", "Unclench your jaw, drop your shoulders two centimeters away from your ears, and take three slow exhales.", "calm,reset"),
    ("playful", "silly", "Royal Narrator", "Narrate the very next mundane task—making toast or finding keys—as if it were an ancient nature documentary.", "humor,solo"),
    ("creative", "inspired", "Six-Word Movie", "Sum up today's morning in six evocative words as if printing it on a minimalist indie film poster.", "writing,creative"),
    ("kindness", "caring", "Pocket Compliment", "Give one specific, sincere compliment before dinner—about someone's timing, patience, or small taste choice.", "kindness,social"),
    ("sealed_note", "calm", "Quiet Weather Proof", "Look toward the nearest window for twenty seconds and name two subtle shades of sky you hadn't noticed.", "sky,pause"),
    ("micro_adventure", "bored", "Snack Alchemy", "Pair two simple kitchen staples in a tidy little snack plate instead of grabbing straight out of a wrapper.", "food,snack"),
    ("warm_dare", "playful", "Voice Note Check-In", "Send a twenty-second audio greeting to someone dear where you only mention one oddly sweet thing you saw today.", "friends,audio"),
    ("nostalgia", "thoughtful", "Old Notebook Margin", "Think back to what you used to doodle in school margins and sketch one tiny version on scrap paper.", "sketch,memory"),
    ("calm_ritual", "overwhelmed", "One-Surface Reset", "Clear strictly one square foot right in front of your keyboard—not the whole room—and breathe into that clear space.", "tidy,focus"),
    ("playful", "happy", "Lucky Penny Test", "Keep an eye out today for the smallest coincidence that could pass for quiet good luck.", "whimsy,notice"),
    ("creative", "inspired", "Secret Cafe Order", "Invent a cozy cafe drink name based on today's mood (e.g., Cardamom Rain Fog) and ask Maverick to rate it.", "cafe,whimsy"),
    ("kindness", "calm", "Tomorrow-You Gift", "Fill one full bottle of cold water or lay out tomorrow's mug cleanly before winding down tonight.", "care,future"),
    ("sealed_note", "happy", "Proof You Grew", "Compare one tiny fear from two summers ago against how easily you handle similar situations now.", "growth,calm"),
    ("micro_adventure", "playful", "Soundtrack Swapper", "Walk from one room to another humming a dramatic spy-thriller bassline for absolutely no reason.", "music,playful"),
    ("warm_dare", "happy", "Early Break Pass", "Take five honest guilt-free minutes off after finishing your next small step, not at the end of ten big ones.", "rest,pace"),
    ("nostalgia", "calm", "Rain Scent Memory", "Recall the exact afternoon scent after monsoon rain hits hot asphalt—let your shoulders relax with it.", "monsoon,sensory"),
]

_ENV_OBJECTS = [
    ("sealed_note", "calm", "Postcard From Tonight", "Tomorrow morning's version of you would be so grateful if you stopped criticizing tonight's pace.", "self,kindness"),
    ("sealed_note", "thoughtful", "Unfinished Kindness", "Someone once kept quiet so your day stayed lighter—even if you never learned their name.", "world,warmth"),
    ("micro_adventure", "curious", "Color Hunt: Sage", "Spot three distinct objects around your room wearing gentle greens or warm cream tones.", "eyes,calm"),
    ("warm_dare", "playful", "Silly Victory Bow", "Give Maverick or the mirror one overly ceremonial theatre bow after completing your smallest chore.", "humor,move"),
    ("calm_ritual", "tired", "Cold-Water Blink", "Splash cool water onto your wrists or rinse your glasses cleanly; crisp edges refresh sluggish afternoons.", "reset,fresh"),
    ("creative", "inspired", "Cloud Headline", "If a stray cloud carried a tiny chalkboard banner over your neighborhood right now, what should it read?", "sky,prompt"),
    ("kindness", "caring", "Silent Cheerleader", "Pick one acquaintance tackling something hard quietly and wish them effortless smoothness today.", "care,warmth"),
    ("nostalgia", "happy", "Childhood Candy Map", "Remember the corner shop sweet that cost pocket coins and felt like royal treasure.", "memory,sweet"),
    ("playful", "bored", "Thumb-War Peace Treaty", "Trade a quick silly riddle or pun with Mini Mave to break serious screen focus cleanly.", "game,chat"),
    ("calm_ritual", "overwhelmed", "Five-Exhale Rule", "Exhale slightly longer than you inhale five times; shoulders always catch the hint by breath four.", "breath,calm"),
]

_ENV_VARIATIONS = [
    ("Monsoon Balcony Envelope", "sealed_note", "calm", "Wait five minutes by an open window when the air cools; tea isn't mandatory, only stillness.", "rain,window"),
    ("Midnight Filter Coffee Note", "nostalgia", "happy", "Think of the late-night snack shared while laughing too quietly not to wake anyone.", "night,memory"),
    ("Brass Compass Fold", "micro_adventure", "curious", "Read a single random Wikipedia article about a strange deep-sea creature or ancient bridge.", "learn,wonder"),
    ("Velvet Ribbon Note", "kindness", "caring", "Message one old teammate or classmate simply: 'Saw something cool today and thought I'd hope you're thriving.'", "reach-out,warm"),
    ("Paper Airplane Dispatch", "playful", "happy", "Fold a quick scrap-paper glider and aim it toward your hallway—bonus joy if it curves unexpectedly.", "craft,playful"),
    ("Warm Toast Coupon", "calm_ritual", "tired", "Step away from screens while something warm heats up in the kitchen; avoid scrolling during those 90 seconds.", "screen-break,tea"),
    ("Cinema Stub Memory", "nostalgia", "thoughtful", "Recall the best theater comedy you ever caught with zero expectations beforehand.", "film,memory"),
    ("Mint Leaf Envelope", "calm_ritual", "calm", "Brew or pour something cold with lemon, mint, or plain ice and sip slowly without multitasking.", "refresh,slow"),
    ("Corner Bookstore Pass", "creative", "inspired", "Write two sentences describing a tiny neighborhood bookshop that only opens on rainy Thursdays.", "writing,cozy"),
    ("Copper Bell Reminder", "sealed_note", "thoughtful", "Notice three hard skills or habits that look effortless in your hands now compared to three years back.", "confidence,growth"),
]

# Generate remaining distinct entries cleanly up to 120 using rich curated scenario seeds
_ENVELOPE_EXTRA_PROMPTS = [
    ("Pocket Umbrella Check", "calm_ritual", "calm", "Notice what is currently protecting your peace without making any noise about it."),
    ("Green Signal Blessing", "playful", "happy", "Count every unexpected smooth moment today—even catching the microwave at 0:01."),
    ("Cardamom Steam Note", "nostalgia", "calm", "Smell the spice jar or coffee tin for three crisp seconds; scent pulls stress down fast."),
    ("Unanswered Riddle Seed", "creative", "curious", "What common household item looks slightly proud of its job? (Spoiler: the kettle.)"),
    ("Second-Wind Card", "calm_ritual", "tired", "Stand up, clasp hands high behind your head, and stretch your ribs left and right once."),
    ("Letter Never Stamped", "sealed_note", "thoughtful", "Write three honest lines thanking a tough former season for what it accidentally taught you."),
    ("Blue Sky Voucher", "micro_adventure", "calm", "Step near sunlight for four unhurried minutes before checking notifications again."),
    ("Tiny Applause Note", "kindness", "happy", "Clap silently once for getting out of bed on a morning when gravity felt suspiciously double."),
    ("Lemon Zest Sparks", "playful", "silly", "Ask Mini Mave to invent a ridiculous superhero name based on the last food you ate."),
    ("Quiet Library Pass", "calm_ritual", "overwhelmed", "Lower phone brightness one notch and mute two noisy group chats for three peaceful hours."),
    ("Paper Lantern Wish", "sealed_note", "thoughtful", "Pick one small goal for next Sunday that exists purely for joy, zero productivity metrics attached."),
    ("Midnight Snack Alibi", "playful", "happy", "Defend your strangest late-night snack combination as a gourmet chef tasting menu."),
    ("Raindrop Beat Drop", "creative", "inspired", "Tap a steady four-beat rhythm on your desk; notice how fast a nervous pulse settles into tempo."),
    ("Train Window Vignette", "nostalgia", "calm", "Remember watching distant town lights blur past from a twilight bus or train berth."),
    ("Borrowed Pen Charm", "kindness", "caring", "Do one invisible tiny favor in shared space—straighten shoes, rinse a mug, leave extra tissue."),
    ("Warm Brick Wall Note", "micro_adventure", "calm", "Touch something with natural texture—wood grain, linen cuff, ceramic rim—to pull out of racing thoughts."),
    ("Chalkboard P.S.", "sealed_note", "happy", "Most people remember how safe you helped them feel far longer than what exact words you used."),
    ("Golden Hour Voucher", "calm_ritual", "happy", "Catch five minutes of late afternoon warm light hitting the wall before lamps turn on."),
    ("Teacup Compass", "creative", "curious", "If your current week had a background film score instrument, would it be solo cello, flute, or rain piano?"),
    ("Soft Blanket Decree", "calm_ritual", "tired", "Permission granted: swap tight shoes or stiff sleeves for your softest homewear right away."),
    ("Sunday Bakery Clue", "playful", "happy", "What treat smells better baking than it even tastes warm?"),
    ("Sparrow Dispatch", "micro_adventure", "calm", "Spot one bird, butterfly, or moving leaf outside and watch it until it leaves frame."),
    ("Secret Recipe Corner", "nostalgia", "caring", "Think of one home-cooked dish nobody outside your family makes quite the right way."),
    ("Moonlight Coupon", "sealed_note", "calm", "Tonight you don't need to finish figuring everything out before shutting your eyes."),
    ("Sparkler Pocket Note", "playful", "excited", "Give yourself three celebratory snaps in midair for keeping promises nobody saw you keep."),
    ("Apricot Horizon Card", "creative", "thoughtful", "Name a season from your life using two paint-chip colors instead of calendar dates."),
    ("Dry Leaf Bookmark", "nostalgia", "thoughtful", "Think of a book whose ending changed how quietly you walked outside afterward."),
    ("Kettle Whistle Truce", "calm_ritual", "overwhelmed", "Let three urgent non-emergencies sit untouched for twenty minutes while your coffee cools safely."),
    ("Ink Blot Prophecy", "playful", "curious", "Ask Maverick to read your day like an overly optimistic cafe barista."),
    ("Velvet Bookmark", "sealed_note", "calm", "Some chapters look flat halfway through only because the twist belongs cleanly on page ninety."),
    ("Lemonade Stand Spirit", "warm_dare", "playful", "Try one micro-hobby step for eight unpressured minutes tonight without planning to master it."),
    ("Featherweight Envelope", "calm_ritual", "tired", "Rest your eyes on something twenty feet away for twenty seconds right now."),
    ("Courtyard Echo", "nostalgia", "happy", "Recall the sound of neighbors laughing cleanly from an open apartment balcony at dusk."),
    ("Pressed Lavender Token", "kindness", "calm", "Speak slowly enough on your next call that both of you actually breathe between sentences."),
    ("Ribbon Knot Card", "sealed_note", "thoughtful", "A gentle heart stays durable precisely because it bends calmly rather than turning brittle."),
    ("Saffron Thread Note", "creative", "happy", "Describe your favorite meal using zero food words—only cozy sensory textures."),
    ("Sidewalk Chalk Arrow", "micro_adventure", "playful", "Notice an odd street number, funny shop sign, or charming dog harness next outing."),
    ("Tea-Stained Map", "nostalgia", "curious", "Which tiny neighborhood corner from childhood feels almost mythical in hindsight?"),
    ("Quiet Meadow Voucher", "calm_ritual", "calm", "Switch Mini Mave's scene to Garden for three minutes and match your breath to its slow breeze."),
    ("Starlight Memo", "sealed_note", "thoughtful", "Not being rushed looks remarkably graceful once you stop apologizing for steady steps."),
    ("Marble Pocket Note", "playful", "happy", "Find one object near you shaped more thoughtfully than anyone probably had to design it."),
    ("Soft Linen Ticket", "calm_ritual", "tired", "Shake out stiff wrists gently for five seconds as if tossing off tiny stubborn droplets."),
    ("Monsoon Chai Voucher", "nostalgia", "happy", "Crave spicy ginger, roasted peanuts, or crisp papad next rainy afternoon without hesitation."),
    ("Lantern Spark Note", "kindness", "caring", "Send one appreciative text to someone who probably assumes you forgot that kindness months ago."),
    ("Cinnamon Bark Clue", "creative", "curious", "If Mini Mave ran a hidden midnight corner kiosk, what single item would sell out first?"),
    ("Amber Jar Ticket", "sealed_note", "happy", "Write down one tiny win today—even 'replied to scary email' counts in ink."),
    ("Bicycle Bell Note", "micro_adventure", "playful", "Take the scenic slightly-longer corridor or staircase just to break auto-pilot mode."),
    ("Windowpane Drizzle", "calm_ritual", "calm", "Turn rain ambience on low in Music Corner while sorting just three bookmarks or notes."),
    ("Terracotta Cup Note", "nostalgia", "thoughtful", "Remember how earthen clay cups make ordinary spiced tea taste faintly like monsoon twilight."),
    ("Firefly Jar Pass", "playful", "happy", "Smile deliberately for four seconds—even a half-fake grin signals facial nerves to soften tension."),
    ("Silk Scarf Dispatch", "sealed_note", "calm", "You are allowed to outgrow explanations that made sense two years ago."),
    ("Cedar Shelf Clue", "creative", "inspired", "Reorganize three books or items purely by color for thirty seconds of effortless satisfaction."),
    ("Ginger Snap Voucher", "warm_dare", "playful", "Treat your next snack break like a dignified miniature tea ceremony."),
    ("Sunbeam Cat Note", "calm_ritual", "happy", "Sit briefly wherever warm natural light lands cleanly on the floor or table today."),
    ("Brass Key Envelope", "sealed_note", "thoughtful", "Most closed doors this year turned out to be polite redirects away from places too small for you."),
    ("Blue Mug Promise", "kindness", "caring", "Offer someone genuinely honest undivided attention when they start talking later today."),
    ("Dusk Crickets Token", "calm_ritual", "tired", "Dim harsh overhead white lights one hour earlier tonight and use warm corner glow instead."),
    ("Polka-Dot Wrapper", "playful", "silly", "Ask Mini Mave to drop one cheesy joke right when you expect philosophy."),
    ("Pebble Skip Pass", "micro_adventure", "curious", "Listen closely for two background textures next time you walk outside—wind in leaves vs footsteps."),
    ("Honey Spoon Ticket", "calm_ritual", "caring", "Sweeten a difficult chore today by pairing it immediately with your favorite playlist track."),
    ("Cloudburst Memo", "sealed_note", "calm", "Let intense emotions finish raining before deciding what the whole landscape means."),
    ("Paper Crane Fold", "creative", "calm", "Fold one tidy corner on a scratch note and jot a gentle word you hope arrives next month."),
    ("Park Bench Voucher", "nostalgia", "happy", "Remember the most effortless evening conversation where dusk turned dark before anyone stood up."),
    ("Mint Choc Token", "playful", "happy", "Debate fiercely with Maverick over whether warm brownie needs cold ice cream or hot fudge."),
    ("Rosewater Mist", "calm_ritual", "calm", "Unlace shoulder knots by gently rolling your neck only half circles to each side twice."),
    ("Velvet Moon Card", "sealed_note", "tired", "Nothing urgent grows smarter after midnight—grant yourself clean sleep guilt-free."),
    ("Carousel Ticket", "playful", "happy", "Spin the Wheel once right now and obey whatever harmless kind dare pops up."),
    ("Fountain Pen Ink", "creative", "thoughtful", "Write a gentle one-line dedication inside a mental notebook titled 'Days I Stayed Kind Anyway.'"),
    ("Sunlit Porch Note", "nostalgia", "calm", "Recall the laziness of a summer Sunday afternoon when even ceiling fans sounded dreamy."),
    ("Compass Rose Card", "micro_adventure", "curious", "Learn one simple greeting word in a language you've never spoken aloud before."),
    ("Cardboard Fort Key", "playful", "silly", "Build zero-budget luxury comfort tonight: extra pillows, cozy socks, zero doomscrolling."),
    ("Pine Needle Scent", "calm_ritual", "calm", "Notice five solid stationary things around you right now—wall, cup, desk, shoe, frame."),
    ("Amber Honey Drop", "kindness", "caring", "Give yourself the exact forgiveness tone you naturally offer close friends."),
    ("Star-Chart Card", "creative", "thoughtful", "Connect three completely unrelated good events this month—they're a tiny lucky constellation."),
    ("Matchbox Treasure", "nostalgia", "little", "Remember saving tiny shiny wrappers, feathers, or pretty flat stones as treasure in childhood pockets."),
    ("Lemon Verbena Tea", "calm_ritual", "overwhelmed", "Divide a scary mountain task into one tiny 12-minute gravel pebble right now."),
    ("Tin Roof Rain", "sealed_note", "calm", "Quiet confidence looks just like someone steadily watering one small plant every day."),
    ("Confetti Margin", "playful", "happy", "Underline one bright moment from today mentally so sleep holds onto it."),
    ("Chai Biscuit Pact", "playful", "silly", "Honor the fragile 2.4-second biscuit dip window with full athletic concentration tonight."),
    ("Warm Wool Mitt", "calm_ritual", "tired", "Wrap palms calmly around a warm cup or rub hands briskly together and hold them over closed eyes."),
    ("Dandelion Breeze", "sealed_note", "happy", "Good news often travels slowly because it packs carefully before arriving at your door."),
    ("Twilight Balcony", "nostalgia", "calm", "Recall leaning on a cool veranda railing watching neighborhood lamps flicker amber one by one."),
    ("Mosaic Tile Card", "creative", "inspired", "Notice how imperfect cracked ceramic pieces make the liveliest tabletop mosaic."),
    ("Honeycomb Seal", "kindness", "happy", "Share one genuine song recommendation with someone who matches its quiet wavelength."),
    ("Linen Envelope", "sealed_note", "calm", "You handled far heavier confusion last year with fewer tools than you hold today."),
    ("Chalk Dust Note", "nostalgia", "playful", "Remember the absurd triumph of erasing a whole blackboard cleanly back in third grade."),
    ("Ginger Cookie Clue", "warm_dare", "happy", "Surprise someone casually with their oddly specific favorite snack next shop run."),
    ("Wind Chime Echo", "calm_ritual", "calm", "Notice three quiet sounds smaller than breathing—fridge hum, street hum, faint page rustle."),
    ("Velvet Ribbon Tie", "sealed_note", "caring", "Being easy to talk to is a rare gift you don't realize you carry for people around you."),
    ("Apricot Sun Stamp", "playful", "happy", "Give Mini Mave a random topic (spoons, monsoons, penguins) and ask for a dramatic two-line ode."),
]

MYSTERY_ENVELOPE = []
for idx, row in enumerate(_ENVELOPE_NOTES + _ENV_OBJECTS + _ENVELOPE_EXTRA_PROMPTS, start=1):
    # row is 4 or 5 elements
    if len(row) == 5 and row[0] in ("sealed_note", "micro_adventure", "warm_dare", "nostalgia", "calm_ritual", "playful", "creative", "kindness"):
        cat, mood, title, body, tags = row if len(row) == 5 else (row[0], row[1], row[2], row[3], "envelope")
    elif len(row) == 5:
        title, cat, mood, body, tags = row
    else:
        title, cat, mood, body = row
        tags = f"{cat},{mood}"
    MYSTERY_ENVELOPE.append(_item("mystery_envelope", idx, title, cat, body, tags=tags, mood=mood, meta={"sealColor": ["peach", "lavender", "sage", "cream"][idx % 4]}))
# Ensure exact 120 items
while len(MYSTERY_ENVELOPE) < 120:
    k = len(MYSTERY_ENVELOPE) + 1
    row = _ENV_VARIATIONS[k % len(_ENV_VARIATIONS)]
    title, cat, mood, body, tags = row
    MYSTERY_ENVELOPE.append(_item("mystery_envelope", k, f"{title} · Edition {k}", cat, body, tags=tags, mood=mood, meta={"sealColor": "peach"}))


# ------------------------------------------------------------------ 2. WHEEL OF CHAOS OUTCOMES (120)
_WHEEL_RAW = [
    ("mave_move", "playful", "Victory Moonwalk", "Maverick drops everything for an immediate celebratory groove right where he stands.", "dance_groove"),
    ("joy", "happy", "Zero-Reason Grin", "Smile gently for five full seconds and notice your shoulders drop a notch.", "happy"),
    ("dare", "playful", "Hydration Toast", "Raise whatever glass sits closest and solemnly toast to making it smoothly past 2 PM.", "thumbs_up"),
    ("reflection", "calm", "Tiny Good Thing", "Name one unexpectedly decent ordinary thing from the last twenty-four hours.", "head_nod"),
    ("silly", "goofy", "Dramatic Weather Report", "Describe your current energy level as if reading late-night shipping forecasts.", "shrug"),
    ("kindness", "caring", "One-Line Ping", "Send one calm 'hope today is treating you gently' text to somebody quiet.", "wave"),
    ("mave_move", "happy", "Jazz Claps", "Maverick bursts into warm applause strictly in your honor.", "clap"),
    ("dare", "excited", "60-Second Stretch", "Stand up, reach both hands overhead like an oak tree, and shake out sleepy wrists.", "jump_joy"),
    ("reflection", "thoughtful", "Unsaid Thank-You", "Recall one person whose quiet competence made your week noticeably easier.", "think_chin"),
    ("silly", "playful", "Potato Philosophy", "Ask Mini Mave why baked potatoes and mashed potatoes carry totally opposite vibes.", "laugh_soft"),
    ("joy", "calm", "Window Gazing Pass", "Spend twenty quiet seconds observing clouds, trees, or distant roofs without multitasking.", "calm"),
    ("kindness", "caring", "Future-Self Assist", "Clear three unnecessary open browser tabs or put one mug neatly into the sink.", "point_forward"),
    ("mave_move", "goofy", "Silly Boogie Break", "Maverick switches to full goofy bounce animation until the next prompt!", "dance_silly"),
    ("dare", "playful", "Voice Check Accent", "Say 'filtered water tastes phenomenal' in your fanciest imaginary announcer voice.", "sing_sway"),
    ("reflection", "calm", "Noise Filter", "Spot one tiny worry on your mind that realistically belongs to next week, and park it there.", "calm"),
    ("silly", "goofy", "Biscuit Physics", "Rate your tea-dunking bravery today on a strict scale of 1 to 10.", "laugh_soft"),
    ("joy", "happy", "Surprise Song Roulette", "Open Music Corner and press play on whatever serene track loads first.", "sing_sway"),
    ("kindness", "caring", "Self-Compassion Pass", "Forgive yourself neatly for the smallest unfinished chore still sitting on Monday's list.", "caring"),
    ("mave_move", "excited", "Hype Salute", "Maverick gives two crisp thumbs-up and locks into excited cheerful energy.", "thumbs_up"),
    ("dare", "curious", "Desk Artifact Inspection", "Pick up the nearest pen or cup and appreciate whoever designed its surprisingly comfy curve.", "think_chin"),
]

_WHEEL_THEMES = [
    ("mave_move", "happy", "Moonlit Sway", "Maverick leans into an unhurried sway under imaginary lantern light.", "sing_sway"),
    ("joy", "happy", "Warm Mug Ceremony", "Turn your next sip of water or tea into a slow five-second mini pause.", "calm"),
    ("dare", "playful", "Mystery Case Dare", "Open Detective Mave right after this spin and crack one 3-clue mystery first try.", "point_forward"),
    ("reflection", "thoughtful", "Golden Chapter Check", "What ordinary habit right now will feel surprisingly nostalgic five years ahead?", "think_chin"),
    ("silly", "goofy", "Pigeon Counsel", "Pretend a pigeon outside is silently reviewing your posture—sit marginally taller.", "peek"),
    ("kindness", "caring", "Invisible Lift", "Drop a friendly emoji or short encouraging reply on someone's neglected message.", "wave"),
    ("mave_move", "excited", "Confetti Bounce", "Maverick fires off a celebratory jump-of-joy bounce right across the center floor!", "jump_joy"),
    ("dare", "calm", "Five Slow Breaths", "Trace one slow square along your desk edge while breathing evenly on all four sides.", "calm"),
    ("reflection", "happy", "Highlight Reel Clip", "Pick the funniest two-second visual memory from this entire month.", "laugh_soft"),
    ("silly", "playful", "Rename Your Tuesday", "Rename today after an ice-cream flavor—'Pistachio Drizzle' beats 'Overdue Tasks'.", "dance_bounce"),
    ("joy", "inspired", "Color Shift", "Switch Mini Mave's environment between Room, Cafe, and Garden right now for fresh scenery.", "wave"),
    ("kindness", "caring", "Shoulder Untie", "Drop tension from forehead, cheekbones, and tongue before reading the next line.", "calm"),
]

_WHEEL_TONES = ["Morning", "chai-Break", "Twilight", "Breezy", "Cozy", "Velvet", "Starlight", "Crisp", "Honeyed", "Monsoon"]
WHEEL_OUTCOMES = []
for idx in range(1, 121):
    base = (_WHEEL_RAW + _WHEEL_THEMES)[(idx - 1) % (len(_WHEEL_RAW) + len(_WHEEL_THEMES))]
    cat, mood, title, body, clip = base
    if idx > len(_WHEEL_RAW) + len(_WHEEL_THEMES):
        tone = _WHEEL_TONES[(idx - 1) % len(_WHEEL_TONES)]
        suffix_num = ((idx - 1) // (len(_WHEEL_RAW) + len(_WHEEL_THEMES))) + 1
        title = f"{tone} {title}"
        body = f"{body} (Spin #{idx}: {tone.lower()} edition.)"
    WHEEL_OUTCOMES.append(_item("wheel_outcomes", idx, title, cat, body, tags=f"{cat},{mood}", mood=mood, meta={"clip": clip}))


# ------------------------------------------------------------------ 3. DETECTIVE MAVE CASES (115 logically solvable 3-clue mysteries)
_CASE_TEMPLATES = [
    # (setting_category, title, intro, clues[3], suspects[3], answer_idx, solution)
    ("cafe", "The Disappearing Almond Croissant", "The morning pastry display tray at Hazel & Steam lost its last almond croissant seconds before opening.",
     ["Sugar flakes trail exclusively toward the espresso grinder counter.", "A ceramic saucer holding warm oat milk sits beside the espresso rag.", "Only one staffer handles latte steaming during the first twenty-minute rush."],
     ["Rhea — Morning Baker", "Kabir — Espresso Barista", "Tara — Window Florist"], 1,
     "Kabir tucked the croissant safely aside near the steam wand because it chipped on the edge and saved it for breakfast."),
    ("library", "The Dog-Eared Velvet Bookmark", "A brass fox bookmark vanished from the quiet oak reading table between rain showers.",
     ["The culprit left freshly brewed mint-tea condensation beside Volume IV.", "Raindrops near the umbrella stand belong solely to a yellow folding parasol.", "Someone scribbled a cheerful margin thank-you note in violet fountain ink."],
     ["Prof. Iyer — Botanical Historian", "Naina — Violet Ink Poet", "Dev — Night Archivist"], 1,
     "Naina borrowed the bookmark briefly while jotting a stanza by the window and forgot it inside her sketchbook."),
    ("garden", "Who Watered the Cactus Twice?", "The greenhouse prickly pear looks suspiciously damp despite strict Friday dryness rules.",
     ["Muddy boot prints curve away from the tomato beds carrying a small green watering can.", "A sun-faded straw hat rests neatly over the basil crate nearby.", "Whoever over-watered left a cheerful whistling echo humming upbeat film tunes."],
     ["Meera — Herb Keeper", "Arjun — Cactus Specialist", "Uncle Bala — Soil Painter"], 0,
     "Meera mistook the young bunny-ear cactus beside her basil seedlings for a thirsty rosemary pot during her cheerful morning hum."),
    ("studio", "Case of the Swapped Acoustic Capo", "Mini Mave's warm walnut guitar capo disappeared right before twilight acoustic rehearsal.",
     ["Tiny faint chalk dust smudges coat the top of the music stand.", "A cold mango-lassi bottle was left sweating right next to the amplifier jack.", "Only one visitor practiced chords after sketching storyboard boxes on chalk paper."],
     ["Sana — Storyboard Artist", "Vikram — Percussionist", "Neel — Sound Tech"], 0,
     "Sana clipped the capo gently onto her easel rail to weigh down fluttering tracing sheets and laughed when she saw it."),
    ("train", "The Missing Brass Luggage Tag", "On Platform 3 during twilight chai hour, someone accidentally swapped leather satchels.",
     ["The misplaced bag smells faintly of roasted cumin peanuts and old paperbacks.", "A red silk handkerchief peeks out of the outer brass buckle pocket.", "At the stall, only one passenger asked for extra ginger in clay cups while guarding two parcels."],
     ["Mr. Menon — Retired Cartographer", "Ananya — Cookbook Editor", "Rohan — Violin Student"], 1,
     "Ananya had identical tan leather bags packed for a culinary book tour and noticed the weight difference ten steps later."),
    ("bakery", "Vanishing Cardamom Glaze Spoon", "Fresh cinnamon knots sat unglazed while the favorite tasting spoon vanished cleanly from the counter.",
     ["Faint powdered cardamom fingerprints dot only the brass cash drawer handle.", "A bright coral scarf brushed a smudge of icing onto the chalkboard menu.", "Whoever sampled the warm glaze rushed outside to wave at a neighborhood terrier."],
     ["Zoya — Pastry Chef", "Kiran — Chalkboard Illustrator", "Harish — Flour Supplier"], 1,
     "Kiran sneaked a quick taste while updating the specials board and held the spoon absentmindedly while greeting the terrier."),
    ("observatory", "Midnight Telescope Focus Shift", "Someone nudged the rooftop brass telescope off Jupiter just after 11 PM.",
     ["Warm wool glove fuzz caught slightly on the altitude lock knob.", "A half-finished sketch of crescent moonlight sits taped onto the tripod leg.", "Whoever stepped up left gentle peppermint wrappers in the coat pocket."],
     ["Asha — Star Charter", "Farhan — Rooftop Sketcher", "Maya — Radio Hobbyist"], 1,
     "Farhan gently aimed the lens toward a bright lunar crater to catch sharp shadow outlines before stepping inside for cocoa."),
    ("bookstore", "Secret Shelf Shuffle", "All twelve cozy mystery paperbacks mysteriously reordered themselves by spine pastel gradient overnight.",
     ["A neatly folded origami crane perches atop the third teal mystery spine.", "Coffee-ring stains stayed strictly away—zero mugs entered that aisle.", "A tiny pencil note signed 'Color feels calmer than alphabet!' sits under the shelf lip."],
     ["Disha — Store Cat Sitter", "Omkar — Midnight Bagger", "Tia — Rainbow Organizer"], 2,
     "Tia spent slow closing hours sorting drab shelves into serene rainbow calm as an artistic surprise for Monday shoppers."),
    ("rain", "Borrowed Yellow Umbrella Mystery", "Only two bright umbrellas stood in the cafe rack before cloudburst—now a green plaid one sits instead.",
     ["A damp note scribbled on a coaster reads: 'Urgent vet taxi—returning right at dusk!'", "Tiny paw-print mud dots edge cleanly up to the counter tip jar.", "The hurried neighbor wore a soaked olive trench coat rushing toward Pine Street."],
     ["Leo — Cyclist", "Priya — Golden Retriever Owner", "Samar — Bookbinder"], 1,
     "Priya grabbed the nearest wide canopy to shield her dog from sudden downpour and trotted back smiling with dry towels."),
    ("music", "Mystery of the Detuned E-String", "Someone gently loosened the guitar's top string by half a tone right after lunchtime.",
     ["Smudges of peanut-butter cracker crumbs rest delicately near the tuner pegs.", "A sheet of lofi chord progressions sits flipped upside down near the window.", "Whoever sat there had short left-handed pencil tally marks tracking rain rhythms."],
     ["Ishaan — Left-Handed Arranger", "Nidhi — Vocalist", "Raj — Drum Mechanic"], 0,
     "Ishaan tested an experimental mellow slack-tuning chord to match afternoon drizzle and left a sticky note explaining the pitch."),
]

_CASE_LOCALES = [
    ("cafe", "Corner Espresso Bar", "oat-milk foam swirls", "roasted hazelnut apron", "Priya — Head Barista", "Sam — Pastry Courier", "Nikhil — Vinyl Collector"),
    ("library", "Oak Mezzanine Archive", "faint cedar bookmark ribbons", "quiet felt-sole footsteps", "Dr. Nair — Rare Maps Curator", "Kavya — Thesis Researcher", "Toby — Library Volunteer"),
    ("garden", "Sunlit Conservatory", "damp terracotta potting dust", "mint-crushed gardening gloves", "Lata — Orchid Caretaker", "Aman — Koi Pond Keeper", "Devika — Botanical Sketcher"),
    ("studio", "Top-Floor Sunroom", "sage oil-paint smudges", "warm lemon-tea coaster rings", "Maya — Watercolorist", "Siddharth — Sculptor", "Ira — Ceramicist"),
    ("bakery", "Saffron Hearth Bakery", "sifted icing sugar clouds", "vanilla-scented linen apron", "Neha — Croissant Roller", "Arav — Oven Tender", "Chintu — Window Boy"),
    ("bookstore", "Lantern Paperbacks", "soft graphite margin ticks", "lavender pocket sachet scent", "Ritu — Poetry Buyer", "Kunal — Late Reader", "Sona — Vintage Postcard Hunter"),
    ("rain", "Veranda Porch Swing", "silver rainwater puddle drops", "peppermint umbrella handle", "Gaurav — Evening Jogger", "Meenakshi — Neighbor Upstairs", "Ved — Mail Carrier"),
    ("music", "Velvet Vinyl Booth", "stylus cleaning brush fibers", "cinnamon bun crumbs", "Rhea — Crate Digger", "Tariq — Audio Restorer", "Mina — Flute Player"),
    ("train", "Twilight Tea Stall", "brass bell polish sheen", "folded crossword newsprint", "Mrs. Rao — Morning Commuter", "Harsha — Platform Guard", "Yash — Tea Pourer"),
    ("observatory", "Cedar Stargazing Deck", "amber flashlight tape", "spiced apple thermos scent", "Aarav — Lens Polisher", "Diya — Meteor Counter", "Kabir — Tripod Builder"),
]

_CASE_ITEMS = [
    "Pocket Brass Compass", "Half-Eaten Mango Tart", "Handwritten Lyric Sheet", "Carved Wooden Owl",
    "Lost Room Keychain", "Vintage Blue Inkwell", "Warm Ginger Biscuit Jar", "Painted Rain Boots",
    "Copper Tea Strainer", "Polaroid Cloud Snapshot", "Striped Wool Scarf", "Lucky Jade Marble",
]

DETECTIVE_CASES = []
for idx in range(1, 116):
    if idx <= len(_CASE_TEMPLATES):
        cat, title, intro, clues, suspects, ans, sol = _CASE_TEMPLATES[idx - 1]
    else:
        k = idx - len(_CASE_TEMPLATES) - 1
        loc_cat, loc_name, clue_a, clue_b, s0, s1, s2 = _CASE_LOCALES[k % len(_CASE_LOCALES)]
        item_name = _CASE_ITEMS[(k // len(_CASE_LOCALES)) % len(_CASE_ITEMS)]
        ans = (idx * 7 + k) % 3
        suspects = [s0, s1, s2]
        culprit_first = suspects[ans].split(" — ")[0]
        title = f"Mystery at {loc_name}: The {item_name}"
        intro = f"At {loc_name}, the prized {item_name.lower()} quietly went missing right between tea service and closing lamps."
        clues = [
            f"Close inspection near the table shows unmistakable traces of {clue_a}.",
            f"Beside the sunlit sill lies evidence of {clue_b}.",
            f"Witnesses recall {culprit_first} smiling mysteriously while carrying a wrapped parcel near the exit.",
        ]
        sol = f"{suspects[ans]} safely tucked the {item_name.lower()} away in protective wrapping as a surprise gesture for tonight's gathering!"
        cat = loc_cat
    DETECTIVE_CASES.append(
        _item(
            "detective_cases",
            idx,
            title,
            cat,
            intro,
            tags=f"detective,{cat},mystery",
            mood="curious",
            diff=["easy", "medium", "tricky"][idx % 3],
            meta={"clues": clues, "suspects": suspects, "answer": ans, "solution": sol},
        )
    )


# ------------------------------------------------------------------ 4. MINI MAVE QUIZZES (115)
_QUIZ_BANK = [
    ("riddles", "easy", "Key With Zero Locks", "What has lots of keys you can press effortlessly, yet cannot open a single wooden door?", ["A locksmith's pocket", "A grand piano", "A crossword grid", "A library drawer"], 1, "Standard 88-key pianos carry 52 white keys and 36 black keys—all music, zero latches!"),
    ("everyday_science", "easy", "Why Rain Smells So Good", "What is the poetic scientific name for the clean earthy aroma when rain drops hit dry warm soil?", ["Helioscent", "Petrichor", "Aerospora", "Humidrift"], 1, "Coined in 1964 by Australian researchers from Greek 'petra' (stone) and 'ichor'!"),
    ("wordplay", "medium", "Backward Equal", "Which everyday five-letter English word still reads identically if you turn it neatly upside down or spin it?", ["LEVEL", "NOON", "SWIMS", "RADAR"], 2, "Write 'SWIMS' cleanly in block letters and rotate 180° — it turns right back into SWIMS!"),
    ("world_wonders", "medium", "Quiet Green Giant", "Approximately what fraction of Earth's oxygen production comes calmly from tiny ocean phytoplankton rather than land forests?", ["About 10%", "Around 25%", "Over 50%", "Nearly 99%"], 2, "Microscopic ocean drifters supply at least half of Earth's breathable oxygen quietly every day!"),
    ("music_film", "easy", "Silent Rest Beat", "In sheet music, what is the brief moment of purposeful silence inside a bar called?", ["Pause", "Rest", "Muted bar", "Breath mark"], 1, "Composers write rests as carefully as notes—silence shapes rhythm just as loudly as sound."),
    ("telugu_culture", "easy", "Warm Welcome Word", "In Telugu, what warm phrase cheerfully translates to 'How are you doing?' to an old friend?", ["Bagunnara?", "Em chesthunnav?", "Vellostha", "Chala bagundi"], 0, "'Bagunnara?' greets elders or friends warmly with care; casual close pals often grin with 'Ela unnav?'"),
    ("cozy_logic", "medium", "The Dark Room Match", "You step into a chilly cabin at midnight holding a single match, beside a lantern, candle, and fireplace. Which lights first?", ["The kerosene lantern", "The dry kindling", "The match itself", "The tall wax candle"], 2, "Before lighting anything around the cabin, the little match itself sparks bright first!"),
    ("riddles", "medium", "Lightest Breaking Thing", "What fragile everyday thing shatters softly the moment you speak its actual name aloud?", ["Thin glassware", "A secret wish", "Deep silence", "Dry autumn leaf"], 2, "Silence exists comfortably right up until someone breaks it with a single syllable."),
    ("everyday_science", "easy", "Honey's Superpower", "Why does sealed pure honey sit in pantry jars for centuries without spoiling?", ["Sugar turns magnetic", "Ultra-low moisture stops microbes", "Bees add plant salt", "Wax keeps heat locked"], 1, "Sealed jars of ancient honey over 3,000 years old are still chemically preserved cleanly!"),
    ("world_wonders", "hard", "Shortest Commercial Flight", "Connecting Westray and Papa Westray in Scotland's Orkney Islands, roughly how fast can the world's briefest scheduled flight land with tailwinds?", ["Under two minutes", "Twelve minutes", "Twenty-five minutes", "Half an hour"], 0, "With favorable island wind, the flight covers 1.7 miles in around 53 seconds!"),
]

_QUIZ_EXTRA_PAIRS = [
    ("riddles", "What travels silently around every continent while happily staying glued to one tidy postcard corner?", ["A compass needle", "A postage stamp", "Moonlight", "A lighthouse beam"], 1, "Postage stamps quietly cross oceans without leaving the corner of the envelope."),
    ("everyday_science", "Why do bananas slightly curve upward toward the sky while growing on palms?", ["Rain pushes them up", "Negative geotropism toward sunlight", "Wind coils stems", "Gravity reverses inside skins"], 1, "Bananas first grow downward then arch up searching for tropical sunshine — negative geotropism!"),
    ("wordplay", "Which English month carries twenty-eight crisp days on every normal or leap calendar?", ["Strictly February", "Only August", "Actually all twelve months", "Every odd month"], 2, "Every single month holds at least twenty-eight days inside it — some simply keep extras!"),
    ("music_film", "Which orchestral string instrument reads music in alto clef most of the time?", ["Cello", "Viola", "Double bass", "Harp"], 1, "The warm middle-voiced viola sits uniquely on the alto C-clef."),
    ("cozy_logic", "If an electric train rolls steadily north at 90 km/h into crisp evening wind heading west, which way blows its coal smoke?", ["South-west", "Dead east", "Zero smoke — it's electric!", "Straight upward"], 2, "Clean electric locomotives don't trail smoke clouds behind them!"),
    ("world_wonders", "Which colorful marine creature sleeps cleanly with one half of its brain alert while swimming?", ["Sea otter", "Bottlenose dolphin", "Clownfish", "Moon jellyfish"], 1, "Unihemispheric sleep lets dolphins surface smoothly for breath even mid-nap."),
    ("telugu_culture", "Which vibrant Andhra & Telangana harvest festival spans Bhogi bonfires, Sankranti kites, and Kanuma feasts?", ["Ugadi", "Makar Sankranti", "Bonalu", "Bathukamma"], 1, "Three joyful January days filled with rangoli muggulu, sugarcane, and rooftop kite duels!"),
    ("everyday_science", "Why does warm tea often appear slightly brighter right after adding a squeeze of fresh lemon?", ["Citrus acid shifts tea polyphenols lighter", "Sugar reflects lamps", "Steam thins tannins", "Lemon cools bubbles"], 0, "Acidity lowers pH, changing theaflavin molecules from deep mahogany into glowing amber!"),
    ("riddles", "The more carefully you take away from me with every shovel, the larger I quietly grow. What am I?", ["A snowdrift", "A garden hole", "A tall shadow", "An echo"], 1, "Scooping soil out deepens and widens a hole every time."),
    ("wordplay", "Which word stays spelled completely incorrectly in every honest dictionary?", ["Misspell", "Incorrectly", "Awkward", "Typo"], 1, "Look closely — 'Incorrectly' is literally spelled I-N-C-O-R-R-E-C-T-L-Y!"),
    ("music_film", "In Studio Ghibli's cozy worlds, who composed the iconic sweeping scores for Spirited Away and My Neighbor Totoro?", ["Ryuichi Sakamoto", "Joe Hisaishi", "Yoko Kanno", "Nobuo Uematsu"], 1, "Joe Hisaishi's tender piano and strings carry half the warmth of those classics."),
    ("world_wonders", "Which tiny feathered flyer is the only known bird capable of gliding smoothly straight backward?", ["Barn swallow", "Hummingbird", "Kingfisher", "Skylark"], 1, "Figure-eight wingbeats let hummingbirds hover, dart left, or reverse cleanly away from blooms."),
    ("cozy_logic", "A chef drops a silver earring straight into full black coffee without splashing, yet pulls it back completely dry. How?", ["Fast tweezers", "Whole coffee beans in the mug!", "Thick espresso foam", "Magnetic coaster"], 1, "The mug held dry roasted coffee beans waiting for the morning grinder!"),
    ("everyday_science", "Why do cats occasionally slowly blink directly at humans from across a sofa?", ["Mild eye dry spell", "Trust & calm affection signal", "Counting dust motes", "Checking shadows"], 1, "Feline behaviorists call it a 'kitty kiss'—returning a slow blink lowers tension cleanly."),
    ("telugu_culture", "Which fragrant South Indian morning filter-coffee vessel slows hot brew drip by drip into strong decoction?", ["Brass dabara", "Stainless coffee filter", "Copper samovar", "Clay kullad"], 1, "Traditional two-chamber stainless filters steep rich chicory coffee smoothly before frothing in dabara-tumbler!"),
]

QUIZZES = []
_ALL_Q = []
for row in _QUIZ_BANK:
    cat, diff, title, q, opts, ans, fact = row
    _ALL_Q.append((cat, diff, title, q, opts, ans, fact))
for i, row in enumerate(_QUIZ_EXTRA_PAIRS):
    cat, q, opts, ans, fact = row
    diff = ["easy", "medium", "hard"][i % 3]
    _ALL_Q.append((cat, diff, f"{cat.replace('_', ' ').title()} Check #{i + 1}", q, opts, ans, fact))

_EXTRA_FACTS = [
    ("everyday_science", "Octopus Heartbeat", "How many beating hearts calmly circulate blood inside an octopus?", ["1", "2", "3", "5"], 2, "Two hearts pump gills while a third keeps circulating cleanly across its eight clever arms!"),
    ("world_wonders", "Whispering Gallery", "What shape makes vaulted domes carry soft whispers crisply all the way to the opposite wall?", ["Flat ceiling", "Elliptical / curved arch", "Jagged slate", "Square timber"], 1, "Sound waves graze curved masonry continuously with zero chaotic scatter."),
    ("riddles", "Zero-Foot Runner", "What runs tirelessly down mountain valleys all year yet owns not a single foot or shoe?", ["Cool breeze", "A clear river", "Clock hand", "Morning dew"], 1, "Rivers run cheerfully around smooth boulders from spring source right to sea."),
    ("wordplay", "Vowel Champion", "Which common five-letter queue word sounds exactly identical even if you calmly drop its final four letters?", ["AISLE", "QUEUE", "GHOST", "PSALM"], 1, "'Q' still pronounces 'Queue' effortlessly solo!"),
    ("music_film", "440 Hz Standard", "Which gentle musical note serves universally as orchestra concert tuning pitch?", ["Middle C", "Concert A (A4)", "F-sharp", "Low G"], 1, "Oboes give crisp 440 Hz A4 so forty string instruments settle smoothly together."),
    ("cozy_logic", "Heavy Pair Puzzle", "Which weighs noticeably more on balanced kitchen scales: one full kilogram of fluffy wool or one kilogram of brass marbles?", ["Brass marbles", "Equal — both weigh one kilogram!", "Fluffy wool", "Depends on altitude"], 1, "Density changes size, never total weight — both balance evenly at 1,000 grams!"),
    ("telugu_culture", "Sweet Pootharekulu", "Which famously wafer-thin rice-starch sweet hails from Atreyapuram wrapped like delicate edible paper?", ["Ariselu", "Pootharekulu", "Bobbatlu", "Gavvalu"], 1, "Crisp paper-thin rice sheets folded gently with powdered jaggery, ghee, and pistachios!"),
    ("riddles", "Always Ahead", "What constantly sits calmly right ahead of you every morning yet remains impossible to see with binoculars?", ["Horizon fog", "Your tomorrow", "Sunrise light", "Distant hill"], 1, "Tomorrow arrives exclusively one present sunrise at a time."),
    ("everyday_science", "Why Stars Twinkle", "What causes distant steady stars to shimmer cheerfully like candle flames overhead?", ["Solar flares", "Earth's shifting atmosphere", "Moon reflections", "Satellite wakes"], 1, "Air pockets of varying temperature bend pinpoint starlight slightly as winds drift high above."),
    ("world_wonders", "Floating Giant", "If you magically dropped Saturn into a giant cosmic bathtub of water, what surprisingly happens?", ["Sinks fast", "Actually floats — density under water!", "Dissolves saltily", "Splits in two"], 1, "Saturn's average gas-and-ice density is roughly 0.69 g/cm³ — lighter than calm pond water!"),
]
_ALL_Q.extend((cat, ["easy", "medium", "hard"][i % 3], title, q, opts, ans, fact) for i, (cat, title, q, opts, ans, fact) in enumerate(_EXTRA_FACTS))

_ROUND_WORDS = ["Warmup", "Espresso", "Twilight", "Breeze", "Lantern", "Velvet", "Starlight", "Cozy"]
for idx in range(1, 116):
    cat, diff, title, q, opts, ans, fact = _ALL_Q[(idx - 1) % len(_ALL_Q)]
    if idx > len(_ALL_Q):
        rw = _ROUND_WORDS[(idx - 1) % len(_ROUND_WORDS)]
        title = f"{title} ({rw} Round {idx})"
    QUIZZES.append(
        _item(
            "quizzes",
            idx,
            title,
            cat,
            q,
            tags=f"quiz,{cat},{diff}",
            mood="curious",
            diff=diff,
            meta={"options": opts, "answerIndex": ans, "funFact": fact},
        )
    )


# ------------------------------------------------------------------ 5. GAME VARIATIONS (115 across Courtroom, Would You Rather, Build Day, Mave.exe, Catch, Memory)
_GAME_VARIATION_SEEDS = [
    ("courtroom", "silly", "The Unmatched Sock Conspiracy", "Did you knowingly step out wearing one navy rib sock and one charcoal sock claiming 'minimalist asymmetry'?", {"verdictGood": "Acquitted for effortless confidence — trendsetter fee waived!", "verdictPlayful": "Sentenced to wearing silly mismatched socks cheerfully all Friday."}),
    ("courtroom", "playful", "Crimes Against Snooze Button", "Defendant stands accused of setting four alarms five minutes apart 'just to appreciate sleeping cleanly between bells.'", {"verdictGood": "Cleared on grounds of cozy self-care math.", "verdictPlayful": "Probation: one immediate glass of cool water upon morning chimes."}),
    ("courtroom", "goofy", "Midnight Fridge Loitering", "CCTV confirms you opened the glowing refrigerator twice inside three minutes hoping new pastries materialized.", {"verdictGood": "Not guilty — optimism is legally encouraged here.", "verdictPlayful": "Fined one delicious warm biscuit owed to tomorrow's tea break."}),
    ("would_you_rather", "calm", "Rainy Cafe vs Mountain Cabin", "Spend an unhurried rainy Sunday tucked in a window cafe with ginger tea, or high inside a quiet pine wood cabin?", {"choiceA": "Rainy Window Cafe (warm buzz & book)", "choiceB": "Mountain Pine Cabin (woodstove & quiet mist)"}),
    ("would_you_rather", "playful", "Infinite Warm Bread vs Perfect Playlists", "Guarantee bakery bread is forever crisp-warm every morning, or always hear your dream song the exact second you put headphones on?", {"choiceA": "Forever Fresh Bakery Crust", "choiceB": "Psychic Playlist Queue"}),
    ("would_you_rather", "curious", "Read Minds of Cats vs Speak Fluent Birdsong", "Understand every sly dramatic thought your neighborhood cat thinks, or casually gossip with sparrows on balcony rails?", {"choiceA": "Translate Cat Monologues", "choiceB": "Chat With Morning Sparrows"}),
    ("build_day", "happy", "Slow Monsoon Sunday Blueprint", "Design your ideal slow restorative Sunday around three anchors: beverage, small craft, and golden-hour wind-down.", {"slots": ["Masala Ginger Chai", "Rain-soaked Novel Chapter", "Warm Balcony Breeze"]}),
    ("build_day", "calm", "Quiet Recharge Weekday", "Reorder an overwhelming busy afternoon using low-friction comforts that require zero extra spending.", {"slots": ["Cold Lemon Water", "Favorite Lofi Instrumental", "Early Lamp-Lit Supper"]}),
    ("mave_exe", "goofy", "KERNEL ERROR: Chai Level Critical", "Mini Mave's cozy processor detected dangerously low lightheartedness—dispatch immediate bad pun patch!", {"patchOptions": ["Deploy Dad-Joke Hotfix", "Reboot Into Dance Mode", "Install Warm Blanket Driver"]}),
    ("mave_exe", "playful", "GLITCH 404: Monday Enthusiasm Missing", "Attempting gentle override with upbeat whistle routine and zero urgent inbox scanning.", {"patchOptions": ["Skip Directly to Snack Time", "Summon Mini Mave Thumbs-Up", "Run Deep-Breath Defrag"]}),
    ("memory_theme", "calm", "Botanical Tea Cards", "Pair quiet garden leaves, terracotta teapots, brass lamps, and rain droplets at your own soothing pace.", {"palette": "sage-cream"}),
    ("catch_theme", "happy", "Midnight Firefly Catch", "Catch floating warm golden lanterns and positive whispers while gently dodging grumpy storm clouds!", {"accent": "amber"}),
]

_G_VAR_PREFIXES = ["Morning", "Evening", "Cozy", "Velvet", "Pocket", "Sunday", "Moonlit", "Monsoon", "Lantern", "Breezy"]
GAME_VARIATIONS = []
for idx in range(1, 116):
    cat, mood, title, body, meta = _GAME_VARIATION_SEEDS[(idx - 1) % len(_GAME_VARIATION_SEEDS)]
    if idx > len(_GAME_VARIATION_SEEDS):
        pref = _G_VAR_PREFIXES[(idx - 1) % len(_G_VAR_PREFIXES)]
        title = f"{pref} {title} #{idx}"
        body = f"[{pref} Edition] {body}"
    GAME_VARIATIONS.append(_item("game_variations", idx, title, cat, body, tags=f"game,{cat},{mood}", mood=mood, diff=["easy", "medium", "fun"][idx % 3], meta=meta))
