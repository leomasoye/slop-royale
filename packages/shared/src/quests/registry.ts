import { CHARACTER_REGISTRY, STARTER_CARD_IDS } from '../characters/registry.js';
import type { CharacterDef } from '../characters/types.js';
import type { BotDifficulty } from '../engine/types.js';
import { PLAYER_MAX_LEVEL } from '../progression/scaling.js';
import type { MatchQuestEvaluationInput, QuestDef } from './types.js';

export const DAILY_QUEST_COUNT = 3;
export const DAILY_BONUS_CHEST_TIER = 'silver' as const;

export const BOT_DIFFICULTY_RANK: Record<BotDifficulty, number> = {
  chill: 1,
  normal: 2,
  hard: 3,
  god: 4,
};

export function isDifficultyAtLeast(
  actual: BotDifficulty,
  min: BotDifficulty
): boolean {
  return BOT_DIFFICULTY_RANK[actual] >= BOT_DIFFICULTY_RANK[min];
}

type CharQuestKind = 'damage' | 'deploy' | 'kills' | 'ult';

function buildCharacterDailyQuest(
  kind: CharQuestKind,
  char: CharacterDef
): QuestDef {
  switch (kind) {
    case 'damage': {
      const target =
        char.id === 'elza'
          ? 1200
          : char.id === 'lantoin' || char.id === 'eeve'
            ? 1500
            : char.id === 'al'
              ? 1800
              : char.id === 'tagi' ||
                  char.id === 'antonn' ||
                  char.id === 'drogon' ||
                  char.id === 'aleix'
                ? 3000
                : 2500;
      return {
        id: `daily_char_damage_${char.id}`,
        category: 'daily',
        title: `Frappe de ${char.name}`,
        description: `Infliger ${target.toLocaleString('fr-FR')} dégâts avec ${char.name}`,
        target,
        reward: {
          royalGold: 95,
          transcendentCrystals: 0,
          xp: 25,
        },
        accentColor: '#FB7185',
        badgeLabel: `Champion · ${char.name}`,
        condition: { kind: 'char_damage', characterId: char.id },
      };
    }
    case 'deploy': {
      const target = char.cost >= 6 ? 6 : char.cost <= 2 ? 12 : 8;
      return {
        id: `daily_char_deploy_${char.id}`,
        category: 'daily',
        title: `Appel à ${char.name}`,
        description: `Déployer ${char.name} ${target} fois au combat`,
        target,
        reward: {
          royalGold: 90,
          transcendentCrystals: 0,
          xp: 25,
        },
        accentColor: '#38BDF8',
        badgeLabel: `Champion · ${char.name}`,
        condition: { kind: 'char_deploy', characterId: char.id },
      };
    }
    case 'kills': {
      const target =
        char.id === 'elza' || char.id === 'lantoin' || char.id === 'al' || char.id === 'eeve' ? 5 : 8;
      return {
        id: `daily_char_kills_${char.id}`,
        category: 'daily',
        title: `Chasseur : ${char.name}`,
        description: `Éliminer ${target} ennemis avec ${char.name}`,
        target,
        reward: {
          royalGold: 100,
          transcendentCrystals: 1,
          xp: 25,
        },
        accentColor: '#F59E0B',
        badgeLabel: `Champion · ${char.name}`,
        condition: { kind: 'char_kills', characterId: char.id },
      };
    }
    case 'ult': {
      const target = 3;
      return {
        id: `daily_char_ult_${char.id}`,
        category: 'daily',
        title: `Fureur de ${char.name}`,
        description: `Déclencher l’Ultime de ${char.name} ${target} fois`,
        target,
        reward: {
          royalGold: 105,
          transcendentCrystals: 1,
          xp: 30,
        },
        accentColor: '#C084FC',
        badgeLabel: `Champion · ${char.name}`,
        condition: { kind: 'char_ult', characterId: char.id },
      };
    }
  }
}

