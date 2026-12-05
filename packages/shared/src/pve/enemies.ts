import type { CharacterDef } from '../characters/types.js';

export const PVE_ENEMY_REGISTRY: Record<string, CharacterDef> = {
  goblin_scout: {
    id: 'goblin_scout',
    name: 'Gobelin Éclaireur',
    roleTag: 'Sbire · Rapide',
    starterCard: false,
    unlockArenaId: 'goblin_glade',
    cost: 2,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 165,
      damage: 38,
      attackInterval: 0.75,
      attackWindup: 0.2,
      range: 22,
      moveSpeed: 78,
      hitRadius: 11,
      aggroRadius: 150,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    visuals: {
      spriteFrontUrl: '/assets/units/unit-goblin_scout-front.png',
      scale: 0.88,
      placeholder: {
        color: '#4ade80',
        accent: '#14532d',
        badge: 'GE',
        shape: 'circle',
      },
    },
    feedback: {
      weight: 'light',
      impactSound: 'dagger_slice',
      particleMotif: 'slash_shard',
      accentColor: 0x4ade80,
      secondaryColor: 0xfef08a,
      groundDecal: 'none',
    },
  },

  goblin_spear: {
    id: 'goblin_spear',
    name: 'Gobelin Lancier',
    roleTag: 'Sbire · Distance',
    starterCard: false,
    unlockArenaId: 'goblin_glade',
    cost: 2,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 190,
      damage: 46,
      attackInterval: 1.25,
      attackWindup: 0.32,
      range: 155,
      moveSpeed: 56,
      hitRadius: 12,
      aggroRadius: 185,
    },
    targeting: {
      layer: 'ground',
      targets: 'all',
    },
    behaviors: {
      projectileId: 'goblin_spear',
    },
    visuals: {
      spriteFrontUrl: '/assets/units/unit-goblin_spear-front.png',
      scale: 0.94,
      placeholder: {
        color: '#fbbf24',
        accent: '#78350f',
        badge: 'GL',
        shape: 'diamond',
      },
    },
    feedback: {
      weight: 'light',
      impactSound: 'arrow_twang',
      particleMotif: 'spark_diamond',
      accentColor: 0xfbbf24,
      secondaryColor: 0x4ade80,
      groundDecal: 'none',
    },
  },

  goblin_brute: {
    id: 'goblin_brute',
    name: 'Gobelin Brute',
    roleTag: 'Colosse · Zone',
    starterCard: false,
    unlockArenaId: 'goblin_glade',
    cost: 4,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 680,
      damage: 92,
      attackInterval: 1.45,
      attackWindup: 0.4,
      range: 26,
      moveSpeed: 42,
      hitRadius: 17,
      aggroRadius: 165,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    behaviors: {
      splashRadius: 24,
    },
    visuals: {
      spriteFrontUrl: '/assets/units/unit-goblin_brute-front.png',
      scale: 1.18,
      placeholder: {
        color: '#84cc16',
        accent: '#365314',
        badge: 'GB',
        shape: 'square',
      },
    },
    feedback: {
      weight: 'heavy',
      impactSound: 'heavy_crush',
      particleMotif: 'stone_chunk',
      accentColor: 0x84cc16,
      secondaryColor: 0xfacc15,
      groundDecal: 'crater',
      hitstopSec: 0.02,
    },
  },

  goblin_boss: {
    id: 'goblin_boss',
    name: 'Grog, Roi des Gobelins',
    roleTag: 'Grand Boss · Raid',
    starterCard: false,
    unlockArenaId: 'goblin_glade',
    cost: 10,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 7200,
      damage: 155,
      attackInterval: 1.6,
      attackWindup: 0.45,
      range: 42,
      moveSpeed: 24,
      hitRadius: 32,
      aggroRadius: 220,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    behaviors: {
      splashRadius: 48,
    },
    visuals: {
      spriteFrontUrl: '/assets/units/unit-goblin_boss-front.png',
      scale: 1.85,
      placeholder: {
        color: '#ef4444',
        accent: '#7f1d1d',
        badge: 'GROG',
        shape: 'hex',
      },
    },
    feedback: {
      weight: 'colossus',
      impactSound: 'heavy_crush',
      particleMotif: 'stone_chunk',
      accentColor: 0xef4444,
      secondaryColor: 0xfacc15,
      groundDecal: 'crater',
      hitstopSec: 0.05,
    },
  },
};

export function getPveEnemyDefs(): CharacterDef[] {
  return Object.values(PVE_ENEMY_REGISTRY);
}

export function isPveEnemyId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(PVE_ENEMY_REGISTRY, id);
}
