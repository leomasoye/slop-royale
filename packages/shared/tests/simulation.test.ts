import { describe, expect, it } from 'vitest';
import {
  DEPLOY_DELAY_SEC,
  OVERTIME_DURATION_SEC,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  activateUltimate,
  canActivateUltimate,
  createInitialGameState,
  getCharacterDef,
  getUltimateTargetUnit,
  playCard,
  stepSimulation,
} from '../src/index.js';
import { dealDamageToUnit } from '../src/engine/combat.js';

function stepMany(state: ReturnType<typeof createInitialGameState>, steps: number, dt = 0.05) {
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, dt);
  }
}

describe('simulation engine', () => {
  it('validates card play, deducts bronze, rotates hand, and spawns unit after deploy delay', () => {
    const state = createInitialGameState([['tagi', 'leoy', 'aleix', 'viktor'], undefined], {
      shuffle: false,
    });
    const tagiCost = getCharacterDef('tagi').cost;
    const initialCash = state.players[0].cash;

    // Out of deploy zone for team 0 (enemy side)
    expect(playCard(state, 0, 'tagi', 270, 200)).toBe(false);

    // Valid deploy
    expect(playCard(state, 0, 'tagi', 270, 600)).toBe(true);
    expect(state.players[0].cash).toBe(initialCash - tagiCost);
    expect(state.players[0].hand).toEqual(['viktor', 'leoy', 'aleix']);
    expect(state.players[0].stats.cardsPlayed).toBe(1);
    expect(state.players[0].stats.bronzeSpent).toBe(tagiCost);
    expect(state.pendingDeploys).toHaveLength(1);
    expect(state.units).toHaveLength(0);

    // Insufficient cash for aleix (cost 7, remaining 2)
    expect(playCard(state, 0, 'aleix', 270, 600)).toBe(false);

    const stepsNeeded = Math.ceil(DEPLOY_DELAY_SEC / 0.05) + 1;
    stepMany(state, stepsNeeded, 0.05);

    expect(state.pendingDeploys).toHaveLength(0);
    expect(state.units).toHaveLength(1);
    expect(state.units[0]!.defId).toBe('tagi');
    expect(state.units[0]!.team).toBe(0);
  });

  it('resolves combat between opposing units, awards kills, and removes dead units', () => {
    const state = createInitialGameState(
      [
        ['leoy', 'tagi', 'aleix', 'viktor'],
        ['elza', 'tagi', 'aleix', 'viktor'],
      ],
      { shuffle: false }
    );
    state.players[0].cash = 10;
    state.players[1].cash = 10;

    expect(playCard(state, 0, 'leoy', 110, 480)).toBe(true);
    expect(playCard(state, 1, 'elza', 110, 360)).toBe(true);

    // Step enough time for deploy, walk into range, attack, and kill Elza
    stepMany(state, 140, 0.05);

    const aliveTeam1 = state.units.filter((u) => u.team === 1);
    const aliveTeam0 = state.units.filter((u) => u.team === 0);
    expect(aliveTeam1).toHaveLength(0);
    expect(aliveTeam0).toHaveLength(1);
    expect(state.players[0].stats.unitsKilled).toBeGreaterThanOrEqual(1);
    expect(state.players[0].stats.totalDamageDealt).toBeGreaterThan(0);
    expect(state.players[0].ultimateCharges.leoy).toBeGreaterThan(0);
  });

  it('routes ground units across bridges while flying units cross the river directly', () => {
    const state = createInitialGameState(
      [
        ['leoy', 'drogon', 'tagi', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      { shuffle: false }
    );
    state.players[0].cash = 10;

    expect(playCard(state, 0, 'leoy', 270, 520)).toBe(true);
    expect(playCard(state, 0, 'drogon', 270, 520)).toBe(true);

    stepMany(state, 80, 0.05);

    const leoy = state.units.find((u) => u.defId === 'leoy');
    const drogon = state.units.find((u) => u.defId === 'drogon');
    expect(leoy).toBeDefined();
    expect(drogon).toBeDefined();

    // Leoy must steer toward left (x=110) or right (x=430) bridge instead of staying at x=270
    expect(Math.abs(leoy!.x - 270)).toBeGreaterThan(20);
    // Drogon flies straight toward enemy tower along x=270
    expect(Math.abs(drogon!.x - 270)).toBeLessThan(15);
    expect(drogon!.y).toBeLessThan(RIVER_Y_MIN + 120);
    expect(RIVER_Y_MAX).toBeGreaterThan(RIVER_Y_MIN);
  });

  it('finishes standard and training matches when enemy tower reaches 0 HP', () => {
    const standard = createInitialGameState(undefined, { shuffle: false });
    standard.towers[1].hp = 0;
    stepSimulation(standard, 0.05);
    expect(standard.status).toBe('finished');
    expect(standard.winner).toBe(0);
    expect(standard.fxEvents.some((fx) => fx.type === 'tower_destroy')).toBe(true);

    const training = createInitialGameState(undefined, {
      shuffle: false,
      arenaMode: 'training',
    });
    training.towers[1].hp = 0;
    stepSimulation(training, 0.05);
    expect(training.status).toBe('finished');
    expect(training.winner).toBe(0);
  });

  it('handles clock expiry: immediate win on HP lead, overtime on tie, and draw after overtime tie', () => {
    const leadState = createInitialGameState(undefined, { shuffle: false });
    leadState.timeRemaining = 0.02;
    leadState.towers[0].hp = 2000;
    leadState.towers[1].hp = 1500;
    stepSimulation(leadState, 0.05);
    expect(leadState.status).toBe('finished');
    expect(leadState.winner).toBe(0);

    const tieState = createInitialGameState(undefined, { shuffle: false });
    tieState.timeRemaining = 0.02;
    tieState.towers[0].hp = 2000;
    tieState.towers[1].hp = 2000;
    stepSimulation(tieState, 0.05);
    expect(tieState.status).toBe('playing');
    expect(tieState.isOvertime).toBe(true);
    expect(tieState.overtimeRemaining).toBe(OVERTIME_DURATION_SEC);
    expect(tieState.cashMultiplier).toBe(3);
    expect(tieState.isDoubleCash).toBe(true);

    tieState.overtimeRemaining = 0.02;
    stepSimulation(tieState, 0.05);
    expect(tieState.status).toBe('finished');
    expect(tieState.winner).toBe('draw');
  });

  it('activates Leoy timeStop and Elza blizzard zone with expected state effects', () => {
    const state = createInitialGameState(
      [
        ['leoy', 'elza', 'tagi', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      { shuffle: false }
    );
    state.players[0].cash = 10;
    state.players[1].cash = 10;

    expect(playCard(state, 0, 'leoy', 270, 560)).toBe(true);
    expect(playCard(state, 0, 'elza', 220, 560)).toBe(true);
    expect(playCard(state, 1, 'tagi', 270, 260)).toBe(true);

    stepMany(state, Math.ceil(DEPLOY_DELAY_SEC / 0.05) + 1, 0.05);

    state.players[0].ultimateCharges.elza = 100;
    expect(canActivateUltimate(state, 0, 'elza')).toBe(true);
    expect(activateUltimate(state, 0, 'elza')).toBe(true);
    expect(state.zones.some((z) => z.kind === 'elza_blizzard')).toBe(true);

    // Step once so blizzard applies slow to enemy Tagi
    stepSimulation(state, 0.05);
    const enemyTagi = state.units.find((u) => u.team === 1 && u.defId === 'tagi');
    expect(enemyTagi?.slowTimer).toBeGreaterThan(0);

    // Activate Leoy timeStop and verify enemy cash freezes
    state.players[0].ultimateCharges.leoy = 100;
    expect(activateUltimate(state, 0, 'leoy')).toBe(true);
    expect(state.timeStop).not.toBeNull();
    expect(state.timeStop?.team).toBe(0);

    const cashBefore = state.players[1].cash;
    stepSimulation(state, 0.05);
    expect(state.players[1].cash).toBe(cashBefore);
  });

  it('aborts Yso pounce instead of leaping across the arena to the enemy tower when his target dies mid-leap', () => {
    const state = createInitialGameState(
      [
        ['yso', 'leoy', 'tagi', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      { shuffle: false }
    );
    state.players[0].cash = 10;
    state.players[1].cash = 10;

    expect(playCard(state, 0, 'yso', 270, 560)).toBe(true);
    expect(playCard(state, 1, 'tagi', 270, 260)).toBe(true);
    stepMany(state, Math.ceil(DEPLOY_DELAY_SEC / 0.05) + 1, 0.05);

    const yso = state.units.find((u) => u.team === 0 && u.defId === 'yso')!;
    const enemyTagi = state.units.find((u) => u.team === 1 && u.defId === 'tagi')!;
    expect(yso).toBeDefined();
    expect(enemyTagi).toBeDefined();

    // Place enemy Tagi within Yso's leapRange and activate Yso's ult
    enemyTagi.x = yso.x;
    enemyTagi.y = yso.y - 70;
    state.players[0].ultimateCharges.yso = 100;
    expect(activateUltimate(state, 0, 'yso')).toBe(true);
    expect(yso.ultYsoActive).toBe(true);

    // Step once so Yso starts pouncing onto enemy Tagi
    stepSimulation(state, 0.05);
    expect(yso.pounceTimer).toBeGreaterThan(0);

    // Kill the enemy Tagi mid-pounce so targeting switches to the distant enemy tower
    enemyTagi.hp = 0;
    const yBefore = yso.y;
    const towerHpBefore = state.towers[1].hp;

    stepMany(state, 10, 0.03);

    // Yso should abort the pounce and walk normally, not rocket 300px onto the enemy tower
    expect(yso.pounceTimer).toBe(0);
    expect(yBefore - yso.y).toBeLessThan(60);
    expect(state.towers[1].hp).toBe(towerHpBefore);
  });

  it('dashes Pauwl cleanly through enemy troops without pushing them forward', () => {
    const state = createInitialGameState([
      ['pauwl', 'tagi', 'leoy', 'aleix'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 10;
    state.players[1].cash = 10;

    expect(playCard(state, 0, 'pauwl', 270, 560)).toBe(true);
    expect(playCard(state, 1, 'aleix', 270, 260)).toBe(true);
    stepMany(state, 20, 0.05);

    const pauwl = state.units.find((u) => u.team === 0 && u.defId === 'pauwl')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    expect(pauwl).toBeDefined();
    expect(enemy).toBeDefined();

    // Place Pauwl directly in front of enemy Aleix
    pauwl.x = 270;
    pauwl.y = 560;
    enemy.x = 270;
    enemy.y = 515;
    const enemyStartY = enemy.y;
    const enemyStartHp = enemy.hp;

    state.players[0].ultimateCharges.pauwl = 100;
    expect(activateUltimate(state, 0, 'pauwl')).toBe(true);

    // Step through the full dash (0.22s at 60Hz ticks)
    stepMany(state, 15, 0.016);

    // Pauwl should have dashed cleanly PAST enemy Aleix (behind him) and dealt damage
    expect(pauwl.y).toBeLessThan(enemyStartY - 30);
    expect(enemy.hp).toBeLessThan(enemyStartHp);
    // Enemy should NOT have been pushed northward ahead of Pauwl
    expect(enemy.y).toBeGreaterThanOrEqual(enemyStartY - 12);
  });

  it('delays Lantoin vortex pull until the charge-up duration finishes', () => {
    const state = createInitialGameState([
      ['lantoin', 'tagi', 'leoy', 'aleix'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 10;
    state.players[1].cash = 10;

    expect(playCard(state, 0, 'lantoin', 270, 580)).toBe(true);
    expect(playCard(state, 1, 'aleix', 270, 220)).toBe(true);
    stepMany(state, 20, 0.05);

    const lantoin = state.units.find((u) => u.team === 0 && u.defId === 'lantoin')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    lantoin.x = 270;
    lantoin.y = 540;
    enemy.x = 340;
    enemy.y = 440;
    enemy.vx = 0;
    enemy.vy = 0;

    state.players[0].ultimateCharges.lantoin = 100;
    expect(activateUltimate(state, 0, 'lantoin')).toBe(true);

    // Step until the vortex orb lands and spawns the zone
    for (let i = 0; i < 20 && state.zones.length === 0; i++) {
      stepSimulation(state, 0.05);
    }
    expect(state.zones).toHaveLength(1);
    const zone = state.zones[0]!;
    expect(zone.pullDelayRemaining).toBeGreaterThan(0.75);

    // Position enemy on the right edge of the vortex and step 0.6s (still charging)
    enemy.x = zone.x + 110;
    enemy.y = zone.y;
    const xBeforeDelay = enemy.x;
    stepMany(state, 12, 0.05);
    expect(zone.pullDelayRemaining).toBeGreaterThan(0);
    // Should not be pulled toward center during delay (only normal walking movement)
    expect(Math.abs(enemy.x - zone.x)).toBeGreaterThan(85);
    expect(enemy.x).toBeGreaterThanOrEqual(xBeforeDelay - 20);

    // Step another 1.0s so delay finishes and active pull runs
    stepMany(state, 20, 0.05);
    expect(zone.pullDelayRemaining).toBe(0);
    expect(Math.abs(enemy.x - zone.x)).toBeLessThan(65);
  });

  it('heals allies in AoE with Eeve without projectiles and grants shield + damage boost at full HP', () => {
    const state = createInitialGameState([
      ['eeve', 'leoy', 'tagi', 'aleix'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 20;
    expect(playCard(state, 0, 'eeve', 270, 620)).toBe(true);
    expect(playCard(state, 0, 'leoy', 250, 560)).toBe(true);
    expect(playCard(state, 0, 'tagi', 280, 560)).toBe(true);
    stepMany(state, 20, 0.05);

    const eeve = state.units.find((u) => u.team === 0 && u.defId === 'eeve')!;
    const leoy = state.units.find((u) => u.team === 0 && u.defId === 'leoy')!;
    const tagi = state.units.find((u) => u.team === 0 && u.defId === 'tagi')!;

    eeve.x = 270;
    eeve.y = 610;
    leoy.x = 255;
    leoy.y = 550;
    tagi.x = 285;
    tagi.y = 550;
    leoy.hp = leoy.maxHp - 120;
    tagi.hp = tagi.maxHp - 80;

    // Step through Eeve's heal cast
    const projectilesBefore = state.projectiles.length;
    stepMany(state, 15, 0.05);
    expect(state.projectiles.length).toBe(projectilesBefore);
    expect(leoy.hp).toBeGreaterThan(leoy.maxHp - 120);
    expect(tagi.hp).toBeGreaterThan(tagi.maxHp - 80);

    // Now set both allies to full HP and let Eeve cast on full-HP allies
    leoy.hp = leoy.maxHp;
    tagi.hp = tagi.maxHp;
    eeve.attackCooldown = 0;
    stepMany(state, 35, 0.05);

    expect(leoy.shieldHp).toBeGreaterThan(0);
    expect(leoy.shieldTimer).toBeGreaterThan(0);
    expect(leoy.damageBuffTimer).toBeGreaterThan(0);
    expect(leoy.damageBuffMultiplier).toBeGreaterThan(1);

    // Remove Eeve so she stops re-applying the buff, then verify expiration
    eeve.hp = 0;
    stepMany(state, 120, 0.05);
    expect(leoy.damageBuffTimer).toBe(0);
    expect(leoy.damageBuffMultiplier).toBe(1);
    expect(leoy.shieldHp).toBe(0);
  });

  it('protects the most endangered ally at 1 HP for 3.25s with Eeve ultimate and boosts their stats', () => {
    const state = createInitialGameState([
      ['eeve', 'leoy', 'aleix', 'tagi'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 20;
    state.players[1].cash = 10;
    expect(playCard(state, 0, 'eeve', 270, 620)).toBe(true);
    expect(playCard(state, 0, 'leoy', 250, 560)).toBe(true);
    expect(playCard(state, 0, 'aleix', 310, 560)).toBe(true);
    expect(playCard(state, 1, 'tagi', 250, 260)).toBe(true);
    stepMany(state, 20, 0.05);

    const eeve = state.units.find((u) => u.team === 0 && u.defId === 'eeve')!;
    const leoy = state.units.find((u) => u.team === 0 && u.defId === 'leoy')!;
    const aleix = state.units.find((u) => u.team === 0 && u.defId === 'aleix')!;
    const enemyTagi = state.units.find((u) => u.team === 1 && u.defId === 'tagi')!;

    eeve.x = 270;
    eeve.y = 610;
    leoy.x = 250;
    leoy.y = 540;
    aleix.x = 290;
    aleix.y = 540;
    leoy.hp = 80; // Most endangered
    aleix.hp = aleix.maxHp;

    state.players[0].ultimateCharges.eeve = 100;
    expect(activateUltimate(state, 0, 'eeve')).toBe(true);

    expect(leoy.undyingTimer).toBeCloseTo(3.25, 2);
    expect(leoy.damageBuffMultiplier).toBeGreaterThan(1);
    expect(leoy.attackSpeedBuffMultiplier).toBeGreaterThan(1);
    expect(aleix.undyingTimer).toBe(0);

    // Lethal hits while undying is active clamp Leoy to 1 HP
    enemyTagi.x = 250;
    enemyTagi.y = 480;
    leoy.shieldHp = 0;
    leoy.hp = 25;
    stepMany(state, 10, 0.05);
    expect(leoy.hp).toBeGreaterThanOrEqual(1);
    expect(leoy.undyingTimer).toBeGreaterThan(2.5);

    // Advance past the 3.25s blessing duration
    stepMany(state, 70, 0.05);
    expect(leoy.undyingTimer).toBe(0);
  });

  it('prevents Eeve from attacking enemies, self-heals when alone, and moves while healing allies', () => {
    const state = createInitialGameState([
      ['eeve', 'leoy', 'tagi', 'aleix'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 20;
    state.players[1].cash = 20;

    expect(playCard(state, 0, 'eeve', 270, 620)).toBe(true);
    expect(playCard(state, 1, 'aleix', 270, 260)).toBe(true);
    stepMany(state, 20, 0.05);

    const eeve = state.units.find((u) => u.team === 0 && u.defId === 'eeve')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    eeve.x = 270;
    eeve.y = 430;
    eeve.hp = eeve.maxHp - 200;
    enemy.x = 270;
    enemy.y = 360;
    const enemyStartHp = enemy.hp;
    const enemyTowerStartHp = state.towers[1].hp;

    // Alone & injured: Eeve heals herself and never damages enemy or enemy tower
    stepMany(state, 35, 0.05);
    expect(eeve.hp).toBeGreaterThan(eeve.maxHp - 200);
    expect(enemy.hp).toBe(enemyStartHp);
    expect(state.towers[1].hp).toBe(enemyTowerStartHp);
    expect(state.players[0].stats.byUnit.eeve?.damageDealt ?? 0).toBe(0);

    // Remove enemy so Leoy doesn't take damage during the move-while-healing check
    enemy.hp = 0;
    // Spawn an injured ally within healRange (but > 68px away) and verify Eeve moves while healing
    expect(playCard(state, 0, 'leoy', 270, 520)).toBe(true);
    stepMany(state, 16, 0.05);
    const leoy = state.units.find((u) => u.team === 0 && u.defId === 'leoy')!;
    leoy.x = 270;
    leoy.y = 435;
    leoy.hp = leoy.maxHp - 150;
    eeve.x = 270;
    eeve.y = 560; // dist = 125, within healRange (145) + hitRadius, > hoverDist (68)
    eeve.attackCooldown = 0;
    const eeveStartY = eeve.y;

    stepMany(state, 12, 0.05);
    expect(eeve.y).toBeLessThan(eeveStartY - 10);
    expect(leoy.hp).toBeGreaterThan(leoy.maxHp - 150);
  });

  it('buffs Eeve to cost 5 with 115 heal, passive regen after 2s without damage, and solo-only self-shield', () => {
    const eeveDef = getCharacterDef('eeve');
    expect(eeveDef.cost).toBe(5);
    expect(eeveDef.behaviors?.healAmount).toBe(115);

    const state = createInitialGameState([
      ['eeve', 'leoy', 'tagi', 'aleix'],
      ['aleix', 'tagi', 'leoy', 'viktor'],
    ], {
      arenaId: 'crystal_cavern',
      shuffle: false,
    });
    state.players[0].cash = 20;
    expect(playCard(state, 0, 'eeve', 270, 620)).toBe(true);
    expect(playCard(state, 0, 'leoy', 270, 560)).toBe(true);
    stepMany(state, 20, 0.05);

    const eeve = state.units.find((u) => u.team === 0 && u.defId === 'eeve')!;
    const leoy = state.units.find((u) => u.team === 0 && u.defId === 'leoy')!;
    eeve.x = 270;
    eeve.y = 580;
    leoy.x = 270;
    leoy.y = 545; // Inside healSplashRadius (48) of Eeve

    // 1. Eeve takes damage -> no passive regen during first 2s, even while healing Leoy
    dealDamageToUnit(state, 1, eeve, 200, 'tagi');
    const hpAfterHit = eeve.hp;
    expect(eeve.passiveRegenDelayTimer).toBe(2);

    leoy.hp = leoy.maxHp - 300;
    stepMany(state, 36, 0.05); // 1.8s elapsed (< 2s)
    expect(eeve.hp).toBe(hpAfterHit);
    expect(leoy.hp).toBeGreaterThan(leoy.maxHp - 300);

    // 2. After 2s without taking damage, Eeve regenerates passively while continuing to act
    leoy.hp = leoy.maxHp - 300;
    stepMany(state, 20, 0.05); // +1.0s (total 2.8s since hit)
    expect(eeve.hp).toBeGreaterThan(hpAfterHit);

    // Taking new damage resets the 2s delay
    dealDamageToUnit(state, 1, eeve, 50, 'tagi');
    const hpAfterSecondHit = eeve.hp;
    stepMany(state, 30, 0.05); // 1.5s elapsed
    expect(eeve.hp).toBe(hpAfterSecondHit);

    // 3. Full-HP Eeve with an ally to heal must NEVER gain a shield (neither passively nor from heal splash)
    eeve.x = 270;
    eeve.y = 580;
    leoy.x = 270;
    leoy.y = 545;
    eeve.hp = eeve.maxHp;
    eeve.shieldHp = 0;
    leoy.hp = leoy.maxHp;
    eeve.attackCooldown = 0;
    stepMany(state, 50, 0.05); // 2.5s
    expect(eeve.shieldHp).toBe(0);
    expect(leoy.shieldHp).toBeGreaterThan(0);

    // 4. Full-HP Eeve alone (no ally to heal) CAN shield herself via her self-heal cast
    leoy.hp = 0;
    stepMany(state, 40, 0.05); // 2.0s -> cleanup + self-heal cast
    expect(eeve.shieldHp).toBeGreaterThan(0);
  });

  it('Batys scales attack speed by 1.15x per nearby ally within aura radius, ignores distant allies, and caps stacks at 4', () => {
    const batysDef = getCharacterDef('batys');
    expect(batysDef.cost).toBe(2);
    expect(batysDef.stats.hp).toBe(195);
    expect(batysDef.stats.range).toBe(102);
    expect(batysDef.behaviors?.allyAuraAttackSpeed?.multiplierPerAlly).toBe(1.15);
    expect(batysDef.behaviors?.allyAuraAttackSpeed?.radius).toBe(120);
    expect(batysDef.behaviors?.allyAuraAttackSpeed?.maxStacks).toBe(4);
    expect(batysDef.behaviors?.allyAuraAttackSpeed?.maxMultiplier).toBe(1.75);
    expect(batysDef.ultimate?.kind).toBe('batys_clone');

    // Solo Batys vs stationary enemy Aleix
    const soloState = createInitialGameState(
      [
        ['batys', 'leoy', 'tagi', 'aleix'],
        ['aleix', 'tagi', 'leoy', 'viktor'],
      ],
      { shuffle: false }
    );
    soloState.players[0].cash = 10;
    soloState.players[1].cash = 10;
    expect(playCard(soloState, 0, 'batys', 270, 560)).toBe(true);
    expect(playCard(soloState, 1, 'aleix', 270, 300)).toBe(true);
    stepMany(soloState, 20, 0.05);

    const soloBatys = soloState.units.find((u) => u.team === 0 && u.defId === 'batys')!;
    const soloTarget = soloState.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    soloBatys.x = 270;
    soloBatys.y = 560;
    soloTarget.x = 270;
    soloTarget.y = 490; // effectiveDist = 70 - 23 - 11 = 36 <= 82
    soloTarget.attackCooldown = 99;
    stepMany(soloState, 40, 0.05); // 2.0s
    expect(soloBatys.nearbyAlliesCount).toBe(0);
    const soloDamage = soloState.players[0].stats.byUnit.batys?.damageDealt ?? 0;

    // Batys with 2 allies inside his attack range (82 + hitRadius) and 1 distant ally outside
    const squadState = createInitialGameState(
      [
        ['batys', 'leoy', 'tagi', 'viktor'],
        ['aleix', 'tagi', 'leoy', 'viktor'],
      ],
      { shuffle: false }
    );
    squadState.players[0].cash = 15;
    squadState.players[1].cash = 10;
    expect(playCard(squadState, 0, 'batys', 270, 560)).toBe(true);
    expect(playCard(squadState, 0, 'leoy', 240, 560)).toBe(true);
    expect(playCard(squadState, 0, 'tagi', 300, 560)).toBe(true);
    expect(playCard(squadState, 0, 'viktor', 120, 700)).toBe(true);
    expect(playCard(squadState, 1, 'aleix', 270, 300)).toBe(true);
    stepMany(squadState, 20, 0.05);

    const squadBatys = squadState.units.find((u) => u.team === 0 && u.defId === 'batys')!;
    const allyLeoy = squadState.units.find((u) => u.team === 0 && u.defId === 'leoy')!;
    const allyTagi = squadState.units.find((u) => u.team === 0 && u.defId === 'tagi')!;
    const distantViktor = squadState.units.find((u) => u.team === 0 && u.defId === 'viktor')!;
    const squadTarget = squadState.units.find((u) => u.team === 1 && u.defId === 'aleix')!;

    squadBatys.x = 270;
    squadBatys.y = 560;
    allyLeoy.x = 240;
    allyLeoy.y = 560;
    allyLeoy.attackCooldown = 99;
    allyTagi.x = 300;
    allyTagi.y = 560;
    allyTagi.attackCooldown = 99;
    distantViktor.x = 80;
    distantViktor.y = 700; // > 82 + 12
    distantViktor.attackCooldown = 99;
    squadTarget.x = 270;
    squadTarget.y = 490;
    squadTarget.attackCooldown = 99;

    stepMany(squadState, 40, 0.05); // 2.0s
    expect(squadBatys.nearbyAlliesCount).toBe(2);
    const squadBatysDamage = squadState.players[0].stats.byUnit.batys?.damageDealt ?? 0;
    expect(squadBatysDamage).toBeGreaterThan(soloDamage);

    // Adding 4 more nearby allies (6 total) must cap Batys's aura stack count at 4
    for (let i = 0; i < 4; i++) {
      squadState.units.push({
        ...allyLeoy,
        id: `extra_ally_${i}`,
        x: 265 + i * 5,
        y: 560,
        hp: allyLeoy.maxHp,
        attackCooldown: 99,
      });
    }
    stepSimulation(squadState, 0.05);
    expect(squadBatys.nearbyAlliesCount).toBe(4);
  });

  it('Batys ultimate clones the healthiest Batys identically and both clones buff each other', () => {
    const state = createInitialGameState(
      [
        ['batys', 'leoy', 'tagi', 'aleix'],
        ['aleix', 'tagi', 'leoy', 'viktor'],
      ],
      { shuffle: false }
    );
    state.players[0].cash = 10;
    expect(playCard(state, 0, 'batys', 270, 580)).toBe(true);
    stepMany(state, 20, 0.05);

    const batys = state.units.find((u) => u.team === 0 && u.defId === 'batys')!;
    batys.hp = 110;
    batys.shieldHp = 40;
    batys.maxShieldHp = 40;
    batys.shieldTimer = 4;
    batys.damageBuffMultiplier = 1.25;
    batys.damageBuffTimer = 3;

    state.players[0].ultimateCharges.batys = 100;
    expect(activateUltimate(state, 0, 'batys')).toBe(true);

    const clones = state.units.filter((u) => u.team === 0 && u.defId === 'batys');
    expect(clones).toHaveLength(2);
    const [orig, clone] = clones as [typeof batys, typeof batys];
    expect(clone.id).not.toBe(orig.id);
    expect(clone.hp).toBe(110);
    expect(clone.maxHp).toBe(orig.maxHp);
    expect(clone.level).toBe(orig.level);
    expect(clone.shieldHp).toBe(40);
    expect(clone.damageBuffMultiplier).toBe(1.25);

    // Next simulation step: both Batys count each other as nearby allies
    stepSimulation(state, 0.05);
    expect(orig.nearbyAlliesCount).toBeGreaterThanOrEqual(1);
    expect(clone.nearbyAlliesCount).toBeGreaterThanOrEqual(1);

    // Multi-Batys target selection prefers the healthiest Batys
    orig.hp = 40;
    orig.shieldHp = 0;
    clone.hp = 150;
    clone.shieldHp = 0;
    expect(getUltimateTargetUnit(state, 0, 'batys')?.id).toBe(clone.id);
  });
});
