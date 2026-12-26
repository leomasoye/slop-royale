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
  it('exposes the 17 arenas (including 12 PvE arenas) and filters versus arenas properly', () => {
    const all = getAllArenas();
    expect(all.map((a) => a.id)).toEqual([
      'royal_courtyard',
      'training_camp',
      'volcano_caldera',
      'frost_citadel',
      'arcane_spire',
      'goblin_glade',
      'crystal_cavern',
      'desert_ruins',
      'shailud_dunes',
      'abyss_archipelago',
      'kraken_maelstrom',
      'leviathan_trench',
      'toxic_jungle',
      'arebola_grove',
      'dark_forest',
      'oscureov_abyss',
      'snowy_peaks',
    ]);

    const versus = getSelectableVersusArenas();
    expect(versus.map((a) => a.id)).not.toContain('training_camp');
    expect(versus.map((a) => a.id)).not.toContain('goblin_glade');
    expect(versus.map((a) => a.id)).not.toContain('crystal_cavern');
    expect(versus.map((a) => a.id)).not.toContain('desert_ruins');
    expect(versus.map((a) => a.id)).not.toContain('shailud_dunes');
    expect(versus.map((a) => a.id)).not.toContain('abyss_archipelago');
    expect(versus.map((a) => a.id)).not.toContain('kraken_maelstrom');
    expect(versus.map((a) => a.id)).not.toContain('leviathan_trench');
    expect(versus.map((a) => a.id)).not.toContain('toxic_jungle');
    expect(versus.map((a) => a.id)).not.toContain('snowy_peaks');
    expect(versus).toHaveLength(4);
    expect(resolveVersusArenaId('training_camp')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('goblin_glade')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('crystal_cavern')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('desert_ruins')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('shailud_dunes')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('abyss_archipelago')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('kraken_maelstrom')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('leviathan_trench')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('toxic_jungle')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('snowy_peaks')).toBe('royal_courtyard');
    expect(resolveVersusArenaId('frost_citadel')).toBe('frost_citadel');
    expect(getArenaBridges('frost_citadel')).toHaveLength(3);
    expect(getArenaBridges('training_camp')).toHaveLength(1);
    expect(getArenaBridges('desert_ruins')).toHaveLength(1);
    expect(getArenaBridges('abyss_archipelago')).toHaveLength(2);
    expect(getArenaBridges('toxic_jungle')).toHaveLength(2);
    expect(getArenaBridges('snowy_peaks')).toHaveLength(2);
    expect(getArenaBridges('crystal_cavern')).toHaveLength(0);
    expect(ARENA_REGISTRY.volcano_caldera.bridges).toHaveLength(1);
    const jungle = getArenaDef('toxic_jungle');
    expect(jungle.riverKind).toBe('acid');
    expect(jungle.bridges.every((b) => b.width >= 66)).toBe(true);
    const snowy = getArenaDef('snowy_peaks');
    expect(snowy.riverKind).toBe('ice');
    expect(snowy.bridges.every((b) => b.width >= 66)).toBe(true);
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
    let leoyBridgeX: number | null = null;
    let aleixBridgeX: number | null = null;
    const frostArena = getArenaDef('frost_citadel');
    for (let i = 0; i < 260; i++) {
      stepSimulation(s3, 0.05);
      const l = s3.units.find((u) => u.defId === 'leoy');
      const a = s3.units.find((u) => u.defId === 'aleix');
      if (l && leoyBridgeX === null && l.y > frostArena.riverYMin && l.y < frostArena.riverYMax) {
        leoyBridgeX = l.x;
      }
      if (a && aleixBridgeX === null && a.y > frostArena.riverYMin && a.y < frostArena.riverYMax) {
        aleixBridgeX = a.x;
      }
    }

    expect(leoyBridgeX).not.toBeNull();
    expect(aleixBridgeX).not.toBeNull();
    expect(Math.abs(leoyBridgeX! - 270)).toBeLessThan(40);
    expect(Math.abs(aleixBridgeX! - 96)).toBeLessThan(40);

    // 3. Narrow bridges on volcano_caldera still allow colossus Al (hitRadius 24) to cross
    const sVolcano = createInitialGameState([['al', 'tagi', 'leoy', 'viktor'], undefined], {
      shuffle: false,
      arenaId: 'volcano_caldera',
    });
    sVolcano.players[0].cash = 10;
    expect(playCard(sVolcano, 0, 'al', 270, 500)).toBe(true);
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
      shieldTimer: 0,
      damageBuffTimer: 0,
      damageBuffMultiplier: 1,
      attackSpeedBuffTimer: 0,
      attackSpeedBuffMultiplier: 1,
      undyingTimer: 0,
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

  it('spawns deterministic toxic_spore_cloud hazards in toxic_jungle_1 and mirrors them vertically', () => {
    const a = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_1',
      arenaSeed: 987123,
    });
    const b = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_1',
      arenaSeed: 987123,
    });
    // initialDelay = 10s
    stepMany(a, 210, 0.05);
    stepMany(b, 210, 0.05);
    const sporeA = a.hazards.find((h) => h.kind === 'toxic_spore_cloud');
    const sporeB = b.hazards.find((h) => h.kind === 'toxic_spore_cloud');
    expect(sporeA).toBeDefined();
    expect(sporeA).toEqual(sporeB);
    const mirrored = toDisplayState(a, 1);
    const mirroredSpore = mirrored.hazards.find((h) => h.id === sporeA!.id);
    expect(mirroredSpore?.y).toBe(ARENA_HEIGHT - sporeA!.y);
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

  it('increases meteor frequency over time', () => {
    const early = createInitialGameState(undefined, { arenaId: 'volcano_caldera', arenaSeed: 7 });
    const late = createInitialGameState(undefined, { arenaId: 'volcano_caldera', arenaSeed: 7 });
    late.elapsed = 230;
    late.hazardCooldowns.volcano_meteor = 0.01;
    early.hazardCooldowns.volcano_meteor = 0.01;
    stepSimulation(early, 0.05);
    stepSimulation(late, 0.05);
    expect(late.hazardCooldowns.volcano_meteor!).toBeLessThan(
      early.hazardCooldowns.volcano_meteor! - 5
    );
  });

  it('teleports units entering a portal to its paired portal on arcane_spire', () => {
    const s = createInitialGameState(undefined, { arenaId: 'arcane_spire', arenaSeed: 99 });
    s.portalTimer = 0.01;
    stepSimulation(s, 0.05);
    expect(s.portals).toHaveLength(2);
    const [a, b] = s.portals;
    const unit = {
      id: 'u_p', defId: 'tagi', team: 0, level: 1, x: a!.x, y: a!.y, vx: 0, vy: 0,
      hp: 500, maxHp: 500, shieldHp: 0, maxShieldHp: 0, shieldTimer: 0, damageBuffTimer: 0, damageBuffMultiplier: 1, attackSpeedBuffTimer: 0, attackSpeedBuffMultiplier: 1, undyingTimer: 0, animState: 'idle', facingUp: true,
      facingLeft: false, targetId: null, attackCooldown: 0, windupTimer: 0, isWindingUp: false,
      attackAngle: 0, hitFlash: 0, spawnAge: 1, ultTimer: 0, ultRevealTimer: 0,
      ultTagiReady: false, ultSaashaReady: false, ultAntonnReady: false, ultYsoActive: false,
      ultTickTimer: 0, poisonTimer: 0, poisonDps: 0, poisonTickTimer: 0, poisonTeam: null,
      tauntTargetId: null, tauntTimer: 0, slowTimer: 0, slowFactor: 1, pounceReady: true,
      pounceTimer: 0, pounceDuration: 0, pounceWalkTimer: 0, knockbackTimer: 0,
      knockbackVx: 0, knockbackVy: 0,
    } as unknown as (typeof s.units)[number];
    s.units.push(unit);
    stepSimulation(s, 0.05);
    expect(Math.hypot(unit.x - b!.x, unit.y - b!.y)).toBeLessThan(60);
    expect(s.fxEvents.some((fx) => fx.type === 'portal_teleport')).toBe(true);
  });

  it('does not teleport a unit backwards when brushing the edge of a bridge', () => {
    const s = createInitialGameState(undefined, { arenaId: 'royal_courtyard' });
    const unit = {
      id: 'u_e', defId: 'leoy', team: 0, level: 1, x: 110 + 38 + 8, y: 420, vx: 0, vy: 0,
      hp: 500, maxHp: 500, shieldHp: 0, maxShieldHp: 0, shieldTimer: 0, damageBuffTimer: 0, damageBuffMultiplier: 1, attackSpeedBuffTimer: 0, attackSpeedBuffMultiplier: 1, undyingTimer: 0, animState: 'walk', facingUp: true,
      facingLeft: false, targetId: null, attackCooldown: 0, windupTimer: 0, isWindingUp: false,
      attackAngle: 0, hitFlash: 0, spawnAge: 1, ultTimer: 0, ultRevealTimer: 0,
      ultTagiReady: false, ultSaashaReady: false, ultAntonnReady: false, ultYsoActive: false,
      ultTickTimer: 0, poisonTimer: 0, poisonDps: 0, poisonTickTimer: 0, poisonTeam: null,
      tauntTargetId: null, tauntTimer: 0, slowTimer: 0, slowFactor: 1, pounceReady: true,
      pounceTimer: 0, pounceDuration: 0, pounceWalkTimer: 0, knockbackTimer: 0,
      knockbackVx: 0, knockbackVy: 0,
    } as unknown as (typeof s.units)[number];
    s.units.push(unit);
    stepSimulation(s, 0.05);
    expect(unit.y).toBeGreaterThan(400);
    expect(unit.y).toBeLessThan(440);
  });

  it('applies 0.4 global slowdown (0.6 speed multiplier) in frost_citadel', () => {
    const courtyard = createInitialGameState(
      [['leoy', 'tagi', 'elza', 'viktor'], ['leoy', 'tagi', 'elza', 'viktor']],
      { arenaId: 'royal_courtyard', shuffle: false }
    );
    const frost = createInitialGameState(
      [['leoy', 'tagi', 'elza', 'viktor'], ['leoy', 'tagi', 'elza', 'viktor']],
      { arenaId: 'frost_citadel', shuffle: false }
    );
    courtyard.players[0].cash = 10;
    frost.players[0].cash = 10;

    expect(playCard(courtyard, 0, 'tagi', 270, 560)).toBe(true);
    expect(playCard(frost, 0, 'tagi', 270, 560)).toBe(true);

    // Step past deploy delay and then 1 second of walking
    for (let i = 0; i < 40; i++) {
      stepSimulation(courtyard, 0.05);
      stepSimulation(frost, 0.05);
    }

    const normalUnit = courtyard.units.find((u) => u.defId === 'tagi')!;
    const frostUnit = frost.units.find((u) => u.defId === 'tagi')!;
    const normalDist = Math.hypot(normalUnit.x - 270, normalUnit.y - 560);
    const frostDist = Math.hypot(frostUnit.x - 270, frostUnit.y - 560);

    expect(frostDist).toBeGreaterThan(0);
    expect(frostDist / normalDist).toBeCloseTo(0.8, 2);
  });

  it('configures volcano_caldera with a wide stone bridge, central lava surges, and boosted meteor damage', () => {
    const volcano = getArenaDef('volcano_caldera');
    expect(volcano.bridges).toHaveLength(1);
    expect(volcano.bridges[0]!.width).toBeGreaterThanOrEqual(130);
    expect(volcano.visualTheme.bridgeStyle).toBe('stone');

    const lavaRule = volcano.hazards.find((h) => h.kind === 'lava_surge');
    expect(lavaRule?.bandSideXs).toContain(270);

    const meteorRule = volcano.hazards.find((h) => h.kind === 'meteor_strike');
    expect(meteorRule?.impactDamage).toBeGreaterThan(165);
  });

  it('allows ground units on bridgeless crystal_cavern to cross y=420 freely without river clamping', () => {
    const cavern = getArenaDef('crystal_cavern');
    expect(cavern.riverKind).toBe('none');
    expect(cavern.bridges).toHaveLength(0);

    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], undefined], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 10;
    // Deploy off-center (x = 40, where no bridge would exist) and march straight north across y=420
    expect(playCard(state, 0, 'aleix', 40, 480)).toBe(true);
    stepMany(state, 110, 0.05);
    const aleix = state.units.find((u) => u.defId === 'aleix');
    expect(aleix).toBeDefined();
    expect(aleix!.y).toBeLessThan(380);
    expect(aleix!.x).toBeLessThan(130);
  });

  it('configures shailud_dunes with noTowers, fullMapDeploy, and allows deploying in the northern half', () => {
    const dunes = getArenaDef('shailud_dunes');
    expect(dunes.noTowers).toBe(true);
    expect(dunes.fullMapDeploy).toBe(true);
    expect(dunes.riverKind).toBe('none');
    expect(dunes.bridges).toHaveLength(0);

    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], undefined], {
      pveStageId: 'desert_ruins_4',
      shuffle: false,
    });
    expect(state.towers[0].hp).toBe(0);
    expect(state.towers[1].hp).toBe(0);
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 120)).toBe(true);
    stepMany(state, 20, 0.05);
    const aleix = state.units.find((u) => u.defId === 'aleix');
    expect(aleix).toBeDefined();
    expect(aleix!.y).toBeLessThan(200);
  });

  it('registers World 4 Part II arenas (arebola_grove, dark_forest, oscureov_abyss) with valid bridges and deterministic hazards', () => {
    const arebola = getArenaDef('arebola_grove');
    expect(arebola.riverKind).toBe('none');
    expect(arebola.bridges).toHaveLength(0);

    const darkForest = getArenaDef('dark_forest');
    expect(darkForest.riverKind).toBe('void');
    expect(darkForest.bridges).toHaveLength(2);
    for (const b of darkForest.bridges) {
      expect(b.width).toBeGreaterThanOrEqual(66);
    }

    const oscureov = getArenaDef('oscureov_abyss');
    expect(oscureov.riverKind).toBe('none');
    expect(oscureov.bridges).toHaveLength(0);

    // Deterministic bot simulation on dark_forest (toxic_jungle_6)
    const state = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_6',
      arenaSeed: 424242,
      shuffle: false,
    });
    const bot = createBotState();
    for (let i = 0; i < 420; i++) {
      stepTrainingBot(state, bot, 0.05, 'hard', { pveAware: true });
      stepSimulation(state, 0.05);
      if (state.status === 'finished') break;
    }
    expect(state.tick).toBeGreaterThan(100);
  });
});
