"""Smile's activity content — one source of truth, served by GET /api/activities.

Voice: warm, short, Telugu-English where it's natural. No pressure, no diagnosis, no toxic positivity, nothing romantic.
"""
from __future__ import annotations

ACTIVITIES = [
    {"id": "happiness", "title": "Random happiness", "kind": "generator", "blurb": "One tiny, doable happy thing for right now."},
    {"id": "questions", "title": "Fun questions", "kind": "generator", "blurb": "Silly questions with no wrong answers."},
    {"id": "challenges", "title": "Tiny challenges", "kind": "list", "blurb": "Thirty-second missions. Optional, always."},
    {"id": "compliments", "title": "Unexpected compliments", "kind": "generator", "blurb": "Nice things, said plainly."},
    {"id": "moods", "title": "Mood corner", "kind": "picker", "blurb": "Pick a mood and Mini Mave goes along with it."},
    {"id": "quiz", "title": "Which snack are you?", "kind": "quiz", "blurb": "Five questions, zero science."},
    {"id": "would_you_rather", "title": "Would you rather", "kind": "game", "blurb": "Two choices, both slightly ridiculous."},
    {"id": "emoji_riddles", "title": "Emoji riddles", "kind": "game", "blurb": "Guess the thing from the emojis."},
    {"id": "petal_catch", "title": "Catch the petals", "kind": "game", "blurb": "Tap the petals before they land. Twenty seconds."},
    {"id": "mave_says", "title": "Mave says", "kind": "game", "blurb": "Watch the flowers light up, then repeat the pattern."},
    {"id": "morning", "title": "Good morning", "kind": "moment", "blurb": "A soft start to the day."},
    {"id": "goodnight", "title": "Goodnight", "kind": "moment", "blurb": "A slow, quiet goodbye to the day."},
]

HAPPINESS = [
    "Make your next drink a little fancy — a slice of lemon, a fun cup, anything.",
    "Open the window and find the nicest thing you can see from it.",
    "Play one song you loved when you were fourteen. Full volume if allowed.",
    "Text someone a photo that made you laugh this year. No caption needed.",
    "Stretch like a cat waking up. Slowly. Dramatically.",
    "Write down one thing you're looking forward to, even if it's just dinner.",
    "Eat something slowly enough to actually taste it.",
    "Find the softest thing within reach. Hold it for ten seconds. That's it.",
    "Say thank you to someone who won't expect it.",
    "Look up a photo of a baby elephant. You're welcome.",
    "Tidy one tiny corner. Just one. Admire it.",
    "Hum something. Anything. Badly is fine.",
    "Step outside for one minute and notice the sky's colour today.",
    "Re-read a message that once made you smile.",
    "Put on socks that don't match. Small rebellion.",
]

FUN_QUESTIONS = [
    "If your chai could talk, what would it complain about?",
    "Which vegetable would win a dance battle? Defend your answer 😄",
    "You can rename one day of the week. Which one, and what's the new name?",
    "What's the most dramatic thing a cloud could say?",
    "If you were a biryani, what would your secret ingredient be?",
    "Describe your mood as a weather report.",
    "Your pillow gets one superpower. What is it?",
    "Which emoji are you today, honestly?",
    "If auto-rickshaws had theme songs, what would they sound like?",
    "Invent a festival. What's it called and how do people celebrate?",
    "A tiny dragon moves into your kitchen. First thing it cooks?",
    "If you could add one rule to the world, what would it be?",
    "Pick a song that should play every time you enter a room.",
    "What's a small thing that is secretly the best?",
    "Your shoes are having a conversation. What are they gossiping about?",
    "Which fruit would be the best detective?",
    "If laziness were a sport, what would your signature move be?",
    "Name a smell that instantly makes you happy.",
    "You can teleport anywhere for five minutes. Where — and why only five?",
    "What would a mango say in its job interview?",
    "Describe your perfect lazy Sunday in exactly five words.",
    "If Mini Mave started a cooking show, what would it be called?",
    "What tiny achievement are you quietly proud of this week?",
]

COMPLIMENTS = [
    "You have the kind of laugh that makes other people laugh before they know why.",
    "Your taste in small things — songs, snacks, little jokes — is genuinely good.",
    "You notice details most people walk right past.",
    "You're easy to talk to. That's rarer than it sounds.",
    "You make ordinary days a little more interesting just by being in them.",
    "You handle more than people realise, and you do it quietly.",
    "Your curiosity is one of the best things about you.",
    "You'd be an excellent person to be stuck in a lift with. High praise.",
    "You're kinder than you give yourself credit for.",
    "You have very good instincts. Trust them a bit more.",
    "Whatever you're wearing right now — it's working.",
    "You make people feel like they're not too much. That's a gift.",
]

