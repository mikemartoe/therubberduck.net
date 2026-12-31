-- Additive World History Map tables. Does not drop or rewrite existing rows.

CREATE TABLE IF NOT EXISTS world_entries (
  id TEXT PRIMARY KEY,
  country_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  story TEXT NOT NULL,
  original_language TEXT NOT NULL,
  claim_label TEXT NOT NULL,
  show_handle INTEGER NOT NULL DEFAULT 0,
  handle TEXT,
  member_id TEXT,
  status TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 0,
  admin_note TEXT,
  created_at TEXT NOT NULL,
  moderated_at TEXT
);

CREATE TABLE IF NOT EXISTS world_sources (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  citation TEXT NOT NULL,
  url TEXT
);

CREATE TABLE IF NOT EXISTS world_counters (
  entry_id TEXT NOT NULL,
  counter_id TEXT NOT NULL,
  PRIMARY KEY (entry_id, counter_id)
);

CREATE TABLE IF NOT EXISTS world_reports (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  detail TEXT,
  reporter_handle TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS world_suspensions (
  handle TEXT PRIMARY KEY,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_world_entries_country ON world_entries(country_slug, status, created_at);
CREATE INDEX IF NOT EXISTS idx_world_entries_status ON world_entries(status, created_at);
CREATE INDEX IF NOT EXISTS idx_world_sources_entry ON world_sources(entry_id, n);
CREATE INDEX IF NOT EXISTS idx_world_reports_status ON world_reports(status, created_at);
