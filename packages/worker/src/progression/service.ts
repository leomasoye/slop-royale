import {
  CARD_MAX_LEVEL,
  CHARACTER_REGISTRY,
  PLAYER_LEVEL_MILESTONE_CHESTS,
  STARTER_CARD_IDS,
  canUpgradeCard,
  getCardUpgradeCost,
  getPlayerLevelFromXp,
  type CardUpgradeCost,
  type ChestCardReward,
  type ChestOpenReward,
  type ChestTier,
  type DailyChestStatus,
  type PlayerCardState,
  type PlayerChestState,
} from '@slop-royale/shared';
import { cryptoRng, rollChestRewards } from './loot.js';

export type ProgressionServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string };

interface UserProgressionRow {
  id: string;
  xp: number;
  level: number;
  royal_gold: number;
  transcendent_crystals: number;
}

interface PlayerCardRow {
  user_id: string;
  card_id: string;
  level: number;
  copies: number;
  unlocked_at: number;
}

interface PlayerChestRow {
  id: string;
  user_id: string;
  tier: ChestTier;
  source: string;
  created_at: number;
  opened_at: number | null;
}

interface DailyClaimRow {
  claimed_at: number;
}

export interface PlayerMatchProgression {
  ownedCardIds: Set<string>;
  cardLevels: Record<string, number>;
  playerLevel: number;
}

export function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toUpperCase().includes('UNIQUE');
}

