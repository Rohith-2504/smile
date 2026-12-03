-- Content library MySQL schema (matches migrations/0007_content_library.sql).

CREATE TABLE content_entries (
  id VARCHAR(191) PRIMARY KEY,
  collection VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'general',
  body LONGTEXT NOT NULL,
  tags VARCHAR(512) NOT NULL DEFAULT '',
  mood VARCHAR(64) NOT NULL DEFAULT '',
  difficulty VARCHAR(32) NOT NULL DEFAULT '',
  meta_json LONGTEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_content_col_cat ON content_entries(collection, category);
CREATE INDEX idx_content_col_order ON content_entries(collection, sort_order);
