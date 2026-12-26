-- Phase 10 — Player inventory items (keys & consumables)
CREATE TABLE IF NOT EXISTS player_items (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL CHECK (item_id IN ('upgrade_key', 'choice_key', 'crystal_key')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_items_user
  ON player_items(user_id);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0010_player_items', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
