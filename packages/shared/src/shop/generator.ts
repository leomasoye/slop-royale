import { CHARACTER_REGISTRY } from '../characters/registry.js';
import { CARD_MAX_LEVEL } from '../progression/scaling.js';
import type { PlayerCardState } from '../progression/types.js';
import { getAllSkins } from '../skins/registry.js';
import type { SkinDef } from '../skins/types.js';
import type {
  DailyShopOfferDef,
  ShopChestOfferDef,
  ShopSkinCatalogItem,
} from './types.js';

export const DAILY_SHOP_SLOT_COUNT = 4;

/**
 * Classic shop chest offers priced well above each tier's maximum gold roll
 * so chest gold never reimburses the purchase, with daily purchase limits:
 * - wooden max roll: 65   -> 180 Or Royal (3/day)
 * - silver max roll: 150  -> 400 Or Royal (3/day)
 * - gold max roll: 340    -> 850 Or Royal (3/day)
 * - obsidian max roll: 720 -> 1800 Or Royal (1/day)
 */
export const SHOP_CHEST_OFFERS: readonly ShopChestOfferDef[] = [
  { tier: 'wooden', priceGold: 180, dailyLimit: 3 },
  { tier: 'silver', priceGold: 400, dailyLimit: 3 },
  { tier: 'gold', priceGold: 850, dailyLimit: 3 },
  { tier: 'obsidian', priceGold: 1800, dailyLimit: 1 },
] as const;

export function getShopChestOffer(tier: string): ShopChestOfferDef | undefined {
  return SHOP_CHEST_OFFERS.find((o) => o.tier === tier);
}

const ARENA_TIER_PRICE_MULT: Record<string, number> = {
  courtyard: 1.0,
  sanctuary: 1.15,
  citadel: 1.25,
  caldera: 1.35,
  olympus: 1.45,
};

function fnv1aHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function roundPriceTo5(value: number): number {
  return Math.max(10, Math.round(value / 5) * 5);
}

export function generateDailyShopOffers(
  dayKey: string,
  userId: string,
  ownedCards: readonly Pick<PlayerCardState, 'cardId' | 'level'>[]
): DailyShopOfferDef[] {
  const validCards = ownedCards
    .filter((c) => Boolean(CHARACTER_REGISTRY[c.cardId]))
    .sort((a, b) => a.cardId.localeCompare(b.cardId));

  if (validCards.length === 0) return [];

  const seed = fnv1aHash32(`${dayKey}:${userId}:slop-daily-shop-v1`);
  const rng = createMulberry32(seed);

  const upgradable = validCards.filter((c) => c.level < CARD_MAX_LEVEL);
  const maxed = validCards.filter((c) => c.level >= CARD_MAX_LEVEL);

  const pool = [
    ...deterministicShuffle(upgradable, rng),
    ...deterministicShuffle(maxed, rng),
  ];

  const selected = pool.slice(0, Math.min(DAILY_SHOP_SLOT_COUNT, pool.length));

  return selected.map((card, slotIndex) => {
    const def = CHARACTER_REGISTRY[card.cardId]!;
    const lv = Math.max(1, Math.min(CARD_MAX_LEVEL, card.level));
    const baseCopies = Math.min(20, 2 + Math.floor(lv * 1.4) + Math.floor(rng() * 3));
    const tierMult = ARENA_TIER_PRICE_MULT[def.unlockArenaId] ?? 1.0;
    const rawGold = baseCopies * (16 + lv * 5) * tierMult;
    const discountPercent = slotIndex === 0 ? 15 : undefined;
    const finalGold = discountPercent
      ? roundPriceTo5(rawGold * (1 - discountPercent / 100))
      : roundPriceTo5(rawGold);

    return {
      slotIndex,
      offerId: `${dayKey}:${slotIndex}:${card.cardId}`,
      cardId: card.cardId,
      copies: baseCopies,
      priceGold: finalGold,
      ...(discountPercent ? { discountPercent } : {}),
    };
  });
}

export function resolveShopSkinCatalog(
  ownedSkinIds: ReadonlySet<string>,
  equippedSkins: Readonly<Record<string, string>>,
  skinsList: readonly SkinDef[] = getAllSkins()
): ShopSkinCatalogItem[] {
  const items: ShopSkinCatalogItem[] = [];
  for (const skin of skinsList) {
    if (skin.acquisition === 'pve_boss') {
      continue;
    }
    const owned = ownedSkinIds.has(skin.id);
    if (skin.hiddenUntilOwned && !owned) {
      continue;
    }
    const equipped = equippedSkins[skin.characterId] === skin.id;
    const canPurchase = skin.acquisition === 'shop' && Boolean(skin.price) && !owned;
    items.push({
      skin,
      owned,
      equipped,
      canPurchase,
    });
  }
  return items;
}
