import {
  CHARACTER_REGISTRY,
  DAILY_SHOP_SLOT_COUNT,
  SHOP_CHEST_OFFERS,
  generateDailyShopOffers,
  getShopChestOffer,
  getSkinDef,
  resolveShopSkinCatalog,
  sanitizeEquippedSkins,
  type DailyShopOfferView,
  type PlayerChestState,
  type ShopChestOfferView,
  type ShopSnapshotResponse,
  type SkinDef,
} from '@slop-royale/shared';
import {
  ensureStarterCards,
  getNextUtcMidnightMs,
  getUtcDateString,
  isUniqueConstraintError,
  loadPlayerCards,
} from '../progression/service.js';

export type ShopServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string };

interface PlayerSkinRow {
  user_id: string;
  skin_id: string;
  source: string;
  acquired_at: number;
}

interface PlayerEquippedSkinRow {
  user_id: string;
  card_id: string;
  skin_id: string;
  updated_at: number;
}

interface DailyPurchaseRow {
  user_id: string;
  day_key: string;
  slot_index: number;
  offer_id: string;
  purchased_at: number;
}

interface UserCurrencyRow {
  id: string;
  royal_gold: number;
  transcendent_crystals: number;
}

function isMissingTableError(err: unknown, tableFragment?: string): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (!msg.includes('no such table')) return false;
  return tableFragment ? msg.includes(tableFragment.toLowerCase()) : true;
}

export async function ensureShopTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_skins (
        user_id TEXT NOT NULL,
        skin_id TEXT NOT NULL,
        source TEXT NOT NULL,
        acquired_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, skin_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_player_skins_user
       ON player_skins(user_id)`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_equipped_skins (
        user_id TEXT NOT NULL,
        card_id TEXT NOT NULL,
        skin_id TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, card_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_player_equipped_skins_user
       ON player_equipped_skins(user_id)`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_shop_daily_purchases (
        user_id TEXT NOT NULL,
        day_key TEXT NOT NULL,
        slot_index INTEGER NOT NULL,
        offer_id TEXT NOT NULL,
        purchased_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, day_key, slot_index),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_shop_daily_purchases_user_day
       ON player_shop_daily_purchases(user_id, day_key)`
    )
    .run();
}

export async function loadPlayerOwnedSkinIds(
  db: D1Database,
  userId: string
): Promise<string[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, skin_id, source, acquired_at
         FROM player_skins
         WHERE user_id = ?
         ORDER BY acquired_at ASC, skin_id ASC`
      )
      .bind(userId)
      .all<PlayerSkinRow>();

  let res: D1Result<PlayerSkinRow>;
  try {
    res = await query();
  } catch (err) {
    if (!isMissingTableError(err, 'player_skins')) throw err;
    await ensureShopTables(db);
    res = await query();
  }

  return (res.results ?? [])
    .map((r) => r.skin_id)
    .filter((id) => Boolean(getSkinDef(id)));
}

export async function loadPlayerEquippedSkins(
  db: D1Database,
  userId: string,
  ownedSkinIds?: readonly string[]
): Promise<Record<string, string>> {
  const owned = ownedSkinIds ?? (await loadPlayerOwnedSkinIds(db, userId));
  if (owned.length === 0) return {};

  const query = () =>
    db
      .prepare(
        `SELECT user_id, card_id, skin_id, updated_at
         FROM player_equipped_skins
         WHERE user_id = ?`
      )
      .bind(userId)
      .all<PlayerEquippedSkinRow>();

  let res: D1Result<PlayerEquippedSkinRow>;
  try {
    res = await query();
  } catch (err) {
    if (!isMissingTableError(err, 'player_equipped_skins')) throw err;
    await ensureShopTables(db);
    res = await query();
  }

  const raw: Record<string, string> = {};
  for (const row of res.results ?? []) {
    raw[row.card_id] = row.skin_id;
  }
  return sanitizeEquippedSkins(raw, owned);
}

interface DailyChestCountRow {
  tier: string;
  count: number;
}

const MS_PER_DAY = 86_400_000;

