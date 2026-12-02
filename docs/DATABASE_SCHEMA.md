# Database schema

SQLite (WAL, foreign keys on), created and migrated automatically at startup from `backend/app/migrations/*.sql` (applied in
order, recorded in `schema_migrations`). Standard SQL, portable to PostgreSQL. Timestamps are ISO-8601 UTC strings.

## Visitors & privacy — `0001_init.sql`, `0003_history_thoughts.sql`

| Table | Columns | Notes |
|---|---|---|
| `visitors` | `id` (random cookie id), `created_at`, `analytics_consent`, `memory_consent`, `history_consent`, `consent_updated_at` | A row exists only after the visitor opts into something |
| `consent_log` | `visitor_id`, `kind` (analytics/memory/voice/history), `value`, `at` | Every consent change |
| `memories` | `visitor_id` → visitors (cascade), `text`, `created_at`, `updated_at` | Only what the visitor saved; max 50 |
| `conversations` | `id`, `visitor_id` → visitors (cascade), `title`, `created_at`, `updated_at` | Only with history consent; max 50; deleted when history is switched off |
| `messages` | `conversation_id` → conversations (cascade), `role`, `content`, `mode`, `reaction`, `at` | |
| `deletion_requests` | `visitor_id` (replaced by `deleted:visitor\|owner`), `requested_at`, `completed_at` | Proof that deletions happened, without the id |

## Analytics — `0001_init.sql`

| Table | Columns | Notes |
|---|---|---|
| `events` | `name`, `props` (JSON, allow-listed keys only), `session_id` (per tab), `visitor_id` (only with analytics consent), `device`, `browser` (coarse), `at` | Retention: owner-set (default 90 days) |
| `chat_stats` | `provider`, `latency_ms`, `ok`, `error_kind`, `safety_category`, `input_tokens`, `output_tokens`, `at` | Never message text |

## Content — `0003_history_thoughts.sql`

| Table | Columns |
|---|---|
| `thoughts` | `category`, `language`, `text`, `original_script`, `transliteration`, `translation`, `author`, `work`, `source_note`, `attribution` (verified_quote / public_domain / original / unattributed), `verified`, `mood_tags`, `published`, `featured`, `daily_date` (unique), `created_*`, `updated_at` |

Seeded on first run from `backend/app/content/thoughts_seed.py`. Rule (enforced by the API): someone else's words can be published
only when `verified`; unattributed entries can't name an author.

## Owner dashboard — `0002_admin.sql`

| Table | Columns | Notes |
|---|---|---|
| `admin` | single row: `password_hash` (scrypt), `totp_secret_enc` (AES-GCM, key from the password), `totp_last_counter`, `failed_count`, `locked_until`, … | |
| `admin_recovery_codes` | `code_hash` (SHA-256), `used_at` | Single use |
| `admin_sessions` | `token_hash` (SHA-256), `created_at`, `last_seen`, `expires_at`, `ip`, `agent`, `revoked_at` | 30 min idle / 12 h max |
| `admin_allowlist` | `cidr`, `label`, `added_at`, `added_by`, `expires_at` | Temporary entries expire |
| `admin_audit` | `at`, `ip`, `action`, `detail`, `ok` | Kept 365 days |
| `settings` | `key`, `value`, `updated_at` | Retention, break-glass, `site.*` (greeting, hidden clips/items/features) |
| `request_log` | `method`, `route` (template), `status`, `ms`, `at` | No IP, no query string; kept 14 days |

## Retention job

`app/maintenance.run_retention()` runs at startup, after retention changes, and lazily once a day: events + chat stats (owner
setting), request log, audit (365 d), old sessions, expired allowlist entries, and — if the owner sets it — memories not updated
for N days.
