import {
  PVE_CHAPTERS,
  PVE_DAILY_REPEAT_REWARD_CAP,
  PVE_ENERGY_COST,
  PVE_ENERGY_GOLD_COST,
  PVE_ENERGY_MAX,
  PVE_STAGES,
  computePveEnergy,
  computePveStars,
  getLeagueById,
  getPlayerLevelFromXp,
  getPveChapterDef,
  getPveStageDef,
  isPveChapterCompleted,
  isPveChapterUnlocked,
  isPveStageUnlocked,
  toPveEnergyState,
  type GameState,
  type MatchRewardPayload,
  type PlayerChestState,
  type PveBuyEnergyResponse,
  type PveChapterView,
  type PveEnergyState,
  type PveStageProgress,
  type PveStagesResponse,
  type TeamId,
} from '@slop-royale/shared';
import {
  grantChest,
  grantMilestoneChestsForLevelRange,
  isUniqueConstraintError,
} from '../progression/service.js';
import { recordMatchQuestProgress } from '../quests/service.js';
import { grantPlayerSkin, loadPlayerOwnedSkinIds } from '../shop/service.js';

interface UserPveRow {
  id: string;
  trophies: number;
  league_id: string;
  xp: number;
  level: number;
  royal_gold: number;
  transcendent_crystals: number;
}

interface PveProgressRow {
  user_id: string;
  stage_id: string;
  best_stars: number;
  best_time_sec: number;
  first_cleared_at: number | null;
  clear_count: number;
}

function getUtcDayStartMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
}

function isMissingPveTableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('no such table') && msg.includes('player_pve_progress');
}

async function ensurePveProgressTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_pve_progress (
        user_id TEXT NOT NULL,
        stage_id TEXT NOT NULL,
        best_stars INTEGER NOT NULL DEFAULT 0,
        best_time_sec INTEGER NOT NULL DEFAULT 0,
        first_cleared_at INTEGER,
        clear_count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, stage_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_pve_progress_user ON player_pve_progress(user_id)`
    )
    .run();
}

async function loadUserPveProgressRows(
  db: D1Database,
  userId: string
): Promise<PveProgressRow[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count
         FROM player_pve_progress
         WHERE user_id = ?`
      )
      .bind(userId)
      .all<PveProgressRow>();

  try {
    const res = await query();
    return res.results ?? [];
  } catch (err) {
    if (!isMissingPveTableError(err)) throw err;
    await ensurePveProgressTable(db);
    const res = await query();
    return res.results ?? [];
  }
}

async function countTodayPveRepeatRewards(
  db: D1Database,
  userId: string,
  nowMs: number
): Promise<number> {
  const dayStart = getUtcDayStartMs(nowMs);
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM reward_ledger
       WHERE user_id = ? AND reason = 'pve_repeat' AND created_at >= ?`
    )
    .bind(userId, dayStart)
    .first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

async function reconcileEarnedPveSkins(
  db: D1Database,
  userId: string,
  progressRows: readonly PveProgressRow[],
  nowMs: number
): Promise<void> {
  const earnedStages = PVE_STAGES.filter((stage) => {
    const skinId = stage.firstClearRewards.skinId;
    if (!skinId) return false;
    const minStars = stage.firstClearRewards.skinMinStars ?? 1;
    const row = progressRows.find((r) => r.stage_id === stage.id);
    return Boolean(row && row.best_stars >= minStars);
  });
  if (earnedStages.length === 0) return;

  const ownedSkinSet = new Set(await loadPlayerOwnedSkinIds(db, userId));
  for (const stage of earnedStages) {
    const skinId = stage.firstClearRewards.skinId!;
    if (ownedSkinSet.has(skinId)) continue;
    await grantPlayerSkin(
      db,
      userId,
      skinId,
      `pve_boss:${stage.id}`,
      `pve-skin:${userId}:${stage.id}`,
      nowMs
    );
    ownedSkinSet.add(skinId);
  }
}

interface PveEnergyRow {
  user_id: string;
  energy: number;
  updated_at: number;
}

function isMissingPveEnergyTableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('no such table') && msg.includes('player_pve_energy');
}

async function ensurePveEnergyTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_pve_energy (
        user_id TEXT PRIMARY KEY,
        energy INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
}

async function loadPveEnergyRow(
  db: D1Database,
  userId: string
): Promise<PveEnergyRow | null> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, energy, updated_at
         FROM player_pve_energy
         WHERE user_id = ?`
      )
      .bind(userId)
      .first<PveEnergyRow>();

  try {
    return (await query()) ?? null;
  } catch (err) {
    if (!isMissingPveEnergyTableError(err)) throw err;
    await ensurePveEnergyTable(db);
    return (await query()) ?? null;
  }
}

