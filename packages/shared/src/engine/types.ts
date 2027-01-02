import type {
  ArenaHazardKind,
  ArenaHazardState,
  ArenaId,
  ArenaPortalState,
} from '../arenas/types.js';
import type { ArenaMode } from '../constants.js';
import type { TargetFilter } from '../characters/types.js';
import type { PveState } from '../pve/types.js';

export type TeamId = 0 | 1;
export type UnitAnimState = 'idle' | 'walk' | 'attack' | 'die';
export type MatchStatus = 'waiting' | 'playing' | 'finished';
export type BotDifficulty = 'chill' | 'normal' | 'hard' | 'god';

export interface TowerState {
  team: TeamId;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  range: number;
  damage: number;
  attackInterval: number;
  attackCooldown: number;
  targetId: string | null;
  aimAngle: number;
  recoil: number;
  hitFlash: number;
  poisonTimer: number;
  poisonDps: number;
  poisonTickTimer: number;
  poisonTeam: TeamId | null;
}

export interface UnitState {
  id: string;
  defId: string;
  skinId?: string;
  team: TeamId;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  shieldTimer: number;
  damageBuffTimer: number;
  damageBuffMultiplier: number;
  attackSpeedBuffTimer: number;
  attackSpeedBuffMultiplier: number;
  undyingTimer: number;
  animState: UnitAnimState;
  facingUp: boolean;
  facingLeft: boolean;
  targetId: string | null;
  attackCooldown: number;
  windupTimer: number;
  isWindingUp: boolean;
  attackAngle: number;
  hitFlash: number;
  spawnAge: number;
  ultTimer: number;
  ultRevealTimer: number;
  ultTagiReady: boolean;
  ultSaashaReady: boolean;
  ultAntonnReady: boolean;
  ultYsoActive: boolean;
  ultTickTimer: number;
  poisonTimer: number;
  poisonDps: number;
  poisonTickTimer: number;
  poisonTeam: TeamId | null;
  tauntTargetId: string | null;
  tauntTimer: number;
  slowTimer: number;
  slowFactor: number;
  pounceReady: boolean;
  pounceTimer: number;
  pounceDuration: number;
  pounceWalkTimer: number;
  chargeWalkTimer?: number;
  chargeReady?: boolean;
  flyingTimer?: number;
  stoneIdleTimer?: number;
  stoneChargeRatio?: number;
  knockbackTimer: number;
  knockbackVx: number;
  knockbackVy: number;
  rampTargetId: string | null;
  rampStacks: number;
  axeHand: 0 | 1;
  dashTimer: number;
  dashDuration: number;
  dashVx: number;
  dashVy: number;
  dashDamage: number;
  dashWidth: number;
  dashHitIds: string[];
  isBoss?: boolean;
  bossPhase?: 1 | 2 | 3;
  pveStatMult?: number;
  bossSlamCooldown?: number;
  bossSpikeCooldown?: number;
  bossMinionSpawnTimer?: number;
  wormSubmerged?: boolean;
  wormLinkBossId?: string;
  wormPart?: 'head' | 'segment';
  fadeOutTimer?: number;
  fadeOutDuration?: number;
  passiveRegenDelayTimer?: number;
  passiveRegenTickTimer?: number;
  stealthTimer?: number;
  stealthAmbushReady?: boolean;
  nearbyAlliesCount?: number;
}

export interface ProjectileState {
  id: string;
  team: TeamId;
  sourceKind: 'unit' | 'tower';
  sourceDefId?: string;
  sourceSkinId?: string;
  style:
    | 'tower_shell'
    | 'tagi_orb'
    | 'tagi_ult_orb'
    | 'drogon_fireball'
    | 'drogon_flame_jet'
    | 'saasha_arrow'
    | 'saasha_poison_arrow'
    | 'antonn_spear'
    | 'lantoin_bolt'
    | 'lantoin_heal'
    | 'lantoin_vortex_orb'
    | 'elza_frost'
    | 'goblin_spear'
    | 'dwarf_bolt'
    | 'boss_spike'
    | 'boss_ballista'
    | 'desert_curse'
    | 'pirate_cannonball'
    | 'abyss_ray_bolt'
    | 'siren_song'
    | 'jelly_zap'
    | 'harpoon_bolt'
    | 'kraken_ink_bolt'
    | 'leviathan_plasma'
    | 'sand_quill'
    | 'venom_stinger'
    | 'acid_spit'
    | 'thorn_volley'
    | 'dusk_orb'
    | 'eclipse_bolt'
    | 'batys_kunai'
    | 'snowball'
    | 'samael_shard'
    | 'samael_boulder';
  isHeal?: boolean;
  spawnVortex?: {
    radius: number;
    duration: number;
    pullSpeed: number;
    dps: number;
    pullDelay?: number;
  };
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  targetId: string | null;
  speed: number;
  damage: number;
  splashRadius: number;
  targetFilter: TargetFilter;
  piercing?: boolean;
  dirX?: number;
  dirY?: number;
  pierceRadius?: number;
  traveled?: number;
  maxDistance?: number;
  hitTargetIds?: string[];
  fromUltimate?: boolean;
  poisonDps?: number;
  poisonDuration?: number;
  slowFactor?: number;
  slowDuration?: number;
  knockbackDist?: number;
  knockbackDuration?: number;
  boulderScale?: number;
  chargeRatio?: number;
}

