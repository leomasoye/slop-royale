-- Phase 5 — Solo PvE campaign progress
CREATE TABLE IF NOT EXISTS player_pve_progress (
  user_id TEXT NOT NULL,
  stage_id TEXT NOT NULL,
  best_stars INTEGER NOT NULL DEFAULT 0,
  best_time_sec INTEGER NOT NULL DEFAULT 0,
  first_cleared_at INTEGER,
  clear_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, stage_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pve_progress_user
  ON player_pve_progress(user_id);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0005_pve', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
