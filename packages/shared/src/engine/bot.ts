import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BRIDGES,
  DEPLOY_DELAY_SEC,
  TOWERS,
  TOWER_RANGE,
} from '../constants.js';
import { getCharacterDef } from '../characters/registry.js';
import type { CharacterDef, TargetFilter, TargetLayer } from '../characters/types.js';
import {
  activateUltimate,
  canActivateUltimate,
  clampToDeployZone,
  isUnitStealthed,
  playCard,
} from './simulation.js';
import type { BotDifficulty, GameState, UnitState } from './types.js';

export interface BotState {
  decisionTimer: number;
  preferredLane: 'left' | 'right';
  lastPunishAt: number;
}

export function createBotState(): BotState {
  return {
    decisionTimer: 0.7 + Math.random() * 0.6,
    preferredLane: Math.random() < 0.5 ? 'left' : 'right',
    lastPunishAt: -99,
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
  },
};

interface CardRole {
  def: CharacterDef;
  isAir: boolean;
  hitsAir: boolean;
  isRanged: boolean;
  isSplash: boolean;
  isHeavyTank: boolean;
  isTanky: boolean;
  isFastAssassin: boolean;
  isFragileRanged: boolean;
  dps: number;
}

function classifyCard(cardId: string): CardRole {
  const def = getCharacterDef(cardId);
  const { hp, damage, attackInterval, range, moveSpeed } = def.stats;
  const isAir = def.targeting.layer === 'air';
  const hitsAir = def.targeting.targets === 'all' || def.targeting.targets === 'air';
  const isRanged = range >= 80;
  const isSplash = (def.behaviors?.splashRadius ?? 0) > 0;
  const isHeavyTank = hp >= 1400;
  const isTanky = hp >= 700;
  const isFastAssassin = moveSpeed >= 100 && range < 60;
  const isFragileRanged = isRanged && hp < 500;
  const dps = damage / Math.max(0.1, attackInterval);
  return {
    def,
    isAir,
    hitsAir,
    isRanged,
    isSplash,
    isHeavyTank,
    isTanky,
    isFastAssassin,
    isFragileRanged,
    dps,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function deployWithJitter(
  state: GameState,
  cardId: string,
  x: number,
  y: number,
  jitter: number
): boolean {
  const jx = (Math.random() * 2 - 1) * jitter;
  const jy = (Math.random() * 2 - 1) * jitter * 0.6;
  const pos = clampToDeployZone(1, x + jx, y + jy);
  return playCard(state, 1, cardId, pos.x, pos.y);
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

function chooseDefensivePosition(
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

  const bridgeX = px < 270 ? BRIDGES[0]!.x : BRIDGES[1]!.x;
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
  const bridge = lane === 'left' ? BRIDGES[0]! : BRIDGES[1]!;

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

function tryDefensePhase(
  state: GameState,
  profile: BotProfile,
  difficulty: BotDifficulty
): boolean {
  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  const hand = botPlayer.hand;

  const threats = state.units
    .filter((u) => {
      if (u.team !== 0 || u.hp <= 0 || isUnitStealthed(u)) return false;
      const role = classifyCard(u.defId);
      const maxY = role.isAir || role.isFastAssassin ? 600 : 540;
      return u.y < maxY;
    })
    .map((u) => {
      const role = classifyCard(u.defId);
      const distToTower = Math.hypot(u.x - TOWERS[1].x, u.y - TOWERS[1].y);
      const urgency =
        (650 - distToTower) * 1.4 +
        (distToTower <= TOWER_RANGE + 30 ? 160 : 0) +
        u.hp * 0.12 +
        role.dps * 0.45 +
        role.def.cost * 18;
      return { unit: u, role, distToTower, urgency };
    })
    .sort((a, b) => b.urgency - a.urgency);

  if (threats.length === 0) return false;

  const top = threats[0]!;
  const predicted = predictPos(top.unit, profile.predictDelay);

  // Backline snipe : élimine un tireur fragile ennemi déjà passé sur notre terrain
  if (profile.useBacklineSnipe) {
    const assassin = getAffordableRoles(hand, cash).find((r) => r.isFastAssassin);
    if (assassin) {
      const fragileTarget = threats.find((t) => {
        if (!t.role.isFragileRanged) return false;
        const p = predictPos(t.unit, profile.predictDelay * 0.7);
        if (p.y > 372) return false;
        const hasFrontline = threats.some(
          (other) =>
            other.unit.id !== t.unit.id &&
            other.unit.y < t.unit.y &&
            Math.abs(other.unit.x - t.unit.x) < 200
        );
        return hasFrontline;
      });

      if (fragileTarget) {
        const fp = predictPos(fragileTarget.unit, profile.predictDelay * 0.7);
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
          const sx = fp.x + (fp.x < 270 ? -18 : 18);
          const sy = Math.min(374, fp.y + 14);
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

  for (const ally of state.units) {
    if (ally.team !== 1 || ally.hp <= 0) continue;
    const allyRole = classifyCard(ally.defId);
    if (!canHitLayer(allyRole.def.targeting.targets, threatLayer)) continue;
    if (Math.hypot(ally.x - predicted.x, ally.y - predicted.y) <= 180) {
      assignedCount += 1;
      assignedPower += ally.hp + allyRole.dps * 4;
    }
  }

  for (const dep of state.pendingDeploys) {
    if (dep.team !== 1) continue;
    const depRole = classifyCard(dep.defId);
    if (!canHitLayer(depRole.def.targeting.targets, threatLayer)) continue;
    if (Math.hypot(dep.x - predicted.x, dep.y - predicted.y) <= 180) {
      assignedCount += 1;
      assignedPower += depRole.def.stats.hp + depRole.dps * 4;
    }
  }

  // Si la tour seule achève la menace ou si nos renforts couvrent déjà la zone, ne pas sur-dépenser
  if (top.distToTower <= TOWER_RANGE && top.unit.hp <= 180 && threats.length === 1) {
    return false;
  }
  if (
    assignedCount >= 1 &&
    assignedPower >= top.unit.hp * 0.85 &&
    (top.distToTower > 95 || assignedCount > 0)
  ) {
    return false;
  }

  const affordable = getAffordableRoles(hand, cash);
  const candidates = top.role.isAir ? affordable.filter((r) => r.hitsAir) : affordable;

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
      const oppX = predicted.x < 270 ? BRIDGES[1]!.x : BRIDGES[0]!.x;
      deployWithJitter(state, cheapest.def.id, oppX, 140, profile.jitter);
      return true;
    }
    return true;
  }

  if (candidates.length === 0) return false;

  const nearbyEnemies = threats.filter(
    (t) => Math.hypot(t.unit.x - predicted.x, t.unit.y - predicted.y) <= 85
  ).length;

  let bestCard: CardRole | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const cand of candidates) {
    let score = 0;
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
      state.towers[1].hp > 700
    ) {
      score -= 65;
    }
    if (state.towers[1].hp < 750 && cand.isTanky) {
      score += 22;
    }
    score += Math.min(20, (cash - cand.def.cost) * 4);

    if (score > bestScore) {
      bestScore = score;
      bestCard = cand;
    }
  }

  if (!bestCard) return false;

  const pos = chooseDefensivePosition(
    bestCard,
    top.role,
    predicted.x,
    predicted.y,
    profile
  );
  return deployWithJitter(state, bestCard.def.id, pos.x, pos.y, profile.jitter);
}

function trySupportPhase(
  state: GameState,
  profile: BotProfile,
  difficulty: BotDifficulty
): boolean {
  if (difficulty === 'chill') return false;

  const botPlayer = state.players[1];
  const cash = botPlayer.cash;
  if (cash < 3) return false;

  const advancingTank = state.units.find((u) => {
    if (u.team !== 1 || u.hp <= 0) return false;
    if (u.y < 110 || u.y > 560) return false;
    if (u.hp <= u.maxHp * 0.35) return false;
    const role = classifyCard(u.defId);
    return role.isHeavyTank || (difficulty === 'hard' && role.isTanky);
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
      (r.isRanged ? 40 : 0) + (r.isAir ? 32 : 0) + (r.isFastAssassin ? 22 : 0) + r.dps * 0.1;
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

function tryOppositePunishPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  if (!profile.useOppositePunish) return false;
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

  const oppBridge = commitX < 270 ? BRIDGES[1]! : BRIDGES[0]!;
  if (deployWithJitter(state, punishCard.def.id, oppBridge.x, 365, profile.jitter)) {
    bot.lastPunishAt = state.elapsed;
    return true;
  }
  return false;
}

function tryOffensivePushPhase(
  state: GameState,
  bot: BotState,
  profile: BotProfile
): boolean {
  const botPlayer = state.players[1];
  const cash = botPlayer.cash;

  const threshold = state.isDoubleCash
    ? Math.min(5.5, profile.pushThreshold)
    : profile.pushThreshold;

  if (cash < threshold && cash < profile.leakThreshold) return false;

  const affordable = getAffordableRoles(botPlayer.hand, cash);
  if (affordable.length === 0) return false;

  affordable.sort((a, b) => {
    const score = (r: CardRole) =>
      (r.isHeavyTank ? 60 : 0) +
      (r.isAir ? 48 : 0) +
      (r.isTanky ? 35 : 0) +
      (r.isFastAssassin ? 22 : 0) +
      r.def.cost * 4;
    return score(b) - score(a);
  });

  const pushCard = affordable[0]!;

  // Choix intelligent de voie : renforce les alliés en marche ou évite les gros packs ennemis
  let lane: 'left' | 'right' = bot.preferredLane;
  const advancingAllies = state.units.filter((u) => u.team === 1 && u.hp > 0 && u.y > 160);
  if (advancingAllies.length > 0) {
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

function tryUltimatePhase(
  state: GameState,
  difficulty: BotDifficulty
): boolean {
  if (difficulty === 'chill' && Math.random() < 0.5) {
    return false;
  }

  const botPlayer = state.players[1];
  for (const defId of botPlayer.deck) {
    if (!canActivateUltimate(state, 1, defId)) continue;

    if (defId === 'tagi') {
      const hasReadyTagi = state.units.some(
        (u) =>
          u.team === 1 &&
          u.defId === 'tagi' &&
          u.hp > 0 &&
          !u.ultTagiReady &&
          (u.y > 190 ||
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 210
            ))
      );
      if (hasReadyTagi && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'viktor') {
      const hasViktor = state.units.some((u) => {
        if (u.team !== 1 || u.defId !== 'viktor' || u.hp <= 0 || u.ultTimer > 0) {
          return false;
        }
        const def = getCharacterDef('viktor');
        return u.hp > def.stats.hp * 0.3;
      });
      if (hasViktor && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'aleix') {
      const enemyRangedExists = state.units.some((e) => {
        if (e.team !== 0 || e.hp <= 0) return false;
        return Boolean(getCharacterDef(e.defId).behaviors?.projectileId);
      });
      const hasAleix = state.units.some((u) => {
        if (u.team !== 1 || u.defId !== 'aleix' || u.hp <= 0 || u.ultTimer > 0) {
          return false;
        }
        return u.y > 460 || enemyRangedExists || u.hp < u.maxHp * 0.92;
      });
      if (hasAleix && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'drogon') {
      const hasDrogon = state.units.some(
        (u) =>
          u.team === 1 &&
          u.defId === 'drogon' &&
          u.hp > 0 &&
          u.ultTimer <= 0 &&
          (u.y > 260 ||
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 195
            ))
      );
      if (hasDrogon && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'leoy') {
      const hasLeoy = state.units.some(
        (u) =>
          u.team === 1 &&
          u.defId === 'leoy' &&
          u.hp > u.maxHp * 0.45 &&
          u.ultTimer <= 0 &&
          (u.y > 280 ||
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 165
            ))
      );
      if (hasLeoy && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'saasha') {
      const hasSaasha = state.units.some(
        (u) =>
          u.team === 1 &&
          u.defId === 'saasha' &&
          u.hp > 0 &&
          !u.ultSaashaReady &&
          (u.y > 220 ||
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 195
            ))
      );
      if (hasSaasha && activateUltimate(state, 1, defId)) {
        return true;
      }
    } else if (defId === 'antonn') {
      const hasAntonn = state.units.some(
        (u) =>
          u.team === 1 &&
          u.defId === 'antonn' &&
          u.hp > 0 &&
          !u.ultAntonnReady &&
          (u.y > 430 ||
            state.units.some(
              (e) =>
                e.team === 0 &&
                e.hp > 0 &&
                !isUnitStealthed(e) &&
                Math.hypot(e.x - u.x, e.y - u.y) <= 195
            ))
      );
      if (hasAntonn && activateUltimate(state, 1, defId)) {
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

  if (tryUltimatePhase(state, difficulty)) return;
  if (tryDefensePhase(state, profile, difficulty)) return;
  if (trySupportPhase(state, profile, difficulty)) return;
  if (tryOppositePunishPhase(state, bot, profile)) return;
  tryOffensivePushPhase(state, bot, profile);
}
