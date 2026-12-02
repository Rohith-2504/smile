-- PostgreSQL version of migrations/0004_visitor_names.sql (keep both in step).
-- Visitor names (optional). Maverick asks for one on the first visit; the visitor can skip, change or remove it.
-- The owner sees names in /me (the visitor is told so when asked). Deleted with the rest of the visitor's data.
ALTER TABLE visitors ADD COLUMN name TEXT;
ALTER TABLE visitors ADD COLUMN name_updated_at TEXT;
ALTER TABLE visitors ADD COLUMN last_seen_at TEXT;
CREATE INDEX visitors_named ON visitors(name_updated_at) WHERE name IS NOT NULL;
