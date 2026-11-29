import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CASH_REGEN_PER_SEC,
  DEPLOY_DELAY_SEC,
  DEPLOY_ZONE_PLAYER_0,
  DEPLOY_ZONE_PLAYER_1,
  DOUBLE_CASH_TIME_REMAINING,
  FX_EVENT_TTL,
  MATCH_DURATION_SEC,
  MAX_CASH,
  OVERTIME_DURATION_SEC,
  RIVER_Y_MAX,
  RIVER_Y_MIN,
  STARTING_CASH,
  TOWERS,
  TOWER_ATTACK_INTERVAL,
  TOWER_DAMAGE,
  TOWER_PROJECTILE_SPEED,
  TOWER_RANGE,
  TRAINING_TOWER_MAX_HP,
  TRIPLE_CASH_TIME_REMAINING,
  getArenaBridges,
  type ArenaMode,
  type BridgeRect,
} from '../constants.js';
import { getCharacterDef } from '../characters/registry.js';
import {
  createStartingHandAndQueue,
  rotateHandOnPlay,
  sanitizeDeck,
} from '../deck.js';
import type { TargetFilter, TargetLayer } from '../characters/types.js';
import type {
  FxEvent,
  GameState,
  PlayerMatchStats,
  ProjectileState,
  TeamId,
  TowerState,
  UnitMatchStats,
  UnitState,
} from './types.js';

function createInitialPlayerStats(): PlayerMatchStats {
  return {
    cardsPlayed: 0,
    bronzeSpent: 0,
    totalDamageDealt: 0,
    totalDamageTanked: 0,
    totalHealingDone: 0,
    towerDamageDealt: 0,
    unitsKilled: 0,
    ultimatesUsed: 0,
    byUnit: {},
  };
}

function ensureUnitStats(stats: PlayerMatchStats, defId: string): UnitMatchStats {
  let entry = stats.byUnit[defId];
  if (!entry) {
    entry = {
      cardsPlayed: 0,
      damageDealt: 0,
      damageTanked: 0,
      healingDone: 0,
      towerDamage: 0,
      kills: 0,
      ultimatesUsed: 0,
    };
    stats.byUnit[defId] = entry;
  }
  return entry;
}

function createInitialUltimateCharges(deck: readonly string[]): Record<string, number> {
  const charges: Record<string, number> = {};
  for (const id of deck) {
    const def = getCharacterDef(id);
    if (def.ultimate) {
      charges[id] = 0;
    }
  }
  return charges;
}

export function isUnitStealthed(unit: UnitState): boolean {
  return (
    unit.defId === 'viktor' &&
    unit.ultTimer > 0 &&
    !unit.isWindingUp &&
    unit.ultRevealTimer <= 0
  );
}

export function isUnitShielded(unit: UnitState): boolean {
  return unit.shieldHp > 0 && unit.ultTimer > 0;
}

export function isUnitDrogonInferno(unit: UnitState): boolean {
  return unit.defId === 'drogon' && unit.ultTimer > 0;
}

export function isUnitLeoyTimeStop(unit: UnitState): boolean {
  return unit.defId === 'leoy' && unit.ultTimer > 0;
}

export function isUnitFrozenByTimeStop(state: GameState, unit: UnitState): boolean {
  if (!state.timeStop || state.timeStop.remaining <= 0) return false;
  return !(unit.team === state.timeStop.team && isUnitLeoyTimeStop(unit));
}

export function isUnitPoisoned(unit: UnitState): boolean {
  return unit.poisonTimer > 0;
}

export function isTowerPoisoned(tower: TowerState): boolean {
  return tower.poisonTimer > 0;
}

function applySlow(u: UnitState, factor: number, duration: number): void {
  u.slowFactor = u.slowTimer > 0 ? Math.min(u.slowFactor, factor) : factor;
  u.slowTimer = Math.max(u.slowTimer, duration);
}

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
      !isUnitStealthed(other)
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

function createTower(team: TeamId, maxHpOverride?: number): TowerState {
  const cfg = TOWERS[team];
  const maxHp = maxHpOverride ?? cfg.maxHp;
  return {
    team,
    x: cfg.x,
    y: cfg.y,
    radius: cfg.radius,
    hp: maxHp,
    maxHp,
    range: TOWER_RANGE,
    damage: TOWER_DAMAGE,
    attackInterval: TOWER_ATTACK_INTERVAL,
    attackCooldown: 0,
    targetId: null,
    aimAngle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    recoil: 0,
    hitFlash: 0,
    poisonTimer: 0,
    poisonDps: 0,
    poisonTickTimer: 0,
    poisonTeam: null,
  };
}

