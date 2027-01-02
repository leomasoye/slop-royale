import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  TOWER_PROJECTILE_SPEED,
} from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import type { TargetFilter, TargetLayer } from '../characters/types.js';
import {
  getCardStatMultiplier,
  getScaledCharacterStats,
} from '../progression/scaling.js';
import { getPveStageDef } from '../pve/stages.js';
import {
  applySlow,
  ensureUnitStats,
  getUnitLayer,
  isBaseAssaultTowerShielded,
  isStaticUnit,
  isUnitFadingOut,
  isUnitFlying,
  isUnitStealthed,
  isUnitSubmerged,
  pushFx,
} from './state.js';
import { stepUnitMovement } from './movement.js';
import type {
  GameState,
  ProjectileState,
  TeamId,
  TowerState,
  UnitState,
} from './types.js';

export interface ResolvedTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  isTower: boolean;
}

export interface DamageOptions {
  isProjectile?: boolean;
  fromUltimate?: boolean;
  isPoison?: boolean;
  sourceSkinId?: string;
}

export function matchesTargetFilter(
  layer: TargetLayer,
  filter: TargetFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'ground') return layer === 'ground';
  if (filter === 'air') return layer === 'air';
  return false;
}

export function matchesSplashFilter(
  layer: TargetLayer,
  filter: TargetFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'air') return layer === 'air';
  return layer === 'ground';
}

export function resolveTargetById(
  state: GameState,
  targetId: string
): ResolvedTarget | null {
  if (targetId === 'tower_0') {
    const t = state.towers[0];
    return t.hp > 0
      ? { id: 'tower_0', x: t.x, y: t.y, radius: t.radius, isTower: true }
      : null;
  }
  if (targetId === 'tower_1') {
    if (isBaseAssaultTowerShielded(state)) return null;
    const t = state.towers[1];
    return t.hp > 0
      ? { id: 'tower_1', x: t.x, y: t.y, radius: t.radius, isTower: true }
      : null;
  }
  const u = state.units.find((unit) => unit.id === targetId && unit.hp > 0);
  if (!u || isUnitSubmerged(u)) return null;
  const def = getCharacterDef(u.defId);
  return {
    id: u.id,
    x: u.x,
    y: u.y,
    radius: def.stats.hitRadius,
    isTower: false,
  };
}

export function acquireUnitTarget(
  state: GameState,
  unit: UnitState
): ResolvedTarget {
  const def = getCharacterDef(unit.defId);
  const enemyTeam: TeamId = unit.team === 0 ? 1 : 0;
  const enemyTower = state.towers[enemyTeam];
  const enemyTowerTarget: ResolvedTarget = {
    id: `tower_${enemyTeam}`,
    x: enemyTower.x,
    y: enemyTower.y,
    radius: enemyTower.radius,
    isTower: true,
  };

  if (def.targeting.targets === 'buildings') {
    if (unit.team === 0 && isBaseAssaultTowerShielded(state)) {
      let bestRelic: UnitState | null = null;
      let bestRelicDist = Number.POSITIVE_INFINITY;
      for (const u of state.units) {
        if (u.team !== 1 || !u.isBoss || u.hp <= 0 || isUnitSubmerged(u)) continue;
        const d = Math.hypot(u.x - unit.x, u.y - unit.y);
        if (d < bestRelicDist) {
          bestRelicDist = d;
          bestRelic = u;
        }
      }
      if (bestRelic) {
        const relicDef = getCharacterDef(bestRelic.defId);
        return {
          id: bestRelic.id,
          x: bestRelic.x,
          y: bestRelic.y,
          radius: relicDef.stats.hitRadius,
          isTower: false,
        };
      }
    }
    if (state.pveState && state.pveState.kind !== 'base_assault' && unit.team === 0) {
      let bestBoss: UnitState | null = null;
      let bestBossDist = Number.POSITIVE_INFINITY;
      for (const u of state.units) {
        if (u.team !== 1 || !u.isBoss || u.hp <= 0 || isUnitSubmerged(u)) continue;
        const d = Math.hypot(u.x - unit.x, u.y - unit.y);
        if (d < bestBossDist) {
          bestBossDist = d;
          bestBoss = u;
        }
      }
      if (bestBoss) {
        const bossDef = getCharacterDef(bestBoss.defId);
        return {
          id: bestBoss.id,
          x: bestBoss.x,
          y: bestBoss.y,
          radius: bossDef.stats.hitRadius,
          isTower: false,
        };
      }
      const arenaDef = getArenaDef(state.arenaId);
      if (arenaDef.noTowers) {
        return {
          id: 'rally_point',
          x: Math.max(48, Math.min(ARENA_WIDTH - 48, unit.x)),
          y: Math.max(170, Math.min(ARENA_HEIGHT - 170, unit.y)),
          radius: 12,
          isTower: false,
        };
      }
      if (state.pveState.kind === 'wave_defense') {
        if (arenaDef.riverKind === 'none') {
          return {
            id: 'retreat_north',
            x: unit.x,
            y: 120,
            radius: 10,
            isTower: false,
          };
        }
        const bridges = arenaDef.bridges;
        let nearest = bridges[0];
        for (const b of bridges) {
          if (!nearest || Math.abs(unit.x - b.x) < Math.abs(unit.x - nearest.x)) {
            nearest = b;
          }
        }
        return {
          id: 'retreat_north',
          x: nearest?.x ?? 270,
          y: 260,
          radius: 10,
          isTower: false,
        };
      }
    }
    if (unit.team === 0 && isBaseAssaultTowerShielded(state)) {
    let bestRelic: UnitState | null = null;
    let bestRelicDist = Number.POSITIVE_INFINITY;
    for (const u of state.units) {
      if (u.team !== 1 || !u.isBoss || u.hp <= 0 || isUnitSubmerged(u)) continue;
      const d = Math.hypot(u.x - unit.x, u.y - unit.y);
      if (d < bestRelicDist) {
        bestRelicDist = d;
        bestRelic = u;
      }
    }
    if (bestRelic) {
      const relicDef = getCharacterDef(bestRelic.defId);
      return {
        id: bestRelic.id,
        x: bestRelic.x,
        y: bestRelic.y,
        radius: relicDef.stats.hitRadius,
        isTower: false,
      };
    }
  }

  return enemyTowerTarget;
  }

  if (unit.tauntTimer > 0 && unit.tauntTargetId) {
    const taunter = state.units.find(
      (other) =>
        other.id === unit.tauntTargetId &&
        other.team === enemyTeam &&
        other.hp > 0 &&
        !isUnitStealthed(other)
    );
    if (taunter) {
      const taunterDef = getCharacterDef(taunter.defId);
      if (matchesTargetFilter(getUnitLayer(taunter), def.targeting.targets)) {
        return {
          id: taunter.id,
          x: taunter.x,
          y: taunter.y,
          radius: taunterDef.stats.hitRadius,
          isTower: false,
        };
      }
    } else {
      unit.tauntTargetId = null;
      unit.tauntTimer = 0;
    }
  }

  let bestTarget: ResolvedTarget | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const other of state.units) {
    if (
      other.team !== enemyTeam ||
      other.hp <= 0 ||
      isUnitStealthed(other) ||
      isUnitSubmerged(other) ||
      isUnitFadingOut(other)
    ) {
      continue;
    }
    const otherDef = getCharacterDef(other.defId);
    if (!matchesTargetFilter(getUnitLayer(other), def.targeting.targets)) {
      continue;
    }

    const dist = Math.hypot(other.x - unit.x, other.y - unit.y);
    const maxAggro =
      unit.targetId === other.id
        ? def.stats.aggroRadius * 1.15
        : def.stats.aggroRadius;
    if (dist > maxAggro) continue;

    // Légère préférence pour la cible actuelle pour éviter les changements incessants
    const stickyBonus = unit.isBoss ? 45 : 14;
    const score = unit.targetId === other.id ? dist - stickyBonus : dist;
    if (score < bestScore) {
      bestScore = score;
      bestTarget = {
        id: other.id,
        x: other.x,
        y: other.y,
        radius: otherDef.stats.hitRadius,
        isTower: false,
      };
    }
  }

  if (bestTarget) {
    return bestTarget;
  }

  if (state.pveState && state.pveState.kind !== 'base_assault') {
    if (unit.team === 0) {
      if (
        state.pveState.kind === 'boss_raid' ||
        state.pveState.kind === 'double_relic' ||
        state.pveState.kind === 'plant_hunt'
      ) {
        let bestBoss: UnitState | null = null;
        let bestBossDist = Number.POSITIVE_INFINITY;
        for (const u of state.units) {
          if (u.team !== 1 || !u.isBoss || u.hp <= 0 || isUnitSubmerged(u)) continue;
          const d = Math.hypot(u.x - unit.x, u.y - unit.y);
          if (d < bestBossDist) {
            bestBossDist = d;
            bestBoss = u;
          }
        }
        if (bestBoss) {
          const bossDef = getCharacterDef(bestBoss.defId);
          return {
            id: bestBoss.id,
            x: bestBoss.x,
            y: bestBoss.y,
            radius: bossDef.stats.hitRadius,
            isTower: false,
          };
        }
      }
      const arenaDef = getArenaDef(state.arenaId);
      if (arenaDef.noTowers) {
        return {
          id: 'rally_point',
          x: Math.max(48, Math.min(ARENA_WIDTH - 48, unit.x)),
          y: Math.max(170, Math.min(ARENA_HEIGHT - 170, unit.y)),
          radius: 12,
          isTower: false,
        };
      }
      if (arenaDef.riverKind === 'none') {
        return {
          id: 'retreat_north',
          x: unit.x,
          y: 120,
          radius: 10,
          isTower: false,
        };
      }
      const bridges = arenaDef.bridges;
      let nearest = bridges[0];
      for (const b of bridges) {
        if (!nearest || Math.abs(unit.x - b.x) < Math.abs(unit.x - nearest.x)) {
          nearest = b;
        }
      }
      return {
        id: 'retreat_north',
        x: nearest?.x ?? 270,
        y: 260,
        radius: 10,
        isTower: false,
      };
    }

    if (unit.team === 1 && unit.isBoss && !isStaticUnit(def)) {
      return {
        id: 'rally_point',
        x: 270,
        y: 235,
        radius: 12,
        isTower: false,
      };
    }
  }

  if (unit.team === 0 && isBaseAssaultTowerShielded(state)) {
    let bestRelic: UnitState | null = null;
    let bestRelicDist = Number.POSITIVE_INFINITY;
    for (const u of state.units) {
      if (u.team !== 1 || !u.isBoss || u.hp <= 0 || isUnitSubmerged(u)) continue;
      const d = Math.hypot(u.x - unit.x, u.y - unit.y);
      if (d < bestRelicDist) {
        bestRelicDist = d;
        bestRelic = u;
      }
    }
    if (bestRelic) {
      const relicDef = getCharacterDef(bestRelic.defId);
      return {
        id: bestRelic.id,
        x: bestRelic.x,
        y: bestRelic.y,
        radius: relicDef.stats.hitRadius,
        isTower: false,
      };
    }
  }

  return enemyTowerTarget;
}

