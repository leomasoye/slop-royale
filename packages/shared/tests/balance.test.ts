import { describe, expect, it } from 'vitest';
import {
  CHARACTER_REGISTRY,
  activateUltimate,
  buildDeckPool,
  canActivateUltimate,
  computeStaticBreakpoints,
  createInitialGameState,
  enumerateAllDecks,
  isViablePvpDeck,
  playCard,
  runBalanceSimulation,
  simulateHeadToHead,
  simulateVersusMatch,
  stepSimulation,
  stepTrainingBot,
  createBotState,
  createSeededRng,
} from '../src/index.js';

describe('Balance simulator & bot PvP fairness', () => {
  it('enumerates all C(N, 4) decks and filters viable PvP decks cleanly', () => {
    const allDecks = enumerateAllDecks();
    const n = Object.keys(CHARACTER_REGISTRY).length;
    const expectedCombos = (n * (n - 1) * (n - 2) * (n - 3)) / 24;
    expect(allDecks).toHaveLength(expectedCombos);

    const viable = buildDeckPool('viable');
    expect(viable.length).toBeGreaterThan(200);
    expect(viable.length).toBeLessThan(allDecks.length);

    for (const deck of viable) {
      expect(isViablePvpDeck(deck)).toBe(true);
      // Must have at least one offensive anti-air (not Eeve alone)
      const hasOffensiveAntiAir = deck.some((id) => {
        const def = CHARACTER_REGISTRY[id]!;
        return (
          def.stats.damage > 0 &&
          def.behaviors?.canAttackEnemies !== false &&
          (def.targeting.targets === 'all' || def.targeting.targets === 'air')
        );
      });
      expect(hasOffensiveAntiAir).toBe(true);
    }

    // Eeve alone as "air" unit is not an offensive anti-air
    expect(isViablePvpDeck(['eeve', 'aleix', 'leoy', 'viktor'])).toBe(false);
  });

  it('runs deterministic versus matches and symmetric head-to-head series', () => {
    const deckA = ['tagi', 'aleix', 'saasha', 'leoy'];
    const deckB = ['drogon', 'al', 'antonn', 'elza'];

    const m1 = simulateVersusMatch(deckA, deckB, { seed: 12345, difficulty: 'god' });
    const m2 = simulateVersusMatch(deckA, deckB, { seed: 12345, difficulty: 'god' });
    expect(m1.winner).toBe(m2.winner);
    expect(m1.durationSec).toBe(m2.durationSec);
    expect(m1.towerHp).toEqual(m2.towerHp);

    const mirrorH2H = simulateHeadToHead(deckA, deckA, 3, {
      difficulty: 'god',
      baseSeed: 999,
    });
    expect(mirrorH2H.matches).toBe(6);
    expect(mirrorH2H.deckAWinRate).toBe(50);
  });

  it('allows god bot to activate Pauwl ultimate when in range', () => {
    const state = createInitialGameState(
      [
        ['aleix', 'tagi', 'leoy', 'viktor'],
        ['pauwl', 'tagi', 'leoy', 'viktor'],
      ],
      { shuffle: false, normalizeLevels: true }
    );
    state.players[1].cash = 10;
    state.players[0].cash = 10;
    expect(playCard(state, 1, 'pauwl', 270, 320)).toBe(true);
    expect(playCard(state, 0, 'aleix', 270, 480)).toBe(true);

    // Advance past deploy delay
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }

    state.players[1].ultimateCharges.pauwl = 100;
    expect(canActivateUltimate(state, 1, 'pauwl')).toBe(true);

    const bot = createBotState(createSeededRng(77));
    bot.decisionTimer = 0;
    stepTrainingBot(state, bot, 0.05, 'god');

    expect(state.players[1].stats.ultimatesUsed).toBeGreaterThanOrEqual(1);
    expect(state.players[1].ultimateCharges.pauwl).toBe(0);
  });

  it('produces finite balance metrics, pair synergies, and static breakpoints for all cards', () => {
    const report = runBalanceSimulation({
      pairs: 20,
      seed: 42,
      difficulty: 'god',
      arenas: ['royal_courtyard'],
    });

    const cardCount = Object.keys(CHARACTER_REGISTRY).length;
    expect(report.totalPairs).toBe(20);
    expect(report.totalMatches).toBe(40);
    expect(report.cards).toHaveLength(cardCount);
    expect(report.synergies).toHaveLength((cardCount * (cardCount - 1)) / 2);

    for (const c of report.cards) {
      expect(Number.isFinite(c.winRate)).toBe(true);
      expect(Number.isFinite(c.valuePerBronze)).toBe(true);
      expect(Number.isFinite(c.ci95)).toBe(true);
    }

    const breakpoints = computeStaticBreakpoints();
    expect(breakpoints).toHaveLength(Object.keys(CHARACTER_REGISTRY).length);
    for (const bp of breakpoints) {
      expect(Number.isFinite(bp.hp)).toBe(true);
      expect(bp.towerShotsToKill).toBeGreaterThanOrEqual(1);
    }
  });
});
