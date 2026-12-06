import type { ArenaDef, ArenaId } from './types.js';

export const DEFAULT_ARENA_ID: ArenaId = 'royal_courtyard';
export const TRAINING_ARENA_ID: ArenaId = 'training_camp';

export const ARENA_REGISTRY: Record<ArenaId, ArenaDef> = {
  royal_courtyard: {
    id: 'royal_courtyard',
    name: 'Cour Royale',
    description:
      'La cour emblématique du royaume : deux ponts symétriques, douves d’eau claire et aucun danger externe.',
    requiredTrophies: 0,
    isTraining: false,
    selectableInVersus: true,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'water',
    bridges: [
      { id: 'left', x: 110, width: 76, yMin: 382, yMax: 458 },
      { id: 'right', x: 430, width: 76, yMin: 382, yMax: 458 },
    ],
    hazards: [],
    visualTheme: {
      groundUrl: '/assets/arena/arena-ground.png',
      groundFallback: 0x4d7c38,
      groundAccent: 0x65a30d,
      bridgeUrl: '/assets/arena/bridge.png',
      riverTileUrl: '/assets/arena/water-tile.png',
      riverColor: 0x0f766e,
      riverHighlight: 0xfef3c7,
      bankStyle: 'stone',
      bankColor: 0x6b6255,
      bankTopColor: 0xa89f91,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-red.png',
      borderOuter: 0x091428,
      borderInner: 0xc8aa6e,
      ambientColors: [0xfef9c3, 0xfde68a],
      ambientVx: [7, 19],
      ambientVy: [2, 10],
      rippleColor: 0x5eead4,
      accentHex: '#0AC8B9',
      badgeLabel: 'Eau · Classique',
    },
  },

  training_camp: {
    id: 'training_camp',
    name: 'Camp d’Entraînement',
    description:
      'Terrain d’essai à un seul pont central et donjon mannequin à 10 000 PV.',
    requiredTrophies: 0,
    isTraining: true,
    selectableInVersus: false,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'water',
    bridges: [{ id: 'center', x: 270, width: 96, yMin: 382, yMax: 458 }],
    hazards: [],
    visualTheme: {
      groundUrl: '/assets/arena/arena-training-ground.png',
      groundFallback: 0xb68b52,
      groundAccent: 0xd97706,
      bridgeUrl: '/assets/arena/bridge-training.png',
      riverTileUrl: '/assets/arena/water-tile.png',
      riverColor: 0x0f766e,
      riverHighlight: 0xfde68a,
      bankStyle: 'wood',
      bankColor: 0x784421,
      bankTopColor: 0xb4682a,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-training.png',
      borderOuter: 0x1c1208,
      borderInner: 0xd97706,
      ambientColors: [0xfb923c, 0xfef08a],
      ambientVx: [10, 22],
      ambientVy: [-18, -10],
      rippleColor: 0x5eead4,
      accentHex: '#FACC15',
      badgeLabel: '1 Pont · Essai',
    },
  },

  volcano_caldera: {
    id: 'volcano_caldera',
    name: 'Caldeira Volcanique',
    description:
      'Un large pont de pierre au-dessus du magma, balayé par des coulées de lave et une pluie de météorites de plus en plus dense.',
    requiredTrophies: 400,
    isTraining: false,
    selectableInVersus: true,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'lava',
    bridges: [{ id: 'center', x: 270, width: 136, yMin: 382, yMax: 458 }],
    hazards: [
      {
        id: 'volcano_lava_surge',
        kind: 'lava_surge',
        shape: 'band',
        initialDelay: 12,
        interval: 22,
        telegraphDuration: 1.8,
        activeDuration: 4.0,
        bandWidth: 120,
        bandHeight: 380,
        bandSideXs: [145, 270, 395],
        impactDamage: 0,
        dps: 52,
        tickInterval: 0.5,
        targetLayer: 'ground',
      },
      {
        id: 'volcano_meteor',
        kind: 'meteor_strike',
        shape: 'circle',
        initialDelay: 8,
        interval: 15,
        intervalMin: 3.2,
        rampDuration: 240,
        telegraphDuration: 1.8,
        activeDuration: 0.45,
        radius: 66,
        impactDamage: 210,
        dps: 0,
        tickInterval: 0.5,
        targetLayer: 'all',
      },
    ],
    visualTheme: {
      groundUrl: '/assets/arena/arena-ground.png',
      groundTint: 0x8d5246,
      groundFallback: 0x44241e,
      groundAccent: 0xf97316,
      bridgeStyle: 'stone',
      riverTileUrl: '/assets/arena/water-tile.png',
      riverTint: 0xea580c,
      riverColor: 0xc2410c,
      riverHighlight: 0xfef08a,
      bankStyle: 'obsidian',
      bankColor: 0x292524,
      bankTopColor: 0x57534e,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-red.png',
      borderOuter: 0x1c0d08,
      borderInner: 0xf97316,
      ambientColors: [0xf97316, 0xfacc15, 0xef4444],
      ambientVx: [6, 16],
      ambientVy: [-20, -10],
      rippleColor: 0xfb923c,
      accentHex: '#F97316',
      badgeLabel: '1 Pont · Météores',
    },
  },

  frost_citadel: {
    id: 'frost_citadel',
    name: 'Citadelle de Givre',
    description:
      'Trois ponts sur un canal gelé balayé par des tempêtes de givre qui ralentissent et mordent les troupes.',
    requiredTrophies: 800,
    isTraining: false,
    selectableInVersus: true,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'ice',
    globalSlowFactor: 0.6,
    bridges: [
      { id: 'left', x: 96, width: 68, yMin: 382, yMax: 458 },
      { id: 'center', x: 270, width: 72, yMin: 382, yMax: 458 },
      { id: 'right', x: 444, width: 68, yMin: 382, yMax: 458 },
    ],
    hazards: [
      {
        id: 'citadel_frost_storm',
        kind: 'frost_storm',
        shape: 'circle',
        initialDelay: 10,
        interval: 16,
        telegraphDuration: 1.8,
        activeDuration: 5.0,
        radius: 108,
        impactDamage: 0,
        dps: 18,
        tickInterval: 0.5,
        slowFactor: 0.55,
        slowDuration: 0.45,
        targetLayer: 'all',
      },
    ],
    visualTheme: {
      groundUrl: '/assets/arena/arena-ground.png',
      groundTint: 0x9ec5e6,
      groundFallback: 0x3b6787,
      groundAccent: 0x7dd3fc,
      bridgeUrl: '/assets/arena/bridge.png',
      bridgeTint: 0xcbe8f6,
      riverColor: 0x38bdf8,
      riverHighlight: 0xf0f9ff,
      bankStyle: 'ice',
      bankColor: 0x475569,
      bankTopColor: 0xbae6fd,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-red.png',
      borderOuter: 0x0b192c,
      borderInner: 0x7dd3fc,
      ambientColors: [0xe0f2fe, 0xbae6fd, 0xffffff],
      ambientVx: [-16, 16],
      ambientVy: [28, 62],
      rippleColor: 0xbae6fd,
      accentHex: '#38BDF8',
      badgeLabel: 'Givre · 3 Ponts',
    },
  },

  arcane_spire: {
    id: 'arcane_spire',
    name: 'Flèche Arcanique',
    description:
      'Deux ponts asymétriques au-dessus d’une faille du Vide traversée d’éclairs arcaniques foudroyants.',
    requiredTrophies: 1200,
    isTraining: false,
    selectableInVersus: true,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'void',
    bridges: [
      { id: 'left', x: 135, width: 76, yMin: 382, yMax: 458 },
      { id: 'right', x: 425, width: 66, yMin: 382, yMax: 458 },
    ],
    portals: {
      initialDelay: 14,
      interval: 26,
      duration: 15,
      radius: 34,
      minSeparation: 260,
    },
    hazards: [
      {
        id: 'spire_arcane_lightning',
        kind: 'arcane_lightning',
        shape: 'circle',
        initialDelay: 7,
        interval: 12,
        telegraphDuration: 1.8,
        activeDuration: 0.4,
        radius: 74,
        impactDamage: 185,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.7,
        slowDuration: 0.8,
        targetLayer: 'all',
      },
    ],
    visualTheme: {
      groundUrl: '/assets/arena/arena-ground.png',
      groundTint: 0x7e74ba,
      groundFallback: 0x261d45,
      groundAccent: 0xa855f7,
      bridgeUrl: '/assets/arena/bridge.png',
      bridgeTint: 0xa78bfa,
      riverColor: 0x1e103c,
      riverHighlight: 0xc084fc,
      bankStyle: 'arcane',
      bankColor: 0x312e81,
      bankTopColor: 0x818cf8,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-red.png',
      borderOuter: 0x120a2e,
      borderInner: 0xa855f7,
      ambientColors: [0xc084fc, 0x0ac8b9, 0xfef08a],
      ambientVx: [-6, 10],
      ambientVy: [-14, -4],
      rippleColor: 0xc084fc,
      accentHex: '#A855F7',
      badgeLabel: 'Éclairs · Portails',
    },
  },

  goblin_glade: {
    id: 'goblin_glade',
    name: 'Clairière des Gobelins',
    description:
      'Une clairière forestière envahie par des tribus gobelines : deux ponts de bois rustique au-dessus d’un ruisseau verdoyant.',
    requiredTrophies: 0,
    isTraining: false,
    selectableInVersus: false,
    riverYMin: 390,
    riverYMax: 450,
    riverKind: 'water',
    bridges: [
      { id: 'left', x: 118, width: 80, yMin: 382, yMax: 458 },
      { id: 'right', x: 422, width: 80, yMin: 382, yMax: 458 },
    ],
    hazards: [],
    visualTheme: {
      groundUrl: '/assets/arena/arena-goblin-glade.png',
      groundFallback: 0x2e5e2e,
      groundAccent: 0x4ade80,
      bridgeUrl: '/assets/arena/bridge-training.png',
      riverTileUrl: '/assets/arena/water-tile.png',
      riverTint: 0x16a34a,
      riverColor: 0x0f766e,
      riverHighlight: 0x86efac,
      bankStyle: 'wood',
      bankColor: 0x5c3a1e,
      bankTopColor: 0x8b5a2b,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-red.png',
      borderOuter: 0x0b1f14,
      borderInner: 0xc8aa6e,
      ambientColors: [0x86efac, 0xfef08a, 0x4ade80],
      ambientVx: [5, 14],
      ambientVy: [-10, 6],
      rippleColor: 0x86efac,
      accentHex: '#22C55E',
      badgeLabel: 'Clairière · PvE',
    },
  },

  crystal_cavern: {
    id: 'crystal_cavern',
    name: 'Caverne aux Cristaux',
    description:
      'Une vaste caverne souterraine sans pont ni rivière, illuminée de cristaux bruts et défendue par les clans nains et leurs golems.',
    requiredTrophies: 0,
    isTraining: false,
    selectableInVersus: false,
    riverYMin: 420,
    riverYMax: 420,
    riverKind: 'none',
    bridges: [],
    hazards: [],
    visualTheme: {
      groundUrl: '/assets/arena/arena-crystal-cavern.png',
      groundFallback: 0x1e2235,
      groundAccent: 0x38bdf8,
      riverColor: 0x1e2235,
      riverHighlight: 0x67e8f9,
      bankStyle: 'obsidian',
      bankColor: 0x262942,
      bankTopColor: 0x475569,
      towerBlueUrl: '/assets/arena/tower-blue.png',
      towerRedUrl: '/assets/arena/tower-dwarf-base.png',
      borderOuter: 0x0b0f1e,
      borderInner: 0x38bdf8,
      ambientColors: [0x67e8f9, 0x38bdf8, 0xfef08a],
      ambientVx: [-6, 8],
      ambientVy: [-14, -4],
      rippleColor: 0x67e8f9,
      accentHex: '#38BDF8',
      badgeLabel: 'Caverne · PvE',
    },
  },
};

export function isValidArenaId(id: unknown): id is ArenaId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ARENA_REGISTRY, id);
}

export function getArenaDef(id?: string): ArenaDef {
  if (id && isValidArenaId(id)) {
    return ARENA_REGISTRY[id];
  }
  return ARENA_REGISTRY[DEFAULT_ARENA_ID];
}

export function getAllArenas(): ArenaDef[] {
  return Object.values(ARENA_REGISTRY);
}

export function getSelectableVersusArenas(): ArenaDef[] {
  return Object.values(ARENA_REGISTRY).filter((a) => a.selectableInVersus);
}

export function resolveArenaId(
  arenaId?: string,
  arenaMode?: 'standard' | 'training'
): ArenaId {
  if (arenaId && isValidArenaId(arenaId)) {
    return arenaId;
  }
  return arenaMode === 'training' ? TRAINING_ARENA_ID : DEFAULT_ARENA_ID;
}

export function resolveVersusArenaId(arenaId?: unknown): ArenaId {
  if (isValidArenaId(arenaId) && ARENA_REGISTRY[arenaId].selectableInVersus) {
    return arenaId;
  }
  return DEFAULT_ARENA_ID;
}