export function createInitialGameState(
  decks?: [string[] | undefined, string[] | undefined],
  options?: {
    shuffle?: boolean;
    arenaMode?: ArenaMode;
    towerMaxHp?: [number | undefined, number | undefined];
  }
): GameState {
  const arenaMode: ArenaMode = options?.arenaMode ?? 'standard';
  const deck0 = sanitizeDeck(decks?.[0]);
  const deck1 = sanitizeDeck(decks?.[1]);
  const shuffle = options?.shuffle ?? true;
  const start0 = createStartingHandAndQueue(deck0, shuffle);
  const start1 = createStartingHandAndQueue(deck1, shuffle);

  const tower0 =
    arenaMode === 'training'
      ? { ...createTower(0, 1), damage: 0, range: 0 }
      : createTower(0, options?.towerMaxHp?.[0]);
  const tower1 =
    arenaMode === 'training'
      ? createTower(1, options?.towerMaxHp?.[1] ?? TRAINING_TOWER_MAX_HP)
      : createTower(1, options?.towerMaxHp?.[1]);

  return {
    arenaMode,
    tick: 0,
    elapsed: 0,
    timeRemaining: MATCH_DURATION_SEC,
    isOvertime: false,
    overtimeRemaining: OVERTIME_DURATION_SEC,
    isDoubleCash: false,
    cashMultiplier: 1,
    timeStop: null,
    status: 'playing',
    winner: null,
    players: [
      {
        team: 0,
        cash: STARTING_CASH,
        deck: deck0,
        hand: start0.hand,
        queue: start0.queue,
        ultimateCharges: createInitialUltimateCharges(deck0),
        stats: createInitialPlayerStats(),
      },
      {
        team: 1,
        cash: STARTING_CASH,
        deck: deck1,
        hand: start1.hand,
        queue: start1.queue,
        ultimateCharges: createInitialUltimateCharges(deck1),
        stats: createInitialPlayerStats(),
      },
    ],
    towers: [tower0, tower1],
    units: [],
    projectiles: [],
    pendingDeploys: [],
    zones: [],
    fxEvents: [],
    nextEntityId: 1,
    nextFxId: 1,
  };
}

export function isInsideDeployZone(team: TeamId, x: number, y: number): boolean {
  const zone = team === 0 ? DEPLOY_ZONE_PLAYER_0 : DEPLOY_ZONE_PLAYER_1;
  return x >= zone.xMin && x <= zone.xMax && y >= zone.yMin && y <= zone.yMax;
}

export function clampToDeployZone(
  team: TeamId,
  x: number,
  y: number
): { x: number; y: number } {
  const zone = team === 0 ? DEPLOY_ZONE_PLAYER_0 : DEPLOY_ZONE_PLAYER_1;
  return {
    x: Math.max(zone.xMin, Math.min(zone.xMax, x)),
    y: Math.max(zone.yMin, Math.min(zone.yMax, y)),
  };
}

export function canPlayCard(
  state: GameState,
  team: TeamId,
  cardId: string,
  x: number,
  y: number
): boolean {
  if (state.status !== 'playing') return false;
  const player = state.players[team];
  if (!player.hand.includes(cardId)) return false;

  const def = getCharacterDef(cardId);
  if (player.cash < def.cost) return false;

  return isInsideDeployZone(team, x, y);
}