export async function loadPveEnergy(
  db: D1Database,
  userId: string | null,
  nowMs = Date.now()
): Promise<PveEnergyState> {
  if (!userId) {
    return toPveEnergyState(PVE_ENERGY_MAX, nowMs, nowMs);
  }
  const row = await loadPveEnergyRow(db, userId);
  if (!row) {
    return toPveEnergyState(PVE_ENERGY_MAX, nowMs, nowMs);
  }
  return toPveEnergyState(row.energy, row.updated_at, nowMs);
}

async function savePveEnergyRow(
  db: D1Database,
  userId: string,
  energy: number,
  updatedAt: number
): Promise<void> {
  const run = () =>
    db
      .prepare(
        `INSERT INTO player_pve_energy (user_id, energy, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET energy = excluded.energy, updated_at = excluded.updated_at`
      )
      .bind(userId, energy, updatedAt)
      .run();

  try {
    await run();
  } catch (err) {
    if (!isMissingPveEnergyTableError(err)) throw err;
    await ensurePveEnergyTable(db);
    await run();
  }
}

export async function consumePveEnergy(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<{ ok: true; state: PveEnergyState } | { ok: false; state: PveEnergyState }> {
  const row = await loadPveEnergyRow(db, userId);
  const current = row
    ? computePveEnergy(row.energy, row.updated_at, nowMs)
    : { energy: PVE_ENERGY_MAX, updatedAt: nowMs };

  if (current.energy < PVE_ENERGY_COST) {
    return {
      ok: false,
      state: toPveEnergyState(current.energy, current.updatedAt, nowMs),
    };
  }

  const nextEnergy = current.energy - PVE_ENERGY_COST;
  const nextUpdatedAt = current.energy >= PVE_ENERGY_MAX ? nowMs : current.updatedAt;
  await savePveEnergyRow(db, userId, nextEnergy, nextUpdatedAt);
  return {
    ok: true,
    state: toPveEnergyState(nextEnergy, nextUpdatedAt, nowMs),
  };
}

export async function refundPveEnergy(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<void> {
  const row = await loadPveEnergyRow(db, userId);
  if (!row) return;
  const current = computePveEnergy(row.energy, row.updated_at, nowMs);
  const nextEnergy = Math.min(PVE_ENERGY_MAX, current.energy + PVE_ENERGY_COST);
  const nextUpdatedAt = nextEnergy >= PVE_ENERGY_MAX ? nowMs : current.updatedAt;
  await savePveEnergyRow(db, userId, nextEnergy, nextUpdatedAt);
}

export type BuyPveEnergyResult =
  | { ok: true; data: PveBuyEnergyResponse }
  | { ok: false; status: number; error: string };

export async function buyPveEnergyWithGold(
  db: D1Database,
  userId: string,
  requestedAmount: number,
  purchaseId: string,
  nowMs = Date.now()
): Promise<BuyPveEnergyResult> {
  if (!Number.isInteger(requestedAmount) || requestedAmount < 1 || requestedAmount > PVE_ENERGY_MAX) {
    return { ok: false, status: 400, error: 'Quantité d’énergie invalide.' };
  }

  await ensurePveEnergyTable(db);

  const [userRow, energyRow] = await Promise.all([
    db
      .prepare('SELECT id, royal_gold FROM users WHERE id = ?')
      .bind(userId)
      .first<{ id: string; royal_gold: number }>(),
    loadPveEnergyRow(db, userId),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  const current = energyRow
    ? computePveEnergy(energyRow.energy, energyRow.updated_at, nowMs)
    : { energy: PVE_ENERGY_MAX, updatedAt: nowMs };

  const missing = PVE_ENERGY_MAX - current.energy;
  if (missing <= 0) {
    return { ok: false, status: 400, error: 'Ton énergie est déjà au maximum.' };
  }

  const amountBought = Math.min(requestedAmount, missing);
  const goldSpent = amountBought * PVE_ENERGY_GOLD_COST;

  if (userRow.royal_gold < goldSpent) {
    return {
      ok: false,
      status: 400,
      error: `Il manque ${goldSpent - userRow.royal_gold} Or Royal.`,
    };
  }

  const nextEnergy = current.energy + amountBought;
  const nextUpdatedAt = nextEnergy >= PVE_ENERGY_MAX ? nowMs : current.updatedAt;
  const nextGold = userRow.royal_gold - goldSpent;
  const idempotencyKey = `pve-energy:${userId}:${purchaseId}`;

  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'pve_energy_purchase', ?, 0, 0, ?, ?)`
      )
      .bind(
        idempotencyKey,
        userId,
        -goldSpent,
        JSON.stringify({ amountBought, goldSpent, nextEnergy }),
        nowMs
      ),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = royal_gold - ?, updated_at = ?
         WHERE id = ? AND royal_gold >= ?`
      )
      .bind(goldSpent, nowMs, userId, goldSpent),
    db
      .prepare(
        `INSERT INTO player_pve_energy (user_id, energy, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET energy = excluded.energy, updated_at = excluded.updated_at`
      )
      .bind(userId, nextEnergy, nextUpdatedAt),
  ]);

  const goldUpdateChanges = results[1]?.meta?.changes ?? 0;
  if (goldUpdateChanges === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Or Royal insuffisant pour cette recharge.',
    };
  }

  return {
    ok: true,
    data: {
      energy: toPveEnergyState(nextEnergy, nextUpdatedAt, nowMs),
      royalGold: nextGold,
      amountBought,
      goldSpent,
    },
  };
}

