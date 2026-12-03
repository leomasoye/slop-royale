-- Phase 2 — Player cards, chests, daily claims, and idempotent reward ledger
CREATE TABLE IF NOT EXISTS player_cards (
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  copies INTEGER NOT NULL DEFAULT 0,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_chests (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('wooden', 'silver', 'gold', 'obsidian')),
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_chests_user_opened
  ON player_chests(user_id, opened_at, created_at);

CREATE TABLE IF NOT EXISTS player_daily_claims (
  user_id TEXT NOT NULL,
  claim_type TEXT NOT NULL,
  claim_date TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, claim_type, claim_date),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reward_ledger (
  idempotency_key TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  delta_gold INTEGER NOT NULL DEFAULT 0,
  delta_crystals INTEGER NOT NULL DEFAULT 0,
  delta_xp INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reward_ledger_user_created
  ON reward_ledger(user_id, created_at);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0003_progression', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
