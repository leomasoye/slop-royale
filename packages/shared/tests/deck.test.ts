import { describe, expect, it } from 'vitest';
import {
  CHARACTER_REGISTRY,
  DECK_SIZE,
  DEFAULT_DECK_IDS,
  HAND_SIZE,
  createStartingHandAndQueue,
  rotateHandOnPlay,
  sanitizeDeck,
} from '../src/index.js';

describe('deck utilities', () => {
  describe('sanitizeDeck', () => {
    it('preserves a valid 4-card deck in order', () => {
      const input = ['drogon', 'saasha', 'antonn', 'elza'];
      expect(sanitizeDeck(input)).toEqual(input);
    });

    it('removes duplicates and invalid character IDs and pads with defaults', () => {
      const result = sanitizeDeck(['unknown_id', 'saasha', 'saasha', 'invalid']);
      expect(result).toHaveLength(DECK_SIZE);
      expect(result[0]).toBe('saasha');
      expect(new Set(result).size).toBe(DECK_SIZE);
      for (const id of result) {
        expect(CHARACTER_REGISTRY[id]).toBeDefined();
      }
    });

    it('falls back to DEFAULT_DECK_IDS when deck is undefined or empty', () => {
      expect(sanitizeDeck(undefined)).toEqual([...DEFAULT_DECK_IDS].slice(0, DECK_SIZE));
      expect(sanitizeDeck([])).toEqual([...DEFAULT_DECK_IDS].slice(0, DECK_SIZE));
    });

    it('truncates decks longer than DECK_SIZE', () => {
      const result = sanitizeDeck(['tagi', 'leoy', 'aleix', 'viktor', 'drogon', 'saasha']);
      expect(result).toHaveLength(DECK_SIZE);
      expect(result).toEqual(['tagi', 'leoy', 'aleix', 'viktor']);
    });
  });

  describe('rotateHandOnPlay', () => {
    it('replaces the played card in-place with the queued card and enqueues the played card', () => {
      const player = createStartingHandAndQueue(['tagi', 'leoy', 'aleix', 'viktor'], false);
      expect(player.hand).toEqual(['tagi', 'leoy', 'aleix']);
      expect(player.queue).toEqual(['viktor']);

      const rotated = rotateHandOnPlay(player, 'leoy');
      expect(rotated).toBe(true);
      expect(player.hand).toHaveLength(HAND_SIZE);
      expect(player.hand).toEqual(['tagi', 'viktor', 'aleix']);
      expect(player.queue).toEqual(['leoy']);
    });

    it('returns false without mutating when the card is not in hand', () => {
      const player = {
        hand: ['tagi', 'leoy', 'aleix'],
        queue: ['viktor'],
      };

      const rotated = rotateHandOnPlay(player, 'viktor');
      expect(rotated).toBe(false);
      expect(player.hand).toEqual(['tagi', 'leoy', 'aleix']);
      expect(player.queue).toEqual(['viktor']);
    });
  });
});
