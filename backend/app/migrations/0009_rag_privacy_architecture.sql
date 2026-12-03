-- Scoped RAG metadata, namespace separation, owner-only notes, and authorized Anitha/relationship archive access control.
ALTER TABLE knowledge_docs ADD COLUMN namespace TEXT NOT NULL DEFAULT 'public_character_knowledge';
ALTER TABLE knowledge_docs ADD COLUMN confidence TEXT NOT NULL DEFAULT 'USER_CONFIRMED';
ALTER TABLE knowledge_docs ADD COLUMN owner_or_subject TEXT NOT NULL DEFAULT 'mave';
ALTER TABLE knowledge_docs ADD COLUMN consent_scope TEXT NOT NULL DEFAULT 'public';
ALTER TABLE knowledge_docs ADD COLUMN sensitivity TEXT NOT NULL DEFAULT 'public';
ALTER TABLE knowledge_docs ADD COLUMN expires_at TEXT;
ALTER TABLE knowledge_docs ADD COLUMN content_hash TEXT NOT NULL DEFAULT '';
CREATE INDEX knowledge_docs_ns ON knowledge_docs(namespace, enabled);
CREATE INDEX knowledge_docs_hash ON knowledge_docs(content_hash);
UPDATE knowledge_docs
SET namespace = 'private_owner_notes', consent_scope = 'owner', sensitivity = 'private'
WHERE permission_level != 'public';

CREATE TABLE authorized_archives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  namespace TEXT NOT NULL DEFAULT 'relationship_archive',
  subject_key TEXT NOT NULL,
  source_label TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'curated_summary',
  date_range TEXT NOT NULL DEFAULT '',
  permission_confirmed INTEGER NOT NULL DEFAULT 0,
  curated_summary TEXT NOT NULL,
  visitor_notice TEXT NOT NULL,
  access_token_hash TEXT NOT NULL DEFAULT '',
  consent_scope TEXT NOT NULL DEFAULT 'authorized_archive',
  enabled INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX authorized_archives_token ON authorized_archives(access_token_hash);

CREATE TABLE visitor_archive_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  archive_id INTEGER NOT NULL REFERENCES authorized_archives(id) ON DELETE CASCADE,
  consented INTEGER NOT NULL DEFAULT 0,
  granted_at TEXT,
  revoked_at TEXT
);
CREATE INDEX visitor_archive_grants_lookup ON visitor_archive_grants(visitor_id, archive_id);
