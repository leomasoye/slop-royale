import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BRIDGES,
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
  return unit.defId === 'aleix' && unit.ultTimer > 0;
}

function createTower(team: TeamId): TowerState {
  const cfg = TOWERS[team];
  return {
    team,
    x: cfg.x,
    y: cfg.y,
    radius: cfg.radius,
    hp: cfg.maxHp,
    maxHp: cfg.maxHp,
    range: TOWER_RANGE,
    damage: TOWER_DAMAGE,
    attackInterval: TOWER_ATTACK_INTERVAL,
    attackCooldown: 0,
    targetId: null,
    aimAngle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    recoil: 0,
    hitFlash: 0,
  };
}

export function createInitialGameState(
  decks?: [string[] | undefined, string[] | undefined],
  options?: { shuffle?: boolean }
): GameState {
  const deck0 = sanitizeDeck(decks?.[0]);
  const deck1 = sanitizeDeck(decks?.[1]);
  const shuffle = options?.shuffle ?? true;
  const start0 = createStartingHandAndQueue(deck0, shuffle);
  const start1 = createStartingHandAndQueue(deck1, shuffle);

  return {
    tick: 0,
    elapsed: 0,
    timeRemaining: MATCH_DURATION_SEC,
    isOvertime: false,
    overtimeRemaining: OVERTIME_DURATION_SEC,
    isDoubleCash: false,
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
    towers: [createTower(0), createTower(1)],
    units: [],
    projectiles: [],
    pendingDeploys: [],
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

export function canActivateUltimate(
  state: GameState,
  team: TeamId,
  defId: string
): boolean {
  if (state.status !== 'playing') return false;
  const player = state.players[team];
  if (!player.deck.includes(defId)) return false;

  const def = getCharacterDef(defId);
  if (!def.ultimate) return false;

  const charge = player.ultimateCharges[defId] ?? 0;
  if (charge < def.ultimate.maxCharge) return false;

  return state.units.some((u) => u.team === team && u.defId === defId && u.hp > 0);
}

export function activateUltimate(
  state: GameState,
  team: TeamId,
  defId: string
): boolean {
  if (!canActivateUltimate(state, team, defId)) {
    return false;
  }

  const def = getCharacterDef(defId);
  const ult = def.ultimate!;
  const player = state.players[team];

  player.ultimateCharges[defId] = 0;
  player.stats.ultimatesUsed += 1;
  ensureUnitStats(player.stats, defId).ultimatesUsed += 1;

  for (const u of state.units) {
    if (u.team !== team || u.defId !== defId || u.hp <= 0) continue;

    if (ult.kind === 'tagi_piercing_orb') {
      u.ultTagiReady = true;
    } else if (ult.kind === 'viktor_stealth') {
      u.ultTimer = ult.durationSec ?? 10;
      u.ultRevealTimer = 0;
    } else if (ult.kind === 'aleix_projectile_shield') {
      u.ultTimer = ult.durationSec ?? 9;
    }

    pushFx(state, {
      type: 'ultimate_activate',
      x: u.x,
      y: u.y,
      team,
      sourceDefId: defId,
      radius: def.stats.hitRadius * 2.2,
    });
  }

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

interface DamageOptions {
  isProjectile?: boolean;
  fromUltimate?: boolean;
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
  let reducedDamage = rawDamage;
  let shielded = false;

  if (options?.isProjectile && isUnitShielded(targetUnit)) {
    const targetDef = getCharacterDef(targetUnit.defId);
    const reduction = targetDef.ultimate?.projectileDamageReduction ?? 0.65;
    reducedDamage = rawDamage * (1 - reduction);
    shielded = true;
  }

  const finalDamage = Math.max(1, Math.round(reducedDamage));
  const prevHp = targetUnit.hp;
  targetUnit.hp = Math.max(0, prevHp - finalDamage);
  targetUnit.hitFlash = 0.14;
  const actualDamage = prevHp - targetUnit.hp;
  const killed = prevHp > 0 && targetUnit.hp <= 0;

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

  pushFx(state, {
    type: 'hit',
    x: targetUnit.x,
    y: targetUnit.y,
    team: attackerTeam,
    sourceDefId,
    value: finalDamage,
    shielded,
    isUltimate: options?.fromUltimate,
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
  isFlying: boolean
): { x: number; y: number } {
  if (isFlying) {
    return { x: targetX, y: targetY };
  }

  const riverCenterY = (RIVER_Y_MIN + RIVER_Y_MAX) / 2;
  const needsCrossDown = unit.y < RIVER_Y_MIN && targetY > RIVER_Y_MAX;
  const needsCrossUp = unit.y > RIVER_Y_MAX && targetY < RIVER_Y_MIN;

  if (!needsCrossDown && !needsCrossUp) {
    return { x: targetX, y: targetY };
  }

  let nearestBridge = BRIDGES[0];
  let bestDist = Math.abs(unit.x - BRIDGES[0].x);
  for (let i = 1; i < BRIDGES.length; i++) {
    const dist = Math.abs(unit.x - BRIDGES[i].x);
    if (dist < bestDist) {
      bestDist = dist;
      nearestBridge = BRIDGES[i];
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

function isOnAnyBridgeX(x: number, hitRadius: number): boolean {
  const margin = hitRadius * 0.35;
  for (const bridge of BRIDGES) {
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

    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]!;
      if (b.hp <= 0) continue;
      const defB = getCharacterDef(b.defId);
      if (defA.targeting.layer !== defB.targeting.layer) continue;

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
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
    }
  }

  for (const u of units) {
    if (u.hp <= 0) continue;
    const def = getCharacterDef(u.defId);
    const r = def.stats.hitRadius;

    u.x = Math.max(r + 8, Math.min(ARENA_WIDTH - r - 8, u.x));
    u.y = Math.max(r + 8, Math.min(ARENA_HEIGHT - r - 8, u.y));

    if (def.targeting.layer === 'ground') {
      const inRiverBand = u.y > RIVER_Y_MIN - 2 && u.y < RIVER_Y_MAX + 2;
      if (inRiverBand && !isOnAnyBridgeX(u.x, r)) {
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
  if (hp0 > hp1) state.winner = 0;
  else if (hp1 > hp0) state.winner = 1;
  else state.winner = 'draw';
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
  state.elapsed += clampedDt;

  if (!state.isOvertime) {
    state.timeRemaining = Math.max(0, state.timeRemaining - clampedDt);
    state.isDoubleCash = state.timeRemaining <= DOUBLE_CASH_TIME_REMAINING;
  } else {
    state.overtimeRemaining = Math.max(0, state.overtimeRemaining - clampedDt);
    state.isDoubleCash = true;
  }

  // 1. Régénération de l'argent
  const cashRate = CASH_REGEN_PER_SEC * (state.isDoubleCash ? 2 : 1);
  for (const player of state.players) {
    player.cash = Math.min(MAX_CASH, player.cash + cashRate * clampedDt);
  }

  // 2. Déploiements en attente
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
    unit.attackCooldown = Math.max(0, unit.attackCooldown - clampedDt);
    unit.ultTimer = Math.max(0, unit.ultTimer - clampedDt);
    unit.ultRevealTimer = Math.max(0, unit.ultRevealTimer - clampedDt);

    const def = getCharacterDef(unit.defId);
    const target = acquireUnitTarget(state, unit);
    unit.targetId = target.id;

    const dxTarget = target.x - unit.x;
    const dyTarget = target.y - unit.y;
    const centerDist = Math.hypot(dxTarget, dyTarget);
    const effectiveDist = Math.max(0, centerDist - target.radius - def.stats.hitRadius);

    if (effectiveDist <= def.stats.range) {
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
          unit.attackCooldown = Math.max(
            0.05,
            def.stats.attackInterval - def.stats.attackWindup
          );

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
            const mult = def.ultimate?.damageMultiplier ?? 3;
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
          } else if (def.behaviors?.projectileId) {
            const projId = `p_${state.nextEntityId++}`;
            const isFireball = def.behaviors.projectileId === 'drogon_fireball';
            const proj: ProjectileState = {
              id: projId,
              team: unit.team,
              sourceKind: 'unit',
              sourceDefId: unit.defId,
              style: isFireball ? 'drogon_fireball' : 'tagi_orb',
              x: unit.x + Math.cos(unit.attackAngle) * (def.stats.hitRadius + 4),
              y: unit.y + Math.sin(unit.attackAngle) * (def.stats.hitRadius + 4),
              targetX: target.x,
              targetY: target.y,
              targetId: target.id,
              speed: isFireball ? 340 : 310,
              damage: def.stats.damage,
              splashRadius: def.behaviors.splashRadius ?? 0,
              targetFilter: def.targeting.targets,
              fromUltimate: false,
            };
            state.projectiles.push(proj);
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
              def.stats.damage,
              def.behaviors?.splashRadius ?? 0,
              def.targeting.targets,
              unit.defId,
              { isProjectile: false, fromUltimate: false }
            );
          }
        }
      } else if (unit.attackCooldown <= 0) {
        unit.isWindingUp = true;
        unit.windupTimer = def.stats.attackWindup;
      }
      continue;
    }

    // Hors de portée : annule un windup interrompu et marche vers la cible
    unit.isWindingUp = false;
    unit.windupTimer = 0;

    const isFlying = def.targeting.layer === 'air';
    const waypoint = getNavigationTarget(unit, target.x, target.y, isFlying);
    const dx = waypoint.x - unit.x;
    const dy = waypoint.y - unit.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.5) {
      const speed = def.stats.moveSpeed;
      unit.vx = (dx / dist) * speed;
      unit.vy = (dy / dist) * speed;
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
  }

  // 4. Séparation douce & limites du canal/arène
  resolveUnitSeparationAndBounds(state);

  // 5. Tours QG défensives
  for (const tower of state.towers) {
    if (tower.hp <= 0) continue;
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

  // 6. Déplacement et impact des projectiles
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
    } else {
      proj.x += (dx / dist) * step;
      proj.y += (dy / dist) * step;
      activeProjectiles.push(proj);
    }
  }
  state.projectiles = activeProjectiles;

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
  if (!state.isOvertime && state.timeRemaining <= 0) {
    if (Math.abs(state.towers[0].hp - state.towers[1].hp) > 0.1) {
      finishByHpComparison(state);
    } else {
      state.isOvertime = true;
      state.overtimeRemaining = OVERTIME_DURATION_SEC;
      state.isDoubleCash = true;
    }
  } else if (state.isOvertime && state.overtimeRemaining <= 0) {
    finishByHpComparison(state);
  }
}
