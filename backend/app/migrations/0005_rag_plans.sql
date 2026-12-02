-- SQLite version of migrations_pg/0005_rag_plans.sql (keep both in step).
-- RAG knowledge documents, visitor-confirmed plans ("Notify Mave"), and owner conversation logs.

CREATE TABLE knowledge_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  tags TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'owner',
  permission_level TEXT NOT NULL DEFAULT 'public',
  version INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX knowledge_docs_cat ON knowledge_docs(category, enabled);

CREATE TABLE plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  visitor_id TEXT,
  title TEXT NOT NULL,
  activity TEXT NOT NULL,
  proposed_date TEXT NOT NULL DEFAULT '',
  proposed_time TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  visitor_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'accepted', 'declined', 'rescheduled', 'discussed', 'completed', 'cancelled')),
  owner_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX plans_session ON plans(session_id, created_at);
CREATE INDEX plans_status ON plans(status, created_at);

CREATE TABLE conversation_logs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  visitor_id TEXT,
  visitor_name TEXT,
  title TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX conversation_logs_updated ON conversation_logs(updated_at);

CREATE TABLE conversation_log_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id TEXT NOT NULL REFERENCES conversation_logs(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  mode TEXT,
  emotion TEXT,
  animation TEXT,
  at TEXT NOT NULL
);
CREATE INDEX conversation_log_messages_log ON conversation_log_messages(log_id, id);
