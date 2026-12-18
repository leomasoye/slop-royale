import type { GameState } from '../engine/types.js';
import type { PveChapterDef, PveStageDef } from './types.js';

export const PVE_DAILY_REPEAT_REWARD_CAP = 8;

export const PVE_CHAPTERS: readonly PveChapterDef[] = [
  {
    id: 'goblin_glade',
    order: 1,
    worldLabel: 'Monde 1',
    title: 'Chapitre I — Clairière des Gobelins',
    subtitle: 'Repoussez les tribus vertes et terrassez leur roi Grog',
    arenaId: 'goblin_glade',
    accentHex: '#22C55E',
    finalStageId: 'goblin_glade_5',
    plannedStageCount: 5,
  },
  {
    id: 'crystal_cavern',
    order: 2,
    worldLabel: 'Monde 2',
    title: 'Chapitre II — Caverne aux Cristaux',
    subtitle:
      'Brisez les lignes naines, les golems explosifs et terrassez le colosse Rockaror',
    arenaId: 'crystal_cavern',
    accentHex: '#38BDF8',
    unlockRequiresStageId: 'goblin_glade_5',
    finalStageId: 'crystal_cavern_7',
    unlockHint:
      'Vainquez Grog, Roi des Gobelins (Monde 1 · Niveau 5) pour débloquer la Caverne aux Cristaux.',
    plannedStageCount: 7,
  },
  {
    id: 'desert_ruins',
    order: 3,
    worldLabel: 'Monde 3A',
    branchLabel: 'Voie A',
    title: 'Chapitre III-A — Désert des Ruines',
    subtitle:
      'Survivez aux tempêtes de sable, brisez les obélisques maudits, terrassez Shailud et renversez la Grande Pyramide',
    arenaId: 'desert_ruins',
    accentHex: '#F59E0B',
    unlockRequiresStageId: 'crystal_cavern_7',
    finalStageId: 'desert_ruins_8',
    unlockHint:
      'Vainquez Rockaror, Titan de Cristal (Monde 2 · Niveau 7) pour débloquer les 2 voies du Monde 3.',
    plannedStageCount: 8,
  },
  {
    id: 'abyss_archipelago',
    order: 4,
    worldLabel: 'Monde 3B',
    branchLabel: 'Voie B',
    title: 'Chapitre III-B — Archipel des Abysses',
    subtitle:
      'Affrontez la flotte squelette, les horreurs abyssales, Krakosp des profondeurs et Leviratr le titanesque',
    arenaId: 'abyss_archipelago',
    accentHex: '#06B6D4',
    unlockRequiresStageId: 'crystal_cavern_7',
    finalStageId: 'abyss_archipelago_10',
    unlockHint:
      'Vainquez Rockaror, Titan de Cristal (Monde 2 · Niveau 7) pour débloquer les 2 voies du Monde 3.',
    plannedStageCount: 10,
  },
  {
    id: 'toxic_jungle',
    order: 5,
    worldLabel: 'Monde 4',
    title: 'Chapitre IV — Jungle Toxique',
    subtitle:
      'Bravez la canopée empoisonnée et Arebola, puis percez la Forêt Sombre jusqu’au démon Oscureov',
    arenaId: 'toxic_jungle',
    accentHex: '#A3E635',
    unlockRequiresAnyChapterIds: ['desert_ruins', 'abyss_archipelago'],
    finalStageId: 'toxic_jungle_8',
    unlockHint:
      'Terminez le Monde 3A (Désert des Ruines · Niveau 8) ou le Monde 3B (Archipel des Abysses · Niveau 10) pour débloquer la Jungle Toxique.',
    plannedStageCount: 8,
  },
  {
    id: 'snowy_peaks',
    order: 6,
    worldLabel: 'Monde 5',
    title: 'Chapitre V — Sommets Enneigés',
    subtitle:
      'Gravissez les crêtes glacées, survivez au blizzard et affrontez les gardiens des cimes',
    accentHex: '#93C5FD',
    unlockRequiresAnyChapterIds: ['toxic_jungle'],
    unlockHint:
      'Terminez le Monde 4 (Jungle Toxique) pour débloquer les Sommets Enneigés.',
    comingSoon: true,
  },
] as const;

