import { describe, expect, it } from 'vitest';
import {
  PVE_STAGES,
  computePveStars,
  createInitialGameState,
  getCharacterDef,
  getPveStageDef,
  isPveStageUnlocked,
  sanitizeStateForViewer,
  stepSimulation,
  toDisplayState,
} from '../src/index.js';

describe('PvE campaign, wave defense & boss raid', () => {
  it('defines 5 ordered Goblin Glade stages with scaling rewards and sequential unlock', () => {
    expect(PVE_STAGES).toHaveLength(5);
    expect(PVE_STAGES.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    expect(PVE_STAGES[4]?.kind).toBe('boss_raid');

    for (let i = 1; i < PVE_STAGES.length; i++) {
      const prev = PVE_STAGES[i - 1]!;
      const cur = PVE_STAGES[i]!;
      expect(cur.firstClearRewards.royalGold).toBeGreaterThan(
        prev.firstClearRewards.royalGold
      );
      expect(cur.firstClearRewards.transcendentCrystals).toBeGreaterThan(
        prev.firstClearRewards.transcendentCrystals
      );
      expect(cur.repeatRewards.royalGold).toBeGreaterThan(
        prev.repeatRewards.royalGold
      );
    }

    const cleared = new Set<string>();
    expect(isPveStageUnlocked('goblin_glade_1', cleared)).toBe(true);
    expect(isPveStageUnlocked('goblin_glade_2', cleared)).toBe(false);
    cleared.add('goblin_glade_1');
    expect(isPveStageUnlocked('goblin_glade_2', cleared)).toBe(true);
    expect(isPveStageUnlocked('goblin_glade_5', cleared)).toBe(false);
  });

  it('spawns waves in wave_defense and finishes with victory when all goblins are defeated', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_1',
    });

    expect(state.arenaId).toBe('goblin_glade');
    expect(state.pveState?.kind).toBe('wave_defense');
    expect(state.pveState?.totalWaves).toBe(3);
    expect(state.towers[1].hp).toBe(0);

    // Advance 4.5s to trigger Wave 1
    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.pveState?.currentWave).toBe(1);
    expect(state.units.some((u) => u.team === 1)).toBe(true);

    // Simulate clearing all remaining waves
    for (let step = 0; step < 1200; step++) {
      for (const u of state.units) {
        if (u.team === 1) u.hp = 0;
      }
      stepSimulation(state, 0.05);
      if (state.status === 'finished') break;
    }

    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.pveState?.allWavesSpawned).toBe(true);
  });

  it('triggers defeat in wave_defense if player tower falls', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_1',
    });
    state.towers[0].hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(1);
  });

  it('runs boss_raid with phase transitions at 66% and 33%, boss_slam hazards, knockback resistance, and timer win/loss', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_5',
    });

    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.timeRemaining).toBe(120);
    const boss = state.units.find((u) => u.isBoss);
    expect(boss).toBeDefined();
    expect(boss?.defId).toBe('goblin_boss');
    expect(getCharacterDef('goblin_boss').name).toContain('Grog');

    // Knockback resistance check
    const startY = boss!.y;
    boss!.knockbackTimer = 0.5;
    boss!.knockbackVx = 0;
    boss!.knockbackVy = -200;
    stepSimulation(state, 0.05);
    expect(Math.abs(boss!.y - startY)).toBeLessThan(6);

    // Trigger Phase 2 (<= 66% HP)
    boss!.hp = Math.floor(boss!.maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);
    expect(state.units.filter((u) => u.team === 1 && !u.isBoss).length).toBeGreaterThan(0);

    // Trigger Phase 3 (<= 33% HP)
    boss!.hp = Math.floor(boss!.maxHp * 0.3);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(3);

    // Advance until boss_slam hazard spawns
    for (let i = 0; i < 80; i++) {
      stepSimulation(state, 0.05);
      if (state.hazards.some((h) => h.kind === 'boss_slam')) break;
    }
    expect(state.hazards.some((h) => h.kind === 'boss_slam')).toBe(true);

    // Defeat Boss -> victory
    boss!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);

    const stage5 = getPveStageDef('goblin_glade_5')!;
    expect(computePveStars(stage5, state)).toBe(3);

    // Timeout loss check on fresh boss state
    const timeoutState = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_5',
    });
    timeoutState.timeRemaining = 0.02;
    stepSimulation(timeoutState, 0.05);
    expect(timeoutState.status).toBe('finished');
    expect(timeoutState.winner).toBe(1);
  });

  it('preserves pveState across sanitizeStateForViewer and toDisplayState', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_5',
    });
    const sanitized = sanitizeStateForViewer(state, 0);
    const display = toDisplayState(sanitized, 0);
    expect(display.pveState?.stageId).toBe('goblin_glade_5');
    expect(display.pveState?.bossHp).toBeGreaterThan(0);
  });
});
