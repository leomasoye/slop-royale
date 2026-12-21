-- Phase 9 — Solo PvE energy (max 10, +3/hour regen)
CREATE TABLE IF NOT EXISTS player_pve_energy (
  user_id TEXT PRIMARY KEY,
  energy INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0009_pve_energy', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