async function loadDailyChestPurchaseCounts(
  db: D1Database,
  userId: string,
  dayStartMs: number,
  nextResetAt: number
): Promise<Map<string, number>> {
  const res = await db
    .prepare(
      `SELECT tier, COUNT(*) AS count
       FROM player_chests
       WHERE user_id = ? AND source = 'shop_purchase' AND created_at >= ? AND created_at < ?
       GROUP BY tier`
    )
    .bind(userId, dayStartMs, nextResetAt)
    .all<DailyChestCountRow>();

  const counts = new Map<string, number>();
  for (const row of res.results ?? []) {
    counts.set(row.tier, Number(row.count) || 0);
  }
  return counts;
}

async function loadDailyPurchases(
  db: D1Database,
  userId: string,
  dayKey: string
): Promise<DailyPurchaseRow[]> {
  const query = () =>
    db
      .prepare(
        `SELECT user_id, day_key, slot_index, offer_id, purchased_at
         FROM player_shop_daily_purchases
         WHERE user_id = ? AND day_key = ?`
      )
      .bind(userId, dayKey)
      .all<DailyPurchaseRow>();

  try {
    const res = await query();
    return res.results ?? [];
  } catch (err) {
    if (!isMissingTableError(err, 'player_shop_daily_purchases')) throw err;
    await ensureShopTables(db);
    const res = await query();
    return res.results ?? [];
  }
}

