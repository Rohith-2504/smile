-- SQLite version of migrations_pg/0006_invitations.sql (keep both in step).
-- Owner-created optional activity invitations ("Plans & Surprises").

CREATE TABLE invitations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  scheduled_date TEXT NOT NULL DEFAULT '',
  scheduled_time TEXT NOT NULL DEFAULT '',
  activity_type TEXT NOT NULL DEFAULT 'surprise',
  destination TEXT NOT NULL DEFAULT '/surprises',
  message TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE invitation_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invitation_id INTEGER NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  response TEXT NOT NULL CHECK (response IN ('accepted', 'declined', 'ignored')),
  at TEXT NOT NULL,
  UNIQUE(invitation_id, session_id)
);
