"""Seed entries for "Little Things to Remember".

Rules followed here (and enforced in the dashboard):
- Real authors only for real words. Public-domain or verified lines carry author + work, and `source_note` says where the
  wording was checked. `verified=True` means the wording was checked against that source on 2 Dec 2026.
- Lines whose wording hasn't been checked yet are seeded as unpublished drafts (`published=False`, `verified=False`) so the
  owner can check and publish them from /me — nothing unchecked appears on the site.
- Everything written for Smile is `attribution="original"` with no author, shown as "Original · written for Smile".
- Meanings/translations of non-English lines are Smile's own plain-language renderings, labelled as such on the site.
- Short excerpts only; no long passages.
"""
from __future__ import annotations

ORIGINAL = {"attribution": "original", "verified": True, "source_note": "Written for Smile."}

THOUGHTS: list[dict] = [
    # ---------------------------------------------------------------- Shayari (Urdu / Hindi)
    {
        "category": "shayari", "language": "ur", "mood_tags": "thoughtful,calm",
        "text": "Hazāroñ ḳhvāhisheñ aisī ki har ḳhvāhish pe dam nikle\nbahut nikle mire armān lekin phir bhī kam nikle",
        "original_script": "हज़ारों ख़्वाहिशें ऐसी कि हर ख़्वाहिश पे दम निकले\nबहुत निकले मिरे अरमान लेकिन फिर भी कम निकले",
        "translation": "A thousand wishes, each one worth a lifetime — so many of them came true, and still it felt like too few.",
        "author": "Mirza Ghalib", "work": "Ghazal, Dīvān-e-Ghālib (19th century)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: rekhta.org couplet page (Mirza Ghalib).",
    },
    {
        "category": "shayari", "language": "ur", "mood_tags": "happy,playful,little",
        "text": "Ham ko maalūm hai jannat kī haqīqat lekin\ndil ke ḳhush rakhne ko 'Ġhālib' ye ḳhayāl achchhā hai",
        "original_script": "हम को मालूम है जन्नत की हक़ीक़त लेकिन\nदिल के ख़ुश रखने को 'ग़ालिब' ये ख़याल अच्छा है",
        "translation": "I know the truth about paradise, Ghalib — but to keep the heart happy, it's a lovely thought to hold.",
        "author": "Mirza Ghalib", "work": "Ghazal, Dīvān-e-Ghālib (19th century)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: rekhta.org, Mirza Ghalib top couplets.",
    },
    {
        "category": "shayari", "language": "ur", "mood_tags": "overwhelmed,tired,thoughtful",
        "text": "Ranj se ḳhūgar huā insāñ to miT jaatā hai ranj\nmushkileñ mujh par paḌīñ itnī ki āsāñ ho ga.iiñ",
        "original_script": "रंज से ख़ूगर हुआ इंसाँ तो मिट जाता है रंज\nमुश्किलें मुझ पर पड़ीं इतनी कि आसाँ हो गईं",
        "translation": "Once you grow used to sorrow, it starts to fade — so many hard things came my way that they turned easy.",
        "author": "Mirza Ghalib", "work": "Ghazal, Dīvān-e-Ghālib (19th century)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: rekhta.org, Mirza Ghalib top couplets.",
    },
    {
        "category": "unspoken", "language": "ur", "mood_tags": "thoughtful",
        "text": "Pattā pattā būTā būTā haal hamārā jaane hai\njaane na jaane gul hī na jaane baaġh to saarā jaane hai",
        "original_script": "पत्ता पत्ता बूटा बूटा हाल हमारा जाने है\nजाने न जाने गुल ही न जाने बाग़ तो सारा जाने है",
        "translation": "Every leaf and every bud knows how I am — only the flower may not know; the whole garden does.",
        "author": "Mir Taqi Mir", "work": "Ghazal (18th century)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: rekhta.org couplet page (Mir Taqi Mir).",
    },
    {
        "category": "unspoken", "language": "ur", "mood_tags": "thoughtful",
        "text": "Dil-e-nādāñ tujhe huā kyā hai\nāḳhir is dard kī davā kyā hai",
        "original_script": "दिल-ए-नादाँ तुझे हुआ क्या है\nआख़िर इस दर्द की दवा क्या है",
        "translation": "Silly heart, what's happened to you? And what, after all, is the cure for this ache?",
        "author": "Mirza Ghalib", "work": "Ghazal, Dīvān-e-Ghālib (19th century)",
        "attribution": "public_domain", "verified": False, "published": False,
        "source_note": "Draft — check the wording on rekhta.org before publishing.",
    },
    # ---------------------------------------------------------------- Kabir (Hindi dohe)
    {
        "category": "life", "language": "hi", "mood_tags": "overwhelmed,tired,calm",
        "text": "Dheere dheere re manā, dheere sab kuchh hoy\nmālī sīñche sau ghaḌā, ritu āye phal hoy",
        "original_script": "धीरे धीरे रे मना, धीरे सब कुछ होय\nमाली सींचे सौ घड़ा, ऋतु आए फल होय",
        "translation": "Slowly, mind — everything happens slowly. The gardener can pour a hundred pots of water, but the fruit comes in its season.",
        "author": "Kabir", "work": "Doha (15th century; traditional attribution)",
        "attribution": "public_domain", "verified": True,
        "source_note": "Checked: widely published Kabir dohe collections (spellings vary: hoye/hoy, ghara/ghada).",
    },
    {
        "category": "random", "language": "hi", "mood_tags": "thoughtful,playful",
        "text": "Burā jo dekhan maiñ chalā, burā na miliyā koy\njo man khojā āpnā, to mujhse burā na koy",
        "original_script": "बुरा जो देखन मैं चला, बुरा न मिलिया कोय\nजो मन खोजा आपना, तो मुझसे बुरा न कोय",
        "translation": "I went looking for someone bad and couldn't find anyone. Then I looked inside — and found the one I was looking for.",
        "author": "Kabir", "work": "Doha (15th century; traditional attribution)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: published Kabir dohe collections with meaning.",
    },
    {
        "category": "random", "language": "hi", "mood_tags": "playful,bored",
        "text": "Kaal kare so aaj kar, aaj kare so ab\npal meñ pralay hoegī, bahuri karegā kab",
        "original_script": "काल करे सो आज कर, आज करे सो अब\nपल में परलय होएगी, बहुरि करेगा कब",
        "translation": "Do tomorrow's work today, and today's right now — who knows what the next moment holds?",
        "author": "Kabir", "work": "Doha (15th century; traditional attribution)",
        "attribution": "public_domain", "verified": False, "published": False,
        "source_note": "Draft — check the wording in a published Kabir collection before publishing.",
    },
    # ---------------------------------------------------------------- Telugu
    {
        "category": "telugu", "language": "te", "mood_tags": "thoughtful,calm",
        "text": "Dēśamaṇṭē maṭṭi kādōy, dēśamaṇṭē manuṣulōy",
        "original_script": "దేశమంటే మట్టి కాదోయ్, దేశమంటే మనుషులోయ్",
        "translation": "A country isn't its soil — a country is its people.",
        "author": "Gurajada Apparao", "work": "“Dēśamunu Prēmiñchumannā”, Mutyāla Sarālu (1910)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Mutyala Saralu references (1910); transliteration varies (kaadoyi/kaadoi).",
    },
    {
        "category": "telugu", "language": "te", "mood_tags": "thoughtful",
        "text": "Uppu kappurambu nokka pōlika nuṇḍu\nchūḍa chūḍa ruchula jāḍa vēru\npuruṣulandu puṇya puruṣulu vērayā\nviśvadābhirāma vinura vēma",
        "original_script": "ఉప్పు కప్పురంబు నొక్క పోలికనుండు\nచూడ చూడ రుచుల జాడ వేరు\nపురుషులందు పుణ్య పురుషులు వేరయా\nవిశ్వదాభిరామ వినురవేమ",
        "translation": "Salt and camphor look alike, but taste them and they're nothing alike. People are like that too — the truly good ones are different.",
        "author": "Vemana", "work": "Vēmana Śatakamu (17th–18th century)",
        "attribution": "public_domain", "verified": False, "published": False,
        "source_note": "Draft — check against a printed Vemana Satakam (or C. P. Brown's edition) before publishing.",
    },
    {**ORIGINAL, "category": "telugu", "language": "te-en", "mood_tags": "tired,overwhelmed,calm",
     "text": "Nemmadiga vellina parledu. Aagakunda unte chaalu.",
     "translation": "It's fine to go slowly. Not stopping is enough."},
    {**ORIGINAL, "category": "telugu", "language": "te-en", "mood_tags": "happy,little",
     "text": "Anni rojulu manavi kaavu. Kaani prathi roju lo oka chinna manchi vishayam untundi — vethiki chudu.",
     "translation": "Not every day goes our way. But every day hides one small good thing — go look for it."},
    {**ORIGINAL, "category": "telugu", "language": "te-en", "mood_tags": "happy,playful",
     "text": "Navvadaniki reason avasaram ledu. Kaani reason dorikithe inka manchidi 😄",
     "translation": "You don't need a reason to smile. But if you find one, even better."},
    # ---------------------------------------------------------------- Life & perspective
    {
        "category": "life", "language": "en", "mood_tags": "overwhelmed,thoughtful",
        "text": "If you shed tears when you miss the sun, you also miss the stars.",
        "author": "Rabindranath Tagore", "work": "Stray Birds (1916), no. 6",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Project Gutenberg eBook #6524.",
    },
    {
        "category": "life", "language": "en", "mood_tags": "calm,overwhelmed,tired",
        "text": "The butterfly counts not months but moments, and has time enough.",
        "author": "Rabindranath Tagore", "work": "Fireflies (1928)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: 1928 Macmillan edition scan (archive.org).",
    },
    {
        "category": "life", "language": "en", "mood_tags": "thoughtful,bored",
        "text": "While we are postponing, life speeds by.",
        "author": "Seneca", "work": "Moral Letters to Lucilius, Letter 1 (tr. Richard M. Gummere, 1917)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Standard Ebooks, Gummere translation, Letter 1.",
    },
    {**ORIGINAL, "category": "life", "language": "en", "mood_tags": "thoughtful,overwhelmed",
     "text": "Not every chapter needs a lesson. Some are just there so the next one makes sense."},
    {**ORIGINAL, "category": "life", "language": "en", "mood_tags": "calm,happy",
     "text": "You don't have to know exactly where you're going to enjoy the window seat."},
    {**ORIGINAL, "category": "life", "language": "en", "mood_tags": "thoughtful",
     "text": "Change rarely knocks. It quietly rearranges the furniture, and one day the room just feels different."},
    # ---------------------------------------------------------------- Friendship
    {
        "category": "friendship", "language": "en", "mood_tags": "happy,thoughtful",
        "text": "The only way to have a friend is to be one.",
        "author": "Ralph Waldo Emerson", "work": "“Friendship”, Essays: First Series (1841)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Standard Ebooks, Emerson's Essays, “Friendship”.",
    },
    {
        "category": "friendship", "language": "en", "mood_tags": "thoughtful,calm",
        "text": "And let there be no purpose in friendship save the deepening of the spirit.",
        "author": "Kahlil Gibran", "work": "The Prophet (1923), “On Friendship”",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Poets.org (public domain) and Standard Ebooks.",
    },
    {
        "category": "friendship", "language": "en", "mood_tags": "thoughtful",
        "text": "For that which you love most in him may be clearer in his absence, as the mountain to the climber is clearer from the plain.",
        "author": "Kahlil Gibran", "work": "The Prophet (1923), “On Friendship”",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Poets.org and Standard Ebooks.",
    },
    {**ORIGINAL, "category": "friendship", "language": "en", "mood_tags": "tired,overwhelmed,calm",
     "text": "A good friend doesn't always fix the day. They sit in it with you for a while, and somehow it gets lighter."},
    {**ORIGINAL, "category": "friendship", "language": "en", "mood_tags": "happy",
     "text": "The best conversations are the ones where nobody notices the time."},
    # ---------------------------------------------------------------- Self-worth
    {
        "category": "self_worth", "language": "en", "mood_tags": "thoughtful,calm",
        "text": "I exist as I am, that is enough,",
        "author": "Walt Whitman", "work": "“Song of Myself”, section 20, Leaves of Grass",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: Poets.org, “Song of Myself, 20”.",
    },
    {**ORIGINAL, "category": "self_worth", "language": "en", "mood_tags": "tired,overwhelmed",
     "text": "You're allowed to be a work in progress and a whole person at the same time."},
    {**ORIGINAL, "category": "self_worth", "language": "en", "mood_tags": "tired",
     "text": "Rest isn't a reward you have to earn. It's part of the work."},
    {**ORIGINAL, "category": "self_worth", "language": "en", "mood_tags": "thoughtful",
     "text": "Being a little different from everyone else isn't a flaw to fix. It's usually the interesting part."},
    # ---------------------------------------------------------------- Little happiness
    {
        "category": "little_happiness", "language": "en", "mood_tags": "calm,overwhelmed",
        "text": "Faith is the bird that feels the light and sings when the dawn is still dark.",
        "author": "Rabindranath Tagore", "work": "Fireflies (1928)",
        "attribution": "public_domain", "verified": True, "source_note": "Checked: 1928 Macmillan edition scan (archive.org).",
    },
    {**ORIGINAL, "category": "little_happiness", "language": "en", "mood_tags": "calm,happy,tired",
     "text": "The first sip of chai on a slow morning has quietly fixed more days than it ever gets credit for."},
    {**ORIGINAL, "category": "little_happiness", "language": "en", "mood_tags": "happy,little",
     "text": "Some happiness is very small: a song you'd forgotten you loved, coming on at exactly the right moment."},
    {**ORIGINAL, "category": "little_happiness", "language": "en", "mood_tags": "calm",
     "text": "Clean sheets, an open window, nowhere to be for an hour. Some luxuries are free."},
    # ---------------------------------------------------------------- Unspoken feelings
    {**ORIGINAL, "category": "unspoken", "language": "en", "mood_tags": "thoughtful",
     "text": "Some feelings don't need words yet. They just need a little room."},
    {**ORIGINAL, "category": "unspoken", "language": "en", "mood_tags": "thoughtful,calm",
     "text": "Not saying something isn't always hiding it. Sometimes it's just keeping it warm until it's ready."},
    # ---------------------------------------------------------------- Random thoughts
    {**ORIGINAL, "category": "random", "language": "en", "mood_tags": "bored,playful,happy",
     "text": "Somewhere right now, a dog is meeting its favourite person for the very first time. Just thought you should know."},
    {**ORIGINAL, "category": "random", "language": "en", "mood_tags": "bored,playful",
     "text": "Clouds are just the sky doodling while it thinks."},
    {**ORIGINAL, "category": "random", "language": "en", "mood_tags": "playful",
     "text": "Every expert at something was, at some point, embarrassingly bad at it. Even the chai-makers."},
    {
        "category": "little_happiness", "language": "en", "mood_tags": "calm",
        "text": "“Hope” is the thing with feathers —\nThat perches in the soul —",
        "author": "Emily Dickinson", "work": "Poem 254 (J) / 314 (Fr)",
        "attribution": "public_domain", "verified": False, "published": False,
        "source_note": "Draft — check punctuation against a public-domain Dickinson edition before publishing.",
    },
]

CATEGORIES = [
    {"id": "shayari", "label": "Shayari", "blurb": "Urdu and Hindi couplets, with meaning"},
    {"id": "telugu", "label": "Telugu Thoughts", "blurb": "Telugu lines, with an English meaning"},
    {"id": "life", "label": "Life & Perspective", "blurb": "Change, growth, patience"},
    {"id": "friendship", "label": "Friendship", "blurb": "Being there, and being glad of each other"},
    {"id": "self_worth", "label": "Self-worth", "blurb": "Gentle reminders about yourself"},
    {"id": "little_happiness", "label": "Little Happiness", "blurb": "Small everyday good things"},
    {"id": "unspoken", "label": "Unspoken Feelings", "blurb": "Things that are hard to say"},
    {"id": "random", "label": "Random Thoughts", "blurb": "Make-you-pause, make-you-smile"},
]
CATEGORY_IDS = {c["id"] for c in CATEGORIES}
