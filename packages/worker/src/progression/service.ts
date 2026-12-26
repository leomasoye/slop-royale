import {
  CARD_MAX_LEVEL,
  CHARACTER_REGISTRY,
  KEY_ITEM_IDS,
  LEAGUES,
  PLAYER_LEVEL_MILESTONE_CHESTS,
  QUICK_DAILY_REWARD_CAP,
  QUICK_MATCH_REWARDS,
  RANKED_DAILY_CHEST_CAP,
  RANKED_MATCH_REWARDS,
  STARTER_CARD_IDS,
  calculateRankedTrophyDeltas,
  canUpgradeCard,
  getCardUpgradeCost,
  getInventoryItemCount,
  getLeagueById,
  getLeagueForTrophies,
  getLeagueIndex,
  getPlayerLevelFromXp,
  getSkinDef,
  isValidInventoryItemId,
  type ArenaId,
  type CardUpgradeCost,
  type ChestAppliedKeys,
  type ChestCardReward,
  type ChestKeyDropReward,
  type ChestOpenOptions,
  type ChestOpenReward,
  type ChestSkinReward,
  type ChestTier,
  type DailyChestStatus,
  type InventoryItemId,
  type KeyItemId,
  type LeagueDef,
  type MatchOutcome,
  type MatchRewardPayload,
  type PlayerCardState,
  type PlayerChestState,
  type PlayerInventoryItem,
  type PlayerMatchStats,
  type RoomMode,
  type TeamId,
} from '@slop-royale/shared';
import { createDeterministicChestRng, rollChestRewards } from './loot.js';
import { recordMatchQuestProgress } from '../quests/service.js';
import {
  ensureRankedTables,
  isMissingRankedTableError,
} from '../ranked/service.js';
import {
  ensureShopTables,
  loadPlayerEquippedSkins,
  loadPlayerOwnedSkinIds,
} from '../shop/service.js';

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

interface PlayerItemRow {
  user_id: string;
  item_id: string;
  quantity: number;
  updated_at: number;
}

export interface ChestOpenCallOptions {
  now?: number;
  rng?: () => number;
  keyDropRng?: () => number;
  upgradeExtraRng?: () => number;
  chestOptions?: ChestOpenOptions;
}

function isMissingPlayerItemsTableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('no such table') && msg.includes('player_items');
}

function isCheckConstraintError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return msg.includes('CHECK');
}

export async function ensurePlayerItemsTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_items (
        user_id TEXT NOT NULL,
        item_id TEXT NOT NULL CHECK (item_id IN ('upgrade_key', 'choice_key', 'crystal_key')),
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, item_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_player_items_user ON player_items(user_id)`
    )
    .run();
}

export async function loadPlayerInventory(
  db: D1Database,
  userId: string
): Promise<PlayerInventoryItem[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, item_id, quantity, updated_at
         FROM player_items
         WHERE user_id = ?`
      )
      .bind(userId)
      .all<PlayerItemRow>();

  let res: D1Result<PlayerItemRow>;
  try {
    res = await query();
  } catch (err) {
    if (!isMissingPlayerItemsTableError(err)) throw err;
    await ensurePlayerItemsTable(db);
    res = await query();
  }

  const orderIndex = new Map<string, number>(
    KEY_ITEM_IDS.map((id, idx) => [id, idx])
  );

  return (res.results ?? [])
    .filter((row) => isValidInventoryItemId(row.item_id) && row.quantity > 0)
    .map((row) => ({
      itemId: row.item_id as InventoryItemId,
      quantity: row.quantity,
      updatedAt: row.updated_at,
    }))
    .sort(
      (a, b) =>
        (orderIndex.get(a.itemId) ?? 99) - (orderIndex.get(b.itemId) ?? 99)
    );
}