export async function grantPlayerSkin(
  db: D1Database,
  userId: string,
  skinId: string,
  source: string,
  idempotencyKey: string,
  nowMs = Date.now()
): Promise<{ granted: boolean; skinId: string | null }> {
  const skin = getSkinDef(skinId);
  if (!skin) {
    return { granted: false, skinId: null };
  }

  const payloadJson = JSON.stringify({ skinId, characterId: skin.characterId, source });

  const runBatch = () =>
    db.batch([
      db
        .prepare(
          `INSERT INTO reward_ledger (
            idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
          ) VALUES (?, ?, ?, 0, 0, 0, ?, ?)`
        )
        .bind(idempotencyKey, userId, `grant_skin:${source}`, payloadJson, nowMs),
      db
        .prepare(
          `INSERT OR IGNORE INTO player_skins (user_id, skin_id, source, acquired_at)
           VALUES (?, ?, ?, ?)`
        )
        .bind(userId, skinId, source, nowMs),
    ]);

  try {
    await runBatch();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      // Self-heal if reward_ledger already has the idempotency key but player_skins is missing the row
      const owned = await loadPlayerOwnedSkinIds(db, userId);
      if (!owned.includes(skinId)) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO player_skins (user_id, skin_id, source, acquired_at)
             VALUES (?, ?, ?, ?)`
          )
          .bind(userId, skinId, source, nowMs)
          .run();
        return { granted: true, skinId };
      }
      return { granted: false, skinId: null };
    }
    if (isMissingTableError(err, 'player_skins')) {
      await ensureShopTables(db);
      try {
        await runBatch();
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          const owned = await loadPlayerOwnedSkinIds(db, userId);
          if (!owned.includes(skinId)) {
            await db
              .prepare(
                `INSERT OR IGNORE INTO player_skins (user_id, skin_id, source, acquired_at)
                 VALUES (?, ?, ?, ?)`
              )
              .bind(userId, skinId, source, nowMs)
              .run();
            return { granted: true, skinId };
          }
          return { granted: false, skinId: null };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  return { granted: true, skinId };
}

export async function getPlayerShop(
  db: D1Database,
  userId: string,
  nowMs = Date.now()
): Promise<ShopSnapshotResponse> {
  await ensureStarterCards(db, userId, nowMs);

  const dayKey = getUtcDateString(nowMs);
  const nextResetAt = getNextUtcMidnightMs(nowMs);
  const dayStartMs = nextResetAt - MS_PER_DAY;

  const [cards, purchases, chestCounts, ownedSkinIds] = await Promise.all([
    loadPlayerCards(db, userId),
    loadDailyPurchases(db, userId, dayKey),
    loadDailyChestPurchaseCounts(db, userId, dayStartMs, nextResetAt),
    loadPlayerOwnedSkinIds(db, userId),
  ]);

  const ownedSkinSet = new Set(ownedSkinIds);
  const equippedSkins = await loadPlayerEquippedSkins(db, userId, ownedSkinIds);

  const cardMap = new Map(cards.map((c) => [c.cardId, c] as const));
  const purchaseBySlot = new Map(purchases.map((p) => [p.slot_index, p] as const));

  const offerDefs = generateDailyShopOffers(dayKey, userId, cards);
  const dailyOffers: DailyShopOfferView[] = offerDefs.map((offer) => {
    const purchase = purchaseBySlot.get(offer.slotIndex);
    const cardState = cardMap.get(offer.cardId);
    return {
      ...offer,
      purchased: Boolean(purchase),
      purchasedAt: purchase?.purchased_at ?? null,
      currentLevel: cardState?.level ?? 1,
      currentCopies: cardState?.copies ?? 0,
    };
  });

  const chestOffers: ShopChestOfferView[] = SHOP_CHEST_OFFERS.map((offer) => {
    const purchasedToday = chestCounts.get(offer.tier) ?? 0;
    return {
      ...offer,
      purchasedToday,
      remainingToday: Math.max(0, offer.dailyLimit - purchasedToday),
    };
  });

  const skins = resolveShopSkinCatalog(ownedSkinSet, equippedSkins);

  return {
    dayKey,
    nextResetAt,
    dailyOffers,
    chestOffers,
    skins,
  };
}

export async function buyShopChest(
  db: D1Database,
  userId: string,
  tier: string,
  options?: { now?: number; purchaseId?: string }
): Promise<ShopServiceResult<{ chest: PlayerChestState; priceGold: number }>> {
  const offer = getShopChestOffer(tier);
  if (!offer) {
    return { ok: false, status: 400, error: 'Type de coffre invalide.' };
  }

  const nowMs = options?.now ?? Date.now();
  const dayKey = getUtcDateString(nowMs);
  const nextResetAt = getNextUtcMidnightMs(nowMs);
  const dayStartMs = nextResetAt - MS_PER_DAY;

  const [userRow, chestCounts] = await Promise.all([
    db
      .prepare('SELECT id, royal_gold, transcendent_crystals FROM users WHERE id = ?')
      .bind(userId)
      .first<UserCurrencyRow>(),
    loadDailyChestPurchaseCounts(db, userId, dayStartMs, nextResetAt),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  const purchasedToday = chestCounts.get(offer.tier) ?? 0;
  if (purchasedToday >= offer.dailyLimit) {
    return {
      ok: false,
      status: 409,
      error: `Limite quotidienne atteinte (${offer.dailyLimit}/${offer.dailyLimit}) pour ce coffre.`,
    };
  }

  if (userRow.royal_gold < offer.priceGold) {
    return {
      ok: false,
      status: 400,
      error: `Il manque ${offer.priceGold - userRow.royal_gold} Or Royal.`,
    };
  }

  const rawPurchaseId = options?.purchaseId?.trim();
  const chestId =
    rawPurchaseId && /^[a-zA-Z0-9_-]{8,64}$/.test(rawPurchaseId)
      ? `shop_${rawPurchaseId}`
      : `shop_${crypto.randomUUID()}`;

  const slotNumber = purchasedToday + 1;
  const nextGold = userRow.royal_gold - offer.priceGold;
  const idempotencyKey = `shop-chest:${userId}:${dayKey}:${offer.tier}:${slotNumber}`;
  const payloadJson = JSON.stringify({
    chestId,
    tier: offer.tier,
    priceGold: offer.priceGold,
    dayKey,
    slotNumber,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'shop_chest_buy', ?, 0, 0, ?, ?)`
      )
      .bind(idempotencyKey, userId, -offer.priceGold, payloadJson, nowMs),
    db
      .prepare(
        `INSERT INTO player_chests (id, user_id, tier, source, created_at, opened_at)
         VALUES (?, ?, ?, ?, ?, NULL)`
      )
      .bind(chestId, userId, offer.tier, 'shop_purchase', nowMs),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nowMs, userId),
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { ok: false, status: 409, error: 'Cet achat a déjà été effectué.' };
    }
    throw err;
  }

  return {
    ok: true,
    value: {
      chest: {
        id: chestId,
        tier: offer.tier,
        source: 'shop_purchase',
        createdAt: nowMs,
        openedAt: null,
      },
      priceGold: offer.priceGold,
    },
  };
}

