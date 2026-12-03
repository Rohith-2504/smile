-- Scoped RAG metadata, namespace separation, owner-only notes, and authorized archive MySQL schema (matches migrations/0009_rag_privacy_architecture.sql).
ALTER TABLE knowledge_docs ADD COLUMN namespace VARCHAR(64) NOT NULL DEFAULT 'public_character_knowledge';
ALTER TABLE knowledge_docs ADD COLUMN confidence VARCHAR(32) NOT NULL DEFAULT 'USER_CONFIRMED';
ALTER TABLE knowledge_docs ADD COLUMN owner_or_subject VARCHAR(120) NOT NULL DEFAULT 'mave';
ALTER TABLE knowledge_docs ADD COLUMN consent_scope VARCHAR(64) NOT NULL DEFAULT 'public';
ALTER TABLE knowledge_docs ADD COLUMN sensitivity VARCHAR(32) NOT NULL DEFAULT 'public';
ALTER TABLE knowledge_docs ADD COLUMN expires_at VARCHAR(64);
ALTER TABLE knowledge_docs ADD COLUMN content_hash VARCHAR(64) NOT NULL DEFAULT '';
CREATE INDEX knowledge_docs_ns ON knowledge_docs(namespace, enabled);
CREATE INDEX knowledge_docs_hash ON knowledge_docs(content_hash);
UPDATE knowledge_docs
SET namespace = 'private_owner_notes', consent_scope = 'owner', sensitivity = 'private'
WHERE permission_level != 'public';

CREATE TABLE authorized_archives (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  namespace VARCHAR(64) NOT NULL DEFAULT 'relationship_archive',
  subject_key VARCHAR(80) NOT NULL,
  source_label VARCHAR(160) NOT NULL,
  source_type VARCHAR(48) NOT NULL DEFAULT 'curated_summary',
  date_range VARCHAR(80) NOT NULL DEFAULT '',
  permission_confirmed TINYINT NOT NULL DEFAULT 0,
  curated_summary LONGTEXT NOT NULL,
  visitor_notice TEXT NOT NULL,
  access_token_hash VARCHAR(64) NOT NULL DEFAULT '',
  consent_scope VARCHAR(64) NOT NULL DEFAULT 'authorized_archive',
  enabled TINYINT NOT NULL DEFAULT 1,
  expires_at VARCHAR(64),
  revoked_at VARCHAR(64),
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  INDEX authorized_archives_token (access_token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE visitor_archive_grants (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  visitor_id VARCHAR(191) NOT NULL,
  archive_id BIGINT NOT NULL,
  consented TINYINT NOT NULL DEFAULT 0,
  granted_at VARCHAR(64),
  revoked_at VARCHAR(64),
  INDEX visitor_archive_grants_lookup (visitor_id, archive_id),
  CONSTRAINT fk_visitor_archive FOREIGN KEY (archive_id) REFERENCES authorized_archives(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
