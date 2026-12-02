-- RAG knowledge documents, plans, and owner conversation logs MySQL schema (matches migrations/0005_rag_plans.sql).

CREATE TABLE knowledge_docs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'general',
  tags VARCHAR(255) NOT NULL DEFAULT '',
  content LONGTEXT NOT NULL,
  source VARCHAR(64) NOT NULL DEFAULT 'owner',
  permission_level VARCHAR(32) NOT NULL DEFAULT 'public',
  version INT NOT NULL DEFAULT 1,
  enabled INT NOT NULL DEFAULT 1,
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX knowledge_docs_cat (category, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE plans (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  session_id VARCHAR(128) NOT NULL,
  visitor_id VARCHAR(191),
  title VARCHAR(255) NOT NULL,
  activity VARCHAR(128) NOT NULL,
  proposed_date VARCHAR(64) NOT NULL DEFAULT '',
  proposed_time VARCHAR(64) NOT NULL DEFAULT '',
  location VARCHAR(255) NOT NULL DEFAULT '',
  notes LONGTEXT NOT NULL,
  visitor_message LONGTEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'proposed',
  owner_note LONGTEXT NOT NULL,
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX plans_session (session_id, created_at),
  INDEX plans_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conversation_logs (
  id VARCHAR(191) PRIMARY KEY,
  session_id VARCHAR(128) NOT NULL,
  visitor_id VARCHAR(191),
  visitor_name VARCHAR(191),
  title VARCHAR(255) NOT NULL DEFAULT '',
  provider VARCHAR(64) NOT NULL DEFAULT '',
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX conversation_logs_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE conversation_log_messages (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  log_id VARCHAR(191) NOT NULL,
  role VARCHAR(32) NOT NULL,
  content LONGTEXT NOT NULL,
  mode VARCHAR(64),
  emotion VARCHAR(64),
  animation VARCHAR(64),
  at VARCHAR(64) NOT NULL,
  INDEX conversation_log_messages_log (log_id, id),
  CONSTRAINT fk_conv_log_msg FOREIGN KEY (log_id) REFERENCES conversation_logs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
