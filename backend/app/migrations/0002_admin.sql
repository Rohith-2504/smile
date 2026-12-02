-- Owner dashboard (/me): one owner account, MFA, recovery codes, sessions, IP allowlist, audit log,
-- runtime settings and request metrics. No visitor content is ever stored here.

CREATE TABLE admin (
  id INTEGER PRIMARY KEY CHECK (id = 1),         -- exactly one owner
  password_hash TEXT NOT NULL,                   -- scrypt
  totp_secret_enc TEXT NOT NULL,                 -- AES-GCM, key derived from the password (a DB leak alone can't mint codes)
  totp_last_counter INTEGER NOT NULL DEFAULT 0,  -- replay protection
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  password_changed_at TEXT NOT NULL
);

CREATE TABLE admin_recovery_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE admin_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip TEXT NOT NULL,
  agent TEXT NOT NULL DEFAULT '',
  revoked_at TEXT
);

-- Trusted networks for /me. Never hard-coded: managed from the server CLI or the dashboard itself.
CREATE TABLE admin_allowlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cidr TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL,
  added_by TEXT NOT NULL,
  expires_at TEXT                                -- temporary entries (break-glass unlock)
);

CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  ip TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ok INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX admin_audit_at ON admin_audit(at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- API request metrics for system health (no IP, no query strings, no bodies).
CREATE TABLE request_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  method TEXT NOT NULL,
  route TEXT NOT NULL,
  status INTEGER NOT NULL,
  ms INTEGER NOT NULL
);
CREATE INDEX request_log_at ON request_log(at);
