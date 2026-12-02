-- Invitations MySQL schema (matches migrations/0006_invitations.sql).

CREATE TABLE invitations (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description LONGTEXT NOT NULL,
  scheduled_date VARCHAR(64) NOT NULL DEFAULT '',
  scheduled_time VARCHAR(64) NOT NULL DEFAULT '',
  activity_type VARCHAR(64) NOT NULL DEFAULT 'surprise',
  destination VARCHAR(255) NOT NULL DEFAULT '/surprises',
  message LONGTEXT NOT NULL,
  active INT NOT NULL DEFAULT 1,
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invitation_responses (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  invitation_id BIGINT NOT NULL,
  session_id VARCHAR(128) NOT NULL,
  response VARCHAR(32) NOT NULL,
  at VARCHAR(64) NOT NULL,
  UNIQUE KEY uq_invitation_session (invitation_id, session_id),
  CONSTRAINT fk_inv_resp FOREIGN KEY (invitation_id) REFERENCES invitations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
