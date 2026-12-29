-- TRD Intelligence D1 Schema (90-day retention, salted IP hashes only)

CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  landing_path TEXT,
  referrer TEXT,
  referrer_host TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  timezone TEXT,
  device_type TEXT,
  browser TEXT,
  os TEXT,
  asn INTEGER,
  as_org TEXT,
  net_category TEXT NOT NULL DEFAULT 'unknown',
  is_returning INTEGER NOT NULL DEFAULT 0,
  pageviews INTEGER NOT NULL DEFAULT 0,
  events_count INTEGER NOT NULL DEFAULT 0,
  max_scroll_pct INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sessions_last_seen ON sessions(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_visitor ON sessions(visitor_id);
CREATE INDEX IF NOT EXISTS idx_sessions_netcat ON sessions(net_category, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_asn ON sessions(asn, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_iphash ON sessions(ip_hash);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  session_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  event_type TEXT NOT NULL,
  path TEXT,
  room TEXT,
  target TEXT,
  query TEXT,
  result_count INTEGER,
  meta_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_session_ts ON events(session_id, ts ASC);
CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_type_ts ON events(event_type, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_room_ts ON events(room, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_iphash_ts ON events(ip_hash, ts DESC);

CREATE TABLE IF NOT EXISTS forensics_hourly (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bucket_hour TEXT NOT NULL,
  host TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  bot_category TEXT NOT NULL DEFAULT 'human_or_other',
  ip_hash TEXT NOT NULL DEFAULT '',
  requests INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_forensics_uniq
  ON forensics_hourly(bucket_hour, host, path, status, country, device_type, user_agent, ip_hash);
CREATE INDEX IF NOT EXISTS idx_forensics_hour ON forensics_hourly(bucket_hour DESC);
CREATE INDEX IF NOT EXISTS idx_forensics_botcat ON forensics_hourly(bot_category, bucket_hour DESC);
CREATE INDEX IF NOT EXISTS idx_forensics_host ON forensics_hourly(host, bucket_hour DESC);

CREATE TABLE IF NOT EXISTS auth_attempts (
  ip_hash TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cron_meta (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at INTEGER NOT NULL
);

-- Low-read ingestion rate counters.
CREATE TABLE IF NOT EXISTS ingest_hourly_counts (
  hour_bucket INTEGER PRIMARY KEY,
  event_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ingest_counter_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  initialized_at INTEGER NOT NULL
);
-- The worker backfills these counters once and creates trg_events_ingest_hourly_counts
-- automatically in one transaction on the first ingested event.
