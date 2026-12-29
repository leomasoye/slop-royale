import { ARENA_HEIGHT, ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import type {
  ArenaHazardRule,
  ArenaHazardState,
  ArenaId,
} from '../arenas/types.js';
import { getCharacterDef } from '../characters/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import { applySlow, getUnitLayer, isStaticUnit, pushFx } from './state.js';
import type { GameState, UnitState } from './types.js';

/**
 * Deterministic 32-bit PRNG (Mulberry32) advancing state.hazardPrngState.
 * Returns a float in [0, 1).
 */
export function nextHazardRandom(state: GameState): number {
  let t = (state.hazardPrngState + 0x6d2b79f5) >>> 0;
  state.hazardPrngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createInitialHazardCooldowns(
  arenaId: ArenaId,
  pveStageId?: string
): Record<string, number> {
  const arena = getArenaDef(arenaId);
  const stageHazards = pveStageId ? (getPveStageDef(pveStageId)?.hazards ?? []) : [];
  const cooldowns: Record<string, number> = {};
  for (const rule of [...arena.hazards, ...stageHazards]) {
    cooldowns[rule.id] = rule.initialDelay;
  }
  return cooldowns;
}

export function isPointInHazard(
  hazard: Pick<ArenaHazardState, 'shape' | 'x' | 'y' | 'radius' | 'width' | 'height'>,
  x: number,
  y: number,
  padding = 0
): boolean {
  if (hazard.shape === 'circle') {
    return Math.hypot(x - hazard.x, y - hazard.y) <= hazard.radius + padding;
  }
  const halfW = hazard.width * 0.5 + padding;
  const halfH = hazard.height * 0.5 + padding;
  return (
    x >= hazard.x - halfW &&
    x <= hazard.x + halfW &&
    y >= hazard.y - halfH &&
    y <= hazard.y + halfH
  );
}

export function isUnitAffectedByHazard(
  hazard: ArenaHazardState,
  rule: ArenaHazardRule,
  unit: UnitState
): boolean {
  if (unit.hp <= 0) return false;
  if (rule.affectsTeam === 0 && unit.team !== 0) return false;
  if (rule.affectsTeam === 1 && unit.team !== 1) return false;
  const def = getCharacterDef(unit.defId);
  if (rule.targetLayer === 'ground' && getUnitLayer(unit) !== 'ground') {
    return false;
  }
  return isPointInHazard(hazard, unit.x, unit.y, def.stats.hitRadius);
}

export function applyHazardDamageToUnit(
  state: GameState,
  unit: UnitState,
  rawDamage: number
): void {
  if (rawDamage <= 0 || unit.hp <= 0) return;

  let remaining = rawDamage;
  let absorbedByShield = false;

  if (unit.shieldHp > 0) {
    const absorbed = Math.min(unit.shieldHp, remaining);
    unit.shieldHp -= absorbed;
    remaining -= absorbed;
    absorbedByShield = absorbed > 0;
    if (unit.shieldHp <= 0) {
      unit.shieldHp = 0;
      unit.maxShieldHp = 0;
    }
  }

  if (remaining > 0) {
    const minHp = unit.undyingTimer > 0 ? 1 : 0;
    unit.hp = Math.max(minHp, unit.hp - remaining);
  }

  unit.hitFlash = 0.14;
  const passive = getCharacterDef(unit.defId).behaviors?.passiveSelfHeal;
  if (passive) {
    unit.passiveRegenDelayTimer = passive.delaySec;
    unit.passiveRegenTickTimer = 0;
  }
  pushFx(state, {
    type: 'hit',
    x: unit.x,
    y: unit.y,
    team: unit.team,
    value: rawDamage,
    shielded: absorbedByShield,
  });
}

function spawnHazardForRule(state: GameState, rule: ArenaHazardRule): ArenaHazardState {
  const arena = getArenaDef(state.arenaId);
  const id = `haz_${state.nextEntityId++}`;

  if (rule.shape === 'band') {
    const sideXs =
      rule.bandSideXs && rule.bandSideXs.length > 0 ? rule.bandSideXs : [66, ARENA_WIDTH - 66];
    const idx = Math.floor(nextHazardRandom(state) * sideXs.length) % sideXs.length;
    const x = sideXs[idx]!;
    const y = (arena.riverYMin + arena.riverYMax) * 0.5;
    return {
      id,
      ruleId: rule.id,
      kind: rule.kind,
      shape: 'band',
      phase: 'telegraph',
      x,
      y,
      radius: 0,
      width: rule.bandWidth ?? 116,
      height: rule.bandHeight ?? 380,
      remaining: rule.telegraphDuration,
      duration: rule.telegraphDuration,
      tickTimer: 0,
      impactApplied: false,
    };
  }

  const radius = rule.radius ?? 68;
  const minX = 95;
  const maxX = ARENA_WIDTH - 95;
  const minY = 220;
  const maxY = ARENA_HEIGHT - 220;

  let chosenX = ARENA_WIDTH * 0.5;
  let chosenY = ARENA_HEIGHT * 0.5;

  for (let attempt = 0; attempt < 8; attempt++) {
    const rx = minX + nextHazardRandom(state) * (maxX - minX);
    const ry = minY + nextHazardRandom(state) * (maxY - minY);
    const nearTower0 =
      Math.hypot(rx - state.towers[0].x, ry - state.towers[0].y) <=
      state.towers[0].radius + radius + 24;
    const nearTower1 =
      Math.hypot(rx - state.towers[1].x, ry - state.towers[1].y) <=
      state.towers[1].radius + radius + 24;

    chosenX = Math.round(rx);
    chosenY = Math.round(ry);
    if (!nearTower0 && !nearTower1) {
      break;
    }
  }

  let vx: number | undefined;
  let vy: number | undefined;
  if (rule.moveSpeed && rule.moveSpeed > 0) {
    const angle = nextHazardRandom(state) * Math.PI * 2;
    vx = Math.cos(angle) * rule.moveSpeed;
    vy = Math.sin(angle) * rule.moveSpeed;
  }

  return {
    id,
    ruleId: rule.id,
    kind: rule.kind,
    shape: 'circle',
    phase: 'telegraph',
    x: chosenX,
    y: chosenY,
    radius,
    width: 0,
    height: 0,
    remaining: rule.telegraphDuration,
    duration: rule.telegraphDuration,
    tickTimer: 0,
    impactApplied: false,
    ...(vx !== undefined ? { vx, vy } : {}),
  };
}

export function stepPortals(state: GameState, dt: number): void {
  const rule = getArenaDef(state.arenaId).portals;
  if (!rule) return;

  for (const id of Object.keys(state.portalCooldowns)) {
    const left = state.portalCooldowns[id]! - dt;
    if (left <= 0) delete state.portalCooldowns[id];
    else state.portalCooldowns[id] = left;
  }

  state.portalTimer -= dt;
  if (state.portalTimer <= 0) {
    state.portalTimer += rule.interval;
    const bands: Array<[number, number]> = [
      [200, 340],
      [500, 640],
    ];
    const pick = (): { x: number; y: number } => {
      const band = bands[Math.floor(nextHazardRandom(state) * bands.length) % bands.length]!;
      return {
        x: Math.round(70 + nextHazardRandom(state) * (ARENA_WIDTH - 140)),
        y: Math.round(band[0] + nextHazardRandom(state) * (band[1] - band[0])),
      };
    };
    const a = pick();
    let b = pick();
    for (let i = 0; i < 10 && Math.hypot(a.x - b.x, a.y - b.y) < rule.minSeparation; i++) {
      b = pick();
    }
    const idA = `portal_${state.nextEntityId++}`;
    const idB = `portal_${state.nextEntityId++}`;
    state.portals.push(
      { id: idA, pairId: idB, x: a.x, y: a.y, radius: rule.radius, remaining: rule.duration, duration: rule.duration },
      { id: idB, pairId: idA, x: b.x, y: b.y, radius: rule.radius, remaining: rule.duration, duration: rule.duration }
    );
  }

  state.portals = state.portals.filter((p) => {
    p.remaining -= dt;
    return p.remaining > 0;
  });
  if (state.portals.length === 0) return;

  for (const u of state.units) {
    if (u.hp <= 0 || state.portalCooldowns[u.id] !== undefined || isStaticUnit(u.defId)) continue;
    for (const p of state.portals) {
      if (Math.hypot(u.x - p.x, u.y - p.y) > p.radius) continue;
      const exit = state.portals.find((q) => q.id === p.pairId);
      if (!exit) continue;
      pushFx(state, { type: 'portal_teleport', x: p.x, y: p.y, team: u.team });
      u.x = exit.x;
      u.y = exit.y;
      u.knockbackTimer = 0;
      u.knockbackVx = 0;
      u.knockbackVy = 0;
      state.portalCooldowns[u.id] = 1.6;
      pushFx(state, { type: 'portal_teleport', x: exit.x, y: exit.y, team: u.team });
      break;
    }
  }
}

export function stepHazards(state: GameState, dt: number): void {
  const arena = getArenaDef(state.arenaId);
  const stageHazards = state.pveState?.stageId
    ? (getPveStageDef(state.pveState.stageId)?.hazards ?? [])
    : [];
  const allRules = [...arena.hazards, ...stageHazards];
  if (allRules.length === 0 && state.hazards.length === 0) return;

  const rulesById = new Map<string, ArenaHazardRule>();
  for (const rule of allRules) {
    rulesById.set(rule.id, rule);
    const prevCooldown = state.hazardCooldowns[rule.id] ?? rule.initialDelay;
    let nextCooldown = prevCooldown - dt;
    if (nextCooldown <= 0) {
      let effInterval = rule.interval;
      if (rule.intervalMin !== undefined && rule.rampDuration) {
        const t = Math.min(1, Math.max(0, state.elapsed / rule.rampDuration));
        effInterval = rule.interval - (rule.interval - rule.intervalMin) * t;
      }
      nextCooldown += effInterval;
      state.hazards.push(spawnHazardForRule(state, rule));
    }
    state.hazardCooldowns[rule.id] = nextCooldown;
  }

  const activeHazards: ArenaHazardState[] = [];
  for (const hazard of state.hazards) {
    let rule = rulesById.get(hazard.ruleId);
    let onlyTeam0 = false;
    if (!rule && (
      hazard.kind === 'boss_slam' ||
      hazard.kind === 'rock_rain' ||
      hazard.kind === 'ink_cloud' ||
      hazard.kind === 'tentacle_whip' ||
      hazard.kind === 'whirlpool' ||
      hazard.kind === 'abyss_geyser' ||
      hazard.kind === 'tidal_wave' ||
      hazard.kind === 'root_eruption' ||
      hazard.kind === 'eclipse_mist' ||
      hazard.kind === 'shadow_rift' ||
      hazard.kind === 'toxic_spore_cloud'
    )) {
      const dmgMatch = /_d(\d+)$/.exec(hazard.ruleId);
      const val = dmgMatch ? Number(dmgMatch[1]) : 140;
      if (hazard.kind === 'toxic_spore_cloud') {
        rule = {
          id: hazard.ruleId,
          kind: 'toxic_spore_cloud',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 4.0,
          radius: hazard.radius,
          impactDamage: 18,
          dps: val,
          tickInterval: 0.5,
          slowFactor: 0.72,
          slowDuration: 0.6,
          targetLayer: 'all',
        };
      } else if (hazard.kind === 'root_eruption') {
        rule = {
          id: hazard.ruleId,
          kind: 'root_eruption',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 0.45,
          radius: hazard.radius,
          impactDamage: val,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: 0.45,
          slowDuration: 2.0,
          targetLayer: 'ground',
        };
      } else if (hazard.kind === 'eclipse_mist') {
        rule = {
          id: hazard.ruleId,
          kind: 'eclipse_mist',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 4.5,
          radius: hazard.radius,
          impactDamage: 16,
          dps: val,
          tickInterval: 0.5,
          slowFactor: 0.72,
          slowDuration: 0.6,
          targetLayer: 'all',
        };
      } else if (hazard.kind === 'shadow_rift') {
        rule = {
          id: hazard.ruleId,
          kind: 'shadow_rift',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 0.4,
          radius: hazard.radius,
          impactDamage: val,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: 0.65,
          slowDuration: 0.8,
          targetLayer: 'all',
        };
      } else if (hazard.kind === 'ink_cloud') {
        rule = {
          id: hazard.ruleId,
          kind: 'ink_cloud',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 4.5,
          radius: hazard.radius,
          impactDamage: 0,
          dps: val,
          tickInterval: 0.5,
          slowFactor: 0.52,
          slowDuration: 0.5,
          targetLayer: 'all',
        };
      } else if (hazard.kind === 'tentacle_whip') {
        rule = {
          id: hazard.ruleId,
          kind: 'tentacle_whip',
          shape: 'band',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 0.45,
          bandWidth: hazard.width,
          bandHeight: hazard.height,
          impactDamage: val,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: 0.7,
          slowDuration: 0.7,
          knockbackY: 48,
          targetLayer: 'ground',
        };
      } else if (hazard.kind === 'whirlpool') {
        rule = {
          id: hazard.ruleId,
          kind: 'whirlpool',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 4.5,
          radius: hazard.radius,
          impactDamage: 18,
          dps: val,
          tickInterval: 0.5,
          pullSpeed: 68,
          slowFactor: 0.62,
          slowDuration: 0.5,
          targetLayer: 'ground',
        };
      } else if (hazard.kind === 'abyss_geyser') {
        rule = {
          id: hazard.ruleId,
          kind: 'abyss_geyser',
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 0.45,
          radius: hazard.radius,
          impactDamage: val,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: 0.72,
          slowDuration: 0.8,
          targetLayer: 'all',
        };
      } else if (hazard.kind === 'tidal_wave') {
        rule = {
          id: hazard.ruleId,
          kind: 'tidal_wave',
          shape: 'band',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: 0.65,
          bandWidth: hazard.width,
          bandHeight: hazard.height,
          impactDamage: val,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: 0.7,
          slowDuration: 1.0,
          knockbackY: 75,
          targetLayer: 'ground',
        };
      } else {
        const isRockRain = hazard.kind === 'rock_rain';
        const impactDamage = dmgMatch ? val : isRockRain ? 140 : 165;
        rule = {
          id: hazard.ruleId,
          kind: hazard.kind,
          shape: 'circle',
          initialDelay: 0,
          interval: 99,
          telegraphDuration: hazard.duration,
          activeDuration: isRockRain ? 0.35 : 0.45,
          radius: hazard.radius,
          impactDamage,
          dps: 0,
          tickInterval: 0.5,
          slowFactor: isRockRain ? 0.78 : 0.65,
          slowDuration: isRockRain ? 0.6 : 0.9,
          targetLayer: isRockRain ? 'all' : 'ground',
        };
      }
      onlyTeam0 = true;
    }
    if (!rule) continue;

    hazard.remaining -= dt;

    if (hazard.phase === 'telegraph' && hazard.remaining <= 0) {
      hazard.phase = 'active';
      hazard.duration = rule.activeDuration;
      hazard.remaining = rule.activeDuration;
      hazard.tickTimer = 0;

      pushFx(state, {
        type: 'hazard_impact',
        hazardKind: hazard.kind,
        x: hazard.x,
        y: hazard.y,
        team: 0,
        radius:
          hazard.shape === 'circle'
            ? hazard.radius
            : Math.max(hazard.width, hazard.height) * 0.5,
      });

      if (!hazard.impactApplied && (rule.impactDamage > 0 || (rule.knockbackY ?? 0) !== 0)) {
        hazard.impactApplied = true;
        for (const u of state.units) {
          if (onlyTeam0 && u.team !== 0) continue;
          if (!isUnitAffectedByHazard(hazard, rule, u)) continue;
          if (rule.impactDamage > 0) {
            applyHazardDamageToUnit(state, u, rule.impactDamage);
          }
          if (rule.slowFactor && rule.slowFactor < 1) {
            applySlow(u, rule.slowFactor, rule.slowDuration ?? 0.6);
          }
          if (rule.knockbackY && !u.isBoss && !isStaticUnit(u.defId) && u.hp > 0) {
            u.knockbackVx = 0;
            u.knockbackVy = rule.knockbackY;
            u.knockbackTimer = Math.max(u.knockbackTimer, 0.35);
          }
        }
      }
    }

    if (hazard.phase === 'active') {
      if (hazard.vx || hazard.vy) {
        hazard.x += (hazard.vx ?? 0) * dt;
        hazard.y += (hazard.vy ?? 0) * dt;
        const minBx = 70;
        const maxBx = ARENA_WIDTH - 70;
        const minBy = 185;
        const maxBy = ARENA_HEIGHT - 185;
        if (hazard.x < minBx) {
          hazard.x = minBx;
          if (hazard.vx !== undefined) hazard.vx = Math.abs(hazard.vx);
        } else if (hazard.x > maxBx) {
          hazard.x = maxBx;
          if (hazard.vx !== undefined) hazard.vx = -Math.abs(hazard.vx);
        }
        if (hazard.y < minBy) {
          hazard.y = minBy;
          if (hazard.vy !== undefined) hazard.vy = Math.abs(hazard.vy);
        } else if (hazard.y > maxBy) {
          hazard.y = maxBy;
          if (hazard.vy !== undefined) hazard.vy = -Math.abs(hazard.vy);
        }
      }

      if (rule.slowFactor && rule.slowFactor < 1) {
        for (const u of state.units) {
          if (!isUnitAffectedByHazard(hazard, rule, u)) continue;
          applySlow(u, rule.slowFactor, rule.slowDuration ?? 0.4);
        }
      }

      if (rule.pullSpeed && rule.pullSpeed > 0 && hazard.shape === 'circle') {
        for (const u of state.units) {
          if (onlyTeam0 && u.team !== 0) continue;
          if (u.isBoss || isStaticUnit(u.defId)) continue;
          if (!isUnitAffectedByHazard(hazard, rule, u)) continue;
          const dx = hazard.x - u.x;
          const dy = hazard.y - u.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            const pullStep = Math.min(dist - 6, rule.pullSpeed * dt);
            u.x += (dx / dist) * pullStep;
            u.y += (dy / dist) * pullStep;
          }
        }
      }

      if (rule.dps > 0) {
        hazard.tickTimer -= dt;
        if (hazard.tickTimer <= 0) {
          hazard.tickTimer += rule.tickInterval;
          const tickDmg = Math.max(1, Math.round(rule.dps * rule.tickInterval));
          for (const u of state.units) {
            if (onlyTeam0 && u.team !== 0) continue;
            if (!isUnitAffectedByHazard(hazard, rule, u)) continue;
            applyHazardDamageToUnit(state, u, tickDmg);
          }
        }
      }

      if (hazard.remaining <= 0) {
        hazard.phase = 'expired';
      }
    }

    if (hazard.phase !== 'expired') {
      activeHazards.push(hazard);
    }
  }

  state.hazards = activeHazards;
}