export function getUtcDateString(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getNextUtcMidnightMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

function mapCardRow(row: PlayerCardRow): PlayerCardState {
  return {
    cardId: row.card_id,
    level: row.level,
    copies: row.copies,
    unlockedAt: row.unlocked_at,
  };
}

function mapChestRow(row: PlayerChestRow): PlayerChestState {
  return {
    id: row.id,
    tier: row.tier,
    source: row.source,
    createdAt: row.created_at,
    openedAt: row.opened_at ?? null,
  };
}

export async function ensureStarterCards(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<void> {
  const existing = await db
    .prepare('SELECT card_id FROM player_cards WHERE user_id = ?')
    .bind(userId)
    .all<{ card_id: string }>();

  const existingIds = new Set((existing.results ?? []).map((r) => r.card_id));
  const missing = STARTER_CARD_IDS.filter((id) => !existingIds.has(id));
  if (missing.length === 0) return;

  const statements = missing.map((cardId) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO player_cards (user_id, card_id, level, copies, unlocked_at)
         VALUES (?, ?, 1, 0, ?)`
      )
      .bind(userId, cardId, nowMs)
  );
  await db.batch(statements);
}

export async function loadPlayerCards(
  db: D1Database,
  userId: string
): Promise<PlayerCardState[]> {
  const res = await db
    .prepare(
      `SELECT user_id, card_id, level, copies, unlocked_at
       FROM player_cards
       WHERE user_id = ?
       ORDER BY unlocked_at ASC, card_id ASC`
    )
    .bind(userId)
    .all<PlayerCardRow>();

  return (res.results ?? [])
    .filter((row) => Boolean(CHARACTER_REGISTRY[row.card_id]))
    .map(mapCardRow);
}

export async function loadDailyChestStatus(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<DailyChestStatus> {
  const claimDate = getUtcDateString(nowMs);
  const row = await db
    .prepare(
      `SELECT claimed_at
       FROM player_daily_claims
       WHERE user_id = ? AND claim_type = 'daily_wooden' AND claim_date = ?`
    )
    .bind(userId, claimDate)
    .first<DailyClaimRow>();

  return {
    claimDate,
    claimedToday: Boolean(row),
    nextResetAt: getNextUtcMidnightMs(nowMs),
  };
}

export async function loadUnopenedChests(
  db: D1Database,
  userId: string
): Promise<PlayerChestState[]> {
  const res = await db
    .prepare(
      `SELECT id, user_id, tier, source, created_at, opened_at
       FROM player_chests
       WHERE user_id = ? AND opened_at IS NULL
       ORDER BY created_at ASC`
    )
    .bind(userId)
    .all<PlayerChestRow>();

  return (res.results ?? []).map(mapChestRow);
}

export async function loadRecentOpenedChests(
  db: D1Database,
  userId: string,
  limit = 10
): Promise<PlayerChestState[]> {
  const safeLimit = Math.max(1, Math.min(25, Math.floor(limit)));
  const res = await db
    .prepare(
      `SELECT id, user_id, tier, source, created_at, opened_at
       FROM player_chests
       WHERE user_id = ? AND opened_at IS NOT NULL
       ORDER BY opened_at DESC
       LIMIT ?`
    )
    .bind(userId, safeLimit)
    .all<PlayerChestRow>();

  return (res.results ?? []).map(mapChestRow);
}

export async function getPlayerMatchProgression(
  db: D1Database,
  userId: string
): Promise<PlayerMatchProgression> {
  await ensureStarterCards(db, userId);

  const [userRow, cards] = await Promise.all([
    db
      .prepare('SELECT level FROM users WHERE id = ?')
      .bind(userId)
      .first<{ level: number }>(),
    loadPlayerCards(db, userId),
  ]);

  const ownedCardIds = new Set<string>();
  const cardLevels: Record<string, number> = {};
  for (const c of cards) {
    ownedCardIds.add(c.cardId);
    cardLevels[c.cardId] = c.level;
  }

  return {
    ownedCardIds,
    cardLevels,
    playerLevel: userRow?.level ?? 1,
  };
}

export async function grantChest(
  db: D1Database,
  userId: string,
  tier: ChestTier,
  source: string,
  idempotencyKey: string,
  nowMs = Date.now()
): Promise<{ granted: boolean; chest: PlayerChestState | null }> {
  const chestId = crypto.randomUUID();
  const payloadJson = JSON.stringify({ chestId, tier, source });

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, ?, 0, 0, 0, ?, ?)`
        )
        .bind(idempotencyKey, userId, `grant_chest:${source}`, payloadJson, nowMs),
      db
        .prepare(
          `INSERT INTO player_chests (id, user_id, tier, source, created_at, opened_at)
           VALUES (?, ?, ?, ?, ?, NULL)`
        )
        .bind(chestId, userId, tier, source, nowMs),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { granted: false, chest: null };
    }
    throw err;
  }

  return {
    granted: true,
    chest: {
      id: chestId,
      tier,
      source,
      createdAt: nowMs,
      openedAt: null,
    },
  };
}

async function grantMilestoneChestsForLevelRange(
  db: D1Database,
  userId: string,
  prevLevel: number,
  nextLevel: number,
  nowMs: number
): Promise<PlayerChestState[]> {
  if (nextLevel <= prevLevel) return [];
  const grantedChests: PlayerChestState[] = [];
  for (let lv = prevLevel + 1; lv <= nextLevel; lv++) {
    const tier = PLAYER_LEVEL_MILESTONE_CHESTS[lv];
    if (!tier) continue;
    const res = await grantChest(
      db,
      userId,
      tier,
      'player_level_milestone',
      `milestone:player-level:${userId}:${lv}`,
      nowMs
    );
    if (res.granted && res.chest) {
      grantedChests.push(res.chest);
    }
  }
  return grantedChests;
}