export function acquireHealTarget(
  state: GameState,
  unit: UnitState
): ResolvedTarget | null {
  const def = getCharacterDef(unit.defId);
  if (!def.behaviors?.healAmount) return null;

  const healRange = def.behaviors.healRange ?? def.stats.range;
  const searchRadius = def.behaviors.healSearchRadius ?? 250;
  const supportsOverheal = Boolean(
    def.behaviors.overhealShield || def.behaviors.overhealDamageBoost
  );
  let bestTarget: ResolvedTarget | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const other of state.units) {
    if (
      other.team !== unit.team ||
      other.id === unit.id ||
      other.hp <= 0 ||
      isUnitFadingOut(other)
    ) {
      continue;
    }

    const isInjured = other.hp < other.maxHp;
    if (!isInjured && !supportsOverheal) {
      continue;
    }

    const otherDef = getCharacterDef(other.defId);
    const centerDist = Math.hypot(other.x - unit.x, other.y - unit.y);
    if (centerDist > searchRadius) continue;

    const effectiveDist = Math.max(
      0,
      centerDist - otherDef.stats.hitRadius - def.stats.hitRadius
    );
    const inRange = effectiveDist <= healRange;
    const hpRatio = other.hp / Math.max(1, other.maxHp);
    const stickyBonus = unit.targetId === other.id ? -8 : 0;

    let score: number;
    if (isInjured) {
      score = (inRange ? 0 : 1000) + hpRatio * 100 + effectiveDist * 0.05 + stickyBonus;
    } else {
      const maxCap = def.behaviors.overhealShield?.maxShield ?? 0;
      const alreadyBuffedAndShielded =
        other.damageBuffTimer > 0.6 &&
        (maxCap <= 0 || other.shieldHp >= maxCap * 0.85);
      score =
        (inRange ? 250 : 1250) +
        (alreadyBuffedAndShielded ? 120 : 0) +
        effectiveDist * 0.05 +
        stickyBonus;
    }

    if (score < bestScore) {
      bestScore = score;
      bestTarget = {
        id: other.id,
        x: other.x,
        y: other.y,
        radius: otherDef.stats.hitRadius,
        isTower: false,
      };
    }
  }

  return bestTarget;
}

