export type EmailTemplateCategory = "friendship" | "love";

export interface EmailTemplate {
  id: string;
  category: EmailTemplateCategory;
  title: string;
  tone: string;
  subject: string;
  body: string;
}

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  // ------------------------------------------------------------------ 13 FRIENDSHIP TEMPLATES
  {
    id: "friend_check_in",
    category: "friendship",
    title: "Checking In (No Reason Needed)",
    tone: "Warm · Casual",
    subject: "Just checking in on you, {name}",
    body: `Hey {name},

No big reason for this mail — you just crossed my mind today and I realized we haven't properly caught up in a bit.

I hope this week has been kind to you, and that you're getting at least a few quiet moments for yourself between everything going on. Whenever you're free, let's grab chai or hop on a call.

Always rooting for you,
{myName}`,
  },
  {
    id: "friend_midnight_chai",
    category: "friendship",
    title: "Chai & Gratitude",
    tone: "Nostalgic · Honest",
    subject: "A small thank you for being in my corner, {name}",
    body: `Hey {name},

I was thinking back to our random late-night talks and honestly felt super grateful to have a friend like you. You have this rare way of making ordinary days feel lighter without even trying.

Just wanted to put that into words instead of keeping it in my head. Hope today brings you something good.

With warmth,
{myName}`,
  },
  {
    id: "friend_proud_of_you",
    category: "friendship",
    title: "Proud of You Lately",
    tone: "Encouraging",
    subject: "Quietly cheering for you, {name}",
    body: `Hey {name},

I don't know if anyone has told you this today, so let me say it clearly: I'm genuinely proud of how steadily you've been handling things lately. Even on days when you feel tired or unsure, you keep showing up.

Take a breath and give yourself some credit tonight. You're doing better than you think.

Always in your corner,
{myName}`,
  },
  {
    id: "friend_missing_talks",
    category: "friendship",
    title: "Missing Our Random Talks",
    tone: "Playful · Warm",
    subject: "We are overdue for a proper catch-up, {name}",
    body: `Hey {name},

Life has been moving way too fast lately and I miss our completely unfiltered conversations about everything and nothing at all.

Send me a voice note or reply whenever you catch a breather — tell me what's been making you smile lately, and what's been annoying you so we can laugh about it together.

Your friend,
{myName}`,
  },
  {
    id: "friend_rainy_day",
    category: "friendship",
    title: "Rainy-Day Comfort Note",
    tone: "Gentle · Cozy",
    subject: "A little warmth for your day, {name}",
    body: `Dear {name},

If today feels a little grey or heavy, consider this a small warm note arriving right on time. You don't have to figure everything out all at once.

Make yourself something warm to drink, step away from the noise for ten minutes, and remember you've got people who genuinely care about you — starting with me.

Take care,
{myName}`,
  },
  {
    id: "friend_thank_you",
    category: "friendship",
    title: "Thank You for Always Showing Up",
    tone: "Heartfelt",
    subject: "Thank you for being you, {name}",
    body: `Hey {name},

Some friendships are loud, and some are steady. What I appreciate most about ours is that even when days get busy, I never have to second-guess where we stand.

Thank you for listening without judgment, for the honest advice, and for always having my back. I'm lucky to call you my friend.

Warmly,
{myName}`,
  },
  {
    id: "friend_heavy_week",
    category: "friendship",
    title: "Little Boost for a Heavy Week",
    tone: "Supportive",
    subject: "Sending you extra strength this week, {name}",
    body: `Hey {name},

I know things have been piling up on your plate recently. If you need someone to vent to, distract you with terrible jokes, or just sit quietly on a call while you unwind — I'm one message away.

You don't have to carry every single thing alone.

Always here,
{myName}`,
  },
  {
    id: "friend_old_memories",
    category: "friendship",
    title: "Old Memories, Same Vibe",
    tone: "Nostalgic · Light",
    subject: "Remember when we couldn't stop laughing, {name}?",
    body: `Hey {name},

Something random reminded me of our old days today and I ended up smiling like an idiot by myself. It's wild how some memories never lose their warmth.

No matter how busy schedules get, I'm really glad we've stayed part of each other's story.

Cheers to many more good memories,
{myName}`,
  },
  {
    id: "friend_make_life_lighter",
    category: "friendship",
    title: "You Make Life Lighter",
    tone: "Appreciative",
    subject: "Just wanted you to know this, {name}",
    body: `Hey {name},

We rarely pause to tell our friends how much difference they actually make. Being around you always leaves me feeling calmer, happier, and a little more hopeful about things.

Thank you for bringing so much genuine goodness into the room every time.

With gratitude,
{myName}`,
  },
  {
    id: "friend_long_distance",
    category: "friendship",
    title: "Miles Apart, Still Close",
    tone: "Thoughtful",
    subject: "Thinking of you from afar, {name}",
    body: `Hey {name},

Even though we're not in the same place right now, you're still one of the first people I want to share good news and weird stories with.

Distance hasn't changed how much your friendship means to me. Hope everything on your side is going smoothly — write back whenever you can!

Warmly,
{myName}`,
  },
  {
    id: "friend_small_win",
    category: "friendship",
    title: "Celebrating Your Small Win",
    tone: "Upbeat · Joyful",
    subject: "Cheers to your progress, {name}!",
    body: `Hey {name},

Every big milestone is built out of quiet small wins that most people never see — and I wanted to celebrate yours today.

Treat yourself to your favorite food or a guilt-free evening off. You earned it!

Proudly cheering,
{myName}`,
  },
  {
    id: "friend_breathe",
    category: "friendship",
    title: "Gentle Reminder to Breathe",
    tone: "Calm · Caring",
    subject: "Don't forget to rest today, {name}",
    body: `Hey {name},

Quick reminder from a friend who cares: your worth isn't measured by how exhausted you are at the end of the day. Unclench your shoulders, drink some water, and let tonight be slow.

Everything else can wait until tomorrow.

Take it easy,
{myName}`,
  },
  {
    id: "friend_crossed_mind",
    category: "friendship",
    title: "Just Because You Crossed My Mind",
    tone: "Simple · Genuine",
    subject: "A quick hello for you, {name}",
    body: `Hey {name},

Just sending a small hello across the inbox to wish you a really good day ahead. Hope something unexpected makes you smile before tonight.

Talk soon!
{myName}`,
  },

  // ------------------------------------------------------------------ 13 LOVE & AFFECTION TEMPLATES
  {
    id: "love_thinking_of_you",
    category: "love",
    title: "Thinking of You Today",
    tone: "Warm · Tender",
    subject: "You were on my mind all day, {name}",
    body: `Hey {name},

Even in the middle of a busy day, my thoughts keep drifting back to you — your laugh, the way you talk about things you care about, and how peaceful everything feels when we're together.

I just wanted to send you a little reminder that you are deeply appreciated and loved more than words usually manage to say.

Always yours,
{myName}`,
  },
  {
    id: "love_good_morning",
    category: "love",
    title: "Good Morning, Sunshine",
    tone: "Bright · Sweet",
    subject: "Good morning, {name} — hope today treats you gently",
    body: `Good morning, {name},

Before the day gets loud, I wanted my note to be one of the first things that makes you smile today. Remember to eat properly, stay hydrated, and take things one step at a time.

No matter how busy today gets, I'm right here thinking of you.

With all my love,
{myName}`,
  },
  {
    id: "love_late_night",
    category: "love",
    title: "Quiet Late-Night Note",
    tone: "Intimate · Soft",
    subject: "Before you fall asleep tonight, {name}",
    body: `Dear {name},

Everything is quiet now, and I just wanted to leave you this little note to read before you sleep. Having you in my life is easily my favorite part of every single day.

Rest well tonight, let go of anything that stressed you out today, and wake up knowing how cared for you are.

Goodnight,
{myName}`,
  },
  {
    id: "love_grateful_for_you",
    category: "love",
    title: "Why I'm Grateful for You",
    tone: "Deep · Sincere",
    subject: "Thank you for being my safe place, {name}",
    body: `My dearest {name},

I don't say it nearly enough, so here it is in plain words: thank you for your patience, your kindness, and the way you make me feel completely understood.

With you, even ordinary errands and quiet evenings feel like something I'd choose over and over again.

Yours always,
{myName}`,
  },
  {
    id: "love_tired_after_work",
    category: "love",
    title: "When You're Tired After a Long Day",
    tone: "Comforting",
    subject: "Sending you the biggest hug, {name}",
    body: `Hey {name},

I know today took a lot out of you. If I were right next to you right now, I'd tell you to drop everything, lean back, and let me take care of the rest of the evening.

Take a warm shower, rest your eyes, and don't carry today's tiredness into tomorrow. I've got you.

With love,
{myName}`,
  },
  {
    id: "love_counting_down",
    category: "love",
    title: "Counting Down Until We Meet",
    tone: "Affectionate · Eager",
    subject: "Can't wait to see you soon, {name}",
    body: `Hey {name},

No matter how many messages or calls we share, nothing beats actually seeing you in person. I'm already looking forward to the next time we're sitting together with nowhere else to rush to.

Until then, keep that smile safe for me.

Yours,
{myName}`,
  },
  {
    id: "love_little_letter",
    category: "love",
    title: "A Little Love Letter",
    tone: "Romantic · Classic",
    subject: "A small love letter for {name}",
    body: `Dear {name},

If I had to write down what you mean to me, it wouldn't be one grand dramatic line — it would be a hundred small moments: the way my mood lifts the second I hear from you, how safe your presence feels, and how naturally you make life sweeter.

Thank you for being you, and for letting me love you the way I do.

Forever fond of you,
{myName}`,
  },
  {
    id: "love_sorry_note",
    category: "love",
    title: "Soft Apology & Care",
    tone: "Honest · Gentle",
    subject: "Thinking of you and wanting to make it right, {name}",
    body: `Hey {name},

I hated that things felt off earlier, and I've been thinking about you since. You mean far too much to me for pride or a rushed moment to get in the way.

Whenever you're ready to talk, I'm here to listen with an open heart — no excuses, just care for us.

Always,
{myName}`,
  },
  {
    id: "love_favorite_calm",
    category: "love",
    title: "You're My Favorite Calm",
    tone: "Poetic · Warm",
    subject: "You feel like home to me, {name}",
    body: `Hey {name},

The world outside can be noisy and exhausting, yet one conversation with you brings everything back into focus. You are my favorite calm at the end of every loud day.

Just wanted you to read that and smile today.

With love,
{myName}`,
  },
  {
    id: "love_little_things",
    category: "love",
    title: "Little Things I Notice About You",
    tone: "Observant · Sweet",
    subject: "All the small things I adore about you, {name}",
    body: `Hey {name},

I notice more than you think — how your eyes light up when you're excited, how thoughtfully you care for the people around you, and how effortlessly you brighten my entire mood.

Never doubt how special you are to me.

Yours warmly,
{myName}`,
  },
  {
    id: "love_end_of_day_hug",
    category: "love",
    title: "End-of-Day Hug in Words",
    tone: "Cozy · Affectionate",
    subject: "A quiet evening note for {name}",
    body: `Hey {name},

Consider this email a long, unhurried hug at the end of your day. Put your phone down after reading this, stretch out, and let yourself relax completely.

I'm grateful for you today, tomorrow, and every day after.

Love,
{myName}`,
  },
  {
    id: "love_always_in_corner",
    category: "love",
    title: "Always in Your Corner",
    tone: "Devoted · Steady",
    subject: "No matter what happens, I'm with you, {name}",
    body: `Dearest {name},

Whatever goals you're chasing or worries you're quietly holding right now, I hope you always remember this: you never walk through anything alone. I'm right beside you, cheering loudest for your happiness.

I believe in you completely.

Always yours,
{myName}`,
  },
  {
    id: "love_forever_appreciation",
    category: "love",
    title: "Quiet Forever Appreciation",
    tone: "Heartfelt · Timeless",
    subject: "Grateful to have you in my life, {name}",
    body: `My {name},

Out of all the places time could have taken us, I'm endlessly thankful our paths crossed the way they did. Loving you and walking alongside you makes every season brighter.

Here's to many more quiet mornings, late laughs, and gentle days together.

With all my heart,
{myName}`,
  },
];
