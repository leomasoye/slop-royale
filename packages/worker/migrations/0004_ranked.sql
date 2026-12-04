-- Phase 4 — Ranked seasons, match history, and leaderboard index
CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY NOT NULL,
  mode TEXT NOT NULL,
  arena_id TEXT NOT NULL,
  season_id TEXT,
  p0_user_id TEXT,
  p1_user_id TEXT,
  winner_team INTEGER,
  p0_trophy_delta INTEGER NOT NULL DEFAULT 0,
  p1_trophy_delta INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER NOT NULL,
  FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE SET NULL,
  FOREIGN KEY (p0_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (p1_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_users_trophies_rank
  ON users(trophies DESC, updated_at ASC);

CREATE INDEX IF NOT EXISTS idx_matches_p0_finished
  ON matches(p0_user_id, finished_at DESC);

CREATE INDEX IF NOT EXISTS idx_matches_p1_finished
  ON matches(p1_user_id, finished_at DESC);

INSERT OR IGNORE INTO seasons (id, name, starts_at, ends_at, is_active)
VALUES ('season-1', 'Saison 1 — L’Avènement Royal', 1767225600000, 1798761600000, 1);

INSERT OR REPLACE INTO schema_meta (key, value, updated_at)
VALUES ('schema_version', '0004_ranked', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
