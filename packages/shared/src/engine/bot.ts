import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DEPLOY_DELAY_SEC,
  TOWERS,
  TOWER_ATTACK_INTERVAL,
  TOWER_DAMAGE,
  TOWER_RANGE,
  getArenaBridges,
  type BridgeRect,
} from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import type { CharacterDef, TargetFilter, TargetLayer } from '../characters/types.js';
import { getPveStageDef } from '../pve/stages.js';
import { isPointInHazard } from './hazards.js';
import {
  activateUltimate,
  canActivateUltimate,
  clampToDeployZone,
  getUltimateTargetUnit,
  isTowerPoisoned,
  isUnitFadingOut,
  isUnitPoisoned,
  isUnitStealthed,
  playCard,
} from './simulation.js';
import { toDisplayState } from './perspective.js';
import type { BotDifficulty, GameState, TeamId, UnitState } from './types.js';

interface BotActionSink {
  playCard: (cardId: string, x: number, y: number) => boolean;
  activateUltimate: (defId: string) => boolean;
}

let activeBotActionSink: BotActionSink | null = null;
let activeBotRng: () => number = Math.random;

function invokeBotUltimate(state: GameState, defId: string): boolean {
  return activeBotActionSink
    ? activeBotActionSink.activateUltimate(defId)
    : activateUltimate(state, 1, defId);
}

export interface BotState {
  decisionTimer: number;
  preferredLane: 'left' | 'right';
  lastPunishAt: number;
  rng?: () => number;
}

export const BOT_TOWER_MAX_HP: Record<BotDifficulty, number> = {
  chill: 2000,
  normal: 2500,
  hard: 3000,
  god: 5000,
};

export function createBotState(rng: () => number = Math.random): BotState {
  return {
    decisionTimer: 0.7 + rng() * 0.6,
    preferredLane: rng() < 0.5 ? 'left' : 'right',
    lastPunishAt: -99,
    rng,
  };
}

interface BotProfile {
  cadence: number;
  pushThreshold: number;
  leakThreshold: number;
  jitter: number;
  predictDelay: number;
  useCenterPull: boolean;
  useBacklineSnipe: boolean;
  useSlowTankStart: boolean;
  useOppositePunish: boolean;
  isGod: boolean;
}

const DIFFICULTY_PROFILES: Record<BotDifficulty, BotProfile> = {
  chill: {
    cadence: 1.55,
    pushThreshold: 8.6,
    leakThreshold: 9.8,
    jitter: 24,
    predictDelay: 0.25,
    useCenterPull: false,
    useBacklineSnipe: false,
    useSlowTankStart: false,
    useOppositePunish: false,
    isGod: false,
  },
  normal: {
    cadence: 0.85,
    pushThreshold: 7.2,
    leakThreshold: 9.5,
    jitter: 10,
    predictDelay: 0.65,
    useCenterPull: true,
    useBacklineSnipe: true,
    useSlowTankStart: true,
    useOppositePunish: false,
    isGod: false,
  },
  hard: {
    cadence: 0.42,
    pushThreshold: 6.8,
    leakThreshold: 9.2,
    jitter: 4,
    predictDelay: DEPLOY_DELAY_SEC,
    useCenterPull: true,
    useBacklineSnipe: true,
    useSlowTankStart: true,
    useOppositePunish: true,
    isGod: false,
  },
  god: {
    cadence: 0.18,
    pushThreshold: 9.0,
    leakThreshold: 9.6,
    jitter: 1,
    predictDelay: DEPLOY_DELAY_SEC,
    useCenterPull: true,
    useBacklineSnipe: true,
    useSlowTankStart: true,
    useOppositePunish: true,
    isGod: true,
  },
};

interface CardRole {
  def: CharacterDef;
  isAir: boolean;
  hitsAir: boolean;
  canAttack: boolean;
  isRanged: boolean;
  isLongRanged: boolean;
  isSplash: boolean;
  isHeavyTank: boolean;
  isTanky: boolean;
  isFastAssassin: boolean;
  isFragileRanged: boolean;
  isHealer: boolean;
  isPacifistHealer: boolean;
  hasAllyAura: boolean;
  dps: number;
}

