import { describe, expect, it } from 'vitest';
import {
  PVE_CHAPTERS,
  PVE_STAGES,
  computePveStars,
  createInitialGameState,
  getCharacterDef,
  getPveStageDef,
  isPveChapterUnlocked,
  isPveStageUnlocked,
  isUnitFadingOut,
  playCard,
  sanitizeStateForViewer,
  stepSimulation,
  toDisplayState,
} from '../src/index.js';

describe('PvE campaign, wave defense & boss raid', () => {
  it('defines 5 Goblin Glade stages and 7 Crystal Cavern stages with sequential unlock gated on World 1 completion', () => {
    expect(PVE_CHAPTERS).toHaveLength(2);
    expect(PVE_STAGES).toHaveLength(12);
    const world1 = PVE_STAGES.filter((s) => s.chapterId === 'goblin_glade');
    const world2 = PVE_STAGES.filter((s) => s.chapterId === 'crystal_cavern');
    expect(world1).toHaveLength(5);
    expect(world1.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    expect(world1[4]?.kind).toBe('boss_raid');
    expect(world2).toHaveLength(7);
    expect(world2.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(world2[1]?.kind).toBe('base_assault');
    expect(world2[3]?.kind).toBe('boss_raid');
    expect(world2[4]?.kind).toBe('base_assault');
    expect(world2[5]?.kind).toBe('wave_defense');
    expect(world2[6]?.kind).toBe('boss_raid');

    for (let i = 1; i < world2.length; i++) {
      const prev = world2[i - 1]!;
      const cur = world2[i]!;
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

    for (let i = 1; i < world1.length; i++) {
      const prev = world1[i - 1]!;
      const cur = world1[i]!;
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
    expect(isPveChapterUnlocked('goblin_glade', cleared)).toBe(true);
    expect(isPveChapterUnlocked('crystal_cavern', cleared)).toBe(false);
    expect(isPveStageUnlocked('goblin_glade_1', cleared)).toBe(true);
    expect(isPveStageUnlocked('goblin_glade_2', cleared)).toBe(false);
    expect(isPveStageUnlocked('crystal_cavern_1', cleared)).toBe(false);

    cleared.add('goblin_glade_1');
    expect(isPveStageUnlocked('goblin_glade_2', cleared)).toBe(true);
    expect(isPveStageUnlocked('goblin_glade_5', cleared)).toBe(false);
    expect(isPveStageUnlocked('crystal_cavern_1', cleared)).toBe(false);

    cleared.add('goblin_glade_5');
    expect(isPveChapterUnlocked('crystal_cavern', cleared)).toBe(true);
    expect(isPveStageUnlocked('crystal_cavern_1', cleared)).toBe(true);
    expect(isPveStageUnlocked('crystal_cavern_2', cleared)).toBe(false);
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
    expect(state.timeRemaining).toBe(150);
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

  it('scales Boss Grog in Phase 3 with 3 simultaneous spikes, paced minion spawns, and stable facing', () => {
    const state = createInitialGameState([['drogon', 'tagi', 'leoy', 'aleix'], []], {
      pveStageId: 'goblin_glade_5',
      shuffle: false,
    });
    const boss = state.units.find((u) => u.isBoss)!;
    // Trigger Phase 2 first and clear its spawns so we isolate Phase 3
    boss.hp = Math.floor(boss.maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);
    state.units = state.units.filter((u) => u.isBoss);

    // Push Boss into Phase 3
    boss.hp = Math.floor(boss.maxHp * 0.25);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(3);

    // Phase 3 burst spawns 4 goblins (1 brute + 3 scouts) and periodic spawns are paced (6.5s, 1 minion)
    const phase3Burst = state.units.filter((u) => u.team === 1 && !u.isBoss);
    expect(phase3Burst).toHaveLength(4);

    // Verify Grog does not oscillate facingLeft while surrounded by Phase 3 goblins
    let flips = 0;
    let lastFacing = boss.facingLeft;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
      if (boss.facingLeft !== lastFacing) {
        flips += 1;
        lastFacing = boss.facingLeft;
      }
    }
    expect(flips).toBeLessThanOrEqual(1);

    // Clear burst minions and verify periodic 6.5s spawn produces 1 minion
    state.units = state.units.filter((u) => u.isBoss);
    boss.bossMinionSpawnTimer = 6.5;
    for (let i = 0; i < 135; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.filter((u) => u.team === 1 && !u.isBoss).length).toBeGreaterThanOrEqual(1);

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

  it('runs Crystal Cavern level 1 (wave_defense) with tanky dwarves and no river', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_1',
    });
    expect(state.arenaId).toBe('crystal_cavern');
    expect(state.pveState?.kind).toBe('wave_defense');

    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.some((u) => u.defId === 'dwarf_warrior')).toBe(true);

    for (let step = 0; step < 1200; step++) {
      for (const u of state.units) {
        if (u.team === 1) u.hp = 0;
      }
      stepSimulation(state, 0.05);
      if (state.status === 'finished') break;
    }
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs Crystal Cavern level 2 (base_assault) with defending/counter-attacking dwarves and time-limited victory/defeat', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_2',
    });
    expect(state.pveState?.kind).toBe('base_assault');
    expect(state.towers[1].hp).toBe(4500);
    expect(state.towers[0].damage).toBeGreaterThan(0);
    expect(state.timeRemaining).toBe(120);

    // Advance 5s so initial dwarf garrison spawns
    for (let i = 0; i < 100; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.some((u) => u.team === 1 && u.defId === 'dwarf_warrior')).toBe(true);

    // Drop base HP below 65% -> triggers defense wave banner & reinforcements
    state.towers[1].hp = Math.floor(state.towers[1].maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhaseTriggered[0]).toBe(true);
    expect(state.pveState?.waveBannerTitle).toContain('GARNISON');

    // Destroy Dwarf Base -> victory
    state.towers[1].hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
    expect(computePveStars(getPveStageDef('crystal_cavern_2')!, state)).toBe(3);

    // Timeout -> defeat
    const timeoutState = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_2',
    });
    timeoutState.timeRemaining = 0.02;
    stepSimulation(timeoutState, 0.05);
    expect(timeoutState.status).toBe('finished');
    expect(timeoutState.winner).toBe(1);
  });

  it('splits Crystal Golem into 2 crystal_golem_mite units on death in Crystal Cavern level 3', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_3',
    });
    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
    }
    const golem = state.units.find((u) => u.defId === 'crystal_golem');
    expect(golem).toBeDefined();
    expect(golem!.maxHp).toBeGreaterThanOrEqual(3225);
    expect(getCharacterDef('crystal_golem_mite').stats.hp).toBeGreaterThanOrEqual(930);

    // Kill all non-golem enemies, then kill the golem and advance past all waves
    state.pveState!.nextWaveIndex = state.pveState!.totalWaves;
    state.pveState!.activeSpawnGroups = [];
    for (const u of state.units) {
      if (u.team === 1) u.hp = 0;
    }
    stepSimulation(state, 0.05);

    // Golem split should have spawned 2 crystal_golem_mite units, so match is NOT finished yet
    const mites = state.units.filter((u) => u.defId === 'crystal_golem_mite' && u.hp > 0);
    expect(mites).toHaveLength(2);
    expect(state.status).toBe('playing');

    // Kill the 2 mites -> now victory triggers
    for (const m of mites) m.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs Boss Tholkrim (crystal_cavern_4) with 2 phases, backline AoE ballista, enraged volley/damage, and scattered dwarves', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'crystal_cavern_4',
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(2);
    const boss = state.units.find((u) => u.isBoss)!;
    expect(boss.defId).toBe('dwarf_king');
    expect(boss.maxHp).toBe(10500);

    // Deploy a frontline tank (Aleix) and a backline ranged unit (Tagi)
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 520)).toBe(true);
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'tagi', 270, 680)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }

    const tagi = state.units.find((u) => u.defId === 'tagi')!;
    // Advance until ballista fires: it should target the backline troop (tagi) with splashRadius 36
    let ballistaShot = state.projectiles.find((p) => p.style === 'boss_ballista');
    for (let i = 0; i < 60 && !ballistaShot; i++) {
      stepSimulation(state, 0.05);
      ballistaShot = state.projectiles.find((p) => p.style === 'boss_ballista');
    }
    expect(ballistaShot).toBeDefined();
    expect(ballistaShot!.targetId).toBe(tagi.id);
    expect(ballistaShot!.splashRadius).toBe(36);

    // Drop Tholkrim to <= 50% HP -> Phase 2 (Enraged!)
    boss.hp = Math.floor(boss.maxHp * 0.45);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);
    expect(state.pveState?.waveBannerTitle).toContain('RAGE');
    const dwarves = state.units.filter((u) => u.team === 1 && !u.isBoss);
    expect(dwarves.length).toBeGreaterThanOrEqual(3);
    expect(dwarves.some((u) => u.defId === 'dwarf_berserker')).toBe(true);

    // In Phase 2, ballista fires 2 bolts in a volley
    state.projectiles = [];
    boss.bossSpikeCooldown = 0.01;
    stepSimulation(state, 0.05);
    const enragedBolts = state.projectiles.filter((p) => p.style === 'boss_ballista');
    expect(enragedBolts).toHaveLength(2);

    // Defeat Tholkrim -> victory
    boss.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs Crystal Cavern level 5 (base_assault) against Golem Citadel with golem garrison, defense waves, and 150s timer', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_5',
    });
    expect(state.pveState?.kind).toBe('base_assault');
    expect(state.pveState?.bossName).toBe('Citadelle des Golems');
    expect(state.towers[1].hp).toBe(6200);
    expect(state.timeRemaining).toBe(150);

    // Advance 4.5s -> initial golem mite garrison spawns
    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.units.some((u) => u.team === 1 && u.defId === 'crystal_golem_mite')).toBe(
      true
    );

    // Drop base HP below 65% -> triggers golem defense wave
    state.towers[1].hp = Math.floor(state.towers[1].maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhaseTriggered[0]).toBe(true);
    expect(state.pveState?.waveBannerTitle).toContain('CITADELLE');

    // Destroy Citadel -> victory
    state.towers[1].hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
    expect(computePveStars(getPveStageDef('crystal_cavern_5')!, state)).toBe(3);

    // Timeout -> defeat
    const timeoutState = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_5',
    });
    timeoutState.timeRemaining = 0.02;
    stepSimulation(timeoutState, 0.05);
    expect(timeoutState.status).toBe('finished');
    expect(timeoutState.winner).toBe(1);
  });

  it('runs Crystal Cavern level 6 with slow, tower-only explosive magma_golem', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'crystal_cavern_6',
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('wave_defense');
    expect(state.pveState?.totalWaves).toBe(4);

    // Advance until Wave 1 spawns magma_golem
    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
    }
    const magma = state.units.find((u) => u.defId === 'magma_golem');
    expect(magma).toBeDefined();
    const magmaDef = getCharacterDef('magma_golem');
    expect(magmaDef.stats.moveSpeed).toBe(20);
    expect(magmaDef.targeting.targets).toBe('buildings');

    // Place an allied Aleix directly in front of the magma golem -> magma_golem must still target tower_0
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', magma!.x, 520)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const aleix = state.units.find((u) => u.defId === 'aleix')!;
    magma!.x = aleix.x;
    magma!.y = aleix.y - 22;
    stepSimulation(state, 0.05);
    expect(magma!.targetId).toBe('tower_0');

    // Move magma_golem into attack range of tower_0 and let it wind up & self-destruct
    const towerHpBefore = state.towers[0].hp;
    const aleixHpBefore = aleix.hp;
    aleix.x = state.towers[0].x + 25;
    aleix.y = state.towers[0].y - 10;
    magma!.x = state.towers[0].x;
    magma!.y = state.towers[0].y - state.towers[0].radius - magmaDef.stats.hitRadius - 10;
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
      if (state.towers[0].hp < towerHpBefore) break;
    }
    expect(state.towers[0].hp).toBe(towerHpBefore - 480);
    expect(aleix.hp).toBe(aleixHpBefore - 220);
    expect(state.units.some((u) => u.id === magma!.id)).toBe(false);

    // A magma_golem killed far from the tower still explodes on nearby troops without hitting the tower
    const farMagmaState = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'crystal_cavern_6',
      shuffle: false,
    });
    for (let i = 0; i < 90; i++) {
      stepSimulation(farMagmaState, 0.05);
    }
    const farMagma = farMagmaState.units.find((u) => u.defId === 'magma_golem')!;
    farMagmaState.players[0].cash = 10;
    expect(playCard(farMagmaState, 0, 'aleix', farMagma.x, 500)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(farMagmaState, 0.05);
    }
    const farAleix = farMagmaState.units.find((u) => u.defId === 'aleix')!;
    farAleix.x = farMagma.x + 20;
    farAleix.y = farMagma.y;
    const farTowerHp = farMagmaState.towers[0].hp;
    const farAleixHp = farAleix.hp;
    farMagma.hp = 0;
    stepSimulation(farMagmaState, 0.05);
    expect(farAleix.hp).toBe(farAleixHp - 220);
    expect(farMagmaState.towers[0].hp).toBe(farTowerHp);
  });

  it('runs Boss Rockaror (crystal_cavern_7) with 20000 HP, 30% Phase 2, rock_rain only, and golemite drops every 10% (P1) / 5% (P2)', () => {
    const state = createInitialGameState([['drogon', 'aleix', 'tagi', 'leoy'], []], {
      pveStageId: 'crystal_cavern_7',
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(2);
    expect(state.timeRemaining).toBe(180);

    const boss = state.units.find((u) => u.isBoss)!;
    expect(boss.defId).toBe('rockaror');
    expect(boss.maxHp).toBe(20000);
    expect(state.pveState?.bossNextDropHpRatio).toBe(0.9);

    // Deploy Drogon (air) and Aleix (ground)
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'drogon', 270, 500)).toBe(true);
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 540)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const drogon = state.units.find((u) => u.defId === 'drogon')!;
    drogon.y = boss.y + 120;

    // Advance 6s: Rockaror must NEVER fire boss_spike or boss_ballista, and must spawn rock_rain hazards
    let sawRockRain = false;
    let sawBossRangedProj = false;
    for (let i = 0; i < 120; i++) {
      stepSimulation(state, 0.05);
      if (state.hazards.some((h) => h.kind === 'rock_rain')) sawRockRain = true;
      if (
        state.projectiles.some(
          (p) => p.style === 'boss_spike' || p.style === 'boss_ballista'
        )
      ) {
        sawBossRangedProj = true;
      }
    }
    expect(sawRockRain).toBe(true);
    expect(sawBossRangedProj).toBe(false);

    // Verify rock_rain hits air units (Drogon) and does NOT hurt enemy golemites
    const testRockState = createInitialGameState([['drogon', 'aleix', 'tagi', 'leoy'], []], {
      pveStageId: 'crystal_cavern_7',
      shuffle: false,
    });
    testRockState.players[0].cash = 10;
    expect(playCard(testRockState, 0, 'drogon', 270, 500)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(testRockState, 0.05);
    }
    const airDrogon = testRockState.units.find((u) => u.defId === 'drogon')!;
    const airHpBefore = airDrogon.hp;
    testRockState.hazards.push({
      id: 'haz_test_rock',
      ruleId: 'rock_rain_d140',
      kind: 'rock_rain',
      shape: 'circle',
      phase: 'telegraph',
      x: airDrogon.x,
      y: airDrogon.y,
      radius: 50,
      width: 100,
      height: 100,
      remaining: 0.04,
      duration: 1.6,
      tickTimer: 0,
      impactApplied: false,
    });
    stepSimulation(testRockState, 0.05);
    expect(airDrogon.hp).toBe(airHpBefore - 140);

    // Verify HP drop spawns: every 10% in Phase 1 (90% -> 40% = 6 triggers * 2 = 12 mites)
    const dropState = createInitialGameState(undefined, {
      pveStageId: 'crystal_cavern_7',
    });
    const dropBoss = dropState.units.find((u) => u.isBoss)!;
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.9);
    stepSimulation(dropState, 0.05);
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(2);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.8);

    // Drop down to 40% (triggers 80, 70, 60, 50, 40 = 5 more * 2 = 10 -> total 12)
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.4);
    stepSimulation(dropState, 0.05);
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(12);
    expect(dropState.pveState?.bossPhase).toBe(1);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.3);

    // Drop to 30% -> Phase 2 triggers + 30% drop spawns 2 mites, next threshold becomes 25% (5% step)
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.3);
    stepSimulation(dropState, 0.05);
    expect(dropState.pveState?.bossPhase).toBe(2);
    expect(dropState.pveState?.waveBannerTitle).toContain('PHASE 2');
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(14);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.25);

    // Drop to 25% -> spawns 2 more mites, next threshold becomes 20%
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.25);
    stepSimulation(dropState, 0.05);
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(16);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.2);

    // Defeat Rockaror -> victory
    dropBoss.hp = 0;
    stepSimulation(dropState, 0.05);
    expect(dropState.status).toBe('finished');
    expect(dropState.winner).toBe(0);
  });
});
