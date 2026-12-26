import { ARENA_HEIGHT, ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import { getScaledCharacterStats } from '../progression/scaling.js';
import {
  acquireUnitTarget,
  applyDamage,
  applyRadialKnockback,
  dealDamageToTower,
  dealDamageToUnit,
  type ResolvedTarget,
} from './combat.js';
import {
  ensureUnitStats,
  isStaticUnit,
  isUnitDrogonInferno,
  isUnitFadingOut,
  isUnitStealthed,
  isUnitSubmerged,
  pushFx,
} from './state.js';
import type { GameState, TeamId, UnitState } from './types.js';

function findBestEnemyClusterPoint(
  state: GameState,
  u: UnitState,
  team: TeamId,
  radius: number
): { x: number; y: number } {
  const enemyTeam: TeamId = team === 0 ? 1 : 0;
  const visibleEnemies = state.units.filter(
    (other) =>
      other.team === enemyTeam &&
      other.hp > 0 &&
      !isUnitStealthed(other) &&
      !isUnitSubmerged(other)
  );

  let vx: number;
  let vy: number;
  if (visibleEnemies.length > 0) {
    let bestAnchor = visibleEnemies[0]!;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const cand of visibleEnemies) {
      let clusterCount = 0;
      for (const other of visibleEnemies) {
        if (Math.hypot(other.x - cand.x, other.y - cand.y) <= radius) {
          clusterCount += 1;
        }
      }
      const dist = Math.hypot(cand.x - u.x, cand.y - u.y);
      const score = clusterCount * 2000 - dist;
      if (score > bestScore) {
        bestScore = score;
        bestAnchor = cand;
      }
    }
    const members = visibleEnemies.filter(
      (other) => Math.hypot(other.x - bestAnchor.x, other.y - bestAnchor.y) <= radius
    );
    vx = members.reduce((sum, m) => sum + m.x, 0) / members.length;
    vy = members.reduce((sum, m) => sum + m.y, 0) / members.length;
  } else if (getArenaDef(state.arenaId).noTowers && state.pveState?.sandworm) {
    vx = state.pveState.sandworm.headX;
    vy = state.pveState.sandworm.headY;
  } else {
    const enemyTower = state.towers[enemyTeam];
    vx = enemyTower.x;
    vy = enemyTower.y;
  }

  return {
    x: Math.max(40, Math.min(ARENA_WIDTH - 40, vx)),
    y: Math.max(40, Math.min(ARENA_HEIGHT - 40, vy)),
  };
}

function findEeveUltTarget(
  state: GameState,
  eeve: UnitState,
  team: TeamId,
  radius: number
): UnitState | null {
  let best: UnitState | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const other of state.units) {
    if (
      other.team !== team ||
      other.id === eeve.id ||
      other.hp <= 0 ||
      isUnitFadingOut(other)
    ) {
      continue;
    }
    const dist = Math.hypot(other.x - eeve.x, other.y - eeve.y);
    if (dist > radius) continue;

    const hpRatio = other.hp / Math.max(1, other.maxHp);
    const score = hpRatio * 100 + (dist / Math.max(1, radius)) * 35;
    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  }

  return best;
}

export function getUltimateTargetUnit(
  state: GameState,
  team: TeamId,
  defId: string
): UnitState | null {
  const matching = state.units.filter(
    (u) => u.team === team && u.defId === defId && u.hp > 0
  );
  if (matching.length === 0) return null;

  const available = matching.find(
    (u) =>
      u.ultTimer <= 0 &&
      !u.ultTagiReady &&
      !u.ultSaashaReady &&
      !u.ultAntonnReady &&
      !u.ultYsoActive &&
      (u.dashTimer ?? 0) <= 0
  );
  const def = getCharacterDef(defId);
  if (def.ultimate?.kind === 'yso_pounce_toss') {
    return available ?? null;
  }
  if (def.ultimate?.kind === 'eeve_guardian_blessing') {
    const radius = def.ultimate.auraRadius ?? 220;
    const pool = available ? [available, ...matching] : matching;
    for (const candidate of pool) {
      if (findEeveUltTarget(state, candidate, team, radius)) {
        return candidate;
      }
    }
    return null;
  }
  if (def.ultimate?.kind === 'batys_clone') {
    return [...matching].sort((a, b) => {
      const aEhp = a.hp + a.shieldHp;
      const bEhp = b.hp + b.shieldHp;
      if (bEhp !== aEhp) return bEhp - aEhp;
      const aAllies = a.nearbyAlliesCount ?? 0;
      const bAllies = b.nearbyAlliesCount ?? 0;
      if (bAllies !== aAllies) return bAllies - aAllies;
      return team === 0 ? a.y - b.y : b.y - a.y;
    })[0]!;
  }
  return available ?? matching[0]!;
}

