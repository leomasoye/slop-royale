import {
  CHARACTER_REGISTRY,
  UPGRADE_KEY_BONUS_SLOTS,
  UPGRADE_KEY_LOOT_MULTIPLIER,
  getAllCharacters,
  getAllSkins,
  type CharacterDef,
  type ChestTier,
  type KeyItemId,
  type SkinDef,
} from '@slop-royale/shared';

export interface RolledChestCard {
  cardId: string;
  copies: number;
  isChosen?: boolean;
}

export interface RolledChestLoot {
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  cards: RolledChestCard[];
  skinId: string | null;
  bonusKey: KeyItemId | null;
}

export interface RollChestModifiers {
  upgradeKey?: boolean;
  chosenCardId?: string | null;
  keyDropRng?: () => number;
  upgradeExtraRng?: () => number;
}

export const CRYSTAL_KEY_DROP_MULTIPLIER = 0.1;

export const CHEST_KEY_DROP_CHANCE: Record<ChestTier, number> = {
  wooden: 0.02,
  silver: 0.04,
  gold: 0.08,
  obsidian: 0.16,
  legendary: 0.32,
  crystal: 0,
};

export const CHEST_CRYSTAL_KEY_DROP_CHANCE: Record<ChestTier, number> = {
  wooden: 0.002,
  silver: 0.004,
  gold: 0.008,
  obsidian: 0.016,
  legendary: 0.032,
  crystal: 0,
};

export const STANDARD_KEY_DROP_WEIGHTS: readonly {
  itemId: Exclude<KeyItemId, 'crystal_key'>;
  weight: number;
}[] = [
  { itemId: 'upgrade_key', weight: 50 },
  { itemId: 'choice_key', weight: 50 },
] as const;

interface ChestTierConfig {
  goldMin: number;
  goldMax: number;
  crystalChance: number;
  crystalsMin: number;
  crystalsMax: number;
  xp: number;
  slotsMin: number;
  slotsMax: number;
  copiesMin: number;
  copiesMax: number;
}

const CHEST_LOOT_CONFIG: Record<ChestTier, ChestTierConfig> = {
  wooden: {
    goldMin: 35,
    goldMax: 65,
    crystalChance: 0.12,
    crystalsMin: 1,
    crystalsMax: 2,
    xp: 10,
    slotsMin: 2,
    slotsMax: 2,
    copiesMin: 4,
    copiesMax: 6,
  },
  silver: {
    goldMin: 90,
    goldMax: 150,
    crystalChance: 0.35,
    crystalsMin: 2,
    crystalsMax: 4,
    xp: 25,
    slotsMin: 3,
    slotsMax: 3,
    copiesMin: 9,
    copiesMax: 13,
  },
  gold: {
    goldMin: 220,
    goldMax: 340,
    crystalChance: 0.7,
    crystalsMin: 4,
    crystalsMax: 8,
    xp: 55,
    slotsMin: 3,
    slotsMax: 4,
    copiesMin: 18,
    copiesMax: 26,
  },
  obsidian: {
    goldMin: 480,
    goldMax: 720,
    crystalChance: 1.0,
    crystalsMin: 10,
    crystalsMax: 18,
    xp: 120,
    slotsMin: 4,
    slotsMax: 4,
    copiesMin: 32,
    copiesMax: 44,
  },
  // Note: player_chests has a CHECK constraint in 0003_progression.sql; add a migration
  // before granting 'crystal' chests from any live source.
  crystal: {
    goldMin: 300,
    goldMax: 450,
    crystalChance: 0,
    crystalsMin: 0,
    crystalsMax: 0,
    xp: 80,
    slotsMin: 3,
    slotsMax: 3,
    copiesMin: 20,
    copiesMax: 28,
  },
  legendary: {
    goldMin: 1100,
    goldMax: 1600,
    crystalChance: 1.0,
    crystalsMin: 28,
    crystalsMax: 45,
    xp: 250,
    slotsMin: 5,
    slotsMax: 5,
    copiesMin: 60,
    copiesMax: 80,
  },
};

