-- THE SIGNAL daily delivery. Separate from intel and swap data.
-- Apply with: npx wrangler d1 migrations apply trd-signal-delivery --remote
-- after the owner creates the D1 database. This preview does not create it.

CREATE TABLE IF NOT EXISTS subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  phone TEXT,
  sms_consent INTEGER NOT NULL DEFAULT 0,
  sms_consent_at TEXT,
  consent_text TEXT,
  consent_ip TEXT,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_checkout_id TEXT,
  current_period_end TEXT,
  email_optout INTEGER NOT NULL DEFAULT 0,
  sms_optout INTEGER NOT NULL DEFAULT 0,
  welcome_sms_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_email ON subscribers(email);
CREATE INDEX IF NOT EXISTS idx_subscribers_phone ON subscribers(phone);
CREATE INDEX IF NOT EXISTS idx_subscribers_customer ON subscribers(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_subscription ON subscribers(stripe_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);

CREATE TABLE IF NOT EXISTS sends (
  id TEXT PRIMARY KEY,
  send_date TEXT NOT NULL,
  channel TEXT NOT NULL,
  subscriber_id TEXT NOT NULL,
  item_guids TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(send_date, channel, subscriber_id, item_guids)
);

CREATE INDEX IF NOT EXISTS idx_sends_lookup ON sends(send_date, channel, subscriber_id);

CREATE TABLE IF NOT EXISTS send_runs (
  id TEXT PRIMARY KEY,
  send_date TEXT NOT NULL,
  item_guids TEXT NOT NULL,
  skipped INTEGER NOT NULL DEFAULT 0,
  skip_reason TEXT,
  email_sent INTEGER NOT NULL DEFAULT 0,
  sms_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS delivered_items (
  guid TEXT PRIMARY KEY,
  delivered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
