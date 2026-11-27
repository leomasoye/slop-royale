import { DECK_SIZE, HAND_SIZE } from './constants.js';
import { CHARACTER_REGISTRY, DEFAULT_DECK_IDS } from './characters/registry.js';
import type { PlayerState } from './engine/types.js';

/** Checks whether a deck has DECK_SIZE unique valid character IDs. */
export function isValidDeck(deck: readonly string[]): boolean {
  if (deck.length !== DECK_SIZE) return false;
  const seen = new Set<string>();
  for (const id of deck) {
    if (!CHARACTER_REGISTRY[id] || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** Normalizes any deck into DECK_SIZE unique valid character IDs. */
export function sanitizeDeck(deck?: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  if (deck) {
    for (const id of deck) {
      if (CHARACTER_REGISTRY[id] && !seen.has(id)) {
        seen.add(id);
        result.push(id);
        if (result.length === DECK_SIZE) return result;
      }
    }
  }

  for (const id of DEFAULT_DECK_IDS) {
    if (CHARACTER_REGISTRY[id] && !seen.has(id)) {
      seen.add(id);
      result.push(id);
      if (result.length === DECK_SIZE) return result;
    }
  }

  for (const id of Object.keys(CHARACTER_REGISTRY)) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
      if (result.length === DECK_SIZE) return result;
    }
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

/** Splits a sanitized deck into HAND_SIZE active hand cards and the waiting queue. */
export function createStartingHandAndQueue(
  deck: readonly string[],
  shuffle = true
): { hand: string[]; queue: string[] } {
  const cards = sanitizeDeck(deck);
  if (shuffle) {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = cards[i]!;
      cards[i] = cards[j]!;
      cards[j] = tmp;
    }
  }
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