CHALLENGES = [
    {"id": "three-smiles", "title": "Three good things", "text": "Name three things that made you smile this week — even tiny ones."},
    {"id": "dance-break", "title": "30-second dance break", "text": "Stand up and dance with Mini Mave for thirty seconds. Nobody's watching!", "clip": "dance_groove"},
    {"id": "stretch", "title": "Stretch with Mave", "text": "Copy Mini Mave: reach up high, lean left, lean right.", "clip": "stretch"},
    {"id": "compliment", "title": "Compliment yourself", "text": "Say one nice, true thing about yourself. Out loud if you're brave 😄"},
    {"id": "doodle", "title": "One-minute doodle", "text": "Grab any paper and doodle your mood. No art skills needed."},
    {"id": "gratitude", "title": "Thank someone", "text": "Think of someone who helped you recently. Maybe tell them?"},
    {"id": "water", "title": "Glass of water", "text": "Drink one full glass of water. Mini Mave will wait. Glug glug."},
    {"id": "posture", "title": "Shoulder drop", "text": "Notice your shoulders. Now drop them. Again. Better."},
]

KIND_NOTES = [
    "You don't have to have it all figured out today.",
    "Small steps still count. Even the tiny ones.",
    "Rest is part of the work, not a break from it.",
    "It's okay to have an off day. You're still you.",
    "Drink some water. Your future self says thanks.",
    "Be a little gentle with yourself today, okay?",
    "Not every moment needs to be productive. Some are just for breathing.",
    "Your pace is a fine pace.",
    "Look up for a second — notice one nice thing around you.",
    "Laughing at yourself is a superpower. Use it freely.",
    "Whatever you're carrying, you can put it down for a minute here.",
    "Today's version of you is doing their best. That's enough.",
]

MORNING = [
    "Good morning! No rush today — one thing at a time, starting with chai ☕",
    "Morning! The day hasn't decided what it is yet. You get a say in that.",
    "Good morning ✿ Stretch, sip something warm, then take on the world. Or just the inbox.",
    "Rise and shine — or rise and squint, that's valid too 😄",
]

GOODNIGHT = [
    "Goodnight 🌙 Whatever didn't get done today can wait for tomorrow.",
    "Time to rest. Phone down soon, okay? Sweet dreams ✿",
    "Good night! You did enough today. Really.",
    "Night night — may your pillow be cool on both sides.",
]

WOULD_YOU_RATHER = [
    ["Have a rewind button for awkward moments", "Have a pause button for good ones"],
    ["Only eat biryani forever", "Never eat biryani again"],
    ["Talk to animals", "Speak every language"],
    ["Always be ten minutes early", "Always be five minutes late"],
    ["Live in a treehouse", "Live on a houseboat"],
    ["Have a personal theme song", "Have a personal narrator"],
    ["Give up chai", "Give up music for a month"],
    ["Be able to fly but only one metre high", "Be invisible but only when no one's looking"],
    ["Know every song's lyrics", "Never get a song stuck in your head"],
    ["Have unlimited mangoes", "Have unlimited holidays (but no mangoes)"],
]

EMOJI_RIDDLES = [
    {"emoji": "🍚🍗🔥🧅", "answer": "Biryani", "hint": "Hyderabad's pride"},
    {"emoji": "☕🫖🥛🍪", "answer": "Chai time", "hint": "Four o'clock ritual"},
    {"emoji": "🌧️🍟☕", "answer": "Rainy day bajji", "hint": "Monsoon snack"},
    {"emoji": "🥭😋☀️", "answer": "Mango season", "hint": "Best time of the year, arguably"},
    {"emoji": "🛺🚦😤", "answer": "Traffic jam", "hint": "Every evening, everywhere"},
    {"emoji": "🎬🍿🛋️", "answer": "Movie night", "hint": "Blanket recommended"},
    {"emoji": "📚😴⏰", "answer": "Exam season", "hint": "Too much coffee involved"},
    {"emoji": "🪔✨🎆", "answer": "Diwali", "hint": "Festival of lights"},
    {"emoji": "🏏📺😱", "answer": "Cricket match", "hint": "Last over tension"},
    {"emoji": "🥥🍌🌴🏖️", "answer": "Beach holiday", "hint": "Sun, sand, coconut water"},
]