export async function getPlayerPveStages(
  db: D1Database,
  userId: string | null,
  nowMs = Date.now()
): Promise<PveStagesResponse> {
  const progressByStage = new Map<string, PveStageProgress>();
  const clearedIds = new Set<string>();
  let repeatUsedToday = 0;

  const energy = await loadPveEnergy(db, userId, nowMs);

  if (userId) {
    const [rows, usedCount] = await Promise.all([
      loadUserPveProgressRows(db, userId),
      countTodayPveRepeatRewards(db, userId, nowMs),
    ]);
    await reconcileEarnedPveSkins(db, userId, rows, nowMs);
    repeatUsedToday = usedCount;
    for (const r of rows) {
      progressByStage.set(r.stage_id, {
        stageId: r.stage_id,
        bestStars: r.best_stars,
        bestTimeSec: r.best_time_sec,
        firstClearedAt: r.first_cleared_at ?? null,
        clearCount: r.clear_count,
      });
      if (r.first_cleared_at !== null || r.clear_count > 0) {
        clearedIds.add(r.stage_id);
      }
    }
  }

  let totalStars = 0;
  const stages = PVE_STAGES.map((stage) => {
    const prog = progressByStage.get(stage.id);
    const bestStars = prog?.bestStars ?? 0;
    const cleared = Boolean(prog && (prog.firstClearedAt !== null || prog.clearCount > 0));
    totalStars += bestStars;
    return {
      ...stage,
      unlocked: isPveStageUnlocked(stage.id, clearedIds),
      cleared,
      bestStars,
      bestTimeSec: prog?.bestTimeSec ?? 0,
      clearCount: prog?.clearCount ?? 0,
    };
  });

  const chapters: PveChapterView[] = PVE_CHAPTERS.map((chapter) => ({
    ...chapter,
    unlocked: isPveChapterUnlocked(chapter.id, clearedIds, totalStars),
    completed: isPveChapterCompleted(chapter.id, clearedIds),
  }));

  return {
    chapters,
    stages,
    totalStars,
    maxStars: PVE_STAGES.length * 3,
    repeatRewardsRemainingToday: Math.max(
      0,
      PVE_DAILY_REPEAT_REWARD_CAP - repeatUsedToday
    ),
    dailyRepeatRewardCap: PVE_DAILY_REPEAT_REWARD_CAP,
    energy,
  };
}

