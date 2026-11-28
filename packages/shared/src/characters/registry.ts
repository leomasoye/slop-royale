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
      moveSpeed: 42,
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
      moveSpeed: 60,
      hitRadius: 15,
      aggroRadius: 145,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    ultimate: {
      kind: 'leoy_time_stop',
      name: 'Vide Statique',
      shortLabel: 'Arrêt 3s',
      description:
        'Devient surpuissant et fige le temps 3s : bronze et autres ultimes bloqués, seul Léoy agit.',
      maxCharge: 100,
      chargePerDamage: 0.042,
      chargePerKill: 9,
      durationSec: 3,
      timeStopSec: 3,
      damageMultiplier: 2.15,
      attackSpeedMultiplier: 1.85,
      moveSpeedMultiplier: 1.75,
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
      moveSpeed: 30,
      hitRadius: 23,
      aggroRadius: 135,
    },
    targeting: {
      layer: 'ground',
      targets: 'ground',
    },
    ultimate: {
      kind: 'aleix_hp_shield',
      name: 'Égide du Colosse',
      shortLabel: '+500 Bouclier',
      description:
        'Octroie 500 PV de bouclier gris pendant 10s qui absorbent les dégâts avant sa vie.',
      maxCharge: 100,
      chargePerDamage: 0.055,
      chargePerKill: 12,
      durationSec: 10,
      shieldHp: 500,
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
      hp: 380,
      damage: 70,
      attackInterval: 0.48,
      attackWindup: 0.14,
      range: 24,
      moveSpeed: 90,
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
      chargePerDamage: 0.19,
      chargePerKill: 32,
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
      moveSpeed: 52,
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
    ultimate: {
      kind: 'drogon_inferno',
      name: 'Déferlement Draconique',
      shortLabel: 'Jets & Vitesse',
      description:
        'Déborde de feu pendant 8s : attaque beaucoup plus vite et crache des jets de flammes perforants.',
      maxCharge: 100,
      chargePerDamage: 0.045,
      chargePerKill: 10,
      durationSec: 8,
      damageMultiplier: 1.35,
      attackSpeedMultiplier: 1.85,
      auraRadius: 68,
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
  saasha: {
    id: 'saasha',
    name: 'Saasha',
    roleTag: 'Archère · Double Tir',
    cost: 2,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 175,
      damage: 58,
      attackInterval: 1.05,
      attackWindup: 0.28,
      range: 135,
      moveSpeed: 58,
      hitRadius: 11,
      aggroRadius: 175,
    },
    targeting: {
      layer: 'ground',
      targets: 'all',
    },
    behaviors: {
      projectileId: 'saasha_arrow',
      multiTargetCount: 2,
    },
    ultimate: {
      kind: 'saasha_poison_arrow',
      name: 'Flèche Venimeuse',
      shortLabel: 'Poison Létal',
      description:
        'Empoisonne sa prochaine flèche : inflige de lourds dégâts continus à la cible pendant 7s.',
      maxCharge: 100,
      chargePerDamage: 0.24,
      chargePerKill: 34,
      damageMultiplier: 1.4,
      poisonDps: 85,
      poisonDurationSec: 7,
    },
    visuals: {
      cardArt: '/assets/cards/card-saasha.png',
      spriteFrontUrl: '/assets/units/unit-saasha-front.png',
      spriteBackUrl: '/assets/units/unit-saasha-back.png',
      scale: 0.88,
      placeholder: {
        color: '#10b981',
        accent: '#064e3b',
        badge: 'SA',
        shape: 'diamond',
      },
    },
  },
  antonn: {
    id: 'antonn',
    name: 'Antonn',
    roleTag: 'Lancier · Foudre',
    cost: 6,
    kind: 'troop',
    count: 1,
    stats: {
      hp: 520,
      damage: 355,
      attackInterval: 2.25,
      attackWindup: 0.62,
      range: 138,
      moveSpeed: 35,
      hitRadius: 15,
      aggroRadius: 178,
    },
    targeting: {
      layer: 'ground',
      targets: 'all',
    },
    behaviors: {
      projectileId: 'antonn_spear',
    },
    ultimate: {
      kind: 'antonn_lightning_strike',
      name: "Foudre de l'Olympe",
      shortLabel: 'Éclair Zone',
      description:
        "Un énorme éclair frappe sa cible depuis le ciel et inflige d'énormes dégâts de zone.",
      maxCharge: 100,
      chargePerDamage: 0.08,
      chargePerKill: 16,
      damageMultiplier: 1.65,
      auraRadius: 72,
    },
    visuals: {
      cardArt: '/assets/cards/card-antonn.png',
      spriteFrontUrl: '/assets/units/unit-antonn-front.png',
      spriteBackUrl: '/assets/units/unit-antonn-back.png',
      scale: 1.08,
      placeholder: {
        color: '#38bdf8',
        accent: '#facc15',
        badge: 'AN',
        shape: 'hex',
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
