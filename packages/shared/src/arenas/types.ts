export type ArenaId =
  | 'royal_courtyard'
  | 'training_camp'
  | 'volcano_caldera'
  | 'frost_citadel'
  | 'arcane_spire'
  | 'goblin_glade'
  | 'crystal_cavern'
  | 'desert_ruins'
  | 'shailud_dunes'
  | 'abyss_archipelago'
  | 'kraken_maelstrom'
  | 'leviathan_trench'
  | 'toxic_jungle'
  | 'arebola_grove'
  | 'dark_forest'
  | 'oscureov_abyss'
  | 'snowy_peaks';

export type RiverKind = 'water' | 'lava' | 'ice' | 'void' | 'acid' | 'none';

export type BankStyle = 'stone' | 'wood' | 'obsidian' | 'ice' | 'arcane';

export type ArenaHazardKind =
  | 'lava_surge'
  | 'meteor_strike'
  | 'frost_storm'
  | 'arcane_lightning'
  | 'boss_slam'
  | 'rock_rain'
  | 'sandstorm'
  | 'cannon_barrage'
  | 'tidal_wave'
  | 'whirlpool'
  | 'abyss_geyser'
  | 'ink_cloud'
  | 'tentacle_whip'
  | 'sand_tornado'
  | 'sand_gust'
  | 'toxic_spore_cloud'
  | 'root_eruption'
  | 'eclipse_mist'
  | 'shadow_rift'
  | 'blizzard_gust';

export type ArenaHazardPhase = 'telegraph' | 'active' | 'expired';

export type ArenaHazardShape = 'circle' | 'band';

export interface BridgeRect {
  id: string;
  x: number;
  width: number;
  yMin: number;
  yMax: number;
}

export interface ArenaHazardRule {
  id: string;
  kind: ArenaHazardKind;
  shape: ArenaHazardShape;
  initialDelay: number;
  interval: number;
  /** Intervalle minimal atteint après `rampDuration` secondes (fréquence croissante). */
  intervalMin?: number;
  rampDuration?: number;
  telegraphDuration: number;
  activeDuration: number;
  radius?: number;
  bandWidth?: number;
  bandHeight?: number;
  bandSideXs?: readonly number[];
  impactDamage: number;
  dps: number;
  tickInterval: number;
  slowFactor?: number;
  slowDuration?: number;
  targetLayer: 'all' | 'ground';
  affectsTowers?: boolean;
  affectsTeam?: 0 | 1 | 'all';
  knockbackY?: number;
  pullSpeed?: number;
  moveSpeed?: number;
}

export interface ArenaHazardState {
  id: string;
  ruleId: string;
  kind: ArenaHazardKind;
  shape: ArenaHazardShape;
  phase: ArenaHazardPhase;
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
  remaining: number;
  duration: number;
  tickTimer: number;
  impactApplied: boolean;
  vx?: number;
  vy?: number;
}

export interface ArenaPortalRule {
  initialDelay: number;
  interval: number;
  duration: number;
  radius: number;
  minSeparation: number;
}

export interface ArenaPortalState {
  id: string;
  pairId: string;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
}

export interface ArenaVisualTheme {
  groundUrl?: string;
  groundTint?: number;
  groundFallback: number;
  groundAccent: number;
  bridgeUrl?: string;
  bridgeTint?: number;
  bridgeStyle?: 'wood' | 'stone';
  riverTileUrl?: string;
  riverTint?: number;
  riverColor: number;
  riverHighlight: number;
  bankStyle: BankStyle;
  bankColor: number;
  bankTopColor: number;
  towerBlueUrl?: string;
  towerRedUrl?: string;
  borderOuter: number;
  borderInner: number;
  ambientColors: readonly number[];
  ambientVx: readonly [number, number];
  ambientVy: readonly [number, number];
  rippleColor: number;
  accentHex: string;
  badgeLabel: string;
}

export interface ArenaDef {
  id: ArenaId;
  name: string;
  description: string;
  requiredTrophies: number;
  isTraining: boolean;
  selectableInVersus: boolean;
  riverYMin: number;
  riverYMax: number;
  riverKind: RiverKind;
  bridges: readonly BridgeRect[];
  hazards: readonly ArenaHazardRule[];
  portals?: ArenaPortalRule;
  /** Multiplicateur de vitesse global appliqué aux unités (ex: 0.6 = ralentissement de 40 %). */
  globalSlowFactor?: number;
  /** Arène sans donjons (ex: combat de boss spécial Shailud). */
  noTowers?: boolean;
  /** Déploiement autorisé sur toute la carte. */
  fullMapDeploy?: boolean;
  visualTheme: ArenaVisualTheme;
}