export async function grantPlayerItem(
  db: D1Database,
  userId: string,
  itemId: InventoryItemId,
  quantity: number,
  source: string,
  idempotencyKey: string,
  nowMs = Date.now()
): Promise<{ granted: boolean; itemId: InventoryItemId; quantity: number }> {
  const safeQty = Math.max(1, Math.floor(quantity));
  if (!isValidInventoryItemId(itemId)) {
    throw new Error(`Invalid inventory itemId: ${String(itemId)}`);
  }

  const payloadJson = JSON.stringify({ itemId, quantity: safeQty, source });

  const runBatch = () =>
    db.batch([
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, ?, 0, 0, 0, ?, ?)`
        )
        .bind(idempotencyKey, userId, `grant_item:${source}`, payloadJson, nowMs),
      db
        .prepare(
          `INSERT INTO player_items (user_id, item_id, quantity, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, item_id) DO UPDATE SET
             quantity = quantity + excluded.quantity,
             updated_at = excluded.updated_at`
        )
        .bind(userId, itemId, safeQty, nowMs),
    ]);

  try {
    await runBatch();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { granted: false, itemId, quantity: 0 };
    }
    if (isMissingPlayerItemsTableError(err)) {
      await ensurePlayerItemsTable(db);
      try {
        await runBatch();
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return { granted: false, itemId, quantity: 0 };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  return { granted: true, itemId, quantity: safeQty };
}

interface ResolvedChestKeyPlan {
  consumedKeys: KeyItemId[];
  appliedKeys: ChestAppliedKeys;
  useUpgradeKey: boolean;
  chosenCardId: string | null;
}

function validateAndResolveChestKeyPlan(
  tier: ChestTier,
  chestOptions: ChestOpenOptions | undefined,
  ownedCardIds: ReadonlySet<string>,
  inventory: readonly PlayerInventoryItem[]
): ProgressionServiceResult<ResolvedChestKeyPlan> {
  const wantUpgrade = chestOptions?.useUpgradeKey === true;
  const rawChosen =
    typeof chestOptions?.chosenCardId === 'string' && chestOptions.chosenCardId.trim().length > 0
      ? chestOptions.chosenCardId.trim()
      : null;

  if (tier === 'crystal') {
    if (wantUpgrade || rawChosen) {
      return {
        ok: false,
        status: 400,
        error: 'Le Coffre de Cristal s’ouvre uniquement avec une Clé de Cristal.',
      };
    }
    if (getInventoryItemCount(inventory, 'crystal_key') < 1) {
      return {
        ok: false,
        status: 400,
        error: 'Une Clé de Cristal est requise pour ouvrir ce Coffre de Cristal.',
      };
    }
    return {
      ok: true,
      value: {
        consumedKeys: ['crystal_key'],
        appliedKeys: { crystalKey: true },
        useUpgradeKey: false,
        chosenCardId: null,
      },
    };
  }

  const consumedKeys: KeyItemId[] = [];
  const appliedKeys: ChestAppliedKeys = {};

  if (wantUpgrade) {
    if (getInventoryItemCount(inventory, 'upgrade_key') < 1) {
      return {
        ok: false,
        status: 400,
        error: 'Tu ne possèdes pas de Clé d’Amélioration.',
      };
    }
    consumedKeys.push('upgrade_key');
    appliedKeys.upgradeKey = true;
  }

  let chosenCardId: string | null = null;
  if (rawChosen) {
    if (!CHARACTER_REGISTRY[rawChosen]) {
      return {
        ok: false,
        status: 400,
        error: 'Champion invalide.',
      };
    }
    if (!ownedCardIds.has(rawChosen)) {
      return {
        ok: false,
        status: 403,
        error: 'Tu dois d’abord débloquer ce champion pour utiliser une Clé de Choix.',
      };
    }
    if (getInventoryItemCount(inventory, 'choice_key') < 1) {
      return {
        ok: false,
        status: 400,
        error: 'Tu ne possèdes pas de Clé de Choix.',
      };
    }
    consumedKeys.push('choice_key');
    appliedKeys.choiceKeyCardId = rawChosen;
    chosenCardId = rawChosen;
  }

  return {
    ok: true,
    value: {
      consumedKeys,
      appliedKeys,
      useUpgradeKey: wantUpgrade,
      chosenCardId,
    },
  };
}

function buildChestItemStatements(
  db: D1Database,
  userId: string,
  consumedKeys: readonly KeyItemId[],
  bonusKey: KeyItemId | null,
  nowMs: number
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  // Decrement consumed keys FIRST so CHECK (quantity >= 0) prevents double-spend races
  // while still allowing a chest to drop the same key type it consumed.
  for (const keyId of consumedKeys) {
    statements.push(
      db
        .prepare(
          `UPDATE player_items
           SET quantity = quantity - 1, updated_at = ?
           WHERE user_id = ? AND item_id = ?`
        )
        .bind(nowMs, userId, keyId)
    );
  }
  if (bonusKey) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_items (user_id, item_id, quantity, updated_at)
           VALUES (?, ?, 1, ?)
           ON CONFLICT(user_id, item_id) DO UPDATE SET
             quantity = quantity + 1,
             updated_at = excluded.updated_at`
        )
        .bind(userId, bonusKey, nowMs)
    );
  }
  return statements;
}

