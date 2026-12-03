import { DECK_SLOT_COUNT, DEFAULT_DECK_IDS, sanitizeDeck } from '@slop-royale/shared';

const STORAGE_KEY = 'slop_royale_decks_v1';

export interface DeckStore {
  activeIndex: number;
  decks: string[][];
}

export function createDefaultDeckStore(): DeckStore {
  return {
    activeIndex: 0,
    decks: Array.from({ length: DECK_SLOT_COUNT }, () => sanitizeDeck(DEFAULT_DECK_IDS)),
  };
}

/** Loads persisted deck slots from localStorage, normalizing invalid or missing entries. */
export function loadDeckStore(): DeckStore {
  if (typeof window === 'undefined') {
    return createDefaultDeckStore();
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultDeckStore();

    const parsed = JSON.parse(raw) as Partial<DeckStore>;
    const rawDecks = Array.isArray(parsed.decks) ? parsed.decks : [];
    const decks = Array.from({ length: DECK_SLOT_COUNT }, (_, idx) => {
      const candidate = rawDecks[idx];
      return sanitizeDeck(
        Array.isArray(candidate)
          ? candidate.filter((x): x is string => typeof x === 'string')
          : undefined
      );
    });

    const rawIndex =
      typeof parsed.activeIndex === 'number' && Number.isInteger(parsed.activeIndex)
        ? parsed.activeIndex
        : 0;
    const activeIndex = Math.max(0, Math.min(DECK_SLOT_COUNT - 1, rawIndex));

    return { activeIndex, decks };
  } catch {
    return createDefaultDeckStore();
  }
}

/** Persists sanitized deck slots and active slot index to localStorage. */
export function saveDeckStore(store: DeckStore): void {
  if (typeof window === 'undefined') return;

  try {
    const normalized: DeckStore = {
      activeIndex: Math.max(0, Math.min(DECK_SLOT_COUNT - 1, store.activeIndex)),
      decks: Array.from({ length: DECK_SLOT_COUNT }, (_, idx) =>
        sanitizeDeck(store.decks[idx])
      ),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota/privacy failures
  }
}
