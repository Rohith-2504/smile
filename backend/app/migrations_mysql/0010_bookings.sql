-- MySQL version of migrations/0010_bookings.sql (keep in step).
CREATE TABLE booking_requests (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(32) NOT NULL UNIQUE,
  idempotency_key VARCHAR(64) NOT NULL UNIQUE,
  visitor_name VARCHAR(120) NOT NULL,
  visitor_email VARCHAR(254) NOT NULL,
  contact VARCHAR(200) NOT NULL DEFAULT '',
  subject VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT '',
  preferred_date VARCHAR(32) NOT NULL DEFAULT '',
  preferred_time VARCHAR(32) NOT NULL DEFAULT '',
  location VARCHAR(200) NOT NULL DEFAULT '',
  attachment_metadata TEXT NOT NULL,
  submission_status VARCHAR(16) NOT NULL DEFAULT 'sending',
  owner_status VARCHAR(16) NOT NULL DEFAULT 'new',
  owner_note TEXT NOT NULL,
  email_error VARCHAR(500) NOT NULL DEFAULT '',
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  sent_at VARCHAR(64),
  INDEX booking_requests_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE booking_attachments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT NOT NULL,
  filename VARCHAR(200) NOT NULL,
  content_type VARCHAR(64) NOT NULL,
  size INT NOT NULL,
  data MEDIUMBLOB NOT NULL,
  created_at VARCHAR(64) NOT NULL,
  INDEX booking_attachments_booking (booking_id),
  CONSTRAINT booking_attachments_fk FOREIGN KEY (booking_id) REFERENCES booking_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
