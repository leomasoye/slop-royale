import type { BotDifficulty } from '../engine/types.js';
import type { QuestDef } from './types.js';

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

export const QUEST_REGISTRY: readonly QuestDef[] = [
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
      transcendentCrystals: 0,
      xp: 30,
      chestTier: 'wooden',
    },
    accentColor: '#FACC15',
    badgeLabel: 'Journalière',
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
  },
  {
    id: 'daily_pve_or_online',
    category: 'daily',
    title: 'Épreuve de l’Arène',
    description: 'Terminer 1 combat en Campagne PvE ou en Ligne',
    target: 1,
    reward: {
      royalGold: 80,
      transcendentCrystals: 0,
      xp: 25,
    },
    accentColor: '#4ADE80',
    badgeLabel: 'Journalière',
  },
  {
    id: 'milestone_goblin_glade_100',
    category: 'milestone',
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
  },
  {
    id: 'milestone_defeat_goblin_king',
    category: 'milestone',
    title: 'Régicide Gobelin',
    description: 'Vaincre Grog, Roi des Gobelins (Niveau 5 PvE)',
    target: 1,
    reward: {
      royalGold: 250,
      transcendentCrystals: 8,
      xp: 80,
      chestTier: 'gold',
    },
    accentColor: '#FB7185',
    badgeLabel: 'Exploit PvE',
  },
  {
    id: 'milestone_reach_bronze_league',
    category: 'milestone',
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
  },
  {
    id: 'milestone_unlock_6_cards',
    category: 'milestone',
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
  },
  {
    id: 'milestone_upgrade_card_lv3',
    category: 'milestone',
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
  },
  {
    id: 'milestone_reach_level_5',
    category: 'milestone',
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
  },
] as const;

export function getQuestDef(id: string): QuestDef | undefined {
  return QUEST_REGISTRY.find((q) => q.id === id);
}

export function getDailyQuests(): QuestDef[] {
  return QUEST_REGISTRY.filter((q) => q.category === 'daily');
}

export function getMilestoneQuests(): QuestDef[] {
  return QUEST_REGISTRY.filter((q) => q.category === 'milestone');
}
