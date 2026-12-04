-- "Book Rohith / Boss for a Day": booking requests sent to the owner by email, and their image attachments.
-- SMTP credentials are NOT stored here (they live in settings, the password encrypted).
CREATE TABLE booking_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  visitor_name TEXT NOT NULL,
  visitor_email TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  preferred_date TEXT NOT NULL DEFAULT '',
  preferred_time TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  attachment_metadata TEXT NOT NULL DEFAULT '[]',
  submission_status TEXT NOT NULL DEFAULT 'sending',
  owner_status TEXT NOT NULL DEFAULT 'new',
  owner_note TEXT NOT NULL DEFAULT '',
  email_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX booking_requests_created ON booking_requests(created_at);

CREATE TABLE booking_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX booking_attachments_booking ON booking_attachments(booking_id);
