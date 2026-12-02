-- Owner dashboard (/me) MySQL schema (matches migrations/0002_admin.sql).

CREATE TABLE admin (
  id INT PRIMARY KEY,
  password_hash LONGTEXT NOT NULL,
  totp_secret_enc LONGTEXT NOT NULL,
  totp_last_counter BIGINT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  locked_until VARCHAR(64),
  created_at VARCHAR(64) NOT NULL,
  password_changed_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_recovery_codes (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  code_hash VARCHAR(255) NOT NULL,
  used_at VARCHAR(64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_sessions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  token_hash VARCHAR(191) NOT NULL UNIQUE,
  created_at VARCHAR(64) NOT NULL,
  last_seen VARCHAR(64) NOT NULL,
  expires_at VARCHAR(64) NOT NULL,
  ip VARCHAR(64) NOT NULL,
  agent VARCHAR(512) NOT NULL DEFAULT '',
  revoked_at VARCHAR(64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_allowlist (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  cidr VARCHAR(128) NOT NULL,
  label VARCHAR(255) NOT NULL DEFAULT '',
  added_at VARCHAR(64) NOT NULL,
  added_by VARCHAR(128) NOT NULL,
  expires_at VARCHAR(64)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE admin_audit (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at VARCHAR(64) NOT NULL,
  ip VARCHAR(64) NOT NULL,
  action VARCHAR(128) NOT NULL,
  detail LONGTEXT NOT NULL,
  ok INT NOT NULL DEFAULT 1,
  INDEX admin_audit_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE settings (
  `key` VARCHAR(191) PRIMARY KEY,
  value LONGTEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE request_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at VARCHAR(64) NOT NULL,
  method VARCHAR(16) NOT NULL,
  route VARCHAR(191) NOT NULL,
  status INT NOT NULL,
  ms INT NOT NULL,
  INDEX request_log_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
