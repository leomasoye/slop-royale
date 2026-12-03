import { describe, expect, it } from 'vitest';
import {
  DECK_SLOT_COUNT,
  DEFAULT_DECK_IDS,
  isValidAvatarId,
  sanitizeDeckSlots,
  validateDeckSlotsPayload,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../src/index.js';

describe('profile validators', () => {
  describe('isValidAvatarId', () => {
    it('accepts registered character ids and rejects unknown/non-string values', () => {
      expect(isValidAvatarId('leoy')).toBe(true);
      expect(isValidAvatarId('tagi')).toBe(true);
      expect(isValidAvatarId('unknown_hero')).toBe(false);
      expect(isValidAvatarId(42)).toBe(false);
      expect(isValidAvatarId(null)).toBe(false);
    });
  });

  describe('validateDisplayName', () => {
    it('trims valid display names including accents and spaces', () => {
      expect(validateDisplayName('  Roi Léoy  ')).toEqual({
        ok: true,
        value: 'Roi Léoy',
      });
    });

    it('rejects too short, too long, non-string, or unsafe characters', () => {
      expect(validateDisplayName('A').ok).toBe(false);
      expect(validateDisplayName('A'.repeat(21)).ok).toBe(false);
      expect(validateDisplayName('<script>').ok).toBe(false);
      expect(validateDisplayName(123).ok).toBe(false);
    });
  });

  describe('validateUsername', () => {
    it('normalizes username_lower while preserving original casing', () => {
      expect(validateUsername('  Sire_Tagi99  ')).toEqual({
        ok: true,
        value: { raw: 'Sire_Tagi99', lower: 'sire_tagi99' },
      });
    });

    it('rejects invalid formats and lengths', () => {
      expect(validateUsername('ab').ok).toBe(false);
      expect(validateUsername('-badstart').ok).toBe(false);
      expect(validateUsername('bad space').ok).toBe(false);
      expect(validateUsername('a'.repeat(21)).ok).toBe(false);
      expect(validateUsername(null).ok).toBe(false);
    });
  });

  describe('validateEmail', () => {
    it('treats empty, null, or undefined as optional null', () => {
      expect(validateEmail(undefined)).toEqual({ ok: true, value: { raw: null, lower: null } });
      expect(validateEmail(null)).toEqual({ ok: true, value: { raw: null, lower: null } });
      expect(validateEmail('   ')).toEqual({ ok: true, value: { raw: null, lower: null } });
    });

    it('validates and lowercases valid emails', () => {
      expect(validateEmail('  Chevalier@SlopRoyale.GG ')).toEqual({
        ok: true,
        value: { raw: 'Chevalier@SlopRoyale.GG', lower: 'chevalier@sloproyale.gg' },
      });
    });

    it('rejects malformed or non-string emails', () => {
      expect(validateEmail('not-an-email').ok).toBe(false);
      expect(validateEmail('a@b').ok).toBe(false);
      expect(validateEmail(999).ok).toBe(false);
    });
  });

  describe('validatePassword', () => {
    it('accepts 8..128 characters and rejects short/non-string passwords', () => {
      expect(validatePassword('secret12').ok).toBe(true);
      expect(validatePassword('1234567').ok).toBe(false);
      expect(validatePassword('x'.repeat(129)).ok).toBe(false);
      expect(validatePassword(12345678).ok).toBe(false);
    });
  });

  describe('validateDeckSlotsPayload & sanitizeDeckSlots', () => {
    const validDecks = [
      ['tagi', 'leoy', 'aleix', 'viktor'],
      ['drogon', 'saasha', 'antonn', 'al'],
      ['lantoin', 'elza', 'yso', 'tagi'],
    ];

    it('accepts 3 valid 4-card decks with valid activeIndex', () => {
      const res = validateDeckSlotsPayload(validDecks, 1);
      expect(res).toEqual({
        ok: true,
        value: { decks: validDecks, activeIndex: 1 },
      });
    });

    it('rejects wrong slot count, duplicate cards, or out-of-range activeIndex', () => {
      expect(validateDeckSlotsPayload([validDecks[0]], 0).ok).toBe(false);
      expect(
        validateDeckSlotsPayload(
          [['tagi', 'tagi', 'aleix', 'viktor'], validDecks[1], validDecks[2]],
          0
        ).ok
      ).toBe(false);
      expect(validateDeckSlotsPayload(validDecks, 3).ok).toBe(false);
      expect(validateDeckSlotsPayload(validDecks, -1).ok).toBe(false);
    });

    it('sanitizeDeckSlots recovers gracefully from untrusted localStorage data', () => {
      const sanitized = sanitizeDeckSlots([['unknown', 'drogon']], 99);
      expect(sanitized.decks).toHaveLength(DECK_SLOT_COUNT);
      expect(sanitized.decks[0]?.[0]).toBe('drogon');
      expect(sanitized.decks[1]).toEqual([...DEFAULT_DECK_IDS]);
      expect(sanitized.activeIndex).toBe(DECK_SLOT_COUNT - 1);
    });
  });
});