export function findSecondaryTargetsInRange(
  state: GameState,
  unit: UnitState,
  primaryTargetId: string,
  maxExtra: number
): ResolvedTarget[] {
  if (maxExtra <= 0) return [];
  const def = getCharacterDef(unit.defId);
  if (def.targeting.targets === 'buildings') return [];

  const enemyTeam: TeamId = unit.team === 0 ? 1 : 0;
  const candidates: Array<{ target: ResolvedTarget; dist: number }> = [];

  for (const other of state.units) {
    if (
      other.team !== enemyTeam ||
      other.hp <= 0 ||
      other.id === primaryTargetId ||
      isUnitStealthed(other) ||
      isUnitSubmerged(other) ||
      isUnitFadingOut(other)
    ) {
      continue;
    }
    const otherDef = getCharacterDef(other.defId);
    if (!matchesTargetFilter(getUnitLayer(other), def.targeting.targets)) {
      continue;
    }
    const centerDist = Math.hypot(other.x - unit.x, other.y - unit.y);
    const effectiveDist = Math.max(
      0,
      centerDist - otherDef.stats.hitRadius - def.stats.hitRadius
    );
    if (effectiveDist <= def.stats.range) {
      candidates.push({
        dist: effectiveDist,
        target: {
          id: other.id,
          x: other.x,
          y: other.y,
          radius: otherDef.stats.hitRadius,
          isTower: false,
        },
      });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  const picked = candidates.slice(0, maxExtra).map((c) => c.target);

  if (picked.length < maxExtra) {
    const enemyTower = state.towers[enemyTeam];
    const towerId = `tower_${enemyTeam}`;
    const towerShielded = enemyTeam === 1 && isBaseAssaultTowerShielded(state);
    if (primaryTargetId !== towerId && enemyTower.hp > 0 && !towerShielded) {
      const towerCenterDist = Math.hypot(enemyTower.x - unit.x, enemyTower.y - unit.y);
      const towerEffectiveDist = Math.max(
        0,
        towerCenterDist - enemyTower.radius - def.stats.hitRadius
      );
      if (towerEffectiveDist <= def.stats.range) {
        picked.push({
          id: towerId,
          x: enemyTower.x,
          y: enemyTower.y,
          radius: enemyTower.radius,
          isTower: true,
        });
      }
    }
  }

  return picked;
}

export function addUltimateCharge(
  state: GameState,
  team: TeamId,
  sourceDefId: string | undefined,
  actualDamage: number,
  killed: boolean,
  fromUltimate?: boolean
): void {
  if (!sourceDefId || fromUltimate) return;
  const player = state.players[team];
  if (!player.deck.includes(sourceDefId)) return;
  const def = getCharacterDef(sourceDefId);
  if (!def.ultimate) return;

  const cardLevel = player.cardLevels[sourceDefId] ?? 1;
  const normalizedDamage =
    actualDamage / Math.max(1, getCardStatMultiplier(cardLevel));
  const gain =
    normalizedDamage * def.ultimate.chargePerDamage +
    (killed ? def.ultimate.chargePerKill : 0);
  if (gain <= 0) return;

  const prev = player.ultimateCharges[sourceDefId] ?? 0;
  player.ultimateCharges[sourceDefId] = Math.min(
    def.ultimate.maxCharge,
    prev + gain
  );
}

export function dealDamageToTower(
  state: GameState,
  attackerTeam: TeamId,
  tower: TowerState,
  impactX: number,
  impactY: number,
  rawDamage: number,
  sourceDefId?: string,
  options?: DamageOptions
): void {
  if (tower.hp <= 0) return;
  if (tower.team === 1 && isBaseAssaultTowerShielded(state)) {
    pushFx(state, {
      type: 'hit',
      x: impactX,
      y: impactY,
      team: attackerTeam,
      sourceDefId,
      value: 0,
      shielded: true,
    });
    return;
  }
  const finalDamage = Math.max(1, Math.round(rawDamage));
  const prevHp = tower.hp;
  tower.hp = Math.max(0, prevHp - finalDamage);
  tower.hitFlash = 0.14;
  const actualDamage = prevHp - tower.hp;

  const stats = state.players[attackerTeam].stats;
  stats.totalDamageDealt += actualDamage;
  stats.towerDamageDealt += actualDamage;
  if (sourceDefId) {
    const unitStats = ensureUnitStats(stats, sourceDefId);
    unitStats.damageDealt += actualDamage;
    unitStats.towerDamage += actualDamage;
  }

  addUltimateCharge(
    state,
    attackerTeam,
    sourceDefId,
    actualDamage,
    false,
    options?.fromUltimate
  );

  const resolvedSkinId =
    options?.sourceSkinId ??
    (sourceDefId ? state.players[attackerTeam].equippedSkins[sourceDefId] : undefined);

  pushFx(state, {
    type: 'tower_hit',
    x: impactX,
    y: impactY,
    team: attackerTeam,
    sourceDefId,
    sourceSkinId: resolvedSkinId,
    value: finalDamage,
    isUltimate: options?.fromUltimate,
    isPoison: options?.isPoison,
  });
}

export function dealDamageToUnit(
  state: GameState,
  attackerTeam: TeamId,
  targetUnit: UnitState,
  rawDamage: number,
  sourceDefId?: string,
  options?: DamageOptions
): void {
  if (targetUnit.hp <= 0 || isUnitSubmerged(targetUnit)) return;

  if (targetUnit.wormLinkBossId) {
    const boss = state.units.find(
      (u) => u.id === targetUnit.wormLinkBossId && u.hp > 0
    );
    if (!boss) return;
    let adjustedRawDamage = rawDamage;
  if (
    targetUnit.defId === 'kraken' &&
    state.pveState?.kraken?.shellActive &&
    !options?.fromUltimate
  ) {
    const reduction =
      getPveStageDef(state.pveState.stageId)?.boss?.kraken?.shellDamageReduction ?? 0.25;
    adjustedRawDamage = Math.max(1, Math.round(rawDamage * (1 - reduction)));
  } else if (
    targetUnit.defId === 'leviathan' &&
    state.pveState?.leviathan?.phase === 'staggered'
  ) {
    adjustedRawDamage = Math.max(1, Math.round(rawDamage * 1.25));
  }

  const finalDamage = Math.max(1, Math.round(adjustedRawDamage));
    const prevHp = boss.hp;
    boss.hp = Math.max(0, prevHp - finalDamage);
    const actualDamage = prevHp - boss.hp;
    const killed = prevHp > 0 && boss.hp <= 0;
    boss.hitFlash = 0.14;
    targetUnit.hitFlash = 0.14;
    targetUnit.hp = boss.hp > 0 ? Math.max(1, boss.hp) : 0;

    if (actualDamage > 0) {
      const defenderStats = state.players[boss.team].stats;
      defenderStats.totalDamageTanked += actualDamage;
      ensureUnitStats(defenderStats, boss.defId).damageTanked += actualDamage;
    }

    const stats = state.players[attackerTeam].stats;
    stats.totalDamageDealt += actualDamage;
    if (killed) stats.unitsKilled += 1;
    if (sourceDefId) {
      const unitStats = ensureUnitStats(stats, sourceDefId);
      unitStats.damageDealt += actualDamage;
      if (killed) unitStats.kills += 1;
    }

    addUltimateCharge(
      state,
      attackerTeam,
      sourceDefId,
      actualDamage,
      killed,
      options?.fromUltimate
    );

    const resolvedSkinId =
      options?.sourceSkinId ??
      (sourceDefId ? state.players[attackerTeam].equippedSkins[sourceDefId] : undefined);

    pushFx(state, {
      type: 'hit',
      x: targetUnit.x,
      y: targetUnit.y,
      team: attackerTeam,
      sourceDefId,
      sourceSkinId: resolvedSkinId,
      value: finalDamage,
      shielded: false,
      isUltimate: options?.fromUltimate,
      isPoison: options?.isPoison,
    });
    return;
  }

  let adjustedRawDamage = rawDamage;
  if (
    targetUnit.defId === 'kraken' &&
    state.pveState?.kraken?.shellActive &&
    !options?.fromUltimate
  ) {
    const reduction =
      getPveStageDef(state.pveState.stageId)?.boss?.kraken?.shellDamageReduction ?? 0.25;
    adjustedRawDamage = Math.max(1, Math.round(rawDamage * (1 - reduction)));
  } else if (
    targetUnit.defId === 'leviathan' &&
    state.pveState?.leviathan?.phase === 'staggered'
  ) {
    adjustedRawDamage = Math.max(1, Math.round(rawDamage * 1.25));
  }

  const finalDamage = Math.max(1, Math.round(adjustedRawDamage));
  const shieldAbsorbed = Math.min(targetUnit.shieldHp, finalDamage);
  const shielded = shieldAbsorbed > 0;
  if (shielded) {
    targetUnit.shieldHp = Math.max(0, targetUnit.shieldHp - shieldAbsorbed);
    if (targetUnit.shieldHp <= 0) {
      targetUnit.shieldHp = 0;
      targetUnit.maxShieldHp = 0;
      if (targetUnit.defId === 'aleix') {
        targetUnit.ultTimer = 0;
      }
    }
  }

  const remainingDamage = finalDamage - shieldAbsorbed;
  const prevHp = targetUnit.hp;
  if (remainingDamage > 0) {
    const minHp = targetUnit.undyingTimer > 0 ? 1 : 0;
    targetUnit.hp = Math.max(minHp, prevHp - remainingDamage);
  }
  targetUnit.hitFlash = 0.14;
  const actualDamage = shieldAbsorbed + (prevHp - targetUnit.hp);
  const killed = prevHp > 0 && targetUnit.hp <= 0;

  if (actualDamage > 0) {
    const defenderDef = getCharacterDef(targetUnit.defId);
    const passive = defenderDef.behaviors?.passiveSelfHeal;
    if (passive) {
      targetUnit.passiveRegenDelayTimer = passive.delaySec;
      targetUnit.passiveRegenTickTimer = 0;
    }
    const defenderStats = state.players[targetUnit.team].stats;
    defenderStats.totalDamageTanked += actualDamage;
    ensureUnitStats(defenderStats, targetUnit.defId).damageTanked += actualDamage;
  }

  const stats = state.players[attackerTeam].stats;
  stats.totalDamageDealt += actualDamage;
  if (killed) stats.unitsKilled += 1;
  if (sourceDefId) {
    const unitStats = ensureUnitStats(stats, sourceDefId);
    unitStats.damageDealt += actualDamage;
    if (killed) unitStats.kills += 1;
  }

  addUltimateCharge(
    state,
    attackerTeam,
    sourceDefId,
    actualDamage,
    killed,
    options?.fromUltimate
  );

  if (actualDamage > 0 && targetUnit.hp > 0) {
    const targetDef = getCharacterDef(targetUnit.defId);
    const takenRate = targetDef.ultimate?.chargePerDamageTaken ?? 0;
    if (takenRate > 0 && targetDef.ultimate) {
      const targetPlayer = state.players[targetUnit.team];
      if (targetPlayer.deck.includes(targetUnit.defId)) {
        const prevCharge = targetPlayer.ultimateCharges[targetUnit.defId] ?? 0;
        const normalizedDamage =
          actualDamage / Math.max(1, getCardStatMultiplier(targetUnit.level));
        targetPlayer.ultimateCharges[targetUnit.defId] = Math.min(
          targetDef.ultimate.maxCharge,
          prevCharge + normalizedDamage * takenRate
        );
      }
    }
  }

  const resolvedSkinId =
    options?.sourceSkinId ??
    (sourceDefId ? state.players[attackerTeam].equippedSkins[sourceDefId] : undefined);

  pushFx(state, {
    type: 'hit',
    x: targetUnit.x,
    y: targetUnit.y,
    team: attackerTeam,
    sourceDefId,
    sourceSkinId: resolvedSkinId,
    value: finalDamage,
    shielded,
    isUltimate: options?.fromUltimate,
    isPoison: options?.isPoison,
  });
}

export function applyDamage(
  state: GameState,
  attackerTeam: TeamId,
  targetId: string | null,
  impactX: number,
  impactY: number,
  damage: number,
  splashRadius: number,
  targetFilter: TargetFilter,
  sourceDefId?: string,
  options?: DamageOptions
): void {
  const enemyTeam: TeamId = attackerTeam === 0 ? 1 : 0;

  if (targetId === `tower_${enemyTeam}`) {
    dealDamageToTower(
      state,
      attackerTeam,
      state.towers[enemyTeam],
      impactX,
      impactY,
      damage,
      sourceDefId,
      options
    );
  } else if (targetId) {
    const targetUnit = state.units.find((u) => u.id === targetId && u.hp > 0);
    if (targetUnit) {
      dealDamageToUnit(state, attackerTeam, targetUnit, damage, sourceDefId, options);
    }
  }

  const hitShailudMaster = new Set<string>();
  if (targetId) {
    const primaryUnit = state.units.find((u) => u.id === targetId);
    if (
      primaryUnit &&
      (primaryUnit.defId === 'shailud' || primaryUnit.defId === 'shailud_segment')
    ) {
      hitShailudMaster.add('shailud_master');
    }
  }

  if (splashRadius > 0) {
    pushFx(state, {
      type: 'splash',
      x: impactX,
      y: impactY,
      team: attackerTeam,
      sourceDefId,
      radius: splashRadius,
      isUltimate: options?.fromUltimate,
    });

    for (const other of state.units) {
      if (
        other.team !== enemyTeam ||
        other.hp <= 0 ||
        other.id === targetId ||
        isUnitSubmerged(other)
      ) {
        continue;
      }
      const isWormPart =
        other.defId === 'shailud' || other.defId === 'shailud_segment';
      if (isWormPart && hitShailudMaster.has('shailud_master')) {
        continue;
      }
      const otherDef = getCharacterDef(other.defId);
      if (!matchesSplashFilter(getUnitLayer(other), targetFilter)) {
        continue;
      }
      const dist = Math.hypot(other.x - impactX, other.y - impactY);
      if (dist <= splashRadius + otherDef.stats.hitRadius) {
        if (isWormPart) hitShailudMaster.add('shailud_master');
        dealDamageToUnit(state, attackerTeam, other, damage, sourceDefId, options);
      }
    }

    const enemyTower = state.towers[enemyTeam];
    if (
      targetId !== `tower_${enemyTeam}` &&
      enemyTower.hp > 0 &&
      Math.hypot(enemyTower.x - impactX, enemyTower.y - impactY) <=
        splashRadius + enemyTower.radius
    ) {
      dealDamageToTower(
        state,
        attackerTeam,
        enemyTower,
        enemyTower.x,
        enemyTower.y,
        damage,
        sourceDefId,
        options
      );
    }
  }
}

export function stepUnitPoison(
  state: GameState,
  unit: UnitState,
  dt: number
): boolean {
  if (unit.poisonTimer <= 0 || unit.poisonTeam === null) return false;
  unit.poisonTimer = Math.max(0, unit.poisonTimer - dt);
  unit.poisonTickTimer -= dt;
  if (unit.poisonTickTimer <= 0) {
    unit.poisonTickTimer += 0.5;
    const tickDmg = Math.max(1, Math.round(unit.poisonDps * 0.5));
    dealDamageToUnit(state, unit.poisonTeam, unit, tickDmg, 'saasha', {
      isProjectile: false,
      fromUltimate: true,
      isPoison: true,
    });
  }
  if (unit.poisonTimer <= 0) {
    unit.poisonDps = 0;
    unit.poisonTeam = null;
    unit.poisonTickTimer = 0;
  }
  return unit.hp <= 0;
}

export function stepUnitPounce(
  state: GameState,
  unit: UnitState,
  target: ResolvedTarget,
  centerDist: number,
  dxTarget: number,
  dyTarget: number,
  effectiveDist: number,
  effDamage: number,
  effAttackInterval: number,
  slowMult: number,
  dt: number
): boolean {
  const def = getCharacterDef(unit.defId);
  const pounce = def.behaviors?.pounce;
  if (!pounce) return false;

  if (unit.pounceTimer > 0) {
    // Abort the leap if the original target died mid-pounce and targeting switched
    // to a distant target (e.g. enemy tower across the arena).
    if (effectiveDist > pounce.leapRange + 20) {
      unit.pounceTimer = 0;
      unit.pounceDuration = 0;
      unit.animState = 'idle';
      return false;
    }
    unit.animState = 'attack';
    unit.isWindingUp = false;
    unit.vx = 0;
    unit.vy = 0;
    unit.attackAngle =
      centerDist > 0.001 ? Math.atan2(dyTarget, dxTarget) : unit.attackAngle;
    if (Math.abs(dyTarget) > 6) {
      unit.facingUp = dyTarget < 0;
    }
    if (Math.abs(dxTarget) > 6) {
      unit.facingLeft = dxTarget < 0;
    }
    if (centerDist > 0.001) {
      const gap = Math.min(pounce.leapRange + 10, Math.max(0, effectiveDist - 2));
      const stepT = Math.min(dt, unit.pounceTimer);
      const stepDist = Math.min(gap, (gap * stepT) / unit.pounceTimer);
      unit.x += (dxTarget / centerDist) * stepDist;
      unit.y += (dyTarget / centerDist) * stepDist;
    }
    unit.pounceTimer -= dt;
    if (unit.pounceTimer <= 0) {
      unit.pounceTimer = 0;
      const isUltFrenzy = unit.ultYsoActive;
      applyDamage(
        state,
        unit.team,
        target.id,
        target.x,
        target.y,
        Math.round(effDamage * pounce.damageMultiplier),
        0,
        def.targeting.targets,
        unit.defId,
        { isProjectile: false, fromUltimate: isUltFrenzy, sourceSkinId: unit.skinId }
      );
      pushFx(state, {
        type: 'pounce_impact',
        x: target.x,
        y: target.y,
        team: unit.team,
        sourceDefId: unit.defId,
        sourceSkinId: unit.skinId,
        radius: isUltFrenzy ? 44 : 34,
        isUltimate: isUltFrenzy,
      });

      if (isUltFrenzy && !target.isTower) {
        const hitEnemy = state.units.find(
          (e) => e.id === target.id && e.hp > 0
        );
        if (hitEnemy && !isStaticUnit(hitEnemy.defId) && !hitEnemy.isBoss) {
          const kbDist = def.ultimate?.knockbackDist ?? 64;
          const kbDuration = 0.32;
          let kx = hitEnemy.x - unit.x;
          let ky = hitEnemy.y - unit.y;
          let kLen = Math.hypot(kx, ky);
          if (kLen < 0.001) {
            kx = 0;
            ky = unit.team === 0 ? -1 : 1;
            kLen = 1;
          }
          hitEnemy.knockbackTimer = kbDuration;
          hitEnemy.knockbackVx = (kx / kLen) * (kbDist / kbDuration);
          hitEnemy.knockbackVy = (ky / kLen) * (kbDist / kbDuration);
          hitEnemy.isWindingUp = false;
          hitEnemy.windupTimer = 0;
          pushFx(state, {
            type: 'yso_toss',
            x: hitEnemy.x,
            y: hitEnemy.y,
            team: unit.team,
            sourceDefId: unit.defId,
            sourceSkinId: unit.skinId,
            radius: 28,
            isUltimate: true,
          });
        }
        unit.pounceReady = true;
        unit.pounceWalkTimer = 0;
        unit.attackCooldown = 0.55 / Math.max(0.2, slowMult);
      } else {
        unit.pounceReady = false;
        unit.pounceWalkTimer = 0;
        unit.attackCooldown = effAttackInterval;
      }
    }
    return true;
  }

  if (
    (unit.pounceReady || (unit.ultYsoActive && !target.isTower)) &&
    unit.attackCooldown <= 0 &&
    effectiveDist <= pounce.leapRange
  ) {
    unit.pounceTimer = pounce.leapDuration;
    unit.pounceDuration = pounce.leapDuration;
    unit.attackAngle =
      centerDist > 0.001 ? Math.atan2(dyTarget, dxTarget) : unit.attackAngle;
    if (Math.abs(dyTarget) > 6) {
      unit.facingUp = dyTarget < 0;
    }
    if (Math.abs(dxTarget) > 6) {
      unit.facingLeft = dxTarget < 0;
    }
    unit.vx = 0;
    unit.vy = 0;
    unit.animState = 'attack';
    return true;
  }

  return false;
}

export function applyRadialKnockback(
  state: GameState,
  attackerTeam: TeamId,
  centerX: number,
  centerY: number,
  radius: number,
  knockbackDist: number,
  knockbackDuration: number,
  targetFilter: TargetFilter,
  fallbackDirX?: number,
  fallbackDirY?: number
): void {
  if (knockbackDist <= 0 || knockbackDuration <= 0) return;
  const enemyTeam: TeamId = attackerTeam === 0 ? 1 : 0;
  const speed = knockbackDist / Math.max(0.05, knockbackDuration);
  for (const other of state.units) {
    if (
      other.team !== enemyTeam ||
      other.hp <= 0 ||
      isUnitSubmerged(other) ||
      isStaticUnit(other.defId)
    ) {
      continue;
    }
    const otherDef = getCharacterDef(other.defId);
    if (!matchesSplashFilter(getUnitLayer(other), targetFilter)) {
      continue;
    }
    const dx = other.x - centerX;
    const dy = other.y - centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + otherDef.stats.hitRadius) continue;

    let nx: number;
    let ny: number;
    if (dist > 4) {
      nx = dx / dist;
      ny = dy / dist;
    } else if (
      fallbackDirX !== undefined &&
      fallbackDirY !== undefined &&
      Math.hypot(fallbackDirX, fallbackDirY) > 0.001
    ) {
      const flen = Math.hypot(fallbackDirX, fallbackDirY);
      nx = fallbackDirX / flen;
      ny = fallbackDirY / flen;
    } else {
      nx = 0;
      ny = attackerTeam === 0 ? -1 : 1;
    }

    other.knockbackTimer = Math.max(other.knockbackTimer, knockbackDuration);
    other.knockbackVx = nx * speed;
    other.knockbackVy = ny * speed;
  }
}

export function stepUnitDash(
  state: GameState,
  unit: UnitState,
  dt: number
): boolean {
  if (!(unit.dashTimer > 0)) return false;

  const prevX = unit.x;
  const prevY = unit.y;
  const stepDt = Math.min(dt, unit.dashTimer);
  unit.x = Math.max(18, Math.min(ARENA_WIDTH - 18, unit.x + unit.dashVx * stepDt));
  unit.y = Math.max(24, Math.min(ARENA_HEIGHT - 24, unit.y + unit.dashVy * stepDt));
  unit.vx = unit.dashVx;
  unit.vy = unit.dashVy;
  unit.animState = 'attack';
  if (Math.abs(unit.dashVy) > 6) {
    unit.facingUp = unit.dashVy < 0;
  }
  if (Math.abs(unit.dashVx) > 6) {
    unit.facingLeft = unit.dashVx < 0;
  }

  const segDx = unit.x - prevX;
  const segDy = unit.y - prevY;
  const segLenSq = segDx * segDx + segDy * segDy;
  const distToSegment = (px: number, py: number): number => {
    if (segLenSq < 0.0001) return Math.hypot(px - unit.x, py - unit.y);
    const t = Math.max(
      0,
      Math.min(1, ((px - prevX) * segDx + (py - prevY) * segDy) / segLenSq)
    );
    return Math.hypot(px - (prevX + segDx * t), py - (prevY + segDy * t));
  };

  const def = getCharacterDef(unit.defId);
  const enemyTeam: TeamId = unit.team === 0 ? 1 : 0;

  for (const other of state.units) {
    const isWormPart =
      other.defId === 'shailud' || other.defId === 'shailud_segment';
    if (
      other.team !== enemyTeam ||
      other.hp <= 0 ||
      isUnitStealthed(other) ||
      isUnitSubmerged(other) ||
      unit.dashHitIds.includes(other.id) ||
      (isWormPart && unit.dashHitIds.includes('shailud_master'))
    ) {
      continue;
    }
    const otherDef = getCharacterDef(other.defId);
    if (!matchesTargetFilter(getUnitLayer(other), def.targeting.targets)) {
      continue;
    }
    const dist = distToSegment(other.x, other.y);
    if (dist <= unit.dashWidth + otherDef.stats.hitRadius) {
      unit.dashHitIds.push(other.id);
      if (isWormPart) unit.dashHitIds.push('shailud_master');
      dealDamageToUnit(state, unit.team, other, unit.dashDamage, unit.defId, {
        isProjectile: false,
        fromUltimate: true,
      });
    }
  }

  const enemyTower = state.towers[enemyTeam];
  const towerId = `tower_${enemyTeam}`;
  if (
    enemyTower.hp > 0 &&
    !unit.dashHitIds.includes(towerId) &&
    distToSegment(enemyTower.x, enemyTower.y) <=
      unit.dashWidth + enemyTower.radius
  ) {
    unit.dashHitIds.push(towerId);
    dealDamageToTower(
      state,
      unit.team,
      enemyTower,
      enemyTower.x,
      enemyTower.y,
      unit.dashDamage,
      unit.defId,
      {
        isProjectile: false,
        fromUltimate: true,
      }
    );
  }

  unit.dashTimer = Math.max(0, unit.dashTimer - dt);
  if (unit.dashTimer <= 0) {
    unit.dashVx = 0;
    unit.dashVy = 0;
    unit.dashHitIds = [];
    unit.attackCooldown = 0.08;
  }

  return true;
}

export function fireBossBallista(
  state: GameState,
  boss: UnitState,
  effDamage: number,
  volleyCount = 1,
  damageRatio = 0.9,
  splashRadius = 64
): boolean {
  const enemyTeam: TeamId = boss.team === 0 ? 1 : 0;
  const candidates = state.units
    .filter(
      (u) =>
        u.team === enemyTeam &&
        u.hp > 0 &&
        !isUnitStealthed(u) &&
        !isUnitFadingOut(u) &&
        Math.hypot(u.x - boss.x, u.y - boss.y) <= 400
    )
    .sort(
      (a, b) =>
        b.y - a.y ||
        Math.hypot(b.x - boss.x, b.y - boss.y) -
          Math.hypot(a.x - boss.x, a.y - boss.y)
    );

  if (candidates.length === 0) {
    return false;
  }

  for (let i = 0; i < volleyCount; i++) {
    const tUnit = candidates[i] ?? candidates[0]!;
    const baseAngle = Math.atan2(tUnit.y - boss.y, tUnit.x - boss.x);
    const fanOffset =
      i >= candidates.length ? (i - (volleyCount - 1) / 2) * 0.22 : 0;
    const shotAngle = baseAngle + fanOffset;
    const spreadX = i >= candidates.length ? Math.cos(shotAngle) * 26 : 0;
    const spreadY = i >= candidates.length ? Math.sin(shotAngle) * 26 : 0;

    state.projectiles.push({
      id: `p_${state.nextEntityId++}`,
      team: boss.team,
      sourceKind: 'unit',
      sourceDefId: boss.defId,
      style: 'boss_ballista',
      x: boss.x + Math.cos(shotAngle) * 18,
      y: boss.y - 24 + Math.sin(shotAngle) * 18,
      targetX: tUnit.x + spreadX,
      targetY: tUnit.y + spreadY,
      targetId: tUnit.id,
      speed: 340,
      damage: Math.max(1, Math.round(effDamage * damageRatio)),
      splashRadius,
      targetFilter: 'all',
    });
  }

  return true;
}

export function fireBossSpike(
  state: GameState,
  boss: UnitState,
  target: ResolvedTarget,
  effDamage: number
): void {
  const phase = boss.bossPhase ?? 1;
  const spikeCount = phase >= 3 ? 3 : phase === 2 ? 2 : 1;
  const enemyTeam: TeamId = boss.team === 0 ? 1 : 0;

  // Collect up to spikeCount distinct targets in range (preferring primary target first)
  const targets: ResolvedTarget[] = [target];
  if (spikeCount > 1) {
    const others = state.units
      .filter(
        (u) =>
          u.team === enemyTeam &&
          u.hp > 0 &&
          u.id !== target.id &&
          !isUnitStealthed(u) &&
          !isUnitFadingOut(u) &&
          Math.hypot(u.x - boss.x, u.y - boss.y) <= 260
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - boss.x, a.y - boss.y) -
          Math.hypot(b.x - boss.x, b.y - boss.y)
      );
    for (const u of others) {
      if (targets.length >= spikeCount) break;
      const uDef = getCharacterDef(u.defId);
      targets.push({
        id: u.id,
        x: u.x,
        y: u.y,
        radius: uDef.stats.hitRadius,
        isTower: false,
      });
    }
  }

  for (let i = 0; i < spikeCount; i++) {
    const t = targets[i] ?? target;
    const baseAngle = Math.atan2(t.y - boss.y, t.x - boss.x);
    const fanOffset =
      i >= targets.length ? (i - (spikeCount - 1) / 2) * 0.18 : 0;
    const shotAngle = baseAngle + fanOffset;
    const spreadX = i >= targets.length ? Math.cos(shotAngle) * 18 : 0;
    const spreadY = i >= targets.length ? Math.sin(shotAngle) * 18 : 0;

    state.projectiles.push({
      id: `p_${state.nextEntityId++}`,
      team: boss.team,
      sourceKind: 'unit',
      sourceDefId: boss.defId,
      style: 'boss_spike',
      x: boss.x + Math.cos(shotAngle) * 14,
      y: boss.y - 22 + Math.sin(shotAngle) * 14,
      targetX: t.x + spreadX,
      targetY: t.y + spreadY,
      targetId: t.id,
      speed: 290,
      damage: Math.max(1, Math.round(effDamage * 0.42)),
      splashRadius: 18,
      targetFilter: 'all',
    });
  }
}