export const PVE_STAGES: readonly PveStageDef[] = [
  {
    id: 'goblin_glade_1',
    chapterId: 'goblin_glade',
    order: 1,
    title: '1. L’Avant-Garde Verte',
    description:
      'Les éclaireurs gobelins surgissent des fourrés. Défendez votre Donjon contre 3 vagues successives.',
    kind: 'wave_defense',
    arenaId: 'goblin_glade',
    timeLimitSec: 0,
    recommendedLevel: 1,
    enemyPreviewIds: ['goblin_scout', 'goblin_spear'],
    waves: [
      {
        title: 'Vague 1 · Éclaireurs',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_scout', lane: 'left', count: 4, intervalSec: 0.9 },
        ],
      },
      {
        title: 'Vague 2 · Double Flanc',
        delaySec: 20,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.8, statMultiplier: 1.06 },
          { defId: 'goblin_spear', lane: 'right', count: 4, intervalSec: 1.25, statMultiplier: 1.06 },
        ],
      },
      {
        title: 'Vague 3 · Assaut Final',
        delaySec: 40,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 7, intervalSec: 0.75, statMultiplier: 1.1 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 1.1, statMultiplier: 1.1 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 60,
      transcendentCrystals: 1,
      xp: 30,
      chestTier: 'wooden',
    },
    repeatRewards: {
      royalGold: 15,
      xp: 10,
    },
  },
  {
    id: 'goblin_glade_2',
    chapterId: 'goblin_glade',
    order: 2,
    title: '2. Embuscade des Lanciers',
    description:
      'Les lanciers couvrent l’avancée rapide des éclaireurs sur les deux ponts de la clairière.',
    kind: 'wave_defense',
    arenaId: 'goblin_glade',
    timeLimitSec: 0,
    recommendedLevel: 3,
    enemyPreviewIds: ['goblin_scout', 'goblin_spear'],
    waves: [
      {
        title: 'Vague 1 · Pluie de Lances',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_scout', lane: 'right', count: 3, intervalSec: 0.85, statMultiplier: 1.04 },
          { defId: 'goblin_spear', lane: 'right', count: 2, intervalSec: 1.2, statMultiplier: 1.04 },
        ],
      },
      {
        title: 'Vague 2 · Pince Gauche-Droite',
        delaySec: 22,
        spawns: [
          { defId: 'goblin_scout', lane: 'left', count: 4, intervalSec: 0.75, statMultiplier: 1.04 },
          { defId: 'goblin_spear', lane: 'left', count: 2, intervalSec: 1.1, statMultiplier: 1.04 },
          { defId: 'goblin_scout', lane: 'right', count: 3, intervalSec: 0.8, statMultiplier: 1.04 },
        ],
      },
      {
        title: 'Vague 3 · Salve Tribale',
        delaySec: 44,
        spawns: [
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 1.0, statMultiplier: 1.06 },
          { defId: 'goblin_scout', lane: 'both', count: 5, intervalSec: 0.75, statMultiplier: 1.06 },
        ],
      },
      {
        title: 'Vague 4 · Charge de la Clairière',
        delaySec: 66,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.65, statMultiplier: 1.08 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 0.9, statMultiplier: 1.08 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 95,
      transcendentCrystals: 2,
      xp: 45,
      chestTier: 'wooden',
    },
    repeatRewards: {
      royalGold: 22,
      xp: 14,
    },
  },
  {
    id: 'goblin_glade_3',
    chapterId: 'goblin_glade',
    order: 3,
    title: '3. La Charge des Brutes',
    description:
      'De massives Brutes gobelines encaissent vos coups pendant que la horde déferle.',
    kind: 'wave_defense',
    arenaId: 'goblin_glade',
    timeLimitSec: 0,
    recommendedLevel: 5,
    enemyPreviewIds: ['goblin_brute', 'goblin_spear', 'goblin_scout'],
    waves: [
      {
        title: 'Vague 1 · Éclaireur & Brute',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_brute', lane: 'left', count: 1, intervalSec: 1.4, statMultiplier: 1.04 },
          { defId: 'goblin_scout', lane: 'left', count: 4, intervalSec: 0.8, statMultiplier: 1.04 },
        ],
      },
      {
        title: 'Vague 2 · Escorte Armée',
        delaySec: 24,
        spawns: [
          { defId: 'goblin_brute', lane: 'right', count: 1, intervalSec: 1.3, statMultiplier: 1.06 },
          { defId: 'goblin_spear', lane: 'right', count: 3, intervalSec: 1.0, statMultiplier: 1.06 },
          { defId: 'goblin_scout', lane: 'left', count: 3, intervalSec: 0.8, statMultiplier: 1.06 },
        ],
      },
      {
        title: 'Vague 3 · Double Massue',
        delaySec: 47,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 1.08 },
          { defId: 'goblin_spear', lane: 'both', count: 3, intervalSec: 1.0, statMultiplier: 1.08 },
        ],
      },
      {
        title: 'Vague 4 · Horde Déchaînée',
        delaySec: 70,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 1.1 },
          { defId: 'goblin_scout', lane: 'both', count: 5, intervalSec: 0.65, statMultiplier: 1.1 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 0.9, statMultiplier: 1.1 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 140,
      transcendentCrystals: 3,
      xp: 65,
      chestTier: 'silver',
    },
    repeatRewards: {
      royalGold: 30,
      xp: 18,
    },
  },
  {
    id: 'goblin_glade_4',
    chapterId: 'goblin_glade',
    order: 4,
    title: '4. Marée de la Clairière',
    description:
      'Cinq vagues endurcies convergent vers votre Donjon avant l’antre du Roi Gobelin.',
    kind: 'wave_defense',
    arenaId: 'goblin_glade',
    timeLimitSec: 0,
    recommendedLevel: 6,
    enemyPreviewIds: ['goblin_brute', 'goblin_spear', 'goblin_scout'],
    waves: [
      {
        title: 'Vague 1 · Échauffourée',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 5, intervalSec: 0.75, statMultiplier: 0.96 },
          { defId: 'goblin_spear', lane: 'left', count: 2, intervalSec: 1.0, statMultiplier: 0.96 },
        ],
      },
      {
        title: 'Vague 2 · Percée Blindée',
        delaySec: 23,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.98 },
          { defId: 'goblin_spear', lane: 'both', count: 3, intervalSec: 0.95, statMultiplier: 0.98 },
        ],
      },
      {
        title: 'Vague 3 · Nuée Verte',
        delaySec: 45,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.6, statMultiplier: 1.0 },
          { defId: 'goblin_brute', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 1.0 },
        ],
      },
      {
        title: 'Vague 4 · Garde Rapprochée',
        delaySec: 68,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 1.03 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 0.85, statMultiplier: 1.03 },
        ],
      },
      {
        title: 'Vague 5 · Marée Totale',
        delaySec: 91,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 3, intervalSec: 1.1, statMultiplier: 1.06 },
          { defId: 'goblin_scout', lane: 'both', count: 5, intervalSec: 0.6, statMultiplier: 1.06 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 0.85, statMultiplier: 1.06 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 190,
      transcendentCrystals: 5,
      xp: 90,
      chestTier: 'silver',
    },
    repeatRewards: {
      royalGold: 42,
      xp: 24,
    },
  },
  {
    id: 'goblin_glade_5',
    chapterId: 'goblin_glade',
    order: 5,
    title: '5. Grog, Roi des Gobelins',
    description:
      'Traversez les ponts et terrassez le colossal Roi Grog en moins de 2 min 30 malgré ses écrasements et ses renforts !',
    kind: 'boss_raid',
    arenaId: 'goblin_glade',
    timeLimitSec: 150,
    recommendedLevel: 7,
    enemyPreviewIds: ['goblin_boss', 'goblin_brute', 'goblin_spear', 'goblin_scout'],
    boss: {
      defId: 'goblin_boss',
      name: 'Grog, Roi des Gobelins',
      statMultiplier: 0.86,
      baseSlamIntervalSec: 8.0,
      baseSlamDamage: 160,
      enragedMinionIntervalSec: 4.8,
      enragedMinionCount: 1,
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.66,
          bannerTitle: 'GROG APPELLE SA GARDE !',
          slamIntervalSec: 6.2,
          slamDamage: 210,
          spawns: [
            { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.65, statMultiplier: 0.98 },
            { defId: 'goblin_spear', lane: 'both', count: 3, intervalSec: 0.95, statMultiplier: 0.98 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.33,
          bannerTitle: 'FUREUR DU ROI GOBELIN !',
          slamIntervalSec: 5.2,
          slamDamage: 245,
          slamCount: 1,
          spawns: [
            { defId: 'goblin_brute', lane: 'both', count: 1, intervalSec: 0.95, statMultiplier: 1.02 },
            { defId: 'goblin_scout', lane: 'both', count: 4, intervalSec: 0.65, statMultiplier: 1.02 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 320,
      transcendentCrystals: 10,
      xp: 160,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 65,
      xp: 35,
    },
  },
  {
    id: 'crystal_cavern_1',
    chapterId: 'crystal_cavern',
    order: 1,
    title: '1. Patrouille des Nains',
    description:
      'Peu nombreux mais lourdement cuirassés, les guerriers et arbalétriers nains chargent à découvert dans la caverne sans pont ni rivière.',
    kind: 'wave_defense',
    arenaId: 'crystal_cavern',
    timeLimitSec: 0,
    recommendedLevel: 8,
    enemyPreviewIds: ['dwarf_warrior', 'dwarf_crossbow'],
    waves: [
      {
        title: 'Vague 1 · Éclaireurs Cuirassés',
        delaySec: 3,
        spawns: [
          { defId: 'dwarf_warrior', lane: 'both', count: 3, intervalSec: 1.5, statMultiplier: 1.02 },
          { defId: 'dwarf_crossbow', lane: 'center', count: 2, intervalSec: 1.7, statMultiplier: 1.02 },
        ],
      },
      {
        title: 'Vague 2 · Haches & Arbalètes',
        delaySec: 21,
        spawns: [
          { defId: 'dwarf_warrior', lane: 'both', count: 4, intervalSec: 1.4, statMultiplier: 1.06 },
          { defId: 'dwarf_crossbow', lane: 'center', count: 3, intervalSec: 1.6, statMultiplier: 1.06 },
        ],
      },
      {
        title: 'Vague 3 · Phalange des Profondeurs',
        delaySec: 41,
        spawns: [
          {
            defId: 'dwarf_warrior',
            lane: 'both',
            count: 5,
            intervalSec: 1.3,
            statMultiplier: 1.1,
          },
          {
            defId: 'dwarf_crossbow',
            lane: 'both',
            count: 3,
            intervalSec: 1.4,
            statMultiplier: 1.1,
          },
        ],
      },
      {
        title: 'Vague 4 · Assaut Cuirassé',
        delaySec: 62,
        spawns: [
          {
            defId: 'dwarf_warrior',
            lane: 'both',
            count: 6,
            intervalSec: 1.2,
            statMultiplier: 1.14,
          },
          {
            defId: 'dwarf_crossbow',
            lane: 'both',
            count: 4,
            intervalSec: 1.3,
            statMultiplier: 1.14,
          },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 220,
      transcendentCrystals: 6,
      xp: 110,
      chestTier: 'silver',
    },
    repeatRewards: {
      royalGold: 48,
      xp: 28,
    },
  },
  {
    id: 'crystal_cavern_2',
    chapterId: 'crystal_cavern',
    order: 2,
    title: '2. Siège du Bastion Nain',
    description:
      'Attaquez et détruisez le Bastion Nain en moins de 2 minutes malgré sa garnison qui défend et contre-attaque !',
    kind: 'base_assault',
    arenaId: 'crystal_cavern',
    timeLimitSec: 120,
    recommendedLevel: 9,
    enemyPreviewIds: ['dwarf_warrior', 'dwarf_crossbow'],
    baseAssault: {
      baseName: 'Bastion Nain',
      baseMaxHp: 4900,
      baseDamage: 92,
      baseRange: 230,
      baseAttackInterval: 0.95,
      initialSpawnDelaySec: 4.5,
      spawnIntervalSec: 12.5,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'dwarf_warrior', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.94 },
            { defId: 'dwarf_crossbow', lane: 'center', count: 1, intervalSec: 1.4, statMultiplier: 0.94 },
          ],
        },
        {
          spawns: [
            { defId: 'dwarf_warrior', lane: 'left', count: 2, intervalSec: 1.2, statMultiplier: 0.96 },
            { defId: 'dwarf_crossbow', lane: 'right', count: 1, intervalSec: 1.4, statMultiplier: 0.96 },
          ],
        },
        {
          spawns: [
            {
              defId: 'dwarf_warrior',
              lane: 'right',
              count: 2,
              intervalSec: 1.1,
              statMultiplier: 1.0,
            },
            {
              defId: 'dwarf_crossbow',
              lane: 'left',
              count: 2,
              intervalSec: 1.2,
              statMultiplier: 1.0,
            },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'LA GARNISON NAINE CONTRE-ATTAQUE !',
          spawns: [
            { defId: 'dwarf_warrior', lane: 'both', count: 3, intervalSec: 1.1, statMultiplier: 1.0 },
            { defId: 'dwarf_crossbow', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 1.0 },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'DERNIER REMPART DU BASTION !',
          spawns: [
            {
              defId: 'dwarf_warrior',
              lane: 'both',
              count: 3,
              intervalSec: 1.0,
              statMultiplier: 1.04,
            },
            {
              defId: 'dwarf_crossbow',
              lane: 'center',
              count: 3,
              intervalSec: 1.1,
              statMultiplier: 1.04,
            },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 280,
      transcendentCrystals: 8,
      xp: 135,
      chestTier: 'silver',
    },
    repeatRewards: {
      royalGold: 56,
      xp: 32,
    },
  },
  {
    id: 'crystal_cavern_3',
    chapterId: 'crystal_cavern',
    order: 3,
    title: '3. L’Éveil des Golems',
    description:
      'Défendez votre Donjon contre les Nains et les massifs Golems de Cristal qui se divisent en deux fragments à leur mort.',
    kind: 'wave_defense',
    arenaId: 'crystal_cavern',
    timeLimitSec: 0,
    recommendedLevel: 10,
    enemyPreviewIds: [
      'crystal_golem',
      'crystal_golem_mite',
      'dwarf_warrior',
      'dwarf_crossbow',
    ],
    waves: [
      {
        title: 'Vague 1 · Colosse de Cristal',
        delaySec: 3,
        spawns: [
          { defId: 'crystal_golem', lane: 'center', count: 1, intervalSec: 1, statMultiplier: 0.86 },
          { defId: 'dwarf_warrior', lane: 'both', count: 3, intervalSec: 1.6, statMultiplier: 0.86 },
        ],
      },
      {
        title: 'Vague 2 · Escorte Cristalline',
        delaySec: 25,
        spawns: [
          { defId: 'crystal_golem', lane: 'left', count: 1, intervalSec: 1, statMultiplier: 0.88 },
          { defId: 'crystal_golem_mite', lane: 'right', count: 2, intervalSec: 1.5, statMultiplier: 0.88 },
          { defId: 'dwarf_crossbow', lane: 'left', count: 2, intervalSec: 1.6, statMultiplier: 0.88 },
          { defId: 'dwarf_warrior', lane: 'right', count: 2, intervalSec: 1.5, statMultiplier: 0.88 },
        ],
      },
      {
        title: 'Vague 3 · Double Fracture',
        delaySec: 50,
        spawns: [
          {
            defId: 'crystal_golem',
            lane: 'both',
            count: 2,
            intervalSec: 4.0,
            statMultiplier: 0.9,
          },
          {
            defId: 'dwarf_warrior',
            lane: 'center',
            count: 3,
            intervalSec: 1.5,
            statMultiplier: 0.9,
          },
          {
            defId: 'dwarf_crossbow',
            lane: 'both',
            count: 3,
            intervalSec: 1.5,
            statMultiplier: 0.9,
          },
        ],
      },
      {
        title: 'Vague 4 · Bastion Vivant',
        delaySec: 76,
        spawns: [
          {
            defId: 'crystal_golem',
            lane: 'both',
            count: 2,
            intervalSec: 3.0,
            statMultiplier: 0.94,
          },
          {
            defId: 'crystal_golem_mite',
            lane: 'center',
            count: 2,
            intervalSec: 1.4,
            statMultiplier: 0.94,
          },
          {
            defId: 'dwarf_crossbow',
            lane: 'both',
            count: 3,
            intervalSec: 1.5,
            statMultiplier: 0.94,
          },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 340,
      transcendentCrystals: 10,
      xp: 165,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 64,
      xp: 36,
    },
  },
  {
    id: 'crystal_cavern_4',
    chapterId: 'crystal_cavern',
    order: 4,
    title: '4. Tholkrim, Roi des Nains',
    description:
      'Affrontez Tholkrim, Roi des Nains (2 phases) ! Esquivez sa baliste destructrice visant vos troupes reculées, encaissez son marteau massif et survivez à sa rage à 50 % PV.',
    kind: 'boss_raid',
    arenaId: 'crystal_cavern',
    timeLimitSec: 120,
    recommendedLevel: 11,
    enemyPreviewIds: [
      'dwarf_king',
      'dwarf_warrior',
      'dwarf_crossbow',
      'dwarf_berserker',
    ],
    boss: {
      defId: 'dwarf_king',
      name: 'Tholkrim, Roi des Nains',
      statMultiplier: 0.78,
      baseSlamIntervalSec: 8.8,
      baseSlamDamage: 150,
      rangedAttackKind: 'boss_ballista',
      ballistaIntervalSec: 5.4,
      ballistaEnragedIntervalSec: 4.4,
      ballistaVolleyCount: 1,
      ballistaEnragedVolleyCount: 2,
      ballistaDamageRatio: 0.48,
      ballistaSplashRadius: 36,
      enragedMinionPool: ['dwarf_warrior', 'dwarf_crossbow', 'dwarf_berserker'],
      enragedMinionIntervalSec: 5.0,
      enragedMinionCount: 1,
      enragedScatterAcrossMap: true,
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.5,
          bannerTitle: 'RAGE DU ROI THOLKRIM !',
          slamIntervalSec: 6.5,
          slamDamage: 195,
          slamCount: 1,
          damageMultiplier: 1.24,
          attackSpeedMultiplier: 1.25,
          scatterAcrossMap: true,
          spawns: [
            { defId: 'dwarf_warrior', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.92 },
            { defId: 'dwarf_crossbow', lane: 'both', count: 1, intervalSec: 0.8, statMultiplier: 0.92 },
            { defId: 'dwarf_berserker', lane: 'both', count: 2, intervalSec: 0.7, statMultiplier: 0.92 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 460,
      transcendentCrystals: 14,
      xp: 220,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 80,
      xp: 45,
    },
  },
  {
    id: 'crystal_cavern_5',
    chapterId: 'crystal_cavern',
    order: 5,
    title: '5. Siège de la Citadelle des Golems',
    description:
      'Assiégez et détruisez la Citadelle des Golems en moins de 2 min 30 malgré ses colosses de cristal et leurs éclats qui défendent la forteresse !',
    kind: 'base_assault',
    arenaId: 'crystal_cavern',
    timeLimitSec: 150,
    recommendedLevel: 12,
    enemyPreviewIds: ['crystal_golem', 'crystal_golem_mite'],
    baseAssault: {
      baseName: 'Citadelle des Golems',
      baseMaxHp: 6700,
      baseDamage: 120,
      baseRange: 235,
      baseAttackInterval: 1.0,
      initialSpawnDelaySec: 4.0,
      spawnIntervalSec: 14.2,
      garrisonCycle: [
        {
          spawns: [
            {
              defId: 'crystal_golem_mite',
              lane: 'both',
              count: 2,
              intervalSec: 1.3,
              statMultiplier: 0.88,
            },
          ],
        },
        {
          spawns: [
            {
              defId: 'crystal_golem',
              lane: 'center',
              count: 1,
              intervalSec: 1.0,
              statMultiplier: 0.89,
            },
            {
              defId: 'crystal_golem_mite',
              lane: 'left',
              count: 1,
              intervalSec: 1.3,
              statMultiplier: 0.89,
            },
          ],
        },
        {
          spawns: [
            {
              defId: 'crystal_golem_mite',
              lane: 'left',
              count: 1,
              intervalSec: 1.3,
              statMultiplier: 0.91,
            },
            {
              defId: 'crystal_golem_mite',
              lane: 'right',
              count: 2,
              intervalSec: 1.3,
              statMultiplier: 0.91,
            },
          ],
        },
        {
          spawns: [
            {
              defId: 'crystal_golem',
              lane: 'left',
              count: 1,
              intervalSec: 1.2,
              statMultiplier: 0.92,
            },
            {
              defId: 'crystal_golem_mite',
              lane: 'right',
              count: 2,
              intervalSec: 1.3,
              statMultiplier: 0.92,
            },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'LA CITADELLE ÉVEILLE SES GOLEMS !',
          spawns: [
            {
              defId: 'crystal_golem',
              lane: 'center',
              count: 1,
              intervalSec: 1.0,
              statMultiplier: 0.92,
            },
            {
              defId: 'crystal_golem_mite',
              lane: 'both',
              count: 3,
              intervalSec: 1.1,
              statMultiplier: 0.92,
            },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'BASTION DE CRISTAL EN ALERTE !',
          spawns: [
            {
              defId: 'crystal_golem',
              lane: 'center',
              count: 1,
              intervalSec: 1.2,
              statMultiplier: 0.94,
            },
            {
              defId: 'crystal_golem_mite',
              lane: 'both',
              count: 3,
              intervalSec: 1.2,
              statMultiplier: 0.94,
            },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 520,
      transcendentCrystals: 16,
      xp: 250,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 88,
      xp: 50,
    },
  },
  {
    id: 'crystal_cavern_6',
    chapterId: 'crystal_cavern',
    order: 6,
    title: '6. Marée de Magma & Cristal',
    description:
      'Défendez votre Donjon contre 5 vagues de Golems de Cristal et de Golems de Magma rouges : lents, explosifs et obsédés par votre tour !',
    kind: 'wave_defense',
    arenaId: 'crystal_cavern',
    timeLimitSec: 0,
    recommendedLevel: 12,
    enemyPreviewIds: ['magma_golem', 'crystal_golem', 'crystal_golem_mite'],
    waves: [
      {
        title: 'Vague 1 · Colosse Incandescent',
        delaySec: 3,
        spawns: [
          { defId: 'magma_golem', lane: 'center', count: 2, intervalSec: 3.0, statMultiplier: 0.94 },
          {
            defId: 'crystal_golem_mite',
            lane: 'both',
            count: 4,
            intervalSec: 1.2,
            statMultiplier: 0.94,
          },
        ],
      },
      {
        title: 'Vague 2 · Pince Explosive',
        delaySec: 21,
        spawns: [
          { defId: 'magma_golem', lane: 'both', count: 3, intervalSec: 2.6, statMultiplier: 0.97 },
          { defId: 'crystal_golem', lane: 'both', count: 2, intervalSec: 2.8, statMultiplier: 0.97 },
          { defId: 'crystal_golem_mite', lane: 'both', count: 2, intervalSec: 1.4, statMultiplier: 0.97 },
        ],
      },
      {
        title: 'Vague 3 · Charge de Magma',
        delaySec: 43,
        spawns: [
          {
            defId: 'magma_golem',
            lane: 'both',
            count: 4,
            intervalSec: 2.4,
            statMultiplier: 1.0,
          },
          {
            defId: 'crystal_golem',
            lane: 'both',
            count: 2,
            intervalSec: 2.8,
            statMultiplier: 1.0,
          },
          {
            defId: 'crystal_golem_mite',
            lane: 'both',
            count: 3,
            intervalSec: 1.3,
            statMultiplier: 1.0,
          },
        ],
      },
      {
        title: 'Vague 4 · Cataclysme des Golems',
        delaySec: 66,
        spawns: [
          {
            defId: 'magma_golem',
            lane: 'both',
            count: 4,
            intervalSec: 2.2,
            statMultiplier: 1.04,
          },
          {
            defId: 'crystal_golem',
            lane: 'both',
            count: 3,
            intervalSec: 2.8,
            statMultiplier: 1.04,
          },
          {
            defId: 'crystal_golem_mite',
            lane: 'center',
            count: 4,
            intervalSec: 1.2,
            statMultiplier: 1.04,
          },
        ],
      },
      {
        title: 'Vague 5 · Fureur Tellurique',
        delaySec: 90,
        spawns: [
          {
            defId: 'magma_golem',
            lane: 'both',
            count: 5,
            intervalSec: 2.0,
            statMultiplier: 1.08,
          },
          {
            defId: 'crystal_golem',
            lane: 'both',
            count: 4,
            intervalSec: 2.6,
            statMultiplier: 1.08,
          },
          {
            defId: 'crystal_golem_mite',
            lane: 'both',
            count: 5,
            intervalSec: 1.1,
            statMultiplier: 1.08,
          },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 600,
      transcendentCrystals: 18,
      xp: 290,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 96,
      xp: 55,
    },
  },
  {
    id: 'crystal_cavern_7',
    chapterId: 'crystal_cavern',
    order: 7,
    title: '7. Rockaror, Titan de Cristal',
    description:
      'Affrontez Rockaror (2 phases) ! Encaissez sa pluie de roches régulière, brisez les éclats de golem qu’il perd tous les 10 % PV (puis tous les 5 % sous 30 % PV) et terrassez-le en moins de 3 minutes.',
    kind: 'boss_raid',
    arenaId: 'crystal_cavern',
    timeLimitSec: 180,
    recommendedLevel: 13,
    enemyPreviewIds: ['rockaror', 'crystal_golem_mite'],
    boss: {
      defId: 'rockaror',
      name: 'Rockaror, Titan de Cristal',
      statMultiplier: 0.74,
      rangedAttackKind: 'none',
      slamHazardKind: 'rock_rain',
      slamRadius: 50,
      slamTelegraphSec: 1.6,
      slamHitsAir: true,
      slamTargetsAllMap: true,
      baseSlamIntervalSec: 4.5,
      baseSlamDamage: 145,
      baseSlamCount: 3,
      enragedMinionCount: 0,
      hpDropSpawn: {
        defId: 'crystal_golem_mite',
        phase1StepRatio: 0.1,
        phase2StepRatio: 0.05,
        phase1Count: 2,
        phase2Count: 1,
        statMultiplier: 0.62,
      },
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.3,
          bannerTitle: 'PHASE 2 · ÉBOULEMENT DE ROCKAROR !',
          slamIntervalSec: 3.2,
          slamDamage: 185,
          slamCount: 5,
          damageMultiplier: 1.35,
          attackSpeedMultiplier: 1.25,
          spawns: [],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 850,
      transcendentCrystals: 28,
      xp: 420,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 120,
      xp: 68,
    },
  },
  {
    id: 'desert_ruins_1',
    chapterId: 'desert_ruins',
    order: 1,
    title: '1. Tempête des Sables',
    description:
      'Mode Survie (1 min 30) : tenez bon face aux nuées de scarabées, scorpions venimeux et momies tout en évitant les tourbillons de sable qui ralentissent vos troupes.',
    kind: 'survival',
    arenaId: 'desert_ruins',
    timeLimitSec: 90,
    recommendedLevel: 14,
    enemyPreviewIds: ['sand_scarab', 'dune_scorpion', 'sand_mummy'],
    hazards: [
      {
        id: 'desert_sandstorm_1',
        kind: 'sandstorm',
        shape: 'circle',
        initialDelay: 6,
        interval: 10,
        intervalMin: 6.5,
        rampDuration: 75,
        telegraphDuration: 1.6,
        activeDuration: 4.5,
        radius: 76,
        impactDamage: 28,
        dps: 10,
        tickInterval: 0.5,
        slowFactor: 0.55,
        slowDuration: 0.7,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    survival: {
      phases: [
        {
          startSec: 0,
          bannerTitle: 'SURVIE · AVANT-GARDE DES DUNES !',
          spawnIntervalSec: 7.5,
          spawns: [
            { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.65, statMultiplier: 0.9 },
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.9 },
          ],
        },
        {
          startSec: 22,
          bannerTitle: 'ESSAIM & VENIN DU DÉSERT !',
          spawnIntervalSec: 7.0,
          spawns: [
            { defId: 'sand_scarab', lane: 'center', count: 5, intervalSec: 0.6, statMultiplier: 0.94 },
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.3, statMultiplier: 0.94 },
          ],
        },
        {
          startSec: 45,
          bannerTitle: 'LES MOMIES S’ÉVEILLENT !',
          spawnIntervalSec: 8.5,
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.98 },
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.98 },
            { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.6, statMultiplier: 0.98 },
          ],
        },
        {
          startSec: 68,
          bannerTitle: 'TEMPÊTE FINALE · TENEZ BON !',
          spawnIntervalSec: 6.5,
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 1.02 },
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.1, statMultiplier: 1.02 },
            { defId: 'sand_scarab', lane: 'center', count: 6, intervalSec: 0.55, statMultiplier: 1.02 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 920,
      transcendentCrystals: 30,
      xp: 450,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 130,
      xp: 72,
    },
  },
  {
    id: 'desert_ruins_2',
    chapterId: 'desert_ruins',
    order: 2,
    title: '2. Les Obélisques Maudits',
    description:
      'Double Relique (2 min 30) : détruisez les deux Obélisques Maudits qui défendent les flancs du désert. Lorsque le premier tombe, le second entre en fureur !',
    kind: 'double_relic',
    arenaId: 'desert_ruins',
    timeLimitSec: 150,
    recommendedLevel: 15,
    enemyPreviewIds: ['desert_obelisk', 'sand_mummy', 'dune_scorpion', 'sand_scarab'],
    hazards: [
      {
        id: 'desert_sandstorm_2',
        kind: 'sandstorm',
        shape: 'circle',
        initialDelay: 9,
        interval: 13,
        telegraphDuration: 1.6,
        activeDuration: 4.0,
        radius: 72,
        impactDamage: 30,
        dps: 12,
        tickInterval: 0.5,
        slowFactor: 0.6,
        slowDuration: 0.7,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    doubleRelic: {
      relicName: 'Obélisques Maudits',
      relicDefId: 'desert_obelisk',
      relicStatMultiplier: 0.94,
      leftX: 132,
      rightX: 408,
      y: 170,
      initialSpawnDelaySec: 3.5,
      spawnIntervalSec: 13.2,
      enragedSpawnIntervalSec: 10.0,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.7, statMultiplier: 0.94 },
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.94 },
          ],
        },
        {
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.96 },
          ],
        },
        {
          spawns: [
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.1, statMultiplier: 0.98 },
            { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.65, statMultiplier: 0.98 },
          ],
        },
      ],
      enragedBannerTitle: 'LE DERNIER OBÉLISQUE SE DÉCHAÎNE !',
      enragedBurstSpawns: [
        { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 0.8, statMultiplier: 1.0 },
        { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 0.9, statMultiplier: 1.0 },
        { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.55, statMultiplier: 1.0 },
      ],
    },
    firstClearRewards: {
      royalGold: 1080,
      transcendentCrystals: 36,
      xp: 520,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 150,
      xp: 84,
    },
  },
  {
    id: 'desert_ruins_3',
    chapterId: 'desert_ruins',
    order: 3,
    title: '3. Contre-Attaque du Désert',
    description:
      'Repoussez 5 vagues acharnées de scarabées, scorpions venimeux et momies gardiennes à travers le passage central malgré les tempêtes de sable.',
    kind: 'wave_defense',
    arenaId: 'desert_ruins',
    timeLimitSec: 0,
    recommendedLevel: 16,
    enemyPreviewIds: ['sand_mummy', 'dune_scorpion', 'sand_scarab'],
    hazards: [
      {
        id: 'desert_sandstorm_3',
        kind: 'sandstorm',
        shape: 'circle',
        initialDelay: 10,
        interval: 15,
        telegraphDuration: 1.7,
        activeDuration: 3.8,
        radius: 70,
        impactDamage: 26,
        dps: 10,
        tickInterval: 0.5,
        slowFactor: 0.6,
        slowDuration: 0.7,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Éclaireurs des Dunes',
        delaySec: 3,
        spawns: [
          { defId: 'sand_scarab', lane: 'center', count: 5, intervalSec: 0.65, statMultiplier: 0.96 },
          { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.3, statMultiplier: 0.96 },
        ],
      },
      {
        title: 'Vague 2 · Venin & Bandages',
        delaySec: 22,
        spawns: [
          { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.98 },
          { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.98 },
          { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.6, statMultiplier: 0.98 },
        ],
      },
      {
        title: 'Vague 3 · Double Tombeau',
        delaySec: 45,
        spawns: [
          { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 2.2, statMultiplier: 1.02 },
          { defId: 'dune_scorpion', lane: 'center', count: 3, intervalSec: 1.15, statMultiplier: 1.02 },
        ],
      },
      {
        title: 'Vague 4 · Marée de Chitine',
        delaySec: 70,
        spawns: [
          { defId: 'sand_scarab', lane: 'center', count: 7, intervalSec: 0.5, statMultiplier: 1.05 },
          { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 2.0, statMultiplier: 1.05 },
          { defId: 'dune_scorpion', lane: 'center', count: 3, intervalSec: 1.1, statMultiplier: 1.05 },
        ],
      },
      {
        title: 'Vague 5 · Contre-Attaque Totale',
        delaySec: 96,
        spawns: [
          { defId: 'sand_mummy', lane: 'center', count: 3, intervalSec: 2.0, statMultiplier: 1.08 },
          { defId: 'dune_scorpion', lane: 'center', count: 4, intervalSec: 1.0, statMultiplier: 1.08 },
          { defId: 'sand_scarab', lane: 'center', count: 6, intervalSec: 0.5, statMultiplier: 1.08 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 1240,
      transcendentCrystals: 42,
      xp: 600,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 168,
      xp: 94,
    },
  },
  {
    id: 'desert_ruins_4',
    chapterId: 'desert_ruins',
    order: 4,
    title: '4. Shailud, le Ver des Sables',
    description:
      'Arène libre sans pont ni tour (3 min) : déployez vos troupes partout ! Traquez les anneaux de Shailud qui affleurent le sable, esquivez ses embuscades mortelles et frappez quand il émerge. Sous 40 % PV, il accélère ses attaques !',
    kind: 'boss_raid',
    arenaId: 'shailud_dunes',
    timeLimitSec: 180,
    recommendedLevel: 17,
    enemyPreviewIds: ['shailud'],
    boss: {
      defId: 'shailud',
      name: 'Shailud, le Ver des Sables',
      statMultiplier: 0.82,
      bossBehavior: 'sandworm',
      rangedAttackKind: 'none',
      baseSlamIntervalSec: 999,
      baseSlamDamage: 0,
      enragedMinionCount: 0,
      phases: [],
      sandworm: {
        enrageHpRatio: 0.4,
        strikeRadius: 76,
        burrowSpeed: 125,
        enragedBurrowSpeed: 170,
        ambushCooldownSec: 4.1,
        enragedAmbushCooldownSec: 2.3,
        telegraphSec: 1.25,
        enragedTelegraphSec: 0.85,
        eruptSec: 0.55,
        enragedEruptSec: 0.45,
        vulnerableSec: 2.2,
        enragedVulnerableSec: 1.6,
        submergeSec: 0.85,
        enragedSubmergeSec: 0.6,
        segmentIntervalSec: 2.5,
        enragedSegmentIntervalSec: 1.8,
        segmentDurationSec: 2.5,
        enragedSegmentDurationSec: 1.95,
        maxExposedSegments: 2,
      },
    },
    firstClearRewards: {
      royalGold: 1500,
      transcendentCrystals: 55,
      xp: 750,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 195,
      xp: 110,
    },
  },
  {
    id: 'desert_ruins_5',
    chapterId: 'desert_ruins',
    order: 5,
    title: '5. Embuscade des Vipères',
    description:
      'Des Vipères des Dunes ultra-rapides et des Vautours aériens surgissent au cœur de tornades de sable mouvantes qui aspirent vos troupes.',
    kind: 'wave_defense',
    arenaId: 'desert_ruins',
    timeLimitSec: 0,
    recommendedLevel: 18,
    enemyPreviewIds: ['dune_viper', 'sand_vulture', 'dune_scorpion', 'sand_mummy', 'sand_scarab'],
    hazards: [
      {
        id: 'desert_tornado_5',
        kind: 'sand_tornado',
        shape: 'circle',
        initialDelay: 7,
        interval: 12,
        telegraphDuration: 1.5,
        activeDuration: 5.5,
        radius: 68,
        moveSpeed: 38,
        pullSpeed: 56,
        impactDamage: 42,
        dps: 22,
        tickInterval: 0.5,
        slowFactor: 0.62,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Crocs dans le Sable',
        delaySec: 3,
        spawns: [
          { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.85, statMultiplier: 0.8 },
          { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.75, statMultiplier: 0.8 },
        ],
      },
      {
        title: 'Vague 2 · Ombres Ailées',
        delaySec: 22,
        spawns: [
          { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.4, statMultiplier: 0.84 },
          { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.75, statMultiplier: 0.84 },
          { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.3, statMultiplier: 0.84 },
        ],
      },
      {
        title: 'Vague 3 · Garde du Tombeau',
        delaySec: 44,
        spawns: [
          { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 2.0, statMultiplier: 0.88 },
          { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.3, statMultiplier: 0.88 },
          { defId: 'dune_viper', lane: 'center', count: 4, intervalSec: 0.7, statMultiplier: 0.88 },
        ],
      },
      {
        title: 'Vague 4 · Tourbillon Venimeux',
        delaySec: 68,
        spawns: [
          { defId: 'dune_viper', lane: 'center', count: 4, intervalSec: 0.65, statMultiplier: 0.91 },
          { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.91 },
          { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.91 },
        ],
      },
      {
        title: 'Vague 5 · Assaut des Dunes',
        delaySec: 94,
        spawns: [
          { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 2.0, statMultiplier: 0.94 },
          { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.94 },
          { defId: 'dune_viper', lane: 'center', count: 5, intervalSec: 0.6, statMultiplier: 0.94 },
          { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.6, statMultiplier: 0.94 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 1720,
      transcendentCrystals: 62,
      xp: 860,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 215,
      xp: 120,
    },
  },
  {
    id: 'desert_ruins_6',
    chapterId: 'desert_ruins',
    order: 6,
    title: '6. La Tempête Hurlante',
    description:
      'Mode Survie (2 min) : affrontez la tempête de sable ! Des bourrasques balaient le passage et repoussent vos troupes tandis que tornades et monstres convergent.',
    kind: 'survival',
    arenaId: 'desert_ruins',
    timeLimitSec: 120,
    recommendedLevel: 19,
    enemyPreviewIds: ['dune_viper', 'sand_vulture', 'sand_mummy', 'dune_scorpion', 'sand_scarab'],
    hazards: [
      {
        id: 'desert_gust_6',
        kind: 'sand_gust',
        shape: 'band',
        initialDelay: 12,
        interval: 21,
        telegraphDuration: 1.9,
        activeDuration: 0.75,
        bandWidth: 500,
        bandHeight: 200,
        bandSideXs: [270],
        impactDamage: 38,
        dps: 14,
        tickInterval: 0.4,
        slowFactor: 0.52,
        slowDuration: 1.4,
        knockbackY: 58,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
      {
        id: 'desert_tornado_6',
        kind: 'sand_tornado',
        shape: 'circle',
        initialDelay: 6,
        interval: 12.5,
        intervalMin: 8.5,
        rampDuration: 100,
        telegraphDuration: 1.5,
        activeDuration: 5.5,
        radius: 70,
        moveSpeed: 44,
        pullSpeed: 60,
        impactDamage: 46,
        dps: 24,
        tickInterval: 0.5,
        slowFactor: 0.58,
        slowDuration: 0.65,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    survival: {
      phases: [
        {
          startSec: 0,
          bannerTitle: 'SURVIE · PREMIÈRES BOURRASQUES !',
          spawnIntervalSec: 9.2,
          spawns: [
            { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.7, statMultiplier: 0.8 },
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.85, statMultiplier: 0.8 },
          ],
        },
        {
          startSec: 30,
          bannerTitle: 'VOL DE VAUTOURS & VIPÈRES !',
          spawnIntervalSec: 9.0,
          spawns: [
            { defId: 'sand_vulture', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.84 },
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.75, statMultiplier: 0.84 },
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.84 },
          ],
        },
        {
          startSec: 60,
          bannerTitle: 'LES MOMIES SORTENT DU SABLE !',
          spawnIntervalSec: 9.5,
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.88 },
            { defId: 'sand_vulture', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.88 },
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.88 },
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.7, statMultiplier: 0.88 },
          ],
        },
        {
          startSec: 90,
          bannerTitle: 'OURAGAN FINAL · TENEZ LA LIGNE !',
          spawnIntervalSec: 8.5,
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.8, statMultiplier: 0.92 },
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.92 },
            { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.65, statMultiplier: 0.92 },
            { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.6, statMultiplier: 0.92 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 1980,
      transcendentCrystals: 70,
      xp: 980,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 240,
      xp: 135,
    },
  },
  {
    id: 'desert_ruins_7',
    chapterId: 'desert_ruins',
    order: 7,
    title: '7. Avant-Poste du Pharaon',
    description:
      'Siège (2 min 40) : percez la Citadelle des Sables avant le grand assaut final ! Esquivez les tornades et brisez sa garnison de vipères, vautours, scorpions et momies.',
    kind: 'base_assault',
    arenaId: 'desert_ruins',
    timeLimitSec: 160,
    recommendedLevel: 20,
    enemyPreviewIds: ['sand_mummy', 'sand_vulture', 'dune_viper', 'dune_scorpion', 'sand_scarab'],
    hazards: [
      {
        id: 'desert_tornado_7',
        kind: 'sand_tornado',
        shape: 'circle',
        initialDelay: 8,
        interval: 14,
        telegraphDuration: 1.5,
        activeDuration: 5.0,
        radius: 68,
        moveSpeed: 40,
        pullSpeed: 54,
        impactDamage: 40,
        dps: 20,
        tickInterval: 0.5,
        slowFactor: 0.62,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
      {
        id: 'desert_sandstorm_7',
        kind: 'sandstorm',
        shape: 'circle',
        initialDelay: 14,
        interval: 16,
        telegraphDuration: 1.6,
        activeDuration: 4.0,
        radius: 72,
        impactDamage: 28,
        dps: 12,
        tickInterval: 0.5,
        slowFactor: 0.6,
        slowDuration: 0.7,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    baseAssault: {
      baseName: 'Citadelle des Sables',
      baseMaxHp: 9400,
      baseDamage: 145,
      baseRange: 245,
      baseAttackInterval: 0.92,
      initialSpawnDelaySec: 3.5,
      spawnIntervalSec: 12.2,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.55, statMultiplier: 0.98 },
            { defId: 'sand_vulture', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.98 },
          ],
        },
        {
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 1.0 },
            { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.5, statMultiplier: 1.0 },
          ],
        },
        {
          spawns: [
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.1, statMultiplier: 1.02 },
            { defId: 'sand_vulture', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 1.02 },
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.55, statMultiplier: 1.02 },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'RENFORTS DE LA CITADELLE !',
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 1.4, statMultiplier: 1.04 },
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.0, statMultiplier: 1.04 },
            { defId: 'dune_viper', lane: 'center', count: 4, intervalSec: 0.5, statMultiplier: 1.04 },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'DERNIÈRE GARDE DU PHARAON !',
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 1.3, statMultiplier: 1.08 },
            { defId: 'dune_scorpion', lane: 'center', count: 3, intervalSec: 0.95, statMultiplier: 1.08 },
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 0.95, statMultiplier: 1.08 },
            { defId: 'sand_scarab', lane: 'center', count: 5, intervalSec: 0.45, statMultiplier: 1.08 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 2300,
      transcendentCrystals: 82,
      xp: 1150,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 270,
      xp: 152,
    },
  },
  {
    id: 'desert_ruins_8',
    chapterId: 'desert_ruins',
    order: 8,
    title: '8. Siège de la Grande Pyramide',
    description:
      'Assaut Final (3 min · Difficile) : la Grande Pyramide est protégée par un Sceau Solaire ! Détruisez d’abord les deux Obélisques Maudits qui la protègent, puis abattez la Pyramide face à toute la légion du désert et ses tempêtes.',
    kind: 'base_assault',
    arenaId: 'desert_ruins',
    timeLimitSec: 180,
    recommendedLevel: 22,
    enemyPreviewIds: [
      'desert_obelisk',
      'sand_mummy',
      'sand_vulture',
      'dune_viper',
      'dune_scorpion',
      'sand_scarab',
    ],
    hazards: [
      {
        id: 'desert_tornado_8',
        kind: 'sand_tornado',
        shape: 'circle',
        initialDelay: 7,
        interval: 14,
        intervalMin: 9.5,
        rampDuration: 140,
        telegraphDuration: 1.5,
        activeDuration: 5.5,
        radius: 70,
        moveSpeed: 46,
        pullSpeed: 62,
        impactDamage: 48,
        dps: 24,
        tickInterval: 0.5,
        slowFactor: 0.58,
        slowDuration: 0.65,
        targetLayer: 'all',
        affectsTeam: 0,
      },
      {
        id: 'desert_gust_8',
        kind: 'sand_gust',
        shape: 'band',
        initialDelay: 15,
        interval: 22,
        telegraphDuration: 1.9,
        activeDuration: 0.75,
        bandWidth: 500,
        bandHeight: 200,
        bandSideXs: [270],
        impactDamage: 42,
        dps: 14,
        tickInterval: 0.4,
        slowFactor: 0.54,
        slowDuration: 1.3,
        knockbackY: 56,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    baseAssault: {
      baseName: 'Grande Pyramide',
      baseMaxHp: 7800,
      baseDamage: 155,
      baseRange: 255,
      baseAttackInterval: 0.9,
      initialSpawnDelaySec: 3.5,
      spawnIntervalSec: 14.0,
      guardRelics: {
        relicDefId: 'desert_obelisk',
        relicStatMultiplier: 0.58,
        leftX: 128,
        rightX: 412,
        y: 225,
        shieldBrokenBannerTitle: 'SCEAU BRISÉ · ASSAUT SUR LA GRANDE PYRAMIDE !',
        shieldBrokenBurstSpawns: [
          { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.94 },
          { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.55, statMultiplier: 0.94 },
          { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.1, statMultiplier: 0.94 },
          { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.1, statMultiplier: 0.94 },
        ],
      },
      garrisonCycle: [
        {
          spawns: [
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.6, statMultiplier: 0.9 },
            { defId: 'sand_scarab', lane: 'center', count: 3, intervalSec: 0.6, statMultiplier: 0.9 },
          ],
        },
        {
          spawns: [
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.92 },
            { defId: 'dune_scorpion', lane: 'center', count: 1, intervalSec: 1.1, statMultiplier: 0.92 },
          ],
        },
        {
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.1, statMultiplier: 0.94 },
            { defId: 'dune_viper', lane: 'center', count: 2, intervalSec: 0.6, statMultiplier: 0.94 },
            { defId: 'sand_vulture', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.94 },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'LA PYRAMIDE DÉCHAÎNE SES LÉGIONS !',
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 1, intervalSec: 1.4, statMultiplier: 0.96 },
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.1, statMultiplier: 0.96 },
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.1, statMultiplier: 0.96 },
            { defId: 'dune_viper', lane: 'center', count: 3, intervalSec: 0.55, statMultiplier: 0.96 },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'FUREUR ÉTERNELLE DE LA PYRAMIDE !',
          spawns: [
            { defId: 'sand_mummy', lane: 'center', count: 2, intervalSec: 1.3, statMultiplier: 1.0 },
            { defId: 'sand_vulture', lane: 'center', count: 2, intervalSec: 1.0, statMultiplier: 1.0 },
            { defId: 'dune_viper', lane: 'center', count: 4, intervalSec: 0.5, statMultiplier: 1.0 },
            { defId: 'dune_scorpion', lane: 'center', count: 2, intervalSec: 1.0, statMultiplier: 1.0 },
            { defId: 'sand_scarab', lane: 'center', count: 4, intervalSec: 0.5, statMultiplier: 1.0 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 3200,
      transcendentCrystals: 110,
      xp: 1600,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 320,
      xp: 185,
    },
  },
  {
    id: 'abyss_archipelago_1',
    chapterId: 'abyss_archipelago',
    order: 1,
    title: '1. Pluie de Boulets',
    description:
      'Défendez vos pontons contre les Corsaires Squelettes, Canonniers de zone et Raies aériennes pendant qu’un galion bombarde l’arène — ses boulets blessent aussi les ennemis !',
    kind: 'wave_defense',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 0,
    recommendedLevel: 14,
    enemyPreviewIds: ['skeleton_corsair', 'pirate_cannoneer', 'abyss_ray'],
    hazards: [
      {
        id: 'abyss_cannon_barrage_1',
        kind: 'cannon_barrage',
        shape: 'circle',
        initialDelay: 6.5,
        interval: 9.0,
        intervalMin: 6.5,
        rampDuration: 75,
        telegraphDuration: 1.85,
        activeDuration: 0.4,
        radius: 62,
        impactDamage: 145,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.8,
        slowDuration: 0.5,
        targetLayer: 'all',
        affectsTeam: 'all',
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Abordage Squelette',
        delaySec: 3,
        spawns: [
          { defId: 'skeleton_corsair', lane: 'both', count: 3, intervalSec: 1.3, statMultiplier: 0.76 },
          { defId: 'abyss_ray', lane: 'right', count: 1, intervalSec: 1.5, statMultiplier: 0.76 },
        ],
      },
      {
        title: 'Vague 2 · Salve des Canonniers',
        delaySec: 23,
        spawns: [
          { defId: 'skeleton_corsair', lane: 'both', count: 3, intervalSec: 1.2, statMultiplier: 0.8 },
          { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.8, statMultiplier: 0.8 },
          { defId: 'abyss_ray', lane: 'left', count: 1, intervalSec: 1.5, statMultiplier: 0.8 },
        ],
      },
      {
        title: 'Vague 3 · Escadrille des Abysses',
        delaySec: 46,
        spawns: [
          { defId: 'abyss_ray', lane: 'both', count: 3, intervalSec: 1.4, statMultiplier: 0.84 },
          { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.7, statMultiplier: 0.84 },
          { defId: 'skeleton_corsair', lane: 'both', count: 4, intervalSec: 1.1, statMultiplier: 0.84 },
        ],
      },
      {
        title: 'Vague 4 · Assaut du Chenal',
        delaySec: 70,
        spawns: [
          { defId: 'skeleton_corsair', lane: 'both', count: 5, intervalSec: 1.0, statMultiplier: 0.88 },
          { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.6, statMultiplier: 0.88 },
          { defId: 'abyss_ray', lane: 'both', count: 3, intervalSec: 1.3, statMultiplier: 0.88 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 920,
      transcendentCrystals: 30,
      xp: 450,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 130,
      xp: 72,
    },
  },
  {
    id: 'abyss_archipelago_2',
    chapterId: 'abyss_archipelago',
    order: 2,
    title: '2. La Proue du Galion Noir',
    description:
      'Assiégez le Galion Noir en moins de 2 min 30 ! Survivez aux vagues de marée qui repoussent vos troupes au sol et percez la défense aérienne des Raies des Abysses.',
    kind: 'base_assault',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 150,
    recommendedLevel: 15,
    enemyPreviewIds: ['skeleton_corsair', 'pirate_cannoneer', 'abyss_ray'],
    hazards: [
      {
        id: 'abyss_tidal_wave_2',
        kind: 'tidal_wave',
        shape: 'band',
        initialDelay: 18,
        interval: 25,
        telegraphDuration: 2.0,
        activeDuration: 0.65,
        bandWidth: 500,
        bandHeight: 170,
        bandSideXs: [270],
        impactDamage: 50,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.72,
        slowDuration: 1.0,
        knockbackY: 70,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    baseAssault: {
      baseName: 'Galion Noir',
      baseMaxHp: 7800,
      baseDamage: 120,
      baseRange: 235,
      baseAttackInterval: 0.95,
      initialSpawnDelaySec: 4.0,
      spawnIntervalSec: 13.2,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'skeleton_corsair', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.88 },
            { defId: 'abyss_ray', lane: 'left', count: 1, intervalSec: 1.4, statMultiplier: 0.88 },
          ],
        },
        {
          spawns: [
            { defId: 'pirate_cannoneer', lane: 'right', count: 1, intervalSec: 1.4, statMultiplier: 0.9 },
            { defId: 'skeleton_corsair', lane: 'left', count: 2, intervalSec: 1.1, statMultiplier: 0.9 },
          ],
        },
        {
          spawns: [
            { defId: 'abyss_ray', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.92 },
            { defId: 'pirate_cannoneer', lane: 'left', count: 1, intervalSec: 1.4, statMultiplier: 0.92 },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'LE GALION NOIR SONNE LE BRANLE-BAS !',
          spawns: [
            { defId: 'skeleton_corsair', lane: 'both', count: 3, intervalSec: 1.0, statMultiplier: 0.92 },
            { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.92 },
            { defId: 'abyss_ray', lane: 'center', count: 2, intervalSec: 1.2, statMultiplier: 0.92 },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'DERNIÈRE BORDÉE DU GALION NOIR !',
          spawns: [
            { defId: 'skeleton_corsair', lane: 'both', count: 3, intervalSec: 0.9, statMultiplier: 0.96 },
            { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.96 },
            { defId: 'abyss_ray', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.96 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 1080,
      transcendentCrystals: 36,
      xp: 520,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 150,
      xp: 84,
    },
  },
  {
    id: 'abyss_archipelago_3',
    chapterId: 'abyss_archipelago',
    order: 3,
    title: '3. Le Chant des Sirènes',
    description:
      'Les Sirènes soignent leurs alliés et ralentissent vos troupes derrière la carapace des Crabes Cuirassés. Méfiez-vous du tourbillon qui aspire vos unités !',
    kind: 'wave_defense',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 0,
    recommendedLevel: 16,
    enemyPreviewIds: ['abyss_siren', 'armored_crab', 'skeleton_corsair', 'abyss_ray'],
    hazards: [
      {
        id: 'abyss_whirlpool_3',
        kind: 'whirlpool',
        shape: 'circle',
        initialDelay: 9,
        interval: 15,
        telegraphDuration: 1.7,
        activeDuration: 4.5,
        radius: 82,
        impactDamage: 20,
        dps: 22,
        tickInterval: 0.5,
        pullSpeed: 68,
        slowFactor: 0.65,
        slowDuration: 0.5,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Écume & Chants',
        delaySec: 3,
        spawns: [
          { defId: 'armored_crab', lane: 'left', count: 1, intervalSec: 1.5, statMultiplier: 0.94 },
          { defId: 'abyss_siren', lane: 'left', count: 1, intervalSec: 1.4, statMultiplier: 0.94 },
          { defId: 'skeleton_corsair', lane: 'right', count: 3, intervalSec: 1.0, statMultiplier: 0.94 },
        ],
      },
      {
        title: 'Vague 2 · Pince de Corail',
        delaySec: 23,
        spawns: [
          { defId: 'armored_crab', lane: 'both', count: 2, intervalSec: 2.1, statMultiplier: 0.97 },
          { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 1.7, statMultiplier: 0.97 },
          { defId: 'abyss_ray', lane: 'right', count: 2, intervalSec: 1.4, statMultiplier: 0.97 },
        ],
      },
      {
        title: 'Vague 3 · Chœur des Profondeurs',
        delaySec: 47,
        spawns: [
          { defId: 'armored_crab', lane: 'both', count: 2, intervalSec: 2.0, statMultiplier: 1.01 },
          { defId: 'abyss_siren', lane: 'both', count: 3, intervalSec: 1.5, statMultiplier: 1.01 },
          { defId: 'skeleton_corsair', lane: 'both', count: 4, intervalSec: 0.95, statMultiplier: 1.01 },
        ],
      },
      {
        title: 'Vague 4 · Marée Chantante',
        delaySec: 72,
        spawns: [
          { defId: 'armored_crab', lane: 'both', count: 3, intervalSec: 1.85, statMultiplier: 1.05 },
          { defId: 'abyss_siren', lane: 'both', count: 3, intervalSec: 1.35, statMultiplier: 1.05 },
          { defId: 'abyss_ray', lane: 'both', count: 3, intervalSec: 1.2, statMultiplier: 1.05 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 1220,
      transcendentCrystals: 40,
      xp: 590,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 165,
      xp: 92,
    },
  },
  {
    id: 'abyss_archipelago_4',
    chapterId: 'abyss_archipelago',
    order: 4,
    title: '4. Marée d’Épaves',
    description:
      'Survie (1 min 45) : résistez aux Méduses Électriques qui explosent à leur mort et aux Harponneurs venimeux tandis que geysers et vagues de marée balayent les pontons.',
    kind: 'survival',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 105,
    recommendedLevel: 17,
    enemyPreviewIds: ['electric_jellyfish', 'abyss_harpooner', 'skeleton_corsair', 'pirate_cannoneer'],
    hazards: [
      {
        id: 'abyss_tidal_wave_4',
        kind: 'tidal_wave',
        shape: 'band',
        initialDelay: 20,
        interval: 32,
        telegraphDuration: 2.0,
        activeDuration: 0.65,
        bandWidth: 500,
        bandHeight: 165,
        bandSideXs: [270],
        impactDamage: 35,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.78,
        slowDuration: 0.8,
        knockbackY: 55,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
      {
        id: 'abyss_geyser_4',
        kind: 'abyss_geyser',
        shape: 'circle',
        initialDelay: 10,
        interval: 15.0,
        intervalMin: 11.0,
        rampDuration: 90,
        telegraphDuration: 1.7,
        activeDuration: 0.45,
        radius: 58,
        impactDamage: 65,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.8,
        slowDuration: 0.7,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    survival: {
      phases: [
        {
          startSec: 0,
          bannerTitle: 'SURVIE · MÉDUSES & HARPONS !',
          spawnIntervalSec: 10.2,
          spawns: [
            { defId: 'skeleton_corsair', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.70 },
            { defId: 'electric_jellyfish', lane: 'left', count: 2, intervalSec: 1.2, statMultiplier: 0.70 },
          ],
        },
        {
          startSec: 25,
          bannerTitle: 'SALVES EMPOISONNÉES !',
          spawnIntervalSec: 9.8,
          spawns: [
            { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.74 },
            { defId: 'electric_jellyfish', lane: 'right', count: 2, intervalSec: 1.2, statMultiplier: 0.74 },
          ],
        },
        {
          startSec: 52,
          bannerTitle: 'BOMBARDEMENT D’ÉPAVES !',
          spawnIntervalSec: 9.8,
          spawns: [
            { defId: 'armored_crab', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 0.77 },
            { defId: 'pirate_cannoneer', lane: 'right', count: 1, intervalSec: 1.3, statMultiplier: 0.77 },
            { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.77 },
          ],
        },
        {
          startSec: 78,
          bannerTitle: 'SURCHARGE DES ABYSSES !',
          spawnIntervalSec: 9.0,
          spawns: [
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.80 },
            { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.80 },
            { defId: 'pirate_cannoneer', lane: 'both', count: 1, intervalSec: 1.3, statMultiplier: 0.80 },
            { defId: 'abyss_siren', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.80 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 1360,
      transcendentCrystals: 44,
      xp: 660,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 180,
      xp: 100,
    },
  },
  {
    id: 'abyss_archipelago_5',
    chapterId: 'abyss_archipelago',
    order: 5,
    title: '5. Les Phares Maudits',
    description:
      'Double Relique (2 min 30) : abattez les deux Phares Abyssaux qui foudroient jusqu’à deux cibles à la fois. Détruire le premier déchaîne la garde du second !',
    kind: 'double_relic',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 150,
    recommendedLevel: 18,
    enemyPreviewIds: ['abyss_lighthouse', 'armored_crab', 'abyss_siren', 'electric_jellyfish', 'abyss_harpooner'],
    hazards: [
      {
        id: 'abyss_whirlpool_5',
        kind: 'whirlpool',
        shape: 'circle',
        initialDelay: 12,
        interval: 18,
        telegraphDuration: 1.8,
        activeDuration: 4.0,
        radius: 78,
        impactDamage: 18,
        dps: 18,
        tickInterval: 0.5,
        pullSpeed: 64,
        slowFactor: 0.68,
        slowDuration: 0.5,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    doubleRelic: {
      relicName: 'Phares Abyssaux',
      relicDefId: 'abyss_lighthouse',
      relicStatMultiplier: 0.76,
      leftX: 126,
      rightX: 414,
      y: 175,
      initialSpawnDelaySec: 4.5,
      spawnIntervalSec: 16.0,
      enragedSpawnIntervalSec: 12.5,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'skeleton_corsair', lane: 'both', count: 2, intervalSec: 1.0, statMultiplier: 0.78 },
            { defId: 'abyss_harpooner', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.78 },
          ],
        },
        {
          spawns: [
            { defId: 'armored_crab', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.82 },
            { defId: 'abyss_siren', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.82 },
          ],
        },
        {
          spawns: [
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.84 },
            { defId: 'abyss_harpooner', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.84 },
          ],
        },
      ],
      enragedBannerTitle: 'LE DERNIER PHARE EMBRASÉ !',
      enragedBurstSpawns: [
        { defId: 'armored_crab', lane: 'center', count: 1, intervalSec: 0.9, statMultiplier: 0.86 },
        { defId: 'abyss_siren', lane: 'center', count: 1, intervalSec: 0.9, statMultiplier: 0.86 },
        { defId: 'electric_jellyfish', lane: 'center', count: 2, intervalSec: 0.8, statMultiplier: 0.86 },
      ],
    },
    firstClearRewards: {
      royalGold: 1520,
      transcendentCrystals: 50,
      xp: 740,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 195,
      xp: 110,
    },
  },
  {
    id: 'abyss_archipelago_6',
    chapterId: 'abyss_archipelago',
    order: 6,
    title: '6. Krakosp, Terreur des Abysses',
    description:
      'Grand Boss (3 min · 3 phases) : tranchez ses tentacules pour briser sa Carapace Abyssale (-25 % dégâts) et lui infliger de lourds contrecoups, tout en esquivant son encre et son maelström !',
    kind: 'boss_raid',
    arenaId: 'kraken_maelstrom',
    timeLimitSec: 180,
    recommendedLevel: 19,
    enemyPreviewIds: ['kraken', 'kraken_tentacle', 'abyss_siren', 'electric_jellyfish'],
    boss: {
      defId: 'kraken',
      name: 'Krakosp, Terreur des Abysses',
      statMultiplier: 1.1,
      bossBehavior: 'kraken',
      rangedAttackKind: 'none',
      baseSlamIntervalSec: 999,
      baseSlamDamage: 0,
      enragedMinionCount: 0,
      kraken: {
        tentacleIntervalSec: 8.8,
        enragedTentacleIntervalSec: 6.0,
        maxTentaclesP1: 2,
        maxTentaclesP2: 3,
        tentacleStatMult: 1.08,
        tentacleSeverDamage: 1950,
        shellDamageReduction: 0.25,
        inkIntervalSec: 10.2,
        inkRadius: 75,
        inkDurationSec: 4.5,
        inkDps: 34,
        whipIntervalSec: 7.8,
        whipDamage: 205,
        whirlpoolIntervalSec: 12.8,
        whirlpoolPullSpeed: 72,
        whirlpoolDps: 30,
      },
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.65,
          bannerTitle: 'KRAKOSP DÉCHAÎNE LE MAELSTRÖM !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 1.02 },
            { defId: 'skeleton_corsair', lane: 'both', count: 3, intervalSec: 0.7, statMultiplier: 1.02 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.3,
          bannerTitle: 'FUREUR DES PROFONDEURS · KRAKOSP !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 1.08 },
            { defId: 'armored_crab', lane: 'center', count: 1, intervalSec: 0.8, statMultiplier: 1.08 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 1850,
      transcendentCrystals: 65,
      xp: 900,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 220,
      xp: 125,
    },
  },
  {
    id: 'abyss_archipelago_7',
    chapterId: 'abyss_archipelago',
    order: 7,
    title: '7. L’Armada Engloutie',
    description:
      'Assiégez le Vaisseau Fantôme en moins de 2 min 40 ! Brisez la ligne du Capitaine Fantôme et de ses corsaires spectraux sous les salves de boulets.',
    kind: 'base_assault',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 160,
    recommendedLevel: 20,
    enemyPreviewIds: ['ghost_captain', 'pirate_cannoneer', 'abyss_siren', 'abyss_ray'],
    hazards: [
      {
        id: 'abyss_cannon_barrage_7',
        kind: 'cannon_barrage',
        shape: 'circle',
        initialDelay: 8,
        interval: 11.5,
        telegraphDuration: 1.85,
        activeDuration: 0.4,
        radius: 62,
        impactDamage: 145,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.8,
        slowDuration: 0.5,
        targetLayer: 'all',
        affectsTeam: 'all',
      },
      {
        id: 'abyss_whirlpool_7',
        kind: 'whirlpool',
        shape: 'circle',
        initialDelay: 14,
        interval: 22,
        telegraphDuration: 1.8,
        activeDuration: 4.0,
        radius: 76,
        impactDamage: 18,
        dps: 22,
        tickInterval: 0.5,
        pullSpeed: 65,
        slowFactor: 0.68,
        slowDuration: 0.5,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    baseAssault: {
      baseName: 'Vaisseau Fantôme',
      baseMaxHp: 8800,
      baseDamage: 138,
      baseRange: 240,
      baseAttackInterval: 0.95,
      initialSpawnDelaySec: 4.0,
      spawnIntervalSec: 14.8,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'ghost_captain', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 0.92 },
            { defId: 'abyss_siren', lane: 'right', count: 1, intervalSec: 1.3, statMultiplier: 0.92 },
          ],
        },
        {
          spawns: [
            { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.94 },
            { defId: 'abyss_ray', lane: 'left', count: 1, intervalSec: 1.3, statMultiplier: 0.94 },
          ],
        },
        {
          spawns: [
            { defId: 'ghost_captain', lane: 'right', count: 1, intervalSec: 1.2, statMultiplier: 0.96 },
            { defId: 'abyss_ray', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.96 },
          ],
        },
      ],
      defenseWaves: [
        {
          hpThresholdRatio: 0.65,
          bannerTitle: 'L’ÉQUIPAGE SPECTRAL CHARGE !',
          spawns: [
            { defId: 'ghost_captain', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.98 },
            { defId: 'abyss_siren', lane: 'center', count: 1, intervalSec: 1.1, statMultiplier: 0.98 },
          ],
        },
        {
          hpThresholdRatio: 0.3,
          bannerTitle: 'DERNIER ASSAUT DU VAISSEAU FANTÔME !',
          spawns: [
            { defId: 'ghost_captain', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 1.0 },
            { defId: 'pirate_cannoneer', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 1.0 },
            { defId: 'abyss_ray', lane: 'both', count: 1, intervalSec: 1.0, statMultiplier: 1.0 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 2050,
      transcendentCrystals: 70,
      xp: 980,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 235,
      xp: 132,
    },
  },
  {
    id: 'abyss_archipelago_8',
    chapterId: 'abyss_archipelago',
    order: 8,
    title: '8. La Fosse Bioluminescente',
    description:
      'Repoussez 5 vagues d’élite menées par les Tortues Forteresses auto-régénérantes, les Capitaines Fantômes et les escadrilles électriques !',
    kind: 'wave_defense',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 0,
    recommendedLevel: 21,
    enemyPreviewIds: ['abyss_turtle', 'ghost_captain', 'abyss_siren', 'electric_jellyfish', 'abyss_harpooner'],
    hazards: [
      {
        id: 'abyss_geyser_8',
        kind: 'abyss_geyser',
        shape: 'circle',
        initialDelay: 10,
        interval: 15,
        telegraphDuration: 1.75,
        activeDuration: 0.45,
        radius: 60,
        impactDamage: 110,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.78,
        slowDuration: 0.7,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Carapace Vivante',
        delaySec: 3,
        spawns: [
          { defId: 'abyss_turtle', lane: 'left', count: 1, intervalSec: 1.5, statMultiplier: 0.80 },
          { defId: 'abyss_harpooner', lane: 'left', count: 2, intervalSec: 1.2, statMultiplier: 0.80 },
        ],
      },
      {
        title: 'Vague 2 · Spectres & Sirènes',
        delaySec: 24,
        spawns: [
          { defId: 'ghost_captain', lane: 'right', count: 1, intervalSec: 1.4, statMultiplier: 0.84 },
          { defId: 'abyss_siren', lane: 'right', count: 1, intervalSec: 1.2, statMultiplier: 0.84 },
          { defId: 'electric_jellyfish', lane: 'left', count: 2, intervalSec: 1.1, statMultiplier: 0.84 },
        ],
      },
      {
        title: 'Vague 3 · Bastion des Profondeurs',
        delaySec: 49,
        spawns: [
          { defId: 'abyss_turtle', lane: 'both', count: 2, intervalSec: 2.3, statMultiplier: 0.88 },
          { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.88 },
          { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.88 },
        ],
      },
      {
        title: 'Vague 4 · Orage Spectral',
        delaySec: 75,
        spawns: [
          { defId: 'ghost_captain', lane: 'both', count: 2, intervalSec: 1.9, statMultiplier: 0.92 },
          { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.92 },
          { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.92 },
        ],
      },
      {
        title: 'Vague 5 · Légion Abyssale',
        delaySec: 102,
        spawns: [
          { defId: 'abyss_turtle', lane: 'both', count: 2, intervalSec: 2.1, statMultiplier: 0.95 },
          { defId: 'ghost_captain', lane: 'both', count: 2, intervalSec: 1.7, statMultiplier: 0.95 },
          { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.95 },
          { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.95 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 2250,
      transcendentCrystals: 76,
      xp: 1080,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 250,
      xp: 142,
    },
  },
  {
    id: 'abyss_archipelago_9',
    chapterId: 'abyss_archipelago',
    order: 9,
    title: '9. Le Dernier Rempart du Gouffre',
    description:
      'Survie Ultime (2 min) : tenez face à toutes les forces des abysses tandis que raz-de-marée, geysers et tourbillons se déchaînent avant l’antre de Leviratr.',
    kind: 'survival',
    arenaId: 'abyss_archipelago',
    timeLimitSec: 120,
    recommendedLevel: 22,
    enemyPreviewIds: ['abyss_turtle', 'ghost_captain', 'armored_crab', 'abyss_siren', 'electric_jellyfish'],
    hazards: [
      {
        id: 'abyss_tidal_wave_9',
        kind: 'tidal_wave',
        shape: 'band',
        initialDelay: 22,
        interval: 34,
        telegraphDuration: 2.0,
        activeDuration: 0.65,
        bandWidth: 500,
        bandHeight: 165,
        bandSideXs: [270],
        impactDamage: 48,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.76,
        slowDuration: 0.85,
        knockbackY: 60,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
      {
        id: 'abyss_geyser_9',
        kind: 'abyss_geyser',
        shape: 'circle',
        initialDelay: 10,
        interval: 15.0,
        intervalMin: 11,
        rampDuration: 105,
        telegraphDuration: 1.7,
        activeDuration: 0.45,
        radius: 58,
        impactDamage: 115,
        dps: 0,
        tickInterval: 0.5,
        slowFactor: 0.78,
        slowDuration: 0.7,
        targetLayer: 'all',
        affectsTeam: 0,
      },
      {
        id: 'abyss_whirlpool_9',
        kind: 'whirlpool',
        shape: 'circle',
        initialDelay: 15,
        interval: 24,
        telegraphDuration: 1.8,
        activeDuration: 3.8,
        radius: 74,
        impactDamage: 20,
        dps: 22,
        tickInterval: 0.5,
        pullSpeed: 64,
        slowFactor: 0.68,
        slowDuration: 0.5,
        targetLayer: 'ground',
        affectsTeam: 0,
      },
    ],
    survival: {
      phases: [
        {
          startSec: 0,
          bannerTitle: 'SURVIE · AVANT-GARDE DU GOUFFRE !',
          spawnIntervalSec: 10.2,
          spawns: [
            { defId: 'armored_crab', lane: 'both', count: 1, intervalSec: 1.4, statMultiplier: 0.76 },
            { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.76 },
          ],
        },
        {
          startSec: 30,
          bannerTitle: 'FLOTTE SPECTRALE & MÉDUSES !',
          spawnIntervalSec: 9.8,
          spawns: [
            { defId: 'ghost_captain', lane: 'left', count: 1, intervalSec: 1.3, statMultiplier: 0.80 },
            { defId: 'electric_jellyfish', lane: 'right', count: 2, intervalSec: 1.2, statMultiplier: 0.80 },
            { defId: 'abyss_siren', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 0.80 },
          ],
        },
        {
          startSec: 60,
          bannerTitle: 'TORTUES FORTERESSES !',
          spawnIntervalSec: 10.0,
          spawns: [
            { defId: 'abyss_turtle', lane: 'center', count: 1, intervalSec: 1.3, statMultiplier: 0.85 },
            { defId: 'abyss_siren', lane: 'both', count: 1, intervalSec: 1.2, statMultiplier: 0.85 },
            { defId: 'abyss_harpooner', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.85 },
          ],
        },
        {
          startSec: 90,
          bannerTitle: 'CATACLYSME AVANT LEVIRATR !',
          spawnIntervalSec: 9.0,
          spawns: [
            { defId: 'abyss_turtle', lane: 'left', count: 1, intervalSec: 1.3, statMultiplier: 0.90 },
            { defId: 'ghost_captain', lane: 'right', count: 1, intervalSec: 1.3, statMultiplier: 0.90 },
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.90 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 2500,
      transcendentCrystals: 84,
      xp: 1200,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 270,
      xp: 155,
    },
  },
  {
    id: 'abyss_archipelago_10',
    chapterId: 'abyss_archipelago',
    order: 10,
    title: '10. Leviratr, Souverain des Abysses',
    description:
      'Boss Final du Monde 3B (3 min 15 · 3 phases) : affrontez Leviratr le serpentin dans sa fosse ! Esquivez ses plongées Raz-de-Marée et ses tempêtes de geysers, brisez son Bouclier d’Écailles et débloquez le skin Épique de Päuwl !',
    kind: 'boss_raid',
    arenaId: 'leviathan_trench',
    timeLimitSec: 195,
    recommendedLevel: 24,
    enemyPreviewIds: ['leviathan', 'abyss_siren', 'electric_jellyfish', 'ghost_captain'],
    boss: {
      defId: 'leviathan',
      name: 'Leviratr, Souverain des Abysses',
      statMultiplier: 0.92,
      bossBehavior: 'leviathan',
      rangedAttackKind: 'none',
      baseSlamIntervalSec: 999,
      baseSlamDamage: 0,
      enragedMinionCount: 0,
      leviathan: {
        patrolMinX: 105,
        patrolMaxX: 435,
        patrolY: 175,
        patrolSpeed: 68,
        enragedPatrolSpeed: 98,
        diveCooldownSec: 18.0,
        enragedDiveCooldownSec: 13.0,
        diveTelegraphSec: 1.65,
        diveSurgeSec: 1.15,
        diveLaneWidth: 114,
        diveDamage: 265,
        diveKnockbackY: 88,
        geyserIntervalSec: 8.5,
        enragedGeyserIntervalSec: 5.8,
        geyserCountP1: 2,
        geyserCountP2: 3,
        geyserCountP3: 4,
        geyserDamage: 150,
        geyserRadius: 56,
        phase2ShieldHp: 2800,
        phase3ShieldHp: 3500,
        breathIntervalSec: 2.05,
        enragedBreathIntervalSec: 1.45,
        breathDamage: 195,
        breathSplashRadius: 43,
        emergedDurationSec: 2.6,
        shieldChannelSec: 12.0,
        staggerDurationSec: 3.5,
        tailWhipCooldownSec: 9.5,
        tailWhipDamage: 135,
        tailWhipRadius: 118,
        sweepCooldownSec: 11.0,
        sweepDurationSec: 1.6,
        sweepDamagePerTick: 55,
      },
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.65,
          bannerTitle: 'ÉVEIL DES ABYSSES · BOUCLIER DE LEVIRATR !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'abyss_siren', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 1.02 },
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 1.02 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.3,
          bannerTitle: 'CATACLYSME DE LEVIRATR !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'ghost_captain', lane: 'both', count: 1, intervalSec: 0.9, statMultiplier: 1.06 },
            { defId: 'abyss_siren', lane: 'center', count: 2, intervalSec: 0.8, statMultiplier: 1.06 },
            { defId: 'electric_jellyfish', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 1.06 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 3200,
      transcendentCrystals: 110,
      xp: 1600,
      chestTier: 'obsidian',
      skinId: 'pauwl_abyssal_pirate',
    },
    repeatRewards: {
      royalGold: 320,
      xp: 185,
    },
  },
  {
    id: 'toxic_jungle_1',
    chapterId: 'toxic_jungle',
    order: 1,
    title: '1. Essaim de la Canopée',
    description:
      'Les insectes géants et cobras cracheurs surgissent de la canopée. Défendez votre Donjon contre 4 vagues tout en évitant les nuages de spores toxiques.',
    kind: 'wave_defense',
    arenaId: 'toxic_jungle',
    timeLimitSec: 0,
    recommendedLevel: 22,
    enemyPreviewIds: ['acid_mantis', 'venom_hornet', 'jungle_cobra'],
    hazards: [
      {
        id: 'jungle_spore_1',
        kind: 'toxic_spore_cloud',
        shape: 'circle',
        initialDelay: 9,
        interval: 15,
        telegraphDuration: 1.7,
        activeDuration: 4.0,
        radius: 64,
        impactDamage: 22,
        dps: 14,
        tickInterval: 0.5,
        slowFactor: 0.72,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Éclaireurs de la Canopée',
        delaySec: 3,
        spawns: [
          { defId: 'acid_mantis', lane: 'left', count: 2, intervalSec: 1.2, statMultiplier: 0.7 },
          { defId: 'venom_hornet', lane: 'right', count: 2, intervalSec: 1.0, statMultiplier: 0.7 },
        ],
      },
      {
        title: 'Vague 2 · Venin & Crocs',
        delaySec: 23,
        spawns: [
          { defId: 'jungle_cobra', lane: 'left', count: 1, intervalSec: 1.3, statMultiplier: 0.73 },
          { defId: 'acid_mantis', lane: 'right', count: 2, intervalSec: 1.1, statMultiplier: 0.73 },
          { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.9, statMultiplier: 0.73 },
        ],
      },
      {
        title: 'Vague 3 · Nuée Acide',
        delaySec: 46,
        spawns: [
          { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.76 },
          { defId: 'jungle_cobra', lane: 'both', count: 1, intervalSec: 1.4, statMultiplier: 0.76 },
          { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.85, statMultiplier: 0.76 },
        ],
      },
      {
        title: 'Vague 4 · Marée Venimeuse',
        delaySec: 70,
        spawns: [
          { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 1.05, statMultiplier: 0.78 },
          { defId: 'jungle_cobra', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.78 },
          { defId: 'venom_hornet', lane: 'both', count: 3, intervalSec: 0.8, statMultiplier: 0.78 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 1650,
      transcendentCrystals: 56,
      xp: 820,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 210,
      xp: 115,
    },
  },
  {
    id: 'toxic_jungle_2',
    chapterId: 'toxic_jungle',
    order: 2,
    title: '2. Éclosion Carnivore',
    description:
      'Éradication (3 min 05) : détruisez les 5 Plantes Carnivores Géantes qui éclosent progressivement sur le terrain tout en défendant votre Donjon contre les hordes d’insectes et de cobras !',
    kind: 'plant_hunt',
    arenaId: 'toxic_jungle',
    timeLimitSec: 185,
    recommendedLevel: 23,
    enemyPreviewIds: ['carnivorous_plant', 'acid_mantis', 'venom_hornet', 'jungle_cobra'],
    hazards: [
      {
        id: 'jungle_spore_2',
        kind: 'toxic_spore_cloud',
        shape: 'circle',
        initialDelay: 10,
        interval: 15.5,
        telegraphDuration: 1.7,
        activeDuration: 4.0,
        radius: 64,
        impactDamage: 22,
        dps: 13,
        tickInterval: 0.5,
        slowFactor: 0.72,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    plantHunt: {
      plantName: 'Plantes Carnivores',
      plantDefId: 'carnivorous_plant',
      plantStatMultiplier: 0.94,
      initialPlantsCount: 1,
      plantSpawnIntervalSec: 15.5,
      earlySpawnDelaySec: 2.2,
      plants: [
        { x: 270, y: 170 },
        {
          x: 132,
          y: 235,
          escortSpawns: [
            { defId: 'venom_hornet', lane: 'left', count: 1, intervalSec: 0.8, statMultiplier: 0.83 },
          ],
        },
        {
          x: 408,
          y: 235,
          escortSpawns: [
            { defId: 'acid_mantis', lane: 'right', count: 1, intervalSec: 0.8, statMultiplier: 0.83 },
          ],
        },
        {
          x: 165,
          y: 300,
          escortSpawns: [
            { defId: 'jungle_cobra', lane: 'left', count: 1, intervalSec: 0.8, statMultiplier: 0.86 },
          ],
        },
        {
          x: 375,
          y: 300,
          escortSpawns: [
            { defId: 'acid_mantis', lane: 'right', count: 1, intervalSec: 0.8, statMultiplier: 0.86 },
            { defId: 'venom_hornet', lane: 'right', count: 1, intervalSec: 0.7, statMultiplier: 0.86 },
          ],
        },
      ],
      initialHordeDelaySec: 3.8,
      hordeIntervalSec: 13.0,
      hordeCycle: [
        {
          spawns: [
            { defId: 'acid_mantis', lane: 'left', count: 1, intervalSec: 1.0, statMultiplier: 0.83 },
            { defId: 'venom_hornet', lane: 'right', count: 2, intervalSec: 0.85, statMultiplier: 0.83 },
          ],
        },
        {
          spawns: [
            { defId: 'jungle_cobra', lane: 'center', count: 1, intervalSec: 1.2, statMultiplier: 0.85 },
            { defId: 'venom_hornet', lane: 'left', count: 2, intervalSec: 0.85, statMultiplier: 0.85 },
          ],
        },
        {
          spawns: [
            { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 1.05, statMultiplier: 0.87 },
            { defId: 'jungle_cobra', lane: 'right', count: 1, intervalSec: 1.05, statMultiplier: 0.87 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 1950,
      transcendentCrystals: 66,
      xp: 960,
      chestTier: 'gold',
    },
    repeatRewards: {
      royalGold: 240,
      xp: 132,
    },
  },
  {
    id: 'toxic_jungle_3',
    chapterId: 'toxic_jungle',
    order: 3,
    title: '3. Marais des Pustules & Spores',
    description:
      'Les Scarabées Pustuleux explosent à leur mort tandis que les Crapauds Mycelium soignent la horde. Repoussez 5 vagues au cœur du marais toxique.',
    kind: 'wave_defense',
    arenaId: 'toxic_jungle',
    timeLimitSec: 0,
    recommendedLevel: 24,
    enemyPreviewIds: ['plague_beetle', 'spore_toad', 'acid_mantis', 'venom_hornet', 'jungle_cobra'],
    hazards: [
      {
        id: 'jungle_spore_3',
        kind: 'toxic_spore_cloud',
        shape: 'circle',
        initialDelay: 9,
        interval: 15,
        telegraphDuration: 1.7,
        activeDuration: 4.2,
        radius: 66,
        impactDamage: 24,
        dps: 14,
        tickInterval: 0.5,
        slowFactor: 0.7,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Scarabées & Frelons',
        delaySec: 3,
        spawns: [
          { defId: 'plague_beetle', lane: 'left', count: 1, intervalSec: 1.5, statMultiplier: 0.75 },
          { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.9, statMultiplier: 0.75 },
        ],
      },
      {
        title: 'Vague 2 · Chaman du Marais',
        delaySec: 23,
        spawns: [
          { defId: 'plague_beetle', lane: 'right', count: 1, intervalSec: 1.4, statMultiplier: 0.78 },
          { defId: 'spore_toad', lane: 'right', count: 1, intervalSec: 1.2, statMultiplier: 0.78 },
          { defId: 'acid_mantis', lane: 'left', count: 2, intervalSec: 1.1, statMultiplier: 0.78 },
        ],
      },
      {
        title: 'Vague 3 · Double Détonation',
        delaySec: 46,
        spawns: [
          { defId: 'plague_beetle', lane: 'both', count: 2, intervalSec: 1.85, statMultiplier: 0.81 },
          { defId: 'jungle_cobra', lane: 'both', count: 2, intervalSec: 1.25, statMultiplier: 0.81 },
          { defId: 'spore_toad', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 0.81 },
        ],
      },
      {
        title: 'Vague 4 · Symbiose Toxique',
        delaySec: 70,
        spawns: [
          { defId: 'plague_beetle', lane: 'both', count: 2, intervalSec: 1.8, statMultiplier: 0.84 },
          { defId: 'spore_toad', lane: 'both', count: 1, intervalSec: 1.8, statMultiplier: 0.84 },
          { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 1.0, statMultiplier: 0.84 },
          { defId: 'venom_hornet', lane: 'both', count: 3, intervalSec: 0.85, statMultiplier: 0.84 },
        ],
      },
      {
        title: 'Vague 5 · Marée du Mycelium',
        delaySec: 95,
        spawns: [
          { defId: 'plague_beetle', lane: 'center', count: 1, intervalSec: 1.6, statMultiplier: 0.87 },
          { defId: 'spore_toad', lane: 'both', count: 1, intervalSec: 1.7, statMultiplier: 0.87 },
          { defId: 'jungle_cobra', lane: 'both', count: 2, intervalSec: 1.2, statMultiplier: 0.87 },
          { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 0.95, statMultiplier: 0.87 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 2250,
      transcendentCrystals: 76,
      xp: 1100,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 270,
      xp: 150,
    },
  },
  {
    id: 'toxic_jungle_4',
    chapterId: 'toxic_jungle',
    order: 4,
    title: '4. Jardin Dévoreur',
    description:
      'Éradication (3 min 20) : abattez les 6 Plantes Carnivores Géantes qui écloront deux par deux puis en vagues successives tandis que scarabées explosifs, crapauds soigneurs et mantes assiègent votre Donjon !',
    kind: 'plant_hunt',
    arenaId: 'toxic_jungle',
    timeLimitSec: 200,
    recommendedLevel: 25,
    enemyPreviewIds: [
      'carnivorous_plant',
      'plague_beetle',
      'spore_toad',
      'acid_mantis',
      'venom_hornet',
      'jungle_cobra',
    ],
    hazards: [
      {
        id: 'jungle_spore_4',
        kind: 'toxic_spore_cloud',
        shape: 'circle',
        initialDelay: 9,
        interval: 15.5,
        intervalMin: 11.5,
        rampDuration: 150,
        telegraphDuration: 1.7,
        activeDuration: 4.2,
        radius: 66,
        impactDamage: 24,
        dps: 14,
        tickInterval: 0.5,
        slowFactor: 0.7,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    plantHunt: {
      plantName: 'Plantes Carnivores',
      plantDefId: 'carnivorous_plant',
      plantStatMultiplier: 0.9,
      initialPlantsCount: 2,
      plantSpawnIntervalSec: 16.0,
      earlySpawnDelaySec: 2.2,
      plants: [
        { x: 140, y: 175 },
        { x: 400, y: 175 },
        {
          x: 270,
          y: 235,
          escortSpawns: [
            { defId: 'spore_toad', lane: 'center', count: 1, intervalSec: 0.9, statMultiplier: 0.83 },
            { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.83 },
          ],
        },
        {
          x: 118,
          y: 295,
          escortSpawns: [
            { defId: 'plague_beetle', lane: 'left', count: 1, intervalSec: 1.0, statMultiplier: 0.85 },
          ],
        },
        {
          x: 422,
          y: 295,
          escortSpawns: [
            { defId: 'acid_mantis', lane: 'right', count: 1, intervalSec: 0.9, statMultiplier: 0.85 },
          ],
        },
        {
          x: 270,
          y: 160,
          escortSpawns: [
            { defId: 'plague_beetle', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.87 },
            { defId: 'jungle_cobra', lane: 'both', count: 1, intervalSec: 0.9, statMultiplier: 0.87 },
          ],
        },
      ],
      initialHordeDelaySec: 3.8,
      hordeIntervalSec: 13.2,
      hordeCycle: [
        {
          spawns: [
            { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 1.0, statMultiplier: 0.83 },
            { defId: 'venom_hornet', lane: 'left', count: 2, intervalSec: 0.85, statMultiplier: 0.83 },
          ],
        },
        {
          spawns: [
            { defId: 'plague_beetle', lane: 'left', count: 1, intervalSec: 1.15, statMultiplier: 0.85 },
            { defId: 'spore_toad', lane: 'left', count: 1, intervalSec: 1.15, statMultiplier: 0.85 },
            { defId: 'jungle_cobra', lane: 'right', count: 1, intervalSec: 1.05, statMultiplier: 0.85 },
          ],
        },
        {
          spawns: [
            { defId: 'plague_beetle', lane: 'right', count: 1, intervalSec: 1.15, statMultiplier: 0.87 },
            { defId: 'acid_mantis', lane: 'left', count: 1, intervalSec: 0.95, statMultiplier: 0.87 },
            { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.87 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 2600,
      transcendentCrystals: 88,
      xp: 1280,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 305,
      xp: 170,
    },
  },
  {
    id: 'toxic_jungle_5',
    chapterId: 'toxic_jungle',
    order: 5,
    title: '5. Arebola, l’Arbre Toxique',
    description:
      'Boss de la Partie I (3 min 15 · 3 phases) : abattez les Bulbes de Sève qui régénèrent Arebola, esquivez les éruptions de racines et brisez sa canopée maudite pour ouvrir l’accès à la Forêt Sombre !',
    kind: 'boss_raid',
    arenaId: 'arebola_grove',
    timeLimitSec: 195,
    recommendedLevel: 25,
    enemyPreviewIds: ['arebola', 'arebola_pod', 'acid_mantis', 'venom_hornet', 'jungle_cobra'],
    boss: {
      defId: 'arebola',
      name: 'Arebola, l’Arbre Toxique',
      statMultiplier: 0.96,
      bossBehavior: 'arebola',
      rangedAttackKind: 'none',
      baseSlamIntervalSec: 999,
      baseSlamDamage: 0,
      enragedMinionCount: 0,
      arebola: {
        podIntervalSec: 12.5,
        enragedPodIntervalSec: 9.8,
        maxPodsP1: 1,
        maxPodsP2: 2,
        maxPodsP3: 2,
        podStatMult: 0.92,
        podHealPerSec: 155,
        podExplodeOnDeathP3Damage: 175,
        rootIntervalSec: 7.0,
        enragedRootIntervalSec: 5.2,
        rootDamage: 165,
        rootRadius: 58,
        rootCountP1: 1,
        rootCountP2: 2,
        rootCountP3: 2,
        sporeIntervalSec: 13.5,
        thornIntervalSec: 3.1,
        thornDamage: 130,
        escortIntervalSec: 20.0,
      },
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.65,
          bannerTitle: 'SÈVE CORROSIVE D’AREBOLA !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.88 },
            { defId: 'venom_hornet', lane: 'both', count: 2, intervalSec: 0.75, statMultiplier: 0.88 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.3,
          bannerTitle: 'CANOPÉE MAUDITE · RAGE VÉGÉTALE !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'jungle_cobra', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.92 },
            { defId: 'acid_mantis', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.92 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 2900,
      transcendentCrystals: 95,
      xp: 1400,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 325,
      xp: 185,
    },
  },
  {
    id: 'toxic_jungle_6',
    chapterId: 'toxic_jungle',
    order: 6,
    title: '6. Lisière de la Forêt Obscure',
    description:
      'Partie II : vous pénétrez dans la Forêt Sombre Obscure ! Repoussez 5 vagues de Chauves-Souris Vampires, Traqueurs d’Ombre camouflés, Feux Follets et Ents d’Écorce Noire sous la brume d’éclipse.',
    kind: 'wave_defense',
    arenaId: 'dark_forest',
    timeLimitSec: 0,
    recommendedLevel: 25,
    enemyPreviewIds: ['vampire_bat', 'shadow_stalker', 'dusk_wisp', 'night_treant'],
    hazards: [
      {
        id: 'dark_eclipse_mist_6',
        kind: 'eclipse_mist',
        shape: 'circle',
        initialDelay: 10,
        interval: 15.5,
        telegraphDuration: 1.75,
        activeDuration: 4.5,
        radius: 66,
        impactDamage: 18,
        dps: 14,
        tickInterval: 0.5,
        slowFactor: 0.72,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    waves: [
      {
        title: 'Vague 1 · Nuée Nocturne',
        delaySec: 3,
        spawns: [
          { defId: 'vampire_bat', lane: 'both', count: 3, intervalSec: 0.85, statMultiplier: 0.78 },
          { defId: 'shadow_stalker', lane: 'left', count: 1, intervalSec: 1.2, statMultiplier: 0.78 },
        ],
      },
      {
        title: 'Vague 2 · Ombres & Lueurs',
        delaySec: 24,
        spawns: [
          { defId: 'shadow_stalker', lane: 'both', count: 2, intervalSec: 1.4, statMultiplier: 0.82 },
          { defId: 'dusk_wisp', lane: 'right', count: 2, intervalSec: 1.1, statMultiplier: 0.82 },
          { defId: 'vampire_bat', lane: 'left', count: 2, intervalSec: 0.85, statMultiplier: 0.82 },
        ],
      },
      {
        title: 'Vague 3 · Éveil des Ents Noirs',
        delaySec: 48,
        spawns: [
          { defId: 'night_treant', lane: 'left', count: 1, intervalSec: 1.5, statMultiplier: 0.84 },
          { defId: 'dusk_wisp', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.84 },
          { defId: 'vampire_bat', lane: 'right', count: 3, intervalSec: 0.8, statMultiplier: 0.84 },
        ],
      },
      {
        title: 'Vague 4 · Chasse Crépusculaire',
        delaySec: 74,
        spawns: [
          { defId: 'night_treant', lane: 'right', count: 1, intervalSec: 1.5, statMultiplier: 0.83 },
          { defId: 'shadow_stalker', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.83 },
          { defId: 'dusk_wisp', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.83 },
          { defId: 'vampire_bat', lane: 'both', count: 2, intervalSec: 0.75, statMultiplier: 0.83 },
        ],
      },
      {
        title: 'Vague 5 · Marée de la Forêt Obscure',
        delaySec: 100,
        spawns: [
          { defId: 'night_treant', lane: 'both', count: 2, intervalSec: 2.3, statMultiplier: 0.85 },
          { defId: 'shadow_stalker', lane: 'both', count: 2, intervalSec: 1.3, statMultiplier: 0.85 },
          { defId: 'dusk_wisp', lane: 'both', count: 2, intervalSec: 1.1, statMultiplier: 0.85 },
          { defId: 'vampire_bat', lane: 'both', count: 3, intervalSec: 0.75, statMultiplier: 0.85 },
        ],
      },
    ],
    firstClearRewards: {
      royalGold: 3100,
      transcendentCrystals: 100,
      xp: 1500,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 345,
      xp: 195,
    },
  },
  {
    id: 'toxic_jungle_7',
    chapterId: 'toxic_jungle',
    order: 7,
    title: '7. Les Autels d’Éclipse',
    description:
      'Double Relique (3 min 10) : traversez les deux ponts de racines et détruisez les 2 Totems d’Éclipse avant qu’ils ne submergent le champ de bataille ! Attention : la chute du premier déchaîne la Frénésie Nocturne.',
    kind: 'double_relic',
    arenaId: 'dark_forest',
    timeLimitSec: 190,
    recommendedLevel: 25,
    enemyPreviewIds: ['eclipse_totem', 'night_treant', 'shadow_stalker', 'dusk_wisp', 'vampire_bat'],
    hazards: [
      {
        id: 'dark_eclipse_mist_7',
        kind: 'eclipse_mist',
        shape: 'circle',
        initialDelay: 9,
        interval: 14.5,
        intervalMin: 11,
        rampDuration: 140,
        telegraphDuration: 1.7,
        activeDuration: 4.5,
        radius: 68,
        impactDamage: 20,
        dps: 15,
        tickInterval: 0.5,
        slowFactor: 0.7,
        slowDuration: 0.6,
        targetLayer: 'all',
        affectsTeam: 0,
      },
    ],
    doubleRelic: {
      relicName: 'Totems d’Éclipse',
      relicDefId: 'eclipse_totem',
      relicStatMultiplier: 0.72,
      leftX: 120,
      rightX: 420,
      y: 192,
      initialSpawnDelaySec: 4.5,
      spawnIntervalSec: 16.0,
      enragedSpawnIntervalSec: 12.2,
      garrisonCycle: [
        {
          spawns: [
            { defId: 'vampire_bat', lane: 'both', count: 2, intervalSec: 0.9, statMultiplier: 0.76 },
            { defId: 'shadow_stalker', lane: 'left', count: 1, intervalSec: 1.1, statMultiplier: 0.76 },
          ],
        },
        {
          spawns: [
            { defId: 'night_treant', lane: 'right', count: 1, intervalSec: 1.4, statMultiplier: 0.78 },
            { defId: 'dusk_wisp', lane: 'left', count: 1, intervalSec: 1.1, statMultiplier: 0.78 },
          ],
        },
        {
          spawns: [
            { defId: 'shadow_stalker', lane: 'both', count: 1, intervalSec: 1.1, statMultiplier: 0.8 },
            { defId: 'vampire_bat', lane: 'right', count: 2, intervalSec: 0.85, statMultiplier: 0.8 },
          ],
        },
      ],
      enragedBannerTitle: 'FRÉNÉSIE NOCTURNE · DERNIER TOTEM DÉCHAÎNÉ !',
      enragedBurstSpawns: [
        { defId: 'night_treant', lane: 'center', count: 1, intervalSec: 1.0, statMultiplier: 0.82 },
        { defId: 'shadow_stalker', lane: 'left', count: 1, intervalSec: 0.9, statMultiplier: 0.82 },
        { defId: 'vampire_bat', lane: 'both', count: 2, intervalSec: 0.75, statMultiplier: 0.82 },
      ],
    },
    firstClearRewards: {
      royalGold: 3400,
      transcendentCrystals: 110,
      xp: 1650,
      chestTier: 'obsidian',
    },
    repeatRewards: {
      royalGold: 375,
      xp: 210,
    },
  },
  {
    id: 'toxic_jungle_8',
    chapterId: 'toxic_jungle',
    order: 8,
    title: '8. Oscureov, Démon de l’Ombre',
    description:
      'Boss Final du Monde 4 (3 min 30 · Très Dur · 3 phases) : rapide et insaisissable, Oscureov disparaît dans l’ombre, plonge le sanctuaire dans un Voile d’Obscurité passager, invoque ses mirages et enchaîne les ruées ! Récompense : Coffre Légendaire.',
    kind: 'boss_raid',
    arenaId: 'oscureov_abyss',
    timeLimitSec: 210,
    recommendedLevel: 25,
    enemyPreviewIds: ['oscureov', 'oscureov_clone', 'vampire_bat', 'shadow_stalker', 'dusk_wisp'],
    boss: {
      defId: 'oscureov',
      name: 'Oscureov, Démon de l’Ombre',
      statMultiplier: 1.16,
      bossBehavior: 'oscureov',
      rangedAttackKind: 'none',
      baseSlamIntervalSec: 999,
      baseSlamDamage: 0,
      enragedMinionCount: 0,
      oscureov: {
        stealthCooldownSec: 8.8,
        enragedStealthCooldownSec: 6.8,
        stealthDurationSec: 2.3,
        enragedStealthDurationSec: 2.0,
        ambushTelegraphSec: 0.9,
        ambushDamage: 300,
        ambushRadius: 82,
        ambushKnockback: 95,
        cloneCountP2: 1,
        cloneCountP3: 2,
        cloneStatMult: 0.94,
        riftIntervalSec: 8.5,
        enragedRiftIntervalSec: 6.0,
        riftDamage: 185,
        riftRadius: 58,
        dashCooldownSec: 9.2,
        dashDamage: 315,
        dashRecoverySec: 1.5,
        darknessDurationSec: 3.8,
        darknessCooldownSec: 24.0,
        darknessMaxAlpha: 0.56,
      },
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.65,
          bannerTitle: 'VOILE D’ÉCLIPSE · MIRAGES D’OSCUREOV !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'vampire_bat', lane: 'both', count: 4, intervalSec: 0.7, statMultiplier: 0.94 },
            { defId: 'shadow_stalker', lane: 'both', count: 2, intervalSec: 0.85, statMultiplier: 0.94 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.3,
          bannerTitle: 'NUIT D’OSCUREOV · DANSE DE L’ÉCLIPSE !',
          slamIntervalSec: 999,
          slamDamage: 0,
          spawns: [
            { defId: 'dusk_wisp', lane: 'both', count: 2, intervalSec: 0.8, statMultiplier: 0.98 },
            { defId: 'vampire_bat', lane: 'both', count: 4, intervalSec: 0.7, statMultiplier: 0.98 },
            { defId: 'shadow_stalker', lane: 'both', count: 2, intervalSec: 0.85, statMultiplier: 0.98 },
          ],
        },
      ],
    },
    firstClearRewards: {
      royalGold: 4500,
      transcendentCrystals: 160,
      xp: 2200,
      chestTier: 'legendary',
    },
    repeatRewards: {
      royalGold: 450,
      xp: 250,
    },
  },
] as const;

export function getPveChapterDef(chapterId: string): PveChapterDef | undefined {
  return PVE_CHAPTERS.find((c) => c.id === chapterId);
}

export function isPveChapterCompleted(
  chapterId: string,
  clearedStageIds: ReadonlySet<string>
): boolean {
  const chapter = getPveChapterDef(chapterId);
  if (!chapter?.finalStageId) return false;
  return clearedStageIds.has(chapter.finalStageId);
}

export function isPveChapterUnlocked(
  chapterId: string,
  clearedStageIds: ReadonlySet<string>
): boolean {
  const chapter = getPveChapterDef(chapterId);
  if (!chapter) return false;
  if (chapter.unlockRequiresAnyChapterIds?.length) {
    return chapter.unlockRequiresAnyChapterIds.some((reqId) =>
      isPveChapterCompleted(reqId, clearedStageIds)
    );
  }
  if (!chapter.unlockRequiresStageId) return true;
  return clearedStageIds.has(chapter.unlockRequiresStageId);
}

export function getPveStageDef(stageId: string): PveStageDef | undefined {
  return PVE_STAGES.find((s) => s.id === stageId);
}

export function isValidPveStageId(id: unknown): id is string {
  return typeof id === 'string' && PVE_STAGES.some((s) => s.id === id);
}

export function isPveStageUnlocked(
  stageId: string,
  clearedStageIds: ReadonlySet<string>
): boolean {
  const stage = getPveStageDef(stageId);
  if (!stage) return false;
  if (!isPveChapterUnlocked(stage.chapterId, clearedStageIds)) return false;
  if (stage.order <= 1) return true;
  const prev = PVE_STAGES.find(
    (s) => s.chapterId === stage.chapterId && s.order === stage.order - 1
  );
  return prev ? clearedStageIds.has(prev.id) : true;
}

export function computePveStars(stage: PveStageDef, state: GameState): number {
  if (state.winner !== 0) return 0;
  if (
    stage.kind === 'boss_raid' ||
    stage.kind === 'base_assault' ||
    stage.kind === 'double_relic'
  ) {
    const limit = Math.max(1, stage.timeLimitSec);
    const ratio = state.timeRemaining / limit;
    if (ratio >= 0.3) return 3;
    if (ratio >= 0.15) return 2;
    return 1;
  }
  const towerRatio =
    state.towers[0].hp / Math.max(1, state.towers[0].maxHp);
  if (towerRatio >= 0.75) return 3;
  if (towerRatio >= 0.45) return 2;
  return 1;
}
