import {
  DEFAULT_AVATAR_ID,
  DEFAULT_SEASON,
  RANKED_RECENT_OPPONENT_TTL_MS,
  getLeagueById,
  resolveVersusArenaId,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type MatchHistoryItem,
  type MatchHistoryResponse,
  type MatchOutcome,
  type SeasonInfo,
} from '@slop-royale/shared';

interface SeasonRow {
  id: string;
  name: string;
  starts_at: number;
  ends_at: number;
  is_active: number;
}

interface LeaderboardUserRow {
  id: string;
  display_name: string;
  avatar_id: string;
  is_guest: number;
  trophies: number;
  best_trophies: number;
  league_id: string;
  level: number;
  updated_at: number;
}

interface MatchRow {
  id: string;
  mode: string;
  arena_id: string;
  season_id: string | null;
  p0_user_id: string | null;
  p1_user_id: string | null;
  winner_team: number | null;
  p0_trophy_delta: number;
  p1_trophy_delta: number;
  duration_sec: number;
  finished_at: number;
}

interface OpponentSummaryRow {
  id: string;
  display_name: string;
  avatar_id: string;
  league_id: string;
}

function mapLeaderboardEntry(row: LeaderboardUserRow, rank: number): LeaderboardEntry {
  return {
    rank,
    userId: row.id,
    displayName: row.display_name,
    avatarId: row.avatar_id || DEFAULT_AVATAR_ID,
    isGuest: row.is_guest === 1,
    trophies: row.trophies,
    bestTrophies: row.best_trophies,
    leagueId: getLeagueById(row.league_id).id,
    level: row.level,
  };
}

export function isMissingRankedTableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('no such table') &&
    (msg.includes('seasons') || msg.includes('matches'))
  );
}