function classifyCard(cardId: string): CardRole {
  const def = getCharacterDef(cardId);
  const { hp, damage, attackInterval, range, moveSpeed } = def.stats;
  const canAttack = damage > 0 && def.behaviors?.canAttackEnemies !== false;
  const isAir = def.targeting.layer === 'air';
  const hitsAir =
    canAttack && (def.targeting.targets === 'all' || def.targeting.targets === 'air');
  const isRanged = range >= 80;
  const isLongRanged = range >= 105;
  const isSplash = (def.behaviors?.splashRadius ?? 0) > 0;
  const isHeavyTank = hp >= 1400;
  const isTanky = hp >= 700;
  const isFastAssassin = moveSpeed >= 80 && range < 60;
  const isFragileRanged = isLongRanged && hp < 500;
  const isHealer = (def.behaviors?.healAmount ?? 0) > 0;
  const isPacifistHealer = isHealer && !canAttack;
  const hasAllyAura = Boolean(def.behaviors?.allyAuraAttackSpeed);
  const dps = canAttack
    ? (damage * (def.behaviors?.multiTargetCount ?? 1)) / Math.max(0.1, attackInterval)
    : 0;
  return {
    def,
    isAir,
    hitsAir,
    canAttack,
    isRanged,
    isLongRanged,
    isSplash,
    isHeavyTank,
    isTanky,
    isFastAssassin,
    isFragileRanged,
    isHealer,
    isPacifistHealer,
    hasAllyAura,
    dps,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getSortedArenaBridges(state: GameState): readonly BridgeRect[] {
  const bridges = getArenaBridges(state.arenaId);
  if (bridges.length === 0) {
    return [
      { id: 'left', x: 130, width: 120, yMin: 400, yMax: 440 },
      { id: 'right', x: 410, width: 120, yMin: 400, yMax: 440 },
    ];
  }
  if (bridges.length <= 1) return bridges;
  return [...bridges].sort((a, b) => a.x - b.x);
}

function getNearestBridge(state: GameState, x: number): BridgeRect {
  const bridges = getSortedArenaBridges(state);
  let best = bridges[0]!;
  let bestDist = Math.abs(x - best.x);
  for (let i = 1; i < bridges.length; i++) {
    const cand = bridges[i]!;
    const d = Math.abs(x - cand.x);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

function getOppositeBridge(state: GameState, commitX: number): BridgeRect {
  const bridges = getSortedArenaBridges(state);
  let furthest = bridges[0]!;
  let maxDist = Math.abs(commitX - furthest.x);
  for (let i = 1; i < bridges.length; i++) {
    const cand = bridges[i]!;
    const d = Math.abs(commitX - cand.x);
    if (d > maxDist) {
      maxDist = d;
      furthest = cand;
    }
  }
  return furthest;
}

function getBridgeForLane(
  state: GameState,
  lane: 'left' | 'right',
  preferCenter = false
): BridgeRect {
  const bridges = getSortedArenaBridges(state);
  if (bridges.length === 1) {
    return bridges[0]!;
  }
  if (preferCenter && bridges.length >= 3) {
    return bridges[Math.floor(bridges.length / 2)]!;
  }
  return lane === 'left' ? bridges[0]! : bridges[bridges.length - 1]!;
}

export function isPositionHazardousForCard(
  state: GameState,
  cardId: string,
  x: number,
  y: number
): boolean {
  const def = getCharacterDef(cardId);
  const padding = def.stats.hitRadius + 14;

  const sw = state.pveState?.sandworm;
  if (sw && (sw.phase === 'telegraph' || sw.phase === 'erupting')) {
    if (Math.hypot(x - sw.strikeX, y - sw.strikeY) <= sw.strikeRadius + padding) {
      return true;
    }
  }

  const lv = state.pveState?.leviathan;
  if (lv && (lv.phase === 'diving_telegraph' || lv.phase === 'surging')) {
    if (Math.abs(x - lv.surgeLaneX) <= lv.surgeWidth * 0.5 + padding) {
      return true;
    }
  }

  if (state.hazards.length === 0) return false;
  const arena = getArenaDef(state.arenaId);
  const stageHazards = state.pveState?.stageId
    ? (getPveStageDef(state.pveState.stageId)?.hazards ?? [])
    : [];
  const rulesById = new Map(
    [...arena.hazards, ...stageHazards].map((r) => [r.id, r] as const)
  );

  for (const hazard of state.hazards) {
    if (hazard.phase !== 'telegraph' && hazard.phase !== 'active') continue;
    const rule = rulesById.get(hazard.ruleId);
    if (rule?.targetLayer === 'ground' && def.targeting.layer !== 'ground') {
      continue;
    }
    if (isPointInHazard(hazard, x, y, padding)) {
      return true;
    }
  }
  return false;
}

function findSafeDeployPosition(
  state: GameState,
  cardId: string,
  x: number,
  y: number
): { x: number; y: number } | null {
  const base = clampToDeployZone(1, x, y, state.arenaId);
  if (!isPositionHazardousForCard(state, cardId, base.x, base.y)) {
    return base;
  }

  const dxOffsets = [0, -70, 70, -140, 140, -210, 210];
  const dyOffsets = [0, -45, 45, -90, 90];
  let bestPos: { x: number; y: number } | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const dx of dxOffsets) {
    for (const dy of dyOffsets) {
      if (dx === 0 && dy === 0) continue;
      const candidate = clampToDeployZone(1, base.x + dx, base.y + dy, state.arenaId);
      if (isPositionHazardousForCard(state, cardId, candidate.x, candidate.y)) {
        continue;
      }
      const dist = Math.hypot(candidate.x - base.x, candidate.y - base.y);
      if (dist < bestDist) {
        bestDist = dist;
        bestPos = candidate;
      }
    }
  }

  return bestPos;
}

function deployWithJitter(
  state: GameState,
  cardId: string,
  x: number,
  y: number,
  jitter: number
): boolean {
  const jx = (activeBotRng() * 2 - 1) * jitter;
  const jy = (activeBotRng() * 2 - 1) * jitter * 0.6;
  const safe = findSafeDeployPosition(state, cardId, x + jx, y + jy);
  if (!safe) return false;
  return activeBotActionSink
    ? activeBotActionSink.playCard(cardId, safe.x, safe.y)
    : playCard(state, 1, cardId, safe.x, safe.y);
}

function canHitLayer(filter: TargetFilter, layer: TargetLayer): boolean {
  if (filter === 'all') return true;
  return filter === layer;
}

function predictPos(unit: UnitState, leadSec: number): { x: number; y: number } {
  return {
    x: clamp(unit.x + unit.vx * leadSec, 20, ARENA_WIDTH - 20),
    y: clamp(unit.y + unit.vy * leadSec, 20, ARENA_HEIGHT - 20),
  };
}

function getAffordableRoles(hand: string[], cash: number): CardRole[] {
  const roles: CardRole[] = [];
  for (const id of hand) {
    const role = classifyCard(id);
    if (cash >= role.def.cost) {
      roles.push(role);
    }
  }
  return roles;
}

function chooseGodDefensivePosition(
  state: GameState,
  cardRole: CardRole,
  threatRole: CardRole,
  px: number,
  py: number
): { x: number; y: number } {
  // Snipe direct sur les unités à distance ayant déjà franchi la rivière
  if (cardRole.isFastAssassin && threatRole.isRanged && py <= 378) {
    return {
      x: clamp(px + (px < 270 ? -12 : 12), 24, ARENA_WIDTH - 24),
      y: clamp(py + 10, 120, 378),
    };
  }

  // Placement d'aura alliée (ex: Batys) : rester à <= 65 px derrière un allié combattant
  if (cardRole.hasAllyAura) {
    const nearbyAlly = state.units.find(
      (u) =>
        u.team === 1 &&
        u.hp > 0 &&
        classifyCard(u.defId).canAttack &&
        Math.hypot(u.x - px, u.y - py) <= 240
    );
    if (nearbyAlly) {
      return {
        x: clamp(nearbyAlly.x + (nearbyAlly.x < 270 ? 16 : -16), 36, ARENA_WIDTH - 36),
        y: clamp(nearbyAlly.y - 45, 95, 340),
      };
    }
    return {
      x: clamp(px + (px < 270 ? 18 : -18), 40, ARENA_WIDTH - 40),
      y: clamp(py - 85, 120, 235),
    };
  }

  // Géométrie anti-splash pour nos tireurs / lanciers (même voie, dans la zone de tir du donjon)
  if (cardRole.isFragileRanged || cardRole.def.id === 'antonn') {
    const y = clamp(py - 185, 105, 175);
    const candidateXs = px < 270 ? [165, 140, 195] : [375, 400, 345];

    let bestX = candidateXs[0]!;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const cx of candidateXs) {
      let score = -Math.abs(cx - px) * 0.25;
      const distTower = Math.hypot(cx - TOWERS[1].x, y - TOWERS[1].y);
      if (threatRole.isSplash || threatRole.def.id === 'antonn') {
        score += distTower >= 95 ? 80 : -120;
      } else {
        score += distTower >= 65 ? 25 : -30;
      }
      for (const ally of state.units) {
        if (ally.team !== 1 || ally.hp <= 0) continue;
        const d = Math.hypot(ally.x - cx, ally.y - y);
        if (d < 80) score -= (80 - d) * 1.6;
      }
      for (const dep of state.pendingDeploys) {
        if (dep.team !== 1) continue;
        const d = Math.hypot(dep.x - cx, dep.y - y);
        if (d < 80) score -= (80 - d) * 1.6;
      }
      if (isPositionHazardousForCard(state, cardRole.def.id, cx, y)) {
        score -= 500;
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
      }
    }
    return { x: bestX, y };
  }

  if (cardRole.isAir) {
    return {
      x: clamp(px + (px < 270 ? 22 : -22), 40, ARENA_WIDTH - 40),
      y: clamp(py - 90, 155, 260),
    };
  }

  // Kiting croisé : attire les mêlées terrestres de l'autre côté du centre en plein feu du donjon
  if (
    !cardRole.isAir &&
    !threatRole.isAir &&
    (threatRole.def.id === 'aleix' ||
      threatRole.def.id === 'al' ||
      threatRole.def.id === 'leoy' ||
      threatRole.def.id === 'viktor' ||
      threatRole.def.id === 'pauwl' ||
      threatRole.def.id === 'yso')
  ) {
    return {
      x: px < 270 ? 295 : 245,
      y: clamp(py - 65, 165, 225),
    };
  }

  return {
    x: px < 270 ? Math.min(258, px + 54) : Math.max(282, px - 54),
    y: clamp(py - 32, 165, 255),
  };
}

function chooseDefensivePosition(
  state: GameState,
  cardRole: CardRole,
  threatRole: CardRole,
  px: number,
  py: number,
  profile: BotProfile
): { x: number; y: number } {
  if (cardRole.isFragileRanged) {
    let x = px < 270 ? clamp(px + 105, 190, 355) : clamp(px - 105, 185, 350);
    if (threatRole.isAir && threatRole.isSplash && Math.abs(x - TOWERS[1].x) < 75) {
      x = x < TOWERS[1].x ? TOWERS[1].x - 82 : TOWERS[1].x + 82;
    }
    const y = clamp(py - 135, 115, 220);
    return { x, y };
  }

  if (cardRole.isAir) {
    return {
      x: px + (px < 270 ? 20 : -20),
      y: clamp(py - 55, 155, 330),
    };
  }

  if (cardRole.isFastAssassin) {
    return {
      x: px + (px < 270 ? 28 : -28),
      y: clamp(py - 20, 145, 355),
    };
  }

  if (profile.useCenterPull && !threatRole.isAir) {
    return {
      x: px < 270 ? Math.min(252, px + 54) : Math.max(288, px - 54),
      y: clamp(py - 32, 165, 255),
    };
  }

  const bridgeX = getNearestBridge(state, px).x;
  return {
    x: (px + bridgeX) * 0.5,
    y: py < 230 ? 185 : Math.min(350, py - 55),
  };
}

function chooseOffensivePosition(
  state: GameState,
  cardRole: CardRole,
  lane: 'left' | 'right',
  profile: BotProfile
): { x: number; y: number } {
  const bridges = getSortedArenaBridges(state);
  const preferCenter = bridges.length >= 3 && activeBotRng() < 0.34;
  const bridge = getBridgeForLane(state, lane, preferCenter);

  if (cardRole.isHeavyTank) {
    if (profile.useSlowTankStart && !state.isOvertime && state.timeRemaining > 25) {
      return { x: lane === 'left' ? 200 : 340, y: 56 };
    }
    return { x: bridge.x, y: 265 };
  }

  if (cardRole.isAir) {
    return { x: lane === 'left' ? 145 : 395, y: 350 };
  }

  if (cardRole.isFastAssassin) {
    return { x: bridge.x + (lane === 'left' ? -8 : 8), y: 368 };
  }

  if (cardRole.isFragileRanged) {
    return { x: lane === 'left' ? 185 : 355, y: 128 };
  }

  return { x: bridge.x, y: 315 };
}

interface ThreatInfo {
  id: string;
  defId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  role: CardRole;
  distToTower: number;
  urgency: number;
  isPending: boolean;
  pendingRemaining: number;
}

function predictThreatPos(threat: ThreatInfo, leadSec: number): { x: number; y: number } {
  const effectiveLead = threat.isPending
    ? Math.max(0, leadSec - threat.pendingRemaining)
    : leadSec;
  return {
    x: clamp(threat.x + threat.vx * effectiveLead, 20, ARENA_WIDTH - 20),
    y: clamp(threat.y + threat.vy * effectiveLead, 20, ARENA_HEIGHT - 20),
  };
}

function collectThreats(state: GameState, isGod: boolean): ThreatInfo[] {
  const threats: ThreatInfo[] = [];

  for (const u of state.units) {
    if (u.team !== 0 || u.hp <= 0 || isUnitStealthed(u)) continue;
    const role = classifyCard(u.defId);
    const maxY = isGod
      ? role.isAir
        ? 445
        : role.isFastAssassin
          ? 455
          : 425
      : role.isAir || role.isFastAssassin
        ? 600
        : 540;
    if (u.y >= maxY) continue;
    const distToTower = Math.hypot(u.x - TOWERS[1].x, u.y - TOWERS[1].y);
    const urgency =
      (650 - distToTower) * 1.4 +
      (distToTower <= TOWER_RANGE + 30 ? 160 : 0) +
      u.hp * 0.12 +
      role.dps * 0.45 +
      role.def.cost * 18;
    threats.push({
      id: u.id,
      defId: u.defId,
      x: u.x,
      y: u.y,
      vx: u.vx,
      vy: u.vy,
      hp: u.hp,
      maxHp: u.maxHp,
      role,
      distToTower,
      urgency,
      isPending: false,
      pendingRemaining: 0,
    });
  }

  threats.sort((a, b) => b.urgency - a.urgency);
  return threats;
}

function canTowerSoloKillThreat(
  state: GameState,
  threat: ThreatInfo,
  threats: ThreatInfo[]
): boolean {
  const myTower = state.towers[1];
  if (myTower.damage <= 0 || myTower.range <= 0) {
    return false;
  }
  if (threat.isPending || threat.distToTower > myTower.range + 75) {
    return false;
  }
  const hasNearbyThreat = threats.some(
    (other) =>
      other.id !== threat.id &&
      Math.hypot(other.x - threat.x, other.y - threat.y) <= 200
  );
  if (hasNearbyThreat) return false;

  if (threat.hp <= 150 && threat.distToTower <= myTower.range) {
    return true;
  }

  const threatAttackDist =
    TOWERS[1].radius + threat.role.def.stats.hitRadius + threat.role.def.stats.range;
  const walkDist = Math.max(0, threat.distToTower - threatAttackDist);
  const walkTime = walkDist / Math.max(1, threat.role.def.stats.moveSpeed);
  const freeShots = Math.floor(walkTime / Math.max(0.1, myTower.attackInterval));
  const hpAtRange = Math.max(0, threat.hp - freeShots * myTower.damage);
  if (hpAtRange <= 0) return true;

  const shotsToKill = Math.ceil(hpAtRange / TOWER_DAMAGE);
  const timeToKill = shotsToKill * TOWER_ATTACK_INTERVAL;
  const windup = threat.role.def.stats.attackWindup;
  return timeToKill <= windup;
}

function scoreGodDefenseCounter(
  state: GameState,
  cand: CardRole,
  top: ThreatInfo,
  nearbyEnemies: number,
  cash: number
): number {
  let score = 0;

  if (top.role.isHeavyTank) {
    score += cand.dps * 0.36;
    if (cand.def.behaviors?.rampDamage) score += 45;
    if (cand.def.behaviors?.poisonOnHit || cand.def.behaviors?.slowEffect) score += 25;
    if (!top.role.hitsAir && cand.isAir && cand.canAttack) score += 45;
    if (cand.isHeavyTank && state.towers[1].hp >= state.towers[1].maxHp * 0.28 && cash < 9) {
      score -= 45;
    }
  } else if (top.role.isAir) {
    if (cand.hitsAir) {
      score += 50 + cand.dps * 0.3;
      if (cand.isLongRanged) score += 25;
      if (cand.def.behaviors?.slowEffect) score += 22;
    } else {
      score -= 80;
    }
  } else if (top.role.isRanged) {
    if (top.y <= 375) {
      if (
        cand.isFastAssassin ||
        Boolean(cand.def.behaviors?.pounce) ||
        Boolean(cand.def.behaviors?.rampDamage)
      ) {
        score += 55;
      } else if (cand.isTanky && cand.canAttack) {
        score += 40;
      } else if (cand.isAir && cand.canAttack) {
        score += 35;
      }
    } else {
      if (cand.isLongRanged) score += 35;
      if (cand.isTanky && cand.canAttack) score += 30;
      if (cand.isFastAssassin && top.role.isFragileRanged && top.role.isSplash) {
        score -= 30;
      }
    }
  } else {
    // Mêlées rapides, duellistes, combattants
    if (cand.isTanky && cand.canAttack) score += 45;
    if (cand.isAir && cand.canAttack) score += 45;
    if (cand.def.behaviors?.slowEffect) score += 35;
    if (cand.isSplash) score += 28;
    if (cand.isLongRanged) score += 24;
  }

  // Échange positif en bronze
  score += (top.role.def.cost - cand.def.cost) * 14;

  // Valeur de zone contre les paquets
  if (nearbyEnemies >= 2 && cand.isSplash) {
    score += 80;
  }

  // Éviter de gaspiller une carte chère sur une menace faible isolée
  if (
    cand.def.cost >= 6 &&
    top.role.def.cost <= 3 &&
    nearbyEnemies < 2 &&
    state.towers[1].hp > state.towers[1].maxHp * 0.28
  ) {
    score -= 75;
  }

  if (state.towers[1].hp < state.towers[1].maxHp * 0.3 && cand.isTanky) {
    score += 28;
  }

  score += Math.min(18, (cash - cand.def.cost) * 3.5);
  return score;
}

function tryDefensePhase(
  state: GameState,
  profile: BotProfile,
  difficulty: BotDifficulty
): boolean {
  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  const hand = botPlayer.hand;

  const threats = collectThreats(state, profile.isGod);
  if (threats.length === 0) return false;

  const top = threats[0]!;
  const predicted = predictThreatPos(top, profile.predictDelay);

  // Backline snipe : élimine un tireur fragile ennemi déjà passé sur notre terrain
  if (profile.useBacklineSnipe) {
    const assassin = getAffordableRoles(hand, cash).find((r) => r.isFastAssassin);
    if (assassin) {
      const fragileTarget = threats.find((t) => {
        if (!t.role.isFragileRanged) return false;
        const p = predictThreatPos(t, profile.predictDelay * 0.7);
        if (p.y > (profile.isGod ? 378 : 372)) return false;
        const hasFrontline = threats.some(
          (other) =>
            other.id !== t.id &&
            other.y < t.y &&
            Math.abs(other.x - t.x) < 200
        );
        return hasFrontline || (profile.isGod && p.y <= 378);
      });

      if (fragileTarget) {
        const fp = predictThreatPos(fragileTarget, profile.predictDelay * 0.7);
        const alreadyCovered =
          state.units.some(
            (u) =>
              u.team === 1 &&
              u.hp > 0 &&
              Math.hypot(u.x - fp.x, u.y - fp.y) <= 95
          ) ||
          state.pendingDeploys.some(
            (d) => d.team === 1 && Math.hypot(d.x - fp.x, d.y - fp.y) <= 95
          );
        if (!alreadyCovered) {
          const sx = fp.x + (fp.x < 270 ? (profile.isGod ? -12 : -18) : (profile.isGod ? 12 : 18));
          const sy = profile.isGod ? clamp(fp.y + 10, 120, 378) : Math.min(374, fp.y + 14);
          if (deployWithJitter(state, assassin.def.id, sx, sy, profile.jitter)) {
            return true;
          }
        }
      }
    }
  }

  // Évalue la défense déjà engagée (unités actives + déploiements en cours)
  const threatLayer = top.role.def.targeting.layer;
  let assignedPower = 0;
  let assignedCount = 0;

  const isGodDefenderCovering = (dx: number, dy: number, role: CardRole): boolean => {
    const directDist = Math.hypot(dx - predicted.x, dy - predicted.y);
    if (directDist <= Math.max(210, role.def.stats.range + 150)) {
      return true;
    }
    const distFromTower = Math.hypot(dx - TOWERS[1].x, dy - TOWERS[1].y);
    const midX = (predicted.x + TOWERS[1].x) * 0.5;
    return (
      dy <= Math.max(predicted.y + 40, 420) &&
      distFromTower <= top.distToTower + 55 &&
      Math.abs(dx - midX) <= 175
    );
  };

  for (const ally of state.units) {
    if (ally.team !== 1 || ally.hp <= 0) continue;
    const allyRole = classifyCard(ally.defId);
    if (!canHitLayer(allyRole.def.targeting.targets, threatLayer)) continue;
    const covers = profile.isGod
      ? isGodDefenderCovering(ally.x, ally.y, allyRole)
      : Math.hypot(ally.x - predicted.x, ally.y - predicted.y) <= 180;
    if (covers) {
      assignedCount += 1;
      const dpsMult = profile.isGod && (allyRole.isRanged || allyRole.isAir) ? 5.2 : 4;
      assignedPower += ally.hp + allyRole.dps * dpsMult;
    }
  }

  let hasPendingCover = false;
  for (const dep of state.pendingDeploys) {
    if (dep.team !== 1) continue;
    const depRole = classifyCard(dep.defId);
    if (!canHitLayer(depRole.def.targeting.targets, threatLayer)) continue;
    const covers = profile.isGod
      ? isGodDefenderCovering(dep.x, dep.y, depRole)
      : Math.hypot(dep.x - predicted.x, dep.y - predicted.y) <= 180;
    if (covers) {
      hasPendingCover = true;
      assignedCount += 1;
      const dpsMult = profile.isGod && (depRole.isRanged || depRole.isAir) ? 5.2 : 4;
      assignedPower += depRole.def.stats.hp + depRole.dps * dpsMult;
    }
  }

  // Si la tour seule achève la menace ou si nos renforts + tour couvrent déjà la zone, ne pas sur-dépenser
  if (profile.isGod) {
    if (assignedCount >= 1 && top.distToTower <= 460) {
      assignedPower += 450;
    }
    if (threats.length === 1 && canTowerSoloKillThreat(state, top, threats)) {
      return false;
    }
  } else if (
    state.towers[1].damage > 0 &&
    top.distToTower <= TOWER_RANGE &&
    top.hp <= 180 &&
    threats.length === 1
  ) {
    return false;
  }

  const clusterThreatHp = profile.isGod
    ? Math.max(
        top.hp,
        threats
          .filter((t) => Math.hypot(t.x - predicted.x, t.y - predicted.y) <= 190)
          .reduce((sum, t) => sum + t.hp, 0)
      )
    : top.hp;

  if (profile.isGod && hasPendingCover && clusterThreatHp < 1300) {
    return false;
  }

  if (
    assignedCount >= 1 &&
    assignedPower >= clusterThreatHp * 0.85 &&
    (top.distToTower > 95 || assignedCount > 0)
  ) {
    return false;
  }

  const affordable = getAffordableRoles(hand, cash);
  const hasNearbyAllyCombatant =
    state.units.some(
      (u) =>
        u.team === 1 &&
        u.hp > 0 &&
        classifyCard(u.defId).canAttack &&
        Math.hypot(u.x - predicted.x, u.y - predicted.y) <= 210
    ) ||
    state.pendingDeploys.some(
      (d) =>
        d.team === 1 &&
        classifyCard(d.defId).canAttack &&
        Math.hypot(d.x - predicted.x, d.y - predicted.y) <= 210
    );
  const nonPacifistAffordable = hasNearbyAllyCombatant
    ? affordable
    : affordable.filter((r) => !r.isPacifistHealer);
  const defensePool =
    nonPacifistAffordable.length > 0
      ? nonPacifistAffordable
      : cash >= 9.8
        ? affordable
        : [];
  const candidates = top.role.isAir ? defensePool.filter((r) => r.hitsAir) : defensePool;

  // Discipline anti-aérienne : économiser ou cycler si aucune carte anti-air abordable
  if (top.role.isAir && candidates.length === 0) {
    const airCardInHand = hand
      .map(classifyCard)
      .find((r) => r.hitsAir && cash >= r.def.cost - 1.6);
    if (airCardInHand) {
      return true; // Attendre la pièce manquante plutôt que gaspiller une troupe au sol
    }

    const airInQueue = botPlayer.queue.some((id) => classifyCard(id).hitsAir);
    if (airInQueue && cash >= 6 && difficulty !== 'chill' && affordable.length > 0) {
      const cheapest = [...affordable].sort((a, b) => a.def.cost - b.def.cost)[0]!;
      const oppX = getOppositeBridge(state, predicted.x).x;
      deployWithJitter(state, cheapest.def.id, oppX, 140, profile.jitter);
      return true;
    }
    return true;
  }

  if (candidates.length === 0) return false;

  const nearbyEnemies = threats.filter(
    (t) => Math.hypot(t.x - predicted.x, t.y - predicted.y) <= 85
  ).length;

  let bestCard: CardRole | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const cand of candidates) {
    let score = 0;
    if (profile.isGod) {
      score = scoreGodDefenseCounter(state, cand, top, nearbyEnemies, cash);
    } else {
      if (nearbyEnemies >= 2 && cand.isSplash) {
        score += 55;
      }
      if (top.role.isHeavyTank) {
        score += cand.dps * 0.45;
        if (cand.isAir) score += 35;
      }
      if (top.role.isFastAssassin || top.role.isFragileRanged) {
        if (cand.isTanky) score += 35;
        else if (cand.isFastAssassin) score += 25;
      }
      if (
        cand.def.cost >= 6 &&
        top.role.def.cost <= 3 &&
        nearbyEnemies < 2 &&
        state.towers[1].hp > state.towers[1].maxHp * 0.28
      ) {
        score -= 65;
      }
      if (state.towers[1].hp < state.towers[1].maxHp * 0.3 && cand.isTanky) {
        score += 22;
      }
      score += Math.min(20, (cash - cand.def.cost) * 4);
    }

    if (score > bestScore) {
      bestScore = score;
      bestCard = cand;
    }
  }

  if (!bestCard) return false;

  const pos = profile.isGod
    ? chooseGodDefensivePosition(state, bestCard, top.role, predicted.x, predicted.y)
    : chooseDefensivePosition(
        state,
        bestCard,
        top.role,
        predicted.x,
        predicted.y,
        profile
      );
  return deployWithJitter(state, bestCard.def.id, pos.x, pos.y, profile.jitter);
}

function tryGodSupportPhase(state: GameState, profile: BotProfile): boolean {
  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  if (cash < 3) return false;

  const hasOppositeLaneThreat = (allyX: number): boolean => {
    const allyLeft = allyX < 270;
    return (
      state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          e.y < 580 &&
          !isUnitStealthed(e) &&
          (allyLeft ? e.x >= 270 : e.x < 270)
      ) ||
      state.pendingDeploys.some(
        (d) => d.team === 0 && d.y < 580 && (allyLeft ? d.x >= 270 : d.x < 270)
      )
    );
  };

  // 1. Soutien derrière un tank sain suffisamment avancé pour ne pas être dépassé
  const advancingTank = state.units.find((u) => {
    if (u.team !== 1 || u.hp <= 0) return false;
    if (u.hp <= u.maxHp * 0.35) return false;
    const role = classifyCard(u.defId);
    if (!role.isHeavyTank && !role.isTanky) return false;
    const minY = role.isHeavyTank ? 265 : 210;
    return u.y >= minY && u.y <= 590;
  });

  if (advancingTank) {
    const tankRole = classifyCard(advancingTank.defId);
    let nearbySupport = 0;
    for (const ally of state.units) {
      if (ally.team !== 1 || ally.hp <= 0 || ally.id === advancingTank.id) continue;
      if (Math.hypot(ally.x - advancingTank.x, ally.y - advancingTank.y) <= 170) {
        nearbySupport += 1;
      }
    }
    for (const dep of state.pendingDeploys) {
      if (dep.team !== 1) continue;
      if (Math.hypot(dep.x - advancingTank.x, dep.y - advancingTank.y) <= 170) {
        nearbySupport += 1;
      }
    }

    const oppThreat = hasOppositeLaneThreat(advancingTank.x);
    const maxSupport = state.isDoubleCash ? 2 : 1;
    if (nearbySupport < maxSupport) {
      const affordable = getAffordableRoles(botPlayer.hand, cash).filter(
        (r) =>
          !r.isHeavyTank &&
          (!oppThreat || cash - r.def.cost >= 3.0 || state.isDoubleCash)
      );
      if (affordable.length > 0) {
        affordable.sort((a, b) => {
          const score = (r: CardRole) =>
            (r.isHealer ? 68 : 0) +
            (r.hasAllyAura ? 54 : 0) +
            (r.isSplash ? 32 : 0) +
            (r.def.behaviors?.slowEffect ? 28 : 0) +
            (r.isLongRanged ? 24 : 0) +
            r.dps * 0.14;
          return score(b) - score(a);
        });
        const support = affordable[0]!;
        const tooFastEarly =
          support.def.stats.moveSpeed > tankRole.def.stats.moveSpeed + 15 &&
          advancingTank.y < 305;
        if (!tooFastEarly) {
          const backOffset = support.hasAllyAura
            ? 42
            : support.isFastAssassin
              ? 42
              : 78;
          const targetY = clamp(advancingTank.y - backOffset, 62, 368);
          const lateralShift = support.hasAllyAura
            ? 16
            : nearbySupport > 0
              ? -42
              : 34;
          const targetX = clamp(
            advancingTank.x + (advancingTank.x < 270 ? lateralShift : -lateralShift),
            36,
            ARENA_WIDTH - 36
          );
          if (deployWithJitter(state, support.def.id, targetX, targetY, profile.jitter)) {
            return true;
          }
        }
      }
    }
  }

  // 2. Contre-push bidirectionnel : placer un tank devant un tireur survivant
  const advancingRanged = state.units.find((u) => {
    if (u.team !== 1 || u.hp <= 0) return false;
    if (u.y < 240 || u.y > 540) return false;
    if (u.hp <= u.maxHp * 0.38) return false;
    const role = classifyCard(u.defId);
    if (!role.isRanged) return false;
    const hasFrontTank =
      state.units.some((ally) => {
        if (ally.team !== 1 || ally.hp <= 0 || ally.id === u.id) return false;
        const aRole = classifyCard(ally.defId);
        return (
          (aRole.isTanky || aRole.isHeavyTank) &&
          ally.y >= u.y - 25 &&
          Math.hypot(ally.x - u.x, ally.y - u.y) <= 160
        );
      }) ||
      state.pendingDeploys.some((dep) => {
        if (dep.team !== 1) return false;
        const dRole = classifyCard(dep.defId);
        return (
          (dRole.isTanky || dRole.isHeavyTank) &&
          dep.y >= u.y - 25 &&
          Math.hypot(dep.x - u.x, dep.y - u.y) <= 160
        );
      });
    return !hasFrontTank;
  });

  if (advancingRanged) {
    const oppThreat = hasOppositeLaneThreat(advancingRanged.x);
    const frontCandidates = getAffordableRoles(botPlayer.hand, cash)
      .filter(
        (r) =>
          (r.isHeavyTank || r.isTanky) &&
          (!oppThreat || cash - r.def.cost >= 3.0 || state.isDoubleCash)
      )
      .sort((a, b) => b.def.stats.hp - a.def.stats.hp);
    const frontline = frontCandidates[0];
    if (frontline) {
      const targetY = clamp(advancingRanged.y + 85, 220, 368);
      const targetX = clamp(
        advancingRanged.x + (advancingRanged.x < 270 ? 18 : -18),
        36,
        ARENA_WIDTH - 36
      );
      return deployWithJitter(state, frontline.def.id, targetX, targetY, profile.jitter);
    }
  }

  return false;
}

