-- Additive Negotiating Room tables. Safe on the already-deployed production D1 database.
-- Creates new tables and indexes only. Does not drop, rewrite, or delete existing data.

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
