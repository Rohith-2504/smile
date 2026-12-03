"""Aggregates all 17 expandable content_entries collections + metadata index for /api/library."""
from __future__ import annotations

from .library_parts_experiences import CHALLENGES, MINI_STORIES, SURPRISES
from .library_parts_games import (
    DETECTIVE_CASES,
    GAME_VARIATIONS,
    MYSTERY_ENVELOPE,
    QUIZZES,
    WHEEL_OUTCOMES,
)
from .library_parts_studio import (
    ACCESSORIES,
    CHARACTER_ACTIONS,
    ENVIRONMENTS_THEMES,
    EXPRESSIONS_MOODS,
    OUTFITS,
)
from .library_parts_words import (
    COMPLIMENTS,
    CONVERSATION_STARTERS,
    JOKES_PROMPTS,
    POEMS_SHAYARI,
)

COLLECTIONS: dict[str, list[dict]] = {
    "mystery_envelope": MYSTERY_ENVELOPE,
    "wheel_outcomes": WHEEL_OUTCOMES,
    "detective_cases": DETECTIVE_CASES,
    "quizzes": QUIZZES,
    "jokes_prompts": JOKES_PROMPTS,
    "challenges": CHALLENGES,
    "surprises": SURPRISES,
    "poems_shayari": POEMS_SHAYARI,
    "compliments": COMPLIMENTS,
    "mini_stories": MINI_STORIES,
    "conversation_starters": CONVERSATION_STARTERS,
    "game_variations": GAME_VARIATIONS,
    "outfits": OUTFITS,
    "accessories": ACCESSORIES,
    "expressions_moods": EXPRESSIONS_MOODS,
    "character_actions": CHARACTER_ACTIONS,
    "environments_themes": ENVIRONMENTS_THEMES,
}

COLLECTION_META: dict[str, dict] = {
    "mystery_envelope": {"label": "Mystery Envelope", "description": "Sealed warm notes, quiet dares, and pocket reminders", "route": "/play"},
    "wheel_outcomes": {"label": "Wheel of Chaos", "description": "Spins spanning joyful moves, calm dares, and mini reflections", "route": "/play"},
    "detective_cases": {"label": "Detective Mave", "description": "Three-clue bite-sized cozy mysteries ready to crack", "route": "/play"},
    "quizzes": {"label": "Mini Mave Quizzes", "description": "Light trivia, wordplay, riddles, and everyday wonders", "route": "/play"},
    "jokes_prompts": {"label": "Jokes & Silly Prompts", "description": "Clean puns, chai-time chuckles, and playful scenarios", "route": "/fun"},
    "challenges": {"label": "Mini Mave Challenges", "description": "Sixty-second resets, kind acts, and creative sparks", "route": "/mave"},
    "surprises": {"label": "Mini Mave Surprises", "description": "Unexpected pocket gifts mixing humor, warmth, and wonder", "route": "/surprises"},
    "poems_shayari": {"label": "Poems & Shayari", "description": "Original couplets, haikus, and twilight reflections", "route": "/thoughts"},
    "compliments": {"label": "Compliments & Kind Words", "description": "Sincere, grounded appreciations without sugarcoating", "route": "/fun"},
    "mini_stories": {"label": "Interactive Mini-Stories", "description": "Short branching vignettes set across cafes, trains, and rain", "route": "/play"},
    "conversation_starters": {"label": "Conversation Starters", "description": "Thoughtful, goofy, and imaginative icebreakers for Mini Mave", "route": "/mave/chat"},
    "game_variations": {"label": "Arcade Game Variations", "description": "Curated scenario decks for Courtroom, Would You Rather & more", "route": "/play"},
    "outfits": {"label": "Outfits & Style Lookbooks", "description": "Curated garment and tint combinations for Maverick", "route": "/mave/wardrobe"},
    "accessories": {"label": "Accessories & Props", "description": "Glasses, headphones, guitars, mugs, and seasonal editions", "route": "/mave/wardrobe"},
    "expressions_moods": {"label": "Expressions & Moods", "description": "Distinct emotional presets pairing expressions with idle poses", "route": "/mave"},
    "character_actions": {"label": "Character Actions", "description": "Choreographed waves, dances, listens, and reactions", "route": "/mave/actions"},
    "environments_themes": {"label": "Environment Themes", "description": "Mood-matched atmosphere settings for Room, Cafe, Garden & Rain", "route": "/world"},
}

ALL_ENTRIES: list[dict] = [item for col_list in COLLECTIONS.values() for item in col_list]
