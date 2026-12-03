-- Owner inbox metadata and strict consent tracking on conversation logs.
ALTER TABLE conversation_logs ADD COLUMN consent_granted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversation_logs ADD COLUMN turn_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversation_logs ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE conversation_logs ADD COLUMN last_read_at TEXT;
ALTER TABLE conversation_logs ADD COLUMN conversation_id TEXT;
CREATE INDEX conversation_logs_status ON conversation_logs(status, updated_at);
CREATE INDEX conversation_logs_conv ON conversation_logs(conversation_id);
UPDATE conversation_logs
SET turn_count = (
  SELECT COUNT(*)
  FROM conversation_log_messages m
  WHERE m.log_id = conversation_logs.id AND m.role = 'assistant'
);
