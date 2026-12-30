-- Additive migration: Substack Free First Year claim tracking.
CREATE TABLE IF NOT EXISTS free_year_claims (
  id TEXT PRIMARY KEY,
  member_id TEXT UNIQUE NOT NULL,
  handle TEXT NOT NULL,
  substack_email TEXT UNIQUE NOT NULL,
  source TEXT NOT NULL DEFAULT 'substack_dec28',
  claimed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_free_year_claims_at ON free_year_claims(claimed_at);
