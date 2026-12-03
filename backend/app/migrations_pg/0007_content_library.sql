-- PostgreSQL version of migrations/0007_content_library.sql (keep all 3 dialects in step).
-- Structured expandable content library backing games, surprises, prompts, styles, and themes.

CREATE TABLE content_entries (
  id TEXT PRIMARY KEY,
  collection TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  body TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  mood TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT '',
  meta_json TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_content_col_cat ON content_entries(collection, category);
CREATE INDEX idx_content_col_order ON content_entries(collection, sort_order);
