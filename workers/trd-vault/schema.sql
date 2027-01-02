-- The Rubber Duck Subscriber Vault & SI-Powered Stored Search Backend (Cloudflare D1)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  handle TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  tier_id TEXT NOT NULL DEFAULT 'free',
  billing TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'free',
  founding_member INTEGER NOT NULL DEFAULT 0,
  grandfathered_price_cents INTEGER,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_price_id TEXT,
  trial_started_at INTEGER,
  reminder_at INTEGER,
  reminder_sent_at INTEGER,
  first_charge_at INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  exchange_dec28_gift INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS vault_items (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  thumb TEXT NOT NULL DEFAULT '',
  folder TEXT NOT NULL DEFAULT 'Research',
  tags_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (member_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_vault_items_member_saved ON vault_items(member_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS member_state (
  member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  folders_json TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  search_history_json TEXT NOT NULL,
  saved_searches_json TEXT NOT NULL,
  learning_queue_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dec28_exchange_claims (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  handle TEXT NOT NULL DEFAULT '',
  claimed_at INTEGER NOT NULL,
  source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  ip_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reminder_emails (
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  first_charge_at INTEGER NOT NULL,
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (member_id, first_charge_at)
);
