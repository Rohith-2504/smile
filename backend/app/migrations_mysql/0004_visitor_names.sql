-- Visitor names MySQL schema (matches migrations/0004_visitor_names.sql).

ALTER TABLE visitors ADD COLUMN name VARCHAR(191);
ALTER TABLE visitors ADD COLUMN name_updated_at VARCHAR(64);
ALTER TABLE visitors ADD COLUMN last_seen_at VARCHAR(64);
CREATE INDEX visitors_named ON visitors(name_updated_at);
