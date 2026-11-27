import type { CharacterDef } from './types.js';

export const CHARACTER_REGISTRY: Record<string, CharacterDef> = {
  tagi: {
    id: 'tagi',
    name: 'Tagi',
    roleTag: 'Mage · Distance',
    cost: 3,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 240,
      damage: 165,
      attackInterval: 1.85,
      attackWindup: 0.55,
      range: 175,
      moveSpeed: 54,
      hitRadius: 13,
      aggroRadius: 205,
    },
    targeting: {
      layer: 'ground',
      targets: 'all',
    },
    behaviors: {
      projectileId: 'tagi_orb',
      splashRadius: 26,
    },
    ultimate: {
      kind: 'tagi_piercing_orb',
      name: 'Orbe Solaire',
      shortLabel: 'Méga-Orbe ×3',
      description:
        'La prochaine attaque lance une orbe géante perforante qui traverse tous les ennemis (dégâts ×3).',
      maxCharge: 100,
      chargePerDamage: 0.14,
      chargePerKill: 25,
      damageMultiplier: 3,
    },
    visuals: {
      cardArt: '/assets/cards/card-tagi.png',
      spriteFrontUrl: '/assets/units/unit-tagi-front.png',
      spriteBackUrl: '/assets/units/unit-tagi-back.png',
      scale: 1,
      placeholder: {
        color: '#eab308',
        accent: '#78350f',
        badge: 'TG',
        shape: 'circle',
      },
    },
  },
  leoy: {
    id: 'leoy',
    name: 'Léoy',
    roleTag: 'Combattant',
    cost: 4,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 760,
      damage: 120,
      attackInterval: 1.0,
      attackWindup: 0.28,
      range: 28,
      moveSpeed: 78,
      hitRadius: 15,
      aggroRadius: 145,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    visuals: {
      cardArt: '/assets/cards/card-leoy.png',
      spriteFrontUrl: '/assets/units/unit-leoy-front.png',
      spriteBackUrl: '/assets/units/unit-leoy-back.png',
      scale: 1.04,
      placeholder: {
        color: '#2563eb',
        accent: '#1e3a8a',
        badge: 'LE',
        shape: 'square',
      },
    },
  },
  aleix: {
    id: 'aleix',
    name: 'Aleix',
    roleTag: 'Tank · Colosse',
    cost: 7,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 2150,
      damage: 215,
      attackInterval: 1.65,
      attackWindup: 0.5,
      range: 34,
      moveSpeed: 40,
      hitRadius: 23,
      aggroRadius: 135,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    behaviors: {
      splashRadius: 36,
    },
    ultimate: {
      kind: 'aleix_projectile_shield',
      name: 'Égide du Colosse',
      shortLabel: 'Bouclier -65%',
      description:
        'Active un bouclier runique pendant 9s réduisant de 65% les dégâts des projectiles.',
      maxCharge: 100,
      chargePerDamage: 0.11,
      chargePerKill: 25,
      durationSec: 9,
      projectileDamageReduction: 0.65,
    },
    visuals: {
      cardArt: '/assets/cards/card-aleix.png',
      spriteFrontUrl: '/assets/units/unit-aleix-front.png',
      spriteBackUrl: '/assets/units/unit-aleix-back.png',
      scale: 1.24,
      placeholder: {
        color: '#22c55e',
        accent: '#14532d',
        badge: 'AL',
        shape: 'hex',
      },
    },
  },
  viktor: {
    id: 'viktor',
    name: 'Viktor',
    roleTag: 'Assassin · DPS',
    cost: 3,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 310,
      damage: 70,
      attackInterval: 0.48,
      attackWindup: 0.14,
      range: 24,
      moveSpeed: 118,
      hitRadius: 12,
      aggroRadius: 165,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    ultimate: {
      kind: 'viktor_stealth',
      name: "Voile d'Ombre",
      shortLabel: 'Invisibilité',
      description:
        "Devient invisible et inciblable pendant 10s lorsqu'il n'attaque pas.",
      maxCharge: 100,
      chargePerDamage: 0.14,
      chargePerKill: 25,
      durationSec: 10,
    },
    visuals: {
      cardArt: '/assets/cards/card-viktor.png',
      spriteFrontUrl: '/assets/units/unit-viktor-front.png',
      spriteBackUrl: '/assets/units/unit-viktor-back.png',
      scale: 0.96,
      placeholder: {
        color: '#9333ea',
        accent: '#4c1d95',
        badge: 'VK',
        shape: 'diamond',
      },
    },
  },
  drogon: {
    id: 'drogon',
    name: 'Drogon',
    roleTag: 'Dragon · Aérien',
    cost: 5,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 920,
      damage: 135,
      attackInterval: 1.45,
      attackWindup: 0.38,
      range: 105,
      moveSpeed: 68,
      hitRadius: 17,
      aggroRadius: 185,
    },
    targeting: {
      layer: 'air',
      targets: 'all',
    },
    behaviors: {
      projectileId: 'drogon_fireball',
      splashRadius: 30,
    },
    visuals: {
      cardArt: '/assets/cards/card-drogon.png',
      spriteFrontUrl: '/assets/units/unit-drogon-front.png',
      spriteBackUrl: '/assets/units/unit-drogon-back.png',
      scale: 1.18,
      placeholder: {
        color: '#dc2626',
        accent: '#7f1d1d',
        badge: 'DR',
        shape: 'diamond',
      },
    },
  },
};

export const DEFAULT_DECK_IDS: readonly string[] = [
  'tagi',
  'leoy',
  'aleix',
  'viktor',
];

export function getCharacterDef(id: string): CharacterDef {
  const def = CHARACTER_REGISTRY[id];
  if (!def) {
    throw new Error(`Unknown character definition: ${id}`);
  }
  return def;
}

export function getAllCharacters(): CharacterDef[] {
  return Object.values(CHARACTER_REGISTRY);
}
