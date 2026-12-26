import type { ArenaHazardRule, ArenaId } from '../arenas/types.js';
import type { ChestTier } from '../progression/types.js';
import type { PveEnergyState } from './energy.js';

export type PveStageKind =
  | 'wave_defense'
  | 'boss_raid'
  | 'base_assault'
  | 'survival'
  | 'double_relic'
  | 'plant_hunt';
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

export type SandwormPhase =
  | 'burrowing'
  | 'telegraph'
  | 'erupting'
  | 'vulnerable'
  | 'submerging';

export interface SandwormTrailPoint {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  width: number;
}

export interface SandwormExposedSegment {
  unitId: string;
  x: number;
  y: number;
  angle: number;
  progress: number;
  duration: number;
  elapsed: number;
  radius: number;
}

export interface SandwormBossConfig {
  enrageHpRatio: number;
  strikeRadius: number;
  burrowSpeed: number;
  enragedBurrowSpeed: number;
  ambushCooldownSec: number;
  enragedAmbushCooldownSec: number;
  telegraphSec: number;
  enragedTelegraphSec: number;
  eruptSec: number;
  enragedEruptSec: number;
  vulnerableSec: number;
  enragedVulnerableSec: number;
  submergeSec: number;
  enragedSubmergeSec: number;
  segmentIntervalSec: number;
  enragedSegmentIntervalSec: number;
  segmentDurationSec: number;
  enragedSegmentDurationSec: number;
  maxExposedSegments: number;
}

export interface SandwormBossState {
  phase: SandwormPhase;
  phaseElapsed: number;
  phaseDuration: number;
  headX: number;
  headY: number;
  headAngle: number;
  strikeX: number;
  strikeY: number;
  strikeRadius: number;
  enraged: boolean;
  ambushCooldown: number;
  segmentCooldown: number;
  trailSampleTimer: number;
  spine: Array<{ x: number; y: number; angle: number }>;
  trails: SandwormTrailPoint[];
  exposedSegments: SandwormExposedSegment[];
  waypointX: number;
  waypointY: number;
  slitherPhase: number;
  biteApplied: boolean;
}

export interface KrakenBossConfig {
  tentacleIntervalSec: number;
  enragedTentacleIntervalSec: number;
  maxTentaclesP1: number;
  maxTentaclesP2: number;
  tentacleStatMult: number;
  tentacleSeverDamage: number;
  shellDamageReduction: number;
  inkIntervalSec: number;
  inkRadius: number;
  inkDurationSec: number;
  inkDps: number;
  whipIntervalSec: number;
  whipDamage: number;
  whirlpoolIntervalSec: number;
  whirlpoolPullSpeed: number;
  whirlpoolDps: number;
}

export interface KrakenTentacleRef {
  unitId: string;
  x: number;
  y: number;
}

export interface KrakenBossState {
  shellActive: boolean;
  tentacles: KrakenTentacleRef[];
  tentacleCooldown: number;
  inkCooldown: number;
  whipCooldown: number;
  whirlpoolCooldown: number;
  rangedCooldown: number;
  severCount: number;
}

export interface LeviathanBossConfig {
  patrolMinX: number;
  patrolMaxX: number;
  patrolY: number;
  patrolSpeed: number;
  enragedPatrolSpeed: number;
  diveCooldownSec: number;
  enragedDiveCooldownSec: number;
  diveTelegraphSec: number;
  diveSurgeSec: number;
  diveLaneWidth: number;
  diveDamage: number;
  diveKnockbackY: number;
  geyserIntervalSec: number;
  enragedGeyserIntervalSec: number;
  geyserCountP1: number;
  geyserCountP2: number;
  geyserCountP3: number;
  geyserDamage: number;
  geyserRadius: number;
  phase2ShieldHp: number;
  phase3ShieldHp: number;
  breathIntervalSec: number;
  enragedBreathIntervalSec: number;
  breathDamage: number;
  breathSplashRadius: number;
  emergedDurationSec?: number;
  shieldChannelSec?: number;
  staggerDurationSec?: number;
  tailWhipCooldownSec?: number;
  tailWhipDamage?: number;
  tailWhipRadius?: number;
  sweepCooldownSec?: number;
  sweepDurationSec?: number;
  sweepDamagePerTick?: number;
}