export async function canUserStartPveStage(
  db: D1Database,
  userId: string,
  stageId: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const stage = getPveStageDef(stageId);
  if (!stage) {
    return { ok: false, status: 400, error: 'Niveau PvE introuvable.' };
  }
  const rows = await loadUserPveProgressRows(db, userId);
  const clearedIds = new Set(
    rows
      .filter((r) => r.first_cleared_at !== null || r.clear_count > 0)
      .map((r) => r.stage_id)
  );
  if (!isPveChapterUnlocked(stage.chapterId, clearedIds)) {
    const chapter = getPveChapterDef(stage.chapterId);
    return {
      ok: false,
      status: 403,
      error: chapter?.unlockHint ?? 'Ce chapitre est encore verrouillé.',
    };
  }
  if (!isPveStageUnlocked(stage.id, clearedIds)) {
    return {
      ok: false,
      status: 403,
      error: 'Termine d’abord le niveau précédent pour débloquer celui-ci.',
    };
  }
  return { ok: true };
}

export interface FinalizePveInput {
  roomCode: string;
  matchSeq: number;
  userId: string | null;
  stageId: string;
  winner: TeamId | 'draw';
  finishedState: GameState;
  now?: number;
}

export interface FinalizePveResult {
  matchId: string;
  alreadyFinalized: boolean;
  reward: MatchRewardPayload | null;
}

