-- Swap Shop & Exchange shared backend. Production starts empty: no seed listings.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  handle TEXT UNIQUE NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  paid_plan TEXT,
  paid_until TEXT,
  founding INTEGER NOT NULL DEFAULT 0,
  complimentary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY,
  created_by TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allowlist (
  email TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS otp_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  pending_handle TEXT,
  pending_invite TEXT
);

CREATE TABLE IF NOT EXISTS passkeys (
  cred_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  public_jwk TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id TEXT PRIMARY KEY,
  member_id TEXT,
  email TEXT,
  handle TEXT,
  invite TEXT,
  challenge TEXT NOT NULL,
  purpose TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  condition_or_scope TEXT NOT NULL,
  estimated_value REAL NOT NULL DEFAULT 0,
  accepts_in_trade TEXT,
  open_to_offers INTEGER NOT NULL DEFAULT 0,
  bulky INTEGER NOT NULL DEFAULT 0,
  fulfillment TEXT NOT NULL,
  trade_modes TEXT NOT NULL,
  item_or_service TEXT NOT NULL,
  location TEXT,
  handle TEXT NOT NULL,
  ownership_photo INTEGER NOT NULL DEFAULT 0,
  example INTEGER NOT NULL DEFAULT 0,
  linked_want_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listing_photos (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  bytes BLOB NOT NULL,
  photo_b64 TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS want_offers (
  id TEXT PRIMARY KEY,
  want_id TEXT NOT NULL,
  from_handle TEXT NOT NULL,
  listing_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trades (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  actor_handle TEXT NOT NULL,
  owner_handle TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  title TEXT NOT NULL,
  mode TEXT NOT NULL,
  state TEXT NOT NULL,
  participants TEXT NOT NULL,
  roles TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL,
  from_handle TEXT NOT NULL,
  to_handle TEXT NOT NULL,
  role TEXT NOT NULL,
  stars INTEGER NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL,
  admin_note TEXT,
  created_at TEXT NOT NULL,
  moderated_at TEXT
);

CREATE TABLE IF NOT EXISTS blog_posts (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  from_handle TEXT NOT NULL,
  to_handle TEXT NOT NULL,
  listing_id TEXT,
  alg TEXT,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  sender_pub TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_keys (
  handle TEXT PRIMARY KEY,
  public_jwk TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recovery_codes (
  code_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_listings_kind ON listings(kind, created_at);
CREATE INDEX IF NOT EXISTS idx_listings_handle ON listings(handle);
CREATE INDEX IF NOT EXISTS idx_listings_want ON listings(linked_want_id);
CREATE INDEX IF NOT EXISTS idx_want_offers ON want_offers(want_id, created_at);
CREATE INDEX IF NOT EXISTS idx_photos_listing ON listing_photos(listing_id);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
CREATE INDEX IF NOT EXISTS idx_reviews_to ON reviews(to_handle, status);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(from_handle, to_handle, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);
CREATE INDEX IF NOT EXISTS idx_deals_listing ON deals(listing_id);

CREATE TABLE IF NOT EXISTS negotiate_rooms (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  trade_id TEXT,
  deal_id TEXT,
  party_a TEXT NOT NULL,
  party_b TEXT NOT NULL,
  created_by TEXT NOT NULL,
  state TEXT NOT NULL,
  proposal_from TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS negotiate_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  from_handle TEXT NOT NULL,
  kind TEXT NOT NULL,
  alg TEXT,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  sender_pub TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS negotiate_reads (
  room_id TEXT NOT NULL,
  handle TEXT NOT NULL,
  last_read_at TEXT NOT NULL,
  PRIMARY KEY (room_id, handle)
);

CREATE TABLE IF NOT EXISTS negotiate_notices (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  room_id TEXT NOT NULL,
  listing_id TEXT,
  kind TEXT NOT NULL,
  from_handle TEXT,
  created_at TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_negotiate_pair ON negotiate_rooms(listing_id, party_a, party_b);
CREATE INDEX IF NOT EXISTS idx_negotiate_party_a ON negotiate_rooms(party_a, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_party_b ON negotiate_rooms(party_b, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_listing ON negotiate_rooms(listing_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_messages_room ON negotiate_messages(room_id, created_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_notices_handle ON negotiate_notices(handle, seen, created_at);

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