export function canActivateUltimate(
  state: GameState,
  team: TeamId,
  defId: string
): boolean {
  if (state.status !== 'playing') return false;
  if (state.timeStop && state.timeStop.remaining > 0) return false;
  const player = state.players[team];
  if (!player.deck.includes(defId)) return false;

  const def = getCharacterDef(defId);
  if (!def.ultimate) return false;

  const charge = player.ultimateCharges[defId] ?? 0;
  if (charge < def.ultimate.maxCharge) return false;

  return getUltimateTargetUnit(state, team, defId) !== null;
}

export function triggerAntonnLightning(
  state: GameState,
  unit: UnitState,
  target: ResolvedTarget
): void {
  const def = getCharacterDef(unit.defId);
  const scaled = getScaledCharacterStats(def, unit.level);
  const ult = def.ultimate;
  const dmg = Math.round(scaled.damage * (ult?.damageMultiplier ?? 1.65));
  const blastRadius = ult?.auraRadius ?? 72;

  pushFx(state, {
    type: 'lightning_strike',
    x: target.x,
    y: target.y,
    team: unit.team,
    sourceDefId: 'antonn',
    radius: blastRadius,
    isUltimate: true,
  });

  applyDamage(
    state,
    unit.team,
    target.id,
    target.x,
    target.y,
    dmg,
    blastRadius,
    'all',
    'antonn',
    { isProjectile: false, fromUltimate: true }
  );
}