function buildCardRewardStatements(
  db: D1Database,
  userId: string,
  existingMap: Map<string, PlayerCardState>,
  rolledCards: readonly { cardId: string; copies: number }[],
  nowMs: number
): { statements: D1PreparedStatement[]; cardRewards: ChestCardReward[] } {
  const statements: D1PreparedStatement[] = [];
  const cardRewards: ChestCardReward[] = [];

  for (const drop of rolledCards) {
    const existing = existingMap.get(drop.cardId);
    if (!existing) {
      // First copy unlocks the card at level 1; remaining copies go toward level 2
      const extraCopies = Math.max(0, drop.copies - 1);
      statements.push(
        db
          .prepare(
            `INSERT INTO player_cards (user_id, card_id, level, copies, unlocked_at)
             VALUES (?, ?, 1, ?, ?)`
          )
          .bind(userId, drop.cardId, extraCopies, nowMs)
      );
      existingMap.set(drop.cardId, {
        cardId: drop.cardId,
        level: 1,
        copies: extraCopies,
        unlockedAt: nowMs,
      });
      cardRewards.push({
        cardId: drop.cardId,
        copies: drop.copies,
        isNewUnlock: true,
        totalCopies: extraCopies,
        level: 1,
      });
    } else {
      const nextCopies = existing.copies + drop.copies;
      statements.push(
        db
          .prepare(
            `UPDATE player_cards
             SET copies = copies + ?
             WHERE user_id = ? AND card_id = ?`
          )
          .bind(drop.copies, userId, drop.cardId)
      );
      existing.copies = nextCopies;
      cardRewards.push({
        cardId: drop.cardId,
        copies: drop.copies,
        isNewUnlock: false,
        totalCopies: nextCopies,
        level: existing.level,
      });
    }
  }

  return { statements, cardRewards };
}

export async function claimDailyWoodenChest(
  db: D1Database,
  userId: string,
  options?: { now?: number; rng?: () => number }
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward; grantedMilestoneChests: PlayerChestState[] }>> {
  const nowMs = options?.now ?? Date.now();
  const rng = options?.rng ?? cryptoRng;
  const claimDate = getUtcDateString(nowMs);
  const idempotencyKey = `daily-wooden:${userId}:${claimDate}`;

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, existingCards, existingClaim] = await Promise.all([
    db
      .prepare(
        'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
      )
      .bind(userId)
      .first<UserProgressionRow>(),
    loadPlayerCards(db, userId),
    db
      .prepare(
        `SELECT claimed_at FROM player_daily_claims
         WHERE user_id = ? AND claim_type = 'daily_wooden' AND claim_date = ?`
      )
      .bind(userId, claimDate)
      .first<DailyClaimRow>(),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }
  if (existingClaim) {
    return {
      ok: false,
      status: 409,
      error: 'Tu as déjà ouvert ton Coffre en Bois quotidien aujourd’hui.',
    };
  }

  const cardMap = new Map(existingCards.map((c) => [c.cardId, { ...c }]));
  const ownedSet = new Set(cardMap.keys());
  const loot = rollChestRewards('wooden', ownedSet, rng);
  const chestId = crypto.randomUUID();

  const nextXp = userRow.xp + loot.xp;
  const nextLevel = getPlayerLevelFromXp(nextXp);
  const nextGold = userRow.royal_gold + loot.royalGold;
  const nextCrystals = userRow.transcendent_crystals + loot.transcendentCrystals;

  const { statements: cardStatements, cardRewards } = buildCardRewardStatements(
    db,
    userId,
    cardMap,
    loot.cards,
    nowMs
  );

  const payloadJson = JSON.stringify({
    chestId,
    tier: 'wooden',
    source: 'daily_free',
    cards: loot.cards,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO player_daily_claims (user_id, claim_type, claim_date, claimed_at)
         VALUES (?, 'daily_wooden', ?, ?)`
      )
      .bind(userId, claimDate, nowMs),
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'daily_wooden_chest', ?, ?, ?, ?, ?)`
      )
      .bind(
        idempotencyKey,
        userId,
        loot.royalGold,
        loot.transcendentCrystals,
        loot.xp,
        payloadJson,
        nowMs
      ),
    db
      .prepare(
        `INSERT INTO player_chests (id, user_id, tier, source, created_at, opened_at)
         VALUES (?, ?, 'wooden', 'daily_free', ?, ?)`
      )
      .bind(chestId, userId, nowMs, nowMs),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nextCrystals, nextXp, nextLevel, nowMs, userId),
    ...cardStatements,
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Tu as déjà ouvert ton Coffre en Bois quotidien aujourd’hui.',
      };
    }
    throw err;
  }

  const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
    db,
    userId,
    userRow.level,
    nextLevel,
    nowMs
  );

  return {
    ok: true,
    value: {
      reward: {
        chestId,
        tier: 'wooden',
        source: 'daily_free',
        royalGold: loot.royalGold,
        transcendentCrystals: loot.transcendentCrystals,
        xp: loot.xp,
        cards: cardRewards,
        idempotencyKey,
      },
      grantedMilestoneChests,
    },
  };
}

