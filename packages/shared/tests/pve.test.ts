import { describe, expect, it } from 'vitest';
import {
  PVE_STAGES,
  computePveStars,
  createInitialGameState,
  getCharacterDef,
  getPveStageDef,
  isPveStageUnlocked,
  isUnitFadingOut,
  playCard,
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
    expect(state.towers[0].range).toBe(0);
    expect(state.towers[0].damage).toBe(0);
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

  it('waits 5s between waves after clearing enemies and fades out allied troops past the bridge in wave_defense', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_1',
    });

    // Advance until Wave 1 finishes spawning and clear all enemies
    for (let i = 0; i < 160; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.pveState?.currentWave).toBe(1);
    for (const u of state.units) {
      if (u.team === 1) u.hp = 0;
    }
    stepSimulation(state, 0.05);

    // Inter-wave pause should now be active (~5s)
    expect(state.pveState?.nextWaveCountdown).toBeGreaterThan(4.5);
    expect(state.pveState?.currentWave).toBe(1);

    // Deploy an allied troop and place it just past the north end of the bridge
    state.players[0].cash = 10;
    const cardId = state.players[0].hand[0]!;
    expect(playCard(state, 0, cardId, 118, 490)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const ally = state.units.find((u) => u.team === 0);
    expect(ally).toBeDefined();
    ally!.y = 370; // past riverYMin (390) - 16 = 374
    stepSimulation(state, 0.05);
    expect(isUnitFadingOut(ally!)).toBe(true);
    expect(ally!.fadeOutTimer).toBeGreaterThan(0);

    // Advance 1s: ally fades out completely without emitting a death FX
    const deathCountBefore = state.fxEvents.filter((fx) => fx.type === 'death').length;
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.some((u) => u.id === ally!.id)).toBe(false);
    const deathCountAfter = state.fxEvents.filter((fx) => fx.type === 'death').length;
    expect(deathCountAfter).toBe(deathCountBefore);

    // Advance remaining inter-wave pause until Wave 2 triggers
    for (let i = 0; i < 80; i++) {
      stepSimulation(state, 0.05);
      if (state.pveState?.currentWave === 2) break;
    }
    expect(state.pveState?.currentWave).toBe(2);
  });

  it('does not fade out allied troops crossing the bridge in boss_raid', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_5',
    });
    state.players[0].cash = 10;
    const cardId = state.players[0].hand[0]!;
    expect(playCard(state, 0, cardId, 118, 490)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const ally = state.units.find((u) => u.team === 0)!;
    ally.y = 360;
    stepSimulation(state, 0.05);
    expect(isUnitFadingOut(ally)).toBe(false);
  });

  it('allows Boss Grog to target air units like Drogon and fire boss_spike projectiles at range', () => {
    const state = createInitialGameState([['drogon', 'tagi', 'leoy', 'aleix'], []], {
      pveStageId: 'goblin_glade_5',
      shuffle: false,
    });
    const boss = state.units.find((u) => u.isBoss)!;
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'drogon', boss.x, 480)).toBe(true);
    for (let i = 0; i < 25; i++) {
      stepSimulation(state, 0.05);
    }
    const drogon = state.units.find((u) => u.defId === 'drogon');
    expect(drogon).toBeDefined();
    drogon!.y = boss.y + 110;
    const initialDrogonHp = drogon!.hp;

    let sawSpike = false;
    for (let i = 0; i < 60; i++) {
      stepSimulation(state, 0.05);
      if (state.projectiles.some((p) => p.style === 'boss_spike')) {
        sawSpike = true;
      }
    }
    expect(sawSpike).toBe(true);
    expect(drogon!.hp).toBeLessThan(initialDrogonHp);
  });

  it('scales Boss Grog in Phase 3 with 3 simultaneous spikes and periodic minion spawns every 3s', () => {
    const state = createInitialGameState([['drogon', 'tagi', 'leoy', 'aleix'], []], {
      pveStageId: 'goblin_glade_5',
      shuffle: false,
    });
    const boss = state.units.find((u) => u.isBoss)!;
    // Push Boss directly into Phase 3
    boss.hp = Math.floor(boss.maxHp * 0.25);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(3);

    // Clear initial phase-3 burst minions so we can verify periodic 3s spawns
    state.units = state.units.filter((u) => u.isBoss);
    for (let i = 0; i < 65; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.filter((u) => u.team === 1 && !u.isBoss).length).toBeGreaterThanOrEqual(2);

    // Deploy Drogon and check that Phase 3 fires 3 boss_spike projectiles in a volley
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'drogon', boss.x, 480)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const drogon = state.units.find((u) => u.defId === 'drogon')!;
    drogon.y = boss.y + 130;
    let maxSpikesAtOnce = 0;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
      const count = state.projectiles.filter((p) => p.style === 'boss_spike').length;
      if (count > maxSpikesAtOnce) maxSpikesAtOnce = count;
    }
    expect(maxSpikesAtOnce).toBeGreaterThanOrEqual(3);
  });
});