export type LeviathanPhase =
  | 'patrolling'
  | 'diving_telegraph'
  | 'surging'
  | 'emerged'
  | 'resurfacing'
  | 'staggered';

export interface LeviathanCoilRef {
  unitId: string;
  x: number;
  y: number;
}

export interface LeviathanBossState {
  phase: LeviathanPhase;
  phaseElapsed: number;
  phaseDuration: number;
  headX: number;
  headY: number;
  headAngle: number;
  patrolPhase: number;
  diveCooldown: number;
  geyserCooldown: number;
  breathCooldown: number;
  surgeLaneX: number;
  surgeWidth: number;
  surgeProgress: number;
  surgeDamageApplied: boolean;
  spine: Array<{ x: number; y: number; angle: number }>;
  shieldActive: boolean;
  enraged: boolean;
  coils?: LeviathanCoilRef[];
  coilTotalForShield?: number;
  surgeHitIds?: string[];
  shieldChannelRemaining?: number;
  shieldChannelDuration?: number;
  staggerRemaining?: number;
  staggerDuration?: number;
  breathCharge?: number;
  breathAimAngle?: number;
  tailWhipCooldown?: number;
  tailWhipTelegraph?: number;
  tailWhipDuration?: number;
  tailWhipX?: number;
  tailWhipY?: number;
  tailWhipRadius?: number;
  sweepCooldown?: number;
  sweepTimer?: number;
  sweepDuration?: number;
  sweepStartAngle?: number;
  sweepEndAngle?: number;
  sweepCurrentAngle?: number;
  sweepTickTimer?: number;
  currentDir?: -1 | 0 | 1;
  currentTimer?: number;
  currentCooldown?: number;
  coralGlow?: number;
  resurfaceStartY?: number;
  sweepTelegraph?: number;
}

export interface ArebolaBossConfig {
  podIntervalSec: number;
  enragedPodIntervalSec: number;
  maxPodsP1: number;
  maxPodsP2: number;
  maxPodsP3: number;
  podStatMult: number;
  podHealPerSec: number;
  podExplodeOnDeathP3Damage: number;
  rootIntervalSec: number;
  enragedRootIntervalSec: number;
  rootDamage: number;
  rootRadius: number;
  rootCountP1: number;
  rootCountP2: number;
  rootCountP3: number;
  sporeIntervalSec: number;
  thornIntervalSec: number;
  thornDamage: number;
  escortIntervalSec?: number;
}

export interface ArebolaPodRef {
  unitId: string;
  x: number;
  y: number;
}

export interface ArebolaBossState {
  pods: ArebolaPodRef[];
  podCooldown: number;
  rootCooldown: number;
  sporeCooldown: number;
  thornCooldown: number;
  escortCooldown?: number;
  enraged: boolean;
  sapHealingActive: boolean;
}

export type OscureovPhase =
  | 'stalking'
  | 'vanishing'
  | 'stealthed'
  | 'ambush_telegraph'
  | 'dashing'
  | 'recovering';

export interface OscureovBossConfig {
  stealthCooldownSec: number;
  enragedStealthCooldownSec: number;
  stealthDurationSec: number;
  enragedStealthDurationSec: number;
  ambushTelegraphSec: number;
  ambushDamage: number;
  ambushRadius: number;
  ambushKnockback: number;
  cloneCountP2: number;
  cloneCountP3: number;
  cloneStatMult: number;
  riftIntervalSec: number;
  enragedRiftIntervalSec: number;
  riftDamage: number;
  riftRadius: number;
  dashCooldownSec: number;
  dashDamage: number;
  dashRecoverySec: number;
  darknessDurationSec: number;
  darknessCooldownSec: number;
  darknessMaxAlpha: number;
}

