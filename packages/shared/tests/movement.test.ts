import { describe, expect, it } from 'vitest';
import { getArenaDef } from '../src/arenas/registry.js';
import { getNavigationTarget, resolveUnitSeparationAndBounds, stepUnitMovement } from '../src/engine/movement.js';
import { createInitialGameState } from '../src/engine/simulation.js';
import type { UnitState } from '../src/engine/types.js';

function makeUnit(overrides: Partial<UnitState> = {}): UnitState {
  return {
    id: overrides.id ?? 'u1',
    defId: overrides.defId ?? 'pauwl',
    team: overrides.team ?? 0,
    x: overrides.x ?? 110,
    y: overrides.y ?? 420,
    vx: overrides.vx ?? 0,
    vy: overrides.vy ?? 0,
    hp: overrides.hp ?? 500,
    maxHp: overrides.maxHp ?? 500,
    attackCooldown: 0,
    hitFlash: 0,
    targetId: null,
    tauntTimer: 0,
    tauntTargetId: null,
    poisonTimer: 0,
    poisonDps: 0,
    poisonTickTimer: 0,
    slowTimer: 0,
    slowFactor: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickTimer: 0,
    knockbackTimer: 0,
    knockbackVx: 0,
    knockbackVy: 0,
    dashTimer: 0,
    dashVx: 0,
    dashVy: 0,
    dashHitIds: [],
    pounceReady: false,
    pounceWalkTimer: 0,
    isWindingUp: false,
    windupTimer: 0,
    attackAngle: 0,
    facingUp: true,
    facingLeft: false,
    animState: 'idle',
    animTime: 0,
    spawnAge: 1,
    cardLevel: 1,
    shieldHp: 0,
    shieldMaxHp: 0,
    isBoss: false,
    ...overrides,
  };
}

describe('bridge movement & separation', () => {
  const royal = getArenaDef('royal_courtyard');
  const leftBridge = royal.bridges[0]!;
  const rightBridge = royal.bridges[1]!;

  it('keeps a unit inside the bridge lane until exiting when targeting a diagonal tower', () => {
    const unit = makeUnit({ x: leftBridge.x, y: 420 });
    const wp = getNavigationTarget(
      unit,
      270, // center tower diagonally across the river
      110,
      false,
      royal.bridges,
      royal.riverYMin,
      royal.riverYMax,
      14
    );
    expect(wp.y).toBe(royal.riverYMin - 10);
    expect(Math.abs(wp.x - leftBridge.x)).toBeLessThanOrEqual(leftBridge.width / 2);
  });

  it('exits current bridge onto the bank when targeting an enemy on another bridge', () => {
    const unit = makeUnit({ x: leftBridge.x, y: 410 });
    const wp = getNavigationTarget(
      unit,
      rightBridge.x,
      420,
      false,
      royal.bridges,
      royal.riverYMin,
      royal.riverYMax,
      14
    );
    expect(wp.x).toBe(leftBridge.x);
    expect(wp.y).toBe(royal.riverYMin - 10);
  });

  it('advances a crowd of 6 ground units across a bridge without trapping or teleporting backward', () => {
    const state = createInitialGameState([undefined, undefined], {
      arenaId: 'royal_courtyard',
    });
    state.units = Array.from({ length: 6 }, (_, i) =>
      makeUnit({
        id: `crowd_${i}`,
        x: leftBridge.x + ((i % 3) - 1) * 14,
        y: 440 + Math.floor(i / 3) * 16,
      })
    );

    const startAvgY = state.units.reduce((acc, u) => acc + u.y, 0) / state.units.length;
    const dt = 0.05;
    for (let step = 0; step < 60; step++) {
      for (const u of state.units) {
        stepUnitMovement(state, u, 270, 110, true, 65, dt);
      }
      resolveUnitSeparationAndBounds(state);
    }

    const endAvgY = state.units.reduce((acc, u) => acc + u.y, 0) / state.units.length;
    expect(endAvgY).toBeLessThan(startAvgY - 80);
    for (const u of state.units) {
      expect(u.y).toBeLessThan(royal.riverYMin + 10);
    }
  });
});
