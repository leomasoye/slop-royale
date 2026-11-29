export type CharacterKind = 'troop' | 'spell' | 'building';
export type TargetLayer = 'ground' | 'air';
export type TargetFilter = 'ground' | 'air' | 'all' | 'buildings';
export type PlaceholderShape = 'circle' | 'square' | 'diamond' | 'hex';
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
  | 'yso_pounce_toss';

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
  slowFactor?: number;
  slowDurationSec?: number;
  knockbackDist?: number;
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
  multiTargetCount?: number;
  chargeMultiplier?: number;
  spawnOnDeath?: { id: string; count: number };
  slowEffect?: { factor: number; duration: number };
  pounce?: {
    sprintMultiplier: number;
    leapRange: number;
    leapDuration: number;
    damageMultiplier: number;
    rearmWalkSec: number;
  };
  healAmount?: number;
  healRange?: number;
  healSearchRadius?: number;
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
  spritesheet?: string;
  scale: number;
  animations?: {
    walkUp: string;
    walkDown: string;
    attackUp: string;
    attackDown: string;
    idle?: string;
    death?: string;
  };
  placeholder: CharacterPlaceholderVisual;
}

export interface CharacterDef {
  id: string;
  name: string;
  roleTag: string;
  cost: number;
  kind: CharacterKind;
  count: number;
  stats: CharacterStats;
  targeting: CharacterTargeting;
  behaviors?: CharacterBehaviors;
  ultimate?: CharacterUltimateDef;
  visuals: CharacterVisuals;
}
