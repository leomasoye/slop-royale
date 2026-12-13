import { describe, expect, it } from 'vitest';
import {
  PLAYER_MAX_LEVEL,
  PVE_STAGES,
  computeStageStaticMetrics,
  evaluatePveStage,
  simulatePveMatch,
  simulatePveStageBatch,
} from '../src/index.js';

describe('Solo PvE bot simulator & evaluator', () => {
  it('runs a mirrored Team-0 PvE-aware God bot match cleanly with active card plays', () => {
    const res = simulatePveMatch('goblin_glade_1', {
      difficulty: 'god',
      seed: 0x1234_5678,
    });
    expect(typeof res.won).toBe('boolean');
    expect(res.stars).toBeGreaterThanOrEqual(0);
    expect(res.stars).toBeLessThanOrEqual(3);
    expect(res.cardsPlayed).toBeGreaterThan(0);
    expect(res.durationSec).toBeGreaterThan(0);
    expect(['none', 'tower_destroyed', 'timeout']).toContain(res.lossReason);
  });

  it('simulates all World 1 (goblin_glade) stages cleanly with the PvE-aware God bot', () => {
    const world1Stages = PVE_STAGES.filter((s) => s.chapterId === 'goblin_glade');
    expect(world1Stages).toHaveLength(5);

    for (const stage of world1Stages) {
      const summary = simulatePveStageBatch(stage.id, 10, {
        difficulty: 'god',
      });
      expect(summary.runs).toBe(10);
      expect(summary.avgCardsPlayed).toBeGreaterThan(5);
      expect(summary.winRate).toBeGreaterThan(0);
      expect(summary.winRate).toBeLessThanOrEqual(100);
    }
  });

  it('computes static pressure metrics for all 18 stages and evaluates a stage with Lv50/archetypes', () => {
    expect(PVE_STAGES).toHaveLength(18);
    for (const stage of PVE_STAGES) {
      const metrics = computeStageStaticMetrics(stage.id);
      expect(metrics.totalEnemyHp).toBeGreaterThan(0);
      expect(metrics.hpPerSec).toBeGreaterThan(0);
    }

    const evaluation = evaluatePveStage('goblin_glade_1', {
      sweepRunsPerLevel: 4,
      detailRunsPerArchetype: 1,
    });
    expect(evaluation.stageId).toBe('goblin_glade_1');
    expect(evaluation.sweepCurve).toHaveLength(PLAYER_MAX_LEVEL);
    expect(evaluation.difficultyScore).toBeGreaterThanOrEqual(0);
    expect(evaluation.difficultyScore).toBeLessThanOrEqual(100);
    expect(evaluation.archetypeWinRates.starter).toBeGreaterThanOrEqual(0);
    expect(evaluation.verdict).toBeTruthy();
  });
});
