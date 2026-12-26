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
  getUnitLayer,
  isStaticUnit,
  isUnitFadingOut,
  isUnitFlying,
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
  riverYMax = RIVER_Y_MAX,
  hitRadius = 12
): { x: number; y: number } {
  if (isFlying || bridges.length === 0 || riverYMax <= riverYMin) {
    return { x: targetX, y: targetY };
  }

  const riverCenterY = (riverYMin + riverYMax) / 2;
  const inRiverBand = unit.y >= riverYMin - 4 && unit.y <= riverYMax + 4;

  if (inRiverBand) {
    let currentBridge = bridges[0]!;
    let minBridgeDist = Math.abs(unit.x - currentBridge.x);
    for (let i = 1; i < bridges.length; i++) {
      const candidate = bridges[i]!;
      const d = Math.abs(unit.x - candidate.x);
      if (d < minBridgeDist) {
        minBridgeDist = d;
        currentBridge = candidate;
      }
    }
    const safeHalf = Math.max(6, currentBridge.width / 2 - hitRadius * 0.45);
    const clampedX = Math.max(
      currentBridge.x - safeHalf,
      Math.min(currentBridge.x + safeHalf, targetX)
    );

    if (targetY < riverYMin) {
      return { x: clampedX, y: riverYMin - 10 };
    }
    if (targetY > riverYMax) {
      return { x: clampedX, y: riverYMax + 10 };
    }
    if (Math.abs(targetX - currentBridge.x) > currentBridge.width) {
      const exitY = unit.y <= riverCenterY ? riverYMin - 10 : riverYMax + 10;
      return { x: currentBridge.x, y: exitY };
    }
    return { x: clampedX, y: targetY };
  }

  const unitAbove = unit.y < riverYMin - 4;
  const unitBelow = unit.y > riverYMax + 4;
  const targetInRiver = targetY >= riverYMin - 4 && targetY <= riverYMax + 4;
  const needsCrossDown = unitAbove && (targetY > riverYMax + 4 || targetInRiver);
  const needsCrossUp = unitBelow && (targetY < riverYMin - 4 || targetInRiver);

  if (!needsCrossDown && !needsCrossUp) {
    return { x: targetX, y: targetY };
  }

  let nearestBridge = bridges[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < bridges.length; i++) {
    const candidate = bridges[i]!;
    const distFromUnit = Math.abs(unit.x - candidate.x);
    const distFromTarget = Math.abs(targetX - candidate.x);
    const dirBias =
      Math.abs(unit.vx) > 8 &&
      Math.sign(candidate.x - unit.x) === Math.sign(unit.vx)
        ? -18
        : 0;
    const score = distFromUnit + distFromTarget * 0.35 + dirBias;
    if (score < bestScore) {
      bestScore = score;
      nearestBridge = candidate;
    }
  }

  const safeHalf = Math.max(8, nearestBridge.width / 2 - hitRadius * 0.45);
  const onBridgeX = Math.abs(unit.x - nearestBridge.x) <= safeHalf;

  if (onBridgeX) {
    const innerHalf = safeHalf * 0.85;
    const laneX = Math.max(
      nearestBridge.x - innerHalf,
      Math.min(nearestBridge.x + innerHalf, targetX)
    );
    const exitY = needsCrossUp ? riverYMin - 10 : riverYMax + 10;
    return { x: laneX, y: exitY };
  }

  const entryHalf = safeHalf * 0.6;
  const entryX = Math.max(
    nearestBridge.x - entryHalf,
    Math.min(nearestBridge.x + entryHalf, unit.x)
  );
  const entryY = needsCrossUp ? riverYMax + 4 : riverYMin - 4;
  return { x: entryX, y: entryY };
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
  const arena = getArenaDef(state.arenaId);
  const bridges = arena.bridges;
  const riverYMin = arena.riverYMin;
  const riverYMax = arena.riverYMax;
  const hasRiver = arena.riverKind !== 'none' && riverYMax > riverYMin;

  const units = state.units;
  const n = units.length;
  if (n >= 2) {
    const active: {
      unit: UnitState;
      idx: number;
      layer: 'ground' | 'air';
      hitRadius: number;
      immovable: boolean;
    }[] = [];
    for (let i = 0; i < n; i++) {
      const u = units[i]!;
      if (u.hp <= 0 || isUnitFadingOut(u) || isUnitSubmerged(u)) continue;
      const def = getCharacterDef(u.defId);
      active.push({
        unit: u,
        idx: i,
        layer: getUnitLayer(u),
        hitRadius: def.stats.hitRadius,
        immovable: isUnitFrozenByTimeStop(state, u) || isStaticUnit(def),
      });
    }

    const m = active.length;
    for (let ai = 0; ai < m; ai++) {
      const entryA = active[ai]!;
      const a = entryA.unit;
      if (a.dashTimer > 0) continue;

      for (let bi = ai + 1; bi < m; bi++) {
        const entryB = active[bi]!;
        const b = entryB.unit;
        if (b.dashTimer > 0) continue;
        if (entryA.layer !== entryB.layer) continue;
        if (entryA.immovable && entryB.immovable) continue;

        const minDist = entryA.hitRadius + entryB.hitRadius + 2;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;

        let dist = Math.sqrt(distSq);
        if (dist < 0.001) {
          dx = 1;
          dy = 0;
          dist = 1;
        }

        const overlap = (minDist - dist) * 0.45;
        let nx = dx / dist;
        let ny = dy / dist;

        if (hasRiver && entryA.layer === 'ground') {
          const aOnBridge = a.y > riverYMin - 4 && a.y < riverYMax + 4;
          const bOnBridge = b.y > riverYMin - 4 && b.y < riverYMax + 4;
          if (aOnBridge || bOnBridge) {
            nx *= 0.45;
            if (Math.abs(ny) < 0.25) {
              ny = (entryA.idx + entryB.idx) % 2 === 0 ? 0.55 : -0.55;
            }
            const len = Math.hypot(nx, ny);
            if (len > 0.001) {
              nx /= len;
              ny /= len;
            }
          }
        }

        if (entryA.immovable || (a.isBoss && !b.isBoss)) {
          b.x += nx * overlap * 2;
          b.y += ny * overlap * 2;
        } else if (entryB.immovable || (b.isBoss && !a.isBoss)) {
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
  }

  for (const u of units) {
    if (u.hp <= 0) continue;
    const def = getCharacterDef(u.defId);
    const r = def.stats.hitRadius;

    u.x = Math.max(r + 8, Math.min(ARENA_WIDTH - r - 8, u.x));
    u.y = Math.max(r + 8, Math.min(ARENA_HEIGHT - r - 8, u.y));

    if (getUnitLayer(u) === 'ground' && hasRiver && !isStaticUnit(def)) {
      const inRiverBand = u.y > riverYMin - 2 && u.y < riverYMax + 2;
      if (inRiverBand && !isOnAnyBridgeX(u.x, r, bridges)) {
        let nearest = bridges[0];
        for (const b of bridges) {
          if (!nearest || Math.abs(u.x - b.x) < Math.abs(u.x - nearest.x)) nearest = b;
        }
        if (nearest && Math.abs(u.x - nearest.x) <= nearest.width / 2 + r + 28) {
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

  const isFlying = isUnitFlying(unit);
  const arena = getArenaDef(state.arenaId);
  const waypoint = getNavigationTarget(
    unit,
    targetX,
    targetY,
    isFlying,
    arena.bridges,
    arena.riverYMin,
    arena.riverYMax,
    def.stats.hitRadius
  );
  const dx = waypoint.x - unit.x;
  const dy = waypoint.y - unit.y;
  const dist = Math.hypot(dx, dy);

  const stopDist = unit.isBoss && unit.targetId === 'rally_point' ? 14 : 0.5;
  const charge = def.behaviors?.charge;
  if (dist > stopDist) {
    const chargeMult = charge && unit.chargeReady ? charge.speedMultiplier : 1;
    const moveSpeedNow =
      effMoveSpeed *
      (pounce && !targetIsTower ? pounce.sprintMultiplier : 1) *
      chargeMult;
    unit.vx = (dx / dist) * moveSpeedNow;
    unit.vy = (dy / dist) * moveSpeedNow;
    unit.x += unit.vx * dt;
    unit.y += unit.vy * dt;
    unit.animState = 'walk';
    if (Math.abs(unit.vy) > 8) {
      unit.facingUp = unit.vy < 0;
    }
    const flipThresholdX = unit.isBoss ? 14 : 10;
    if (Math.abs(unit.vx) > flipThresholdX) {
      unit.facingLeft = unit.vx < 0;
    }
    unit.attackAngle = Math.atan2(dy, dx);

    if (charge && !unit.chargeReady) {
      unit.chargeWalkTimer = (unit.chargeWalkTimer ?? 0) + dt;
      if (unit.chargeWalkTimer >= charge.walkSec) {
        unit.chargeReady = true;
        unit.chargeWalkTimer = charge.walkSec;
      }
    }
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
