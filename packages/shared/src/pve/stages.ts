import type { GameState } from '../engine/types.js';
import type { PveChapterDef, PveStageDef } from './types.js';

export const PVE_DAILY_REPEAT_REWARD_CAP = 8;

export const PVE_CHAPTERS: readonly PveChapterDef[] = [
  {
    id: 'goblin_glade',
    order: 1,
    title: 'Chapitre I — Clairière des Gobelins',
    subtitle: 'Repoussez les tribus vertes et terrassez leur roi Grog',
    arenaId: 'goblin_glade',
    accentHex: '#22C55E',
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
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.8 },
          { defId: 'goblin_spear', lane: 'right', count: 3, intervalSec: 1.25 },
        ],
      },
      {
        title: 'Vague 3 · Assaut Final',
        delaySec: 40,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 7, intervalSec: 0.75 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 1.1 },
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
    recommendedLevel: 2,
    enemyPreviewIds: ['goblin_scout', 'goblin_spear'],
    waves: [
      {
        title: 'Vague 1 · Pluie de Lances',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_scout', lane: 'right', count: 4, intervalSec: 0.85 },
          { defId: 'goblin_spear', lane: 'right', count: 3, intervalSec: 1.2 },
        ],
      },
      {
        title: 'Vague 2 · Pince Gauche-Droite',
        delaySec: 20,
        spawns: [
          { defId: 'goblin_scout', lane: 'left', count: 5, intervalSec: 0.75 },
          { defId: 'goblin_spear', lane: 'left', count: 3, intervalSec: 1.1 },
          { defId: 'goblin_scout', lane: 'right', count: 4, intervalSec: 0.8 },
        ],
      },
      {
        title: 'Vague 3 · Salve Tribale',
        delaySec: 40,
        spawns: [
          { defId: 'goblin_spear', lane: 'both', count: 5, intervalSec: 1.0, statMultiplier: 1.05 },
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.75, statMultiplier: 1.05 },
        ],
      },
      {
        title: 'Vague 4 · Charge de la Clairière',
        delaySec: 62,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 8, intervalSec: 0.65, statMultiplier: 1.08 },
          { defId: 'goblin_spear', lane: 'both', count: 5, intervalSec: 0.9, statMultiplier: 1.08 },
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
    recommendedLevel: 3,
    enemyPreviewIds: ['goblin_brute', 'goblin_spear', 'goblin_scout'],
    waves: [
      {
        title: 'Vague 1 · Éclaireur & Brute',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_brute', lane: 'left', count: 2, intervalSec: 1.4, statMultiplier: 1.05 },
          { defId: 'goblin_scout', lane: 'left', count: 4, intervalSec: 0.8, statMultiplier: 1.05 },
        ],
      },
      {
        title: 'Vague 2 · Escorte Armée',
        delaySec: 22,
        spawns: [
          { defId: 'goblin_brute', lane: 'right', count: 2, intervalSec: 1.3, statMultiplier: 1.08 },
          { defId: 'goblin_spear', lane: 'right', count: 4, intervalSec: 1.0, statMultiplier: 1.08 },
          { defId: 'goblin_scout', lane: 'left', count: 4, intervalSec: 0.8, statMultiplier: 1.08 },
        ],
      },
      {
        title: 'Vague 3 · Double Massue',
        delaySec: 44,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 3, intervalSec: 1.3, statMultiplier: 1.1 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 1.0, statMultiplier: 1.1 },
        ],
      },
      {
        title: 'Vague 4 · Horde Déchaînée',
        delaySec: 66,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 3, intervalSec: 1.1, statMultiplier: 1.14 },
          { defId: 'goblin_scout', lane: 'both', count: 7, intervalSec: 0.65, statMultiplier: 1.14 },
          { defId: 'goblin_spear', lane: 'both', count: 5, intervalSec: 0.9, statMultiplier: 1.14 },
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
    recommendedLevel: 4,
    enemyPreviewIds: ['goblin_brute', 'goblin_spear', 'goblin_scout'],
    waves: [
      {
        title: 'Vague 1 · Échauffourée',
        delaySec: 3,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.75, statMultiplier: 1.12 },
          { defId: 'goblin_spear', lane: 'left', count: 3, intervalSec: 1.0, statMultiplier: 1.12 },
        ],
      },
      {
        title: 'Vague 2 · Percée Blindée',
        delaySec: 21,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 3, intervalSec: 1.1, statMultiplier: 1.16 },
          { defId: 'goblin_spear', lane: 'both', count: 4, intervalSec: 0.95, statMultiplier: 1.16 },
        ],
      },
      {
        title: 'Vague 3 · Nuée Verte',
        delaySec: 41,
        spawns: [
          { defId: 'goblin_scout', lane: 'both', count: 9, intervalSec: 0.6, statMultiplier: 1.2 },
          { defId: 'goblin_brute', lane: 'left', count: 2, intervalSec: 1.2, statMultiplier: 1.2 },
        ],
      },
      {
        title: 'Vague 4 · Garde Rapprochée',
        delaySec: 63,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 4, intervalSec: 1.2, statMultiplier: 1.24 },
          { defId: 'goblin_spear', lane: 'both', count: 5, intervalSec: 0.85, statMultiplier: 1.24 },
        ],
      },
      {
        title: 'Vague 5 · Marée Totale',
        delaySec: 86,
        spawns: [
          { defId: 'goblin_brute', lane: 'both', count: 4, intervalSec: 1.1, statMultiplier: 1.28 },
          { defId: 'goblin_scout', lane: 'both', count: 8, intervalSec: 0.6, statMultiplier: 1.28 },
          { defId: 'goblin_spear', lane: 'both', count: 6, intervalSec: 0.85, statMultiplier: 1.28 },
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
      'Traversez les ponts et terrassez le colossal Roi Grog en moins de 2 minutes malgré ses écrasements et ses renforts !',
    kind: 'boss_raid',
    arenaId: 'goblin_glade',
    timeLimitSec: 120,
    recommendedLevel: 5,
    enemyPreviewIds: ['goblin_boss', 'goblin_brute', 'goblin_spear', 'goblin_scout'],
    boss: {
      defId: 'goblin_boss',
      name: 'Grog, Roi des Gobelins',
      statMultiplier: 1,
      baseSlamIntervalSec: 8.5,
      baseSlamDamage: 160,
      phases: [
        {
          phase: 2,
          hpThresholdRatio: 0.66,
          bannerTitle: 'GROG APPELLE SA GARDE !',
          slamIntervalSec: 6.0,
          slamDamage: 240,
          spawns: [
            { defId: 'goblin_scout', lane: 'both', count: 5, intervalSec: 0.65 },
            { defId: 'goblin_spear', lane: 'both', count: 3, intervalSec: 0.95 },
          ],
        },
        {
          phase: 3,
          hpThresholdRatio: 0.33,
          bannerTitle: 'FUREUR DU ROI GOBELIN !',
          slamIntervalSec: 4.2,
          slamDamage: 340,
          spawns: [
            { defId: 'goblin_brute', lane: 'both', count: 3, intervalSec: 0.95 },
            { defId: 'goblin_scout', lane: 'both', count: 6, intervalSec: 0.55 },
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
] as const;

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
  if (stage.order <= 1) return true;
  const prev = PVE_STAGES.find(
    (s) => s.chapterId === stage.chapterId && s.order === stage.order - 1
  );
  return prev ? clearedStageIds.has(prev.id) : true;
}

export function computePveStars(stage: PveStageDef, state: GameState): number {
  if (state.winner !== 0) return 0;
  if (stage.kind === 'boss_raid') {
    const limit = Math.max(1, stage.timeLimitSec);
    const ratio = state.timeRemaining / limit;
    if (ratio >= 0.45) return 3;
    if (ratio >= 0.25) return 2;
    return 1;
  }
  const towerRatio =
    state.towers[0].hp / Math.max(1, state.towers[0].maxHp);
  if (towerRatio >= 0.8) return 3;
  if (towerRatio >= 0.5) return 2;
  return 1;
}
