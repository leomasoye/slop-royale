import type { ArenaHazardRule, ArenaId } from '../arenas/types.js';
import type { ChestTier } from '../progression/types.js';

export type PveStageKind =
  | 'wave_defense'
  | 'boss_raid'
  | 'base_assault'
  | 'survival'
  | 'double_relic';
export type PveLane = 'left' | 'right' | 'center' | 'both';

export interface PveWaveSpawn {
  defId: string;
  lane: PveLane;
  count: number;
  intervalSec: number;
  statMultiplier?: number;
}

export interface PveWaveDef {
  title: string;
  delaySec: number;
  spawns: readonly PveWaveSpawn[];
}

export interface PveBossPhaseTrigger {
  phase: 2 | 3;
  hpThresholdRatio: number;
  bannerTitle: string;
  slamIntervalSec: number;
  slamDamage: number;
  spawns: readonly PveWaveSpawn[];
  scatterAcrossMap?: boolean;
  slamCount?: number;
  damageMultiplier?: number;
  attackSpeedMultiplier?: number;
}

export interface PveBossHpDropSpawn {
  defId: string;
  phase1StepRatio: number;
  phase2StepRatio: number;
  phase1Count: number;
  phase2Count: number;
  statMultiplier?: number;
}

export interface PveBossDef {
  defId: string;
  name: string;
  statMultiplier: number;
  baseSlamIntervalSec: number;
  baseSlamDamage: number;
  phases: readonly PveBossPhaseTrigger[];
  rangedAttackKind?: 'boss_spike' | 'boss_ballista' | 'none';
  slamHazardKind?: 'boss_slam' | 'rock_rain';
  baseSlamCount?: number;
  slamRadius?: number;
  slamTelegraphSec?: number;
  slamHitsAir?: boolean;
  slamTargetsAllMap?: boolean;
  hpDropSpawn?: PveBossHpDropSpawn;
  ballistaIntervalSec?: number;
  ballistaEnragedIntervalSec?: number;
  ballistaVolleyCount?: number;
  ballistaEnragedVolleyCount?: number;
  ballistaDamageRatio?: number;
  ballistaSplashRadius?: number;
  enragedMinionPool?: readonly string[];
  enragedMinionIntervalSec?: number;
  enragedMinionCount?: number;
  enragedScatterAcrossMap?: boolean;
}

export interface PveBaseAssaultDefenseWave {
  hpThresholdRatio: number;
  bannerTitle: string;
  spawns: readonly PveWaveSpawn[];
}

export interface PveBaseAssaultDef {
  baseName: string;
  baseMaxHp: number;
  baseDamage: number;
  baseRange: number;
  baseAttackInterval: number;
  initialSpawnDelaySec: number;
  spawnIntervalSec: number;
  garrisonCycle: readonly { spawns: readonly PveWaveSpawn[] }[];
  defenseWaves: readonly PveBaseAssaultDefenseWave[];
}

export interface PveSurvivalPhase {
  startSec: number;
  bannerTitle?: string;
  spawnIntervalSec: number;
  spawns: readonly PveWaveSpawn[];
}

export interface PveSurvivalDef {
  phases: readonly PveSurvivalPhase[];
}

export interface PveDoubleRelicDef {
  relicName: string;
  relicDefId: string;
  relicStatMultiplier?: number;
  leftX: number;
  rightX: number;
  y: number;
  initialSpawnDelaySec: number;
  spawnIntervalSec: number;
  enragedSpawnIntervalSec: number;
  garrisonCycle: readonly { spawns: readonly PveWaveSpawn[] }[];
  enragedBannerTitle: string;
  enragedBurstSpawns: readonly PveWaveSpawn[];
}

export interface PveRewardBundle {
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  chestTier?: ChestTier | null;
}

export interface PveRepeatRewardBundle {
  royalGold: number;
  xp: number;
}

export interface PveChapterDef {
  id: string;
  order: number;
  worldLabel?: string;
  branchLabel?: string;
  title: string;
  subtitle: string;
  arenaId: ArenaId;
  accentHex: string;
  unlockRequiresStageId?: string;
  plannedStageCount?: number;
  upcomingSummary?: string;
}

export interface PveStageDef {
  id: string;
  chapterId: string;
  order: number;
  title: string;
  description: string;
  kind: PveStageKind;
  arenaId: ArenaId;
  timeLimitSec: number;
  recommendedLevel: number;
  enemyPreviewIds: readonly string[];
  waves?: readonly PveWaveDef[];
  boss?: PveBossDef;
  baseAssault?: PveBaseAssaultDef;
  survival?: PveSurvivalDef;
  doubleRelic?: PveDoubleRelicDef;
  hazards?: readonly ArenaHazardRule[];
  firstClearRewards: PveRewardBundle;
  repeatRewards: PveRepeatRewardBundle;
}

export interface PveActiveSpawnGroup {
  defId: string;
  lane: PveLane;
  remaining: number;
  intervalSec: number;
  timer: number;
  statMultiplier: number;
  laneToggle: number;
}

export interface PveState {
  stageId: string;
  kind: PveStageKind;
  title: string;
  currentWave: number;
  totalWaves: number;
  allWavesSpawned: boolean;
  enemiesRemaining: number;
  waveBannerTitle: string | null;
  waveBannerTimer: number;
  bossUnitId: string | null;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2 | 3;
  bossTotalPhases?: number;
  timeLimitSec: number;
  nextWaveIndex: number;
  nextWaveCountdown: number;
  waveClearPauseTimer: number;
  activeSpawnGroups: PveActiveSpawnGroup[];
  bossPhaseTriggered: [boolean, boolean];
  bossNextDropHpRatio?: number;
}

export interface PveStageProgress {
  stageId: string;
  bestStars: number;
  bestTimeSec: number;
  firstClearedAt: number | null;
  clearCount: number;
}

export interface PveStageView extends PveStageDef {
  unlocked: boolean;
  cleared: boolean;
  bestStars: number;
  bestTimeSec: number;
  clearCount: number;
}

export interface PveStagesResponse {
  chapters: readonly PveChapterDef[];
  stages: PveStageView[];
  totalStars: number;
  maxStars: number;
  repeatRewardsRemainingToday: number;
  dailyRepeatRewardCap: number;
}

export interface PveStartResponse {
  code: string;
  stageId: string;
  arenaId: ArenaId;
}
