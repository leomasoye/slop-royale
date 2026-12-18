import {
  getAllCharacters,
  getAllSkins,
  type CharacterDef,
  type ChestTier,
  type SkinDef,
} from '@slop-royale/shared';

export interface RolledChestCard {
  cardId: string;
  copies: number;
}

export interface RolledChestLoot {
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  cards: RolledChestCard[];
  skinId: string | null;
}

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

/**
 * Generates server-side chest rewards using CSPRNG by default.
 */
export function rollChestRewards(
  tier: ChestTier,
  ownedCardIds: ReadonlySet<string>,
  rng: () => number = cryptoRng,
  ownedSkinIds: ReadonlySet<string> = new Set()
): RolledChestLoot {
  const cfg = CHEST_LOOT_CONFIG[tier];
  const allChars = getAllCharacters();
  const royalGold = randInt(cfg.goldMin, cfg.goldMax, rng);
  const transcendentCrystals =
    rng() < cfg.crystalChance
      ? randInt(cfg.crystalsMin, cfg.crystalsMax, rng)
      : 0;
  const xp = cfg.xp;

  const slotCount = Math.min(
    allChars.length,
    randInt(cfg.slotsMin, cfg.slotsMax, rng)
  );
  const totalCopies = Math.max(slotCount, randInt(cfg.copiesMin, cfg.copiesMax, rng));

  const pickedCards: CharacterDef[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < slotCount; i++) {
    const chosen = pickCardFromPool(allChars, usedIds, ownedCardIds, rng);
    if (!chosen) break;
    usedIds.add(chosen.id);
    pickedCards.push(chosen);
  }

  const copyShares = distributeCopies(pickedCards.length, totalCopies, rng);
  const cards: RolledChestCard[] = pickedCards.map((c, idx) => ({
    cardId: c.id,
    copies: copyShares[idx] ?? 1,
  }));

  const skinId =
    tier === 'crystal' || tier === 'legendary'
      ? (pickCrystalChestSkin(ownedSkinIds, rng)?.id ?? null)
      : null;

  const duplicateSkinCompensation =
    tier === 'legendary' && skinId !== null && ownedSkinIds.has(skinId) ? 25 : 0;

  return {
    royalGold,
    transcendentCrystals: transcendentCrystals + duplicateSkinCompensation,
    xp,
    cards,
    skinId,
  };
}