export function applyInstantHealCast(
  state: GameState,
  unit: UnitState,
  targetX: number,
  targetY: number,
  primaryTargetId: string,
  scaledHealAmount: number
): void {
  const def = getCharacterDef(unit.defId);
  const scaled = getScaledCharacterStats(def, unit.level);
  const splashR = def.behaviors?.healSplashRadius ?? 48;
  const healerStats = state.players[unit.team].stats;
  let totalHealApplied = 0;
  const isSelfCast = primaryTargetId === unit.id;

  for (const ally of state.units) {
    if (
      ally.team !== unit.team ||
      ally.hp <= 0 ||
      isUnitFadingOut(ally) ||
      (!isSelfCast && ally.id === unit.id)
    ) {
      continue;
    }
    const allyDef = getCharacterDef(ally.defId);
    const inArea =
      ally.id === primaryTargetId ||
      Math.hypot(ally.x - targetX, ally.y - targetY) <=
        splashR + allyDef.stats.hitRadius;
    if (!inArea) continue;

    if (ally.hp < ally.maxHp) {
      const actualHeal = Math.max(
        0,
        Math.min(ally.maxHp - ally.hp, Math.round(scaledHealAmount))
      );
      if (actualHeal > 0) {
        ally.hp += actualHeal;
        totalHealApplied += actualHeal;
        healerStats.totalHealingDone += actualHeal;
        ensureUnitStats(healerStats, unit.defId).healingDone += actualHeal;
        addUltimateCharge(state, unit.team, unit.defId, actualHeal, false, false);
      }
    } else if (ally.id !== unit.id || isSelfCast) {
      const overShield = def.behaviors?.overhealShield;
      if (overShield) {
        const addAmt = scaled.overhealShieldAmount ?? overShield.amount;
        const maxCap = scaled.overhealMaxShield ?? overShield.maxShield;
        const prevShield = ally.shieldHp;
        if (prevShield < maxCap) {
          ally.shieldHp = Math.min(maxCap, prevShield + addAmt);
        }
        const shieldGained = Math.max(0, ally.shieldHp - prevShield);
        ally.maxShieldHp = Math.max(ally.maxShieldHp, ally.shieldHp);
        ally.shieldTimer = Math.max(ally.shieldTimer, overShield.durationSec);
        const ultChargeAmt = Math.max(
          shieldGained,
          Math.round(scaledHealAmount * 0.35)
        );
        addUltimateCharge(state, unit.team, unit.defId, ultChargeAmt, false, false);
      }
      const dmgBoost = def.behaviors?.overhealDamageBoost;
      if (dmgBoost && !(ally.id === unit.id && def.behaviors?.canAttackEnemies === false)) {
        ally.damageBuffMultiplier = Math.max(
          ally.damageBuffMultiplier,
          dmgBoost.multiplier
        );
        ally.damageBuffTimer = Math.max(ally.damageBuffTimer, dmgBoost.durationSec);
      }
    }
  }

  pushFx(state, {
    type: 'heal',
    x: targetX,
    y: targetY,
    team: unit.team,
    sourceDefId: unit.defId,
    sourceSkinId: unit.skinId,
    radius: splashR,
    value: totalHealApplied,
  });
}

