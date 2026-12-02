-- Opt-in conversation history & thoughts MySQL schema (matches migrations/0003_history_thoughts.sql).

ALTER TABLE visitors ADD COLUMN history_consent INT NOT NULL DEFAULT 0;
CREATE INDEX consent_log_visitor ON consent_log(visitor_id);

CREATE TABLE conversations (
  id VARCHAR(191) PRIMARY KEY,
  visitor_id VARCHAR(191) NOT NULL,
  title VARCHAR(255) NOT NULL DEFAULT '',
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX conversations_visitor (visitor_id, updated_at),
  CONSTRAINT fk_conversations_visitor FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  conversation_id VARCHAR(191) NOT NULL,
  role VARCHAR(32) NOT NULL,
  content LONGTEXT NOT NULL,
  mode VARCHAR(64),
  reaction VARCHAR(64),
  at VARCHAR(64) NOT NULL,
  INDEX messages_conversation (conversation_id, id),
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE thoughts (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  category VARCHAR(64) NOT NULL,
  language VARCHAR(16) NOT NULL DEFAULT 'en',
  text LONGTEXT NOT NULL,
  original_script LONGTEXT NOT NULL,
  transliteration LONGTEXT NOT NULL,
  translation LONGTEXT NOT NULL,
  author VARCHAR(255) NOT NULL DEFAULT '',
  work VARCHAR(255) NOT NULL DEFAULT '',
  source_note VARCHAR(512) NOT NULL DEFAULT '',
  attribution VARCHAR(32) NOT NULL,
  verified INT NOT NULL DEFAULT 0,
  mood_tags VARCHAR(255) NOT NULL DEFAULT '',
  published INT NOT NULL DEFAULT 1,
  featured INT NOT NULL DEFAULT 0,
  daily_date VARCHAR(32),
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  created_by VARCHAR(64) NOT NULL DEFAULT 'seed',
  INDEX thoughts_category (category, published),
  UNIQUE INDEX thoughts_daily (daily_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