export interface FxEvent {
  id: number;
  type:
    | 'hit'
    | 'splash'
    | 'death'
    | 'tower_hit'
    | 'tower_destroy'
    | 'deploy'
    | 'ultimate_activate'
    | 'flame_geyser'
    | 'lightning_strike'
    | 'heal'
    | 'ground_slam'
    | 'pounce_impact'
    | 'blizzard'
    | 'yso_toss'
    | 'hazard_impact'
    | 'portal_teleport'
    | 'pauwl_dash'
    | 'eeve_blessing'
    | 'batys_clone'
    | 'samael_meteor'
    | 'boss_roar'
    | 'wave_banner'
    | 'defensive_beam'
    | 'worm_erupt'
    | 'worm_submerge'
    | 'worm_segment_breach'
    | 'kraken_sever'
    | 'leviathan_dive'
    | 'leviathan_surge'
    | 'leviathan_stagger'
    | 'leviathan_tail_whip';
  fromX?: number;
  fromY?: number;
  x: number;
  y: number;
  team: TeamId;
  sourceDefId?: string;
  sourceSkinId?: string;
  hazardKind?: ArenaHazardKind;
  value?: number;
  radius?: number;
  tauntRadius?: number;
  color?: string;
  shielded?: boolean;
  isUltimate?: boolean;
  isPoison?: boolean;
  isPassive?: boolean;
  age: number;
}

export interface PendingDeploy {
  id: string;
  team: TeamId;
  defId: string;
  x: number;
  y: number;
  remaining: number;
  totalDuration: number;
}

export interface UnitMatchStats {
  cardsPlayed: number;
  damageDealt: number;
  damageTanked: number;
  healingDone: number;
  towerDamage: number;
  kills: number;
  ultimatesUsed: number;
}

export interface PlayerMatchStats {
  cardsPlayed: number;
  bronzeSpent: number;
  totalDamageDealt: number;
  totalDamageTanked: number;
  totalHealingDone: number;
  towerDamageDealt: number;
  unitsKilled: number;
  ultimatesUsed: number;
  byUnit: Record<string, UnitMatchStats>;
}

export interface PlayerState {
  team: TeamId;
  playerLevel: number;
  cash: number;
  deck: string[];
  cardLevels: Record<string, number>;
  equippedSkins: Record<string, string>;
  hand: string[];
  queue: string[];
  ultimateCharges: Record<string, number>;
  stats: PlayerMatchStats;
}

export interface TimeStopState {
  team: TeamId;
  remaining: number;
  duration: number;
}

export interface ZoneEffect {
  id: string;
  kind: 'lantoin_vortex' | 'elza_blizzard';
  team: TeamId;
  sourceDefId: string;
  sourceSkinId?: string;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  pullSpeed: number;
  pullDelayRemaining?: number;
  pullDelayDuration?: number;
  dps: number;
  tickTimer: number;
  slowFactor: number;
}

export interface GameState {
  arenaId: ArenaId;
  arenaMode: ArenaMode;
  arenaSeed: number;
  hazardPrngState: number;
  hazardCooldowns: Record<string, number>;
  hazards: ArenaHazardState[];
  portals: ArenaPortalState[];
  portalTimer: number;
  portalCooldowns: Record<string, number>;
  normalizeLevels: boolean;
  tick: number;
  elapsed: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
  isDoubleCash: boolean;
  cashMultiplier: 1 | 2 | 3;
  timeStop: TimeStopState | null;
  status: MatchStatus;
  winner: TeamId | 'draw' | null;
  forfeitedBy?: TeamId | null;
  players: [PlayerState, PlayerState];
  towers: [TowerState, TowerState];
  units: UnitState[];
  projectiles: ProjectileState[];
  pendingDeploys: PendingDeploy[];
  zones: ZoneEffect[];
  fxEvents: FxEvent[];
  nextEntityId: number;
  nextFxId: number;
  pveState?: PveState | null;
}

export interface PlayCardCommand {
  team: TeamId;
  cardId: string;
  x: number;
  y: number;
}