export interface PlayerMatchProgression {
  ownedCardIds: Set<string>;
  cardLevels: Record<string, number>;
  playerLevel: number;
  equippedSkins: Record<string, string>;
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

  const [userRow, cards, equippedSkins] = await Promise.all([
    db
      .prepare('SELECT level FROM users WHERE id = ?')
      .bind(userId)
      .first<{ level: number }>(),
    loadPlayerCards(db, userId),
    loadPlayerEquippedSkins(db, userId),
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
    equippedSkins,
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

export async function grantMilestoneChestsForLevelRange(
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
  rolledCards: readonly { cardId: string; copies: number; isChosen?: boolean }[],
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
        ...(drop.isChosen ? { isChosen: true } : {}),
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
        ...(drop.isChosen ? { isChosen: true } : {}),
      });
    }
  }

  return { statements, cardRewards };
}

export async function previewDailyWoodenChest(
  db: D1Database,
  userId: string,
  options?: ChestOpenCallOptions
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward }>> {
  const nowMs = options?.now ?? Date.now();
  const claimDate = getUtcDateString(nowMs);
  const idempotencyKey = `daily-wooden:${userId}:${claimDate}`;

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, existingCards, inventory, existingClaim] = await Promise.all([
    db
      .prepare(
        'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
      )
      .bind(userId)
      .first<UserProgressionRow>(),
    loadPlayerCards(db, userId),
    loadPlayerInventory(db, userId),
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
  const keyPlan = validateAndResolveChestKeyPlan(
    'wooden',
    options?.chestOptions,
    ownedSet,
    inventory
  );
  if (!keyPlan.ok) return keyPlan;

  const baseSeed = `daily-wooden:${userId}:${claimDate}`;
  const [rng, keyDropRng, upgradeExtraRng] = await Promise.all([
    options?.rng ? Promise.resolve(options.rng) : createDeterministicChestRng(baseSeed),
    options?.keyDropRng
      ? Promise.resolve(options.keyDropRng)
      : createDeterministicChestRng(`${baseSeed}:keydrop`),
    options?.upgradeExtraRng
      ? Promise.resolve(options.upgradeExtraRng)
      : createDeterministicChestRng(`${baseSeed}:upgrade`),
  ]);

  const loot = rollChestRewards('wooden', ownedSet, rng, new Set(), {
    upgradeKey: keyPlan.value.useUpgradeKey,
    chosenCardId: keyPlan.value.chosenCardId,
    keyDropRng,
    upgradeExtraRng,
  });
  const { cardRewards } = buildCardRewardStatements(
    db,
    userId,
    cardMap,
    loot.cards,
    nowMs
  );
  const bonusKey: ChestKeyDropReward | null = loot.bonusKey
    ? { itemId: loot.bonusKey, quantity: 1 }
    : null;

  return {
    ok: true,
    value: {
      reward: {
        chestId: `daily:${claimDate}`,
        tier: 'wooden',
        source: 'daily_free',
        royalGold: loot.royalGold,
        transcendentCrystals: loot.transcendentCrystals,
        xp: loot.xp,
        cards: cardRewards,
        skin: null,
        bonusKey,
        appliedKeys: keyPlan.value.appliedKeys,
        idempotencyKey,
      },
    },
  };
}

export async function claimDailyWoodenChest(
  db: D1Database,
  userId: string,
  options?: ChestOpenCallOptions
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward; grantedMilestoneChests: PlayerChestState[] }>> {
  const nowMs = options?.now ?? Date.now();
  const claimDate = getUtcDateString(nowMs);
  const idempotencyKey = `daily-wooden:${userId}:${claimDate}`;

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, existingCards, inventory, existingClaim] = await Promise.all([
    db
      .prepare(
        'SELECT id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?'
      )
      .bind(userId)
      .first<UserProgressionRow>(),
    loadPlayerCards(db, userId),
    loadPlayerInventory(db, userId),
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
  const keyPlan = validateAndResolveChestKeyPlan(
    'wooden',
    options?.chestOptions,
    ownedSet,
    inventory
  );
  if (!keyPlan.ok) return keyPlan;

  const baseSeed = `daily-wooden:${userId}:${claimDate}`;
  const [rng, keyDropRng, upgradeExtraRng] = await Promise.all([
    options?.rng ? Promise.resolve(options.rng) : createDeterministicChestRng(baseSeed),
    options?.keyDropRng
      ? Promise.resolve(options.keyDropRng)
      : createDeterministicChestRng(`${baseSeed}:keydrop`),
    options?.upgradeExtraRng
      ? Promise.resolve(options.upgradeExtraRng)
      : createDeterministicChestRng(`${baseSeed}:upgrade`),
  ]);

  const loot = rollChestRewards('wooden', ownedSet, rng, new Set(), {
    upgradeKey: keyPlan.value.useUpgradeKey,
    chosenCardId: keyPlan.value.chosenCardId,
    keyDropRng,
    upgradeExtraRng,
  });
  const chestId = crypto.randomUUID();
  const bonusKey: ChestKeyDropReward | null = loot.bonusKey
    ? { itemId: loot.bonusKey, quantity: 1 }
    : null;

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
  const itemStatements = buildChestItemStatements(
    db,
    userId,
    keyPlan.value.consumedKeys,
    loot.bonusKey,
    nowMs
  );

  const payloadJson = JSON.stringify({
    chestId,
    tier: 'wooden',
    source: 'daily_free',
    cards: loot.cards,
    bonusKey: loot.bonusKey,
    appliedKeys: keyPlan.value.appliedKeys,
  });

  const runBatch = () =>
    db.batch([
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
      ...itemStatements,
    ]);

  try {
    await runBatch();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Tu as déjà ouvert ton Coffre en Bois quotidien aujourd’hui.',
      };
    }
    if (isCheckConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Clé insuffisante ou déjà utilisée.',
      };
    }
    if (isMissingPlayerItemsTableError(err)) {
      await ensurePlayerItemsTable(db);
      try {
        await runBatch();
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return {
            ok: false,
            status: 409,
            error: 'Tu as déjà ouvert ton Coffre en Bois quotidien aujourd’hui.',
          };
        }
        if (isCheckConstraintError(retryErr)) {
          return {
            ok: false,
            status: 409,
            error: 'Clé insuffisante ou déjà utilisée.',
          };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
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
        skin: null,
        bonusKey,
        appliedKeys: keyPlan.value.appliedKeys,
        idempotencyKey,
      },
      grantedMilestoneChests,
    },
  };
}

