-- Owner inbox metadata and strict consent tracking MySQL schema (matches migrations/0008_inbox_meta.sql).
ALTER TABLE conversation_logs ADD COLUMN consent_granted INT NOT NULL DEFAULT 0;
ALTER TABLE conversation_logs ADD COLUMN turn_count INT NOT NULL DEFAULT 0;
ALTER TABLE conversation_logs ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'active';
ALTER TABLE conversation_logs ADD COLUMN last_read_at VARCHAR(64);
ALTER TABLE conversation_logs ADD COLUMN conversation_id VARCHAR(64);
CREATE INDEX conversation_logs_status ON conversation_logs(status, updated_at);
CREATE INDEX conversation_logs_conv ON conversation_logs(conversation_id);
UPDATE conversation_logs
SET turn_count = (
  SELECT COUNT(*)
  FROM conversation_log_messages m
  WHERE m.log_id = conversation_logs.id AND m.role = 'assistant'
);
