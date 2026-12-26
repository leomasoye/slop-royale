import { describe, expect, it } from 'vitest';
import { dealDamageToUnit } from '../src/engine/combat.js';
import {
  PVE_CHAPTERS,
  PVE_STAGES,
  computePveStars,
  createInitialGameState,
  getCharacterDef,
  getPveChapterDef,
  getPveStageDef,
  isPveChapterCompleted,
  isPveChapterUnlocked,
  isPveStageUnlocked,
  isStaticUnit,
  isUnitFadingOut,
  isUnitStealthed,
  playCard,
  sanitizeStateForViewer,
  spawnPveUnit,
  stepSimulation,
  toDisplayState,
} from '../src/index.js';

describe('PvE campaign, wave defense & boss raid', () => {
  it('defines 10 chapters (including branching 3A/3B, 6A/6B, Final 7, and star-gated Bonus) and 43 stages unlocked cleanly', () => {
    expect(PVE_CHAPTERS).toHaveLength(10);
    expect(PVE_STAGES).toHaveLength(43);
    const world1 = PVE_STAGES.filter((s) => s.chapterId === 'goblin_glade');
    const world2 = PVE_STAGES.filter((s) => s.chapterId === 'crystal_cavern');
    const world3a = PVE_STAGES.filter((s) => s.chapterId === 'desert_ruins');
    const world3b = PVE_STAGES.filter((s) => s.chapterId === 'abyss_archipelago');
    const world4Stages = PVE_STAGES.filter((s) => s.chapterId === 'toxic_jungle');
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
    expect(world3a).toHaveLength(8);
    expect(world3a.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(world3a[0]?.kind).toBe('survival');
    expect(world3a[1]?.kind).toBe('double_relic');
    expect(world3a[2]?.kind).toBe('wave_defense');
    expect(world3a[3]?.kind).toBe('boss_raid');
    expect(world3a[4]?.kind).toBe('wave_defense');
    expect(world3a[5]?.kind).toBe('survival');
    expect(world3a[6]?.kind).toBe('base_assault');
    expect(world3a[7]?.kind).toBe('base_assault');

    for (let i = 1; i < world3a.length; i++) {
      const prev = world3a[i - 1]!;
      const cur = world3a[i]!;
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
    expect(world3b).toHaveLength(10);
    expect(world3b.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(world3b[0]?.kind).toBe('wave_defense');
    expect(world3b[1]?.kind).toBe('base_assault');
    expect(world3b[2]?.kind).toBe('wave_defense');
    expect(world3b[3]?.kind).toBe('survival');
    expect(world3b[4]?.kind).toBe('double_relic');
    expect(world3b[5]?.kind).toBe('boss_raid');
    expect(world3b[6]?.kind).toBe('base_assault');
    expect(world3b[7]?.kind).toBe('wave_defense');
    expect(world3b[8]?.kind).toBe('survival');
    expect(world3b[9]?.kind).toBe('boss_raid');

    for (let i = 1; i < world3b.length; i++) {
      const prev = world3b[i - 1]!;
      const cur = world3b[i]!;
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
    expect(isPveChapterUnlocked('desert_ruins', cleared)).toBe(false);
    expect(isPveChapterUnlocked('abyss_archipelago', cleared)).toBe(false);

    // Defeating Rockaror unlocks BOTH branching chapters simultaneously!
    cleared.add('crystal_cavern_7');
    expect(isPveChapterUnlocked('desert_ruins', cleared)).toBe(true);
    expect(isPveChapterUnlocked('abyss_archipelago', cleared)).toBe(true);
    expect(isPveStageUnlocked('desert_ruins_1', cleared)).toBe(true);
    expect(isPveStageUnlocked('desert_ruins_2', cleared)).toBe(false);
    expect(isPveStageUnlocked('abyss_archipelago_1', cleared)).toBe(true);
    expect(isPveStageUnlocked('abyss_archipelago_2', cleared)).toBe(false);

    // World 4 has its first 4 playable stages and World 5 remains upcoming
    const world4 = getPveChapterDef('toxic_jungle');
    const world5 = getPveChapterDef('snowy_peaks');
    expect(world4?.worldLabel).toBe('Monde 4');
    expect(world4?.title).toContain('Jungle Toxique');
    expect(world4?.comingSoon).toBeUndefined();
    expect(world4?.finalStageId).toBe('toxic_jungle_8');
    expect(world4Stages).toHaveLength(8);
    expect(world4Stages.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(world4Stages[1]?.kind).toBe('plant_hunt');
    expect(world4Stages[3]?.kind).toBe('plant_hunt');
    expect(world4Stages[4]?.kind).toBe('boss_raid');
    expect(world4Stages[6]?.kind).toBe('double_relic');
    expect(world4Stages[7]?.kind).toBe('boss_raid');
    for (let i = 1; i < world4Stages.length; i++) {
      const prev = world4Stages[i - 1]!;
      const cur = world4Stages[i]!;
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
    expect(world5?.worldLabel).toBe('Monde 5');
    expect(world5?.title).toContain('Sommets Enneigés');
    expect(world5?.comingSoon).toBeUndefined();
    expect(world5?.plannedStageCount).toBe(7);
    const world5Stages = PVE_STAGES.filter((s) => s.chapterId === 'snowy_peaks');
    expect(world5Stages).toHaveLength(5);
    expect(world5Stages.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < world5Stages.length; i++) {
      const prev = world5Stages[i - 1]!;
      const cur = world5Stages[i]!;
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

    // Upcoming branching World 6A/6B, Final World 7, and Bonus World
    const world6a = getPveChapterDef('ember_wastes');
    const world6b = getPveChapterDef('celestial_plains');
    const world7 = getPveChapterDef('stellar_universe');
    const bonusWorld = getPveChapterDef('astral_sanctum');
    expect(world6a?.worldLabel).toBe('Monde 6A');
    expect(world6b?.worldLabel).toBe('Monde 6B');
    expect(world7?.isFinalWorld).toBe(true);
    expect(world7?.unlockRequiresAllChapterIds).toEqual(['ember_wastes', 'celestial_plains']);
    expect(bonusWorld?.isBonus).toBe(true);
    expect(bonusWorld?.unlockRequiresStars).toBeNull();
    expect(isPveChapterUnlocked('ember_wastes', cleared)).toBe(false);
    expect(isPveChapterUnlocked('celestial_plains', cleared)).toBe(false);
    expect(isPveChapterUnlocked('stellar_universe', cleared)).toBe(false);
    expect(isPveChapterUnlocked('astral_sanctum', cleared, 999)).toBe(false);

    // Worlds 4 & 5 are initially locked; clearing desert_ruins_4 does not complete World 3A or unlock World 4
    expect(isPveChapterUnlocked('toxic_jungle', cleared)).toBe(false);
    expect(isPveChapterUnlocked('snowy_peaks', cleared)).toBe(false);
    cleared.add('desert_ruins_4');
    expect(isPveChapterCompleted('desert_ruins', cleared)).toBe(false);
    expect(isPveChapterUnlocked('toxic_jungle', cleared)).toBe(false);

    // Completing World 3A (desert_ruins_8) or World 3B (abyss_archipelago_10) unlocks World 4
    const cleared3a = new Set(cleared);
    cleared3a.add('desert_ruins_8');
    expect(isPveChapterCompleted('desert_ruins', cleared3a)).toBe(true);
    expect(isPveChapterUnlocked('toxic_jungle', cleared3a)).toBe(true);
    expect(isPveChapterUnlocked('snowy_peaks', cleared3a)).toBe(false);

    // Completing World 3B (abyss_archipelago_10) unlocks World 4, while World 5 remains locked
    cleared.add('abyss_archipelago_10');
    expect(isPveChapterCompleted('abyss_archipelago', cleared)).toBe(true);
    expect(isPveChapterUnlocked('toxic_jungle', cleared)).toBe(true);
    expect(isPveChapterUnlocked('snowy_peaks', cleared)).toBe(false);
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

    // Phase 3 burst spawns 5 goblins (1 brute + 4 scouts) and periodic spawns are paced (5.8s, 1 minion)
    const phase3Burst = state.units.filter((u) => u.team === 1 && !u.isBoss);
    expect(phase3Burst).toHaveLength(5);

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
    expect(state.towers[1].hp).toBe(4900);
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
    expect(boss.maxHp).toBe(9984);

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
    expect(state.towers[1].hp).toBe(6700);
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
    expect(state.pveState?.totalWaves).toBe(5);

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
    expect(state.towers[0].hp).toBe(towerHpBefore - 451);
    expect(aleix.hp).toBe(aleixHpBefore - 207);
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
    expect(farAleix.hp).toBe(farAleixHp - 207);
    expect(farMagmaState.towers[0].hp).toBe(farTowerHp);
  });

  it('runs Boss Rockaror (crystal_cavern_7) with 31500 HP, 30% Phase 2, rock_rain only, and golemite drops every 10% (P1) / 5% (P2)', () => {
    const state = createInitialGameState([['drogon', 'aleix', 'tagi', 'leoy'], []], {
      pveStageId: 'crystal_cavern_7',
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(2);
    expect(state.timeRemaining).toBe(180);

    const boss = state.units.find((u) => u.isBoss)!;
    expect(boss.defId).toBe('rockaror');
    expect(boss.maxHp).toBe(23310);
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

    // Drop to 30% -> Phase 2 triggers + 30% drop spawns 1 mite, next threshold becomes 25% (5% step)
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.3);
    stepSimulation(dropState, 0.05);
    expect(dropState.pveState?.bossPhase).toBe(2);
    expect(dropState.pveState?.waveBannerTitle).toContain('PHASE 2');
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(13);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.25);

    // Drop to 25% -> spawns 1 more mite, next threshold becomes 20%
    dropBoss.hp = Math.floor(dropBoss.maxHp * 0.25);
    stepSimulation(dropState, 0.05);
    expect(
      dropState.units.filter((u) => u.defId === 'crystal_golem_mite')
    ).toHaveLength(14);
    expect(dropState.pveState?.bossNextDropHpRatio).toBe(0.2);

    // Defeat Rockaror -> victory
    dropBoss.hp = 0;
    stepSimulation(dropState, 0.05);
    expect(dropState.status).toBe('finished');
    expect(dropState.winner).toBe(0);
  });

  it('runs World 3A Desert Ruins level 1 (survival) with sandstorm slow, scorpion poison-on-hit, and timer victory', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'desert_ruins_1',
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('survival');
    expect(state.timeRemaining).toBe(90);

    // Advance 3s -> phase 1 spawns sand_scarab & dune_scorpion
    for (let i = 0; i < 60; i++) {
      stepSimulation(state, 0.05);
    }
    const scorpion = state.units.find((u) => u.defId === 'dune_scorpion');
    expect(scorpion).toBeDefined();

    // Verify poisonOnHit from dune_scorpion melee attack
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', scorpion!.x, 520)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const aleix = state.units.find((u) => u.defId === 'aleix')!;
    state.units = [aleix, scorpion!];
    scorpion!.x = 270;
    scorpion!.y = 500;
    aleix.x = 270;
    aleix.y = 528;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
    }
    expect(aleix.poisonTimer).toBeGreaterThan(0);

    // Survive until timer expires -> victory
    state.timeRemaining = 0.03;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs World 3A Desert Ruins level 2 (double_relic) with 2 obelisks, enrage on first destroyed, and victory when both fall', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_2',
    });
    expect(state.pveState?.kind).toBe('double_relic');
    const obelisks = state.units.filter((u) => u.defId === 'desert_obelisk');
    expect(obelisks).toHaveLength(2);
    expect(state.pveState?.bossPhase).toBe(1);

    // Destroy first obelisk -> phase 2 enrage triggers
    obelisks[0]!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);
    expect(state.status).toBe('playing');

    // Destroy second obelisk -> victory
    obelisks[1]!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs World 3B Abyss Archipelago level 1 (cannon_barrage hits both teams, abyss_ray is air) & level 2 (tidal_wave knockback)', () => {
    const state1 = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_1',
      shuffle: false,
    });
    for (let i = 0; i < 90; i++) {
      stepSimulation(state1, 0.05);
    }
    const ray = state1.units.find((u) => u.defId === 'abyss_ray');
    expect(ray).toBeDefined();
    expect(getCharacterDef('abyss_ray').targeting.layer).toBe('air');

    // Verify cannon_barrage damages BOTH enemy and ally inside telegraph radius
    state1.players[0].cash = 10;
    expect(playCard(state1, 0, 'aleix', 270, 520)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state1, 0.05);
    }
    const aleix = state1.units.find((u) => u.defId === 'aleix')!;
    const corsair = state1.units.find((u) => u.defId === 'skeleton_corsair')!;
    aleix.x = 270;
    aleix.y = 500;
    corsair.x = 275;
    corsair.y = 505;
    const aleixHpBefore = aleix.hp;
    const corsairHpBefore = corsair.hp;
    state1.hazards.push({
      id: 'haz_test_cannon',
      ruleId: 'abyss_cannon_barrage_1',
      kind: 'cannon_barrage',
      shape: 'circle',
      phase: 'telegraph',
      x: 270,
      y: 500,
      radius: 66,
      width: 0,
      height: 0,
      remaining: 0.04,
      duration: 1.75,
      tickTimer: 0,
      impactApplied: false,
    });
    stepSimulation(state1, 0.05);
    expect(aleix.hp).toBeLessThan(aleixHpBefore);
    expect(corsair.hp).toBeLessThan(corsairHpBefore);

    // Level 2: tidal_wave pushes Team 0 ground units back
    const state2 = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_2',
      shuffle: false,
    });
    expect(state2.pveState?.kind).toBe('base_assault');
    state2.players[0].cash = 10;
    expect(playCard(state2, 0, 'aleix', 270, 520)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state2, 0.05);
    }
    const aleix2 = state2.units.find((u) => u.defId === 'aleix')!;
    aleix2.x = 270;
    aleix2.y = 420;
    state2.hazards.push({
      id: 'haz_test_tide',
      ruleId: 'abyss_tidal_wave_2',
      kind: 'tidal_wave',
      shape: 'band',
      phase: 'telegraph',
      x: 270,
      y: 420,
      radius: 0,
      width: 500,
      height: 170,
      remaining: 0.04,
      duration: 2.0,
      tickTimer: 0,
      impactApplied: false,
    });
    stepSimulation(state2, 0.05);
    expect(aleix2.knockbackVy).toBeGreaterThan(0);
    expect(aleix2.knockbackTimer).toBeGreaterThan(0);
  });

  it('keeps desert_obelisk static against Lantoin vortex, knockback, and separation, and fires defensive_beam', () => {
    const obeliskDef = getCharacterDef('desert_obelisk');
    expect(obeliskDef.kind).toBe('building');
    expect(isStaticUnit('desert_obelisk')).toBe(true);

    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'desert_ruins_2',
      shuffle: false,
    });
    const obelisks = state.units.filter((u) => u.defId === 'desert_obelisk');
    expect(obelisks).toHaveLength(2);
    const leftObelisk = obelisks[0]!;
    const originX = leftObelisk.x;
    const originY = leftObelisk.y;
    expect(leftObelisk.animState).toBe('idle');

    // 1. Idle for 2 seconds -> never moves, never switches to walk or facingLeft
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
    }
    expect(leftObelisk.x).toBe(originX);
    expect(leftObelisk.y).toBe(originY);
    expect(leftObelisk.animState).toBe('idle');
    expect(leftObelisk.facingLeft).toBe(false);

    // 2. Active Lantoin vortex nearby -> takes DPS but is NEVER pulled
    const hpBeforeVortex = leftObelisk.hp;
    state.zones.push({
      id: 'z_vortex_test',
      kind: 'lantoin_vortex',
      team: 0,
      sourceDefId: 'lantoin',
      x: originX + 75,
      y: originY + 55,
      radius: 155,
      remaining: 2.0,
      duration: 2.0,
      pullSpeed: 145,
      pullDelayRemaining: 0,
      pullDelayDuration: 0,
      dps: 30,
      tickTimer: 0.05,
      slowFactor: 1,
    });
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    expect(leftObelisk.x).toBe(originX);
    expect(leftObelisk.y).toBe(originY);
    expect(leftObelisk.hp).toBeLessThan(hpBeforeVortex);

    // 3. Injected knockback + overlapping ally unit -> still immovable
    leftObelisk.knockbackTimer = 0.35;
    leftObelisk.knockbackVx = 180;
    leftObelisk.knockbackVy = -180;

    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 520)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }
    const aleix = state.units.find((u) => u.defId === 'aleix')!;
    aleix.x = originX - 80;
    aleix.y = originY + 90;
    const aleixHpBefore = aleix.hp;

    let beamFxSeen = false;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
      if (
        state.fxEvents.some(
          (fx) =>
            fx.type === 'defensive_beam' &&
            fx.sourceDefId === 'desert_obelisk' &&
            fx.fromX === originX &&
            fx.fromY === originY
        )
      ) {
        beamFxSeen = true;
      }
      expect(
        state.projectiles.some(
          (p) => p.style === 'boss_spike' || p.style === 'desert_curse'
        )
      ).toBe(false);
    }

    expect(leftObelisk.x).toBe(originX);
    expect(leftObelisk.y).toBe(originY);
    expect(leftObelisk.facingLeft).toBe(false);
    expect(beamFxSeen).toBe(true);
    expect(aleix.hp).toBeLessThan(aleixHpBefore);
  });

  it('runs World 3A Desert Ruins level 3 (Contre-Attaque du Désert) with 5 waves, sandstorm hazard, and victory', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_3',
    });
    expect(state.arenaId).toBe('desert_ruins');
    expect(state.pveState?.kind).toBe('wave_defense');
    expect(state.pveState?.totalWaves).toBe(5);

    for (let i = 0; i < 80; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.pveState?.currentWave).toBe(1);
    expect(state.units.some((u) => u.team === 1)).toBe(true);

    for (let step = 0; step < 1500; step++) {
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

  it('runs World 3A Desert Ruins level 4 (Shailud) with no towers, full-map deploy, exposed segments, lethal ambush, vulnerable window, <40% frenzy, and zero minion spawns', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'desert_ruins_4',
      shuffle: false,
      arenaSeed: 12345,
    });

    expect(state.arenaId).toBe('shailud_dunes');
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(1);
    expect(state.timeRemaining).toBe(180);
    expect(state.towers[0].hp).toBe(0);
    expect(state.towers[1].hp).toBe(0);

    const shailud = state.units.find((u) => u.defId === 'shailud')!;
    expect(shailud).toBeDefined();
    expect(shailud.wormSubmerged).toBe(true);
    expect(state.pveState?.sandworm?.phase).toBe('burrowing');

    // Full-map deploy: placing at y=140 works!
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 140)).toBe(true);
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'tagi', 120, 620)).toBe(true);

    // Advance until exposed dorsal segment appears & sand trails accumulate
    let sawSegment = false;
    for (let i = 0; i < 80; i++) {
      stepSimulation(state, 0.05);
      if (state.units.some((u) => u.defId === 'shailud_segment')) {
        sawSegment = true;
        break;
      }
    }
    expect(sawSegment).toBe(true);
    expect(state.pveState!.sandworm!.trails.length).toBeGreaterThan(2);

    // Attacking an exposed segment damages Shailud's HP pool
    const seg = state.units.find((u) => u.defId === 'shailud_segment')!;
    const hpBeforeSegHit = shailud.hp;
    const tagi = state.units.find((u) => u.defId === 'tagi')!;
    tagi.x = seg.x;
    tagi.y = seg.y + 80;
    for (let i = 0; i < 45; i++) {
      stepSimulation(state, 0.05);
      if (shailud.hp < hpBeforeSegHit) break;
    }
    expect(shailud.hp).toBeLessThan(hpBeforeSegHit);

    // Advance until telegraph -> erupting -> lethal ambush kills troops in strikeRadius, then vulnerable window
    let sawTelegraph = false;
    let sawVulnerable = false;
    for (let i = 0; i < 200; i++) {
      stepSimulation(state, 0.05);
      const sw = state.pveState!.sandworm!;
      if (sw.phase === 'telegraph') sawTelegraph = true;
      if (sw.phase === 'vulnerable') {
        sawVulnerable = true;
        break;
      }
    }
    expect(sawTelegraph).toBe(true);
    expect(sawVulnerable).toBe(true);
    expect(shailud.wormSubmerged).toBe(false);

    // Place a troop right next to vulnerable Shailud -> damages Shailud directly
    const hpBeforeVulnHit = shailud.hp;
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'leoy', shailud.x, Math.min(780, shailud.y + 50))).toBe(true);
    for (let i = 0; i < 45; i++) {
      stepSimulation(state, 0.05);
      if (shailud.hp < hpBeforeVulnHit) break;
    }
    expect(shailud.hp).toBeLessThan(hpBeforeVulnHit);

    // Advance until Shailud submerges back under sand
    for (let i = 0; i < 120; i++) {
      stepSimulation(state, 0.05);
      if (state.pveState!.sandworm!.phase === 'burrowing') break;
    }
    expect(state.pveState!.sandworm!.phase).toBe('burrowing');
    expect(shailud.wormSubmerged).toBe(true);

    // Drop HP below 40% -> triggers single-phase frenzy, NO phase 2, NO minion spawns
    shailud.hp = Math.floor(shailud.maxHp * 0.35);
    stepSimulation(state, 0.05);
    expect(state.pveState!.sandworm!.enraged).toBe(true);
    expect(state.pveState!.bossPhase).toBe(1);
    expect(state.units.filter((u) => u.team === 1 && u.defId !== 'shailud' && u.defId !== 'shailud_segment')).toHaveLength(0);

    // Verify toDisplayState mirrors sandworm coordinates cleanly for team 1
    const mirrored = toDisplayState(state, 1);
    expect(mirrored.pveState?.sandworm?.headY).toBeCloseTo(840 - state.pveState!.sandworm!.headY, 3);

    // Defeat Shailud -> victory
    shailud.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);

    // Timeout loss check
    const timeoutState = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_4',
    });
    timeoutState.timeRemaining = 0.02;
    stepSimulation(timeoutState, 0.05);
    expect(timeoutState.status).toBe('finished');
    expect(timeoutState.winner).toBe(1);
  });

  it('runs World 3B level 3 (abyss_siren heals + whirlpool pull), level 4 (electric_jellyfish death shock), and level 5 (double abyss_lighthouse)', () => {
    const s3 = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_3',
      shuffle: false,
    });
    for (let i = 0; i < 90; i++) stepSimulation(s3, 0.05);
    const crab = s3.units.find((u) => u.defId === 'armored_crab')!;
    const siren = s3.units.find((u) => u.defId === 'abyss_siren')!;
    expect(crab).toBeDefined();
    expect(siren).toBeDefined();
    crab.hp = Math.max(1, crab.maxHp - 400);
    const hpBeforeHeal = crab.hp;
    siren.x = crab.x;
    siren.y = crab.y - 40;
    for (let i = 0; i < 45; i++) {
      stepSimulation(s3, 0.05);
      if (crab.hp > hpBeforeHeal) break;
    }
    expect(crab.hp).toBeGreaterThan(hpBeforeHeal);

    // Level 4: electric_jellyfish explodes on death
    const s4 = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_4',
      shuffle: false,
    });
    for (let i = 0; i < 70; i++) stepSimulation(s4, 0.05);
    const jelly = s4.units.find((u) => u.defId === 'electric_jellyfish')!;
    expect(jelly).toBeDefined();
    s4.players[0].cash = 10;
    expect(playCard(s4, 0, 'aleix', jelly.x, 520)).toBe(true);
    for (let i = 0; i < 20; i++) stepSimulation(s4, 0.05);
    const aleix = s4.units.find((u) => u.defId === 'aleix')!;
    jelly.x = 270;
    jelly.y = 500;
    aleix.x = 285;
    aleix.y = 500;
    const aleixHpBefore = aleix.hp;
    jelly.hp = 0;
    stepSimulation(s4, 0.05);
    expect(aleix.hp).toBeLessThan(aleixHpBefore);

    // Level 5: double_relic with 2 abyss_lighthouse
    const s5 = createInitialGameState(undefined, {
      pveStageId: 'abyss_archipelago_5',
    });
    const lighthouses = s5.units.filter((u) => u.defId === 'abyss_lighthouse');
    expect(lighthouses).toHaveLength(2);
    lighthouses[0]!.hp = 0;
    stepSimulation(s5, 0.05);
    expect(s5.pveState?.bossPhase).toBe(2);
    lighthouses[1]!.hp = 0;
    stepSimulation(s5, 0.05);
    expect(s5.status).toBe('finished');
    expect(s5.winner).toBe(0);
  });

  it('runs Boss Kraken (abyss_archipelago_6) with tentacles, Abyssal Shell (-25%), sever counter-damage, hazards, and 3 phases', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_6',
      shuffle: false,
      arenaSeed: 4242,
    });
    expect(state.arenaId).toBe('kraken_maelstrom');
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(3);
    const kraken = state.units.find((u) => u.defId === 'kraken')!;
    expect(kraken).toBeDefined();
    expect(state.pveState?.kraken).toBeDefined();

    // Advance until 2 tentacles spawn -> shellActive becomes true
    for (let i = 0; i < 280; i++) {
      stepSimulation(state, 0.05);
      if ((state.pveState?.kraken?.tentacles.length ?? 0) >= 2) break;
    }
    expect(state.pveState!.kraken!.tentacles.length).toBeGreaterThanOrEqual(2);
    expect(state.pveState!.kraken!.shellActive).toBe(true);

    // Killing a tentacle deals direct sever counter-damage to Kraken
    const tentacleId = state.pveState!.kraken!.tentacles[0]!.unitId;
    const tentacle = state.units.find((u) => u.id === tentacleId)!;
    const krakenHpBeforeSever = kraken.hp;
    tentacle.hp = 0;
    stepSimulation(state, 0.05);
    expect(kraken.hp).toBeLessThan(krakenHpBeforeSever - 1000);
    expect(state.fxEvents.some((fx) => fx.type === 'kraken_sever')).toBe(true);

    // Phase 2 (<= 65%) and Phase 3 (<= 30%)
    kraken.hp = Math.floor(kraken.maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);

    kraken.hp = Math.floor(kraken.maxHp * 0.25);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(3);

    // Defeat Kraken -> victory
    kraken.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs Boss Leviathan (abyss_archipelago_10) with patrol spine, dive surge, geysers, phase shields, and perspective mirror', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_10',
      shuffle: false,
      arenaSeed: 9999,
    });
    expect(state.arenaId).toBe('leviathan_trench');
    expect(state.pveState?.kind).toBe('boss_raid');
    expect(state.pveState?.bossTotalPhases).toBe(3);
    const leviathan = state.units.find((u) => u.defId === 'leviathan')!;
    expect(leviathan).toBeDefined();
    expect(state.pveState?.leviathan?.phase).toBe('patrolling');
    expect(state.pveState?.leviathan?.spine).toHaveLength(16);

    // Deploy an allied troop so Leviathan targets geysers & dive surge
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 520)).toBe(true);

    // Advance until diving_telegraph -> surging -> abyss_geyser
    let sawDive = false;
    let sawSurge = false;
    let sawGeyser = false;
    for (let i = 0; i < 320; i++) {
      stepSimulation(state, 0.05);
      const lv = state.pveState!.leviathan!;
      if (lv.phase === 'diving_telegraph') sawDive = true;
      if (lv.phase === 'surging') sawSurge = true;
      if (state.hazards.some((h) => h.kind === 'abyss_geyser')) sawGeyser = true;
      if (sawDive && sawSurge && sawGeyser) break;
    }
    expect(sawDive).toBe(true);
    expect(sawSurge).toBe(true);
    expect(sawGeyser).toBe(true);

    // Drop to <= 65% -> Phase 2 shield activates
    leviathan.hp = Math.floor(leviathan.maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(2);
    expect(leviathan.shieldHp).toBeGreaterThan(0);
    expect(state.pveState?.leviathan?.shieldActive).toBe(true);

    // Drop to <= 30% -> Phase 3 enraged
    leviathan.hp = Math.floor(leviathan.maxHp * 0.25);
    stepSimulation(state, 0.05);
    expect(state.pveState?.bossPhase).toBe(3);
    expect(state.pveState?.leviathan?.enraged).toBe(true);

    // Mirror check
    const mirrored = toDisplayState(state, 1);
    expect(mirrored.pveState?.leviathan?.headY).toBeCloseTo(
      840 - state.pveState!.leviathan!.headY,
      3
    );

    // Defeat Leviathan -> victory
    leviathan.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('Leviathan supports progressive surge -> emerged window, shield-break stagger (+25% dmg), tail whip, and Phase 3 sweep/current', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_10',
      shuffle: false,
      arenaSeed: 1234,
    });
    const leviathan = state.units.find((u) => u.defId === 'leviathan')!;
    const lv = state.pveState!.leviathan!;
    state.players[0].cash = 20;
    expect(playCard(state, 0, 'aleix', 270, 500)).toBe(true);
    expect(playCard(state, 0, 'leoy', 250, 480)).toBe(true);

    // Trigger surge -> emerged mid-arena window
    lv.diveCooldown = 0.05;
    let sawEmerged = false;
    for (let i = 0; i < 120; i++) {
      stepSimulation(state, 0.05);
      if (lv.phase === 'emerged') {
        sawEmerged = true;
        expect(leviathan.wormSubmerged).toBe(false);
        expect(lv.headY).toBeCloseTo(335, -1);
        break;
      }
    }
    expect(sawEmerged).toBe(true);

    // Trigger Phase 2 shield channel, then break shield -> Stagger (+25% damage)
    leviathan.hp = Math.floor(leviathan.maxHp * 0.6);
    stepSimulation(state, 0.05);
    expect(lv.shieldChannelRemaining ?? 0).toBeGreaterThan(0);
    expect(leviathan.shieldHp).toBeGreaterThan(0);

    leviathan.shieldHp = 0;
    stepSimulation(state, 0.05);
    expect(lv.phase).toBe('staggered');
    expect(lv.staggerRemaining ?? 0).toBeGreaterThan(0);

    const hpBeforeStaggerHit = leviathan.hp;
    dealDamageToUnit(state, 0, leviathan, 100, 'leoy');
    expect(hpBeforeStaggerHit - leviathan.hp).toBe(125);

    // Advance out of stagger and enter Phase 3 -> verify lateral current & sweeping beam activate
    for (let i = 0; i < 90; i++) {
      stepSimulation(state, 0.05);
      if (lv.phase === 'patrolling') break;
    }
    leviathan.hp = Math.floor(leviathan.maxHp * 0.25);
    lv.currentCooldown = 0.05;
    lv.sweepCooldown = 0.05;
    let sawCurrent = false;
    let sawSweep = false;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
      if ((lv.currentDir ?? 0) !== 0) sawCurrent = true;
      if ((lv.sweepTimer ?? 0) > 0) sawSweep = true;
      if (sawCurrent && sawSweep) break;
    }
    expect(sawCurrent).toBe(true);
    expect(sawSweep).toBe(true);
  });

  it('runs World 3A Desert Ruins level 5 (Embuscade des Vipères) with fast vipers, flying vultures, and moving sand_tornado', () => {
    const viperDef = getCharacterDef('dune_viper');
    const vultureDef = getCharacterDef('sand_vulture');
    expect(viperDef.stats.moveSpeed).toBeGreaterThanOrEqual(90);
    expect(viperDef.behaviors?.poisonOnHit).toBeDefined();
    expect(vultureDef.targeting.layer).toBe('air');
    expect(vultureDef.behaviors?.projectileId).toBe('sand_quill');

    const state = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_5',
      arenaSeed: 12345,
    });
    expect(state.arenaId).toBe('desert_ruins');
    expect(state.pveState?.kind).toBe('wave_defense');

    // Advance until sand_tornado spawns and becomes active + moves
    let tornadoStartPos: { x: number; y: number } | null = null;
    let tornadoMoved = false;
    for (let i = 0; i < 240; i++) {
      stepSimulation(state, 0.05);
      const t = state.hazards.find((h) => h.kind === 'sand_tornado' && h.phase === 'active');
      if (t) {
        if (!tornadoStartPos) {
          tornadoStartPos = { x: t.x, y: t.y };
        } else if (Math.hypot(t.x - tornadoStartPos.x, t.y - tornadoStartPos.y) > 2) {
          tornadoMoved = true;
          break;
        }
      }
    }
    expect(tornadoStartPos).not.toBeNull();
    expect(tornadoMoved).toBe(true);
  });

  it('runs World 3A Desert Ruins level 6 (La Tempête Hurlante) with sand_gust band knockback and survival victory', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_6',
      arenaSeed: 54321,
    });
    expect(state.pveState?.kind).toBe('survival');
    expect(state.timeRemaining).toBe(120);

    let sawGust = false;
    for (let i = 0; i < 320; i++) {
      stepSimulation(state, 0.05);
      if (state.hazards.some((h) => h.kind === 'sand_gust')) {
        sawGust = true;
        break;
      }
    }
    expect(sawGust).toBe(true);

    state.timeRemaining = 0.02;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs World 3A Desert Ruins level 8 (Siège de la Grande Pyramide) with 2 guard obelisks shielding tower[1] until both fall', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'desert_ruins_8',
      arenaSeed: 7777,
      shuffle: false,
    });
    expect(state.pveState?.kind).toBe('base_assault');
    expect(state.pveState?.guardRelicsTotal).toBe(2);
    expect(state.pveState?.guardRelicsRemaining).toBe(2);
    expect(state.pveState?.guardShieldBroken).toBe(false);

    const obelisks = state.units.filter((u) => u.team === 1 && u.defId === 'desert_obelisk');
    expect(obelisks).toHaveLength(2);

    // While obelisks live, tower[1] is shielded: player units target obelisk instead of tower[1], and tower[1] takes 0 damage
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'tagi', 270, 520)).toBe(true);
    const towerHpBefore = state.towers[1].hp;
    for (let i = 0; i < 40; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.towers[1].hp).toBe(towerHpBefore);

    // Destroy 1st obelisk -> still 1 left, shield holds
    obelisks[0]!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.pveState?.guardRelicsRemaining).toBe(1);
    expect(state.pveState?.guardShieldBroken).toBe(false);

    // Destroy 2nd obelisk -> shield breaks, burst spawns queued
    obelisks[1]!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.pveState?.guardRelicsRemaining).toBe(0);
    expect(state.pveState?.guardShieldBroken).toBe(true);
    expect(state.pveState?.waveBannerTitle).toContain('SCEAU BRISÉ');

    // Now tower[1] can be destroyed -> victory
    state.towers[1].hp = 0;
    stepSimulation(state, 0.05);
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
  });

  it('runs World 4 plant_hunt (toxic_jungle_2) with progressive carnivorous plant spawns, early spawn acceleration, hordes, and win/loss conditions', () => {
    const state = createInitialGameState([['tagi', 'aleix', 'drogon', 'leoy'], []], {
      pveStageId: 'toxic_jungle_2',
      shuffle: false,
      arenaSeed: 2026,
    });
    expect(state.arenaId).toBe('toxic_jungle');
    expect(state.pveState?.kind).toBe('plant_hunt');
    expect(state.pveState?.plantsTotal).toBe(5);
    expect(state.pveState?.plantsSpawned).toBe(1);
    expect(state.pveState?.plantsAlive).toBe(1);
    expect(state.pveState?.plantsDestroyed).toBe(0);

    const firstPlant = state.units.find((u) => u.defId === 'carnivorous_plant' && u.isBoss);
    expect(firstPlant).toBeDefined();

    // Allied troops target active carnivorous plant
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'tagi', 270, 500)).toBe(true);
    for (let i = 0; i < 20; i++) stepSimulation(state, 0.05);
    const tagi = state.units.find((u) => u.defId === 'tagi');
    expect(tagi?.targetId).toBe(firstPlant!.id);

    // Advance 4.5s -> hordes should begin spawning
    for (let i = 0; i < 90; i++) stepSimulation(state, 0.05);
    expect(state.units.some((u) => u.team === 1 && !u.isBoss)).toBe(true);

    // Kill active plant early -> nextPlantCountdown accelerates to <= 2.2s and spawns plant 2
    firstPlant!.hp = 0;
    stepSimulation(state, 0.05);
    expect(state.pveState?.plantsDestroyed).toBe(1);
    expect(state.pveState?.plantsAlive).toBe(0);
    expect(state.pveState?.nextPlantCountdown).toBeLessThanOrEqual(2.2);

    for (let i = 0; i < 50; i++) stepSimulation(state, 0.05);
    expect(state.pveState?.plantsSpawned).toBe(2);
    expect(state.pveState?.plantsAlive).toBe(1);

    // Destroy remaining plants as they spawn -> victory triggers once 5/5 are destroyed
    for (let step = 0; step < 500; step++) {
      for (const u of state.units) {
        if (u.team === 1 && u.isBoss) u.hp = 0;
      }
      stepSimulation(state, 0.05);
      if (state.status === 'finished') break;
    }
    expect(state.status).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.pveState?.plantsDestroyed).toBe(5);

    // Timeout loss check
    const timeoutState = createInitialGameState(undefined, { pveStageId: 'toxic_jungle_2' });
    timeoutState.timeRemaining = 0.02;
    stepSimulation(timeoutState, 0.05);
    expect(timeoutState.status).toBe('finished');
    expect(timeoutState.winner).toBe(1);
  });

  it('supports toxic jungle enemy mechanics (plague_beetle death explosion, spore_toad heal, venom_hornet air, acid_mantis pounce, jungle_cobra multi-target)', () => {
    const beetle = getCharacterDef('plague_beetle');
    expect(beetle.behaviors?.explodeOnDeath?.radius).toBe(72);
    const toad = getCharacterDef('spore_toad');
    expect(toad.behaviors?.canAttackEnemies).toBe(false);
    expect(toad.behaviors?.healAmount).toBeGreaterThan(0);
    const hornet = getCharacterDef('venom_hornet');
    expect(hornet.targeting.layer).toBe('air');
    expect(hornet.behaviors?.poisonOnHit).toBeDefined();
    const mantis = getCharacterDef('acid_mantis');
    expect(mantis.behaviors?.pounce).toBeDefined();
    const cobra = getCharacterDef('jungle_cobra');
    expect(cobra.behaviors?.multiTargetCount).toBe(2);
    expect(cobra.behaviors?.slowEffect).toBeDefined();
  });

  it('completes World 4 (toxic_jungle) with 8 stages including Arebola (5), Dark Forest (6-7), and Oscureov (8)', () => {
    const stages = PVE_STAGES.filter((s) => s.chapterId === 'toxic_jungle');
    expect(stages.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(stages[7]?.firstClearRewards.chestTier).toBe('legendary');

    const cleared7 = new Set([
      'goblin_glade_5',
      'crystal_cavern_7',
      'desert_ruins_8',
      'toxic_jungle_1',
      'toxic_jungle_2',
      'toxic_jungle_3',
      'toxic_jungle_4',
      'toxic_jungle_5',
      'toxic_jungle_6',
      'toxic_jungle_7',
    ]);
    expect(isPveStageUnlocked('toxic_jungle_8', cleared7)).toBe(true);
    expect(isPveChapterCompleted('toxic_jungle', cleared7)).toBe(false);

    const cleared8 = new Set([...cleared7, 'toxic_jungle_8']);
    expect(isPveChapterCompleted('toxic_jungle', cleared8)).toBe(true);
  });

  it('heals Arebola via active toxic sap pods and stops healing when pods are destroyed', () => {
    const state = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_5',
      arenaSeed: 12345,
      shuffle: false,
    });
    const boss = state.units.find((u) => u.isBoss && u.defId === 'arebola')!;
    expect(boss).toBeDefined();
    expect(state.pveState?.arebola).toBeDefined();

    // Advance until first pod spawns
    for (let i = 0; i < 80; i++) {
      stepSimulation(state, 0.05);
      if ((state.pveState?.arebola?.pods.length ?? 0) > 0) break;
    }
    expect(state.pveState?.arebola?.pods.length).toBeGreaterThanOrEqual(1);
    expect(state.pveState?.arebola?.sapHealingActive).toBe(true);

    // Damage boss and verify pod heals it
    boss.hp = Math.floor(boss.maxHp * 0.8);
    const hpBefore = boss.hp;
    for (let i = 0; i < 20; i++) stepSimulation(state, 0.05);
    expect(boss.hp).toBeGreaterThan(hpBefore);

    // Destroy pods -> sapHealingActive becomes false
    for (const podRef of state.pveState!.arebola!.pods) {
      const podUnit = state.units.find((u) => u.id === podRef.unitId);
      if (podUnit) podUnit.hp = 0;
    }
    stepSimulation(state, 0.05);
    expect(state.pveState?.arebola?.pods).toHaveLength(0);
    expect(state.pveState?.arebola?.sapHealingActive).toBe(false);
  });

  it('supports Dark Forest stealth (shadow_stalker), lifesteal (vampire_bat), and Oscureov stealth/darkness veil', () => {
    const stalker = spawnPveUnit(
      createInitialGameState(undefined, { pveStageId: 'toxic_jungle_6' }),
      'shadow_stalker',
      270,
      200
    );
    expect(isUnitStealthed(stalker)).toBe(true);

    const bat = getCharacterDef('vampire_bat');
    expect(bat.behaviors?.lifestealRatio).toBeGreaterThan(0);

    const oscState = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_8',
      arenaSeed: 98765,
      shuffle: false,
    });
    const boss = oscState.units.find((u) => u.isBoss && u.defId === 'oscureov')!;
    expect(boss).toBeDefined();
    expect(oscState.pveState?.oscureov).toBeDefined();

    // Trigger Phase 2 -> darkness veil activates and stays bounded <= 0.6
    boss.hp = Math.floor(boss.maxHp * 0.6);
    stepSimulation(oscState, 0.05);
    expect(oscState.pveState?.bossPhase).toBe(2);
    for (let i = 0; i < 15; i++) stepSimulation(oscState, 0.05);
    expect(oscState.pveState!.oscureov!.darknessAlpha).toBeGreaterThan(0);
    expect(oscState.pveState!.oscureov!.darknessAlpha).toBeLessThanOrEqual(0.6);

    // Advance until Oscureov enters stealthed phase and verify sanitizeStateForViewer hides it
    let sawStealth = false;
    for (let i = 0; i < 250; i++) {
      stepSimulation(oscState, 0.05);
      if (isUnitStealthed(boss)) {
        sawStealth = true;
        const sanitized = sanitizeStateForViewer(oscState, 0);
        expect(sanitized.units.some((u) => u.id === boss.id)).toBe(false);
        break;
      }
    }
    expect(sawStealth).toBe(true);
  });

  it('spawns interactive Leviathan dorsal coils in Phase 2/3 whose destruction shatters the Scale Shield and triggers Stagger', () => {
    const state = createInitialGameState([['aleix', 'tagi', 'leoy', 'viktor'], []], {
      pveStageId: 'abyss_archipelago_10',
      shuffle: false,
      arenaSeed: 4444,
    });
    const boss = state.units.find((u) => u.defId === 'leviathan')!;
    const lv = state.pveState!.leviathan!;

    // Trigger Phase 2 -> 1 Dorsal Coil spawns in mid-arena
    boss.hp = Math.floor(boss.maxHp * 0.62);
    stepSimulation(state, 0.05);
    expect(lv.coils).toHaveLength(1);
    const coilUnit = state.units.find((u) => u.id === lv.coils![0]!.unitId)!;
    expect(coilUnit).toBeDefined();
    expect(coilUnit.defId).toBe('leviathan_coil');

    // Breaking the Dorsal Coil shatters Leviathan's Scale Shield, deals bonus counter-damage, and staggers him
    const bossHpBeforeCoilBreak = boss.hp;
    coilUnit.hp = 0;
    stepSimulation(state, 0.05);
    expect(boss.shieldHp).toBe(0);
    expect(boss.hp).toBeLessThan(bossHpBeforeCoilBreak);
    expect(lv.phase).toBe('staggered');
  });

  it('runs World 5 Snowy Peaks stages 1-5 with snow_goat 3s charge knockback, snowman_thrower snowball slow, and blizzard_gust', () => {
    // 1. Unlocking World 5 after World 4 (toxic_jungle_8), while World 6A/6B stay locked (no World 5 boss yet)
    const clearedWorld4 = new Set(['goblin_glade_5', 'crystal_cavern_7', 'desert_ruins_8', 'toxic_jungle_8']);
    expect(isPveChapterUnlocked('snowy_peaks', clearedWorld4)).toBe(true);
    expect(isPveStageUnlocked('snowy_peaks_1', clearedWorld4)).toBe(true);
    expect(isPveStageUnlocked('snowy_peaks_2', clearedWorld4)).toBe(false);
    expect(isPveChapterUnlocked('ember_wastes', clearedWorld4)).toBe(false);
    expect(isPveChapterUnlocked('celestial_plains', clearedWorld4)).toBe(false);

    // 2. snow_goat charges after 3s of walking, deals boosted damage + knockback on impact
    const s1 = createInitialGameState([['al', 'aleix', 'tagi', 'leoy'], []], {
      pveStageId: 'snowy_peaks_1',
      shuffle: false,
    });
    expect(s1.arenaId).toBe('snowy_peaks');
    const goat = spawnPveUnit(s1, 'snow_goat', 118, 120);
    expect(goat.chargeReady).toBeFalsy();
    for (let i = 0; i < 65; i++) {
      stepSimulation(s1, 0.05);
      if (goat.chargeReady) break;
    }
    expect(goat.chargeReady).toBe(true);

    // Place Al in player deploy zone, then position charging goat directly in front -> boosted impact damage + knockback + charge reset
    s1.players[0].cash = 10;
    expect(playCard(s1, 0, 'al', 118, 520)).toBe(true);
    for (let i = 0; i < 30; i++) stepSimulation(s1, 0.05);
    const al = s1.units.find((u) => u.defId === 'al')!;
    expect(al).toBeDefined();
    goat.x = al.x;
    goat.y = al.y - 36;
    goat.chargeReady = true;
    goat.attackCooldown = 0;
    const alHpBefore = al.hp;
    for (let i = 0; i < 12; i++) {
      stepSimulation(s1, 0.05);
      if (al.hp < alHpBefore) break;
    }
    expect(alHpBefore - al.hp).toBeGreaterThanOrEqual(200);
    expect(al.knockbackTimer).toBeGreaterThan(0);
    expect(goat.chargeReady).toBe(false);

    // 3. snowman_thrower fires slowing 'snowball' projectiles
    const s2 = createInitialGameState([['al', 'aleix', 'tagi', 'leoy'], []], {
      pveStageId: 'snowy_peaks_2',
      shuffle: false,
    });
    const snowman = spawnPveUnit(s2, 'snowman_thrower', 270, 440);
    s2.players[0].cash = 10;
    expect(playCard(s2, 0, 'al', 270, 560)).toBe(true);
    let sawSnowball = false;
    let sawSlow = false;
    for (let i = 0; i < 60; i++) {
      stepSimulation(s2, 0.05);
      if (s2.projectiles.some((p) => p.style === 'snowball')) sawSnowball = true;
      const ally = s2.units.find((u) => u.defId === 'al');
      if (ally && ally.slowTimer > 0) sawSlow = true;
      if (sawSnowball && sawSlow) break;
    }
    expect(sawSnowball).toBe(true);
    expect(sawSlow).toBe(true);
    expect(snowman.defId).toBe('snowman_thrower');

    // 4. snowy_peaks_3 triggers blizzard_gust hazard
    const s3 = createInitialGameState(undefined, {
      pveStageId: 'snowy_peaks_3',
      arenaSeed: 2026,
    });
    let sawBlizzardGust = false;
    for (let i = 0; i < 320; i++) {
      stepSimulation(s3, 0.05);
      if (s3.hazards.some((h) => h.kind === 'blizzard_gust')) {
        sawBlizzardGust = true;
        break;
      }
    }
    expect(sawBlizzardGust).toBe(true);
  });
});