export async function finalizePveStage(
  db: D1Database,
  input: FinalizePveInput
): Promise<FinalizePveResult> {
  const nowMs = input.now ?? Date.now();
  const matchId = `pve-match:${input.roomCode.toUpperCase()}:${input.matchSeq}`;
  const stage = getPveStageDef(input.stageId);
  if (!stage || !input.userId) {
    return { matchId, alreadyFinalized: false, reward: null };
  }

  const user = await db
    .prepare(
      `SELECT id, trophies, league_id, xp, level, royal_gold, transcendent_crystals
       FROM users WHERE id = ?`
    )
    .bind(input.userId)
    .first<UserPveRow>();

  if (!user) {
    return { matchId, alreadyFinalized: false, reward: null };
  }

  const league = getLeagueById(user.league_id);

  if (input.winner !== 0) {
    if (input.finishedState.forfeitedBy !== 0) {
      try {
        await recordMatchQuestProgress(db, {
          userId: user.id,
          mode: 'pve',
          outcome: 'defeat',
          stats: input.finishedState.players[0].stats,
          now: nowMs,
        });
      } catch {
        // Quest tracking must never fail PvE finalization
      }
    }
    return {
      matchId,
      alreadyFinalized: false,
      reward: {
        matchId,
        mode: 'pve',
        arenaId: stage.arenaId,
        outcome: 'defeat',
        trophyDelta: 0,
        previousTrophies: user.trophies,
        newTrophies: user.trophies,
        previousLeagueId: league.id,
        newLeagueId: league.id,
        promoted: false,
        promotionCrystals: 0,
        royalGold: 0,
        xp: 0,
        leveledUpPlayer: false,
        newPlayerLevel: user.level,
        grantedChest: null,
        grantedMilestoneChests: [],
        dailyCapReached: false,
        levelCapApplied: null,
        pveStageId: stage.id,
        pveStars: 0,
        pveIsFirstClear: false,
        transcendentCrystals: 0,
        grantedSkinId: null,
      },
    };
  }

  const stars = Math.max(1, computePveStars(stage, input.finishedState));
  const durationSec = Math.max(1, Math.round(input.finishedState.elapsed));

  const queryProgress = () =>
    db
      .prepare(
        `SELECT user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count
         FROM player_pve_progress
         WHERE user_id = ? AND stage_id = ?`
      )
      .bind(user.id, stage.id)
      .first<PveProgressRow>();

  let existingProgress: PveProgressRow | null = null;
  try {
    existingProgress = await queryProgress();
  } catch (err) {
    if (!isMissingPveTableError(err)) throw err;
    await ensurePveProgressTable(db);
    existingProgress = await queryProgress();
  }

  const isFirstClear =
    !existingProgress || existingProgress.first_cleared_at === null;

  let royalGold = 0;
  let transcendentCrystals = 0;
  let xp = 0;
  let dailyCapReached = false;

  if (isFirstClear) {
    royalGold = stage.firstClearRewards.royalGold;
    transcendentCrystals = stage.firstClearRewards.transcendentCrystals;
    xp = stage.firstClearRewards.xp;
  } else {
    const usedToday = await countTodayPveRepeatRewards(db, user.id, nowMs);
    if (usedToday < PVE_DAILY_REPEAT_REWARD_CAP) {
      royalGold = stage.repeatRewards.royalGold;
      xp = stage.repeatRewards.xp;
    } else {
      dailyCapReached = true;
    }
  }

  const nextGold = user.royal_gold + royalGold;
  const nextCrystals = user.transcendent_crystals + transcendentCrystals;
  const nextXp = user.xp + xp;
  const nextLevel = getPlayerLevelFromXp(nextXp);

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        matchId,
        user.id,
        isFirstClear ? 'pve_first_clear_match' : 'pve_repeat',
        royalGold,
        transcendentCrystals,
        xp,
        JSON.stringify({ stageId: stage.id, stars, durationSec, isFirstClear }),
        nowMs
      ),
  ];

  if (isFirstClear) {
    batch.push(
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, 'pve_first_clear', ?, ?, ?, ?, ?)`
        )
        .bind(
          `pve-first-clear:${user.id}:${stage.id}`,
          user.id,
          royalGold,
          transcendentCrystals,
          xp,
          JSON.stringify({ stageId: stage.id }),
          nowMs
        )
    );
  }

  if (!existingProgress) {
    batch.push(
      db
        .prepare(
          `INSERT INTO player_pve_progress (
            user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count
          ) VALUES (?, ?, ?, ?, ?, 1)`
        )
        .bind(user.id, stage.id, stars, durationSec, nowMs)
    );
  } else {
    const bestStars = Math.max(existingProgress.best_stars, stars);
    const bestTimeSec =
      existingProgress.best_time_sec > 0
        ? Math.min(existingProgress.best_time_sec, durationSec)
        : durationSec;
    batch.push(
      db
        .prepare(
          `UPDATE player_pve_progress
           SET best_stars = ?, best_time_sec = ?,
               first_cleared_at = COALESCE(first_cleared_at, ?),
               clear_count = clear_count + 1
           WHERE user_id = ? AND stage_id = ?`
        )
        .bind(bestStars, bestTimeSec, nowMs, user.id, stage.id)
    );
  }

  batch.push(
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nextCrystals, nextXp, nextLevel, nowMs, user.id)
  );

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { matchId, alreadyFinalized: true, reward: null };
    }
    throw err;
  }

  let grantedChest: PlayerChestState | null = null;
  if (isFirstClear && stage.firstClearRewards.chestTier) {
    const chestRes = await grantChest(
      db,
      user.id,
      stage.firstClearRewards.chestTier,
      `pve_first_clear:${stage.id}`,
      `pve-chest:${user.id}:${stage.id}`,
      nowMs
    );
    if (chestRes.granted && chestRes.chest) {
      grantedChest = chestRes.chest;
    }
  }

  const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
    db,
    user.id,
    user.level,
    nextLevel,
    nowMs
  );

  let grantedSkinId: string | null = null;
  const bestStarsAfter = Math.max(existingProgress?.best_stars ?? 0, stars);
  const requiredSkinStars = stage.firstClearRewards.skinMinStars ?? 1;
  if (stage.firstClearRewards.skinId && bestStarsAfter >= requiredSkinStars) {
    const skinRes = await grantPlayerSkin(
      db,
      user.id,
      stage.firstClearRewards.skinId,
      `pve_boss:${stage.id}`,
      `pve-skin:${user.id}:${stage.id}`,
      nowMs
    );
    if (skinRes.granted && skinRes.skinId) {
      grantedSkinId = skinRes.skinId;
    }
  }

  try {
    await recordMatchQuestProgress(db, {
      userId: user.id,
      mode: 'pve',
      outcome: 'victory',
      stats: input.finishedState.players[0].stats,
      now: nowMs,
    });
  } catch {
    // Quest tracking must never fail PvE finalization
  }

  return {
    matchId,
    alreadyFinalized: false,
    reward: {
      matchId,
      mode: 'pve',
      arenaId: stage.arenaId,
      outcome: 'victory',
      trophyDelta: 0,
      previousTrophies: user.trophies,
      newTrophies: user.trophies,
      previousLeagueId: league.id,
      newLeagueId: league.id,
      promoted: false,
      promotionCrystals: 0,
      royalGold,
      xp,
      leveledUpPlayer: nextLevel > user.level,
      newPlayerLevel: nextLevel,
      grantedChest,
      grantedMilestoneChests,
      dailyCapReached,
      levelCapApplied: null,
      pveStageId: stage.id,
      pveStars: stars,
      pveIsFirstClear: isFirstClear,
      transcendentCrystals,
      grantedSkinId,
    },
  };
}
