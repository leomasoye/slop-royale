-- Quests Royal System (Daily & Permanent Milestones)
CREATE TABLE IF NOT EXISTS player_quest_progress (
  user_id TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quest_id, period_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quest_progress_user_period
  ON player_quest_progress(user_id, period_key);

CREATE TABLE IF NOT EXISTS player_quest_claims (
  user_id TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quest_id, period_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quest_claims_user
  ON player_quest_claims(user_id);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0006_quests', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