export function playCard(
  state: GameState,
  team: TeamId,
  cardId: string,
  x: number,
  y: number
): boolean {
  if (!canPlayCard(state, team, cardId, x, y)) {
    return false;
  }

  const def = getCharacterDef(cardId);
  const player = state.players[team];
  player.cash -= def.cost;
  rotateHandOnPlay(player, cardId);

  player.stats.cardsPlayed += 1;
  player.stats.bronzeSpent += def.cost;
  ensureUnitStats(player.stats, cardId).cardsPlayed += 1;

  const id = `dep_${state.nextEntityId++}`;
  state.pendingDeploys.push({
    id,
    team,
    defId: cardId,
    x,
    y,
    remaining: DEPLOY_DELAY_SEC,
    totalDuration: DEPLOY_DELAY_SEC,
  });

  return true;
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
      !u.ultYsoActive
  );
  const def = getCharacterDef(defId);
  if (def.ultimate?.kind === 'yso_pounce_toss') {
    return available ?? null;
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

function triggerAntonnLightning(
  state: GameState,
  unit: UnitState,
  target: ResolvedTarget
): void {
  const def = getCharacterDef(unit.defId);
  const ult = def.ultimate;
  const dmg = Math.round(def.stats.damage * (ult?.damageMultiplier ?? 1.65));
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
    const shieldAmount = ult.shieldHp ?? 500;
    u.ultTimer = ult.durationSec ?? 10;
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
    const slamDmg = Math.round(def.stats.damage * (ult.damageMultiplier ?? 4.5));
    const enemyTeam: TeamId = team === 0 ? 1 : 0;

    u.ultTimer = dur;
    pushFx(state, {
      type: 'ground_slam',
      x: u.x,
      y: u.y,
      team,
      sourceDefId: 'al',
      radius: slamRadius,
      tauntRadius,
      isUltimate: true,
    });

    for (const other of state.units) {
      if (other.team !== enemyTeam || other.hp <= 0) continue;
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
        pullSpeed: ult.pullSpeed ?? 150,
        dps: ult.auraDps ?? 45,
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
      x: bx,
      y: by,
      radius,
      remaining: dur,
      duration: dur,
      pullSpeed: 0,
      dps: 0,
      tickTimer: 0.05,
      slowFactor: ult.slowFactor ?? 0.45,
    });

    pushFx(state, {
      type: 'blizzard',
      x: bx,
      y: by,
      team,
      sourceDefId: 'elza',
      radius,
      isUltimate: true,
    });
  } else if (ult.kind === 'yso_pounce_toss') {
    u.ultYsoActive = true;
    u.pounceReady = true;
    u.pounceWalkTimer = 0;
  }

  pushFx(state, {
    type: 'ultimate_activate',
    x: u.x,
    y: u.y,
    team,
    sourceDefId: defId,
    radius: def.stats.hitRadius * 2.2,
  });

  return true;
}

function pushFx(
  state: GameState,
  event: Omit<FxEvent, 'id' | 'age'>
): void {
  state.fxEvents.push({
    ...event,
    id: state.nextFxId++,
    age: 0,
  });
}

function matchesTargetFilter(layer: TargetLayer, filter: TargetFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'ground') return layer === 'ground';
  if (filter === 'air') return layer === 'air';
  return false;
}

function matchesSplashFilter(layer: TargetLayer, filter: TargetFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'air') return layer === 'air';
  return layer === 'ground';
}

interface ResolvedTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  isTower: boolean;
}

function resolveTargetById(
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
    const t = state.towers[1];
    return t.hp > 0
      ? { id: 'tower_1', x: t.x, y: t.y, radius: t.radius, isTower: true }
      : null;
  }
  const u = state.units.find((unit) => unit.id === targetId && unit.hp > 0);
  if (!u) return null;
  const def = getCharacterDef(u.defId);
  return {
    id: u.id,
    x: u.x,
    y: u.y,
    radius: def.stats.hitRadius,
    isTower: false,
  };
}