export function cryptoRng(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! / 0x100000000;
}

/**
 * Deterministic PRNG seeded by SHA-256 of a server-side chest seed.
 * Ensures previewing and claiming the same chest always yield identical loot
 * (no reroll exploit on disconnect/refresh).
 */
export async function createDeterministicChestRng(
  seed: string
): Promise<() => number> {
  const encoded = new TextEncoder().encode(seed);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const words = new Uint32Array(digest);
  let state = (words[0]! ^ words[1]! ^ words[2]! ^ words[3]!) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function randInt(min: number, max: number, rng: () => number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function pickCardFromPool(
  chars: readonly CharacterDef[],
  usedIds: ReadonlySet<string>,
  ownedCardIds: ReadonlySet<string>,
  rng: () => number
): CharacterDef | null {
  const pool = chars.filter((c) => !usedIds.has(c.id));
  if (pool.length === 0) return null;

  // Slight bias toward unowned cards so players can steadily expand their roster
  const weighted = pool.map((c) => ({
    char: c,
    weight: ownedCardIds.has(c.id) ? 1.0 : 1.55,
  }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.char;
  }
  return weighted[weighted.length - 1]!.char;
}

function distributeCopies(
  slotCount: number,
  totalCopies: number,
  rng: () => number
): number[] {
  const counts = Array.from({ length: slotCount }, () => 1);
  let remaining = Math.max(0, totalCopies - slotCount);
  while (remaining > 0) {
    const idx = randInt(0, slotCount - 1, rng);
    counts[idx]! += 1;
    remaining -= 1;
  }
  return counts;
}

function pickCrystalChestSkin(
  ownedSkinIds: ReadonlySet<string>,
  rng: () => number
): SkinDef | null {
  const allSkins = getAllSkins().filter((s) => s.acquisition !== 'pve_boss');
  if (allSkins.length === 0) return null;
  const unowned = allSkins.filter((s) => !ownedSkinIds.has(s.id));
  const pool = unowned.length > 0 ? unowned : allSkins;
  const idx = randInt(0, pool.length - 1, rng);
  return pool[idx] ?? null;
}

function rollBonusKey(tier: ChestTier, rng: () => number): KeyItemId | null {
  const stdChance = CHEST_KEY_DROP_CHANCE[tier] ?? 0;
  if (stdChance <= 0) return null;

  const crystalChance = stdChance * CRYSTAL_KEY_DROP_MULTIPLIER;
  const roll = rng();
  if (roll < crystalChance) {
    return 'crystal_key';
  }
  if (roll < crystalChance + stdChance) {
    const total = STANDARD_KEY_DROP_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);
    let pick = rng() * total;
    for (const entry of STANDARD_KEY_DROP_WEIGHTS) {
      pick -= entry.weight;
      if (pick <= 0) return entry.itemId;
    }
    return STANDARD_KEY_DROP_WEIGHTS[STANDARD_KEY_DROP_WEIGHTS.length - 1]!.itemId;
  }
  return null;
}

/**
 * Generates server-side chest rewards using CSPRNG by default.
 */
export function rollChestRewards(
  tier: ChestTier,
  ownedCardIds: ReadonlySet<string>,
  rng: () => number = cryptoRng,
  ownedSkinIds: ReadonlySet<string> = new Set(),
  modifiers?: RollChestModifiers
): RolledChestLoot {
  const cfg = CHEST_LOOT_CONFIG[tier];
  const allChars = getAllCharacters();
  const baseGold = randInt(cfg.goldMin, cfg.goldMax, rng);
  const baseCrystals =
    rng() < cfg.crystalChance
      ? randInt(cfg.crystalsMin, cfg.crystalsMax, rng)
      : 0;
  const baseXp = cfg.xp;

  const slotCount = Math.min(
    allChars.length,
    randInt(cfg.slotsMin, cfg.slotsMax, rng)
  );
  const baseTotalCopies = Math.max(
    slotCount,
    randInt(cfg.copiesMin, cfg.copiesMax, rng)
  );

  const pickedCards: CharacterDef[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < slotCount; i++) {
    const chosen = pickCardFromPool(allChars, usedIds, ownedCardIds, rng);
    if (!chosen) break;
    usedIds.add(chosen.id);
    pickedCards.push(chosen);
  }

  let copyShares = distributeCopies(pickedCards.length, baseTotalCopies, rng);

  const skinId =
    tier === 'crystal' || tier === 'legendary'
      ? (pickCrystalChestSkin(ownedSkinIds, rng)?.id ?? null)
      : null;

  const duplicateSkinCompensation =
    tier === 'legendary' && skinId !== null && ownedSkinIds.has(skinId) ? 25 : 0;

  // Apply independent bonus key roll (never affected by upgradeKey/chosenCardId modifiers)
  const keyRng = modifiers?.keyDropRng ?? rng;
  const bonusKey = rollBonusKey(tier, keyRng);

  let royalGold = baseGold;
  let transcendentCrystals = baseCrystals;
  let xp = baseXp;

  // Apply Upgrade Key modifier (+50% gold/crystals/xp/copies + 1 bonus card slot)
  const canApplyStandardModifiers = tier !== 'crystal';
  if (canApplyStandardModifiers && modifiers?.upgradeKey === true) {
    const extraRng = modifiers.upgradeExtraRng ?? rng;
    royalGold = Math.round(baseGold * UPGRADE_KEY_LOOT_MULTIPLIER);
    transcendentCrystals =
      baseCrystals > 0 ? Math.round(baseCrystals * UPGRADE_KEY_LOOT_MULTIPLIER) : 0;
    xp = Math.round(baseXp * UPGRADE_KEY_LOOT_MULTIPLIER);

    for (let i = 0; i < UPGRADE_KEY_BONUS_SLOTS; i++) {
      if (pickedCards.length >= allChars.length) break;
      const bonusCard = pickCardFromPool(allChars, usedIds, ownedCardIds, extraRng);
      if (!bonusCard) break;
      usedIds.add(bonusCard.id);
      pickedCards.push(bonusCard);
    }

    const boostedTotalCopies = Math.max(
      pickedCards.length,
      Math.round(baseTotalCopies * UPGRADE_KEY_LOOT_MULTIPLIER)
    );
    copyShares = distributeCopies(pickedCards.length, boostedTotalCopies, extraRng);
  }

  // Apply Choice Key modifier (guarantee chosen card with the highest copy count)
  const chosenCardId =
    canApplyStandardModifiers &&
    modifiers?.chosenCardId &&
    CHARACTER_REGISTRY[modifiers.chosenCardId]
      ? modifiers.chosenCardId
      : null;

  if (chosenCardId && pickedCards.length > 0) {
    let chosenIdx = pickedCards.findIndex((c) => c.id === chosenCardId);
    if (chosenIdx < 0) {
      chosenIdx = pickedCards.length - 1;
      pickedCards[chosenIdx] = CHARACTER_REGISTRY[chosenCardId]!;
    }

    let maxIdx = 0;
    for (let i = 1; i < copyShares.length; i++) {
      if ((copyShares[i] ?? 0) > (copyShares[maxIdx] ?? 0)) {
        maxIdx = i;
      }
    }
    if (maxIdx !== chosenIdx) {
      const tmp = copyShares[chosenIdx]!;
      copyShares[chosenIdx] = copyShares[maxIdx]!;
      copyShares[maxIdx] = tmp;
    }
  }

  const cards: RolledChestCard[] = pickedCards.map((c, idx) => ({
    cardId: c.id,
    copies: copyShares[idx] ?? 1,
    ...(chosenCardId && c.id === chosenCardId ? { isChosen: true } : {}),
  }));

  return {
    royalGold,
    transcendentCrystals: transcendentCrystals + duplicateSkinCompensation,
    xp,
    cards,
    skinId,
    bonusKey,
  };
}
