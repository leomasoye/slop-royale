import { CHARACTER_REGISTRY } from './characters/registry.js';
import { SKIN_REGISTRY } from './skins/registry.js';
import { isValidDeck, sanitizeDeck } from './deck.js';
import type {
  DailyChestStatus,
  PlayerCardState,
  PlayerChestState,
  PlayerInventoryItem,
} from './progression/types.js';

export const DECK_SLOT_COUNT = 3;
export const DEFAULT_AVATAR_ID = 'leoy';
export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 20;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const DISPLAY_NAME_RE = /^[\p{L}\p{N} _'\-.]{2,20}$/u;
const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,19}$/;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export interface PlayerProfile {
  id: string;
  displayName: string;
  avatarId: string;
  isGuest: boolean;
  username: string | null;
  email: string | null;
  trophies: number;
  bestTrophies: number;
  leagueId: string;
  xp: number;
  level: number;
  royalGold: number;
  transcendentCrystals: number;
  cards: PlayerCardState[];
  inventory: PlayerInventoryItem[];
  dailyChest: DailyChestStatus;
  unopenedChests: PlayerChestState[];
  ownedSkinIds: string[];
  equippedSkins: Record<string, string>;
  decks: string[][];
  activeDeckIndex: number;
  createdAt: number;
  updatedAt: number;
}

export interface AuthMeResponse {
  authenticated: boolean;
  profile?: PlayerProfile;
}

export interface DeckSlotsPayload {
  decks: string[][];
  activeIndex: number;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/** Checks whether an avatarId maps to a registered character or skin portrait. */
export function isValidAvatarId(id: unknown): id is string {
  return typeof id === 'string' && Boolean(CHARACTER_REGISTRY[id] || SKIN_REGISTRY[id]);
}

/** Checks whether an avatarId maps to a registered character skin. */
export function isSkinAvatarId(id: string): boolean {
  return Boolean(SKIN_REGISTRY[id]);
}

/** Resolves portrait image, display name and fallback badge for a character or skin avatarId. */
export function resolveAvatarVisual(avatarId: string): {
  cardArt?: string;
  name: string;
  badge: string;
} {
  const skin = SKIN_REGISTRY[avatarId];
  if (skin) {
    const baseChar = CHARACTER_REGISTRY[skin.characterId];
    return {
      cardArt: skin.portraitAsset,
      name: skin.name,
      badge: baseChar?.visuals.placeholder.badge ?? 'SR',
    };
  }
  const char = CHARACTER_REGISTRY[avatarId] ?? CHARACTER_REGISTRY[DEFAULT_AVATAR_ID]!;
  return {
    cardArt: char.visuals.cardArt,
    name: char.name,
    badge: char.visuals.placeholder.badge,
  };
}

/** Validates and trims a player display name (2..20 safe characters). */
export function validateDisplayName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Le pseudo doit être une chaîne de caractères.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < DISPLAY_NAME_MIN || trimmed.length > DISPLAY_NAME_MAX) {
    return {
      ok: false,
      error: `Le pseudo doit contenir entre ${DISPLAY_NAME_MIN} et ${DISPLAY_NAME_MAX} caractères.`,
    };
  }
  if (!DISPLAY_NAME_RE.test(trimmed)) {
    return {
      ok: false,
      error: 'Le pseudo contient des caractères non autorisés.',
    };
  }
  return { ok: true, value: trimmed };
}

/** Validates an account username (3..20 alphanumeric, underscore or hyphen). */
export function validateUsername(
  raw: unknown
): ValidationResult<{ raw: string; lower: string }> {
  if (typeof raw !== 'string') {
    return { ok: false, error: "L'identifiant doit être une chaîne de caractères." };
  }
  const trimmed = raw.trim();
  if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) {
    return {
      ok: false,
      error: `L'identifiant doit contenir entre ${USERNAME_MIN} et ${USERNAME_MAX} caractères.`,
    };
  }
  if (!USERNAME_RE.test(trimmed)) {
    return {
      ok: false,
      error:
        "L'identifiant doit commencer par une lettre ou un chiffre (lettres, chiffres, _ ou - uniquement).",
    };
  }
  return {
    ok: true,
    value: {
      raw: trimmed,
      lower: trimmed.toLowerCase(),
    },
  };
}