MOODS = [
    {"id": "happy", "label": "Happy", "emoji": "😊", "reply": "Yayy, nice! Enjoy it fully — want to share what made it good?", "expression": "happy", "clip": "happy_bounce"},
    {"id": "calm", "label": "Calm", "emoji": "🌿", "reply": "Peaceful vibes. Let's keep it gentle here.", "expression": "relaxed"},
    {"id": "tired", "label": "Tired", "emoji": "😴", "reply": "Parledu, rest is allowed. Maybe a stretch, or just sit for a bit?", "expression": "sleepy", "clip": "stretch"},
    {"id": "meh", "label": "Meh", "emoji": "😐", "reply": "Meh days happen. Want something silly to shake it up?", "expression": "curious"},
    {"id": "stressed", "label": "Stressed", "emoji": "😣", "reply": "That's a lot to carry. One slow breath with me? In… and out. No rush.", "expression": "caring"},
    {"id": "low", "label": "Low", "emoji": "🌧️", "reply": "Sorry it's a heavy day. I'm here if you want to talk — or we can just sit quietly.", "expression": "caring"},
    {"id": "playful", "label": "Playful", "emoji": "😜", "reply": "Ooh, mischief mode! Try a fun question — I dare you 😏", "expression": "mischievous", "clip": "shrug_playful"},
]

QUIZ = [
    {"q": "It's a free evening. You…", "options": [
        {"text": "Curl up with a show and a blanket", "score": "chai"}, {"text": "Call friends and plan something", "score": "biryani"},
        {"text": "Go for a walk, see where it leads", "score": "mango"}, {"text": "Finally sort that one drawer", "score": "filter"}]},
    {"q": "Pick a sound:", "options": [
        {"text": "Rain on the window", "score": "chai"}, {"text": "A crowd laughing", "score": "biryani"},
        {"text": "Birds in the morning", "score": "mango"}, {"text": "A pencil on paper", "score": "filter"}]},
    {"q": "Your superpower would be…", "options": [
        {"text": "Making anyone feel at home", "score": "chai"}, {"text": "Turning any day into a party", "score": "biryani"},
        {"text": "Finding fun in tiny things", "score": "mango"}, {"text": "Fixing anything that's broken", "score": "filter"}]},
    {"q": "Favourite part of a trip?", "options": [
        {"text": "The cosy stay", "score": "chai"}, {"text": "The food, obviously", "score": "biryani"},
        {"text": "The random detours", "score": "mango"}, {"text": "The perfect itinerary", "score": "filter"}]},
    {"q": "Pick a doodle:", "options": [
        {"text": "A steaming cup", "score": "chai"}, {"text": "A big smiley face", "score": "biryani"},
        {"text": "A sun with sunglasses", "score": "mango"}, {"text": "A neat little house", "score": "filter"}]},
]
QUIZ_RESULTS = {
    "chai": {"title": "You're a cup of Chai ☕", "text": "Warm, comforting, the one everyone feels better around. Slow moments are your superpower."},
    "biryani": {"title": "You're a plate of Biryani 🍛", "text": "Big-hearted and full of flavour — you make any gathering a celebration."},
    "mango": {"title": "You're a summer Mango 🥭", "text": "Bright, curious, a little sunshine on a random Tuesday."},
    "filter": {"title": "You're Filter Coffee ☕✨", "text": "Thoughtful and steady, with a quiet spark. Things just work better with you around."},
}

REMINDERS = [
    {"id": "water", "text": "Sip some water", "emoji": "💧"},
    {"id": "stretch", "text": "Stretch your shoulders", "emoji": "🙆", "clip": "stretch"},
    {"id": "breathe", "text": "Three slow breaths", "emoji": "🌬️"},
    {"id": "eyes", "text": "Look away from the screen for 20 seconds", "emoji": "👀"},
    {"id": "posture", "text": "Sit back, drop your shoulders", "emoji": "🪑"},
    {"id": "snack", "text": "Had something to eat?", "emoji": "🍎"},
    {"id": "window", "text": "Open a window or step outside for a minute", "emoji": "🌤️"},
]

ACTIVITY_IDS = {a["id"] for a in ACTIVITIES}


def catalogue() -> dict:
    return {
        "activities": ACTIVITIES, "happiness": HAPPINESS, "funQuestions": FUN_QUESTIONS, "compliments": COMPLIMENTS,
        "challenges": CHALLENGES, "kindNotes": KIND_NOTES, "morning": MORNING, "goodnight": GOODNIGHT,
        "wouldYouRather": WOULD_YOU_RATHER, "emojiRiddles": EMOJI_RIDDLES, "moods": MOODS, "quiz": QUIZ,
        "quizResults": QUIZ_RESULTS, "reminders": REMINDERS,
    }
