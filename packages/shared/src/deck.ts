import { DECK_SIZE, HAND_SIZE } from './constants.js';
import { CHARACTER_REGISTRY, DEFAULT_DECK_IDS } from './characters/registry.js';
import type { BotDifficulty, PlayerState } from './engine/types.js';

function toOwnedSet(
  ownedCardIds?: ReadonlySet<string> | readonly string[]
): ReadonlySet<string> | null {
  if (!ownedCardIds) return null;
  if (ownedCardIds instanceof Set) return ownedCardIds;
  return new Set(ownedCardIds as readonly string[]);
}

/** Checks whether a deck has DECK_SIZE unique valid (and optionally owned) character IDs. */
export function isValidDeck(
  deck: readonly string[],
  ownedCardIds?: ReadonlySet<string> | readonly string[]
): boolean {
  if (deck.length !== DECK_SIZE) return false;
  const ownedSet = toOwnedSet(ownedCardIds);
  const seen = new Set<string>();
  for (const id of deck) {
    if (!CHARACTER_REGISTRY[id] || seen.has(id)) return false;
    if (ownedSet && !ownedSet.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** Normalizes any deck into DECK_SIZE unique valid character IDs, respecting ownership when provided. */
export function sanitizeDeck(
  deck?: readonly string[],
  ownedCardIds?: ReadonlySet<string> | readonly string[]
): string[] {
  const ownedSet = toOwnedSet(ownedCardIds);
  const result: string[] = [];
  const seen = new Set<string>();

  const tryAdd = (id: string, enforceOwned: boolean): boolean => {
    if (!CHARACTER_REGISTRY[id] || seen.has(id)) return false;
    if (enforceOwned && ownedSet && !ownedSet.has(id)) return false;
    seen.add(id);
    result.push(id);
    return result.length === DECK_SIZE;
  };

  if (deck) {
    for (const id of deck) {
      if (tryAdd(id, true)) return result;
    }
  }

  for (const id of DEFAULT_DECK_IDS) {
    if (tryAdd(id, true)) return result;
  }

  if (ownedSet) {
    for (const id of ownedSet) {
      if (tryAdd(id, true)) return result;
    }
  }

  for (const id of DEFAULT_DECK_IDS) {
    if (tryAdd(id, false)) return result;
  }

  for (const id of Object.keys(CHARACTER_REGISTRY)) {
    if (tryAdd(id, false)) return result;
  }

  return result.slice(0, DECK_SIZE);
}

/** Computes the mean bronze coin cost across valid cards in a deck. */
export function getAverageDeckCost(deck: readonly string[]): number {
  let total = 0;
  let count = 0;
  for (const id of deck) {
    const def = CHARACTER_REGISTRY[id];
    if (def) {
      total += def.cost;
      count += 1;
    }
  }
  return count > 0 ? total / count : 0;
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/** Generates a random balanced DECK_SIZE deck from all registered characters. */
export function generateRandomDeck(rng: () => number = Math.random): string[] {
  const allIds = Object.keys(CHARACTER_REGISTRY);
  if (allIds.length <= DECK_SIZE) {
    return sanitizeDeck(shuffleWithRng(allIds, rng));
  }

  const hasAnyAntiAir = allIds.some((id) => {
    const def = CHARACTER_REGISTRY[id];
    const t = def?.targeting.targets;
    return (def?.stats.damage ?? 0) > 0 && (t === 'all' || t === 'air');
  });
  const hasAnyEarly = allIds.some((id) => (CHARACTER_REGISTRY[id]?.cost ?? 99) <= 4);

  let firstDraw: string[] | null = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const draw = shuffleWithRng(allIds, rng).slice(0, DECK_SIZE);
    if (!firstDraw) firstDraw = draw;

    const hasAntiAir =
      !hasAnyAntiAir ||
      draw.some((id) => {
        const def = CHARACTER_REGISTRY[id];
        const t = def?.targeting.targets;
        return (def?.stats.damage ?? 0) > 0 && (t === 'all' || t === 'air');
      });
    const hasEarly =
      !hasAnyEarly || draw.some((id) => (CHARACTER_REGISTRY[id]?.cost ?? 99) <= 4);
    const avgCost = getAverageDeckCost(draw);

    if (hasAntiAir && hasEarly && avgCost >= 3.0 && avgCost <= 5.5) {
      return sanitizeDeck(draw);
    }
  }

  return sanitizeDeck(firstDraw ?? undefined);
}

const GOD_META_DECKS: readonly (readonly string[])[] = [
  ['tagi', 'aleix', 'antonn', 'saasha'],
  ['tagi', 'drogon', 'aleix', 'saasha'],
  ['tagi', 'drogon', 'aleix', 'leoy'],
  ['tagi', 'drogon', 'leoy', 'saasha'],
  ['al', 'lantoin', 'tagi', 'saasha'],
];

const ANTI_AIR_IDS = new Set(['saasha', 'tagi', 'antonn', 'drogon', 'lantoin', 'elza']);

/** Generates a curated synergistic meta deck for God difficulty, or a balanced random deck otherwise. */
export function generateBotDeck(
  difficulty: BotDifficulty,
  opponentDeck?: readonly string[],
  rng: () => number = Math.random
): string[] {
  if (difficulty !== 'god') {
    return generateRandomDeck(rng);
  }

  let pool = GOD_META_DECKS.filter((deck) => isValidDeck(deck));
  if (opponentDeck?.includes('drogon')) {
    const strongAntiAir = pool.filter(
      (deck) => deck.filter((id) => ANTI_AIR_IDS.has(id)).length >= 2
    );
    if (strongAntiAir.length > 0) {
      pool = strongAntiAir;
    }
  }

  if (pool.length === 0) {
    return generateRandomDeck(rng);
  }

  const pick = pool[Math.floor(rng() * pool.length)]!;
  return sanitizeDeck(pick);
}

/** Splits a sanitized deck into HAND_SIZE active hand cards and the waiting queue. */
export function createStartingHandAndQueue(
  deck: readonly string[],
  shuffle = true
): { hand: string[]; queue: string[] } {
  const cards = shuffle ? shuffleWithRng(sanitizeDeck(deck), Math.random) : sanitizeDeck(deck);
  return {
    hand: cards.slice(0, HAND_SIZE),
    queue: cards.slice(HAND_SIZE),
  };
}

/** Replaces the played hand card in-place with the queued card and enqueues the played card. */
export function rotateHandOnPlay(
  player: Pick<PlayerState, 'hand' | 'queue'>,
  cardId: string
): boolean {
  const slotIndex = player.hand.indexOf(cardId);
  if (slotIndex === -1) return false;

  const next = player.queue.shift();
  if (next !== undefined) {
    player.hand[slotIndex] = next;
    player.queue.push(cardId);
  }
  return true;
}

/** Returns the next waiting card ID at the front of the queue, or null if empty. */
export function getNextCardId(player: Pick<PlayerState, 'queue'>): string | null {
  return player.queue[0] ?? null;
}