export async function buyDailyShopOffer(
  db: D1Database,
  userId: string,
  slotIndex: number,
  options?: { now?: number }
): Promise<ShopServiceResult<{ offer: DailyShopOfferView }>> {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= DAILY_SHOP_SLOT_COUNT) {
    return { ok: false, status: 400, error: 'Emplacement d’offre invalide.' };
  }

  const nowMs = options?.now ?? Date.now();
  const dayKey = getUtcDateString(nowMs);
  await ensureStarterCards(db, userId, nowMs);

  const [userRow, cards, purchases] = await Promise.all([
    db
      .prepare('SELECT id, royal_gold, transcendent_crystals FROM users WHERE id = ?')
      .bind(userId)
      .first<UserCurrencyRow>(),
    loadPlayerCards(db, userId),
    loadDailyPurchases(db, userId, dayKey),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  const offerDefs = generateDailyShopOffers(dayKey, userId, cards);
  const offer = offerDefs.find((o) => o.slotIndex === slotIndex);
  if (!offer) {
    return { ok: false, status: 404, error: 'Offre journalière introuvable.' };
  }

  if (purchases.some((p) => p.slot_index === slotIndex)) {
    return { ok: false, status: 409, error: 'Cette offre a déjà été achetée aujourd’hui.' };
  }

  if (userRow.royal_gold < offer.priceGold) {
    return {
      ok: false,
      status: 400,
      error: `Il manque ${offer.priceGold - userRow.royal_gold} Or Royal.`,
    };
  }

  const cardState = cards.find((c) => c.cardId === offer.cardId);
  if (!cardState) {
    return { ok: false, status: 403, error: 'Carte non débloquée.' };
  }

  const nextGold = userRow.royal_gold - offer.priceGold;
  const idempotencyKey = `shop-daily:${userId}:${dayKey}:${slotIndex}`;
  const payloadJson = JSON.stringify({
    dayKey,
    slotIndex,
    offerId: offer.offerId,
    cardId: offer.cardId,
    copies: offer.copies,
    priceGold: offer.priceGold,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO player_shop_daily_purchases (user_id, day_key, slot_index, offer_id, purchased_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(userId, dayKey, slotIndex, offer.offerId, nowMs),
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'shop_daily_buy', ?, 0, 0, ?, ?)`
      )
      .bind(idempotencyKey, userId, -offer.priceGold, payloadJson, nowMs),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nowMs, userId),
    db
      .prepare(
        `UPDATE player_cards
         SET copies = copies + ?
         WHERE user_id = ? AND card_id = ?`
      )
      .bind(offer.copies, userId, offer.cardId),
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Cette offre a déjà été achetée aujourd’hui.',
      };
    }
    if (isMissingTableError(err, 'player_shop_daily_purchases')) {
      await ensureShopTables(db);
      try {
        await db.batch(batch);
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return {
            ok: false,
            status: 409,
            error: 'Cette offre a déjà été achetée aujourd’hui.',
          };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  return {
    ok: true,
    value: {
      offer: {
        ...offer,
        purchased: true,
        purchasedAt: nowMs,
        currentLevel: cardState.level,
        currentCopies: cardState.copies + offer.copies,
      },
    },
  };
}

export async function buyShopSkin(
  db: D1Database,
  userId: string,
  skinId: string,
  options?: { now?: number }
): Promise<ShopServiceResult<{ skin: SkinDef }>> {
  const skin = getSkinDef(skinId);
  if (!skin) {
    return { ok: false, status: 404, error: 'Apparence introuvable.' };
  }
  if (skin.acquisition !== 'shop' || !skin.price) {
    return {
      ok: false,
      status: 400,
      error: 'Cette apparence ne peut pas être achetée en boutique.',
    };
  }

  const nowMs = options?.now ?? Date.now();
  const [userRow, ownedSkinIds] = await Promise.all([
    db
      .prepare('SELECT id, royal_gold, transcendent_crystals FROM users WHERE id = ?')
      .bind(userId)
      .first<UserCurrencyRow>(),
    loadPlayerOwnedSkinIds(db, userId),
  ]);

  if (!userRow) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }
  if (ownedSkinIds.includes(skin.id)) {
    return { ok: false, status: 409, error: 'Tu possèdes déjà cette apparence.' };
  }

  const isGold = skin.price.currency === 'royal_gold';
  const currentBalance = isGold ? userRow.royal_gold : userRow.transcendent_crystals;
  if (currentBalance < skin.price.amount) {
    const currencyLabel = isGold ? 'Or Royal' : 'Cristaux Transcendants';
    return {
      ok: false,
      status: 400,
      error: `Il manque ${skin.price.amount - currentBalance} ${currencyLabel}.`,
    };
  }

  const nextGold = isGold ? userRow.royal_gold - skin.price.amount : userRow.royal_gold;
  const nextCrystals = isGold
    ? userRow.transcendent_crystals
    : userRow.transcendent_crystals - skin.price.amount;
  const deltaGold = isGold ? -skin.price.amount : 0;
  const deltaCrystals = isGold ? 0 : -skin.price.amount;

  const idempotencyKey = `shop-skin:${userId}:${skin.id}`;
  const payloadJson = JSON.stringify({
    skinId: skin.id,
    characterId: skin.characterId,
    price: skin.price,
  });

  const batch: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO player_skins (user_id, skin_id, source, acquired_at)
         VALUES (?, ?, 'shop', ?)`
      )
      .bind(userId, skin.id, nowMs),
    db
      .prepare(
        `INSERT INTO reward_ledger (
          idempotency_key, user_id, reason, delta_gold, delta_crystals, delta_xp, payload_json, created_at
        ) VALUES (?, ?, 'shop_skin_buy', ?, ?, 0, ?, ?)`
      )
      .bind(idempotencyKey, userId, deltaGold, deltaCrystals, payloadJson, nowMs),
    db
      .prepare(
        `UPDATE users
         SET royal_gold = ?, transcendent_crystals = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextGold, nextCrystals, nowMs, userId),
  ];

  try {
    await db.batch(batch);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { ok: false, status: 409, error: 'Tu possèdes déjà cette apparence.' };
    }
    if (isMissingTableError(err, 'player_skins')) {
      await ensureShopTables(db);
      try {
        await db.batch(batch);
      } catch (retryErr) {
        if (isUniqueConstraintError(retryErr)) {
          return { ok: false, status: 409, error: 'Tu possèdes déjà cette apparence.' };
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  return {
    ok: true,
    value: { skin },
  };
}

export async function equipPlayerSkin(
  db: D1Database,
  userId: string,
  cardId: string,
  skinId: string | null,
  options?: { now?: number }
): Promise<ShopServiceResult<{ cardId: string; skinId: string | null }>> {
  if (!CHARACTER_REGISTRY[cardId]) {
    return { ok: false, status: 400, error: 'Champion inconnu.' };
  }

  const nowMs = options?.now ?? Date.now();

  if (skinId === null) {
    try {
      await db
        .prepare(
          `DELETE FROM player_equipped_skins
           WHERE user_id = ? AND card_id = ?`
        )
        .bind(userId, cardId)
        .run();
    } catch (err) {
      if (!isMissingTableError(err, 'player_equipped_skins')) throw err;
      await ensureShopTables(db);
    }
    return {
      ok: true,
      value: { cardId, skinId: null },
    };
  }

  const skin = getSkinDef(skinId);
  if (!skin || skin.characterId !== cardId) {
    return {
      ok: false,
      status: 400,
      error: 'Cette apparence ne correspond pas à ce champion.',
    };
  }

  const ownedSkinIds = await loadPlayerOwnedSkinIds(db, userId);
  if (!ownedSkinIds.includes(skinId)) {
    return {
      ok: false,
      status: 403,
      error: 'Tu ne possèdes pas encore cette apparence.',
    };
  }

  try {
    await db
      .prepare(
        `INSERT OR REPLACE INTO player_equipped_skins (user_id, card_id, skin_id, updated_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(userId, cardId, skinId, nowMs)
      .run();
  } catch (err) {
    if (!isMissingTableError(err, 'player_equipped_skins')) throw err;
    await ensureShopTables(db);
    await db
      .prepare(
        `INSERT OR REPLACE INTO player_equipped_skins (user_id, card_id, skin_id, updated_at)
         VALUES (?, ?, ?, ?)`
      )
      .bind(userId, cardId, skinId, nowMs)
      .run();
  }

  return {
    ok: true,
    value: { cardId, skinId },
  };
}
