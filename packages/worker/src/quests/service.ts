import {
  DAILY_BONUS_CHEST_TIER,
  DAILY_QUEST_COUNT,
  STARTER_CARD_IDS,
  computeDailyQuestDelta,
  generateDailyQuests,
  getMilestoneQuests,
  getPlayerLevelFromXp,
  getPveStageDef,
  getQuestDef,
  resolveActiveMilestoneQuests,
  type BotDifficulty,
  type MatchOutcome,
  type PlayerCardState,
  type PlayerChestState,
  type PlayerMatchStats,
  type QuestClaimResponse,
  type QuestView,
  type QuestsResponse,
} from '@slop-royale/shared';
import { loadUserProfile } from '../auth/service.js';
import {
  getNextUtcMidnightMs,
  getUtcDateString,
  grantChest,
  grantMilestoneChestsForLevelRange,
  isUniqueConstraintError,
  loadPlayerCards,
} from '../progression/service.js';
import { grantPlayerSkin } from '../shop/service.js';

export type QuestServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string };

interface QuestProgressRow {
  user_id: string;
  quest_id: string;
  period_key: string;
  progress: number;
  updated_at: number;
}

interface QuestClaimRow {
  user_id: string;
  quest_id: string;
  period_key: string;
  claimed_at: number;
}

interface UserQuestRow {
  id: string;
  trophies: number;
  best_trophies: number;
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

function isMissingTableError(err: unknown, tableFragment?: string): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (!msg.includes('no such table')) return false;
  return tableFragment ? msg.includes(tableFragment.toLowerCase()) : true;
}

async function ensureQuestTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_quest_progress (
        user_id TEXT NOT NULL,
        quest_id TEXT NOT NULL,
        period_key TEXT NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, quest_id, period_key),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_quest_progress_user_period
       ON player_quest_progress(user_id, period_key)`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_quest_claims (
        user_id TEXT NOT NULL,
        quest_id TEXT NOT NULL,
        period_key TEXT NOT NULL,
        claimed_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, quest_id, period_key),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_quest_claims_user
       ON player_quest_claims(user_id)`
    )
    .run();
}

async function loadQuestProgressRows(
  db: D1Database,
  userId: string,
  periodDate: string
): Promise<QuestProgressRow[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, quest_id, period_key, progress, updated_at
         FROM player_quest_progress
         WHERE user_id = ? AND period_key = ?`
      )
      .bind(userId, periodDate)
      .all<QuestProgressRow>();

  try {
    const res = await query();
    return res.results ?? [];
  } catch (err) {
    if (!isMissingTableError(err, 'player_quest_progress')) throw err;
    await ensureQuestTables(db);
    const res = await query();
    return res.results ?? [];
  }
}

async function loadQuestClaimRows(
  db: D1Database,
  userId: string,
  periodDate: string
): Promise<QuestClaimRow[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, quest_id, period_key, claimed_at
         FROM player_quest_claims
         WHERE user_id = ? AND period_key IN (?, 'permanent')`
      )
      .bind(userId, periodDate)
      .all<QuestClaimRow>();

  try {
    const res = await query();
    return res.results ?? [];
  } catch (err) {
    if (!isMissingTableError(err, 'player_quest_claims')) throw err;
    await ensureQuestTables(db);
    const res = await query();
    return res.results ?? [];
  }
}

async function loadPveProgressSafe(
  db: D1Database,
  userId: string
): Promise<PveProgressRow[]> {
  try {
    const res = await db
      .prepare(
        `SELECT user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count
         FROM player_pve_progress
         WHERE user_id = ?`
      )
      .bind(userId)
      .all<PveProgressRow>();
    return res.results ?? [];
  } catch (err) {
    if (isMissingTableError(err, 'player_pve_progress')) {
      return [];
    }
    throw err;
  }
}

function getUtcDayStartMs(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    0,
    0,
    0,
    0
  );
}

function getEligibleDailyCardIds(
  cards: readonly PlayerCardState[],
  nowMs: number
): string[] {
  const dayStartMs = getUtcDayStartMs(nowMs);
  const eligible = new Set<string>(STARTER_CARD_IDS);
  for (const card of cards) {
    if (card.unlockedAt < dayStartMs) {
      eligible.add(card.cardId);
    }
  }
  return Array.from(eligible);
}