export function stepUnitPassiveSelfHeal(
  state: GameState,
  unit: UnitState,
  dt: number
): void {
  if (unit.hp <= 0) return;
  const def = getCharacterDef(unit.defId);
  const passive = def.behaviors?.passiveSelfHeal;
  if (!passive) return;

  if ((unit.passiveRegenDelayTimer ?? 0) > 0) {
    unit.passiveRegenDelayTimer = Math.max(0, (unit.passiveRegenDelayTimer ?? 0) - dt);
    return;
  }

  if (unit.hp >= unit.maxHp) {
    unit.passiveRegenTickTimer = 0;
    return;
  }

  const tickInterval = Math.max(0.1, passive.tickIntervalSec ?? 0.5);
  const scaled = getScaledCharacterStats(def, unit.level);
  const healPerSec = scaled.passiveSelfHealPerSec ?? passive.healPerSec;
  const healPerTick = Math.max(1, Math.round(healPerSec * tickInterval));

  unit.passiveRegenTickTimer = (unit.passiveRegenTickTimer ?? 0) + dt;
  let totalHealed = 0;
  while (unit.passiveRegenTickTimer >= tickInterval && unit.hp < unit.maxHp) {
    unit.passiveRegenTickTimer -= tickInterval;
    const actualHeal = Math.min(unit.maxHp - unit.hp, healPerTick);
    if (actualHeal > 0) {
      unit.hp += actualHeal;
      totalHealed += actualHeal;
    }
  }

  if (totalHealed > 0) {
    const healerStats = state.players[unit.team].stats;
    healerStats.totalHealingDone += totalHealed;
    ensureUnitStats(healerStats, unit.defId).healingDone += totalHealed;
    pushFx(state, {
      type: 'heal',
      x: unit.x,
      y: unit.y,
      team: unit.team,
      sourceDefId: unit.defId,
      sourceSkinId: unit.skinId,
      radius: 22,
      value: totalHealed,
      isPassive: true,
    });
  }
}

export function stepPacifistHealer(
  state: GameState,
  unit: UnitState,
  healTarget: ResolvedTarget | null,
  fallbackTarget: ResolvedTarget,
  effAttackInterval: number,
  effAttackWindup: number,
  effMoveSpeed: number,
  dt: number
): void {
  const def = getCharacterDef(unit.defId);
  const scaled = getScaledCharacterStats(def, unit.level);
  const effectiveHealAmount =
    scaled.healAmount !== undefined && unit.team === 1 && unit.pveStatMult !== undefined
      ? Math.max(1, Math.round(scaled.healAmount * unit.pveStatMult))
      : scaled.healAmount;
  const healRange = def.behaviors?.healRange ?? def.stats.range;
  const moveWhileHealing = Boolean(def.behaviors?.moveWhileHealing);

  if (healTarget) {
    const dx = healTarget.x - unit.x;
    const dy = healTarget.y - unit.y;
    const centerDist = Math.hypot(dx, dy);
    const effectiveDist = Math.max(0, centerDist - healTarget.radius - def.stats.hitRadius);

    if (effectiveDist <= healRange && effectiveHealAmount) {
      unit.attackAngle =
        centerDist > 0.001 ? Math.atan2(dy, dx) : unit.attackAngle;
      if (Math.abs(dy) > 6) unit.facingUp = dy < 0;
      if (Math.abs(dx) > 6) unit.facingLeft = dx < 0;

      if (unit.isWindingUp) {
        unit.windupTimer -= dt;
        if (unit.windupTimer <= 0) {
          unit.isWindingUp = false;
          unit.windupTimer = 0;
          unit.attackCooldown = Math.max(0.05, effAttackInterval - effAttackWindup);
          applyInstantHealCast(
            state,
            unit,
            healTarget.x,
            healTarget.y,
            healTarget.id,
            effectiveHealAmount
          );
        }
      } else if (unit.attackCooldown <= 0) {
        unit.isWindingUp = true;
        unit.windupTimer = effAttackWindup;
      }

      const hoverDist = Math.min(healRange * 0.5, 68);
      if (moveWhileHealing && effectiveDist > hoverDist) {
        stepUnitMovement(
          state,
          unit,
          healTarget.x,
          healTarget.y,
          false,
          effMoveSpeed,
          dt,
          true
        );
      } else {
        unit.vx = 0;
        unit.vy = 0;
      }
      unit.animState = 'attack';
      return;
    }

    stepUnitMovement(
      state,
      unit,
      healTarget.x,
      healTarget.y,
      false,
      effMoveSpeed,
      dt,
      false
    );
    return;
  }

  // Aucun allié à portée de recherche : auto-soin (ou bouclier si seule à PV pleins) et déplacement vers le prochain allié ou l'objectif
  const maxSoloShield = def.behaviors?.overhealShield
    ? (scaled.overhealMaxShield ?? def.behaviors.overhealShield.maxShield)
    : 0;
  const canSoloShield =
    Boolean(def.behaviors?.overhealShield) &&
    (unit.shieldHp < maxSoloShield || unit.shieldTimer <= 1.2);
  if (def.behaviors?.selfHealWhenAlone && scaled.healAmount && (unit.hp < unit.maxHp || canSoloShield)) {
    if (unit.isWindingUp) {
      unit.windupTimer -= dt;
      if (unit.windupTimer <= 0) {
        unit.isWindingUp = false;
        unit.windupTimer = 0;
        unit.attackCooldown = Math.max(0.05, effAttackInterval - effAttackWindup);
        applyInstantHealCast(state, unit, unit.x, unit.y, unit.id, scaled.healAmount);
      }
    } else if (unit.attackCooldown <= 0) {
      unit.isWindingUp = true;
      unit.windupTimer = effAttackWindup;
    }
  } else {
    unit.isWindingUp = false;
    unit.windupTimer = 0;
  }

  let nearestAlly: UnitState | null = null;
  let bestAllyDist = Number.POSITIVE_INFINITY;
  for (const other of state.units) {
    if (
      other.team !== unit.team ||
      other.id === unit.id ||
      other.hp <= 0 ||
      isUnitFadingOut(other)
    ) {
      continue;
    }
    const d = Math.hypot(other.x - unit.x, other.y - unit.y);
    if (d < bestAllyDist) {
      bestAllyDist = d;
      nearestAlly = other;
    }
  }

  if (nearestAlly) {
    stepUnitMovement(
      state,
      unit,
      nearestAlly.x,
      nearestAlly.y,
      false,
      effMoveSpeed,
      dt,
      unit.isWindingUp
    );
    return;
  }

  const dxFallback = fallbackTarget.x - unit.x;
  const dyFallback = fallbackTarget.y - unit.y;
  const distFallback = Math.max(
    0,
    Math.hypot(dxFallback, dyFallback) - fallbackTarget.radius - def.stats.hitRadius
  );
  if (
    fallbackTarget.id !== 'rally_point' &&
    fallbackTarget.id !== 'retreat_north' &&
    distFallback <= def.stats.range
  ) {
    unit.vx = 0;
    unit.vy = 0;
    unit.animState = unit.isWindingUp ? 'attack' : 'idle';
  } else {
    stepUnitMovement(
      state,
      unit,
      fallbackTarget.x,
      fallbackTarget.y,
      fallbackTarget.isTower,
      effMoveSpeed,
      dt,
      unit.isWindingUp
    );
  }
}

