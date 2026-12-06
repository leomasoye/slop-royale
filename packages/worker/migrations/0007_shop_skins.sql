-- Phase 6 — Shop daily purchases, player skins, and equipped skins
CREATE TABLE IF NOT EXISTS player_skins (
  user_id TEXT NOT NULL,
  skin_id TEXT NOT NULL,
  source TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, skin_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_skins_user
  ON player_skins(user_id);

CREATE TABLE IF NOT EXISTS player_equipped_skins (
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  skin_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, card_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_equipped_skins_user
  ON player_equipped_skins(user_id);

CREATE TABLE IF NOT EXISTS player_shop_daily_purchases (
  user_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  offer_id TEXT NOT NULL,
  purchased_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day_key, slot_index),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_shop_daily_purchases_user_day
  ON player_shop_daily_purchases(user_id, day_key);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0007_shop_skins', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