export async function ensureRankedTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS seasons (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        starts_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS matches (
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
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_users_trophies_rank
       ON users(trophies DESC, updated_at ASC)`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_matches_p0_finished
       ON matches(p0_user_id, finished_at DESC)`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_matches_p1_finished
       ON matches(p1_user_id, finished_at DESC)`
    )
    .run();
  await db
    .prepare(
      `INSERT OR IGNORE INTO seasons (id, name, starts_at, ends_at, is_active)
       VALUES (?, ?, ?, ?, 1)`
    )
    .bind(
      DEFAULT_SEASON.id,
      DEFAULT_SEASON.name,
      DEFAULT_SEASON.startsAt,
      DEFAULT_SEASON.endsAt
    )
    .run();
}

export async function getActiveSeason(db: D1Database): Promise<SeasonInfo> {
  const query = () =>
    db
      .prepare(
        `SELECT id, name, starts_at, ends_at, is_active
         FROM seasons
         WHERE is_active = 1
         ORDER BY starts_at DESC
         LIMIT 1`
      )
      .first<SeasonRow>();

  try {
    let row: SeasonRow | null = null;
    try {
      row = await query();
    } catch (err) {
      if (!isMissingRankedTableError(err)) throw err;
      await ensureRankedTables(db);
      row = await query();
    }

    if (!row) return DEFAULT_SEASON;
    return {
      id: row.id,
      name: row.name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      isActive: row.is_active === 1,
    };
  } catch {
    return DEFAULT_SEASON;
  }
}

export async function getLeaderboard(
  db: D1Database,
  viewerUserId: string | null,
  limit = 100
): Promise<LeaderboardResponse> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));

  const [season, topRes, totalRow, viewerRow] = await Promise.all([
    getActiveSeason(db),
    db
      .prepare(
        `SELECT id, display_name, avatar_id, is_guest, trophies, best_trophies, league_id, level, updated_at
         FROM users
         WHERE is_guest = 0
         ORDER BY trophies DESC, updated_at ASC
         LIMIT ?`
      )
      .bind(safeLimit)
      .all<LeaderboardUserRow>(),
    db.prepare('SELECT COUNT(*) AS total FROM users WHERE is_guest = 0').first<{ total: number }>(),
    viewerUserId
      ? db
          .prepare(
            `SELECT id, display_name, avatar_id, is_guest, trophies, best_trophies, league_id, level, updated_at
             FROM users
             WHERE id = ?`
          )
          .bind(viewerUserId)
          .first<LeaderboardUserRow>()
      : Promise.resolve(null),
  ]);

  const entries = (topRes.results ?? []).map((row, idx) =>
    mapLeaderboardEntry(row, idx + 1)
  );
  const totalPlayers = typeof totalRow?.total === 'number' ? totalRow.total : entries.length;

  let myRank: number | null = null;
  let myEntry: LeaderboardEntry | null = null;

  if (viewerRow && viewerRow.is_guest === 0) {
    const inTop = entries.find((e) => e.userId === viewerRow.id);
    if (inTop) {
      myRank = inTop.rank;
      myEntry = inTop;
    } else {
      const rankRow = await db
        .prepare(
          `SELECT COUNT(*) AS higher_count
           FROM users
           WHERE is_guest = 0 AND (trophies > ? OR (trophies = ? AND updated_at < ?))`
        )
        .bind(viewerRow.trophies, viewerRow.trophies, viewerRow.updated_at)
        .first<{ higher_count: number }>();
      myRank = (typeof rankRow?.higher_count === 'number' ? rankRow.higher_count : 0) + 1;
      myEntry = mapLeaderboardEntry(viewerRow, myRank);
    }
  }

  return {
    season,
    entries,
    myRank,
    myEntry,
    totalPlayers,
  };
}

export async function getMatchHistory(
  db: D1Database,
  userId: string,
  limit = 20
): Promise<MatchHistoryResponse> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const queryMatches = () =>
    db
      .prepare(
        `SELECT id, mode, arena_id, season_id, p0_user_id, p1_user_id, winner_team,
                p0_trophy_delta, p1_trophy_delta, duration_sec, finished_at
         FROM matches
         WHERE p0_user_id = ? OR p1_user_id = ?
         ORDER BY finished_at DESC
         LIMIT ?`
      )
      .bind(userId, userId, safeLimit)
      .all<MatchRow>();

  let rows: MatchRow[] = [];
  try {
    const res = await queryMatches();
    rows = res.results ?? [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isMissingRankedTableError(err) || msg.toLowerCase().includes('no such table')) {
      try {
        await ensureRankedTables(db);
        const res = await queryMatches();
        rows = res.results ?? [];
      } catch (retryErr) {
        const retryMsg =
          retryErr instanceof Error ? retryErr.message : String(retryErr);
        if (retryMsg.toLowerCase().includes('no such table')) {
          return { matches: [] };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }
  const opponentIds = new Set<string>();
  for (const row of rows) {
    const oppId = row.p0_user_id === userId ? row.p1_user_id : row.p0_user_id;
    if (oppId) opponentIds.add(oppId);
  }

  const opponentMap = new Map<string, OpponentSummaryRow>();
  if (opponentIds.size > 0) {
    const ids = Array.from(opponentIds);
    const placeholders = ids.map(() => '?').join(', ');
    const oppRes = await db
      .prepare(
        `SELECT id, display_name, avatar_id, league_id
         FROM users
         WHERE id IN (${placeholders})`
      )
      .bind(...ids)
      .all<OpponentSummaryRow>();
    for (const opp of oppRes.results ?? []) {
      opponentMap.set(opp.id, opp);
    }
  }

  const matches: MatchHistoryItem[] = rows.map((row) => {
    const isP0 = row.p0_user_id === userId;
    const myTeam = isP0 ? 0 : 1;
    let outcome: MatchOutcome = 'draw';
    if (row.winner_team === 0 || row.winner_team === 1) {
      outcome = row.winner_team === myTeam ? 'victory' : 'defeat';
    }
    const trophyDelta = isP0 ? row.p0_trophy_delta : row.p1_trophy_delta;
    const oppId = isP0 ? row.p1_user_id : row.p0_user_id;
    const oppRow = oppId ? opponentMap.get(oppId) : undefined;
    const mode: MatchHistoryItem['mode'] =
      row.mode === 'ranked' || row.mode === 'quick' || row.mode === 'private'
        ? row.mode
        : 'quick';

    return {
      id: row.id,
      mode,
      arenaId: resolveVersusArenaId(row.arena_id),
      seasonId: row.season_id ?? null,
      outcome,
      trophyDelta,
      durationSec: row.duration_sec,
      finishedAt: row.finished_at,
      opponent: {
        userId: oppId ?? null,
        displayName: oppRow?.display_name ?? 'Adversaire',
        avatarId: oppRow?.avatar_id || DEFAULT_AVATAR_ID,
        leagueId: getLeagueById(oppRow?.league_id).id,
      },
    };
  });

  return { matches };
}

export async function getPlayerRankedQueueInfo(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<{ trophies: number; lastOpponentId: string | null }> {
  const [userRow, lastMatch] = await Promise.all([
    db
      .prepare('SELECT trophies FROM users WHERE id = ?')
      .bind(userId)
      .first<{ trophies: number }>(),
    db
      .prepare(
        `SELECT p0_user_id, p1_user_id, finished_at
         FROM matches
         WHERE (p0_user_id = ? OR p1_user_id = ?) AND mode = 'ranked'
         ORDER BY finished_at DESC
         LIMIT 1`
      )
      .bind(userId, userId)
      .first<{ p0_user_id: string | null; p1_user_id: string | null; finished_at: number }>()
      .catch(() => null),
  ]);

  const isRecent =
    lastMatch !== null &&
    typeof lastMatch.finished_at === 'number' &&
    nowMs - lastMatch.finished_at < RANKED_RECENT_OPPONENT_TTL_MS;

  const lastOpponentId =
    isRecent && lastMatch
      ? lastMatch.p0_user_id === userId
        ? lastMatch.p1_user_id
        : lastMatch.p0_user_id
      : null;

  return {
    trophies: typeof userRow?.trophies === 'number' ? userRow.trophies : 0,
    lastOpponentId: lastOpponentId ?? null,
  };
}