export const DAILY_ACTION_QUESTS: readonly QuestDef[] = [
  {
    id: 'daily_cast_ultimates',
    category: 'daily',
    title: 'Déchaînement Ultime',
    description: 'Déclencher 6 Ultimes au combat',
    target: 6,
    reward: {
      royalGold: 100,
      transcendentCrystals: 1,
      xp: 25,
    },
    accentColor: '#C084FC',
    badgeLabel: 'Journalière',
    condition: { kind: 'cast_ultimates' },
  },
  {
    id: 'daily_deploy_troops',
    category: 'daily',
    title: 'Marée Royale',
    description: 'Poser 30 troupes sur l’arène',
    target: 30,
    reward: {
      royalGold: 90,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#38BDF8',
    badgeLabel: 'Journalière',
    condition: { kind: 'deploy_troops' },
  },
  {
    id: 'daily_total_damage',
    category: 'daily',
    title: 'Pluie de Coups',
    description: 'Infliger 12 000 dégâts au total',
    target: 12000,
    reward: {
      royalGold: 100,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#FB7185',
    badgeLabel: 'Journalière',
    condition: { kind: 'total_damage' },
  },
  {
    id: 'daily_tower_damage',
    category: 'daily',
    title: 'Briseur de Donjons',
    description: 'Infliger 4 000 dégâts au Donjon adverse',
    target: 4000,
    reward: {
      royalGold: 110,
      transcendentCrystals: 1,
      xp: 30,
    },
    accentColor: '#F59E0B',
    badgeLabel: 'Journalière',
    condition: { kind: 'tower_damage' },
  },
  {
    id: 'daily_kill_units',
    category: 'daily',
    title: 'Faucheur de l’Arène',
    description: 'Éliminer 25 troupes ennemies',
    target: 25,
    reward: {
      royalGold: 95,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#EF4444',
    badgeLabel: 'Journalière',
    condition: { kind: 'kill_units' },
  },
  {
    id: 'daily_spend_bronze',
    category: 'daily',
    title: 'Trésorier de Guerre',
    description: 'Dépenser 120 Pièces de Bronze en combat',
    target: 120,
    reward: {
      royalGold: 90,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#EA8C38',
    badgeLabel: 'Journalière',
    condition: { kind: 'spend_bronze' },
  },
  {
    id: 'daily_tank_damage',
    category: 'daily',
    title: 'Rempart Inébranlable',
    description: 'Encaisser 10 000 dégâts avec tes troupes',
    target: 10000,
    reward: {
      royalGold: 95,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#4ADE80',
    badgeLabel: 'Journalière',
    condition: { kind: 'tank_damage' },
  },
] as const;

export const DAILY_MATCH_QUESTS: readonly QuestDef[] = [
  {
    id: 'daily_play_3_matches',
    category: 'daily',
    title: 'Combattant Assidu',
    description: 'Disputer 3 combats (tous modes confondus)',
    target: 3,
    reward: {
      royalGold: 90,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#0AC8B9',
    badgeLabel: 'Journalière',
    condition: { kind: 'play_matches' },
  },
  {
    id: 'daily_win_2_matches',
    category: 'daily',
    title: 'Soif de Victoire',
    description: 'Remporter 2 combats (Solo, PvE ou En Ligne)',
    target: 2,
    reward: {
      royalGold: 110,
      transcendentCrystals: 2,
      xp: 30,
    },
    accentColor: '#38BDF8',
    badgeLabel: 'Journalière',
    condition: { kind: 'win_matches' },
  },
  {
    id: 'daily_win_vs_knight_plus',
    category: 'daily',
    title: 'Défi du Chevalier',
    description:
      'Remporter 1 combat Solo contre l’IA Chevalier (ou supérieur : Roi / Dieu)',
    target: 1,
    reward: {
      royalGold: 120,
      transcendentCrystals: 1,
      xp: 30,
    },
    accentColor: '#FACC15',
    badgeLabel: 'Journalière',
    condition: { kind: 'win_vs_knight_plus' },
  },
  {
    id: 'daily_pve_or_online',
    category: 'daily',
    title: 'Épreuve de l’Arène',
    description: 'Terminer 1 combat en Campagne PvE ou en Ligne',
    target: 1,
    reward: {
      royalGold: 85,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#4ADE80',
    badgeLabel: 'Journalière',
    condition: { kind: 'pve_or_online' },
  },
] as const;

export const DAILY_STATIC_QUESTS: readonly QuestDef[] = [
  ...DAILY_ACTION_QUESTS,
  ...DAILY_MATCH_QUESTS,
];

export const MILESTONE_CHAINS: readonly (readonly QuestDef[])[] = [
  [
    {
      id: 'milestone_goblin_glade_100',
      category: 'milestone',
      chainId: 'pve_world_100',
      tier: 1,
      totalTiers: 2,
      featured: true,
      title: 'Conquérant de la Clairière',
      description:
        'Terminer la Clairière des Gobelins à 100 % (15/15 étoiles PvE)',
      target: 15,
      reward: {
        royalGold: 600,
        transcendentCrystals: 20,
        xp: 180,
        chestTier: 'obsidian',
      },
      accentColor: '#4ADE80',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_chapter_stars', chapterId: 'goblin_glade' },
    },
    {
      id: 'milestone_crystal_cavern_100',
      category: 'milestone',
      chainId: 'pve_world_100',
      tier: 2,
      totalTiers: 2,
      featured: true,
      title: 'Maître de la Caverne',
      description:
        'Terminer la Caverne aux Cristaux à 100 % (21/21 étoiles PvE)',
      target: 21,
      reward: {
        royalGold: 950,
        transcendentCrystals: 32,
        xp: 300,
        chestTier: 'obsidian',
      },
      accentColor: '#38BDF8',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_chapter_stars', chapterId: 'crystal_cavern' },
    },
  ],
  [
    {
      id: 'milestone_defeat_goblin_king',
      category: 'milestone',
      chainId: 'pve_boss',
      tier: 1,
      totalTiers: 5,
      title: 'Régicide Gobelin',
      description: 'Vaincre Grog, Roi des Gobelins (Monde 1 · Niveau 5)',
      target: 1,
      reward: {
        royalGold: 250,
        transcendentCrystals: 8,
        xp: 80,
        chestTier: 'gold',
      },
      accentColor: '#FB7185',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_stage_clear', stageId: 'goblin_glade_5' },
    },
    {
      id: 'milestone_defeat_dwarf_king',
      category: 'milestone',
      chainId: 'pve_boss',
      tier: 2,
      totalTiers: 5,
      title: 'Briseur du Trône Nain',
      description: 'Vaincre Tholkrim, Roi des Nains (Monde 2 · Niveau 4)',
      target: 1,
      reward: {
        royalGold: 420,
        transcendentCrystals: 14,
        xp: 150,
        chestTier: 'gold',
      },
      accentColor: '#F59E0B',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_stage_clear', stageId: 'crystal_cavern_4' },
    },
    {
      id: 'milestone_defeat_rockaror',
      category: 'milestone',
      chainId: 'pve_boss',
      tier: 3,
      totalTiers: 5,
      title: 'Tombeur du Titan',
      description: 'Vaincre Rockaror, Titan de Cristal (Monde 2 · Niveau 7)',
      target: 1,
      reward: {
        royalGold: 750,
        transcendentCrystals: 24,
        xp: 260,
        chestTier: 'obsidian',
      },
      accentColor: '#38BDF8',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_stage_clear', stageId: 'crystal_cavern_7' },
    },
    {
      id: 'milestone_defeat_kraken',
      category: 'milestone',
      chainId: 'pve_boss',
      tier: 4,
      totalTiers: 5,
      title: 'Chasseur du Kraken',
      description: 'Vaincre le Kraken, Terreur des Abysses (Monde 3B · Niveau 6)',
      target: 1,
      reward: {
        royalGold: 950,
        transcendentCrystals: 30,
        xp: 320,
        chestTier: 'obsidian',
      },
      accentColor: '#06B6D4',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_stage_clear', stageId: 'abyss_archipelago_6' },
    },
    {
      id: 'milestone_defeat_leviathan',
      category: 'milestone',
      chainId: 'pve_boss',
      tier: 5,
      totalTiers: 5,
      title: 'Fléau du Léviathan',
      description: 'Vaincre le Léviathan, Souverain des Abysses (Monde 3B · Niveau 10)',
      target: 1,
      reward: {
        royalGold: 1500,
        transcendentCrystals: 50,
        xp: 500,
        chestTier: 'obsidian',
      },
      accentColor: '#22D3EE',
      badgeLabel: 'Exploit PvE',
      milestoneMetric: { kind: 'pve_stage_clear', stageId: 'abyss_archipelago_10' },
    },
  ],
  [
    {
      id: 'milestone_reach_bronze_league',
      category: 'milestone',
      chainId: 'ranked_league',
      tier: 1,
      totalTiers: 5,
      title: 'Ascension de Bronze',
      description: 'Atteindre la Ligue Bronze (300 Trophées)',
      target: 300,
      reward: {
        royalGold: 200,
        transcendentCrystals: 5,
        xp: 60,
        chestTier: 'silver',
      },
      accentColor: '#EA8C38',
      badgeLabel: 'Exploit Ranked',
      milestoneMetric: { kind: 'best_trophies' },
    },
    {
      id: 'milestone_reach_iron_league',
      category: 'milestone',
      chainId: 'ranked_league',
      tier: 2,
      totalTiers: 5,
      title: 'Ascension de Fer',
      description: 'Atteindre la Ligue Fer (600 Trophées)',
      target: 600,
      reward: {
        royalGold: 320,
        transcendentCrystals: 8,
        xp: 100,
        chestTier: 'silver',
      },
      accentColor: '#CBD5E1',
      badgeLabel: 'Exploit Ranked',
      milestoneMetric: { kind: 'best_trophies' },
    },
    {
      id: 'milestone_reach_royal_gold_league',
      category: 'milestone',
      chainId: 'ranked_league',
      tier: 3,
      totalTiers: 5,
      title: 'Ascension Or Royal',
      description: 'Atteindre la Ligue Or Royal (1 000 Trophées)',
      target: 1000,
      reward: {
        royalGold: 480,
        transcendentCrystals: 12,
        xp: 150,
        chestTier: 'gold',
      },
      accentColor: '#FACC15',
      badgeLabel: 'Exploit Ranked',
      milestoneMetric: { kind: 'best_trophies' },
    },
    {
      id: 'milestone_reach_obsidian_league',
      category: 'milestone',
      chainId: 'ranked_league',
      tier: 4,
      totalTiers: 5,
      title: 'Ascension Obsidienne',
      description: 'Atteindre la Ligue Obsidienne (1 500 Trophées)',
      target: 1500,
      reward: {
        royalGold: 680,
        transcendentCrystals: 18,
        xp: 220,
        chestTier: 'gold',
      },
      accentColor: '#C084FC',
      badgeLabel: 'Exploit Ranked',
      milestoneMetric: { kind: 'best_trophies' },
    },
    {
      id: 'milestone_reach_transcendent_league',
      category: 'milestone',
      chainId: 'ranked_league',
      tier: 5,
      totalTiers: 5,
      title: 'Sommet Transcendant',
      description: 'Atteindre la Ligue Transcendante (2 100 Trophées)',
      target: 2100,
      reward: {
        royalGold: 1000,
        transcendentCrystals: 30,
        xp: 320,
        chestTier: 'obsidian',
      },
      accentColor: '#0AC8B9',
      badgeLabel: 'Exploit Ranked',
      milestoneMetric: { kind: 'best_trophies' },
    },
  ],
  [
    {
      id: 'milestone_unlock_6_cards',
      category: 'milestone',
      chainId: 'collection_unlock',
      tier: 1,
      totalTiers: 3,
      title: 'Maître Collectionneur',
      description: 'Débloquer 6 champions dans ta collection',
      target: 6,
      reward: {
        royalGold: 180,
        transcendentCrystals: 4,
        xp: 50,
        chestTier: 'silver',
      },
      accentColor: '#C084FC',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'owned_cards' },
    },
    {
      id: 'milestone_unlock_9_cards',
      category: 'milestone',
      chainId: 'collection_unlock',
      tier: 2,
      totalTiers: 3,
      title: 'Archiviste Royal',
      description: 'Débloquer 9 champions dans ta collection',
      target: 9,
      reward: {
        royalGold: 340,
        transcendentCrystals: 8,
        xp: 100,
        chestTier: 'gold',
      },
      accentColor: '#A855F7',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'owned_cards' },
    },
    {
      id: 'milestone_unlock_all_cards',
      category: 'milestone',
      chainId: 'collection_unlock',
      tier: 3,
      totalTiers: 3,
      title: 'Panthéon Complet',
      description: `Débloquer les ${Object.keys(CHARACTER_REGISTRY).length} champions de la collection`,
      target: Object.keys(CHARACTER_REGISTRY).length,
      reward: {
        royalGold: 650,
        transcendentCrystals: 18,
        xp: 200,
        chestTier: 'obsidian',
      },
      accentColor: '#FACC15',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'owned_cards' },
    },
  ],
  [
    {
      id: 'milestone_upgrade_card_lv3',
      category: 'milestone',
      chainId: 'card_upgrade',
      tier: 1,
      totalTiers: 4,
      title: 'Forgeron Royal',
      description: 'Améliorer un champion au niveau 3',
      target: 3,
      reward: {
        royalGold: 150,
        transcendentCrystals: 3,
        xp: 45,
      },
      accentColor: '#FACC15',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'max_card_level' },
    },
    {
      id: 'milestone_upgrade_card_lv5',
      category: 'milestone',
      chainId: 'card_upgrade',
      tier: 2,
      totalTiers: 4,
      title: 'Maître Forgeron',
      description: 'Améliorer un champion au niveau 5',
      target: 5,
      reward: {
        royalGold: 280,
        transcendentCrystals: 6,
        xp: 85,
        chestTier: 'silver',
      },
      accentColor: '#F59E0B',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'max_card_level' },
    },
    {
      id: 'milestone_upgrade_card_lv8',
      category: 'milestone',
      chainId: 'card_upgrade',
      tier: 3,
      totalTiers: 4,
      title: 'Artisan Légendaire',
      description: 'Améliorer un champion au niveau 8',
      target: 8,
      reward: {
        royalGold: 520,
        transcendentCrystals: 14,
        xp: 160,
        chestTier: 'gold',
      },
      accentColor: '#FB923C',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'max_card_level' },
    },
    {
      id: 'milestone_upgrade_card_lv10',
      category: 'milestone',
      chainId: 'card_upgrade',
      tier: 4,
      totalTiers: 4,
      title: 'Apogée de la Forge',
      description: 'Améliorer un champion au niveau maximum (10)',
      target: 10,
      reward: {
        royalGold: 900,
        transcendentCrystals: 25,
        xp: 260,
        chestTier: 'obsidian',
      },
      accentColor: '#F43F5E',
      badgeLabel: 'Collection',
      milestoneMetric: { kind: 'max_card_level' },
    },
  ],
  [
    {
      id: 'milestone_reach_level_5',
      category: 'milestone',
      chainId: 'player_level',
      tier: 1,
      totalTiers: 6,
      title: 'Commandant Aguerri',
      description: 'Atteindre le Niveau Joueur 5',
      target: 5,
      reward: {
        royalGold: 220,
        transcendentCrystals: 6,
        xp: 0,
        chestTier: 'gold',
      },
      accentColor: '#0AC8B9',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
    {
      id: 'milestone_reach_level_8',
      category: 'milestone',
      chainId: 'player_level',
      tier: 2,
      totalTiers: 6,
      title: 'Maréchal du Royaume',
      description: 'Atteindre le Niveau Joueur 8',
      target: 8,
      reward: {
        royalGold: 380,
        transcendentCrystals: 10,
        xp: 0,
        chestTier: 'gold',
      },
      accentColor: '#38BDF8',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
    {
      id: 'milestone_reach_level_12',
      category: 'milestone',
      chainId: 'player_level',
      tier: 3,
      totalTiers: 6,
      title: 'Grand Stratège',
      description: 'Atteindre le Niveau Joueur 12',
      target: 12,
      reward: {
        royalGold: 620,
        transcendentCrystals: 16,
        xp: 0,
        chestTier: 'obsidian',
      },
      accentColor: '#818CF8',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
    {
      id: 'milestone_reach_level_15',
      category: 'milestone',
      chainId: 'player_level',
      tier: 4,
      totalTiers: 6,
      title: 'Seigneur Royal',
      description: 'Atteindre le Niveau Joueur 15',
      target: 15,
      reward: {
        royalGold: 1000,
        transcendentCrystals: 30,
        xp: 0,
        chestTier: 'obsidian',
      },
      accentColor: '#A855F7',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
    {
      id: 'milestone_reach_level_20',
      category: 'milestone',
      chainId: 'player_level',
      tier: 5,
      totalTiers: 6,
      title: 'Champion Éternel',
      description: 'Atteindre le Niveau Joueur 20',
      target: 20,
      reward: {
        royalGold: 1250,
        transcendentCrystals: 36,
        xp: 0,
        chestTier: 'obsidian',
      },
      accentColor: '#38BDF8',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
    {
      id: 'milestone_reach_level_25',
      category: 'milestone',
      chainId: 'player_level',
      tier: 6,
      totalTiers: 6,
      title: 'Souverain Suprême',
      description: 'Atteindre le Niveau Joueur maximum (25)',
      target: PLAYER_MAX_LEVEL,
      reward: {
        royalGold: 1600,
        transcendentCrystals: 48,
        xp: 0,
        chestTier: 'obsidian',
      },
      accentColor: '#FACC15',
      badgeLabel: 'Progression',
      milestoneMetric: { kind: 'player_level' },
    },
  ],
] as const;

export const MILESTONE_QUESTS: readonly QuestDef[] = MILESTONE_CHAINS.flat();

export function resolveActiveMilestoneQuests(
  claimedQuestIds: ReadonlySet<string>
): QuestDef[] {
  return MILESTONE_CHAINS.map((chain) => {
    for (const tierQuest of chain) {
      if (!claimedQuestIds.has(tierQuest.id)) {
        return tierQuest;
      }
    }
    return chain[chain.length - 1]!;
  });
}

export const QUEST_REGISTRY: readonly QuestDef[] = [
  ...DAILY_STATIC_QUESTS,
  ...MILESTONE_QUESTS,
];

function fnv1aHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHAR_QUEST_KINDS: readonly CharQuestKind[] = [
  'damage',
  'deploy',
  'kills',
  'ult',
];

export function generateDailyQuests(
  periodDate: string,
  userId: string | null,
  eligibleCardIds?: readonly string[]
): QuestDef[] {
  const rawIds =
    eligibleCardIds && eligibleCardIds.length > 0
      ? eligibleCardIds
      : STARTER_CARD_IDS;
  const validCardIds = Array.from(
    new Set(rawIds.filter((id) => Boolean(CHARACTER_REGISTRY[id])))
  ).sort((a, b) => a.localeCompare(b));

  const poolCardIds =
    validCardIds.length > 0 ? validCardIds : [...STARTER_CARD_IDS].sort();

  const seed = fnv1aHash32(
    `${periodDate}:${userId ?? 'guest'}:slop-daily-quests-v1`
  );
  const rng = createMulberry32(seed);

  const chosenCardId =
    poolCardIds[Math.floor(rng() * poolCardIds.length)] ?? STARTER_CARD_IDS[0]!;
  const chosenChar = CHARACTER_REGISTRY[chosenCardId]!;
  const allowedKinds: readonly CharQuestKind[] =
    chosenChar.stats.damage <= 0 ? ['deploy', 'ult'] : CHAR_QUEST_KINDS;
  const chosenKind =
    allowedKinds[Math.floor(rng() * allowedKinds.length)] ?? 'deploy';
  const charQuest = buildCharacterDailyQuest(chosenKind, chosenChar);

  const actionQuest =
    DAILY_ACTION_QUESTS[Math.floor(rng() * DAILY_ACTION_QUESTS.length)] ??
    DAILY_ACTION_QUESTS[0]!;

  const matchQuest =
    DAILY_MATCH_QUESTS[Math.floor(rng() * DAILY_MATCH_QUESTS.length)] ??
    DAILY_MATCH_QUESTS[0]!;

  return [charQuest, actionQuest, matchQuest];
}

export function computeDailyQuestDelta(
  quest: QuestDef,
  input: MatchQuestEvaluationInput
): number {
  const cond = quest.condition;
  if (!cond) return 0;
  const stats = input.stats;

  switch (cond.kind) {
    case 'play_matches':
      return 1;
    case 'win_matches':
      return input.outcome === 'victory' ? 1 : 0;
    case 'win_vs_knight_plus':
      return input.outcome === 'victory' &&
        input.mode === 'solo' &&
        input.botDifficulty &&
        isDifficultyAtLeast(input.botDifficulty, 'normal')
        ? 1
        : 0;
    case 'pve_or_online':
      return input.mode !== 'solo' ? 1 : 0;
    case 'cast_ultimates':
      return Math.max(0, Math.round(stats?.ultimatesUsed ?? 0));
    case 'deploy_troops':
      return Math.max(0, Math.round(stats?.cardsPlayed ?? 0));
    case 'total_damage':
      return Math.max(0, Math.round(stats?.totalDamageDealt ?? 0));
    case 'tower_damage':
      return Math.max(0, Math.round(stats?.towerDamageDealt ?? 0));
    case 'kill_units':
      return Math.max(0, Math.round(stats?.unitsKilled ?? 0));
    case 'spend_bronze':
      return Math.max(0, Math.round(stats?.bronzeSpent ?? 0));
    case 'tank_damage':
      return Math.max(0, Math.round(stats?.totalDamageTanked ?? 0));
    case 'char_damage':
      return Math.max(
        0,
        Math.round(stats?.byUnit?.[cond.characterId]?.damageDealt ?? 0)
      );
    case 'char_deploy':
      return Math.max(
        0,
        Math.round(stats?.byUnit?.[cond.characterId]?.cardsPlayed ?? 0)
      );
    case 'char_kills':
      return Math.max(
        0,
        Math.round(stats?.byUnit?.[cond.characterId]?.kills ?? 0)
      );
    case 'char_ult':
      return Math.max(
        0,
        Math.round(stats?.byUnit?.[cond.characterId]?.ultimatesUsed ?? 0)
      );
  }
}

const CHAR_QUEST_REGEX = /^daily_char_(damage|deploy|kills|ult)_([a-z0-9_]+)$/;

export function getQuestDef(id: string): QuestDef | undefined {
  const staticDef = QUEST_REGISTRY.find((q) => q.id === id);
  if (staticDef) return staticDef;

  const match = CHAR_QUEST_REGEX.exec(id);
  if (!match) return undefined;
  const kind = match[1] as CharQuestKind;
  const charId = match[2]!;
  const char = CHARACTER_REGISTRY[charId];
  if (!char) return undefined;
  return buildCharacterDailyQuest(kind, char);
}

export function getDailyQuests(): QuestDef[] {
  return [...DAILY_STATIC_QUESTS];
}

export function getMilestoneQuests(): QuestDef[] {
  return [...MILESTONE_QUESTS];
}
