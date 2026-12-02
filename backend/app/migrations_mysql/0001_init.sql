-- Smile MySQL initial schema (matches migrations/0001_init.sql).

CREATE TABLE visitors (
  id VARCHAR(191) PRIMARY KEY,
  created_at VARCHAR(64) NOT NULL,
  analytics_consent INT NOT NULL DEFAULT 0,
  memory_consent INT NOT NULL DEFAULT 0,
  consent_updated_at VARCHAR(64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE consent_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visitor_id VARCHAR(191) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  value INT NOT NULL,
  at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memories (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visitor_id VARCHAR(191) NOT NULL,
  text LONGTEXT NOT NULL,
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX memories_visitor (visitor_id),
  CONSTRAINT fk_memories_visitor FOREIGN KEY (visitor_id) REFERENCES visitors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  props LONGTEXT NOT NULL,
  session_id VARCHAR(128) NOT NULL,
  visitor_id VARCHAR(191),
  device VARCHAR(32) NOT NULL DEFAULT 'other',
  browser VARCHAR(32) NOT NULL DEFAULT 'other',
  at VARCHAR(64) NOT NULL,
  INDEX events_at (at),
  INDEX events_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE chat_stats (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at VARCHAR(64) NOT NULL,
  provider VARCHAR(64) NOT NULL,
  latency_ms INT,
  ok INT NOT NULL,
  error_kind VARCHAR(128),
  safety_category VARCHAR(128),
  input_tokens INT,
  output_tokens INT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE deletion_requests (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visitor_id VARCHAR(191) NOT NULL,
  requested_at VARCHAR(64) NOT NULL,
  completed_at VARCHAR(64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
