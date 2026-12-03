-- Phase 1 — Player profiles, credentials, HttpOnly sessions, and synced decks
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  avatar_id TEXT NOT NULL DEFAULT 'leoy',
  is_guest INTEGER NOT NULL DEFAULT 1,
  trophies INTEGER NOT NULL DEFAULT 0,
  best_trophies INTEGER NOT NULL DEFAULT 0,
  league_id TEXT NOT NULL DEFAULT 'wooden',
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  royal_gold INTEGER NOT NULL DEFAULT 0,
  transcendent_crystals INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_credentials (
  user_id TEXT PRIMARY KEY NOT NULL,
  username_lower TEXT UNIQUE NOT NULL,
  username_raw TEXT,
  email_lower TEXT UNIQUE,
  email_raw TEXT,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS player_decks (
  user_id TEXT NOT NULL,
  slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index < 3),
  cards_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, slot_index),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0002_accounts', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
