import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DEPLOY_DELAY_SEC,
  DEPLOY_ZONE_PLAYER_0,
  DEPLOY_ZONE_PLAYER_1,
  FULL_ARENA_DEPLOY_ZONE,
  MATCH_DURATION_SEC,
  OVERTIME_DURATION_SEC,
  STARTING_CASH,
  TOWERS,
  TOWER_ATTACK_INTERVAL,
  TOWER_DAMAGE,
  TOWER_RANGE,
  TRAINING_TOWER_MAX_HP,
  type ArenaMode,
} from '../constants.js';
import { getArenaDef, resolveArenaId } from '../arenas/registry.js';
import type { ArenaId } from '../arenas/types.js';
import { getCharacterDef } from '../characters/registry.js';
import type { CharacterDef, TargetLayer } from '../characters/types.js';
import { sanitizeEquippedSkins } from '../skins/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import type { PveState } from '../pve/types.js';
import {
  NORMALIZED_CARD_LEVEL,
  NORMALIZED_PLAYER_LEVEL,
  clampCardLevel,
  clampPlayerLevel,
  getScaledCharacterStats,
  getTowerDamageForPlayerLevel,
  getTowerMaxHpForPlayerLevel,
} from '../progression/scaling.js';
import {
  createStartingHandAndQueue,
  rotateHandOnPlay,
  sanitizeDeck,
} from '../deck.js';
import { createInitialHazardCooldowns, nextHazardRandom } from './hazards.js';
import type {
  FxEvent,
  GameState,
  PlayerMatchStats,
  TeamId,
  TowerState,
  UnitMatchStats,
  UnitState,
} from './types.js';