export function stepUnitInRangeAttack(
  state: GameState,
  unit: UnitState,
  target: ResolvedTarget,
  healTarget: ResolvedTarget | null,
  centerDist: number,
  dxTarget: number,
  dyTarget: number,
  effDamage: number,
  effAttackInterval: number,
  effAttackWindup: number,
  leoyUlt: boolean,
  drogonUlt: boolean,
  dt: number
): void {
  const def = getCharacterDef(unit.defId);
  const isStatic = isStaticUnit(def);

  unit.vx = 0;
  unit.vy = 0;
  unit.attackAngle =
    centerDist > 0.001 ? Math.atan2(dyTarget, dxTarget) : unit.attackAngle;
  if (!isStatic) {
    if (Math.abs(dyTarget) > 6) {
      unit.facingUp = dyTarget < 0;
    }
    const flipDeadzone = unit.isBoss ? 18 : 6;
    if (Math.abs(dxTarget) > flipDeadzone) {
      unit.facingLeft = dxTarget < 0;
    }
  }
  unit.animState = 'attack';

  if (unit.isWindingUp) {
    unit.windupTimer -= dt;
    if (unit.windupTimer <= 0) {
      unit.isWindingUp = false;
      unit.windupTimer = 0;
      unit.attackCooldown = Math.max(0.05, effAttackInterval - effAttackWindup);
      if (def.behaviors?.selfDestructOnAttack) {
        unit.hp = 0;
        return;
      }
      const scaled = getScaledCharacterStats(def, unit.level);

      if (unit.defId === 'viktor' && unit.ultTimer > 0) {
        unit.ultRevealTimer = 0.55;
      }

      if (unit.defId === 'tagi' && unit.ultTagiReady) {
        unit.ultTagiReady = false;
        const projId = `p_${state.nextEntityId++}`;
        const dirX = Math.cos(unit.attackAngle);
        const dirY = Math.sin(unit.attackAngle);
        const startX = unit.x + dirX * (def.stats.hitRadius + 6);
        const startY = unit.y + dirY * (def.stats.hitRadius + 6);
        const mult = def.ultimate?.damageMultiplier ?? 2;
        const dmgBuff = unit.damageBuffTimer > 0 ? unit.damageBuffMultiplier : 1;
        const proj: ProjectileState = {
          id: projId,
          team: unit.team,
          sourceKind: 'unit',
          sourceDefId: unit.defId,
          style: 'tagi_ult_orb',
          x: startX,
          y: startY,
          targetX: startX + dirX * 40,
          targetY: startY + dirY * 40,
          targetId: null,
          speed: 330,
          damage: Math.round(scaled.damage * dmgBuff * mult),
          splashRadius: 0,
          targetFilter: def.targeting.targets,
          piercing: true,
          dirX,
          dirY,
          pierceRadius: 30,
          traveled: 0,
          maxDistance: 520,
          hitTargetIds: [],
          fromUltimate: true,
        };
        state.projectiles.push(proj);
      } else if (drogonUlt) {
        const projId = `p_${state.nextEntityId++}`;
        const dirX = Math.cos(unit.attackAngle);
        const dirY = Math.sin(unit.attackAngle);
        const startX = unit.x + dirX * (def.stats.hitRadius + 6);
        const startY = unit.y + dirY * (def.stats.hitRadius + 6);
        const mult = def.ultimate?.damageMultiplier ?? 1.35;
        const dmgBuff = unit.damageBuffTimer > 0 ? unit.damageBuffMultiplier : 1;
        const proj: ProjectileState = {
          id: projId,
          team: unit.team,
          sourceKind: 'unit',
          sourceDefId: unit.defId,
          style: 'drogon_flame_jet',
          x: startX,
          y: startY,
          targetX: startX + dirX * 50,
          targetY: startY + dirY * 50,
          targetId: null,
          speed: 460,
          damage: Math.round(scaled.damage * dmgBuff * mult),
          splashRadius: 0,
          targetFilter: def.targeting.targets,
          piercing: true,
          dirX,
          dirY,
          pierceRadius: 26,
          traveled: 0,
          maxDistance: 190,
          hitTargetIds: [],
          fromUltimate: true,
        };
        state.projectiles.push(proj);
      } else if (healTarget && scaled.healAmount) {
        const effectiveHeal =
          unit.team === 1 && unit.pveStatMult !== undefined
            ? Math.max(1, Math.round(scaled.healAmount * unit.pveStatMult))
            : scaled.healAmount;
        if (def.behaviors?.instantHeal) {
          applyInstantHealCast(
            state,
            unit,
            target.x,
            target.y,
            target.id,
            effectiveHeal
          );
        } else {
          const shotAngle = Math.atan2(target.y - unit.y, target.x - unit.x);
          state.projectiles.push({
            id: `p_${state.nextEntityId++}`,
            team: unit.team,
            sourceKind: 'unit',
            sourceDefId: unit.defId,
            style: 'lantoin_heal',
            isHeal: true,
            x: unit.x + Math.cos(shotAngle) * (def.stats.hitRadius + 4),
            y: unit.y + Math.sin(shotAngle) * (def.stats.hitRadius + 4),
            targetX: target.x,
            targetY: target.y,
            targetId: target.id,
            speed: 380,
            damage: effectiveHeal,
            splashRadius: 0,
            targetFilter: 'all',
          });
        }
      } else if (def.behaviors?.beamAttack) {
        const extraCount = Math.max(0, (def.behaviors.multiTargetCount ?? 1) - 1);
        const targets: ResolvedTarget[] = [
          target,
          ...findSecondaryTargetsInRange(state, unit, target.id, extraCount),
        ];
        for (const t of targets) {
          applyDamage(
            state,
            unit.team,
            t.id,
            t.x,
            t.y,
            effDamage,
            def.behaviors.splashRadius ?? 0,
            def.targeting.targets,
            unit.defId,
            { isProjectile: true, sourceSkinId: unit.skinId }
          );
          pushFx(state, {
            type: 'defensive_beam',
            fromX: unit.x,
            fromY: unit.y,
            x: t.x,
            y: t.y,
            team: unit.team,
            sourceDefId: unit.defId,
            sourceSkinId: unit.skinId,
            radius: def.behaviors.splashRadius ?? 26,
          });
        }
      } else if (def.behaviors?.projectileId) {
        const extraCount = Math.max(0, (def.behaviors.multiTargetCount ?? 1) - 1);
        const targets: ResolvedTarget[] = [
          target,
          ...findSecondaryTargetsInRange(state, unit, target.id, extraCount),
        ];
        const usePoison = unit.defId === 'saasha' && unit.ultSaashaReady;
        if (usePoison) {
          unit.ultSaashaReady = false;
        }

        const baseProjId = def.behaviors.projectileId;
        const stoneChargeCfg = def.behaviors.stoneCharge;
        const rawStoneRatio =
          stoneChargeCfg && (unit.stoneChargeRatio ?? 0) > 0
            ? Math.max(0, Math.min(1, unit.stoneChargeRatio ?? 0))
            : 0;
        const isUltStoneEmpowered = Boolean(
          stoneChargeCfg &&
            unit.ultTimer > 0 &&
            (def.ultimate?.empoweredStoneChargeRatio ?? 0) > 0
        );
        const stoneRatio = isUltStoneEmpowered
          ? Math.max(rawStoneRatio, def.ultimate!.empoweredStoneChargeRatio!)
          : rawStoneRatio;
        const useChargedBoulder = Boolean(stoneChargeCfg && stoneRatio > 0);
        if (stoneChargeCfg) {
          unit.stoneIdleTimer = 0;
          unit.stoneChargeRatio = 0;
        }
        for (let idx = 0; idx < targets.length; idx++) {
          const t = targets[idx]!;
          const isPoisonShot = usePoison && idx === 0;
          const isBoulderShot = useChargedBoulder && idx === 0;
          const shotAngle = Math.atan2(t.y - unit.y, t.x - unit.x);
          const style: ProjectileState['style'] = isPoisonShot
            ? 'saasha_poison_arrow'
            : isBoulderShot
              ? 'samael_boulder'
            : baseProjId === 'saasha_arrow'
              ? 'saasha_arrow'
              : baseProjId === 'antonn_spear'
                ? 'antonn_spear'
                : baseProjId === 'drogon_fireball'
                  ? 'drogon_fireball'
                  : baseProjId === 'lantoin_bolt'
                    ? 'lantoin_bolt'
                    : baseProjId === 'elza_frost'
                      ? 'elza_frost'
                      : baseProjId === 'goblin_spear'
                        ? 'goblin_spear'
                        : baseProjId === 'dwarf_bolt'
                          ? 'dwarf_bolt'
                          : baseProjId === 'desert_curse'
                            ? 'desert_curse'
                            : baseProjId === 'pirate_cannonball'
                              ? 'pirate_cannonball'
                              : baseProjId === 'abyss_ray_bolt'
                                ? 'abyss_ray_bolt'
                                : baseProjId === 'siren_song'
                                  ? 'siren_song'
                                  : baseProjId === 'jelly_zap'
                                    ? 'jelly_zap'
                                    : baseProjId === 'harpoon_bolt'
                                      ? 'harpoon_bolt'
                                      : baseProjId === 'kraken_ink_bolt'
                                        ? 'kraken_ink_bolt'
                                        : baseProjId === 'leviathan_plasma'
                                          ? 'leviathan_plasma'
                                          : baseProjId === 'sand_quill'
                                            ? 'sand_quill'
                                            : baseProjId === 'venom_stinger'
                                              ? 'venom_stinger'
                                              : baseProjId === 'acid_spit'
                                                ? 'acid_spit'
                                                : baseProjId === 'thorn_volley'
                                                  ? 'thorn_volley'
                                                  : baseProjId === 'dusk_orb'
                                                    ? 'dusk_orb'
                                                    : baseProjId === 'eclipse_bolt'
                                                      ? 'eclipse_bolt'
                                                      : baseProjId === 'batys_kunai'
                                                        ? 'batys_kunai'
                                                        : baseProjId === 'snowball'
                                                          ? 'snowball'
                                                          : baseProjId === 'samael_shard'
                                                            ? 'samael_shard'
                                                            : 'tagi_orb';
          const speed =
            isBoulderShot && stoneChargeCfg
              ? stoneChargeCfg.projectileSpeed
              : baseProjId === 'batys_kunai'
              ? 490
              : baseProjId === 'samael_shard'
                ? 440
              : baseProjId === 'saasha_arrow'
                ? 430
              : baseProjId === 'dwarf_bolt'
                ? 400
                : baseProjId === 'antonn_spear' || baseProjId === 'venom_stinger'
                  ? 390
                  : baseProjId === 'harpoon_bolt'
                    ? 385
                    : baseProjId === 'goblin_spear' || baseProjId === 'jelly_zap'
                      ? 370
                      : baseProjId === 'lantoin_bolt' || baseProjId === 'sand_quill'
                        ? 360
                        : baseProjId === 'elza_frost' ||
                            baseProjId === 'snowball' ||
                            baseProjId === 'drogon_fireball' ||
                            baseProjId === 'leviathan_plasma' ||
                            baseProjId === 'eclipse_bolt'
                          ? 340
                          : baseProjId === 'abyss_ray_bolt'
                            ? 330
                            : baseProjId === 'siren_song' ||
                                baseProjId === 'kraken_ink_bolt' ||
                                baseProjId === 'acid_spit' ||
                                baseProjId === 'thorn_volley'
                              ? 320
                              : baseProjId === 'desert_curse' || baseProjId === 'dusk_orb'
                                ? 295
                                : baseProjId === 'pirate_cannonball'
                                  ? 270
                                  : 310;
          const baseDmg = effDamage;
          const dmg = isPoisonShot
            ? Math.round(baseDmg * (def.ultimate?.damageMultiplier ?? 1.4))
            : isBoulderShot && stoneChargeCfg
              ? Math.round(
                  baseDmg *
                    (stoneChargeCfg.minDamageMultiplier +
                      (stoneChargeCfg.maxDamageMultiplier -
                        stoneChargeCfg.minDamageMultiplier) *
                        Math.pow(stoneRatio, stoneChargeCfg.damageCurveExponent ?? 1))
                )
              : baseDmg;
          const projSplashRadius =
            isBoulderShot && stoneChargeCfg
              ? Math.round(
                  stoneChargeCfg.minSplashRadius +
                    (stoneChargeCfg.maxSplashRadius -
                      stoneChargeCfg.minSplashRadius) *
                      stoneRatio
                )
              : (def.behaviors.splashRadius ?? 0);
          const projKnockbackDist =
            isBoulderShot && stoneChargeCfg
              ? Math.round(
                  stoneChargeCfg.minKnockbackDist +
                    (stoneChargeCfg.maxKnockbackDist -
                      stoneChargeCfg.minKnockbackDist) *
                      stoneRatio
                )
              : undefined;
          const projKnockbackDuration =
            isBoulderShot && stoneChargeCfg
              ? stoneChargeCfg.knockbackDuration
              : undefined;
          const hitPoison = def.behaviors.poisonOnHit;

          const proj: ProjectileState = {
            id: `p_${state.nextEntityId++}`,
            team: unit.team,
            sourceKind: 'unit',
            sourceDefId: unit.defId,
            sourceSkinId: unit.skinId,
            style,
            x: unit.x + Math.cos(shotAngle) * (def.stats.hitRadius + 4),
            y: unit.y + Math.sin(shotAngle) * (def.stats.hitRadius + 4),
            targetX: t.x,
            targetY: t.y,
            targetId: t.id,
            speed,
            damage: dmg,
            splashRadius: projSplashRadius,
            targetFilter: def.targeting.targets,
            fromUltimate: isPoisonShot || (isBoulderShot && isUltStoneEmpowered),
            poisonDps: isPoisonShot
              ? (scaled.poisonDps ?? def.ultimate?.poisonDps ?? 85)
              : hitPoison
                ? Math.round(hitPoison.dps * (unit.pveStatMult ?? 1))
                : undefined,
            poisonDuration: isPoisonShot
              ? (def.ultimate?.poisonDurationSec ?? 7)
              : hitPoison?.duration,
            slowFactor: def.behaviors.slowEffect?.factor,
            slowDuration: def.behaviors.slowEffect?.duration,
            ...(projKnockbackDist !== undefined
              ? {
                  knockbackDist: projKnockbackDist,
                  knockbackDuration: projKnockbackDuration ?? 0.34,
                  boulderScale: 0.72 + stoneRatio * 1.18,
                  chargeRatio: stoneRatio,
                }
              : {}),
          };
          state.projectiles.push(proj);
        }
      } else if (unit.isBoss && !target.isTower) {
        const targetUnit = state.units.find((u) => u.id === target.id);
        const targetIsAir = targetUnit ? isUnitFlying(targetUnit) : false;
        const distNow = Math.max(
          0,
          Math.hypot(target.x - unit.x, target.y - unit.y) -
            target.radius -
            def.stats.hitRadius
        );
        if (targetIsAir || distNow > def.stats.range + 6) {
          const bossCfg =
            state.pveState?.kind === 'boss_raid'
              ? getPveStageDef(state.pveState.stageId)?.boss
              : undefined;
          if (bossCfg?.rangedAttackKind === 'none') {
            // Boss strictly melee: skip ranged fallback
          } else if (bossCfg?.rangedAttackKind === 'boss_ballista') {
            const isEnraged =
              (unit.bossPhase ?? 1) >= (state.pveState?.bossTotalPhases ?? 3);
            fireBossBallista(
              state,
              unit,
              effDamage,
              isEnraged
                ? (bossCfg.ballistaEnragedVolleyCount ?? 3)
                : (bossCfg.ballistaVolleyCount ?? 1),
              bossCfg.ballistaDamageRatio ?? 0.9,
              bossCfg.ballistaSplashRadius ?? 64
            );
          } else {
            fireBossSpike(state, unit, target, effDamage);
          }
        } else {
          const impactX =
            centerDist > 0.001
              ? target.x - (dxTarget / centerDist) * (target.radius * 0.45)
              : target.x;
          const impactY =
            centerDist > 0.001
              ? target.y - (dyTarget / centerDist) * (target.radius * 0.45)
              : target.y;
          applyDamage(
            state,
            unit.team,
            target.id,
            impactX,
            impactY,
            effDamage,
            def.behaviors?.splashRadius ?? 0,
            def.targeting.targets,
            unit.defId,
            { isProjectile: false }
          );
        }
      } else {
        let finalDamage = effDamage;
        const charge = def.behaviors?.charge;
        let isChargedImpact = false;
        if (charge && unit.chargeReady) {
          isChargedImpact = true;
          unit.chargeReady = false;
          unit.chargeWalkTimer = 0;
          finalDamage = Math.round(finalDamage * charge.damageMultiplier);
        }
        if (unit.stealthAmbushReady || (unit.stealthTimer ?? 0) > 0) {
          unit.stealthTimer = 0;
          if (unit.stealthAmbushReady) {
            unit.stealthAmbushReady = false;
            finalDamage = Math.round(
              finalDamage * (def.behaviors?.stealthAmbushMultiplier ?? 1)
            );
          }
        }
        const ramp = def.behaviors?.rampDamage;
        if (ramp) {
          if (unit.rampTargetId === target.id) {
            unit.rampStacks = Math.min(ramp.maxStacks, unit.rampStacks + 1);
          } else {
            unit.rampTargetId = target.id;
            unit.rampStacks = 0;
          }
          finalDamage = Math.round(
            finalDamage * (1 + unit.rampStacks * ramp.bonusPerStack)
          );
          if (ramp.alternating) {
            unit.axeHand = unit.axeHand === 0 ? 1 : 0;
          }
        }
        const impactX =
          centerDist > 0.001
            ? target.x - (dxTarget / centerDist) * (target.radius * 0.45)
            : target.x;
        const impactY =
          centerDist > 0.001
            ? target.y - (dyTarget / centerDist) * (target.radius * 0.45)
            : target.y;
        applyDamage(
          state,
          unit.team,
          target.id,
          impactX,
          impactY,
          finalDamage,
          def.behaviors?.splashRadius ?? 0,
          def.targeting.targets,
          unit.defId,
          { isProjectile: false, fromUltimate: leoyUlt }
        );
        if (isChargedImpact && charge) {
          pushFx(state, {
            type: 'pounce_impact',
            x: impactX,
            y: impactY,
            team: unit.team,
            sourceDefId: unit.defId,
            radius: 38,
            color: '#93c5fd',
          });
          if (!target.isTower) {
            const hitUnit = state.units.find((u) => u.id === target.id && u.hp > 0);
            if (hitUnit && !isStaticUnit(hitUnit.defId) && !hitUnit.isBoss) {
              const kbDist = charge.knockbackDist ?? 92;
              const kbDur = charge.knockbackDuration ?? 0.34;
              let kx = hitUnit.x - unit.x;
              let ky = hitUnit.y - unit.y;
              let kLen = Math.hypot(kx, ky);
              if (kLen < 0.001) {
                kx = 0;
                ky = unit.team === 0 ? -1 : 1;
                kLen = 1;
              }
              hitUnit.knockbackTimer = Math.max(hitUnit.knockbackTimer, kbDur);
              hitUnit.knockbackVx = (kx / kLen) * (kbDist / kbDur);
              hitUnit.knockbackVy = (ky / kLen) * (kbDist / kbDur);
              hitUnit.isWindingUp = false;
              hitUnit.windupTimer = 0;
              hitUnit.chargeReady = false;
              hitUnit.chargeWalkTimer = 0;
            }
          }
        }
        if (def.behaviors?.slowEffect && !target.isTower) {
          const hitUnit = state.units.find((u) => u.id === target.id && u.hp > 0);
          if (hitUnit) {
            applySlow(hitUnit, def.behaviors.slowEffect.factor, def.behaviors.slowEffect.duration);
          }
        }
        if (def.behaviors?.lifestealRatio && def.behaviors.lifestealRatio > 0 && unit.hp > 0) {
          const prevHp = unit.hp;
          const healGain = Math.max(1, Math.round(finalDamage * def.behaviors.lifestealRatio));
          unit.hp = Math.min(unit.maxHp, unit.hp + healGain);
          const actualHeal = unit.hp - prevHp;
          if (actualHeal >= 15) {
            pushFx(state, {
              type: 'heal',
              x: unit.x,
              y: unit.y,
              team: unit.team,
              value: actualHeal,
            });
          }
        }
        if (def.behaviors?.poisonOnHit && !target.isTower) {
          const hitUnit = state.units.find((u) => u.id === target.id && u.hp > 0);
          if (hitUnit) {
            const pDps = Math.round(def.behaviors.poisonOnHit.dps * (unit.pveStatMult ?? 1));
            hitUnit.poisonTimer = Math.max(hitUnit.poisonTimer, def.behaviors.poisonOnHit.duration);
            hitUnit.poisonDps = Math.max(hitUnit.poisonDps, pDps);
            hitUnit.poisonTeam = unit.team;
          }
        }
      }
    }
  } else if (unit.attackCooldown <= 0) {
    unit.isWindingUp = true;
    unit.windupTimer =
      def.behaviors?.charge && unit.chargeReady
        ? Math.min(0.08, effAttackWindup)
        : effAttackWindup;
  }
}

