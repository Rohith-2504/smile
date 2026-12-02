-- Opt-in conversation history, the "Little Things to Remember" library, and owner-managed site content.

-- 1) A third, separate consent: saving conversation history (off by default).
ALTER TABLE visitors ADD COLUMN history_consent INTEGER NOT NULL DEFAULT 0;

-- consent_log's CHECK constraint must allow 'history' (SQLite can't alter a CHECK, so rebuild the table).
CREATE TABLE consent_log_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('analytics', 'memory', 'voice', 'history')),
  value INTEGER NOT NULL,
  at TEXT NOT NULL
);
INSERT INTO consent_log_new (id, visitor_id, kind, value, at) SELECT id, visitor_id, kind, value, at FROM consent_log;
DROP TABLE consent_log;
ALTER TABLE consent_log_new RENAME TO consent_log;
CREATE INDEX consent_log_visitor ON consent_log(visitor_id);

-- 2) Saved conversations — only for visitors with history consent; deleted when they turn it off or delete their data.
--    Never readable from the owner dashboard.
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX conversations_visitor ON conversations(visitor_id, updated_at);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  mode TEXT,
  reaction TEXT,
  at TEXT NOT NULL
);
CREATE INDEX messages_conversation ON messages(conversation_id, id);

-- 3) Little Things to Remember: thoughts, shayari, quotes. Attribution is explicit and never guessed:
--    verified_quote  = a real person's words, checked against a source
--    public_domain   = from a public-domain work (author/work known)
--    original        = written for Smile (by the owner or by Smile's writing), never presented as anyone else's
--    unattributed    = author can't be verified, so none is claimed
CREATE TABLE thoughts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  text TEXT NOT NULL,
  original_script TEXT NOT NULL DEFAULT '',
  transliteration TEXT NOT NULL DEFAULT '',
  translation TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  work TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL CHECK (attribution IN ('verified_quote', 'public_domain', 'original', 'unattributed')),
  verified INTEGER NOT NULL DEFAULT 0,
  mood_tags TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'seed'
);
CREATE INDEX thoughts_category ON thoughts(category, published);
CREATE UNIQUE INDEX thoughts_daily ON thoughts(daily_date) WHERE daily_date IS NOT NULL;