export async function previewPlayerChest(
  db: D1Database,
  userId: string,
  chestId: string,
  options?: ChestOpenCallOptions
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward }>> {
  const nowMs = options?.now ?? Date.now();

  if (!chestId || chestId.length > 80) {
    return { ok: false, status: 400, error: 'Identifiant de coffre invalide.' };
  }

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, chestRow, existingCards, inventory] = await Promise.all([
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
    loadPlayerInventory(db, userId),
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

  const cardMap = new Map(existingCards.map((c) => [c.cardId, { ...c }]));
  const ownedSet = new Set(cardMap.keys());
  const keyPlan = validateAndResolveChestKeyPlan(
    chestRow.tier,
    options?.chestOptions,
    ownedSet,
    inventory
  );
  if (!keyPlan.ok) return keyPlan;

  const idempotencyKey = `chest-open:${userId}:${chestId}`;
  const baseSeed = `chest:${userId}:${chestRow.id}:${chestRow.created_at}`;
  const [rng, keyDropRng, upgradeExtraRng, ownedSkinIds] = await Promise.all([
    options?.rng ? Promise.resolve(options.rng) : createDeterministicChestRng(baseSeed),
    options?.keyDropRng
      ? Promise.resolve(options.keyDropRng)
      : createDeterministicChestRng(`${baseSeed}:keydrop`),
    options?.upgradeExtraRng
      ? Promise.resolve(options.upgradeExtraRng)
      : createDeterministicChestRng(`${baseSeed}:upgrade`),
    chestRow.tier === 'crystal' || chestRow.tier === 'legendary'
      ? loadPlayerOwnedSkinIds(db, userId)
      : Promise.resolve<string[]>([]),
  ]);
  const ownedSkinSet = new Set(ownedSkinIds);
  const loot = rollChestRewards(chestRow.tier, ownedSet, rng, ownedSkinSet, {
    upgradeKey: keyPlan.value.useUpgradeKey,
    chosenCardId: keyPlan.value.chosenCardId,
    keyDropRng,
    upgradeExtraRng,
  });
  const { cardRewards } = buildCardRewardStatements(
    db,
    userId,
    cardMap,
    loot.cards,
    nowMs
  );
  const skinDef = loot.skinId ? getSkinDef(loot.skinId) : undefined;
  const skinReward: ChestSkinReward | null =
    loot.skinId && skinDef
      ? {
          skinId: loot.skinId,
          characterId: skinDef.characterId,
          isDuplicate: ownedSkinSet.has(loot.skinId),
        }
      : null;
  const bonusKey: ChestKeyDropReward | null = loot.bonusKey
    ? { itemId: loot.bonusKey, quantity: 1 }
    : null;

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
        skin: skinReward,
        bonusKey,
        appliedKeys: keyPlan.value.appliedKeys,
        idempotencyKey,
      },
    },
  };
}