export function activateUltimate(
  state: GameState,
  team: TeamId,
  defId: string
): boolean {
  if (!canActivateUltimate(state, team, defId)) {
    return false;
  }

  const u = getUltimateTargetUnit(state, team, defId);
  if (!u) {
    return false;
  }

  const def = getCharacterDef(defId);
  const scaled = getScaledCharacterStats(def, u.level);
  const ult = def.ultimate!;
  const player = state.players[team];

  player.ultimateCharges[defId] = 0;
  player.stats.ultimatesUsed += 1;
  ensureUnitStats(player.stats, defId).ultimatesUsed += 1;

  if (ult.kind === 'leoy_time_stop') {
    const tsDur = ult.timeStopSec ?? ult.durationSec ?? 3;
    state.timeStop = {
      team,
      remaining: tsDur,
      duration: tsDur,
    };
  }

  if (ult.kind === 'tagi_piercing_orb') {
    u.ultTagiReady = true;
  } else if (ult.kind === 'saasha_poison_arrow') {
    u.ultSaashaReady = true;
  } else if (ult.kind === 'antonn_lightning_strike') {
    const target = acquireUnitTarget(state, u);
    const centerDist = Math.hypot(target.x - u.x, target.y - u.y);
    const effectiveDist = Math.max(0, centerDist - target.radius - def.stats.hitRadius);
    if (effectiveDist <= Math.max(def.stats.aggroRadius, 195)) {
      triggerAntonnLightning(state, u, target);
    } else {
      u.ultAntonnReady = true;
    }
  } else if (ult.kind === 'viktor_stealth') {
    u.ultTimer = ult.durationSec ?? 10;
    u.ultRevealTimer = 0;
  } else if (ult.kind === 'aleix_hp_shield') {
    const shieldAmount = scaled.shieldHp ?? ult.shieldHp ?? 500;
    const dur = ult.durationSec ?? 10;
    u.ultTimer = dur;
    u.shieldTimer = dur;
    u.shieldHp = shieldAmount;
    u.maxShieldHp = shieldAmount;
  } else if (ult.kind === 'drogon_inferno') {
    u.ultTimer = ult.durationSec ?? 8;
    u.ultTickTimer = 0.05;
  } else if (ult.kind === 'leoy_time_stop') {
    const dur = ult.durationSec ?? ult.timeStopSec ?? 3;
    u.ultTimer = dur;
    u.attackCooldown = 0;
    const spdMult = ult.attackSpeedMultiplier ?? 1.85;
    if (u.isWindingUp) {
      u.windupTimer = Math.min(u.windupTimer, def.stats.attackWindup / spdMult);
    }
  } else if (ult.kind === 'al_ground_slam') {
    const dur = ult.durationSec ?? 5;
    const slamRadius = ult.auraRadius ?? 82;
    const tauntRadius = ult.tauntRadius ?? 195;
    const tauntDur = ult.tauntDurationSec ?? 5;
    const slamDmg = Math.round(scaled.damage * (ult.damageMultiplier ?? 4.5));
    const enemyTeam: TeamId = team === 0 ? 1 : 0;

    u.ultTimer = dur;
    pushFx(state, {
      type: 'ground_slam',
      x: u.x,
      y: u.y,
      team,
      sourceDefId: 'al',
      sourceSkinId: u.skinId,
      radius: slamRadius,
      tauntRadius,
      isUltimate: true,
    });

    for (const other of state.units) {
      if (other.team !== enemyTeam || other.hp <= 0 || isUnitSubmerged(other)) continue;
      const otherDef = getCharacterDef(other.defId);
      const dist = Math.hypot(other.x - u.x, other.y - u.y);
      if (dist <= slamRadius + otherDef.stats.hitRadius) {
        dealDamageToUnit(state, team, other, slamDmg, 'al', {
          isProjectile: false,
          fromUltimate: true,
        });
      }
      if (
        other.hp > 0 &&
        !isUnitStealthed(other) &&
        !isStaticUnit(otherDef) &&
        other.defId !== 'shailud' &&
        other.defId !== 'shailud_segment' &&
        other.defId !== 'kraken' &&
        other.defId !== 'kraken_tentacle' &&
        other.defId !== 'leviathan' &&
        dist <= tauntRadius + otherDef.stats.hitRadius
      ) {
        other.tauntTargetId = u.id;
        other.tauntTimer = Math.max(other.tauntTimer, tauntDur);
      }
    }

    const enemyTower = state.towers[enemyTeam];
    if (
      enemyTower.hp > 0 &&
      Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y) <=
        slamRadius + enemyTower.radius
    ) {
      dealDamageToTower(
        state,
        team,
        enemyTower,
        enemyTower.x,
        enemyTower.y,
        slamDmg,
        'al',
        { isProjectile: false, fromUltimate: true }
      );
    }
  } else if (ult.kind === 'lantoin_vortex') {
    const dur = ult.durationSec ?? 3;
    const radius = ult.auraRadius ?? 155;
    const { x: vx, y: vy } = findBestEnemyClusterPoint(state, u, team, radius);

    const dxCast = vx - u.x;
    const dyCast = vy - u.y;
    const castDist = Math.hypot(dxCast, dyCast);
    const castAngle = castDist > 0.001 ? Math.atan2(dyCast, dxCast) : u.attackAngle;
    u.attackAngle = castAngle;
    if (Math.abs(dyCast) > 6) u.facingUp = dyCast < 0;
    if (Math.abs(dxCast) > 6) u.facingLeft = dxCast < 0;
    u.ultTimer = dur;

    state.projectiles.push({
      id: `p_${state.nextEntityId++}`,
      team,
      sourceKind: 'unit',
      sourceDefId: 'lantoin',
      style: 'lantoin_vortex_orb',
      x: u.x + Math.cos(castAngle) * (def.stats.hitRadius + 6),
      y: u.y + Math.sin(castAngle) * (def.stats.hitRadius + 6),
      targetX: vx,
      targetY: vy,
      targetId: null,
      speed: 440,
      damage: 0,
      splashRadius: 0,
      targetFilter: 'all',
      fromUltimate: true,
      spawnVortex: {
        radius,
        duration: dur,
        pullSpeed: ult.pullSpeed ?? 145,
        pullDelay: ult.pullDelaySec ?? 1.5,
        dps: scaled.auraDps ?? ult.auraDps ?? 45,
      },
    });
  } else if (ult.kind === 'elza_blizzard') {
    const dur = ult.durationSec ?? 3;
    const radius = ult.auraRadius ?? 125;
    const { x: bx, y: by } = findBestEnemyClusterPoint(state, u, team, radius);

    const dxCast = bx - u.x;
    const dyCast = by - u.y;
    const castDist = Math.hypot(dxCast, dyCast);
    const castAngle = castDist > 0.001 ? Math.atan2(dyCast, dxCast) : u.attackAngle;
    u.attackAngle = castAngle;
    if (Math.abs(dyCast) > 6) u.facingUp = dyCast < 0;
    if (Math.abs(dxCast) > 6) u.facingLeft = dxCast < 0;
    u.ultTimer = dur;

    state.zones.push({
      id: `z_${state.nextEntityId++}`,
      kind: 'elza_blizzard',
      team,
      sourceDefId: 'elza',
      sourceSkinId: u.skinId,
      x: bx,
      y: by,
      radius,
      remaining: dur,
      duration: dur,
      pullSpeed: 0,
      dps: scaled.auraDps ?? ult.auraDps ?? 24,
      tickTimer: 0.05,
      slowFactor: ult.slowFactor ?? 0.45,
    });

    pushFx(state, {
      type: 'blizzard',
      x: bx,
      y: by,
      team,
      sourceDefId: 'elza',
      sourceSkinId: u.skinId,
      radius,
      isUltimate: true,
    });
  } else if (ult.kind === 'yso_pounce_toss') {
    u.ultYsoActive = true;
    u.pounceReady = true;
    u.pounceWalkTimer = 0;
  } else if (ult.kind === 'pauwl_axe_dash') {
    const target = acquireUnitTarget(state, u);
    const enemyTeam: TeamId = team === 0 ? 1 : 0;
    const enemyTower = state.towers[enemyTeam];
    let dx = target.x - u.x;
    let dy = target.y - u.y;
    let dist = Math.hypot(dx, dy);
    if (dist < 0.001) {
      dx = enemyTower.x - u.x;
      dy = enemyTower.y - u.y;
      dist = Math.hypot(dx, dy);
    }
    const dirX = dist > 0.001 ? dx / dist : 0;
    const dirY = dist > 0.001 ? dy / dist : team === 0 ? -1 : 1;
    const dashDist = ult.dashDistance ?? 135;
    const dashDur = ult.dashDuration ?? 0.22;
    const dashSpeed = dashDist / dashDur;

    u.dashTimer = dashDur;
    u.dashDuration = dashDur;
    u.dashVx = dirX * dashSpeed;
    u.dashVy = dirY * dashSpeed;
    u.dashDamage = Math.round(scaled.damage * (ult.damageMultiplier ?? 3.6));
    u.dashWidth = ult.dashWidth ?? 34;
    u.dashHitIds = [];
    u.isWindingUp = false;
    u.windupTimer = 0;
    u.attackAngle = Math.atan2(dirY, dirX);
    if (Math.abs(dirY) > 0.1) u.facingUp = dirY < 0;
    if (Math.abs(dirX) > 0.1) u.facingLeft = dirX < 0;

    pushFx(state, {
      type: 'pauwl_dash',
      x: u.x,
      y: u.y,
      team,
      sourceDefId: 'pauwl',
      sourceSkinId: u.skinId,
      radius: dashDist,
      isUltimate: true,
    });
  } else if (ult.kind === 'eeve_guardian_blessing') {
    const dur = ult.durationSec ?? 4;
    const radius = ult.auraRadius ?? 220;
    const ally = findEeveUltTarget(state, u, team, radius);
    if (!ally) return false;

    const dxCast = ally.x - u.x;
    const dyCast = ally.y - u.y;
    const castDist = Math.hypot(dxCast, dyCast);
    if (castDist > 0.001) {
      u.attackAngle = Math.atan2(dyCast, dxCast);
      if (Math.abs(dyCast) > 6) u.facingUp = dyCast < 0;
      if (Math.abs(dxCast) > 6) u.facingLeft = dxCast < 0;
    }

    u.ultTimer = dur;
    ally.damageBuffMultiplier = Math.max(
      ally.damageBuffMultiplier,
      ult.damageMultiplier ?? 1.25
    );
    ally.damageBuffTimer = Math.max(ally.damageBuffTimer, dur);
    ally.attackSpeedBuffMultiplier = Math.max(
      ally.attackSpeedBuffMultiplier,
      ult.attackSpeedMultiplier ?? 1.25
    );
    ally.attackSpeedBuffTimer = Math.max(ally.attackSpeedBuffTimer, dur);
    ally.undyingTimer = Math.max(ally.undyingTimer, dur);

    pushFx(state, {
      type: 'eeve_blessing',
      fromX: u.x,
      fromY: u.y,
      x: ally.x,
      y: ally.y,
      team,
      sourceDefId: 'eeve',
      sourceSkinId: u.skinId,
      radius: 44,
      isUltimate: true,
    });
  } else if (ult.kind === 'batys_clone') {
    const arena = getArenaDef(state.arenaId);
    let offsetX = u.x > ARENA_WIDTH / 2 ? -22 : 22;
    let offsetY = 0;

    if (
      arena.riverKind !== 'none' &&
      u.y >= arena.riverYMin - 4 &&
      u.y <= arena.riverYMax + 4 &&
      arena.bridges.length > 0
    ) {
      let nearestBridge = arena.bridges[0]!;
      let bestBridgeDist = Math.abs(u.x - nearestBridge.x);
      for (const b of arena.bridges) {
        const d = Math.abs(u.x - b.x);
        if (d < bestBridgeDist) {
          bestBridgeDist = d;
          nearestBridge = b;
        }
      }
      const minBx = nearestBridge.x - nearestBridge.width / 2 + def.stats.hitRadius;
      const maxBx = nearestBridge.x + nearestBridge.width / 2 - def.stats.hitRadius;
      if (u.x + offsetX < minBx || u.x + offsetX > maxBx) {
        if (u.x - offsetX >= minBx && u.x - offsetX <= maxBx) {
          offsetX = -offsetX;
        } else {
          offsetX = 0;
          offsetY = team === 0 ? 18 : -18;
        }
      }
    }

    const cx = Math.max(
      def.stats.hitRadius + 12,
      Math.min(ARENA_WIDTH - def.stats.hitRadius - 12, u.x + offsetX)
    );
    const cy = Math.max(
      def.stats.hitRadius + 12,
      Math.min(ARENA_HEIGHT - def.stats.hitRadius - 12, u.y + offsetY)
    );

    const clone: UnitState = {
      id: `u_${state.nextEntityId++}`,
      defId: u.defId,
      ...(u.skinId ? { skinId: u.skinId } : {}),
      team: u.team,
      level: u.level,
      x: cx,
      y: cy,
      vx: 0,
      vy: 0,
      hp: u.hp,
      maxHp: u.maxHp,
      shieldHp: u.shieldHp,
      maxShieldHp: u.maxShieldHp,
      shieldTimer: u.shieldTimer,
      damageBuffTimer: u.damageBuffTimer,
      damageBuffMultiplier: u.damageBuffMultiplier,
      attackSpeedBuffTimer: u.attackSpeedBuffTimer,
      attackSpeedBuffMultiplier: u.attackSpeedBuffMultiplier,
      undyingTimer: u.undyingTimer,
      animState: 'idle',
      facingUp: u.facingUp,
      facingLeft: u.facingLeft,
      targetId: u.targetId,
      attackCooldown: 0,
      windupTimer: 0,
      isWindingUp: false,
      attackAngle: u.attackAngle,
      hitFlash: 0,
      spawnAge: 0,
      ultTimer: 0.65,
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
      rampTargetId: null,
      rampStacks: 0,
      axeHand: 0,
      dashTimer: 0,
      dashDuration: 0,
      dashVx: 0,
      dashVy: 0,
      dashDamage: 0,
      dashWidth: 0,
      dashHitIds: [],
      ...(u.pveStatMult !== undefined ? { pveStatMult: u.pveStatMult } : {}),
      ...(u.nearbyAlliesCount !== undefined
        ? { nearbyAlliesCount: u.nearbyAlliesCount }
        : {}),
    };

    u.ultTimer = Math.max(u.ultTimer, 0.65);
    state.units.push(clone);

    pushFx(state, {
      type: 'batys_clone',
      fromX: u.x,
      fromY: u.y,
      x: clone.x,
      y: clone.y,
      team,
      sourceDefId: 'batys',
      sourceSkinId: u.skinId,
      radius: 34,
      isUltimate: true,
    });
  } else if (ult.kind === 'samael_meteor_ascension') {
    const dur = ult.durationSec ?? 8;
    const meteorRadius = ult.meteorRadius ?? ult.auraRadius ?? 88;
    const castRange = def.stats.range + def.stats.hitRadius;
    const enemyTeam: TeamId = team === 0 ? 1 : 0;

    // 1. Ascension en vol pendant la durée de l'ultime
    u.ultTimer = Math.max(u.ultTimer, dur);
    u.flyingTimer = Math.max(u.flyingTimer ?? 0, dur);

    // 2. Soin de 30% des PV manquants
    const missingHp = Math.max(0, u.maxHp - u.hp);
    const healAmt = Math.round(missingHp * (ult.healMissingHpRatio ?? 0.3));
    if (healAmt > 0) {
      u.hp = Math.min(u.maxHp, u.hp + healAmt);
      player.stats.totalHealingDone += healAmt;
      ensureUnitStats(player.stats, defId).healingDone += healAmt;
      pushFx(state, {
        type: 'heal',
        x: u.x,
        y: u.y,
        team,
        sourceDefId: 'samael',
        value: healAmt,
        isUltimate: true,
      });
    }

    // 3. Choix du point à portée (y compris sur Samaël lui-même) concentrant le plus d'ennemis
    const visibleEnemies = state.units.filter(
      (other) =>
        other.team === enemyTeam &&
        other.hp > 0 &&
        !isUnitStealthed(other) &&
        !isUnitSubmerged(other) &&
        !isUnitFadingOut(other)
    );
    const enemyTower = state.towers[enemyTeam];
    const clampToCastRange = (tx: number, ty: number): { x: number; y: number } => {
      const dx = tx - u.x;
      const dy = ty - u.y;
      const d = Math.hypot(dx, dy);
      const rx = d > castRange && d > 0.001 ? u.x + (dx / d) * castRange : tx;
      const ry = d > castRange && d > 0.001 ? u.y + (dy / d) * castRange : ty;
      return {
        x: Math.max(24, Math.min(ARENA_WIDTH - 24, rx)),
        y: Math.max(24, Math.min(ARENA_HEIGHT - 24, ry)),
      };
    };

    const candidates: Array<{ x: number; y: number }> = [{ x: u.x, y: u.y }];
    for (const e of visibleEnemies) {
      const eDef = getCharacterDef(e.defId);
      if (Math.hypot(e.x - u.x, e.y - u.y) <= castRange + eDef.stats.hitRadius) {
        candidates.push(clampToCastRange(e.x, e.y));
      }
    }
    if (
      enemyTower.hp > 0 &&
      Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y) <=
        castRange + enemyTower.radius
    ) {
      candidates.push(clampToCastRange(enemyTower.x, enemyTower.y));
    }

    const evaluatePoint = (px: number, py: number) => {
      let count = 0;
      let totalHp = 0;
      const hitUnits: UnitState[] = [];
      for (const e of visibleEnemies) {
        const eDef = getCharacterDef(e.defId);
        if (Math.hypot(e.x - px, e.y - py) <= meteorRadius + eDef.stats.hitRadius) {
          count += 1;
          totalHp += e.hp;
          hitUnits.push(e);
        }
      }
      const hitsTower =
        enemyTower.hp > 0 &&
        Math.hypot(enemyTower.x - px, enemyTower.y - py) <=
          meteorRadius + enemyTower.radius;
      const distFromSelf = Math.hypot(px - u.x, py - u.y);
      const score =
        count * 10000 +
        (hitsTower ? 2500 : 0) +
        totalHp * 0.05 -
        distFromSelf * 0.1;
      return { count, hitsTower, score, hitUnits };
    };

    let bestPt = { x: u.x, y: u.y };
    let bestEval = evaluatePoint(u.x, u.y);
    for (const cand of candidates) {
      const ev = evaluatePoint(cand.x, cand.y);
      if (ev.score > bestEval.score) {
        bestEval = ev;
        bestPt = cand;
      }
    }

    // Affiner au barycentre du cluster si cela touche autant ou plus d'ennemis dans la portée
    if (bestEval.hitUnits.length >= 2) {
      const cx =
        bestEval.hitUnits.reduce((sum, e) => sum + e.x, 0) /
        bestEval.hitUnits.length;
      const cy =
        bestEval.hitUnits.reduce((sum, e) => sum + e.y, 0) /
        bestEval.hitUnits.length;
      const clampedCentroid = clampToCastRange(cx, cy);
      const centroidEval = evaluatePoint(clampedCentroid.x, clampedCentroid.y);
      if (centroidEval.count >= bestEval.count) {
        bestPt = clampedCentroid;
      }
    }

    const meteorDamage = Math.round(
      scaled.damage * (ult.damageMultiplier ?? 3.6)
    );
    applyDamage(
      state,
      team,
      null,
      bestPt.x,
      bestPt.y,
      meteorDamage,
      meteorRadius,
      'all',
      'samael',
      { isProjectile: false, fromUltimate: true, sourceSkinId: u.skinId }
    );
    applyRadialKnockback(
      state,
      team,
      bestPt.x,
      bestPt.y,
      meteorRadius,
      ult.knockbackDist ?? 108,
      0.36,
      'all'
    );

    const dxCast = bestPt.x - u.x;
    const dyCast = bestPt.y - u.y;
    if (Math.hypot(dxCast, dyCast) > 4) {
      u.attackAngle = Math.atan2(dyCast, dxCast);
      if (Math.abs(dyCast) > 6) u.facingUp = dyCast < 0;
      if (Math.abs(dxCast) > 6) u.facingLeft = dxCast < 0;
    }

    pushFx(state, {
      type: 'samael_meteor',
      fromX: u.x,
      fromY: u.y,
      x: bestPt.x,
      y: bestPt.y,
      team,
      sourceDefId: 'samael',
      sourceSkinId: u.skinId,
      radius: meteorRadius,
      isUltimate: true,
    });
  }

  pushFx(state, {
    type: 'ultimate_activate',
    x: u.x,
    y: u.y,
    team,
    sourceDefId: defId,
    sourceSkinId: u.skinId,
    radius: def.stats.hitRadius * 2.2,
  });

  return true;
}

export function stepDrogonInfernoFx(
  state: GameState,
  unit: UnitState,
  dt: number
): void {
  if (!isUnitDrogonInferno(unit)) return;
  const def = getCharacterDef(unit.defId);
  unit.ultTickTimer -= dt;
  if (unit.ultTickTimer <= 0) {
    unit.ultTickTimer = 0.45;
    const auraR = def.ultimate?.auraRadius ?? 68;
    pushFx(state, {
      type: 'flame_geyser',
      x: unit.x,
      y: unit.y,
      team: unit.team,
      sourceDefId: 'drogon',
      radius: auraR,
      isUltimate: true,
    });
  }
}
