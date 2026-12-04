import { describe, expect, it } from 'vitest';
import {
  ARENA_HEIGHT,
  ARENA_REGISTRY,
  DEPLOY_DELAY_SEC,
  createBotState,
  createInitialGameState,
  getAllArenas,
  getArenaBridges,
  getArenaDef,
  getSelectableVersusArenas,
  isPositionHazardousForCard,
  playCard,
  resolveVersusArenaId,
  stepSimulation,
  stepTrainingBot,
  toDisplayState,
} from '../src/index.js';

function stepMany(state: ReturnType<typeof createInitialGameState>, steps: number, dt = 0.05) {
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, dt);
  }
}

describe('arenas, multi-bridge pathfinding, hazards & adaptive bot', () => {
  it('exposes the 5 initial arenas and filters versus arenas properly', () => {
    const all = getAllArenas();
    expect(all.map((a) => a.id)).toEqual([
      'royal_courtyard',
      'training_camp',
      'volcano_caldera',
      'frost_citadel',
      'arcane_spire',
    ]);

    const versus = getSelectableVersusArenas();
    expect(versus.map((a) => a.id)).not.toContain('training_camp');
    expect(versus).toHaveLength(4);
    expect(resolveVersusArenaId('training_camp')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('frost_citadel')).toBe('frost_citadel');
    expect(getArenaBridges('frost_citadel')).toHaveLength(3);
    expect(getArenaBridges('training_camp')).toHaveLength(1);
    expect(ARENA_REGISTRY.volcano_caldera.bridges).toHaveLength(2);
  });

  it('routes ground units across 1, 2, and 3 bridges including colossus units on narrow bridges', () => {
    // 1. 1-bridge training_camp
    const s1 = createInitialGameState([['al', 'tagi', 'leoy', 'viktor'], undefined], {
      shuffle: false,
      arenaId: 'training_camp',
    });
    s1.players[0].cash = 10;
    expect(playCard(s1, 0, 'leoy', 120, 540)).toBe(true);
    stepMany(s1, 140, 0.05);
    const leoy1 = s1.units.find((u) => u.defId === 'leoy');
    expect(leoy1).toBeDefined();
    expect(leoy1!.y).toBeLessThan(getArenaDef('training_camp').riverYMin);

    // 2. 3-bridge frost_citadel: center unit crosses center bridge (x=270), left unit crosses left bridge (x=96)
    const s3 = createInitialGameState(
      [
        ['leoy', 'aleix', 'tagi', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      { shuffle: false, arenaId: 'frost_citadel' }
    );
    s3.players[0].cash = 10;
    expect(playCard(s3, 0, 'leoy', 270, 500)).toBe(true);
    s3.players[0].cash = 10;
    expect(playCard(s3, 0, 'aleix', 96, 500)).toBe(true);
    stepMany(s3, Math.ceil(DEPLOY_DELAY_SEC / 0.05) + 75, 0.05);

    const centerLeoy = s3.units.find((u) => u.defId === 'leoy');
    const leftAleix = s3.units.find((u) => u.defId === 'aleix');
    expect(centerLeoy).toBeDefined();
    expect(leftAleix).toBeDefined();
    expect(Math.abs(centerLeoy!.x - 270)).toBeLessThan(28);
    expect(Math.abs(leftAleix!.x - 96)).toBeLessThan(28);
    expect(centerLeoy!.y).toBeLessThan(getArenaDef('frost_citadel').riverYMin);
    expect(leftAleix!.y).toBeLessThan(getArenaDef('frost_citadel').riverYMin);

    // 3. Narrow bridges on volcano_caldera still allow colossus Al (hitRadius 24) to cross
    const sVolcano = createInitialGameState([['al', 'tagi', 'leoy', 'viktor'], undefined], {
      shuffle: false,
      arenaId: 'volcano_caldera',
    });
    sVolcano.players[0].cash = 10;
    expect(playCard(sVolcano, 0, 'al', 145, 500)).toBe(true);
    stepMany(sVolcano, 150, 0.05);
    const al = sVolcano.units.find((u) => u.defId === 'al');
    expect(al).toBeDefined();
    expect(al!.y).toBeLessThan(getArenaDef('volcano_caldera').riverYMin);
  });

  it('produces deterministic hazard spawns, telegraph -> active -> expired lifecycle, and damage/slow', () => {
    const a = createInitialGameState(undefined, {
      shuffle: false,
      arenaId: 'volcano_caldera',
      arenaSeed: 123456789,
    });
    const b = createInitialGameState(undefined, {
      shuffle: false,
      arenaId: 'volcano_caldera',
      arenaSeed: 123456789,
    });

    // Step 8.2s so volcano_meteor (initialDelay 8s) enters telegraph
    stepMany(a, 165, 0.05);
    stepMany(b, 165, 0.05);

    expect(a.hazards).toHaveLength(1);
    expect(a.hazards[0]!.phase).toBe('telegraph');
    expect(a.hazards[0]).toEqual(b.hazards[0]);

    // Step 2.0s more so meteor transitions telegraph (1.8s) -> active and emits hazard_impact
    stepMany(a, 40, 0.05);
    expect(a.fxEvents.some((fx) => fx.type === 'hazard_impact')).toBe(true);
    // Let's verify exact transition on frost_citadel with slow & damage
    const frost = createInitialGameState(
      [
        ['leoy', 'tagi', 'aleix', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      { shuffle: false, arenaId: 'frost_citadel', arenaSeed: 98765 }
    );
    frost.players[0].cash = 10;
    // Fast-forward just before frost_storm triggers
    stepMany(frost, 199, 0.05); // 9.95s
    expect(frost.hazards).toHaveLength(0);
    stepSimulation(frost, 0.1); // 10.05s -> telegraph spawns
    expect(frost.hazards).toHaveLength(1);
    const storm = frost.hazards[0]!;
    expect(storm.phase).toBe('telegraph');

    // Place a unit directly inside the telegraphed storm
    const deployY = Math.max(465, storm.y);
    frost.units.push({
      id: 'u_test_storm',
      defId: 'al',
      team: 0,
      level: 1,
      x: storm.x,
      y: deployY,
      vx: 0,
      vy: 0,
      hp: 2000,
      maxHp: 2000,
      shieldHp: 0,
      maxShieldHp: 0,
      animState: 'idle',
      facingUp: true,
      facingLeft: false,
      targetId: null,
      attackCooldown: 0,
      windupTimer: 0,
      isWindingUp: false,
      attackAngle: -Math.PI / 2,
      hitFlash: 0,
      spawnAge: 1,
      ultTimer: 0,
      ultRevealTimer: 0,
      ultTagiReady: false,
      ultSaashaReady: false,
      ultAntonnReady: false,
      ultYsoActive: false,
      ultTickTimer: 0,
      poisonTimer: 0,
      poisonDps: 0,
      poisonTickTimer: 0,
      poisonTeam: null,
      tauntTargetId: null,
      tauntTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      pounceReady: true,
      pounceTimer: 0,
      pounceDuration: 0,
      pounceWalkTimer: 0,
      knockbackTimer: 0,
      knockbackVx: 0,
      knockbackVy: 0,
    });
    // Keep unit inside storm center while telegraph completes (1.8s)
    storm.y = deployY;
    stepMany(frost, 42, 0.05); // 2.1s -> active
    expect(frost.hazards.some((h) => h.phase === 'active')).toBe(true);
    const unitAfter = frost.units.find((u) => u.id === 'u_test_storm');
    expect(unitAfter).toBeDefined();
    expect(unitAfter!.hp).toBeLessThan(2000);
    expect(unitAfter!.slowTimer).toBeGreaterThan(0);

    // Finish active duration (5.0s)
    stepMany(frost, 105, 0.05);
    expect(frost.hazards.some((h) => h.id === storm.id)).toBe(false);
  });

  it('mirrors hazards vertically in toDisplayState for viewerTeam 1', () => {
    const state = createInitialGameState(undefined, {
      shuffle: false,
      arenaId: 'volcano_caldera',
    });
    state.hazards.push({
      id: 'haz_1',
      ruleId: 'volcano_meteor',
      kind: 'meteor_strike',
      shape: 'circle',
      phase: 'telegraph',
      x: 200,
      y: 260,
      radius: 66,
      width: 0,
      height: 0,
      remaining: 1.5,
      duration: 1.8,
      tickTimer: 0,
      impactApplied: false,
    });

    const display = toDisplayState(state, 1);
    expect(display.hazards).toHaveLength(1);
    expect(display.hazards[0]!.x).toBe(200);
    expect(display.hazards[0]!.y).toBe(ARENA_HEIGHT - 260);
  });

  it('runs bot cleanly across all 5 arenas and avoids deploying inside hazards', () => {
    for (const arena of getAllArenas()) {
      for (const difficulty of ['normal', 'god'] as const) {
        const state = createInitialGameState(undefined, {
          shuffle: false,
          arenaId: arena.id,
          arenaSeed: 4242,
        });
        const bot = createBotState();
        for (let i = 0; i < 400; i++) {
          stepTrainingBot(state, bot, 0.05, difficulty);
          stepSimulation(state, 0.05);
          if (state.status === 'finished') break;
        }
        expect(state.tick).toBeGreaterThan(0);
      }
    }

    // Explicit hazard avoidance check
    const hazState = createInitialGameState(
      [undefined, ['leoy', 'tagi', 'aleix', 'viktor']],
      { shuffle: false, arenaId: 'volcano_caldera' }
    );
    hazState.hazards.push({
      id: 'haz_block',
      ruleId: 'volcano_meteor',
      kind: 'meteor_strike',
      shape: 'circle',
      phase: 'telegraph',
      x: 145,
      y: 265,
      radius: 70,
      width: 0,
      height: 0,
      remaining: 1.2,
      duration: 1.8,
      tickTimer: 0,
      impactApplied: false,
    });
    expect(isPositionHazardousForCard(hazState, 'leoy', 145, 265)).toBe(true);
    expect(isPositionHazardousForCard(hazState, 'leoy', 395, 265)).toBe(false);
  });
});
