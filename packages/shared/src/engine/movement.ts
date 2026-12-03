import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  getArenaBridges,
  type BridgeRect,
} from '../constants.js';
import { getCharacterDef } from '../characters/registry.js';
import { isUnitFrozenByTimeStop } from './state.js';
import type { GameState, UnitState } from './types.js';

export function getNavigationTarget(
  unit: UnitState,
  targetX: number,
  targetY: number,
  isFlying: boolean,
  bridges: readonly BridgeRect[]
): { x: number; y: number } {
  if (isFlying || bridges.length === 0) {
    return { x: targetX, y: targetY };
  }

  const riverCenterY = (RIVER_Y_MIN + RIVER_Y_MAX) / 2;
  const needsCrossDown = unit.y < RIVER_Y_MIN && targetY > RIVER_Y_MAX;
  const needsCrossUp = unit.y > RIVER_Y_MAX && targetY < RIVER_Y_MIN;

  if (!needsCrossDown && !needsCrossUp) {
    return { x: targetX, y: targetY };
  }

  let nearestBridge = bridges[0]!;
  let bestDist = Math.abs(unit.x - nearestBridge.x);
  for (let i = 1; i < bridges.length; i++) {
    const candidate = bridges[i]!;
    const dist = Math.abs(unit.x - candidate.x);
    if (dist < bestDist) {
      bestDist = dist;
      nearestBridge = candidate;
    }
  }

  const halfBridge = nearestBridge.width * 0.25;
  const onBridgeX = Math.abs(unit.x - nearestBridge.x) <= halfBridge;

  if (!onBridgeX) {
    const entryY = needsCrossUp ? RIVER_Y_MAX + 6 : RIVER_Y_MIN - 6;
    return { x: nearestBridge.x, y: entryY };
  }

  return { x: nearestBridge.x, y: riverCenterY + (needsCrossUp ? -36 : 36) };
}

export function isOnAnyBridgeX(
  x: number,
  hitRadius: number,
  bridges: readonly BridgeRect[]
): boolean {
  const margin = hitRadius * 0.35;
  for (const bridge of bridges) {
    const half = bridge.width / 2 - margin;
    if (x >= bridge.x - half && x <= bridge.x + half) {
      return true;
    }
  }
  return false;
}

export function resolveUnitSeparationAndBounds(state: GameState): void {
  const units = state.units;
  for (let i = 0; i < units.length; i++) {
    const a = units[i]!;
    if (a.hp <= 0) continue;
    const defA = getCharacterDef(a.defId);
    const aFrozen = isUnitFrozenByTimeStop(state, a);

    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]!;
      if (b.hp <= 0) continue;
      const defB = getCharacterDef(b.defId);
      if (defA.targeting.layer !== defB.targeting.layer) continue;

      const bFrozen = isUnitFrozenByTimeStop(state, b);
      if (aFrozen && bFrozen) continue;

      const minDist = defA.stats.hitRadius + defB.stats.hitRadius + 2;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);

      if (dist >= minDist) continue;

      if (dist < 0.001) {
        dx = 1;
        dy = 0;
        dist = 1;
      }

      const overlap = (minDist - dist) * 0.45;
      const nx = dx / dist;
      const ny = dy / dist;
      if (aFrozen) {
        b.x += nx * overlap * 2;
        b.y += ny * overlap * 2;
      } else if (bFrozen) {
        a.x -= nx * overlap * 2;
        a.y -= ny * overlap * 2;
      } else {
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
      }
    }
  }

  const bridges = getArenaBridges(state.arenaMode);
  for (const u of units) {
    if (u.hp <= 0) continue;
    const def = getCharacterDef(u.defId);
    const r = def.stats.hitRadius;

    u.x = Math.max(r + 8, Math.min(ARENA_WIDTH - r - 8, u.x));
    u.y = Math.max(r + 8, Math.min(ARENA_HEIGHT - r - 8, u.y));

    if (def.targeting.layer === 'ground') {
      const inRiverBand = u.y > RIVER_Y_MIN - 2 && u.y < RIVER_Y_MAX + 2;
      if (inRiverBand && !isOnAnyBridgeX(u.x, r, bridges)) {
        const riverMid = (RIVER_Y_MIN + RIVER_Y_MAX) / 2;
        u.y = u.y < riverMid ? RIVER_Y_MIN - 2 : RIVER_Y_MAX + 2;
      }
    }
  }
}

export function stepUnitKnockback(unit: UnitState, dt: number): boolean {
  if (unit.knockbackTimer <= 0) return false;
  const kbStep = Math.min(dt, unit.knockbackTimer);
  unit.x += unit.knockbackVx * kbStep;
  unit.y += unit.knockbackVy * kbStep;
  unit.knockbackTimer = Math.max(0, unit.knockbackTimer - dt);
  unit.isWindingUp = false;
  unit.windupTimer = 0;
  unit.vx = 0;
  unit.vy = 0;
  unit.animState = 'idle';
  if (unit.knockbackTimer <= 0) {
    unit.knockbackVx = 0;
    unit.knockbackVy = 0;
  }
  return true;
}

export function stepUnitMovement(
  state: GameState,
  unit: UnitState,
  targetX: number,
  targetY: number,
  targetIsTower: boolean,
  effMoveSpeed: number,
  dt: number
): void {
  const def = getCharacterDef(unit.defId);
  const pounce = def.behaviors?.pounce;

  unit.isWindingUp = false;
  unit.windupTimer = 0;

  const isFlying = def.targeting.layer === 'air';
  const waypoint = getNavigationTarget(
    unit,
    targetX,
    targetY,
    isFlying,
    getArenaBridges(state.arenaMode)
  );
  const dx = waypoint.x - unit.x;
  const dy = waypoint.y - unit.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.5) {
    const moveSpeedNow =
      effMoveSpeed * (pounce && !targetIsTower ? pounce.sprintMultiplier : 1);
    unit.vx = (dx / dist) * moveSpeedNow;
    unit.vy = (dy / dist) * moveSpeedNow;
    unit.x += unit.vx * dt;
    unit.y += unit.vy * dt;
    unit.animState = 'walk';
    if (Math.abs(unit.vy) > 6) {
      unit.facingUp = unit.vy < 0;
    }
    if (Math.abs(unit.vx) > 6) {
      unit.facingLeft = unit.vx < 0;
    }
    unit.attackAngle = Math.atan2(dy, dx);
  } else {
    unit.vx = 0;
    unit.vy = 0;
    unit.animState = 'idle';
  }

  if (pounce && !unit.pounceReady) {
    unit.pounceWalkTimer += dt;
    if (unit.pounceWalkTimer >= pounce.rearmWalkSec) {
      unit.pounceReady = true;
      unit.pounceWalkTimer = 0;
    }
  }
}
