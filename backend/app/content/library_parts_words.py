"""Structured word, humor, poem, compliment & conversation collections:
jokes_prompts (220), poems_shayari (120), compliments (120), conversation_starters (165).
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


# ------------------------------------------------------------------ 6. JOKES & SILLY PROMPTS (220)
_JOKE_LIST = [
    ("pun", "goofy", "Tired Bicycle", "Why couldn't the sunny yellow bicycle stand up by itself on Tuesday morning? Because it was two-tired!"),
    ("observation", "playful", "Spoon Conspiracy", "Why does washing a single curved spoon under fast tap water always turn the kitchen into a splash zone? Physics just enjoys comedy."),
    ("mave_quip", "goofy", "Pocket Lint CEO", "I checked my digital pockets and found three invisible puns, one spare wink, and zero regrets."),
    ("wordplay", "silly", "Calendar Diet", "I tried going on an ultra-strict calendar diet last month—turns out eating too many dates is fine."),
    ("chai_time", "happy", "Tea Leaf Gossip", "Why did the masala chai spill slightly onto the saucer? It heard there was steep competition."),
    ("pun", "playful", "Calm Bread", "What did the warm buttered toast tell the stressed-out alarm clock? 'Loaf around a little, life isn't a sprint!'"),
    ("observation", "bored", "Tab Collector", "Having thirty-eight open browser tabs isn't disorganization—it's keeping my future curiosity hydrated."),
    ("mave_quip", "happy", "Digital Nap", "Don't tell the server monitor, but my idle breathing clip is basically an Olympic micro-nap."),
    ("silly_scenario", "goofy", "Diplomatic Pigeon", "If pigeons ever started texting humans, 90% of messages would strictly say: 'saw a crisp fry near bench 4, advise asap.'"),
    ("wordplay", "playful", "Musical Vegetable", "Why do string orchestras avoid carrying turnips backstage? Nobody wants accidental dropped beets!"),
    ("pun", "silly", "Ambitious Ladder", "Why did the short wooden stepladder earn a workplace award? Always looking up and taking things one rung at a time!"),
    ("chai_time", "goofy", "Filter Coffee Physics", "Filter coffee before 9 AM isn't a beverage; it's a polite patch update for loading facial expressions."),
    ("observation", "playful", "USB Flip Law", "No matter how carefully you inspect a USB plug first, it mathematically exists in three distinct wrong orientations."),
    ("mave_quip", "caring", "Pocket Umbrella Logic", "Carrying an umbrella guarantees bright clear blue skies—staying heroic is hard work."),
    ("silly_scenario", "goofy", "Cat Tax Collector", "House cats sit straight on your open notebook solely to remind humanity who actually owns sunny patches."),
    ("wordplay", "playful", "Polite Pencil", "What does a newly sharpened yellow pencil say before sketching? 'Look sharp, we're drawing a good crowd!'"),
    ("pun", "happy", "Calm Mushroom", "Why did every forest animal invite the mushroom over for Friday tea? Because he was genuinely a fun-gi!"),
    ("observation", "bored", "Grocery List Paradox", "Go shopping hungry with a crisp list of four items and watch two mysterious boxes of cookies sneak home anyway."),
    ("chai_time", "playful", "Biscuit Courage", "Tea biscuit dipping takes steadier hands than disarming laser traps in spy thrillers."),
    ("mave_quip", "goofy", "Shoe Knot Magic", "Notice how shoelaces stay double-knotted until the exact rain puddle outside an important door."),
    ("pun", "silly", "Cold Snowman", "What do polite snowmen swap when checking on friends midwinter? Warm smiles—wait, carefully from six feet away!"),
    ("wordplay", "playful", "Shy Tomato", "Why did the bright cherry tomato blush right next to the salad dressing? Because it saw the bowl tossing!"),
    ("silly_scenario", "goofy", "Toast Geometry", "Why does buttered toast fall butter-side down strictly onto clean rugs while landing face-up everywhere else?"),
    ("observation", "happy", "Midnight Fridge Light", "Refrigerator bulbs work harder at 1:15 AM than most office ceiling lights do all week."),
    ("pun", "playful", "Cheerful Cloud", "What does a soft cumulus cloud wear under crisp blue skies? Thunderwear on spicy afternoons!"),
    ("mave_quip", "happy", "Hair Day Physics", "Even my digital hair settles cleanly when I stand near the garden breeze; humidity can't touch shaders."),
    ("wordplay", "silly", "Bookworm Math", "Why was the algebra workbook sighing loudly near closing bell? Too many unsolved problems weighing down its spine!"),
    ("chai_time", "playful", "Ginger Shot Wisdom", "Fresh crushed ginger in evening chai gently convinces stubborn winter fog to pack its bags."),
    ("observation", "bored", "Printer Mood", "Paper printers never panic until you genuinely need one single tidy page printed two minutes before leaving."),
    ("silly_scenario", "goofy", "Goldfish Novel", "If goldfish kept tiny waterproof diaries: 'Ooh neat pink castle! Wait—gasp! A giant neat pink castle!'"),
]

_JOKE_FORMATS = [
    ("pun", "playful", "Quick Word Groaner", "Wait for it..."),
    ("observation", "happy", "Everyday Irony", "Notice how true this feels:"),
    ("mave_quip", "goofy", "Maverick Aside", "Mini Mave leaned in to say:"),
    ("silly_scenario", "silly", "Tiny Imagine This", "Picture this briefly:"),
    ("chai_time", "calm", "Tea Break Chuckle", "Best paired with warm tea:"),
    ("wordplay", "curious", "Pocket Wordplay", "Light tongue teaser:"),
]

_JOKE_SECOND_BATCH = [
    ("Avocado Timing", "Ripe avocados hold a strict forty-second prime window between concrete boulder and soft toast spread."),
    ("Silent Mic Check", "Saying 'Wait, can you hear me now?' twice at the start of every video call is practically international anthem."),
    ("Blanket Corner Mystery", "Square blankets magically turn sideways exclusively at 2 AM until nobody knows which edge fits ankles."),
    ("Optimistic Cart", "Putting kale beside dark chocolate cake in the basket calls for balanced nutritional diplomacy."),
    ("Escalator Exercise", "Walking slightly faster up a working escalator feels like unlocking secret athletic velocity."),
    ("Keyboard Crumbs", "Mechanical keyboards quietly save tiny archaeological spice clues from three Tuesdays of focused snacking."),
    ("Sunburn Alibi", "Cats sleeping half in sunbeams and half in shade look like warm pastries baking unevenly."),
    ("Pen Cap Hunt", "Every blue pen loses its matching cap within twenty-four hours and immediately borrows an orange stranger."),
    ("Elevator Silence", "Everyone staring intently upward at changing floor numbers like it's thrilling live theater."),
    ("Sock Odyssey", "Dryer drums must hold a secret interdimensional treaty exchanging odd socks for pocket safety pins."),
    ("Coffee Bean Pep Talk", "Espresso beans undergo intense pressure only to lift sleepy afternoons gently onto their feet."),
    ("Haircut Gravity", "Freshly trimmed bangs always convince friends to check twice whether something subtly leveled up."),
    ("Tupperware Lid Swap", "Kitchen cabinets hold thirty plastic containers and thirty-seven suspicious lids belonging to zero of them."),
    ("Pillow Flip Engineering", "Turning a warm pillow over at midnight produces instant chilly alpine luxury."),
    ("Playlist Skipper", "Pressing 'skip' seven times while insisting you genuinely love every song on that shuffle list."),
    ("Sneaker Squeak Solo", "Wet shoes walking down quiet polished library hallways perform loud involuntary jazz solos."),
    ("Micro-Nap Lie", "'I'm only resting my eyes for eight peaceful minutes' — famous last phrase before waking up in 2042."),
    ("Umbrella Wind Flip", "Gusty monsoon wind flipping umbrellas inside out so everyone briefly looks like a surprised tulip."),
    ("Snack Crinkle Volume", "Trying to peel a loud foil candy wrapper quietly during suspenseful quiet theater scenes."),
    ("Dog Stick Pride", "Every small puppy prancing down sidewalks clutching a fallen oak branch twice its body weight."),
    ("Tea Biscuit Countdown", "Checking how close a soft cookie can kiss hot ginger tea without vanishing silently to the bottom."),
    ("Charging Cord Magic", "Even tangled in dark bedrooms, phone charger cords somehow knot themselves cleanly overnight."),
    ("Map Spin Strategy", "Turning your phone slowly in complete circles outside a station just so the blue direction arrow cooperates."),
    ("Butter Knife Diplomacy", "Leaving just enough butter on cold toast before realizing the knife scooped nothing twice."),
    ("Alarm Arithmetic", "Doing Olympic calculus at 6:48 AM calculating whether skipping toast buys nine glorious extra minutes."),
    ("Cloud Shape Jury", "Firmly asserting that an ordinary tall grey cloud looks distinctly like a fedora-wearing llama."),
    ("Pen Scribble Test", "Drawing frantic tiny loop-de-loops on corner receipts strictly to convince dry pens to cooperate."),
    ("Microwave Waiting", "Standing hypnotized before a spinning glass tray as if the burrito needs live moral cheering."),
    ("Raindrop Race", "Cheering passionately for left windowpane droplet #2 to merge smoothly with corner droplet #5."),
    ("Receipt Origami", "Stuffing four crumpled coffee receipts deep into winter pockets only to rediscover them next August."),
]

JOKES_PROMPTS = []
for idx in range(1, 221):
    if idx <= len(_JOKE_LIST):
        cat, mood, title, body = _JOKE_LIST[idx - 1]
    else:
        k = idx - len(_JOKE_LIST) - 1
        pair = _JOKE_SECOND_BATCH[k % len(_JOKE_SECOND_BATCH)]
        fmt = _JOKE_FORMATS[(k // len(_JOKE_SECOND_BATCH)) % len(_JOKE_FORMATS)]
        cat, mood, _, lead = fmt
        edition = (k // (len(_JOKE_SECOND_BATCH) * len(_JOKE_FORMATS))) + 1
        suffix = f" (Take {edition})" if edition > 1 else ""
        title = f"{pair[0]}{suffix}"
        body = f"{lead} {pair[1]}"
    JOKES_PROMPTS.append(_item("jokes_prompts", idx, title, cat, body, tags=f"humor,{cat},{mood}", mood=mood))


# ------------------------------------------------------------------ 7. ORIGINAL SHORT POEMS & SHAYARI (120)
_POEM_SEEDS = [
    ("shayari", "calm", "Chai Ki Bhaap", "Khidki pe barish ki boondein thehar gayin,\nChai ki bhaap mein saari thakan pighal gayi.", "Raindrops paused cleanly on window glass; tiredness melted into rising tea steam."),
    ("haiku", "calm", "Afternoon Kettle", "Kettle whispers low,\nSunlight squares cross wooden floors,\nToday breathes easy.", "Original twilight haiku."),
    ("shayari", "happy", "Narm Dhoop", "Subah ki pehli kiran ne bas itna kaha,\nKal ki fikr chhod, aaj abhi naya hai.", "Morning light gently murmured: leave yesterday outdoors, today starts clean."),
    ("telugu_verse", "calm", "Mellati Gaali", "Chinnaga veeche gaali cheppindi okkate,\nVegam kanna prashanthatha ekkuva dooram teesukelthundi.", "A gentle breeze taught one thing: steadiness carries you further than haste."),
    ("short_poem", "thoughtful", "Window Seat Grace", "Nothing on the schedule asked for wonder today,\nyet the mango tree caught sunset amber\nand held it free for anyone glancing up.", "Original window-seat miniature."),
    ("shayari", "friendship", "Dostana Sukoon", "Dooriyon se kam nahi hota kuch logon ka asar,\nYaad aate hi chehre pe narm hansi aa jaati hai.", "Distance softens nothing real; a memory alone summons an effortless warm smile."),
    ("haiku", "playful", "Paper Boat", "Folded notebook page,\nSteers past pebbles down the curb,\nCaptain for five yards.", "Original monsoon haiku."),
    ("short_poem", "caring", "Lighter Baggage", "Leave half those imaginary trials outside the porch;\ntomorrow rarely wears the heavy coat\nyour midnight worry tailored for it.", "Original quiet encouragement."),
    ("shayari", "overwhelmed", "Patthar aur Nadi", "Nadi ne pattharon se shikayat nahi ki,\nApni raah bana ke samandar se jaa mili.", "Rivers rarely argue with stubborn rocks; they curve gracefully right toward ocean tide."),
    ("telugu_verse", "happy", "Santhosha Chukka", "Oka chinna navvu, oka cup vellulli rasam leda coffee,\nPrapancham motham okkasari narmanga maaruthundi.", "One easy laugh and a warm cup—suddenly the whole evening softens nicely."),
]

_POEM_MOTIFS = [
    ("Monsoon Balcony", "Rain taps slate rails in uneven morse,\ncool air slips past linen curtains,\nand tea settles every noisy hour."),
    ("Warm Lamplight", "Amber corners soften harsh edges,\nquiet music fills an uncluttered room,\nrest finally takes off its coat."),
    ("Quiet Courtyard", "Shadows lengthen calmly over warm tiles,\nsparrows argue politely for rooftop crumbs,\nevening unpacks without a clock."),
    ("Midnight Desk", "Close the notebook halfway through uncertainty;\nanswers steep cleanly overnight\nlike cardamom left inside warm milk."),
    ("Morning Train", "Tea vendors whistle down misty rails,\nsunrise paints empty yellow stations gold,\nhope boards lightly without heavy luggage."),
    ("Distant Shore", "Waves return every pebble smoothly polished;\nsome slow seasons quietly round off\nsharp corners we carried too long."),
    ("Old Sweater", "Soft sleeves remember winter evenings\nwhen friends laughed loudly around shared bowls\nuntil streetlamps faded pale."),
    ("Crisp Paper", "Start midway down an ordinary page;\nno rule requires pristine margins\nfor a good story to bloom honestly."),
    ("Evening Chai", "Ginger slices simmer beside cardamom pods;\none fragrant mug fixes three stubborn headaches\nno calendar reminder helped."),
    ("Calm Breath", "Inhale crisp light through an open frame,\nexhale hurry back onto passing winds,\nkeep only what genuinely glows warm."),
]

POEMS_SHAYARI = []
for idx in range(1, 121):
    if idx <= len(_POEM_SEEDS):
        cat, mood, title, verse, note = _POEM_SEEDS[idx - 1]
    else:
        k = idx - len(_POEM_SEEDS) - 1
        motif = _POEM_MOTIFS[k % len(_POEM_MOTIFS)]
        round_n = (k // len(_POEM_MOTIFS)) + 1
        cats = ["short_poem", "shayari", "haiku", "telugu_verse"]
        cat = cats[(idx + round_n) % len(cats)]
        mood = ["calm", "thoughtful", "happy", "caring"][idx % 4]
        title = f"{motif[0]} · Folio {idx}"
        verse = motif[1]
        note = "Original · written for Smile"
    POEMS_SHAYARI.append(_item("poems_shayari", idx, title, cat, verse, tags=f"poetry,{cat},{mood}", mood=mood, meta={"attribution": "Original · written for Smile", "note": note}))


# ------------------------------------------------------------------ 8. COMPLIMENTS & KIND MESSAGES (120)
_COMPLIMENT_SEEDS = [
    ("notice", "caring", "Gentle Room Presencer", "People instinctively breathe a little easier when you walk into a tense or noisy room."),
    ("encouragement", "happy", "Steady Quiet Worker", "Your habit of patiently sorting messy details without seeking fanfare carries entire groups forward."),
    ("craft", "inspired", "Taste & Care", "Notice how naturally you catch subtle details most hurried eyes skim completely past."),
    ("warmth", "caring", "Safe Listener", "Friends trust telling you unfinished thoughts precisely because you never turn vulnerability into gossip."),
    ("humor", "playful", "Impeccable Comic Timing", "Your dry little asides land effortlessly right when everyone secretly needed tension popped."),
    ("presence", "calm", "Zero Pretense Energy", "There's something wonderfully refreshing about how you don't put on fake theater to stay liked."),
    ("notice", "happy", "Memory Keeper", "Remembering someone's small favorite tea or passing comment makes people feel unmistakably seen."),
    ("encouragement", "tired", "Quiet Resilience", "Walking calmly through difficult months while still keeping your kindness intact takes real backbone."),
    ("craft", "inspired", "Curious Mind", "Your habit of gently asking one more thoughtful 'why?' uncovers bright ideas others miss."),
    ("warmth", "caring", "Unspoken Support", "Half of what makes being around you pleasant is knowing you root genuinely for people's wins."),
    ("humor", "happy", "Contagious Grin", "Wait till you realize how fast your relaxed laugh sets shy strangers completely at ease."),
    ("presence", "calm", "Grounded Anchor", "When schedules spin noisily sideways, your steady voice lowers everyone's pulse cleanly."),
]

_COMPLIMENT_PHRASES = [
    ("Noticeably Thoughtful", "notice", "You put silent extra care into things nobody even knew to check, and it quietly shows."),
    ("Warm Everyday Anchor", "presence", "Sitting beside you over plain coffee makes ordinary afternoons feel subtly memorable."),
    ("Quiet Courage", "encouragement", "Starting gently even while uncertain proves far braver than loud swagger ever does."),
    ("Sharp Taste", "craft", "Your instinct for clean color, rhythm, or phrasing raises the quality of whatever you touch."),
    ("Easy Company", "warmth", "Even quiet five-minute gaps never feel stiff or awkward when you're in the conversation."),
    ("Playful Spark", "humor", "You carry the rare talent of keeping jokes warm without ever making anyone the butt of tension."),
    ("Dependable Warmth", "encouragement", "Folks close to you know they won't need dramatic speeches just to receive honest help."),
    ("Generous Attention", "presence", "Putting your phone face-down while someone speaks is quiet royalty around here."),
    ("Bright Resilience", "encouragement", "Every knock you picked yourself back up from left more kindness in you, not bitterness."),
    ("True Original", "craft", "Nobody else strings odd small observations together quite the charming way your mind does."),
]

COMPLIMENTS = []
for idx in range(1, 121):
    if idx <= len(_COMPLIMENT_SEEDS):
        cat, mood, title, body = _COMPLIMENT_SEEDS[idx - 1]
    else:
        k = idx - len(_COMPLIMENT_SEEDS) - 1
        title_base, cat, body = _COMPLIMENT_PHRASES[k % len(_COMPLIMENT_PHRASES)]
        turn = (k // len(_COMPLIMENT_PHRASES)) + 1
        title = f"{title_base} · Note {idx}"
        if turn > 1:
            body = f"{body} (Reminder #{turn}: keep trusting that steady goodness.)"
        mood = ["caring", "happy", "calm", "inspired"][idx % 4]
    COMPLIMENTS.append(_item("compliments", idx, title, cat, body, tags=f"kindness,{cat},{mood}", mood=mood))


# ------------------------------------------------------------------ 9. CONVERSATION STARTERS (165)
_STARTERS_RAW = [
    ("playful", "playful", "Childhood Snack Hall of Fame", "If you could reopen one discontinued childhood snack or candy shop strictly for tonight, what's sitting on the top shelf?"),
    ("thoughtful", "calm", "Quiet Evening Luxury", "What completely inexpensive fifteen-minute habit secretly makes your whole week noticeably smoother?"),
    ("creative", "inspired", "Pocket Island Shop", "If we opened a sleepy wooden bookstore-cafe on a rainy cliff, what three items would live near the register?"),
    ("hypothetical", "curious", "Instant Skill Download", "If you woke up fluent tomorrow in one peaceful everyday craft—pottery, violin, botany, or pastry—which wins first?"),
    ("everyday", "happy", "Current Comfort Song", "Which song right now feels like rolling down car windows along a cool green highway at sunset?"),
    ("telugu_hi", "warm", "Favorite Rainy Food", "Cloudburst hits right outside at 5 PM—are we ordering hot mirchi bajji, crispy samosas, or thick filter coffee first?"),
    ("playful", "goofy", "Unpopular Cozy Opinion", "What harmless everyday preference would you calmly defend in Mini Mave's courtroom? (Mine: cold pizza beats soggy warm pizza.)"),
    ("thoughtful", "calm", "Underrated Kindness", "What tiny forgettable favor did someone do for you years ago that you randomly smile remembering?"),
    ("creative", "curious", "Color of Today", "If today's morning carried a specific paint-chip name instead of Tuesday, what should the label read?"),
    ("hypothetical", "happy", "Zero-Alarm Bonus Day", "Tomorrow gets magically slipped in between Thursday and Friday with zero responsibilities owed—how do those first three hours go?"),
    ("everyday", "tired", "Instant Battery Recharger", "When energy tanks around 4 PM, what tiny 5-minute reset rescues you faster than willpower?"),
    ("thoughtful", "inspired", "Secret Teacher", "Which oddly small movie scene, lyric, or overheard remark quietly shaped a habit you still keep?"),
    ("playful", "happy", "Dream Mascot Sidekick", "If a tiny polite animal followed you politely carrying spare umbrellas, would it be a duck, red panda, or sleepy hound?"),
    ("creative", "thoughtful", "Museum of Tiny Wins", "If we built a tiny sunlit room celebrating your proudest unapplauded everyday moments, what frame hangs front-and-center?"),
    ("everyday", "calm", "Favorite Corner Seat", "Window booth watching street rain, sunny garden bench, or plush corner sofa with zero overhead light?"),
]

_STARTER_TOPICS = [
    ("playful", "What's the funniest completely harmless misunderstanding you still chuckle about?"),
    ("thoughtful", "Which ordinary part of daily life feels strangely magical once you notice it closely?"),
    ("creative", "Imagine designing a cozy room from scratch—what sound or scent enters the door first?"),
    ("hypothetical", "If you could borrow a friend's carefree memory for one Sunday afternoon just to feel it firsthand, what type of day is it?"),
    ("everyday", "What tiny chore feels weirdly soothing once good acoustic music plays softly nearby?"),
    ("playful", "Which ridiculous snack pairing actually tastes weirdly glorious when nobody is judging?"),
    ("thoughtful", "What habit did twenty-something or younger you swear you'd never keep that quietly became a favorite?"),
    ("creative", "If your current playlist turned into a cozy neighborhood cafe interior, what furniture stands inside?"),
    ("hypothetical", "Wait—you inherit a tiny red postbox on an island cliff that sends postcards straight to past chapters. What brief note goes in?"),
    ("everyday", "Notice any tiny sound lately—rain gutters, wind chimes, coffee fizz—that felt instantly grounding?"),
]

_STARTER_LENSES = ["tea-table", "twilight", "cafe", "garden", "window", "rainy", "morning", "weekend", "calm", "lively", "nostalgic", "curious", "bold", "quiet", "sunny"]
CONVERSATION_STARTERS = []
for idx in range(1, 166):
    if idx <= len(_STARTERS_RAW):
        cat, mood, title, prompt = _STARTERS_RAW[idx - 1]
    else:
        k = idx - len(_STARTERS_RAW) - 1
        cat, prompt = _STARTER_TOPICS[k % len(_STARTER_TOPICS)]
        lens = _STARTER_LENSES[(k // len(_STARTER_TOPICS)) % len(_STARTER_LENSES)]
        title = f"{lens.title()} Spark · #{idx}"
        prompt = f"({lens.title()} angle #{idx}) {prompt}"
        mood = ["curious", "calm", "playful", "happy"][idx % 4]
    CONVERSATION_STARTERS.append(_item("conversation_starters", idx, title, cat, prompt, tags=f"chat,{cat},{mood}", mood=mood))
