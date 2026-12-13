import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  type BridgeRect,
} from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import {
  isStaticUnit,
  isUnitFadingOut,
  isUnitFrozenByTimeStop,
  isUnitSubmerged,
} from './state.js';
import type { GameState, UnitState } from './types.js';

export function getNavigationTarget(
  unit: UnitState,
  targetX: number,
  targetY: number,
  isFlying: boolean,
  bridges: readonly BridgeRect[],
  riverYMin = RIVER_Y_MIN,
  riverYMax = RIVER_Y_MAX
): { x: number; y: number } {
  if (isFlying || bridges.length === 0) {
    return { x: targetX, y: targetY };
  }

  const riverCenterY = (riverYMin + riverYMax) / 2;
  const needsCrossDown = unit.y < riverYMin && targetY > riverYMax;
  const needsCrossUp = unit.y > riverYMax && targetY < riverYMin;

  if (!needsCrossDown && !needsCrossUp) {
    return { x: targetX, y: targetY };
  }

  let nearestBridge = bridges[0]!;
  let bestDist = Math.abs(unit.x - nearestBridge.x);
  for (let i = 1; i < bridges.length; i++) {
    const candidate = bridges[i]!;
    const dist = Math.abs(unit.x - candidate.x);
    const diff = dist - bestDist;
    if (
      diff < -24 ||
      (Math.abs(diff) <= 24 &&
        Math.abs(targetX - candidate.x) < Math.abs(targetX - nearestBridge.x))
    ) {
      bestDist = dist;
      nearestBridge = candidate;
    }
  }

  const halfBridge = nearestBridge.width * 0.25;
  const onBridgeX = Math.abs(unit.x - nearestBridge.x) <= halfBridge;

  if (!onBridgeX) {
    const entryY = needsCrossUp ? riverYMax + 6 : riverYMin - 6;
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
    if (a.hp <= 0 || isUnitFadingOut(a) || isUnitSubmerged(a)) continue;
    const defA = getCharacterDef(a.defId);
    const aFrozen = isUnitFrozenByTimeStop(state, a);
    const aStatic = isStaticUnit(defA);
    const aImmovable = aFrozen || aStatic;

    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]!;
      if (b.hp <= 0 || isUnitFadingOut(b) || isUnitSubmerged(b)) continue;
      if (a.dashTimer > 0 || b.dashTimer > 0) continue;
      const defB = getCharacterDef(b.defId);
      if (defA.targeting.layer !== defB.targeting.layer) continue;

      const bFrozen = isUnitFrozenByTimeStop(state, b);
      const bStatic = isStaticUnit(defB);
      const bImmovable = bFrozen || bStatic;
      if (aImmovable && bImmovable) continue;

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
      if (aImmovable || (a.isBoss && !b.isBoss)) {
        b.x += nx * overlap * 2;
        b.y += ny * overlap * 2;
      } else if (bImmovable || (b.isBoss && !a.isBoss)) {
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

  const arena = getArenaDef(state.arenaId);
  const bridges = arena.bridges;
  const riverYMin = arena.riverYMin;
  const riverYMax = arena.riverYMax;
  const hasRiver = arena.riverKind !== 'none' && riverYMax > riverYMin;
  for (const u of units) {
    if (u.hp <= 0) continue;
    const def = getCharacterDef(u.defId);
    const r = def.stats.hitRadius;

    u.x = Math.max(r + 8, Math.min(ARENA_WIDTH - r - 8, u.x));
    u.y = Math.max(r + 8, Math.min(ARENA_HEIGHT - r - 8, u.y));

    if (def.targeting.layer === 'ground' && hasRiver && !isStaticUnit(def)) {
      const inRiverBand = u.y > riverYMin - 2 && u.y < riverYMax + 2;
      if (inRiverBand && !isOnAnyBridgeX(u.x, r, bridges)) {
        let nearest = bridges[0];
        for (const b of bridges) {
          if (!nearest || Math.abs(u.x - b.x) < Math.abs(u.x - nearest.x)) nearest = b;
        }
        if (nearest && Math.abs(u.x - nearest.x) <= nearest.width / 2 + r + 16) {
          // Frôle le bord du pont : on recale latéralement au lieu de téléporter en arrière
          const half = Math.max(2, nearest.width / 2 - r * 0.35);
          u.x = Math.max(nearest.x - half, Math.min(nearest.x + half, u.x));
        } else {
          const riverMid = (riverYMin + riverYMax) / 2;
          u.y = u.y < riverMid ? riverYMin - 2 : riverYMax + 2;
        }
      }
    }
  }
}

export function stepUnitKnockback(unit: UnitState, dt: number): boolean {
  if (unit.knockbackTimer <= 0) return false;
  if (isStaticUnit(unit.defId)) {
    unit.knockbackTimer = 0;
    unit.knockbackVx = 0;
    unit.knockbackVy = 0;
    return false;
  }
  const bossResist = unit.isBoss ? 0.2 : 1;
  const kbStep = Math.min(dt, unit.knockbackTimer) * bossResist;
  unit.x += unit.knockbackVx * kbStep;
  unit.y += unit.knockbackVy * kbStep;
  unit.knockbackTimer = Math.max(0, unit.knockbackTimer - dt * (unit.isBoss ? 4 : 1));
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
  dt: number,
  preserveWindup = false
): void {
  const def = getCharacterDef(unit.defId);
  const pounce = def.behaviors?.pounce;

  if (!preserveWindup) {
    unit.isWindingUp = false;
    unit.windupTimer = 0;
  }

  if (isStaticUnit(def) || effMoveSpeed <= 0) {
    unit.vx = 0;
    unit.vy = 0;
    unit.animState = 'idle';
    return;
  }

  const isFlying = def.targeting.layer === 'air';
  const arena = getArenaDef(state.arenaId);
  const waypoint = getNavigationTarget(
    unit,
    targetX,
    targetY,
    isFlying,
    arena.bridges,
    arena.riverYMin,
    arena.riverYMax
  );
  const dx = waypoint.x - unit.x;
  const dy = waypoint.y - unit.y;
  const dist = Math.hypot(dx, dy);

  const stopDist = unit.isBoss && unit.targetId === 'rally_point' ? 14 : 0.5;
  if (dist > stopDist) {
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
    const flipThresholdX = unit.isBoss ? 12 : 6;
    if (Math.abs(unit.vx) > flipThresholdX) {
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
