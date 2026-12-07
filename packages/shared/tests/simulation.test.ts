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
  playCard,
  stepSimulation,
} from '../src/index.js';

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
});