export function processDeathExplosions(state: GameState): void {
  for (const u of state.units) {
    if (u.hp > 0 || isUnitFadingOut(u)) continue;
    const def = getCharacterDef(u.defId);
    const exp = def.behaviors?.explodeOnDeath;
    if (!exp) continue;

    const mult = Math.max(0.1, u.pveStatMult ?? 1);
    const unitDmg = Math.max(1, Math.round(exp.damage * mult));
    const towerDmg = Math.max(1, Math.round((exp.towerDamage ?? exp.damage) * mult));
    const enemyTeam: TeamId = u.team === 0 ? 1 : 0;

    for (const other of state.units) {
      if (other.team !== enemyTeam || other.hp <= 0 || isUnitFadingOut(other)) {
        continue;
      }
      const otherDef = getCharacterDef(other.defId);
      const dist = Math.hypot(other.x - u.x, other.y - u.y);
      if (dist <= exp.radius + otherDef.stats.hitRadius) {
        dealDamageToUnit(state, u.team, other, unitDmg, u.defId, {
          isProjectile: false,
        });
      }
    }

    const enemyTower = state.towers[enemyTeam];
    if (
      enemyTower.hp > 0 &&
      Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y) <=
        exp.radius + enemyTower.radius
    ) {
      dealDamageToTower(
        state,
        u.team,
        enemyTower,
        enemyTower.x,
        enemyTower.y,
        towerDmg,
        u.defId,
        { isProjectile: false }
      );
    }

    pushFx(state, {
      type: 'flame_geyser',
      x: u.x,
      y: u.y,
      team: u.team,
      sourceDefId: u.defId,
      radius: exp.radius,
    });
    pushFx(state, {
      type: 'splash',
      x: u.x,
      y: u.y,
      team: u.team,
      sourceDefId: u.defId,
      radius: exp.radius,
    });
  }
}