function acquireUnitTarget(state: GameState, unit: UnitState): ResolvedTarget {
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
      if (matchesTargetFilter(taunterDef.targeting.layer, def.targeting.targets)) {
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
    if (other.team !== enemyTeam || other.hp <= 0 || isUnitStealthed(other)) continue;
    const otherDef = getCharacterDef(other.defId);
    if (!matchesTargetFilter(otherDef.targeting.layer, def.targeting.targets)) {
      continue;
    }

    const dist = Math.hypot(other.x - unit.x, other.y - unit.y);
    const maxAggro =
      unit.targetId === other.id
        ? def.stats.aggroRadius * 1.15
        : def.stats.aggroRadius;
    if (dist > maxAggro) continue;

    // Légère préférence pour la cible actuelle pour éviter les changements incessants
    const score = unit.targetId === other.id ? dist - 14 : dist;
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

  return bestTarget ?? enemyTowerTarget;
}

function acquireHealTarget(state: GameState, unit: UnitState): ResolvedTarget | null {
  const def = getCharacterDef(unit.defId);
  if (!def.behaviors?.healAmount) return null;

  const healRange = def.behaviors.healRange ?? def.stats.range;
  const searchRadius = def.behaviors.healSearchRadius ?? 250;
  let bestTarget: ResolvedTarget | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const other of state.units) {
    if (
      other.team !== unit.team ||
      other.id === unit.id ||
      other.hp <= 0 ||
      other.hp >= other.maxHp
    ) {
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
    const score = (inRange ? 0 : 1000) + hpRatio * 100 + effectiveDist * 0.05 + stickyBonus;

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

function findSecondaryTargetsInRange(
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
      isUnitStealthed(other)
    ) {
      continue;
    }
    const otherDef = getCharacterDef(other.defId);
    if (!matchesTargetFilter(otherDef.targeting.layer, def.targeting.targets)) {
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
    if (primaryTargetId !== towerId && enemyTower.hp > 0) {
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

interface DamageOptions {
  isProjectile?: boolean;
  fromUltimate?: boolean;
  isPoison?: boolean;
}

function addUltimateCharge(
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

  const gain =
    actualDamage * def.ultimate.chargePerDamage +
    (killed ? def.ultimate.chargePerKill : 0);
  if (gain <= 0) return;

  const prev = player.ultimateCharges[sourceDefId] ?? 0;
  player.ultimateCharges[sourceDefId] = Math.min(
    def.ultimate.maxCharge,
    prev + gain
  );
}

function dealDamageToTower(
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

  pushFx(state, {
    type: 'tower_hit',
    x: impactX,
    y: impactY,
    team: attackerTeam,
    sourceDefId,
    value: finalDamage,
    isUltimate: options?.fromUltimate,
    isPoison: options?.isPoison,
  });
}

function dealDamageToUnit(
  state: GameState,
  attackerTeam: TeamId,
  targetUnit: UnitState,
  rawDamage: number,
  sourceDefId?: string,
  options?: DamageOptions
): void {
  if (targetUnit.hp <= 0) return;
  const finalDamage = Math.max(1, Math.round(rawDamage));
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
    targetUnit.hp = Math.max(0, prevHp - remainingDamage);
  }
  targetUnit.hitFlash = 0.14;
  const actualDamage = shieldAbsorbed + (prevHp - targetUnit.hp);
  const killed = prevHp > 0 && targetUnit.hp <= 0;

  if (actualDamage > 0) {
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
        targetPlayer.ultimateCharges[targetUnit.defId] = Math.min(
          targetDef.ultimate.maxCharge,
          prevCharge + actualDamage * takenRate
        );
      }
    }
  }

  pushFx(state, {
    type: 'hit',
    x: targetUnit.x,
    y: targetUnit.y,
    team: attackerTeam,
    sourceDefId,
    value: finalDamage,
    shielded,
    isUltimate: options?.fromUltimate,
    isPoison: options?.isPoison,
  });
}

function applyDamage(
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
      if (other.team !== enemyTeam || other.hp <= 0 || other.id === targetId) {
        continue;
      }
      const otherDef = getCharacterDef(other.defId);
      if (!matchesSplashFilter(otherDef.targeting.layer, targetFilter)) {
        continue;
      }
      const dist = Math.hypot(other.x - impactX, other.y - impactY);
      if (dist <= splashRadius + otherDef.stats.hitRadius) {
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

function getNavigationTarget(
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

function isOnAnyBridgeX(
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

function resolveUnitSeparationAndBounds(state: GameState): void {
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

function finishByHpComparison(state: GameState): void {
  state.status = 'finished';
  const hp0 = state.towers[0].hp;
  const hp1 = state.towers[1].hp;
  if (hp0 > hp1) {
    state.winner = 0;
  } else if (hp1 > hp0) {
    state.winner = 1;
  } else {
    state.winner = 'draw';
  }
}

export function stepSimulation(state: GameState, dt: number): void {
  // Faire vieillir les effets visuels même juste après la fin du match pour l'explosion finale
  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  state.fxEvents = state.fxEvents.filter((fx) => {
    fx.age += clampedDt;
    return fx.age < FX_EVENT_TTL;
  });

  for (const tower of state.towers) {
    tower.hitFlash = Math.max(0, tower.hitFlash - clampedDt);
    tower.recoil = Math.max(0, tower.recoil - clampedDt * 5);
  }

  if (state.status !== 'playing') return;

  state.tick += 1;

  if (state.timeStop) {
    state.timeStop.remaining = Math.max(0, state.timeStop.remaining - clampedDt);
    if (state.timeStop.remaining <= 0) {
      state.timeStop = null;
    }
  }
  const isTimeStopped = state.timeStop !== null;

  if (!isTimeStopped) {
    state.elapsed += clampedDt;
    if (state.arenaMode === 'training') {
      state.cashMultiplier = 1;
      state.isDoubleCash = false;
    } else if (!state.isOvertime) {
      state.timeRemaining = Math.max(0, state.timeRemaining - clampedDt);
      state.cashMultiplier =
        state.timeRemaining <= TRIPLE_CASH_TIME_REMAINING
          ? 3
          : state.timeRemaining <= DOUBLE_CASH_TIME_REMAINING
            ? 2
            : 1;
      state.isDoubleCash = state.cashMultiplier >= 2;
    } else {
      state.overtimeRemaining = Math.max(0, state.overtimeRemaining - clampedDt);
      state.cashMultiplier = 3;
      state.isDoubleCash = true;
    }

    // 1. Régénération de l'argent (figée pendant l'arrêt du temps de Léoy)
    const cashRate = CASH_REGEN_PER_SEC * state.cashMultiplier;
    for (const player of state.players) {
      player.cash = Math.min(MAX_CASH, player.cash + cashRate * clampedDt);
    }
  }

  // 2. Déploiements en attente (les cartes posées pendant l'arrêt du temps se matérialisent puis sont figées)
  const remainingDeploys = [];
  for (const deploy of state.pendingDeploys) {
    deploy.remaining -= clampedDt;
    if (deploy.remaining <= 0) {
      const def = getCharacterDef(deploy.defId);
      const count = def.count;
      pushFx(state, {
        type: 'deploy',
        x: deploy.x,
        y: deploy.y,
        team: deploy.team,
        radius: def.stats.hitRadius * 1.8,
        color: def.visuals.placeholder.color,
      });

      for (let i = 0; i < count; i++) {
        const offsetX =
          count > 1 ? (i - (count - 1) / 2) * (def.stats.hitRadius * 2.4) : 0;
        const unitId = `u_${state.nextEntityId++}`;
        state.units.push({
          id: unitId,
          defId: def.id,
          team: deploy.team,
          x: deploy.x + offsetX,
          y: deploy.y,
          vx: 0,
          vy: 0,
          hp: def.stats.hp,
          maxHp: def.stats.hp,
          shieldHp: 0,
          maxShieldHp: 0,
          animState: 'walk',
          facingUp: deploy.team === 0,
          facingLeft: false,
          targetId: null,
          attackCooldown: 0,
          windupTimer: 0,
          isWindingUp: false,
          attackAngle: deploy.team === 0 ? -Math.PI / 2 : Math.PI / 2,
          hitFlash: 0,
          spawnAge: 0,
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
        });
      }
    } else {
      remainingDeploys.push(deploy);
    }
  }
  state.pendingDeploys = remainingDeploys;

  // 3. Ciblage, combat et déplacement des unités
  for (const unit of state.units) {
    if (unit.hp <= 0) continue;

    unit.hitFlash = Math.max(0, unit.hitFlash - clampedDt);
    unit.spawnAge += clampedDt;

    if (isUnitFrozenByTimeStop(state, unit)) {
      unit.vx = 0;
      unit.vy = 0;
      continue;
    }

    unit.attackCooldown = Math.max(0, unit.attackCooldown - clampedDt);
    unit.ultTimer = Math.max(0, unit.ultTimer - clampedDt);
    if (unit.ultTimer <= 0 && unit.shieldHp > 0) {
      unit.shieldHp = 0;
      unit.maxShieldHp = 0;
    }
    unit.ultRevealTimer = Math.max(0, unit.ultRevealTimer - clampedDt);
    unit.tauntTimer = Math.max(0, unit.tauntTimer - clampedDt);
    if (unit.tauntTimer <= 0) {
      unit.tauntTargetId = null;
    }
    unit.slowTimer = Math.max(0, unit.slowTimer - clampedDt);
    if (unit.slowTimer <= 0) {
      unit.slowFactor = 1;
    }

    // Dégâts continus de poison (Saasha)
    if (unit.poisonTimer > 0 && unit.poisonTeam !== null) {
      unit.poisonTimer = Math.max(0, unit.poisonTimer - clampedDt);
      unit.poisonTickTimer -= clampedDt;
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
      if (unit.hp <= 0) continue;
    }

    if (unit.knockbackTimer > 0) {
      const kbStep = Math.min(clampedDt, unit.knockbackTimer);
      unit.x += unit.knockbackVx * kbStep;
      unit.y += unit.knockbackVy * kbStep;
      unit.knockbackTimer = Math.max(0, unit.knockbackTimer - clampedDt);
      unit.isWindingUp = false;
      unit.windupTimer = 0;
      unit.vx = 0;
      unit.vy = 0;
      unit.animState = 'idle';
      if (unit.knockbackTimer <= 0) {
        unit.knockbackVx = 0;
        unit.knockbackVy = 0;
      }
      continue;
    }

    const def = getCharacterDef(unit.defId);

    // Visuel des gerbes enflammées autour de Drogon pendant son ultime (sans dégâts d'aura)
    if (isUnitDrogonInferno(unit)) {
      unit.ultTickTimer -= clampedDt;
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

    const leoyUlt = isUnitLeoyTimeStop(unit);
    const drogonUlt = isUnitDrogonInferno(unit);
    const slowMult = unit.slowTimer > 0 ? unit.slowFactor : 1;
    const atkSpeedMult = leoyUlt
      ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
      : drogonUlt
        ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
        : 1;
    const effAttackInterval = def.stats.attackInterval / (atkSpeedMult * slowMult);
    const effAttackWindup =
      def.stats.attackWindup / ((leoyUlt || drogonUlt ? atkSpeedMult : 1) * slowMult);
    const effMoveSpeed =
      def.stats.moveSpeed *
      (leoyUlt ? (def.ultimate?.moveSpeedMultiplier ?? 1.75) : 1) *
      slowMult;
    const effDamage = leoyUlt
      ? Math.round(def.stats.damage * (def.ultimate?.damageMultiplier ?? 2.15))
      : def.stats.damage;

    const healTarget =
      unit.tauntTimer > 0 ? null : acquireHealTarget(state, unit);
    const target = healTarget ?? acquireUnitTarget(state, unit);
    unit.targetId = target.id;

    const dxTarget = target.x - unit.x;
    const dyTarget = target.y - unit.y;
    const centerDist = Math.hypot(dxTarget, dyTarget);
    const effectiveDist = Math.max(0, centerDist - target.radius - def.stats.hitRadius);
    const effectiveRange = healTarget
      ? (def.behaviors?.healRange ?? def.stats.range)
      : def.stats.range;

    const pounce = def.behaviors?.pounce;
    if (pounce && unit.pounceTimer > 0) {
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
        const stepT = Math.min(clampedDt, unit.pounceTimer);
        const stepDist = (gap * stepT) / unit.pounceTimer;
        unit.x += (dxTarget / centerDist) * stepDist;
        unit.y += (dyTarget / centerDist) * stepDist;
      }
      unit.pounceTimer -= clampedDt;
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
          { isProjectile: false, fromUltimate: isUltFrenzy }
        );
        pushFx(state, {
          type: 'pounce_impact',
          x: target.x,
          y: target.y,
          team: unit.team,
          sourceDefId: unit.defId,
          radius: isUltFrenzy ? 44 : 34,
          isUltimate: isUltFrenzy,
        });

        if (isUltFrenzy && !target.isTower) {
          const hitEnemy = state.units.find(
            (e) => e.id === target.id && e.hp > 0
          );
          if (hitEnemy) {
            const kbDist = def.ultimate?.knockbackDist ?? 72;
            const kbDuration = 0.22;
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
              radius: 28,
              isUltimate: true,
            });
          }
          unit.pounceReady = true;
          unit.pounceWalkTimer = 0;
          unit.attackCooldown = 0.26 / Math.max(0.2, slowMult);
        } else {
          unit.pounceReady = false;
          unit.pounceWalkTimer = 0;
          unit.attackCooldown = effAttackInterval;
        }
      }
      continue;
    }

    if (
      pounce &&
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
      continue;
    }

    if (effectiveDist <= effectiveRange) {
      unit.pounceWalkTimer = 0;
      if (unit.defId === 'antonn' && unit.ultAntonnReady) {
        unit.ultAntonnReady = false;
        triggerAntonnLightning(state, unit, target);
      }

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
      unit.animState = 'attack';

      if (unit.isWindingUp) {
        unit.windupTimer -= clampedDt;
        if (unit.windupTimer <= 0) {
          unit.isWindingUp = false;
          unit.windupTimer = 0;
          unit.attackCooldown = Math.max(0.05, effAttackInterval - effAttackWindup);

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
              damage: Math.round(def.stats.damage * mult),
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
              damage: Math.round(def.stats.damage * mult),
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
          } else if (healTarget && def.behaviors?.healAmount) {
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
              damage: def.behaviors.healAmount,
              splashRadius: 0,
              targetFilter: 'all',
            });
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
            for (let idx = 0; idx < targets.length; idx++) {
              const t = targets[idx]!;
              const isPoisonShot = usePoison && idx === 0;
              const shotAngle = Math.atan2(t.y - unit.y, t.x - unit.x);
              const style: ProjectileState['style'] = isPoisonShot
                ? 'saasha_poison_arrow'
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
                          : 'tagi_orb';
              const speed =
                baseProjId === 'saasha_arrow'
                  ? 430
                  : baseProjId === 'antonn_spear'
                    ? 390
                    : baseProjId === 'lantoin_bolt'
                      ? 360
                      : baseProjId === 'elza_frost'
                        ? 340
                        : baseProjId === 'drogon_fireball'
                          ? 340
                          : 310;
              const dmg = isPoisonShot
                ? Math.round(def.stats.damage * (def.ultimate?.damageMultiplier ?? 1.4))
                : def.stats.damage;

              const proj: ProjectileState = {
                id: `p_${state.nextEntityId++}`,
                team: unit.team,
                sourceKind: 'unit',
                sourceDefId: unit.defId,
                style,
                x: unit.x + Math.cos(shotAngle) * (def.stats.hitRadius + 4),
                y: unit.y + Math.sin(shotAngle) * (def.stats.hitRadius + 4),
                targetX: t.x,
                targetY: t.y,
                targetId: t.id,
                speed,
                damage: dmg,
                splashRadius: def.behaviors.splashRadius ?? 0,
                targetFilter: def.targeting.targets,
                fromUltimate: isPoisonShot,
                poisonDps: isPoisonShot ? (def.ultimate?.poisonDps ?? 85) : undefined,
                poisonDuration: isPoisonShot
                  ? (def.ultimate?.poisonDurationSec ?? 7)
                  : undefined,
                slowFactor: def.behaviors.slowEffect?.factor,
                slowDuration: def.behaviors.slowEffect?.duration,
              };
              state.projectiles.push(proj);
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
              { isProjectile: false, fromUltimate: leoyUlt }
            );
          }
        }
      } else if (unit.attackCooldown <= 0) {
        unit.isWindingUp = true;
        unit.windupTimer = effAttackWindup;
      }
      continue;
    }

    // Hors de portée : annule un windup interrompu et marche vers la cible
    unit.isWindingUp = false;
    unit.windupTimer = 0;

    const isFlying = def.targeting.layer === 'air';
    const waypoint = getNavigationTarget(
      unit,
      target.x,
      target.y,
      isFlying,
      getArenaBridges(state.arenaMode)
    );
    const dx = waypoint.x - unit.x;
    const dy = waypoint.y - unit.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.5) {
      const moveSpeedNow =
        effMoveSpeed * (pounce && !target.isTower ? pounce.sprintMultiplier : 1);
      unit.vx = (dx / dist) * moveSpeedNow;
      unit.vy = (dy / dist) * moveSpeedNow;
      unit.x += unit.vx * clampedDt;
      unit.y += unit.vy * clampedDt;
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
      unit.pounceWalkTimer += clampedDt;
      if (unit.pounceWalkTimer >= pounce.rearmWalkSec) {
        unit.pounceReady = true;
        unit.pounceWalkTimer = 0;
      }
    }
  }

  // 3b. Zones actives (Vortex de Lantoin / Blizzard d'Elza)
  if (!isTimeStopped && state.zones.length > 0) {
    const activeZones = [];
    for (const zone of state.zones) {
      zone.remaining -= clampedDt;
      zone.tickTimer -= clampedDt;
      const enemyTeam: TeamId = zone.team === 0 ? 1 : 0;

      if (zone.pullSpeed > 0) {
        for (const u of state.units) {
          if (u.team !== enemyTeam || u.hp <= 0) continue;
          const dx = zone.x - u.x;
          const dy = zone.y - u.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= zone.radius && dist > 10) {
            const pullStep = Math.min(dist - 8, zone.pullSpeed * clampedDt);
            u.x += (dx / dist) * pullStep;
            u.y += (dy / dist) * pullStep;
          }
        }
      }

      if (zone.slowFactor < 1) {
        for (const u of state.units) {
          if (u.team !== enemyTeam || u.hp <= 0) continue;
          const uDef = getCharacterDef(u.defId);
          if (Math.hypot(u.x - zone.x, u.y - zone.y) <= zone.radius + uDef.stats.hitRadius) {
            applySlow(u, zone.slowFactor, 0.3);
          }
        }
      }

      if (zone.dps > 0 && zone.tickTimer <= 0) {
        zone.tickTimer += 0.5;
        const tickDmg = Math.max(1, Math.round(zone.dps * 0.5));
        for (const u of state.units) {
          if (u.team !== enemyTeam || u.hp <= 0) continue;
          const uDef = getCharacterDef(u.defId);
          if (Math.hypot(u.x - zone.x, u.y - zone.y) <= zone.radius + uDef.stats.hitRadius) {
            dealDamageToUnit(state, zone.team, u, tickDmg, zone.sourceDefId, {
              isProjectile: false,
              fromUltimate: true,
            });
          }
        }
        const enemyTower = state.towers[enemyTeam];
        if (
          enemyTower.hp > 0 &&
          Math.hypot(enemyTower.x - zone.x, enemyTower.y - zone.y) <=
            zone.radius + enemyTower.radius
        ) {
          dealDamageToTower(
            state,
            zone.team,
            enemyTower,
            enemyTower.x,
            enemyTower.y,
            tickDmg,
            zone.sourceDefId,
            { isProjectile: false, fromUltimate: true }
          );
        }
      }

      if (zone.remaining > 0) {
        activeZones.push(zone);
      }
    }
    state.zones = activeZones;
  }

  // 4. Séparation douce & limites du canal/arène
  resolveUnitSeparationAndBounds(state);

  // 5. Tours QG défensives (figées pendant l'arrêt du temps)
  if (!isTimeStopped) {
    for (const tower of state.towers) {
      if (tower.hp <= 0) continue;
      if (state.arenaMode === 'training' && tower.team === 0) continue;

      if (tower.poisonTimer > 0 && tower.poisonTeam !== null) {
        tower.poisonTimer = Math.max(0, tower.poisonTimer - clampedDt);
        tower.poisonTickTimer -= clampedDt;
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

      tower.attackCooldown = Math.max(0, tower.attackCooldown - clampedDt);

      const enemyTeam: TeamId = tower.team === 0 ? 1 : 0;
      let nearestUnit: UnitState | null = null;
      let nearestDist = Number.POSITIVE_INFINITY;

      for (const u of state.units) {
        if (u.team !== enemyTeam || u.hp <= 0 || isUnitStealthed(u)) continue;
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

  // 6. Déplacement et impact des projectiles (figés pendant l'arrêt du temps)
  if (!isTimeStopped) {
    const distToSegment = (
      px: number,
      py: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number
    ): number => {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy;
      if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
      return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
    };

    const activeProjectiles: ProjectileState[] = [];
    for (const proj of state.projectiles) {
      if (proj.piercing && proj.dirX !== undefined && proj.dirY !== undefined) {
        const prevX = proj.x;
        const prevY = proj.y;
        const step = proj.speed * clampedDt;
        proj.x += proj.dirX * step;
        proj.y += proj.dirY * step;
        proj.traveled = (proj.traveled ?? 0) + step;
        proj.targetX = proj.x + proj.dirX * 40;
        proj.targetY = proj.y + proj.dirY * 40;

        const pierceRadius = proj.pierceRadius ?? 30;
        const hitIds = (proj.hitTargetIds ??= []);
        const enemyTeam: TeamId = proj.team === 0 ? 1 : 0;

        for (const u of state.units) {
          if (u.team !== enemyTeam || u.hp <= 0 || hitIds.includes(u.id)) continue;
          const uDef = getCharacterDef(u.defId);
          if (!matchesTargetFilter(uDef.targeting.layer, proj.targetFilter)) continue;
          const d = distToSegment(u.x, u.y, prevX, prevY, proj.x, proj.y);
          if (d <= pierceRadius + uDef.stats.hitRadius) {
            hitIds.push(u.id);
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
              { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate) }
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
            { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate) }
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
      const step = proj.speed * clampedDt;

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
          { isProjectile: true, fromUltimate: Boolean(proj.fromUltimate) }
        );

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
            const hitUnit = state.units.find(
              (u) => u.id === proj.targetId && u.hp > 0
            );
            if (hitUnit) {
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

  // 7. Nettoyage des unités mortes
  const survivingUnits: UnitState[] = [];
  for (const u of state.units) {
    if (u.hp <= 0) {
      const def = getCharacterDef(u.defId);
      pushFx(state, {
        type: 'death',
        x: u.x,
        y: u.y,
        team: u.team,
        color: def.visuals.placeholder.color,
        radius: def.stats.hitRadius,
      });
    } else {
      survivingUnits.push(u);
    }
  }
  state.units = survivingUnits;

  // 8. Conditions de victoire : destruction d'un QG
  if (state.arenaMode === 'training') {
    if (state.towers[1].hp <= 0) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[1].x,
        y: state.towers[1].y,
        team: 0,
        radius: state.towers[1].radius * 1.9,
      });
      state.status = 'finished';
      state.winner = 0;
    }
    return;
  }

  const t0Dead = state.towers[0].hp <= 0;
  const t1Dead = state.towers[1].hp <= 0;
  if (t0Dead || t1Dead) {
    if (t0Dead) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[0].x,
        y: state.towers[0].y,
        team: 1,
        radius: state.towers[0].radius * 1.9,
      });
    }
    if (t1Dead) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[1].x,
        y: state.towers[1].y,
        team: 0,
        radius: state.towers[1].radius * 1.9,
      });
    }

    state.status = 'finished';
    if (t0Dead && t1Dead) state.winner = 'draw';
    else if (t1Dead) state.winner = 0;
    else state.winner = 1;
    return;
  }

  // 9. Chrono régulier & Mort Subite (prolongation si égalité à 0:00)
  if (!isTimeStopped) {
    if (!state.isOvertime && state.timeRemaining <= 0) {
      if (Math.abs(state.towers[0].hp - state.towers[1].hp) > 0.1) {
        finishByHpComparison(state);
      } else {
        state.isOvertime = true;
        state.overtimeRemaining = OVERTIME_DURATION_SEC;
        state.cashMultiplier = 3;
        state.isDoubleCash = true;
      }
    } else if (state.isOvertime && state.overtimeRemaining <= 0) {
      finishByHpComparison(state);
    }
  }
}
