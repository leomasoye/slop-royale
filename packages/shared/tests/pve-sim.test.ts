import { describe, expect, it } from 'vitest';
import {
  PVE_STAGES,
  simulatePveMatch,
  simulatePveStageBatch,
} from '../src/index.js';

describe('Solo PvE bot simulator (God bot vs World 1)', () => {
  it('runs a mirrored Team-0 God bot match cleanly with active card plays', () => {
    const res = simulatePveMatch('goblin_glade_1', {
      difficulty: 'god',
      seed: 0x1234_5678,
    });
    expect(typeof res.won).toBe('boolean');
    expect(res.stars).toBeGreaterThanOrEqual(0);
    expect(res.stars).toBeLessThanOrEqual(3);
    expect(res.cardsPlayed).toBeGreaterThan(0);
    expect(res.durationSec).toBeGreaterThan(0);
  });

  it('simulates all World 1 (goblin_glade) stages cleanly with the God bot at recommended level', () => {
    const world1Stages = PVE_STAGES.filter((s) => s.chapterId === 'goblin_glade');
    expect(world1Stages).toHaveLength(5);

    for (const stage of world1Stages) {
      const summary = simulatePveStageBatch(stage.id, 5, {
        difficulty: 'god',
      });
      expect(summary.runs).toBe(5);
      expect(summary.avgCardsPlayed).toBeGreaterThan(5);
      expect(summary.winRate).toBeGreaterThanOrEqual(0);
      expect(summary.winRate).toBeLessThanOrEqual(100);
      if (stage.id === 'goblin_glade_5') {
        expect(summary.winRate).toBeGreaterThan(0);
      }
    }
  });
});