export async function openPlayerChest(
  db: D1Database,
  userId: string,
  chestId: string,
  options?: { now?: number; rng?: () => number }
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward; grantedMilestoneChests: PlayerChestState[] }>> {
  const nowMs = options?.now ?? Date.now();
  const rng = options?.rng ?? cryptoRng;

  if (!chestId || chestId.length > 80) {
    return { ok: false, status: 400, error: 'Identifiant de coffre invalide.' };
  }

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, chestRow, existingCards] = await Promise.all([
    db
      .prepare(
        'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
      )
      .bind(userId)
      .first<UserProgressionRow>(),
    db
      .prepare(
        `SELECT id, user_id, tier, source, created_at, opened_at
         FROM player_chests
         WHERE id = ? AND user_id = ?`
      )
      .bind(chestId, userId)
      .first<PlayerChestRow>(),
    loadPlayerCards(db, userId),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }
  if (!chestRow) {
    return { ok: false, status: 404, error: 'Coffre introuvable.' };
  }
  if (chestRow.opened_at !== null) {
    return { ok: false, status: 409, error: 'Ce coffre a déjà été ouvert.' };
  }

  const idempotencyKey = `chest-open:${userId}:${chestId}`;
  const cardMap = new Map(existingCards.map((c) => [c.cardId, { ...c }]));
  const ownedSet = new Set(cardMap.keys());
  const loot = rollChestRewards(chestRow.tier, ownedSet, rng);

  const nextXp = userRow.xp + loot.xp;
  const nextLevel = getPlayerLevelFromXp(nextXp);
  const nextGold = userRow.royal_gold + loot.royalGold;
  const nextCrystals = userRow.transcendent_crystals + loot.transcendentCrystals;

  const { statements: cardStatements, cardRewards } = buildCardRewardStatements(
    db,
    userId,
    cardMap,
    loot.cards,
    nowMs
  );

  const payloadJson = JSON.stringify({
    chestId,
    tier: chestRow.tier,
    source: chestRow.source,
    cards: loot.cards,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        idempotencyKey,
        userId,
        `chest_open:${chestRow.tier}`,
        loot.royalGold,
        loot.transcendentCrystals,
        loot.xp,
        payloadJson,
        nowMs
      ),
    db
      .prepare(
        `UPDATE player_chests
         SET opened_at = ?
         WHERE id = ? AND user_id = ? AND opened_at IS NULL`
      )
      .bind(nowMs, chestId, userId),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nextCrystals, nextXp, nextLevel, nowMs, userId),
    ...cardStatements,
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { ok: false, status: 409, error: 'Ce coffre a déjà été ouvert.' };
    }
    throw err;
  }

  const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
    db,
    userId,
    userRow.level,
    nextLevel,
    nowMs
  );

  return {
    ok: true,
    value: {
      reward: {
        chestId,
        tier: chestRow.tier,
        source: chestRow.source,
        royalGold: loot.royalGold,
        transcendentCrystals: loot.transcendentCrystals,
        xp: loot.xp,
        cards: cardRewards,
        idempotencyKey,
      },
      grantedMilestoneChests,
    },
  };
}