function trySupportPhase(
  state: GameState,
  profile: BotProfile,
  difficulty: BotDifficulty
): boolean {
  if (difficulty === 'chill') return false;
  if (profile.isGod) return tryGodSupportPhase(state, profile);

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  if (cash < 3) return false;

  const advancingTank = state.units.find((u) => {
    if (u.team !== 1 || u.hp <= 0) return false;
    if (u.y < 110 || u.y > 560) return false;
    if (u.hp <= u.maxHp * 0.35) return false;
    const role = classifyCard(u.defId);
    return role.isHeavyTank || ((difficulty === 'hard' || difficulty === 'god') && role.isTanky);
  });

  if (!advancingTank) return false;

  let nearbySupport = 0;
  for (const ally of state.units) {
    if (ally.team !== 1 || ally.hp <= 0 || ally.id === advancingTank.id) continue;
    if (Math.hypot(ally.x - advancingTank.x, ally.y - advancingTank.y) <= 160) {
      nearbySupport += 1;
    }
  }
  for (const dep of state.pendingDeploys) {
    if (dep.team !== 1) continue;
    if (Math.hypot(dep.x - advancingTank.x, dep.y - advancingTank.y) <= 160) {
      nearbySupport += 1;
    }
  }

  const maxSupport = state.isDoubleCash ? 2 : 1;
  if (nearbySupport >= maxSupport) return false;

  const affordable = getAffordableRoles(botPlayer.hand, cash).filter(
    (r) => !r.isHeavyTank
  );
  if (affordable.length === 0) return false;

  affordable.sort((a, b) => {
    const score = (r: CardRole) =>
      (r.isHealer ? 60 : 0) +
      (r.isRanged ? 40 : 0) +
      (r.isAir ? 32 : 0) +
      (r.isFastAssassin ? 22 : 0) +
      r.dps * 0.1;
    return score(b) - score(a);
  });

  const support = affordable[0]!;
  // Le bot attaque vers le bas (+y) : "derrière le tank" = y plus petit
  const targetY = clamp(
    advancingTank.y - (support.isFastAssassin ? 46 : 72),
    62,
    365
  );
  const targetX = advancingTank.x + (advancingTank.x < 270 ? 24 : -24);
  return deployWithJitter(state, support.def.id, targetX, targetY, profile.jitter);
}

function tryGodOppositePunishPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  if (state.pveState) return false;
  if (state.elapsed - bot.lastPunishAt < 10) return false;

  const hasLocalDanger = state.units.some(
    (u) => u.team === 0 && u.hp > 0 && u.y < 430 && !isUnitStealthed(u)
  );
  if (hasLocalDanger) return false;

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;

  let commitX: number | null = null;
  for (const u of state.units) {
    if (u.team !== 0 || u.hp <= 0 || u.y <= 470 || isUnitStealthed(u)) continue;
    const def = getCharacterDef(u.defId);
    if (def.cost >= 6 && def.targeting.layer === 'ground') {
      commitX = u.x;
      break;
    }
  }
  if (commitX === null) {
    for (const dep of state.pendingDeploys) {
      if (dep.team !== 0 || dep.y <= 470) continue;
      const def = getCharacterDef(dep.defId);
      if (def.cost >= 6 && def.targeting.layer === 'ground') {
        commitX = dep.x;
        break;
      }
    }
  }

  if (commitX === null) return false;

  const oppBridge = getOppositeBridge(state, commitX);
  const allowViktor = state.towers[0].hp < 900;

  const punishCard = getAffordableRoles(botPlayer.hand, cash)
    .filter(
      (r) =>
        (r.def.id === 'drogon' ||
          r.def.id === 'leoy' ||
          r.def.id === 'yso' ||
          r.def.id === 'pauwl' ||
          (allowViktor && r.def.id === 'viktor')) &&
        (cash - r.def.cost >= 3.0 || state.isDoubleCash)
    )
    .sort((a, b) => {
      const rank = (r: CardRole) =>
        r.def.id === 'drogon'
          ? 4
          : r.def.id === 'leoy'
            ? 3
            : r.def.id === 'yso' || r.def.id === 'pauwl'
              ? 2
              : 1;
      return rank(b) - rank(a);
    })[0];

  if (!punishCard) return false;

  if (deployWithJitter(state, punishCard.def.id, oppBridge.x, 368, profile.jitter)) {
    bot.lastPunishAt = state.elapsed;
    return true;
  }
  return false;
}

function tryOppositePunishPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  if (state.pveState) return false;
  if (!profile.useOppositePunish) return false;
  if (profile.isGod) return tryGodOppositePunishPhase(state, bot, profile);
  if (state.elapsed - bot.lastPunishAt < 12) return false;

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;

  let commitX: number | null = null;
  for (const u of state.units) {
    if (u.team !== 0 || u.hp <= 0 || u.y <= 430 || isUnitStealthed(u)) continue;
    const def = getCharacterDef(u.defId);
    if (def.cost >= 5 && def.targeting.layer === 'ground') {
      commitX = u.x;
      break;
    }
  }
  if (commitX === null) {
    for (const dep of state.pendingDeploys) {
      if (dep.team !== 0) continue;
      const def = getCharacterDef(dep.defId);
      if (def.cost >= 5 && def.targeting.layer === 'ground') {
        commitX = dep.x;
        break;
      }
    }
  }

  if (commitX === null) return false;

  const punishCard = getAffordableRoles(botPlayer.hand, cash)
    .filter((r) => (r.isFastAssassin || r.isAir) && (cash - r.def.cost >= 2.2 || state.isDoubleCash))
    .sort((a, b) => (a.isFastAssassin ? -1 : 1) - (b.isFastAssassin ? -1 : 1))[0];

  if (!punishCard) return false;

  const oppBridge = getOppositeBridge(state, commitX);
  if (deployWithJitter(state, punishCard.def.id, oppBridge.x, 365, profile.jitter)) {
    bot.lastPunishAt = state.elapsed;
    return true;
  }
  return false;
}

function tryGodOffensivePushPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  const bronzeLead = cash - state.players[0].cash;

  const isFinisher =
    state.towers[0].hp <= 650 ||
    state.isOvertime ||
    (!state.isOvertime &&
      state.timeRemaining < 25 &&
      state.towers[1].hp <= state.towers[0].hp);
  const isLockdown =
    !state.pveState &&
    !state.isOvertime &&
    state.timeRemaining <= 22 &&
    state.towers[1].hp - state.towers[0].hp >= 300;

  const advancingAllies = state.units.filter(
    (u) => u.team === 1 && u.hp > 0 && u.y > 160
  );

  // Conscience des pushs ennemis en approche : ne jamais dépenser à l'aveugle sur l'autre voie
  const incomingEnemies: Array<{ x: number }> = [];
  for (const u of state.units) {
    if (u.team !== 0 || u.hp <= 0 || u.y >= 600 || u.isBoss || isUnitStealthed(u)) continue;
    incomingEnemies.push({ x: u.x });
  }
  for (const dep of state.pendingDeploys) {
    if (dep.team === 0 && dep.y < 600) {
      incomingEnemies.push({ x: dep.x });
    }
  }

  if (incomingEnemies.length > 0 && !isFinisher) {
    if (cash < profile.leakThreshold) {
      return false;
    }
    const affordableLeak = getAffordableRoles(botPlayer.hand, cash);
    if (affordableLeak.length === 0) return false;

    const avgEnemyX =
      incomingEnemies.reduce((sum, e) => sum + e.x, 0) / incomingEnemies.length;
    const defLane: 'left' | 'right' = avgEnemyX < 270 ? 'left' : 'right';
    const backX = defLane === 'left' ? 195 : 345;

    const defRank = (r: CardRole): number => {
      if (r.isPacifistHealer) return -60;
      return (
        (r.isLongRanged ? 34 : 18) +
        (r.isSplash ? 18 : 0) +
        (r.hitsAir ? 14 : 0) +
        (r.isTanky ? 16 : 0) +
        (r.def.behaviors?.slowEffect ? 12 : 0) +
        r.dps * 0.1 -
        (r.isFastAssassin ? 18 : 0)
      );
    };
    const picked = [...affordableLeak].sort((a, b) => defRank(b) - defRank(a))[0]!;
    return deployWithJitter(state, picked.def.id, backX, 115, profile.jitter);
  }

  const threshold = state.isDoubleCash
    ? isFinisher
      ? 4.8
      : 5.8
    : isFinisher
      ? 6.2
      : isLockdown
        ? 9.4
        : bronzeLead >= 2.8 || advancingAllies.length > 0
          ? 7.5
          : profile.pushThreshold;

  if (cash < threshold && cash < profile.leakThreshold) return false;

  const affordable = getAffordableRoles(botPlayer.hand, cash);
  if (affordable.length === 0) return false;

  // Ouverture intelligente : ne pas gaspiller une archère/assassin ou soigneur pacifiste isolé au pont
  let pool = affordable;
  if (advancingAllies.length === 0) {
    const attackers = pool.filter((r) => !r.isPacifistHealer);
    if (attackers.length > 0) {
      pool = attackers;
    } else if (cash < 9.8) {
      return false;
    }
  }
  if (advancingAllies.length === 0 && cash < 9.2 && !isFinisher) {
    const nonFragile = pool.filter((r) => !r.isFragileRanged);
    if (nonFragile.length > 0) {
      pool = nonFragile;
    } else if (cash < profile.leakThreshold) {
      return false;
    }
  }

  pool = [...pool].sort((a, b) => {
    const score = (r: CardRole) =>
      (r.isHeavyTank ? 68 : 0) +
      (r.isAir && r.canAttack ? 46 : 0) +
      (r.isTanky ? 42 : 0) +
      (r.isLongRanged && !r.isFragileRanged ? 38 : 0) +
      (r.isSplash ? 16 : 0) +
      (r.isFastAssassin ? (isFinisher ? 44 : 14) : 0) +
      r.def.cost * 4;
    return score(b) - score(a);
  });

  const pushCard = pool[0]!;

  let lane: 'left' | 'right' = bot.preferredLane;
  if (
    state.pveState?.kind === 'double_relic' ||
    state.pveState?.kind === 'plant_hunt' ||
    (state.pveState?.kind === 'base_assault' && (state.pveState.guardRelicsRemaining ?? 0) > 0)
  ) {
    const relics = state.units
      .filter((u) => u.team === 0 && u.isBoss && u.hp > 0)
      .sort((a, b) => a.hp - b.hp);
    if (relics.length > 0) {
      lane = relics[0]!.x < 270 ? 'left' : 'right';
    }
  } else if (state.pveState?.kind === 'boss_raid') {
    const tentacles = state.units
      .filter((u) => u.team === 0 && u.defId === 'kraken_tentacle' && u.hp > 0)
      .sort((a, b) => a.hp - b.hp);
    if (tentacles.length > 0) {
      lane = tentacles[0]!.x < 270 ? 'left' : 'right';
    } else {
      const bossUnit = state.units.find((u) => u.team === 0 && u.isBoss && u.hp > 0);
      if (bossUnit) {
        lane = bossUnit.x < 270 ? 'left' : 'right';
      }
    }
  } else if (advancingAllies.length > 0 && !isFinisher) {
    const avgX =
      advancingAllies.reduce((sum, u) => sum + u.x, 0) / advancingAllies.length;
    lane = avgX < 270 ? 'left' : 'right';
  } else {
    let leftEnemyPower = 0;
    let rightEnemyPower = 0;
    for (const u of state.units) {
      if (u.team !== 0 || u.hp <= 0 || u.y <= 260 || isUnitStealthed(u)) continue;
      const role = classifyCard(u.defId);
      if (role.isAir) continue;
      if (u.x < 270) leftEnemyPower += u.hp;
      else rightEnemyPower += u.hp;
    }
    if (Math.abs(leftEnemyPower - rightEnemyPower) > 220) {
      lane = leftEnemyPower < rightEnemyPower ? 'left' : 'right';
    } else {
      bot.preferredLane = bot.preferredLane === 'left' ? 'right' : 'left';
      lane = bot.preferredLane;
    }
  }

  // Sur terrain vide, démarrer en fond de cour pour régénérer du bronze et bâtir un push complet à 2-3 unités
  if (
    advancingAllies.length === 0 &&
    !isFinisher &&
    !state.isOvertime &&
    state.timeRemaining > 25
  ) {
    const backX = lane === 'left' ? 195 : 345;
    if (pushCard.isHeavyTank || pushCard.def.cost >= 6) {
      return deployWithJitter(state, pushCard.def.id, backX, 60, profile.jitter);
    }
    if (
      pushCard.isTanky ||
      (pushCard.isAir && pushCard.canAttack) ||
      pushCard.isLongRanged ||
      pushCard.isHealer ||
      Boolean(pushCard.def.behaviors?.rampDamage) ||
      Boolean(pushCard.def.behaviors?.pounce)
    ) {
      return deployWithJitter(state, pushCard.def.id, backX, 115, profile.jitter);
    }
  }

  const pos = chooseOffensivePosition(state, pushCard, lane, profile);
  return deployWithJitter(state, pushCard.def.id, pos.x, pos.y, profile.jitter);
}

function tryOffensivePushPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  if (profile.isGod) return tryGodOffensivePushPhase(state, bot, profile);

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;

  const threshold = state.isDoubleCash
    ? Math.min(5.5, profile.pushThreshold)
    : profile.pushThreshold;

  if (cash < threshold && cash < profile.leakThreshold) return false;

  const affordable = getAffordableRoles(botPlayer.hand, cash);
  if (affordable.length === 0) return false;

  const advancingAllies = state.units.filter((u) => u.team === 1 && u.hp > 0 && u.y > 160);
  let pool = affordable;
  if (advancingAllies.length === 0) {
    const attackers = pool.filter((r) => !r.isPacifistHealer);
    if (attackers.length > 0) {
      pool = attackers;
    } else if (cash < 9.8) {
      return false;
    }
  }

  pool = [...pool].sort((a, b) => {
    const score = (r: CardRole) =>
      (r.isHeavyTank ? 60 : 0) +
      (r.isAir ? 48 : 0) +
      (r.isTanky ? 35 : 0) +
      (r.isFastAssassin ? 22 : 0) +
      r.def.cost * 4;
    return score(b) - score(a);
  });

  const pushCard = pool[0]!;

  // Choix intelligent de voie : renforce les alliés en marche ou évite les gros packs ennemis
  let lane: 'left' | 'right' = bot.preferredLane;
  if (
    state.pveState?.kind === 'double_relic' ||
    state.pveState?.kind === 'plant_hunt' ||
    (state.pveState?.kind === 'base_assault' && (state.pveState.guardRelicsRemaining ?? 0) > 0)
  ) {
    const relics = state.units
      .filter((u) => u.team === 0 && u.isBoss && u.hp > 0)
      .sort((a, b) => a.hp - b.hp);
    if (relics.length > 0) {
      lane = relics[0]!.x < 270 ? 'left' : 'right';
    }
  } else if (state.pveState?.kind === 'boss_raid') {
    const tentacles = state.units
      .filter((u) => u.team === 0 && u.defId === 'kraken_tentacle' && u.hp > 0)
      .sort((a, b) => a.hp - b.hp);
    if (tentacles.length > 0) {
      lane = tentacles[0]!.x < 270 ? 'left' : 'right';
    } else {
      const bossUnit = state.units.find((u) => u.team === 0 && u.isBoss && u.hp > 0);
      if (bossUnit) {
        lane = bossUnit.x < 270 ? 'left' : 'right';
      }
    }
  } else if (advancingAllies.length > 0) {
    const avgX =
      advancingAllies.reduce((sum, u) => sum + u.x, 0) / advancingAllies.length;
    lane = avgX < 270 ? 'left' : 'right';
  } else {
    let leftEnemyPower = 0;
    let rightEnemyPower = 0;
    for (const u of state.units) {
      if (u.team !== 0 || u.hp <= 0 || u.y <= 260 || isUnitStealthed(u)) continue;
      const role = classifyCard(u.defId);
      if (role.isAir) continue;
      if (u.x < 270) leftEnemyPower += u.hp;
      else rightEnemyPower += u.hp;
    }
    if (Math.abs(leftEnemyPower - rightEnemyPower) > 350) {
      lane = leftEnemyPower < rightEnemyPower ? 'left' : 'right';
    } else {
      bot.preferredLane = bot.preferredLane === 'left' ? 'right' : 'left';
    }
  }

  const pos = chooseOffensivePosition(state, pushCard, lane, profile);
  return deployWithJitter(state, pushCard.def.id, pos.x, pos.y, profile.jitter);
}