export function stepTowers(state: GameState, dt: number): void {
  for (const tower of state.towers) {
    if (tower.hp <= 0) continue;
    if (state.arenaMode === 'training' && tower.team === 0) continue;
    if (state.pveState && state.pveState.kind !== 'base_assault') continue;

    if (tower.poisonTimer > 0 && tower.poisonTeam !== null) {
      tower.poisonTimer = Math.max(0, tower.poisonTimer - dt);
      tower.poisonTickTimer -= dt;
      if (tower.poisonTickTimer <= 0) {
        tower.poisonTickTimer += 0.5;
        const tickDmg = Math.max(1, Math.round(tower.poisonDps * 0.5));
        dealDamageToTower(
          state,
          tower.poisonTeam,
          tower,
          tower.x,
          tower.y,
          tickDmg,
          'saasha',
          { isProjectile: false, fromUltimate: true, isPoison: true }
        );
      }
      if (tower.poisonTimer <= 0) {
        tower.poisonDps = 0;
        tower.poisonTeam = null;
        tower.poisonTickTimer = 0;
      }
      if (tower.hp <= 0) continue;
    }

    tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);

    const enemyTeam: TeamId = tower.team === 0 ? 1 : 0;
    let nearestUnit: UnitState | null = null;
    let nearestDist = Number.POSITIVE_INFINITY;

    for (const u of state.units) {
      if (u.team !== enemyTeam || u.hp <= 0 || isUnitStealthed(u) || isUnitFadingOut(u)) continue;
      const def = getCharacterDef(u.defId);
      const dist = Math.hypot(u.x - tower.x, u.y - tower.y) - def.stats.hitRadius;
      if (dist <= tower.range && dist < nearestDist) {
        nearestDist = dist;
        nearestUnit = u;
      }
    }

    if (nearestUnit) {
      tower.targetId = nearestUnit.id;
      tower.aimAngle = Math.atan2(nearestUnit.y - tower.y, nearestUnit.x - tower.x);

      if (tower.attackCooldown <= 0) {
        tower.attackCooldown = tower.attackInterval;
        tower.recoil = 1;
        const muzzleDist = tower.radius * 0.68;
        state.projectiles.push({
          id: `p_${state.nextEntityId++}`,
          team: tower.team,
          sourceKind: 'tower',
          style: 'tower_shell',
          x: tower.x + Math.cos(tower.aimAngle) * muzzleDist,
          y: tower.y + Math.sin(tower.aimAngle) * muzzleDist,
          targetX: nearestUnit.x,
          targetY: nearestUnit.y,
          targetId: nearestUnit.id,
          speed: TOWER_PROJECTILE_SPEED,
          damage: tower.damage,
          splashRadius: 0,
          targetFilter: 'all',
        });
      }
    } else {
      tower.targetId = null;
      tower.aimAngle = tower.team === 0 ? -Math.PI / 2 : Math.PI / 2;
    }
  }
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

export function stepProjectiles(state: GameState, dt: number): void {
  const activeProjectiles: ProjectileState[] = [];
  for (const proj of state.projectiles) {
    if (proj.piercing && proj.dirX !== undefined && proj.dirY !== undefined) {
      const prevX = proj.x;
      const prevY = proj.y;
      const step = proj.speed * dt;
      proj.x += proj.dirX * step;
      proj.y += proj.dirY * step;
      proj.traveled = (proj.traveled ?? 0) + step;
      proj.targetX = proj.x + proj.dirX * 40;
      proj.targetY = proj.y + proj.dirY * 40;

      const pierceRadius = proj.pierceRadius ?? 30;
      const hitIds = (proj.hitTargetIds ??= []);
      const enemyTeam: TeamId = proj.team === 0 ? 1 : 0;

      for (const u of state.units) {
        const isWormPart =
          u.defId === 'shailud' || u.defId === 'shailud_segment';
        if (
          u.team !== enemyTeam ||
          u.hp <= 0 ||
          isUnitSubmerged(u) ||
          hitIds.includes(u.id) ||
          (isWormPart && hitIds.includes('shailud_master'))
        ) {
          continue;
        }
        const uDef = getCharacterDef(u.defId);
        if (!matchesTargetFilter(getUnitLayer(u), proj.targetFilter)) continue;
        const d = distToSegment(u.x, u.y, prevX, prevY, proj.x, proj.y);
        if (d <= pierceRadius + uDef.stats.hitRadius) {
          hitIds.push(u.id);
          if (isWormPart) hitIds.push('shailud_master');
          applyDamage(
            state,
            proj.team,
            u.id,
            u.x,
            u.y,
            proj.damage,
            0,
            proj.targetFilter,
            proj.sourceDefId,
            { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate), sourceSkinId: proj.sourceSkinId }
          );
        }
      }

      const enemyTower = state.towers[enemyTeam];
      const towerId = `tower_${enemyTeam}`;
      if (
        enemyTower.hp > 0 &&
        !hitIds.includes(towerId) &&
        distToSegment(enemyTower.x, enemyTower.y, prevX, prevY, proj.x, proj.y) <=
          pierceRadius + enemyTower.radius
      ) {
        hitIds.push(towerId);
        applyDamage(
          state,
          proj.team,
          towerId,
          enemyTower.x,
          enemyTower.y,
          proj.damage,
          0,
          proj.targetFilter,
          proj.sourceDefId,
          { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate), sourceSkinId: proj.sourceSkinId }
        );
      }

      const maxDist = proj.maxDistance ?? 520;
      const inBounds =
        proj.x >= -40 &&
        proj.x <= ARENA_WIDTH + 40 &&
        proj.y >= -40 &&
        proj.y <= ARENA_HEIGHT + 40;
      if (proj.traveled < maxDist && inBounds) {
        activeProjectiles.push(proj);
      }
      continue;
    }

    if (proj.targetId) {
      const targetUnit = state.units.find(
        (u) => u.id === proj.targetId && u.hp > 0
      );
      if (!targetUnit || !isUnitStealthed(targetUnit)) {
        const liveTarget = resolveTargetById(state, proj.targetId);
        if (liveTarget) {
          proj.targetX = liveTarget.x;
          proj.targetY = liveTarget.y;
        }
      }
    }

    const dx = proj.targetX - proj.x;
    const dy = proj.targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = proj.speed * dt;

    if (dist <= Math.max(8, step)) {
      if (proj.spawnVortex) {
        const v = proj.spawnVortex;
        state.zones.push({
          id: `z_${state.nextEntityId++}`,
          kind: 'lantoin_vortex',
          team: proj.team,
          sourceDefId: proj.sourceDefId ?? 'lantoin',
          x: proj.targetX,
          y: proj.targetY,
          radius: v.radius,
          remaining: v.duration,
          duration: v.duration,
          pullSpeed: v.pullSpeed,
          pullDelayRemaining: v.pullDelay ?? 0,
          pullDelayDuration: v.pullDelay ?? 0,
          dps: v.dps,
          tickTimer: 0.05,
          slowFactor: 1,
        });
        pushFx(state, {
          type: 'splash',
          x: proj.targetX,
          y: proj.targetY,
          team: proj.team,
          sourceDefId: proj.sourceDefId ?? 'lantoin',
          radius: v.radius,
          isUltimate: true,
        });
        continue;
      }

      if (proj.isHeal) {
        if (proj.targetId) {
          const ally = state.units.find((u) => u.id === proj.targetId && u.hp > 0);
          if (ally) {
            const actualHeal = Math.max(
              0,
              Math.min(ally.maxHp - ally.hp, Math.round(proj.damage))
            );
            if (actualHeal > 0) {
              ally.hp += actualHeal;
              const healerStats = state.players[proj.team].stats;
              healerStats.totalHealingDone += actualHeal;
              if (proj.sourceDefId) {
                ensureUnitStats(healerStats, proj.sourceDefId).healingDone += actualHeal;
              }
              addUltimateCharge(
                state,
                proj.team,
                proj.sourceDefId,
                actualHeal,
                false,
                false
              );
              pushFx(state, {
                type: 'heal',
                x: ally.x,
                y: ally.y,
                team: proj.team,
                sourceDefId: proj.sourceDefId,
                value: actualHeal,
              });
            }
          }
        }
        continue;
      }

      applyDamage(
        state,
        proj.team,
        proj.targetId,
        proj.targetX,
        proj.targetY,
        proj.damage,
        proj.splashRadius,
        proj.targetFilter,
        proj.sourceDefId,
        { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate), sourceSkinId: proj.sourceSkinId }
      );

      if (proj.knockbackDist && proj.knockbackDist > 0) {
        applyRadialKnockback(
          state,
          proj.team,
          proj.targetX,
          proj.targetY,
          Math.max(proj.splashRadius, 28),
          proj.knockbackDist,
          proj.knockbackDuration ?? 0.34,
          proj.targetFilter,
          dx,
          dy
        );
      }

      if (proj.slowFactor && proj.slowDuration && proj.targetId) {
        const hit = state.units.find(
          (u) => u.id === proj.targetId && u.hp > 0
        );
        if (hit) {
          applySlow(hit, proj.slowFactor, proj.slowDuration);
        }
      }

      if (proj.poisonDps && proj.poisonDuration && proj.targetId) {
        const enemyTeam: TeamId = proj.team === 0 ? 1 : 0;
        if (proj.targetId === `tower_${enemyTeam}`) {
          const enemyTower = state.towers[enemyTeam];
          if (enemyTower.hp > 0) {
            enemyTower.poisonDps = Math.max(
              enemyTower.poisonDps,
              Math.round(proj.poisonDps * 0.6)
            );
            enemyTower.poisonTimer = Math.max(
              enemyTower.poisonTimer,
              proj.poisonDuration
            );
            enemyTower.poisonTeam = proj.team;
            enemyTower.poisonTickTimer =
              enemyTower.poisonTickTimer > 0
                ? Math.min(enemyTower.poisonTickTimer, 0.5)
                : 0.5;
          }
        } else {
          const rawHitUnit = state.units.find(
            (u) => u.id === proj.targetId && u.hp > 0
          );
          const hitUnit = rawHitUnit?.wormLinkBossId
            ? state.units.find(
                (u) => u.id === rawHitUnit.wormLinkBossId && u.hp > 0
              )
            : rawHitUnit;
          if (hitUnit && !isUnitSubmerged(hitUnit)) {
            hitUnit.poisonDps = Math.max(hitUnit.poisonDps, proj.poisonDps);
            hitUnit.poisonTimer = Math.max(
              hitUnit.poisonTimer,
              proj.poisonDuration
            );
            hitUnit.poisonTeam = proj.team;
            hitUnit.poisonTickTimer =
              hitUnit.poisonTickTimer > 0
                ? Math.min(hitUnit.poisonTickTimer, 0.5)
                : 0.5;
          }
        }
      }
    } else {
      proj.x += (dx / dist) * step;
      proj.y += (dy / dist) * step;
      activeProjectiles.push(proj);
    }
  }
  state.projectiles = activeProjectiles;
}