export async function getPlayerQuests(
  db: D1Database,
  userId: string | null,
  nowMs = Date.now()
): Promise<QuestsResponse> {
  const periodDate = getUtcDateString(nowMs);
  const dailyResetAt = getNextUtcMidnightMs(nowMs);

  if (!userId) {
    const dailyDefs = generateDailyQuests(periodDate, null, STARTER_CARD_IDS);
    const allMilestones = getMilestoneQuests();
    const activeMilestones = resolveActiveMilestoneQuests(new Set());
    const defs = [...dailyDefs, ...activeMilestones];
    const quests: QuestView[] = defs.map((q) => ({
      ...q,
      periodKey: q.category === 'daily' ? periodDate : 'permanent',
      progress: 0,
      completed: false,
      claimed: false,
      claimedAt: null,
      expiresAt: q.category === 'daily' ? dailyResetAt : null,
    }));
    return {
      dailyResetAt,
      periodDate,
      claimableCount: 0,
      dailyBonus: {
        claimedCount: 0,
        requiredCount: DAILY_QUEST_COUNT,
        chestTier: DAILY_BONUS_CHEST_TIER,
        granted: false,
      },
      milestoneSummary: {
        claimedTiers: 0,
        totalTiers: allMilestones.length,
      },
      quests,
    };
  }

  const [progressRows, claimRows, userRow, cards, pveRows] = await Promise.all([
    loadQuestProgressRows(db, userId, periodDate),
    loadQuestClaimRows(db, userId, periodDate),
    db
      .prepare(
        `SELECT id, trophies, best_trophies, league_id, xp, level, royal_gold, transcendent_crystals
         FROM users WHERE id = ?`
      )
      .bind(userId)
      .first<UserQuestRow>(),
    loadPlayerCards(db, userId),
    loadPveProgressSafe(db, userId),
  ]);

  const dailyProgressMap = new Map<string, number>();
  for (const row of progressRows) {
    dailyProgressMap.set(row.quest_id, row.progress);
  }

  const claimsMap = new Map<string, QuestClaimRow>();
  const claimedPermanentIds = new Set<string>();
  for (const row of claimRows) {
    claimsMap.set(`${row.quest_id}:${row.period_key}`, row);
    if (row.period_key === 'permanent') {
      claimedPermanentIds.add(row.quest_id);
    }
  }

  const chapterStars = new Map<string, number>();
  const clearedStages = new Set<string>();
  for (const pve of pveRows) {
    const stage = getPveStageDef(pve.stage_id);
    if (stage) {
      chapterStars.set(
        stage.chapterId,
        (chapterStars.get(stage.chapterId) ?? 0) + pve.best_stars
      );
    }
    if (pve.first_cleared_at !== null || pve.clear_count > 0) {
      clearedStages.add(pve.stage_id);
    }
  }

  const maxCardLevel = cards.reduce((acc, c) => Math.max(acc, c.level), 1);
  const ownedCardCount = cards.length;
  const bestTrophies = userRow?.best_trophies ?? 0;
  const playerLevel = userRow?.level ?? 1;

  const eligibleCardIds = getEligibleDailyCardIds(cards, nowMs);
  const dailyDefs = generateDailyQuests(periodDate, userId, eligibleCardIds);
  const allMilestones = getMilestoneQuests();
  const activeMilestones = resolveActiveMilestoneQuests(claimedPermanentIds);
  const defs = [...dailyDefs, ...activeMilestones];

  const quests: QuestView[] = defs.map((q) => {
    const periodKey = q.category === 'daily' ? periodDate : 'permanent';
    let rawProgress = 0;

    if (q.category === 'daily') {
      rawProgress = dailyProgressMap.get(q.id) ?? 0;
    } else if (q.milestoneMetric) {
      switch (q.milestoneMetric.kind) {
        case 'pve_chapter_stars':
          rawProgress = chapterStars.get(q.milestoneMetric.chapterId) ?? 0;
          break;
        case 'pve_stage_clear':
          rawProgress = clearedStages.has(q.milestoneMetric.stageId) ? 1 : 0;
          break;
        case 'best_trophies':
          rawProgress = bestTrophies;
          break;
        case 'owned_cards':
          rawProgress = ownedCardCount;
          break;
        case 'max_card_level':
          rawProgress = maxCardLevel;
          break;
        case 'player_level':
          rawProgress = playerLevel;
          break;
      }
    }

    const progress = Math.max(0, Math.min(q.target, Math.floor(rawProgress)));
    const completed = progress >= q.target;
    const claimRow = claimsMap.get(`${q.id}:${periodKey}`);
    const claimed = Boolean(claimRow);

    return {
      ...q,
      periodKey,
      progress,
      completed,
      claimed,
      claimedAt: claimRow?.claimed_at ?? null,
      expiresAt: q.category === 'daily' ? dailyResetAt : null,
    };
  });

  const claimableCount = quests.filter((q) => q.completed && !q.claimed).length;
  const claimedDailyCount = quests.filter(
    (q) => q.category === 'daily' && q.claimed
  ).length;

  const claimedTiersCount = allMilestones.filter((m) =>
    claimedPermanentIds.has(m.id)
  ).length;

  return {
    dailyResetAt,
    periodDate,
    claimableCount,
    dailyBonus: {
      claimedCount: claimedDailyCount,
      requiredCount: DAILY_QUEST_COUNT,
      chestTier: DAILY_BONUS_CHEST_TIER,
      granted: claimedDailyCount >= DAILY_QUEST_COUNT,
    },
    milestoneSummary: {
      claimedTiers: claimedTiersCount,
      totalTiers: allMilestones.length,
    },
    quests,
  };
}