function tryGodUltimatePhase(state: GameState): boolean {
  const botPlayer = state.players[1];
  const enemyTower = state.towers[0];

  for (const defId of botPlayer.deck) {
    if (!canActivateUltimate(state, 1, defId)) continue;
    const u = getUltimateTargetUnit(state, 1, defId);
    if (!u) continue;

    if (defId === 'leoy') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const nearbyEnemies = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 175
      );
      const shouldCast =
        u.hp > u.maxHp * 0.3 &&
        u.ultTimer <= 0 &&
        (distTower <= 255 ||
          nearbyEnemies.length >= 2 ||
          nearbyEnemies.some((e) => e.hp >= 220) ||
          (state.towers[1].hp < state.towers[1].maxHp * 0.36 &&
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 185
            )));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'tagi') {
      const enemiesInRange = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 235
      );
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const shouldCast =
        !u.ultTagiReady &&
        (enemiesInRange.some(
          (e) => e.hp > 110 && Math.hypot(e.x - u.x, e.y - u.y) <= 225
        ) ||
          distTower <= 235 ||
          (u.hp <= 110 && (enemiesInRange.length >= 1 || distTower <= 235)));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'antonn') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const enemiesInRange = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 205
      );
      const hasClusterOrHeavy = enemiesInRange.some((target) => {
        if (target.hp >= 220) return true;
        const clusterCount = state.units.filter(
          (other) =>
            other.team === 0 &&
            other.hp > 0 &&
            !isUnitStealthed(other) &&
            Math.hypot(other.x - target.x, other.y - target.y) <= 72
        ).length;
        return clusterCount >= 2;
      });
      const shouldCast =
        !u.ultAntonnReady &&
        (distTower <= 210 ||
          (u.hp <= 220 && enemiesInRange.length >= 1) ||
          hasClusterOrHeavy);
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'drogon') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const shouldCast =
        u.hp > u.maxHp * 0.28 &&
        u.ultTimer <= 0 &&
        (distTower <= 225 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 200
          ));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'aleix') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const shouldCast =
        u.shieldHp <= 0 &&
        u.ultTimer <= 0 &&
        (distTower <= TOWER_RANGE + 55 ||
          u.hp < u.maxHp * 0.85 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 180
          ));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'saasha') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const validTargets = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          !isUnitPoisoned(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 195
      );
      const shouldCast =
        !u.ultSaashaReady &&
        ((distTower <= 195 && !isTowerPoisoned(enemyTower)) ||
          validTargets.some((e) => e.hp > 140) ||
          (u.hp <= 75 && validTargets.length >= 1));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'viktor') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const shouldCast =
        u.hp > u.maxHp * 0.28 &&
        u.ultTimer <= 0 &&
        (u.y >= 260 ||
          distTower <= 260 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 180
          ));
      if (shouldCast && invokeBotUltimate(state, defId)) return true;
    } else if (defId === 'al') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const enemiesNearby = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 185
      ).length;
      if ((enemiesNearby >= 1 || distTower <= 115) && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'lantoin') {
      const visibleEnemies = state.units.filter(
        (e) => e.team === 0 && e.hp > 0 && !isUnitStealthed(e)
      );
      const hasCluster = visibleEnemies.some((a, i) =>
        visibleEnemies.some(
          (b, j) => i !== j && Math.hypot(a.x - b.x, a.y - b.y) <= 150
        )
      );
      const hasEngagedEnemy = visibleEnemies.some(
        (e) =>
          Math.hypot(e.x - enemyTower.x, e.y - enemyTower.y) <= 140 ||
          Math.hypot(e.x - state.towers[1].x, e.y - state.towers[1].y) <= 220 ||
          state.units.some(
            (ally) =>
              ally.team === 1 &&
              ally.hp > 0 &&
              Math.hypot(ally.x - e.x, ally.y - e.y) <= 140
          )
      );
      if ((hasCluster || hasEngagedEnemy) && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'eeve') {
      const radius = getCharacterDef('eeve').ultimate?.auraRadius ?? 220;
      const hasWorthwhileAlly = state.units.some(
        (a) =>
          a.team === 1 &&
          a.id !== u.id &&
          a.hp > 0 &&
          Math.hypot(a.x - u.x, a.y - u.y) <= radius &&
          (a.hp < a.maxHp * 0.65 || a.animState === 'attack')
      );
      if (hasWorthwhileAlly && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'batys') {
      const hasNearbyEnemy = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 240
      );
      if (
        u.hp > u.maxHp * 0.45 &&
        ((u.nearbyAlliesCount ?? 0) >= 1 || hasNearbyEnemy || u.y >= 260) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'elza') {
      const visibleEnemies = state.units.filter(
        (e) => e.team === 0 && e.hp > 0 && !isUnitStealthed(e)
      );
      const nearbyEnemies = visibleEnemies.filter(
        (e) => Math.hypot(e.x - u.x, e.y - u.y) <= 300
      );
      if (
        (nearbyEnemies.length >= 1 || visibleEnemies.length >= 2) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'yso') {
      const hasTargetNearby = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 240
      );
      if (
        !u.ultYsoActive &&
        u.hp > u.maxHp * 0.25 &&
        (hasTargetNearby || u.y >= 340) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'pauwl') {
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      const hasTargetNearby = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 165
      );
      if (
        (u.dashTimer ?? 0) <= 0 &&
        u.hp > u.maxHp * 0.22 &&
        (hasTargetNearby || distTower <= 165) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'samael') {
      const def = getCharacterDef('samael');
      const castR = def.stats.range + def.stats.hitRadius + 40;
      const enemiesInRange = state.units.filter(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= castR
      ).length;
      const distTower = Math.hypot(enemyTower.x - u.x, enemyTower.y - u.y);
      if (
        u.ultTimer <= 0 &&
        (u.hp < u.maxHp * 0.62 ||
          enemiesInRange >= 2 ||
          (enemiesInRange >= 1 && u.hp < u.maxHp * 0.8) ||
          (distTower <= castR + 30 && u.hp < u.maxHp * 0.85)) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    }
  }
  return false;
}

function tryUltimatePhase(
  state: GameState,
  difficulty: BotDifficulty
): boolean {
  if (difficulty === 'god') return tryGodUltimatePhase(state);
  if (difficulty === 'chill' && activeBotRng() < 0.5) {
    return false;
  }

  const botPlayer = state.players[1];
  for (const defId of botPlayer.deck) {
    if (!canActivateUltimate(state, 1, defId)) continue;
    const u = getUltimateTargetUnit(state, 1, defId);
    if (!u) continue;

    if (defId === 'tagi') {
      const hasReadyTagi =
        !u.ultTagiReady &&
        (u.y > 190 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 210
          ));
      if (hasReadyTagi && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'viktor') {
      const def = getCharacterDef('viktor');
      const hasViktor = u.ultTimer <= 0 && u.hp > def.stats.hp * 0.3;
      if (hasViktor && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'aleix') {
      const hasAleix =
        u.shieldHp <= 0 &&
        u.ultTimer <= 0 &&
        (u.y > 460 ||
          u.hp < u.maxHp * 0.85 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 180
          ));
      if (hasAleix && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'drogon') {
      const hasDrogon =
        u.ultTimer <= 0 &&
        (u.y > 260 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 195
          ));
      if (hasDrogon && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'leoy') {
      const hasLeoy =
        u.hp > u.maxHp * 0.45 &&
        u.ultTimer <= 0 &&
        (u.y > 280 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 165
          ));
      if (hasLeoy && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'saasha') {
      const hasSaasha =
        !u.ultSaashaReady &&
        (u.y > 220 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 195
          ));
      if (hasSaasha && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'antonn') {
      const hasAntonn =
        !u.ultAntonnReady &&
        (u.y > 430 ||
          state.units.some(
            (e) =>
              e.team === 0 &&
              e.hp > 0 &&
              !isUnitStealthed(e) &&
              Math.hypot(e.x - u.x, e.y - u.y) <= 195
          ));
      if (hasAntonn && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'al') {
      const enemiesNearby = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 185
      );
      if ((u.y > 430 || enemiesNearby) && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'lantoin') {
      const hasEnemies = state.units.some(
        (e) => e.team === 0 && e.hp > 0 && !isUnitStealthed(e)
      );
      if (hasEnemies && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'eeve') {
      const radius = getCharacterDef('eeve').ultimate?.auraRadius ?? 220;
      const hasAlly = state.units.some(
        (a) =>
          a.team === 1 &&
          a.id !== u.id &&
          a.hp > 0 &&
          Math.hypot(a.x - u.x, a.y - u.y) <= radius
      );
      if (hasAlly && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'batys') {
      const hasNearbyEnemy = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 260
      );
      if (
        u.hp > u.maxHp * 0.35 &&
        (hasNearbyEnemy || u.y >= 240) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'samael') {
      const def = getCharacterDef('samael');
      const castR = def.stats.range + def.stats.hitRadius + 45;
      const hasEnemyInRange = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= castR
      );
      if (
        u.ultTimer <= 0 &&
        (hasEnemyInRange || u.hp < u.maxHp * 0.65) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    } else if (defId === 'elza') {
      const visibleEnemies = state.units.filter(
        (e) => e.team === 0 && e.hp > 0 && !isUnitStealthed(e)
      );
      const hasNearby = visibleEnemies.some(
        (e) => Math.hypot(e.x - u.x, e.y - u.y) <= 300
      );
      if ((hasNearby || visibleEnemies.length >= 2) && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'yso') {
      const hasNearby = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 240
      );
      if (!u.ultYsoActive && (hasNearby || u.y >= 340) && invokeBotUltimate(state, defId)) {
        return true;
      }
    } else if (defId === 'pauwl') {
      const distTower = Math.hypot(state.towers[0].x - u.x, state.towers[0].y - u.y);
      const hasNearby = state.units.some(
        (e) =>
          e.team === 0 &&
          e.hp > 0 &&
          !isUnitStealthed(e) &&
          Math.hypot(e.x - u.x, e.y - u.y) <= 165
      );
      if (
        (u.dashTimer ?? 0) <= 0 &&
        u.hp > u.maxHp * 0.22 &&
        (hasNearby || distTower <= 165) &&
        invokeBotUltimate(state, defId)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function stepTrainingBot(
  state: GameState,
  bot: BotState,
  dt: number,
  difficulty: BotDifficulty = 'normal'
): void {
  if (state.status !== 'playing') return;

  bot.decisionTimer -= Math.max(0, dt);
  if (bot.decisionTimer > 0) return;

  const profile = DIFFICULTY_PROFILES[difficulty];
  bot.decisionTimer = profile.cadence;

  const prevRng = activeBotRng;
  activeBotRng = bot.rng ?? Math.random;
  try {
    if (tryUltimatePhase(state, difficulty)) return;
    if (tryDefensePhase(state, profile, difficulty)) return;
    if (trySupportPhase(state, profile, difficulty)) return;
    if (tryOppositePunishPhase(state, bot, profile)) return;
    tryOffensivePushPhase(state, bot, profile);
  } finally {
    activeBotRng = prevRng;
  }
}

function getLaneBucket(x: number): 'left' | 'center' | 'right' {
  if (x < 210) return 'left';
  if (x > 330) return 'right';
  return 'center';
}

function stepPveWaveDefense(
  state: GameState,
  bot: BotState,
  dt: number,
  difficulty: BotDifficulty
): void {
  if (state.status !== 'playing') return;

  bot.decisionTimer -= Math.max(0, dt);
  if (bot.decisionTimer > 0) return;

  const profile = DIFFICULTY_PROFILES[difficulty];
  bot.decisionTimer = profile.cadence;

  const prevRng = activeBotRng;
  activeBotRng = bot.rng ?? Math.random;
  try {
    if (tryUltimatePhase(state, difficulty)) return;

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  const affordable = getAffordableRoles(botPlayer.hand, cash);
  if (affordable.length === 0) return;

  const enemies = state.units.filter(
    (u) => u.team === 0 && u.hp > 0 && !isUnitStealthed(u)
  );

  if (enemies.length === 0) {
    if (cash >= 9.6 && (state.pveState?.nextWaveCountdown ?? 99) <= 1.2) {
      const preCard =
        affordable.find((r) => r.isRanged || r.isHeavyTank) ?? affordable[0]!;
      deployWithJitter(state, preCard.def.id, 270, 115, profile.jitter);
    }
    return;
  }

  const laneEnemyHp: Record<'left' | 'center' | 'right', number> = {
    left: 0,
    center: 0,
    right: 0,
  };
  const laneAllyPower: Record<'left' | 'center' | 'right', number> = {
    left: 0,
    center: 0,
    right: 0,
  };

  for (const e of enemies) {
    const lane = getLaneBucket(e.x);
    laneEnemyHp[lane] += e.y < 480 ? e.hp * 1.5 : e.hp;
  }
  for (const u of state.units) {
    if (u.team !== 1 || u.hp <= 0 || isUnitFadingOut(u)) continue;
    const lane = getLaneBucket(u.x);
    laneAllyPower[lane] += u.hp * 0.9;
  }
  for (const d of state.pendingDeploys) {
    if (d.team !== 1) continue;
    const lane = getLaneBucket(d.x);
    const def = getCharacterDef(d.defId);
    laneAllyPower[lane] += def.stats.hp * 0.9;
  }

  const scoredEnemies = enemies.map((e) => {
    const distToTower = Math.hypot(e.x - TOWERS[1].x, e.y - TOWERS[1].y);
    const def = getCharacterDef(e.defId);
    const buildingBonus = def.targeting.targets === 'buildings' ? 280 : 0;
    const speedBonus = def.stats.moveSpeed >= 65 ? 90 : 0;
    const tankBonus = e.maxHp >= 1200 ? 60 : 0;
    const urgency =
      (820 - distToTower) * 1.5 + buildingBonus + speedBonus + tankBonus;
    const lane = getLaneBucket(e.x);
    const underDefended = laneAllyPower[lane] < laneEnemyHp[lane] * 0.75;
    return { unit: e, urgency, underDefended };
  });

  scoredEnemies.sort((a, b) => b.urgency - a.urgency);

  let targetEntry = scoredEnemies.find((s) => s.underDefended);
  if (!targetEntry) {
    if (cash < 8.2) return;
    targetEntry = scoredEnemies[0]!;
  }

  const target = targetEntry.unit;
  if (target.y > 620 && cash < 7.5) {
    return;
  }

  const targetDef = getCharacterDef(target.defId);
  const targetLayer = targetDef.targeting.layer;
  const clusterCount = enemies.filter(
    (e) => Math.hypot(e.x - target.x, e.y - target.y) <= 115
  ).length;
  const hasFrontline = state.units.some((u) => {
    if (u.team !== 1 || u.hp <= 0 || isUnitFadingOut(u)) return false;
    const role = classifyCard(u.defId);
    const isMeleeOrTank =
      role.isHeavyTank || role.isTanky || role.def.stats.range <= 60;
    return isMeleeOrTank && Math.hypot(u.x - target.x, u.y - target.y) <= 140;
  });
  const isBuildingOnly = targetDef.targeting.targets === 'buildings';

  if (targetLayer === 'air') {
    const hasAffordableAntiAir = affordable.some((r) =>
      canHitLayer(r.def.targeting.targets, 'air')
    );
    if (!hasAffordableAntiAir) {
      const hasAntiAirInHand = botPlayer.hand.some((cardId) => {
        const d = getCharacterDef(cardId);
        return d.cost <= 10 && canHitLayer(d.targeting.targets, 'air');
      });
      if (hasAntiAirInHand && cash < 9.4) {
        return;
      }
    }
  }

  let bestRole = affordable[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const role of affordable) {
    let score = role.dps * 0.15;
    const hitsTarget = canHitLayer(role.def.targeting.targets, targetLayer);
    if (targetLayer === 'air') {
      score += hitsTarget ? 240 : -500;
    }
    if (
      clusterCount >= 2 &&
      (role.isSplash ||
        role.def.id === 'elza' ||
        role.def.id === 'antonn' ||
        role.def.id === 'al' ||
        role.def.id === 'drogon')
    ) {
      score += 60;
    }
    if (isBuildingOnly) {
      if (role.isRanged || role.isAir || role.def.id === 'elza') {
        score += 70;
      } else if (role.isHeavyTank || role.isTanky) {
        score -= 30;
      }
    } else if (!hasFrontline && (role.isHeavyTank || role.isTanky)) {
      score += 50;
    }
    if (hasFrontline && (role.isRanged || role.isAir || role.def.id === 'lantoin' || role.def.id === 'eeve')) {
      score += 45;
    }
    if (hasFrontline && role.isHealer) {
      score += 70;
    }
    if (!profile.isGod) {
      score += (activeBotRng() - 0.5) * 28;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRole = role;
    }
  }

  let dx: number;
  let dy: number;
  if (bestRole.isRanged || bestRole.isAir || bestRole.def.id === 'lantoin' || bestRole.def.id === 'eeve') {
    dx = Math.max(70, Math.min(470, target.x + (target.x < 270 ? 20 : -20)));
    dy = Math.max(105, Math.min(255, target.y - 125));
  } else {
    dx = Math.max(70, Math.min(470, target.x));
    dy = Math.max(125, Math.min(325, target.y - 36));
  }

  deployWithJitter(state, bestRole.def.id, dx, dy, profile.jitter);
  } finally {
    activeBotRng = prevRng;
  }
}

/**
 * Runs the training bot for either team:
 * - `team === 1` runs directly on `state`.
 * - `team === 0` mirrors `state` via `toDisplayState(state, 1)` so the bot
 *   evaluates the arena from Team 1's perspective and maps its actions back to Team 0.
 */
export function stepTrainingBotForTeam(
  state: GameState,
  bot: BotState,
  dt: number,
  difficulty: BotDifficulty = 'normal',
  team: TeamId = 1,
  options?: { pveAware?: boolean }
): void {
  if (team === 1) {
    stepTrainingBot(state, bot, dt, difficulty);
    return;
  }
  if (state.status !== 'playing') return;

  const clampedDt = Math.max(0, dt);
  if (bot.decisionTimer - clampedDt > 0) {
    bot.decisionTimer -= clampedDt;
    return;
  }

  const pveAware = options?.pveAware ?? true;
  const mirrored = toDisplayState(state, 1);
  if (
    state.pveState?.kind === 'boss_raid' ||
    state.pveState?.kind === 'double_relic' ||
    state.pveState?.kind === 'plant_hunt' ||
    (state.pveState?.kind === 'base_assault' && (state.pveState.guardRelicsRemaining ?? 0) > 0)
  ) {
    const relics = mirrored.units.filter((u) => u.isBoss && u.team === 0 && u.hp > 0);
    relics.sort((a, b) => b.y - a.y);
    const boss = relics[0];
    if (boss) {
      mirrored.towers[0] = {
        ...mirrored.towers[0],
        x: boss.x,
        y: boss.y,
        hp: boss.hp,
        maxHp: boss.maxHp,
      };
    } else {
      mirrored.towers[0] = {
        ...mirrored.towers[0],
        hp: 99999,
        maxHp: 99999,
      };
    }
  } else if (
    state.pveState?.kind === 'wave_defense' ||
    state.pveState?.kind === 'survival'
  ) {
    mirrored.towers[0] = {
      ...mirrored.towers[0],
      hp: 99999,
      maxHp: 99999,
    };
  }

  activeBotActionSink = {
    playCard: (cardId, x, y) => playCard(state, 0, cardId, x, ARENA_HEIGHT - y),
    activateUltimate: (defId) => activateUltimate(state, 0, defId),
  };
  try {
    if (
      pveAware &&
      (state.pveState?.kind === 'wave_defense' ||
        state.pveState?.kind === 'survival')
    ) {
      stepPveWaveDefense(mirrored, bot, dt, difficulty);
    } else {
      stepTrainingBot(mirrored, bot, dt, difficulty);
    }
  } finally {
    activeBotActionSink = null;
  }
}
