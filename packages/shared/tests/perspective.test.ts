import { describe, expect, it } from 'vitest';
import {
  ARENA_HEIGHT,
  createInitialGameState,
  sanitizeStateForViewer,
  toDisplayState,
  type UnitState,
} from '../src/index.js';

function makeUnit(overrides: Partial<UnitState> = {}): UnitState {
  return {
    id: 'u_1',
    defId: 'leoy',
    team: 0,
    x: 200,
    y: 500,
    vx: 0,
    vy: -40,
    hp: 500,
    maxHp: 500,
    shieldHp: 0,
    maxShieldHp: 0,
    shieldTimer: 0,
    damageBuffTimer: 0,
    damageBuffMultiplier: 1,
    attackSpeedBuffTimer: 0,
    attackSpeedBuffMultiplier: 1,
    undyingTimer: 0,
    animState: 'walk',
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
    ...overrides,
  };
}

describe('perspective utilities', () => {
  describe('sanitizeStateForViewer', () => {
    it('scrubs opponent economy, hand, queue, deck, ultimateCharges, and live stats', () => {
      const state = createInitialGameState();
      state.players[1].cash = 8;
      state.players[1].ultimateCharges.tagi = 75;
      state.players[1].stats.totalDamageDealt = 450;
      state.players[1].stats.cardsPlayed = 3;

      const sanitized = sanitizeStateForViewer(state, 0);

      expect(sanitized.players[0].cash).toBe(state.players[0].cash);
      expect(sanitized.players[0].deck).toEqual(state.players[0].deck);
      expect(sanitized.players[1].cash).toBe(0);
      expect(sanitized.players[1].hand).toEqual([]);
      expect(sanitized.players[1].queue).toEqual([]);
      expect(sanitized.players[1].deck).toEqual([]);
      expect(sanitized.players[1].ultimateCharges).toEqual({});
      expect(sanitized.players[1].stats.totalDamageDealt).toBe(0);
      expect(sanitized.players[1].stats.cardsPlayed).toBe(0);
    });

    it('preserves opponent stats once the match is finished', () => {
      const state = createInitialGameState();
      state.status = 'finished';
      state.winner = 0;
      state.players[1].stats.totalDamageDealt = 920;

      const sanitized = sanitizeStateForViewer(state, 0);
      expect(sanitized.players[1].stats.totalDamageDealt).toBe(920);
      expect(sanitized.players[1].cash).toBe(0);
      expect(sanitized.players[1].hand).toEqual([]);
    });

    it('omits stealthed enemy Viktor and clears targetId references pointing to him', () => {
      const state = createInitialGameState();
      const hiddenViktor = makeUnit({
        id: 'u_viktor',
        defId: 'viktor',
        team: 1,
        ultTimer: 5,
        isWindingUp: false,
        ultRevealTimer: 0,
      });
      const allyUnit = makeUnit({
        id: 'u_ally',
        defId: 'leoy',
        team: 0,
        targetId: 'u_viktor',
      });
      const ownStealthedViktor = makeUnit({
        id: 'u_own_viktor',
        defId: 'viktor',
        team: 0,
        ultTimer: 5,
        isWindingUp: false,
        ultRevealTimer: 0,
      });

      state.units.push(hiddenViktor, allyUnit, ownStealthedViktor);
      state.towers[0].targetId = 'u_viktor';

      const sanitized = sanitizeStateForViewer(state, 0);
      expect(sanitized.units.map((u) => u.id)).toEqual(['u_ally', 'u_own_viktor']);
      expect(sanitized.units[0]!.targetId).toBeNull();
      expect(sanitized.towers[0].targetId).toBeNull();
    });
  });

  describe('toDisplayState', () => {
    it('returns canonical state unchanged for viewerTeam 0', () => {
      const state = createInitialGameState();
      expect(toDisplayState(state, 0)).toBe(state);
    });

    it('mirrors coordinates, players, towers, units, projectiles, zones, fx, and winner for viewerTeam 1', () => {
      const state = createInitialGameState(undefined, { shuffle: false });
      state.winner = 1;
      state.timeStop = { team: 1, remaining: 2.5, duration: 3 };
      state.units.push(
        makeUnit({
          id: 'u_1',
          team: 1,
          x: 150,
          y: 200,
          vy: 60,
          knockbackVy: -20,
          facingUp: false,
          attackAngle: Math.PI / 2,
          targetId: 'tower_0',
          poisonTeam: 0,
        })
      );
      state.projectiles.push({
        id: 'p_1',
        team: 0,
        sourceKind: 'unit',
        style: 'tagi_orb',
        x: 120,
        y: 600,
        targetX: 120,
        targetY: 200,
        targetId: 'tower_1',
        speed: 310,
        damage: 100,
        splashRadius: 0,
        targetFilter: 'all',
        dirY: -1,
      });
      state.pendingDeploys.push({
        id: 'dep_1',
        team: 1,
        defId: 'tagi',
        x: 200,
        y: 120,
        remaining: 0.5,
        totalDuration: 0.8,
      });
      state.zones.push({
        id: 'z_1',
        kind: 'elza_blizzard',
        team: 0,
        sourceDefId: 'elza',
        x: 270,
        y: 300,
        radius: 100,
        remaining: 2,
        duration: 3,
        pullSpeed: 0,
        dps: 0,
        tickTimer: 0.1,
        slowFactor: 0.5,
      });
      state.hazards.push({
        id: 'haz_1',
        ruleId: 'desert_tornado_5',
        kind: 'sand_tornado',
        shape: 'circle',
        phase: 'active',
        x: 270,
        y: 350,
        radius: 68,
        width: 0,
        height: 0,
        remaining: 3,
        duration: 5.5,
        tickTimer: 0.2,
        impactApplied: true,
        vx: 25,
        vy: -40,
      });
      state.fxEvents.push({
        id: 1,
        type: 'hit',
        x: 200,
        y: 250,
        team: 1,
        age: 0,
      });
      state.fxEvents.push({
        id: 2,
        type: 'defensive_beam',
        fromX: 132,
        fromY: 170,
        x: 200,
        y: 250,
        team: 1,
        sourceDefId: 'desert_obelisk',
        age: 0,
      });

      const display = toDisplayState(state, 1);

      expect(display.winner).toBe(0);
      expect(display.timeStop?.team).toBe(0);
      expect(display.players[0].team).toBe(0);
      expect(display.players[0].deck).toEqual(state.players[1].deck);
      expect(display.players[1].team).toBe(1);
      expect(display.towers[0].team).toBe(0);
      expect(display.towers[0].y).toBe(ARENA_HEIGHT - state.towers[1].y);

      const u = display.units[0]!;
      expect(u.team).toBe(0);
      expect(u.y).toBe(ARENA_HEIGHT - 200);
      expect(u.vy).toBe(-60);
      expect(u.knockbackVy).toBe(20);
      expect(u.facingUp).toBe(true);
      expect(u.attackAngle).toBe(-Math.PI / 2);
      expect(u.targetId).toBe('tower_1');
      expect(u.poisonTeam).toBe(1);

      const p = display.projectiles[0]!;
      expect(p.team).toBe(1);
      expect(p.y).toBe(ARENA_HEIGHT - 600);
      expect(p.targetY).toBe(ARENA_HEIGHT - 200);
      expect(p.targetId).toBe('tower_0');
      expect(p.dirY).toBe(1);

      expect(display.pendingDeploys[0]!.team).toBe(0);
      expect(display.pendingDeploys[0]!.y).toBe(ARENA_HEIGHT - 120);
      expect(display.zones[0]!.team).toBe(1);
      expect(display.zones[0]!.y).toBe(ARENA_HEIGHT - 300);
      expect(display.fxEvents[0]!.team).toBe(0);
      expect(display.fxEvents[0]!.y).toBe(ARENA_HEIGHT - 250);
      expect(display.hazards[0]!.y).toBe(ARENA_HEIGHT - 350);
      expect(display.hazards[0]!.vy).toBe(40);
      expect(display.fxEvents[1]!.fromX).toBe(132);
      expect(display.fxEvents[1]!.fromY).toBe(ARENA_HEIGHT - 170);
      expect(display.fxEvents[1]!.y).toBe(ARENA_HEIGHT - 250);
    });
  });
});