export async function openPlayerChest(
  db: D1Database,
  userId: string,
  chestId: string,
  options?: ChestOpenCallOptions
): Promise<ProgressionServiceResult<{ reward: ChestOpenReward; grantedMilestoneChests: PlayerChestState[] }>> {
  const nowMs = options?.now ?? Date.now();

  if (!chestId || chestId.length > 80) {
    return { ok: false, status: 400, error: 'Identifiant de coffre invalide.' };
  }

  await ensureStarterCards(db, userId, nowMs);

  const [userRow, chestRow, existingCards, inventory] = await Promise.all([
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
    loadPlayerInventory(db, userId),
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

  const cardMap = new Map(existingCards.map((c) => [c.cardId, { ...c }]));
  const ownedSet = new Set(cardMap.keys());
  const keyPlan = validateAndResolveChestKeyPlan(
    chestRow.tier,
    options?.chestOptions,
    ownedSet,
    inventory
  );
  if (!keyPlan.ok) return keyPlan;

  const baseSeed = `chest:${userId}:${chestRow.id}:${chestRow.created_at}`;
  const [rng, keyDropRng, upgradeExtraRng, ownedSkinIds] = await Promise.all([
    options?.rng ? Promise.resolve(options.rng) : createDeterministicChestRng(baseSeed),
    options?.keyDropRng
      ? Promise.resolve(options.keyDropRng)
      : createDeterministicChestRng(`${baseSeed}:keydrop`),
    options?.upgradeExtraRng
      ? Promise.resolve(options.upgradeExtraRng)
      : createDeterministicChestRng(`${baseSeed}:upgrade`),
    chestRow.tier === 'crystal' || chestRow.tier === 'legendary'
      ? loadPlayerOwnedSkinIds(db, userId)
      : Promise.resolve<string[]>([]),
  ]);

  const idempotencyKey = `chest-open:${userId}:${chestId}`;
  const ownedSkinSet = new Set(ownedSkinIds);
  const loot = rollChestRewards(chestRow.tier, ownedSet, rng, ownedSkinSet, {
    upgradeKey: keyPlan.value.useUpgradeKey,
    chosenCardId: keyPlan.value.chosenCardId,
    keyDropRng,
    upgradeExtraRng,
  });

  const skinDef = loot.skinId ? getSkinDef(loot.skinId) : undefined;
  const skinReward: ChestSkinReward | null =
    loot.skinId && skinDef
      ? {
          skinId: loot.skinId,
          characterId: skinDef.characterId,
          isDuplicate: ownedSkinSet.has(loot.skinId),
        }
      : null;
  const bonusKey: ChestKeyDropReward | null = loot.bonusKey
    ? { itemId: loot.bonusKey, quantity: 1 }
    : null;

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
  const itemStatements = buildChestItemStatements(
    db,
    userId,
    keyPlan.value.consumedKeys,
    loot.bonusKey,
    nowMs
  );

  const payloadJson = JSON.stringify({
    chestId,
    tier: chestRow.tier,
    source: chestRow.source,
    cards: loot.cards,
    skinId: skinReward?.skinId ?? null,
    bonusKey: loot.bonusKey,
    appliedKeys: keyPlan.value.appliedKeys,
  });

  const runBatch = () =>
    db.batch([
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
      ...(skinReward
        ? [
            db
              .prepare(
                `INSERT OR IGNORE INTO player_skins (user_id, skin_id, source, acquired_at)
                 VALUES (?, ?, ?, ?)`
              )
              .bind(
                userId,
                skinReward.skinId,
                chestRow.tier === 'legendary' ? 'chest_legendary' : 'chest_crystal',
                nowMs
              ),
          ]
        : []),
      ...itemStatements,
    ]);

  try {
    await runBatch();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { ok: false, status: 409, error: 'Ce coffre a déjà été ouvert.' };
    }
    if (isCheckConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Clé insuffisante ou déjà utilisée.',
      };
    }
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    const missingSkins = skinReward && msg.includes('no such table') && msg.includes('player_skins');
    const missingItems = isMissingPlayerItemsTableError(err);
    if (missingSkins || missingItems) {
      if (missingSkins) await ensureShopTables(db);
      if (missingItems) await ensurePlayerItemsTable(db);
      try {
        await runBatch();
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return { ok: false, status: 409, error: 'Ce coffre a déjà été ouvert.' };
        }
        if (isCheckConstraintError(retryErr)) {
          return {
            ok: false,
            status: 409,
            error: 'Clé insuffisante ou déjà utilisée.',
          };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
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
        skin: skinReward,
        bonusKey,
        appliedKeys: keyPlan.value.appliedKeys,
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

interface UserMatchRow {
  id: string;
  trophies: number;
  best_trophies: number;
  league_id: string;
  xp: number;
  level: number;
  royal_gold: number;
  transcendent_crystals: number;
}

export interface FinalizeMatchInput {
  roomCode: string;
  matchSeq: number;
  mode: RoomMode;
  arenaId: ArenaId;
  p0UserId: string | null;
  p1UserId: string | null;
  winner: TeamId | 'draw';
  forfeitTeam?: TeamId | null;
  durationSec: number;
  levelCapApplied?: number | null;
  p0Stats?: PlayerMatchStats | null;
  p1Stats?: PlayerMatchStats | null;
  now?: number;
}

export interface FinalizeMatchResult {
  matchId: string;
  alreadyFinalized: boolean;
  rewards: [MatchRewardPayload | null, MatchRewardPayload | null];
}

function getUtcDayStartMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
}

async function countDailyLedgerEntries(
  db: D1Database,
  userId: string,
  reason: string,
  utcDayStartMs: number
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM reward_ledger
       WHERE user_id = ? AND reason = ? AND created_at >= ?`
    )
    .bind(userId, reason, utcDayStartMs)
    .first<{ cnt: number }>();
  return typeof row?.cnt === 'number' ? row.cnt : 0;
}

async function grantLeaguePromotionReward(
  db: D1Database,
  userId: string,
  league: LeagueDef,
  nowMs: number
): Promise<number> {
  if (league.promotionCrystals <= 0) return 0;
  const idempotencyKey = `milestone:league-reached:${userId}:${league.id}`;
  const payloadJson = JSON.stringify({
    leagueId: league.id,
    crystals: league.promotionCrystals,
  });

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, 'league_promotion', 0, ?, 0, ?, ?)`
        )
        .bind(idempotencyKey, userId, league.promotionCrystals, payloadJson, nowMs),
      db
        .prepare(
          `UPDATE users
           SET transcendent_crystals = transcendent_crystals + ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(league.promotionCrystals, nowMs, userId),
    ]);
    return league.promotionCrystals;
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return 0;
    }
    throw err;
  }
}

function getOutcomeForTeam(team: TeamId, winner: TeamId | 'draw'): MatchOutcome {
  if (winner === 'draw') return 'draw';
  return winner === team ? 'victory' : 'defeat';
}

async function loadActiveSeasonId(db: D1Database): Promise<string | null> {
  const query = () =>
    db
      .prepare('SELECT id FROM seasons WHERE is_active = 1 ORDER BY starts_at DESC LIMIT 1')
      .first<{ id: string }>();

  try {
    const row = await query();
    return row?.id ?? null;
  } catch (err) {
    if (!isMissingRankedTableError(err)) throw err;
    await ensureRankedTables(db);
    const row = await query();
    return row?.id ?? null;
  }
}

export async function finalizeMatch(
  db: D1Database,
  input: FinalizeMatchInput
): Promise<FinalizeMatchResult> {
  const nowMs = input.now ?? Date.now();
  const safeSeq = Math.max(1, Math.floor(input.matchSeq));
  const matchId = `match:${input.roomCode.trim().toUpperCase()}:${safeSeq}`;

  if (input.mode !== 'ranked' && input.mode !== 'quick') {
    return {
      matchId,
      alreadyFinalized: false,
      rewards: [null, null],
    };
  }

  const p0Id = input.p0UserId;
  const p1Id =
    input.p1UserId && input.p1UserId !== p0Id ? input.p1UserId : null;

  let [activeSeasonId, p0Row, p1Row] = await Promise.all([
    loadActiveSeasonId(db),
    p0Id
      ? db
          .prepare(
            `SELECT id, trophies, best_trophies, league_id, xp, level, royal_gold, transcendent_crystals
             FROM users WHERE id = ?`
          )
          .bind(p0Id)
          .first<UserMatchRow>()
      : Promise.resolve(null),
    p1Id
      ? db
          .prepare(
            `SELECT id, trophies, best_trophies, league_id, xp, level, royal_gold, transcendent_crystals
             FROM users WHERE id = ?`
          )
          .bind(p1Id)
          .first<UserMatchRow>()
      : Promise.resolve(null),
  ]);

  if (!activeSeasonId) {
    await ensureRankedTables(db);
    activeSeasonId = (await loadActiveSeasonId(db)) ?? 'season-1';
  }

  const seasonId = activeSeasonId;
  const utcDayStartMs = getUtcDayStartMs(nowMs);
  const participants: Array<{ team: TeamId; user: UserMatchRow | null }> = [
    { team: 0, user: p0Row ?? null },
    { team: 1, user: p1Row ?? null },
  ];

  const trophyCalc =
    input.mode === 'ranked'
      ? calculateRankedTrophyDeltas(
          p0Row?.trophies ?? 0,
          p1Row?.trophies ?? 0,
          input.winner
        )
      : {
          p0Delta: 0,
          p1Delta: 0,
          p0NewTrophies: p0Row?.trophies ?? 0,
          p1NewTrophies: p1Row?.trophies ?? 0,
        };

  const p0Delta = p0Row ? trophyCalc.p0Delta : 0;
  const p1Delta = p1Row ? trophyCalc.p1Delta : 0;

  const winnerTeamCol = input.winner === 'draw' ? null : input.winner;
  const durationSec = Math.max(0, Math.round(input.durationSec));

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO matches (
          id, mode, arena_id, season_id, p0_user_id, p1_user_id, winner_team,
          p0_trophy_delta, p1_trophy_delta, duration_sec, finished_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        matchId,
        input.mode,
        input.arenaId,
        seasonId,
        p0Row?.id ?? null,
        p1Row?.id ?? null,
        winnerTeamCol,
        p0Delta,
        p1Delta,
        durationSec,
        nowMs
      ),
  ];

  interface PlannedParticipant {
    team: TeamId;
    user: UserMatchRow;
    outcome: MatchOutcome;
    previousTrophies: number;
    newTrophies: number;
    trophyDelta: number;
    prevLeague: LeagueDef;
    newLeague: LeagueDef;
    royalGold: number;
    xp: number;
    nextLevel: number;
    dailyCapReached: boolean;
    eligibleForChest: boolean;
  }

  const planned: PlannedParticipant[] = [];

  for (const { team, user } of participants) {
    if (!user) continue;
    const outcome = getOutcomeForTeam(team, input.winner);
    const prevLeague = getLeagueById(user.league_id);

    let newTrophies = user.trophies;
    let trophyDelta = 0;
    let newLeague = prevLeague;
    let royalGold = 0;
    let xp = 0;
    let dailyCapReached = false;
    let eligibleForChest = false;

    if (input.mode === 'ranked') {
      newTrophies =
        team === 0 ? trophyCalc.p0NewTrophies : trophyCalc.p1NewTrophies;
      trophyDelta = newTrophies - user.trophies;
      newLeague = getLeagueForTrophies(newTrophies);
      const base = RANKED_MATCH_REWARDS[outcome];
      royalGold = base.royalGold;
      xp = base.xp;

      if (outcome === 'victory') {
        const chestCountToday = await countDailyLedgerEntries(
          db,
          user.id,
          'grant_chest:ranked_victory',
          utcDayStartMs
        );
        eligibleForChest = chestCountToday < RANKED_DAILY_CHEST_CAP;
      }
    } else {
      const quickCountToday = await countDailyLedgerEntries(
        db,
        user.id,
        'match_reward:quick',
        utcDayStartMs
      );
      if (quickCountToday < QUICK_DAILY_REWARD_CAP) {
        const base = QUICK_MATCH_REWARDS[outcome];
        royalGold = base.royalGold;
        xp = base.xp;
      } else {
        dailyCapReached = true;
      }
    }

    const nextXp = user.xp + xp;
    const nextLevel = getPlayerLevelFromXp(nextXp);
    const nextBestTrophies = Math.max(user.best_trophies, newTrophies);
    const nextGold = user.royal_gold + royalGold;
    const reason =
      input.mode === 'ranked' ? 'match_reward:ranked' : 'match_reward:quick';
    const ledgerKey = `${matchId}:p${team}`;
    const payloadJson = JSON.stringify({
      matchId,
      mode: input.mode,
      arenaId: input.arenaId,
      outcome,
      trophyDelta,
      newTrophies,
    });

    batch.push(
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(ledgerKey, user.id, reason, royalGold, 0, xp, payloadJson, nowMs),
      db
        .prepare(
          `UPDATE users
           SET trophies = ?, best_trophies = ?, league_id = ?,
               royal_gold = ?, xp = ?, level = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(
          newTrophies,
          nextBestTrophies,
          newLeague.id,
          nextGold,
          nextXp,
          nextLevel,
          nowMs,
          user.id
        )
    );

    planned.push({
      team,
      user,
      outcome,
      previousTrophies: user.trophies,
      newTrophies,
      trophyDelta,
      prevLeague,
      newLeague,
      royalGold,
      xp,
      nextLevel,
      dailyCapReached,
      eligibleForChest,
    });
  }

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        matchId,
        alreadyFinalized: true,
        rewards: [null, null],
      };
    }
    if (isMissingRankedTableError(err)) {
      await ensureRankedTables(db);
      try {
        await db.batch(batch);
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return {
            matchId,
            alreadyFinalized: true,
            rewards: [null, null],
          };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  const rewards: [MatchRewardPayload | null, MatchRewardPayload | null] = [
    null,
    null,
  ];

  for (const p of planned) {
    let grantedChest: PlayerChestState | null = null;
    if (input.mode === 'ranked' && p.eligibleForChest) {
      const chestRes = await grantChest(
        db,
        p.user.id,
        p.newLeague.victoryChestTier,
        'ranked_victory',
        `match-chest:${matchId}:${p.user.id}`,
        nowMs
      );
      if (chestRes.granted && chestRes.chest) {
        grantedChest = chestRes.chest;
      }
    }

    const grantedMilestoneChests = await grantMilestoneChestsForLevelRange(
      db,
      p.user.id,
      p.user.level,
      p.nextLevel,
      nowMs
    );

    let promotionCrystals = 0;
    const prevIdx = getLeagueIndex(p.prevLeague.id);
    const newIdx = getLeagueIndex(p.newLeague.id);
    const promoted = input.mode === 'ranked' && newIdx > prevIdx;
    if (promoted) {
      for (let idx = prevIdx + 1; idx <= newIdx; idx++) {
        const league = LEAGUES[idx];
        if (!league) continue;
        promotionCrystals += await grantLeaguePromotionReward(
          db,
          p.user.id,
          league,
          nowMs
        );
      }
    }

    rewards[p.team] = {
      matchId,
      mode: input.mode as 'ranked' | 'quick',
      arenaId: input.arenaId,
      outcome: p.outcome,
      trophyDelta: p.trophyDelta,
      previousTrophies: p.previousTrophies,
      newTrophies: p.newTrophies,
      previousLeagueId: p.prevLeague.id,
      newLeagueId: p.newLeague.id,
      promoted,
      promotionCrystals,
      royalGold: p.royalGold,
      xp: p.xp,
      leveledUpPlayer: p.nextLevel > p.user.level,
      newPlayerLevel: p.nextLevel,
      grantedChest,
      grantedMilestoneChests,
      dailyCapReached: p.dailyCapReached,
      levelCapApplied:
        input.mode === 'ranked' && typeof input.levelCapApplied === 'number'
          ? input.levelCapApplied
          : null,
    };

    if (p.team !== input.forfeitTeam) {
      try {
        await recordMatchQuestProgress(db, {
          userId: p.user.id,
          mode: input.mode as 'ranked' | 'quick',
          outcome: p.outcome,
          stats: p.team === 0 ? input.p0Stats : input.p1Stats,
          now: nowMs,
        });
      } catch {
        // Quest tracking must never fail match finalization
      }
    }
  }

  return {
    matchId,
    alreadyFinalized: false,
    rewards,
  };
}
