export type CharacterKind = 'troop' | 'spell' | 'building';
export type TargetLayer = 'ground' | 'air';
export type TargetFilter = 'ground' | 'air' | 'all' | 'buildings';
export type PlaceholderShape = 'circle' | 'square' | 'diamond' | 'hex';

export type UnitWeightClass = 'light' | 'medium' | 'heavy' | 'colossus';
export type ImpactMaterial =
  | 'steel_slash'
  | 'dagger_slice'
  | 'heavy_crush'
  | 'arcane_orb'
  | 'flame_burst'
  | 'arrow_twang'
  | 'lightning_spear'
  | 'sanctuary_chime'
  | 'frost_crystal'
  | 'feral_claw'
  | 'seraph_chime'
  | 'kunai_slice'
  | 'stone_shard';

export type UltimateAudioKind =
  | 'solar_orb'
  | 'time_stop'
  | 'shield_aegis'
  | 'stealth_cloak'
  | 'dragon_inferno'
  | 'venom_arrow'
  | 'olympus_lightning'
  | 'seismic_slam'
  | 'vortex_pull'
  | 'blizzard_storm'
  | 'feral_roar'
  | 'axe_dash'
  | 'seraph_blessing'
  | 'clone_split'
  | 'meteor_ascension';

export type ParticleMotif =
  | 'spark_diamond'
  | 'slash_shard'
  | 'stone_chunk'
  | 'ember_tongue'
  | 'frost_crystal'
  | 'venom_drop'
  | 'lightning_arc'
  | 'sanctuary_petal'
  | 'shadow_wisp';

export type GroundDecalKind = 'none' | 'scorch' | 'crater' | 'frost' | 'venom' | 'claw';

export interface CharacterFeedbackDef {
  weight: UnitWeightClass;
  impactSound: ImpactMaterial;
  ultimateSound?: UltimateAudioKind;
  particleMotif: ParticleMotif;
  accentColor: number;
  secondaryColor?: number;
  groundDecal?: GroundDecalKind;
  hitstopSec?: number;
}
export type UltimateKind =
  | 'tagi_piercing_orb'
  | 'viktor_stealth'
  | 'aleix_hp_shield'
  | 'drogon_inferno'
  | 'leoy_time_stop'
  | 'saasha_poison_arrow'
  | 'antonn_lightning_strike'
  | 'al_ground_slam'
  | 'lantoin_vortex'
  | 'elza_blizzard'
  | 'yso_pounce_toss'
  | 'pauwl_axe_dash'
  | 'eeve_guardian_blessing'
  | 'batys_clone'
  | 'samael_meteor_ascension';

export interface CharacterUltimateDef {
  kind: UltimateKind;
  name: string;
  shortLabel: string;
  description: string;
  maxCharge: number;
  chargePerDamage: number;
  chargePerDamageTaken?: number;
  chargePerKill: number;
  durationSec?: number;
  damageMultiplier?: number;
  projectileDamageReduction?: number;
  shieldHp?: number;
  auraRadius?: number;
  auraDps?: number;
  attackSpeedMultiplier?: number;
  moveSpeedMultiplier?: number;
  timeStopSec?: number;
  poisonDps?: number;
  poisonDurationSec?: number;
  tauntRadius?: number;
  tauntDurationSec?: number;
  pullSpeed?: number;
  pullDelaySec?: number;
  slowFactor?: number;
  slowDurationSec?: number;
  knockbackDist?: number;
  dashDistance?: number;
  dashDuration?: number;
  dashWidth?: number;
  healMissingHpRatio?: number;
  meteorRadius?: number;
  empoweredStoneChargeRatio?: number;
  stoneChargeSpeedMultiplier?: number;
}

export interface CharacterStats {
  hp: number;
  damage: number;
  attackInterval: number;
  attackWindup: number;
  range: number;
  moveSpeed: number;
  hitRadius: number;
  aggroRadius: number;
}

export interface CharacterTargeting {
  layer: TargetLayer;
  targets: TargetFilter;
}

export interface CharacterBehaviors {
  splashRadius?: number;
  projectileId?: string;
  beamAttack?: {
    originOffsetY?: number;
  };
  multiTargetCount?: number;
  chargeMultiplier?: number;
  spawnOnDeath?: { id: string; count: number };
  slowEffect?: { factor: number; duration: number };
  poisonOnHit?: { dps: number; duration: number };
  pounce?: {
    sprintMultiplier: number;
    leapRange: number;
    leapDuration: number;
    damageMultiplier: number;
    rearmWalkSec: number;
  };
  charge?: {
    walkSec: number;
    speedMultiplier: number;
    damageMultiplier: number;
    knockbackDist?: number;
    knockbackDuration?: number;
  };
  stoneCharge?: {
    delaySec: number;
    maxChargeSec: number;
    minDamageMultiplier: number;
    maxDamageMultiplier: number;
    damageCurveExponent?: number;
    minSplashRadius: number;
    maxSplashRadius: number;
    minKnockbackDist: number;
    maxKnockbackDist: number;
    knockbackDuration: number;
    projectileSpeed: number;
  };
  healAmount?: number;
  healRange?: number;
  healSearchRadius?: number;
  healSplashRadius?: number;
  instantHeal?: boolean;
  instantAttack?: boolean;
  canAttackEnemies?: boolean;
  selfHealWhenAlone?: boolean;
  moveWhileHealing?: boolean;
  passiveSelfHeal?: {
    delaySec: number;
    healPerSec: number;
    tickIntervalSec?: number;
  };
  overhealShield?: {
    amount: number;
    maxShield: number;
    durationSec: number;
  };
  overhealDamageBoost?: {
    multiplier: number;
    durationSec: number;
  };
  rampDamage?: {
    bonusPerStack: number;
    maxStacks: number;
    alternating?: boolean;
  };
  selfDestructOnAttack?: boolean;
  explodeOnDeath?: {
    damage: number;
    towerDamage?: number;
    radius: number;
  };
  lifestealRatio?: number;
  initialStealthSec?: number;
  stealthAmbushMultiplier?: number;
  allyAuraAttackSpeed?: {
    multiplierPerAlly: number;
    radius?: number;
    maxStacks?: number;
    maxMultiplier?: number;
  };
}

export interface CharacterPlaceholderVisual {
  color: string;
  accent: string;
  badge: string;
  shape: PlaceholderShape;
}

export interface CharacterVisuals {
  cardArt?: string;
  spriteUrl?: string;
  spriteFrontUrl?: string;
  spriteBackUrl?: string;
  spriteFrontWalkUrl?: string;
  spriteFrontAttackUrl?: string;
  spriteBackWalkUrl?: string;
  spriteBackAttackUrl?: string;
  spritesheet?: string;
  scale: number;
  visualHeightPx?: number;
  animations?: {
    walkUp: string;
    walkDown: string;
    attackUp: string;
    attackDown: string;
    idle?: string;
    ult?: string;
    death?: string;
  };
  placeholder: CharacterPlaceholderVisual;
}

export interface CharacterDef {
  id: string;
  name: string;
  roleTag: string;
  starterCard: boolean;
  unlockArenaId: string;
  cost: number;
  kind: CharacterKind;
  count: number;
  stats: CharacterStats;
  targeting: CharacterTargeting;
  behaviors?: CharacterBehaviors;
  ultimate?: CharacterUltimateDef;
  visuals: CharacterVisuals;
  feedback?: CharacterFeedbackDef;
}