export async function upgradePlayerCard(
  db: D1Database,
  userId: string,
  cardId: string,
  options?: { now?: number }
): Promise<
  ProgressionServiceResult<{
    card: PlayerCardState;
    cost: CardUpgradeCost;
    leveledUpPlayer: boolean;
    grantedMilestoneChests: PlayerChestState[];
  }>
> {
  const nowMs = options?.now ?? Date.now();
  const def = CHARACTER_REGISTRY[cardId];
  if (!def) {
    return { ok: false, status: 400, error: 'Champion inconnu.' };
  }

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, cardRow] = await Promise.all([
    db
      .prepare(
        'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
      )
      .bind(userId)
      .first<UserProgressionRow>(),
    db
      .prepare(
        `SELECT user_id, card_id, level, copies, unlocked_at
         FROM player_cards
         WHERE user_id = ? AND card_id = ?`
      )
      .bind(userId, cardId)
      .first<PlayerCardRow>(),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }
  if (!cardRow) {
    return {
      ok: false,
      status: 403,
      error: `${def.name} n’est pas encore débloqué dans ta collection.`,
    };
  }
  if (cardRow.level >= CARD_MAX_LEVEL) {
    return {
      ok: false,
      status: 400,
      error: `${def.name} est déjà au niveau maximum (${CARD_MAX_LEVEL}).`,
    };
  }

  const cost = getCardUpgradeCost(cardRow.level);
  if (!cost) {
    return { ok: false, status: 400, error: 'Amélioration impossible.' };
  }
  if (cardRow.copies < cost.copies) {
    return {
      ok: false,
      status: 400,
      error: `Il manque ${cost.copies - cardRow.copies} copies de ${def.name}.`,
    };
  }
  if (userRow.royal_gold < cost.royalGold) {
    return {
      ok: false,
      status: 400,
      error: `Il manque ${cost.royalGold - userRow.royal_gold} Or Royal.`,
    };
  }

  if (!canUpgradeCard(mapCardRow(cardRow), userRow.royal_gold)) {
    return { ok: false, status: 400, error: 'Ressources insuffisantes.' };
  }

  const nextCardLevel = cardRow.level + 1;
  const nextCopies = cardRow.copies - cost.copies;
  const nextGold = userRow.royal_gold - cost.royalGold;
  const nextXp = userRow.xp + cost.xpGain;
  const nextPlayerLevel = getPlayerLevelFromXp(nextXp);
  const idempotencyKey = `card-upgrade:${userId}:${cardId}:lv${nextCardLevel}`;

  const payloadJson = JSON.stringify({
    cardId,
    fromLevel: cardRow.level,
    toLevel: nextCardLevel,
    copiesSpent: cost.copies,
  });

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, 'card_upgrade', ?, 0, ?, ?, ?)`
        )
        .bind(idempotencyKey, userId, -cost.royalGold, cost.xpGain, payloadJson, nowMs),
      db
        .prepare(
          `UPDATE player_cards
           SET level = ?, copies = ?
           WHERE user_id = ? AND card_id = ? AND level = ?`
        )
        .bind(nextCardLevel, nextCopies, userId, cardId, cardRow.level),
      db
        .prepare(
          `UPDATE users
           SET royal_gold = ?, xp = ?, level = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(nextGold, nextXp, nextPlayerLevel, nowMs, userId),
    ]);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Cette amélioration a déjà été appliquée.',
      };
    }
    throw err;
  }

  const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
    db,
    userId,
    userRow.level,
    nextPlayerLevel,
    nowMs
  );

  return {
    ok: true,
    value: {
      card: {
        cardId,
        level: nextCardLevel,
        copies: nextCopies,
        unlockedAt: cardRow.unlocked_at,
      },
      cost,
      leveledUpPlayer: nextPlayerLevel > userRow.level,
      grantedMilestoneChests,
    },
  };
}