export interface RecordMatchQuestInput {
  userId: string;
  mode: 'solo' | 'quick' | 'ranked' | 'pve';
  outcome: MatchOutcome;
  botDifficulty?: BotDifficulty;
  stats?: PlayerMatchStats | null;
  now?: number;
}

export async function recordMatchQuestProgress(
  db: D1Database,
  input: RecordMatchQuestInput
): Promise<void> {
  const nowMs = input.now ?? Date.now();
  const periodDate = getUtcDateString(nowMs);

  const [cards, existingRows] = await Promise.all([
    loadPlayerCards(db, input.userId),
    loadQuestProgressRows(db, input.userId, periodDate),
  ]);

  const eligibleCardIds = getEligibleDailyCardIds(cards, nowMs);
  const dailyDefs = generateDailyQuests(
    periodDate,
    input.userId,
    eligibleCardIds
  );
  const existingMap = new Map(existingRows.map((r) => [r.quest_id, r.progress]));

  const statements: D1PreparedStatement[] = [];
  for (const def of dailyDefs) {
    const delta = computeDailyQuestDelta(def, input);
    if (delta <= 0) continue;
    const current = existingMap.get(def.id) ?? 0;
    if (current >= def.target) continue;
    const nextProgress = Math.min(def.target, current + delta);

    if (existingMap.has(def.id)) {
      statements.push(
        db
          .prepare(
            `UPDATE player_quest_progress
             SET progress = ?, updated_at = ?
             WHERE user_id = ? AND quest_id = ? AND period_key = ?`
          )
          .bind(nextProgress, nowMs, input.userId, def.id, periodDate)
      );
    } else {
      statements.push(
        db
          .prepare(
            `INSERT INTO player_quest_progress (user_id, quest_id, period_key, progress, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(input.userId, def.id, periodDate, nextProgress, nowMs)
      );
    }
  }

  if (statements.length === 0) return;

  try {
    await db.batch(statements);
  } catch (err) {
    if (isMissingTableError(err, 'player_quest_progress')) {
      await ensureQuestTables(db);
      await db.batch(statements);
    } else if (!isUniqueConstraintError(err)) {
      throw err;
    }
  }
}

export async function claimQuestReward(
  db: D1Database,
  userId: string,
  questId: string,
  nowMs = Date.now()
): Promise<QuestServiceResult<QuestClaimResponse>> {
  const def = getQuestDef(questId);
  if (!def) {
    return { ok: false, status: 400, error: 'Quête inconnue.' };
  }

  const questsBefore = await getPlayerQuests(db, userId, nowMs);
  const targetQuest = questsBefore.quests.find((q) => q.id === questId);
  if (!targetQuest) {
    if (def.category === 'milestone') {
      const claimRows = await loadQuestClaimRows(
        db,
        userId,
        getUtcDateString(nowMs)
      );
      if (
        claimRows.some(
          (r) => r.quest_id === questId && r.period_key === 'permanent'
        )
      ) {
        return {
          ok: false,
          status: 409,
          error: 'Cette quête a déjà été réclamée.',
        };
      }
    }
    return { ok: false, status: 404, error: 'Quête introuvable.' };
  }
  if (targetQuest.claimed) {
    return {
      ok: false,
      status: 409,
      error: 'Cette quête a déjà été réclamée.',
    };
  }
  if (!targetQuest.completed) {
    return {
      ok: false,
      status: 400,
      error: 'Cette quête n’est pas encore terminée.',
    };
  }

  const userRow = await db
    .prepare(
      'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
    )
    .bind(userId)
    .first<{
      id: string;
      xp: number;
      level: number;
      royal_gold: number;
      transcendent_crystals: number;
    }>();

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  const nextGold = userRow.royal_gold + targetQuest.reward.royalGold;
  const nextCrystals =
    userRow.transcendent_crystals + targetQuest.reward.transcendentCrystals;
  const nextXp = userRow.xp + targetQuest.reward.xp;
  const nextLevel = getPlayerLevelFromXp(nextXp);
  const idempotencyKey = `quest-claim:${userId}:${questId}:${targetQuest.periodKey}`;
  const payloadJson = JSON.stringify({
    questId,
    periodKey: targetQuest.periodKey,
    reward: targetQuest.reward,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO player_quest_claims (user_id, quest_id, period_key, claimed_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(userId, questId, targetQuest.periodKey, nowMs),
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'quest_claim', ?, ?, ?, ?, ?)`
      )
      .bind(
        idempotencyKey,
        userId,
        targetQuest.reward.royalGold,
        targetQuest.reward.transcendentCrystals,
        targetQuest.reward.xp,
        payloadJson,
        nowMs
      ),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nextCrystals, nextXp, nextLevel, nowMs, userId),
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Cette quête a déjà été réclamée.',
      };
    }
    if (isMissingTableError(err, 'player_quest_claims')) {
      await ensureQuestTables(db);
      await db.batch(batch);
    } else {
      throw err;
    }
  }

  let grantedChest: PlayerChestState | null = null;
  if (targetQuest.reward.chestTier) {
    const chestRes = await grantChest(
      db,
      userId,
      targetQuest.reward.chestTier,
      `quest:${questId}`,
      `quest-chest:${userId}:${questId}:${targetQuest.periodKey}`,
      nowMs
    );
    if (chestRes.granted && chestRes.chest) {
      grantedChest = chestRes.chest;
    }
  }

  let grantedDailyBonusChest: PlayerChestState | null = null;
  if (
    targetQuest.category === 'daily' &&
    questsBefore.dailyBonus.claimedCount + 1 >= DAILY_QUEST_COUNT
  ) {
    const bonusRes = await grantChest(
      db,
      userId,
      DAILY_BONUS_CHEST_TIER,
      'daily_quests_bonus',
      `daily-quest-bonus-chest:${userId}:${targetQuest.periodKey}`,
      nowMs
    );
    if (bonusRes.granted && bonusRes.chest) {
      grantedDailyBonusChest = bonusRes.chest;
    }
  }

  let grantedSkinId: string | null = null;
  if (targetQuest.reward.skinId) {
    const skinRes = await grantPlayerSkin(
      db,
      userId,
      targetQuest.reward.skinId,
      `quest:${questId}`,
      `quest-skin:${userId}:${questId}:${targetQuest.periodKey}`,
      nowMs
    );
    if (skinRes.granted && skinRes.skinId) {
      grantedSkinId = skinRes.skinId;
    }
  }

  const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
    db,
    userId,
    userRow.level,
    nextLevel,
    nowMs
  );

  const [profile, quests] = await Promise.all([
    loadUserProfile(db, userId),
    getPlayerQuests(db, userId, nowMs),
  ]);

  if (!profile) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  return {
    ok: true,
    value: {
      profile,
      questId,
      periodKey: targetQuest.periodKey,
      reward: targetQuest.reward,
      grantedChest,
      grantedDailyBonusChest,
      grantedMilestoneChests,
      grantedSkinId,
      leveledUpPlayer: nextLevel > userRow.level,
      quests,
    },
  };
}