/** Validates an optional email address (empty/null/undefined allowed). */
export function validateEmail(
  raw: unknown
): ValidationResult<{ raw: string | null; lower: string | null }> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: { raw: null, lower: null } };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: "L'adresse e-mail est invalide." };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: { raw: null, lower: null } };
  }
  if (trimmed.length > 120 || !EMAIL_RE.test(trimmed)) {
    return { ok: false, error: "Le format de l'adresse e-mail est invalide." };
  }
  return {
    ok: true,
    value: {
      raw: trimmed,
      lower: trimmed.toLowerCase(),
    },
  };
}

/** Validates a password length (8..128 characters). */
export function validatePassword(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Le mot de passe doit être une chaîne de caractères.' };
  }
  if (raw.length < PASSWORD_MIN || raw.length > PASSWORD_MAX) {
    return {
      ok: false,
      error: `Le mot de passe doit contenir entre ${PASSWORD_MIN} et ${PASSWORD_MAX} caractères.`,
    };
  }
  return { ok: true, value: raw };
}

/** Strictly validates all 3 deck slots and the active deck index. */
export function validateDeckSlotsPayload(
  decks: unknown,
  activeIndex: unknown,
  ownedCardIds?: ReadonlySet<string> | readonly string[]
): ValidationResult<DeckSlotsPayload> {
  if (!Array.isArray(decks) || decks.length !== DECK_SLOT_COUNT) {
    return {
      ok: false,
      error: `Exactement ${DECK_SLOT_COUNT} decks sont requis.`,
    };
  }
  if (
    typeof activeIndex !== 'number' ||
    !Number.isInteger(activeIndex) ||
    activeIndex < 0 ||
    activeIndex >= DECK_SLOT_COUNT
  ) {
    return {
      ok: false,
      error: "L'index du deck actif est invalide.",
    };
  }

  const normalizedDecks: string[][] = [];
  for (let i = 0; i < DECK_SLOT_COUNT; i++) {
    const slot = decks[i];
    if (!Array.isArray(slot) || slot.some((id) => typeof id !== 'string')) {
      return {
        ok: false,
        error: `Le deck ${i + 1} est invalide.`,
      };
    }
    if (!isValidDeck(slot)) {
      return {
        ok: false,
        error: `Le deck ${i + 1} doit contenir 4 champions uniques valides.`,
      };
    }
    if (ownedCardIds && !isValidDeck(slot, ownedCardIds)) {
      return {
        ok: false,
        error: `Le deck ${i + 1} contient une carte non débloquée.`,
      };
    }
    normalizedDecks.push([...slot]);
  }

  return {
    ok: true,
    value: {
      decks: normalizedDecks,
      activeIndex,
    },
  };
}

/** Tolerantly normalizes untrusted localStorage deck slots into 3 valid decks. */
export function sanitizeDeckSlots(
  decks: unknown,
  activeIndex: unknown,
  ownedCardIds?: ReadonlySet<string> | readonly string[]
): DeckSlotsPayload {
  const rawList = Array.isArray(decks) ? decks : [];
  const normalizedDecks = Array.from({ length: DECK_SLOT_COUNT }, (_, idx) => {
    const candidate = rawList[idx];
    const stringIds = Array.isArray(candidate)
      ? candidate.filter((item): item is string => typeof item === 'string')
      : undefined;
    return sanitizeDeck(stringIds, ownedCardIds);
  });

  const parsedIndex =
    typeof activeIndex === 'number' && Number.isInteger(activeIndex)
      ? activeIndex
      : 0;
  const clampedIndex = Math.max(0, Math.min(DECK_SLOT_COUNT - 1, parsedIndex));

  return {
    decks: normalizedDecks,
    activeIndex: clampedIndex,
  };
}