export function createInitialPlayerStats(): PlayerMatchStats {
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

export function ensureUnitStats(stats: PlayerMatchStats, defId: string): UnitMatchStats {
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

export function createInitialUltimateCharges(
  deck: readonly string[]
): Record<string, number> {
  const charges: Record<string, number> = {};
  for (const id of deck) {
    const def = getCharacterDef(id);
    if (def.ultimate) {
      charges[id] = 0;
    }
  }
  return charges;
}

export function isStaticUnit(defOrId: string | CharacterDef): boolean {
  const def = typeof defOrId === 'string' ? getCharacterDef(defOrId) : defOrId;
  return def.kind === 'building' || def.stats.moveSpeed <= 0;
}

export function isUnitFlying(unit: UnitState): boolean {
  return (
    getCharacterDef(unit.defId).targeting.layer === 'air' ||
    (unit.flyingTimer ?? 0) > 0
  );
}

export function getUnitLayer(unit: UnitState): TargetLayer {
  return isUnitFlying(unit) ? 'air' : 'ground';
}

export function isUnitStealthed(unit: UnitState): boolean {
  const viktorStealth =
    unit.defId === 'viktor' &&
    unit.ultTimer > 0 &&
    !unit.isWindingUp &&
    unit.ultRevealTimer <= 0;
  const genericStealth =
    (unit.stealthTimer ?? 0) > 0 &&
    (!unit.isWindingUp || Boolean(unit.isBoss)) &&
    unit.ultRevealTimer <= 0;
  return viktorStealth || genericStealth;
}

export function isUnitShielded(unit: UnitState): boolean {
  return unit.shieldHp > 0;
}

export function isUnitUndying(unit: UnitState): boolean {
  return unit.undyingTimer > 0;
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

export function isUnitSubmerged(unit: UnitState): boolean {
  return Boolean(unit.wormSubmerged);
}

export function isUnitFadingOut(unit: UnitState): boolean {
  return (
    (unit.fadeOutTimer ?? 0) > 0 ||
    (unit.fadeOutDuration !== undefined && (unit.fadeOutTimer ?? 0) <= 0)
  );
}

export function isBaseAssaultTowerShielded(state: GameState): boolean {
  return (
    state.pveState?.kind === 'base_assault' &&
    (state.pveState.guardRelicsRemaining ?? 0) > 0
  );
}

export function isTowerPoisoned(tower: TowerState): boolean {
  return tower.poisonTimer > 0;
}

export function applySlow(u: UnitState, factor: number, duration: number): void {
  u.slowFactor = u.slowTimer > 0 ? Math.min(u.slowFactor, factor) : factor;
  u.slowTimer = Math.max(u.slowTimer, duration);
}

export function pushFx(
  state: GameState,
  event: Omit<FxEvent, 'id' | 'age'>
): void {
  state.fxEvents.push({
    ...event,
    id: state.nextFxId++,
    age: 0,
  });
}

export function createTower(
  team: TeamId,
  maxHpOverride?: number,
  damageOverride?: number
): TowerState {
  const cfg = TOWERS[team];
  const maxHp = maxHpOverride ?? cfg.maxHp;
  const damage = damageOverride ?? TOWER_DAMAGE;
  return {
    team,
    x: cfg.x,
    y: cfg.y,
    radius: cfg.radius,
    hp: maxHp,
    maxHp,
    range: TOWER_RANGE,
    damage,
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

function buildDeckCardLevels(
  deck: readonly string[],
  rawLevels: Record<string, number> | undefined,
  normalizeLevels: boolean
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const id of deck) {
    result[id] = normalizeLevels
      ? NORMALIZED_CARD_LEVEL
      : clampCardLevel(rawLevels?.[id] ?? NORMALIZED_CARD_LEVEL);
  }
  return result;
}

export function createInitialGameState(
  decks?: [string[] | undefined, string[] | undefined],
  options?: {
    shuffle?: boolean;
    arenaId?: ArenaId;
    arenaMode?: ArenaMode;
    arenaSeed?: number;
    towerMaxHp?: [number | undefined, number | undefined];
    cardLevels?: [Record<string, number> | undefined, Record<string, number> | undefined];
    playerLevels?: [number | undefined, number | undefined];
    equippedSkins?: [Record<string, string> | undefined, Record<string, string> | undefined];
    normalizeLevels?: boolean;
    pveStageId?: string;
  }
): GameState {
  const pveStage = options?.pveStageId ? getPveStageDef(options.pveStageId) : undefined;
  const arenaId = pveStage
    ? pveStage.arenaId
    : resolveArenaId(options?.arenaId, options?.arenaMode);
  const arena = getArenaDef(arenaId);
  const arenaMode: ArenaMode = arena.isTraining ? 'training' : 'standard';
  const arenaSeed = (options?.arenaSeed ?? 0x510b_a12e) >>> 0;
  const normalizeLevels = pveStage
    ? (options?.normalizeLevels ?? false)
    : (options?.normalizeLevels ?? arenaMode === 'training');
  const deck0 = sanitizeDeck(decks?.[0]);
  const deck1 = sanitizeDeck(decks?.[1]);
  const playerLevel0 = normalizeLevels
    ? NORMALIZED_PLAYER_LEVEL
    : clampPlayerLevel(options?.playerLevels?.[0] ?? NORMALIZED_PLAYER_LEVEL);
  const playerLevel1 = normalizeLevels
    ? NORMALIZED_PLAYER_LEVEL
    : clampPlayerLevel(options?.playerLevels?.[1] ?? NORMALIZED_PLAYER_LEVEL);
  const cardLevels0 = buildDeckCardLevels(deck0, options?.cardLevels?.[0], normalizeLevels);
  const cardLevels1 = buildDeckCardLevels(deck1, options?.cardLevels?.[1], normalizeLevels);
  const equippedSkins0 = sanitizeEquippedSkins(options?.equippedSkins?.[0]);
  const equippedSkins1 = sanitizeEquippedSkins(options?.equippedSkins?.[1]);
  const shuffle = options?.shuffle ?? true;
  const start0 = createStartingHandAndQueue(deck0, shuffle);
  const start1 = createStartingHandAndQueue(deck1, shuffle);

  const tower0 = arena.noTowers
    ? { ...createTower(0, 1, 0), hp: 0, maxHp: 0, range: 0, radius: 0 }
    : arenaMode === 'training'
      ? { ...createTower(0, 1, 0), range: 0 }
      : pveStage
        ? pveStage.kind === 'base_assault' ||
          pveStage.kind === 'double_relic' ||
          pveStage.kind === 'plant_hunt'
          ? createTower(
              0,
              options?.towerMaxHp?.[0] ?? getTowerMaxHpForPlayerLevel(playerLevel0),
              getTowerDamageForPlayerLevel(playerLevel0)
            )
          : {
              ...createTower(
                0,
                options?.towerMaxHp?.[0] ?? getTowerMaxHpForPlayerLevel(playerLevel0),
                0
              ),
              range: 0,
            }
        : createTower(
            0,
            options?.towerMaxHp?.[0] ?? getTowerMaxHpForPlayerLevel(playerLevel0),
            getTowerDamageForPlayerLevel(playerLevel0)
          );
  const tower1 = arena.noTowers
    ? { ...createTower(1, 1, 0), hp: 0, maxHp: 0, range: 0, radius: 0 }
    : pveStage
      ? pveStage.kind === 'base_assault' && pveStage.baseAssault
        ? {
            ...createTower(
              1,
              pveStage.baseAssault.baseMaxHp,
              pveStage.baseAssault.baseDamage
            ),
            range: pveStage.baseAssault.baseRange,
            attackInterval: pveStage.baseAssault.baseAttackInterval,
          }
        : { ...createTower(1, 1, 0), hp: 0, range: 0 }
      : arenaMode === 'training'
        ? createTower(1, options?.towerMaxHp?.[1] ?? TRAINING_TOWER_MAX_HP, TOWER_DAMAGE)
        : createTower(
            1,
            options?.towerMaxHp?.[1] ?? getTowerMaxHpForPlayerLevel(playerLevel1),
            getTowerDamageForPlayerLevel(playerLevel1)
          );

  const pveState: PveState | null = pveStage
    ? {
        stageId: pveStage.id,
        kind: pveStage.kind,
        title: pveStage.title,
        currentWave: 0,
        totalWaves:
          pveStage.kind === 'survival'
            ? (pveStage.survival?.phases.length ?? 4)
            : (pveStage.waves?.length ?? 0),
        allWavesSpawned: pveStage.kind === 'boss_raid',
        enemiesRemaining:
          pveStage.kind === 'wave_defense'
            ? (pveStage.waves ?? []).reduce(
                (acc, w) => acc + w.spawns.reduce((sAcc, s) => sAcc + s.count, 0),
                0
              )
            : pveStage.kind === 'base_assault' || pveStage.kind === 'survival'
              ? 0
              : pveStage.kind === 'double_relic'
                ? 2
                : pveStage.kind === 'plant_hunt'
                  ? (pveStage.plantHunt?.initialPlantsCount ?? 1)
                  : 1,
        waveBannerTitle:
          pveStage.kind === 'boss_raid'
            ? (pveStage.boss?.name ?? pveStage.title)
            : pveStage.kind === 'base_assault'
              ? (pveStage.baseAssault?.baseName ?? pveStage.title)
              : pveStage.kind === 'double_relic'
                ? (pveStage.doubleRelic?.relicName ?? pveStage.title)
                : pveStage.kind === 'plant_hunt'
                  ? (pveStage.plantHunt?.plantName ?? pveStage.title)
                  : pveStage.title,
        waveBannerTimer: 2.6,
        bossUnitId: null,
        bossName:
          pveStage.kind === 'base_assault'
            ? (pveStage.baseAssault?.baseName ?? null)
            : pveStage.kind === 'double_relic'
              ? (pveStage.doubleRelic?.relicName ?? null)
              : pveStage.kind === 'plant_hunt'
                ? (pveStage.plantHunt?.plantName ?? null)
                : (pveStage.boss?.name ?? null),
        bossHp:
          pveStage.kind === 'base_assault' && pveStage.baseAssault
            ? pveStage.baseAssault.baseMaxHp
            : 0,
        bossMaxHp:
          pveStage.kind === 'base_assault' && pveStage.baseAssault
            ? pveStage.baseAssault.baseMaxHp
            : 0,
        bossPhase: 1,
        bossTotalPhases:
          pveStage.kind === 'boss_raid' && pveStage.boss
            ? pveStage.boss.phases.length + 1
            : pveStage.kind === 'double_relic'
              ? 2
              : 3,
        timeLimitSec: pveStage.timeLimitSec,
        nextWaveIndex: 0,
        nextWaveCountdown:
          pveStage.kind === 'wave_defense'
            ? (pveStage.waves?.[0]?.delaySec ?? 3)
            : pveStage.kind === 'base_assault'
              ? (pveStage.baseAssault?.initialSpawnDelaySec ?? 4)
              : pveStage.kind === 'double_relic'
                ? (pveStage.doubleRelic?.initialSpawnDelaySec ?? 3.5)
                : pveStage.kind === 'plant_hunt'
                  ? (pveStage.plantHunt?.initialHordeDelaySec ?? 3.5)
                  : pveStage.kind === 'survival'
                    ? 2.0
                    : 0,
        waveClearPauseTimer: 0,
        activeSpawnGroups: [],
        bossPhaseTriggered: [false, false],
        ...(pveStage.kind === 'plant_hunt' && pveStage.plantHunt
          ? {
              plantsTotal: pveStage.plantHunt.plants.length,
              plantsSpawned: 0,
              plantsDestroyed: 0,
              plantsAlive: 0,
              nextPlantCountdown: pveStage.plantHunt.plantSpawnIntervalSec,
            }
          : {}),
        ...(pveStage.kind === 'boss_raid' && pveStage.boss?.hpDropSpawn
          ? {
              bossNextDropHpRatio:
                Math.round(
                  (1 - pveStage.boss.hpDropSpawn.phase1StepRatio) * 1000
                ) / 1000,
            }
          : {}),
      }
    : null;

  const initialState: GameState = {
    arenaId,
    arenaMode,
    arenaSeed,
    hazardPrngState: arenaSeed || 1,
    hazardCooldowns: createInitialHazardCooldowns(arenaId, pveStage?.id),
    hazards: [],
    portals: [],
    portalTimer: arena.portals?.initialDelay ?? 0,
    portalCooldowns: {},
    normalizeLevels,
    tick: 0,
    elapsed: 0,
    timeRemaining: pveStage
      ? pveStage.kind === 'boss_raid' ||
        pveStage.kind === 'base_assault' ||
        pveStage.kind === 'survival' ||
        pveStage.kind === 'double_relic' ||
        pveStage.kind === 'plant_hunt'
        ? pveStage.timeLimitSec
        : 0
      : MATCH_DURATION_SEC,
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
        playerLevel: playerLevel0,
        cash: STARTING_CASH,
        deck: deck0,
        cardLevels: cardLevels0,
        equippedSkins: equippedSkins0,
        hand: start0.hand,
        queue: start0.queue,
        ultimateCharges: createInitialUltimateCharges(deck0),
        stats: createInitialPlayerStats(),
      },
      {
        team: 1,
        playerLevel: playerLevel1,
        cash: STARTING_CASH,
        deck: deck1,
        cardLevels: cardLevels1,
        equippedSkins: equippedSkins1,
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
    pveState,
  };

  if (pveStage?.kind === 'boss_raid' && pveStage.boss && initialState.pveState) {
    const isSandworm =
      pveStage.boss.bossBehavior === 'sandworm' && Boolean(pveStage.boss.sandworm);
    const startX = ARENA_WIDTH / 2;
    const startY = isSandworm ? 260 : 175;
    const bossUnit = spawnPveUnit(
      initialState,
      pveStage.boss.defId,
      startX,
      startY,
      pveStage.boss.statMultiplier,
      true
    );
    initialState.pveState.bossUnitId = bossUnit.id;
    initialState.pveState.bossHp = bossUnit.hp;
    initialState.pveState.bossMaxHp = bossUnit.maxHp;
    initialState.pveState.bossPhase = 1;
    if (isSandworm && pveStage.boss.sandworm) {
      const swCfg = pveStage.boss.sandworm;
      initialState.pveState.bossTotalPhases = 1;
      bossUnit.wormSubmerged = true;
      bossUnit.wormPart = 'head';
      const spine: Array<{ x: number; y: number; angle: number }> = [];
      for (let i = 0; i < 22; i++) {
        const sx = startX + Math.sin(i * 0.36) * 26;
        const sy = Math.max(40, startY - i * 22);
        spine.push({ x: sx, y: sy, angle: Math.PI / 2 });
      }
      const trails = [];
      for (let i = 2; i <= 10; i += 2) {
        const pt = spine[i];
        if (pt) {
          trails.push({
            x: pt.x,
            y: pt.y,
            life: 6.5 - i * 0.35,
            maxLife: 7.0,
            width: 56,
          });
        }
      }
      const wpX = Math.round(80 + nextHazardRandom(initialState) * (ARENA_WIDTH - 160));
      const wpY = Math.round(140 + nextHazardRandom(initialState) * 520);
      initialState.pveState.sandworm = {
        phase: 'burrowing',
        phaseElapsed: 0,
        phaseDuration: 999,
        headX: startX,
        headY: startY,
        headAngle: Math.PI / 2,
        strikeX: startX,
        strikeY: startY,
        strikeRadius: swCfg.strikeRadius,
        enraged: false,
        ambushCooldown: 2.8,
        segmentCooldown: 1.8,
        trailSampleTimer: 0,
        spine,
        trails,
        exposedSegments: [],
        waypointX: wpX,
        waypointY: wpY,
        slitherPhase: 0,
        biteApplied: false,
      };
    } else if (pveStage.boss.bossBehavior === 'kraken' && pveStage.boss.kraken) {
      const kCfg = pveStage.boss.kraken;
      bossUnit.y = 178;
      initialState.pveState.kraken = {
        shellActive: false,
        tentacles: [],
        tentacleCooldown: 2.2,
        inkCooldown: kCfg.inkIntervalSec * 0.5,
        whipCooldown: kCfg.whipIntervalSec * 0.55,
        whirlpoolCooldown: kCfg.whirlpoolIntervalSec * 0.6,
        rangedCooldown: 1.5,
        severCount: 0,
      };
    } else if (pveStage.boss.bossBehavior === 'leviathan' && pveStage.boss.leviathan) {
      const lCfg = pveStage.boss.leviathan;
      bossUnit.x = startX;
      bossUnit.y = lCfg.patrolY;
      bossUnit.attackCooldown = 999;
      const spine: Array<{ x: number; y: number; angle: number }> = [];
      for (let i = 0; i < 16; i++) {
        spine.push({
          x: startX - Math.sin(i * 0.42) * 24,
          y: lCfg.patrolY - 12 - i * 11,
          angle: Math.PI / 2,
        });
      }
      initialState.pveState.leviathan = {
        phase: 'patrolling',
        phaseElapsed: 0,
        phaseDuration: 999,
        headX: startX,
        headY: lCfg.patrolY,
        headAngle: 0,
        patrolPhase: 0,
        diveCooldown: lCfg.diveCooldownSec * 0.65,
        geyserCooldown: lCfg.geyserIntervalSec * 0.45,
        breathCooldown: 1.4,
        surgeLaneX: ARENA_WIDTH * 0.5,
        surgeWidth: lCfg.diveLaneWidth,
        surgeProgress: 0,
        surgeDamageApplied: false,
        spine,
        shieldActive: false,
        enraged: false,
        surgeHitIds: [],
        shieldChannelRemaining: 0,
        shieldChannelDuration: 0,
        staggerRemaining: 0,
        staggerDuration: 0,
        breathCharge: 0,
        breathAimAngle: Math.PI / 2,
        tailWhipCooldown: 6.0,
        tailWhipTelegraph: 0,
        tailWhipDuration: 0.95,
        sweepCooldown: 7.5,
        sweepTimer: 0,
        sweepDuration: 1.6,
        sweepTickTimer: 0,
        sweepTelegraph: 0,
        resurfaceStartY: lCfg.patrolY,
        currentDir: 0,
        currentTimer: 0,
        currentCooldown: 8.0,
        coralGlow: 0,
      };
    } else if (pveStage.boss.bossBehavior === 'arebola' && pveStage.boss.arebola) {
      const aCfg = pveStage.boss.arebola;
      bossUnit.x = startX;
      bossUnit.y = 168;
      initialState.pveState.arebola = {
        pods: [],
        podCooldown: 1.4,
        rootCooldown: aCfg.rootIntervalSec * 0.35,
        sporeCooldown: aCfg.sporeIntervalSec * 0.45,
        thornCooldown: aCfg.thornIntervalSec * 0.35,
        escortCooldown: (aCfg.escortIntervalSec ?? 14) * 0.55,
        enraged: false,
        sapHealingActive: false,
      };
    } else if (pveStage.boss.bossBehavior === 'oscureov' && pveStage.boss.oscureov) {
      const oCfg = pveStage.boss.oscureov;
      bossUnit.x = startX;
      bossUnit.y = 200;
      initialState.pveState.oscureov = {
        phase: 'stalking',
        phaseElapsed: 0,
        phaseDuration: 999,
        stealthCooldown: oCfg.stealthCooldownSec * 0.6,
        riftCooldown: oCfg.riftIntervalSec * 0.65,
        dashCooldown: oCfg.dashCooldownSec,
        ambushX: startX,
        ambushY: 360,
        ambushRadius: oCfg.ambushRadius,
        dashTargetX: startX,
        dashTargetY: 360,
        dashOriginX: startX,
        dashOriginY: 200,
        darknessTimer: 0,
        darknessDuration: oCfg.darknessDurationSec,
        darknessAlpha: 0,
        darknessCooldown: oCfg.darknessCooldownSec * 0.5,
        enraged: false,
        cloneIds: [],
        trailTimer: 0,
      };
    } else {
      bossUnit.bossSlamCooldown = pveStage.boss.baseSlamIntervalSec * 0.65;
      if (pveStage.boss.rangedAttackKind === 'boss_ballista') {
        bossUnit.bossSpikeCooldown =
          (pveStage.boss.ballistaIntervalSec ?? 4.0) * 0.65;
      }
    }
  } else if (
    pveStage?.kind === 'double_relic' &&
    pveStage.doubleRelic &&
    initialState.pveState
  ) {
    const dr = pveStage.doubleRelic;
    const mult = dr.relicStatMultiplier ?? 1;
    const obLeft = spawnPveUnit(initialState, dr.relicDefId, dr.leftX, dr.y, mult, true);
    const obRight = spawnPveUnit(initialState, dr.relicDefId, dr.rightX, dr.y, mult, true);
    initialState.pveState.bossUnitId = obLeft.id;
    initialState.pveState.bossHp = obLeft.hp + obRight.hp;
    initialState.pveState.bossMaxHp = obLeft.maxHp + obRight.maxHp;
    initialState.pveState.bossPhase = 1;
  } else if (
    pveStage?.kind === 'plant_hunt' &&
    pveStage.plantHunt &&
    initialState.pveState
  ) {
    const ph = pveStage.plantHunt;
    const mult = ph.plantStatMultiplier ?? 1;
    const initCount = Math.min(ph.initialPlantsCount, ph.plants.length);
    const spawnedPlants: UnitState[] = [];
    for (let i = 0; i < initCount; i++) {
      const spot = ph.plants[i]!;
      spawnedPlants.push(
        spawnPveUnit(initialState, ph.plantDefId, spot.x, spot.y, mult, true)
      );
    }
    initialState.pveState.plantsTotal = ph.plants.length;
    initialState.pveState.plantsSpawned = initCount;
    initialState.pveState.plantsDestroyed = 0;
    initialState.pveState.plantsAlive = spawnedPlants.length;
    initialState.pveState.nextPlantCountdown =
      initCount < ph.plants.length ? ph.plantSpawnIntervalSec : 0;
    initialState.pveState.bossUnitId = spawnedPlants[0]?.id ?? null;
    initialState.pveState.bossHp = spawnedPlants.reduce((s, u) => s + u.hp, 0);
    const plantDef = getCharacterDef(ph.plantDefId);
    initialState.pveState.bossMaxHp =
      Math.max(1, Math.round(plantDef.stats.hp * mult)) * ph.plants.length;
  } else if (
    pveStage?.kind === 'base_assault' &&
    pveStage.baseAssault?.guardRelics &&
    initialState.pveState
  ) {
    const gr = pveStage.baseAssault.guardRelics;
    const mult = gr.relicStatMultiplier ?? 1;
    spawnPveUnit(initialState, gr.relicDefId, gr.leftX, gr.y, mult, true);
    spawnPveUnit(initialState, gr.relicDefId, gr.rightX, gr.y, mult, true);
    initialState.pveState.guardRelicsRemaining = 2;
    initialState.pveState.guardRelicsTotal = 2;
    initialState.pveState.guardShieldBroken = false;
  }

  return initialState;
}

export function spawnPveUnit(
  state: GameState,
  defId: string,
  x: number,
  y: number,
  statMultiplier = 1,
  isBoss = false
): UnitState {
  const def = getCharacterDef(defId);
  const mult = Math.max(0.1, statMultiplier);
  const hp = Math.max(1, Math.round(def.stats.hp * mult));
  const unitId = `u_${state.nextEntityId++}`;
  const unit: UnitState = {
    id: unitId,
    defId: def.id,
    team: 1,
    level: 1,
    x,
    y,
    vx: 0,
    vy: 0,
    hp,
    maxHp: hp,
    shieldHp: 0,
    maxShieldHp: 0,
    shieldTimer: 0,
    damageBuffTimer: 0,
    damageBuffMultiplier: 1,
    attackSpeedBuffTimer: 0,
    attackSpeedBuffMultiplier: 1,
    undyingTimer: 0,
    animState: isStaticUnit(def) ? 'idle' : 'walk',
    facingUp: false,
    facingLeft: false,
    targetId: null,
    attackCooldown: 0,
    windupTimer: 0,
    isWindingUp: false,
    attackAngle: Math.PI / 2,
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
    isBoss,
    bossPhase: isBoss ? 1 : undefined,
    pveStatMult: mult,
    bossSlamCooldown: isBoss ? 6 : undefined,
    stealthTimer: def.behaviors?.initialStealthSec ?? 0,
    stealthAmbushReady: Boolean(def.behaviors?.initialStealthSec),
  };
  state.units.push(unit);
  pushFx(state, {
    type: 'deploy',
    x,
    y,
    team: 1,
    radius: def.stats.hitRadius * (isBoss ? 2.2 : 1.6),
    color: def.visuals.placeholder.color,
  });
  return unit;
}

export function isInsideDeployZone(
  team: TeamId,
  x: number,
  y: number,
  arenaId?: ArenaId
): boolean {
  const fullMap = arenaId ? Boolean(getArenaDef(arenaId).fullMapDeploy) : false;
  const zone = fullMap
    ? FULL_ARENA_DEPLOY_ZONE
    : team === 0
      ? DEPLOY_ZONE_PLAYER_0
      : DEPLOY_ZONE_PLAYER_1;
  return x >= zone.xMin && x <= zone.xMax && y >= zone.yMin && y <= zone.yMax;
}

export function clampToDeployZone(
  team: TeamId,
  x: number,
  y: number,
  arenaId?: ArenaId
): { x: number; y: number } {
  const fullMap = arenaId ? Boolean(getArenaDef(arenaId).fullMapDeploy) : false;
  const zone = fullMap
    ? FULL_ARENA_DEPLOY_ZONE
    : team === 0
      ? DEPLOY_ZONE_PLAYER_0
      : DEPLOY_ZONE_PLAYER_1;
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

  return isInsideDeployZone(team, x, y, state.arenaId);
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

export function stepPendingDeploys(state: GameState, dt: number): void {
  const remainingDeploys = [];
  for (const deploy of state.pendingDeploys) {
    deploy.remaining -= dt;
    if (deploy.remaining <= 0) {
      const def = getCharacterDef(deploy.defId);
      const count = def.count;
      const unitLevel = state.normalizeLevels
        ? NORMALIZED_CARD_LEVEL
        : clampCardLevel(
            state.players[deploy.team].cardLevels[def.id] ?? NORMALIZED_CARD_LEVEL
          );
      const scaled = getScaledCharacterStats(def, unitLevel);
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
        const skinId = state.players[deploy.team].equippedSkins[def.id];
        state.units.push({
          id: unitId,
          defId: def.id,
          ...(skinId ? { skinId } : {}),
          team: deploy.team,
          level: unitLevel,
          x: deploy.x + offsetX,
          y: deploy.y,
          vx: 0,
          vy: 0,
          hp: scaled.hp,
          maxHp: scaled.hp,
          shieldHp: 0,
          maxShieldHp: 0,
          shieldTimer: 0,
          damageBuffTimer: 0,
          damageBuffMultiplier: 1,
          attackSpeedBuffTimer: 0,
          attackSpeedBuffMultiplier: 1,
          undyingTimer: 0,
          animState: isStaticUnit(def) ? 'idle' : 'walk',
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
        });
      }
    } else {
      remainingDeploys.push(deploy);
    }
  }
  state.pendingDeploys = remainingDeploys;
}

export function cleanupDeadUnits(state: GameState): void {
  const survivingUnits: UnitState[] = [];
  let shailudDied = false;
  for (const u of state.units) {
    if (u.fadeOutDuration !== undefined && (u.fadeOutTimer ?? 0) <= 0) {
      continue;
    }
    if (u.hp <= 0) {
      if (u.defId === 'shailud') {
        shailudDied = true;
      }
      const def = getCharacterDef(u.defId);
      pushFx(state, {
        type: 'death',
        x: u.x,
        y: u.y,
        team: u.team,
        sourceDefId: u.defId,
        color: def.visuals.placeholder.color,
        radius: def.stats.hitRadius,
      });

      const spawnOnDeath = def.behaviors?.spawnOnDeath;
      if (spawnOnDeath && spawnOnDeath.count > 0) {
        const childDef = getCharacterDef(spawnOnDeath.id);
        const childR = childDef.stats.hitRadius;
        const mult = Math.max(0.1, u.pveStatMult ?? 1);
        const scaledChild = getScaledCharacterStats(childDef, u.level);
        const childHp = Math.max(1, Math.round(scaledChild.hp * mult));

        pushFx(state, {
          type: 'splash',
          x: u.x,
          y: u.y,
          team: u.team,
          sourceDefId: u.defId,
          radius: def.stats.hitRadius * 2.2,
          color: def.visuals.placeholder.color,
        });

        for (let i = 0; i < spawnOnDeath.count; i++) {
          const offsetX =
            spawnOnDeath.count > 1
              ? (i - (spawnOnDeath.count - 1) / 2) * (childR * 2.2)
              : 0;
          const cx = Math.max(
            childR + 12,
            Math.min(ARENA_WIDTH - childR - 12, u.x + offsetX)
          );
          const cy = Math.max(
            childR + 12,
            Math.min(ARENA_HEIGHT - childR - 12, u.y)
          );
          survivingUnits.push({
            id: `u_${state.nextEntityId++}`,
            defId: childDef.id,
            team: u.team,
            level: u.level,
            x: cx,
            y: cy,
            vx: 0,
            vy: 0,
            hp: childHp,
            maxHp: childHp,
            shieldHp: 0,
            maxShieldHp: 0,
            shieldTimer: 0,
            damageBuffTimer: 0,
            damageBuffMultiplier: 1,
            attackSpeedBuffTimer: 0,
            attackSpeedBuffMultiplier: 1,
            undyingTimer: 0,
            animState: isStaticUnit(childDef) ? 'idle' : 'walk',
            facingUp: u.team === 0,
            facingLeft: false,
            targetId: null,
            attackCooldown: 0,
            windupTimer: 0,
            isWindingUp: false,
            attackAngle: u.team === 0 ? -Math.PI / 2 : Math.PI / 2,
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
            pveStatMult: u.pveStatMult,
          });
        }
      }
    } else {
      survivingUnits.push(u);
    }
  }
  if (shailudDied) {
    state.units = survivingUnits.filter((u) => u.defId !== 'shailud_segment');
    if (state.pveState?.sandworm) {
      state.pveState.sandworm.exposedSegments = [];
    }
  } else {
    state.units = survivingUnits;
  }
}

export { ARENA_HEIGHT, ARENA_WIDTH };
