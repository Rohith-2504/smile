-- Smile ✿ initial schema. Minimal data: no IP addresses, no message contents, no device fingerprints.

-- Anonymous visitor record: exists only after the visitor opts into something that needs it
-- (memory or return-visit analytics). Identified by a random cookie id, nothing else.
CREATE TABLE visitors (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  analytics_consent INTEGER NOT NULL DEFAULT 0,
  memory_consent INTEGER NOT NULL DEFAULT 0,
  consent_updated_at TEXT
);

-- Every consent change, so consent is auditable and revocation is provable.
CREATE TABLE consent_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('analytics', 'memory', 'voice')),
  value INTEGER NOT NULL,
  at TEXT NOT NULL
);

-- Memory items the visitor approved. Plain text the visitor can read, edit and delete.
CREATE TABLE memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX memories_visitor ON memories(visitor_id);

-- Disclosed, minimal interaction events: a name, a timestamp, a few allow-listed values.
-- visitor_id is set only with analytics consent (return-visit counts); otherwise NULL.
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}',
  session_id TEXT NOT NULL,
  visitor_id TEXT,
  device TEXT NOT NULL DEFAULT 'other',
  browser TEXT NOT NULL DEFAULT 'other',
  at TEXT NOT NULL
);
CREATE INDEX events_at ON events(at);
CREATE INDEX events_name ON events(name);

-- Operational chat statistics (never the conversation itself).
CREATE TABLE chat_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  provider TEXT NOT NULL,
  latency_ms INTEGER,
  ok INTEGER NOT NULL,
  error_kind TEXT,
  safety_category TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER
);

-- "Delete my data" requests and when they completed.
CREATE TABLE deletion_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  completed_at TEXT
);
