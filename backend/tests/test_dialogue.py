"""Telugu cinema-inspired line library: context first, personality second, lines third."""
from app.services import dialogue as dl


def test_all_ten_genres_load_with_metadata():
    lines = dl.reload() and dl.library()
    assert {ln.genre for ln in lines} == set(dl.GENRES)
    assert all(ln.text and 1 <= ln.intensity <= 3 for ln in lines)
    assert len(lines) >= 150


def test_serious_moments_get_no_lines():
    for msg in ("my father passed away yesterday", "I want to kill myself", "what is the capital of France?", "how do I reset my password"):
        assert dl.suggest(msg) == []


def test_low_moments_get_gentle_lines_and_teasing_gets_a_light_comeback():
    got = dl.suggest("I feel lonely today")
    assert got and all(ln.genre in ("emotional", "motivational", "friendship") for ln in got)
    got = dl.suggest("you are annoying")
    assert got and got[0].genre in ("roast", "sarcasm", "comedy")


def test_sad_gets_only_gentle_genres():
    got = dl.suggest("I had such a bad day, so stressed")
    assert got and all(ln.genre in ("emotional", "motivational", "friendship") for ln in got)
    assert all(ln.intensity == 1 for ln in got)


def test_good_news_can_get_mass():
    got = dl.suggest("I got selected for the job!!")
    assert got and got[0].genre in ("mass", "motivational", "friendship", "funny")


def test_bored_gets_funny_context_match():
    got = dl.suggest("I'm so bored, nothing to do")
    assert got and got[0].genre in ("funny", "comedy", "friendship")
    assert "bored" in got[0].context or "boredom" in got[0].context


def test_one_word_messages_get_short_lines_only():
    got = dl.suggest("bored")
    assert got and all(len(ln.text) <= 90 for ln in got)


def test_no_flirting_unless_the_visitor_brings_it_up():
    for msg in ("hi", "what should I eat", "I'm bored", "my friend is late again", "exam tomorrow"):
        assert all(ln.genre not in ("flirty", "romantic") for ln in dl.suggest(msg)), msg


def test_lines_are_not_repeated_in_a_session():
    seen = []
    for _ in range(6):
        got = dl.suggest("I'm bored", session="sess_repeat_1", k=1)
        if not got:
            break  # ran out of fitting lines: offers nothing rather than repeating
        assert got[0].id not in seen
        seen.append(got[0].id)
        dl.mark_used("sess_repeat_1", [got[0].id])
    assert len(seen) >= 2


def test_prompt_block_says_original_and_optional():
    block = dl.prompt_block(dl.suggest("I'm bored"))
    assert "ORIGINAL" in block and "not real film dialogue" in block and "at most ONE" in block
    assert dl.prompt_block([]) is None