export interface OscureovBossState {
  phase: OscureovPhase;
  phaseElapsed: number;
  phaseDuration: number;
  stealthCooldown: number;
  riftCooldown: number;
  dashCooldown: number;
  ambushX: number;
  ambushY: number;
  ambushRadius: number;
  dashTargetX: number;
  dashTargetY: number;
  dashOriginX: number;
  dashOriginY: number;
  darknessTimer: number;
  darknessDuration: number;
  darknessAlpha: number;
  darknessCooldown: number;
  enraged: boolean;
  cloneIds: string[];
  trailTimer: number;
}

export interface PveBossDef {
  defId: string;
  name: string;
  statMultiplier: number;
  baseSlamIntervalSec: number;
  baseSlamDamage: number;
  phases: readonly PveBossPhaseTrigger[];
  bossBehavior?: 'standard' | 'sandworm' | 'kraken' | 'leviathan' | 'arebola' | 'oscureov';
  sandworm?: SandwormBossConfig;
  kraken?: KrakenBossConfig;
  leviathan?: LeviathanBossConfig;
  arebola?: ArebolaBossConfig;
  oscureov?: OscureovBossConfig;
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

export interface PveBaseAssaultGuardRelics {
  relicDefId: string;
  relicStatMultiplier?: number;
  leftX: number;
  rightX: number;
  y: number;
  shieldBrokenBannerTitle: string;
  shieldBrokenBurstSpawns?: readonly PveWaveSpawn[];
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
  guardRelics?: PveBaseAssaultGuardRelics;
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

export interface PvePlantSpawnSpot {
  x: number;
  y: number;
  escortSpawns?: readonly PveWaveSpawn[];
}

export interface PvePlantHuntDef {
  plantName: string;
  plantDefId: string;
  plantStatMultiplier?: number;
  initialPlantsCount: number;
  plantSpawnIntervalSec: number;
  earlySpawnDelaySec?: number;
  plants: readonly PvePlantSpawnSpot[];
  initialHordeDelaySec: number;
  hordeIntervalSec: number;
  hordeCycle: readonly { spawns: readonly PveWaveSpawn[] }[];
}

export interface PveRewardBundle {
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  chestTier?: ChestTier | null;
  skinId?: string | null;
  skinMinStars?: number;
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
  arenaId?: ArenaId;
  accentHex: string;
  unlockRequiresStageId?: string;
  unlockRequiresAnyChapterIds?: readonly string[];
  unlockRequiresAllChapterIds?: readonly string[];
  unlockRequiresStars?: number | null;
  isFinalWorld?: boolean;
  isBonus?: boolean;
  finalStageId?: string;
  unlockHint?: string;
  comingSoon?: boolean;
  plannedStageCount?: number;
  upcomingSummary?: string;
}

export interface PveChapterView extends PveChapterDef {
  unlocked: boolean;
  completed: boolean;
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
  plantHunt?: PvePlantHuntDef;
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
  sandworm?: SandwormBossState | null;
  kraken?: KrakenBossState | null;
  leviathan?: LeviathanBossState | null;
  arebola?: ArebolaBossState | null;
  oscureov?: OscureovBossState | null;
  guardRelicsRemaining?: number;
  guardRelicsTotal?: number;
  guardShieldBroken?: boolean;
  plantsTotal?: number;
  plantsSpawned?: number;
  plantsDestroyed?: number;
  plantsAlive?: number;
  nextPlantCountdown?: number;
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
  chapters: readonly PveChapterView[];
  stages: PveStageView[];
  totalStars: number;
  maxStars: number;
  repeatRewardsRemainingToday: number;
  dailyRepeatRewardCap: number;
  energy: PveEnergyState;
}

export interface PveStartResponse {
  code: string;
  stageId: string;
  arenaId: ArenaId;
  energy: PveEnergyState;
}

export interface PveBuyEnergyResponse {
  energy: PveEnergyState;
  royalGold: number;
  amountBought: number;
  goldSpent: number;
}
