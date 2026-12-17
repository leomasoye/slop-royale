-- Phase 8 — Extend player_chests CHECK constraint for 'crystal' and 'legendary' tiers
PRAGMA foreign_keys=OFF;

CREATE TABLE player_chests_new (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('wooden', 'silver', 'gold', 'obsidian', 'crystal', 'legendary')),
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  opened_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT INTO player_chests_new (id, user_id, tier, source, created_at, opened_at)
SELECT id, user_id, tier, source, created_at, opened_at FROM player_chests;

DROP TABLE player_chests;

ALTER TABLE player_chests_new RENAME TO player_chests;

CREATE INDEX IF NOT EXISTS idx_player_chests_user_opened
  ON player_chests(user_id, opened_at, created_at);

PRAGMA foreign_keys=ON;

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0008_legendary_chest', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
