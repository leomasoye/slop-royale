import { TOWERS, TOWER_DAMAGE } from '../constants.js';
import type { CharacterDef } from '../characters/types.js';
import type {
  CardUpgradeCost,
  ChestTier,
  PlayerCardState,
  PlayerXpProgress,
  ScaledCharacterStats,
} from './types.js';

export const PLAYER_MIN_LEVEL = 1;
export const PLAYER_MAX_LEVEL = 25;
export const CARD_MIN_LEVEL = 1;
export const CARD_MAX_LEVEL = 10;
export const NORMALIZED_CARD_LEVEL = 1;
export const NORMALIZED_PLAYER_LEVEL = 1;

export const CHEST_TIER_LABELS: Record<ChestTier, string> = {
  wooden: 'Coffre en Bois',
  silver: 'Coffre d’Argent',
  gold: 'Coffre Royal en Or',
  obsidian: 'Coffre d’Obsidienne',
  crystal: 'Coffre de Cristal',
  legendary: 'Coffre Légendaire',
};

export const UNLOCK_ARENA_LABELS: Record<string, string> = {
  courtyard: 'Cour Royale (Coffres)',
  sanctuary: 'Sanctuaire (Coffres)',
  citadel: 'Citadelle (Coffres)',
  caldera: 'Caldeira (Coffres)',
  olympus: 'Olympe (Coffres)',
};

export const CHEST_SOURCE_LABELS: Record<string, string> = {
  welcome_gift: 'Cadeau de Bienvenue',
  daily_free: 'Coffre Quotidien',
  account_bound: 'Compte Sécurisé',
  player_level_milestone: 'Palier de Niveau',
  ranked_victory: 'Victoire Classée',
  pve_clear: 'Victoire Solo PvE',
  daily_quests_bonus: 'Quêtes Journalières (3/3)',
  shop_purchase: 'Achat Boutique',
};

export const PLAYER_XP_THRESHOLDS: readonly number[] = [
  0,     // Lv 1
  50,    // Lv 2
  150,   // Lv 3
  300,   // Lv 4
  550,   // Lv 5
  900,   // Lv 6
  1350,  // Lv 7
  1950,  // Lv 8
  2700,  // Lv 9
  3650,  // Lv 10
  4800,  // Lv 11
  6200,  // Lv 12
  7900,  // Lv 13
  10000, // Lv 14
  12500, // Lv 15
  15500, // Lv 16
  19100, // Lv 17
  23400, // Lv 18
  28500, // Lv 19
  34500, // Lv 20
  41500, // Lv 21
  49700, // Lv 22
  59300, // Lv 23
  70500, // Lv 24
  83500, // Lv 25
];

export const PLAYER_LEVEL_MILESTONE_CHESTS: Record<number, ChestTier> = {
  2: 'silver',
  3: 'gold',
  5: 'obsidian',
  8: 'gold',
  10: 'obsidian',
  12: 'obsidian',
  15: 'obsidian',
  18: 'obsidian',
  20: 'obsidian',
  22: 'obsidian',
  25: 'obsidian',
};

const CARD_UPGRADE_COPIES: readonly number[] = [2, 4, 10, 20, 40, 80, 150, 250, 400];

const CARD_UPGRADE_GOLD: readonly number[] = [20, 50, 120, 250, 500, 950, 1600, 2600, 4000];

const CARD_UPGRADE_XP: readonly number[] = [10, 20, 35, 60, 100, 160, 250, 380, 550];

export function clampPlayerLevel(level: number): number {
  if (!Number.isFinite(level)) return PLAYER_MIN_LEVEL;
  return Math.max(PLAYER_MIN_LEVEL, Math.min(PLAYER_MAX_LEVEL, Math.floor(level)));
}

export function clampCardLevel(level: number): number {
  if (!Number.isFinite(level)) return CARD_MIN_LEVEL;
  return Math.max(CARD_MIN_LEVEL, Math.min(CARD_MAX_LEVEL, Math.floor(level)));
}

export function getPlayerLevelFromXp(xp: number): number {
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  let level = PLAYER_MIN_LEVEL;
  for (let i = 0; i < PLAYER_XP_THRESHOLDS.length; i++) {
    if (safeXp >= PLAYER_XP_THRESHOLDS[i]!) {
      level = i + 1;
    } else {
      break;
    }
  }
  return clampPlayerLevel(level);
}

export function getPlayerXpProgress(xp: number): PlayerXpProgress {
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const level = getPlayerLevelFromXp(safeXp);
  const levelFloorXp = PLAYER_XP_THRESHOLDS[level - 1] ?? 0;
  const nextLevelXp =
    level < PLAYER_MAX_LEVEL ? (PLAYER_XP_THRESHOLDS[level] ?? null) : null;

  if (nextLevelXp === null) {
    return {
      level,
      totalXp: safeXp,
      levelFloorXp,
      nextLevelXp: null,
      xpIntoLevel: safeXp - levelFloorXp,
      xpForNextLevel: 0,
      progressRatio: 1,
      isMaxLevel: true,
    };
  }

  const xpIntoLevel = Math.max(0, safeXp - levelFloorXp);
  const xpForNextLevel = Math.max(1, nextLevelXp - levelFloorXp);
  const progressRatio = Math.max(0, Math.min(1, xpIntoLevel / xpForNextLevel));

  return {
    level,
    totalXp: safeXp,
    levelFloorXp,
    nextLevelXp,
    xpIntoLevel,
    xpForNextLevel,
    progressRatio,
    isMaxLevel: false,
  };
}

export function getTowerMaxHpForPlayerLevel(playerLevel: number): number {
  const lv = clampPlayerLevel(playerLevel);
  return Math.round(TOWERS[0].maxHp * (1 + 0.06 * (lv - 1)));
}

export function getTowerDamageForPlayerLevel(playerLevel: number): number {
  const lv = clampPlayerLevel(playerLevel);
  return Math.round(TOWER_DAMAGE * (1 + 0.05 * (lv - 1)));
}

export function getCardStatMultiplier(level: number): number {
  const lv = clampCardLevel(level);
  return Math.pow(1.08, lv - 1);
}

/**
 * Maps a player level (1..25) to the realistic card level expected at that stage
 * of progression (e.g. player Lv 14-15 -> cards Lv 6).
 */
export function getExpectedCardLevelForPlayerLevel(playerLevel: number): number {
  const lv = clampPlayerLevel(playerLevel);
  if (lv <= 2) return 1;
  if (lv <= 5) return 2;
  if (lv <= 8) return 3;
  if (lv <= 10) return 4;
  if (lv <= 13) return 5;
  if (lv <= 15) return 6;
  if (lv <= 18) return 7;
  if (lv <= 21) return 8;
  if (lv <= 23) return 9;
  return 10;
}

export function getScaledCharacterStats(
  def: CharacterDef,
  level = CARD_MIN_LEVEL
): ScaledCharacterStats {
  const clamped = clampCardLevel(level);
  const multiplier = getCardStatMultiplier(clamped);

  return {
    level: clamped,
    multiplier,
    hp: Math.round(def.stats.hp * multiplier),
    damage: Math.round(def.stats.damage * multiplier),
    healAmount:
      def.behaviors?.healAmount !== undefined
        ? Math.round(def.behaviors.healAmount * multiplier)
        : undefined,
    passiveSelfHealPerSec:
      def.behaviors?.passiveSelfHeal?.healPerSec !== undefined
        ? Math.round(def.behaviors.passiveSelfHeal.healPerSec * multiplier)
        : undefined,
    overhealShieldAmount:
      def.behaviors?.overhealShield?.amount !== undefined
        ? Math.round(def.behaviors.overhealShield.amount * multiplier)
        : undefined,
    overhealMaxShield:
      def.behaviors?.overhealShield?.maxShield !== undefined
        ? Math.round(def.behaviors.overhealShield.maxShield * multiplier)
        : undefined,
    shieldHp:
      def.ultimate?.shieldHp !== undefined
        ? Math.round(def.ultimate.shieldHp * multiplier)
        : undefined,
    poisonDps:
      def.ultimate?.poisonDps !== undefined
        ? Math.round(def.ultimate.poisonDps * multiplier)
        : undefined,
    auraDps:
      def.ultimate?.auraDps !== undefined
        ? Math.round(def.ultimate.auraDps * multiplier)
        : undefined,
  };
}

export function getCardUpgradeCost(currentLevel: number): CardUpgradeCost | null {
  const lv = clampCardLevel(currentLevel);
  if (lv >= CARD_MAX_LEVEL) return null;
  const idx = lv - 1;
  const copies = CARD_UPGRADE_COPIES[idx];
  const royalGold = CARD_UPGRADE_GOLD[idx];
  const xpGain = CARD_UPGRADE_XP[idx];
  if (copies === undefined || royalGold === undefined || xpGain === undefined) {
    return null;
  }
  return { copies, royalGold, xpGain };
}

export function canUpgradeCard(
  card: Pick<PlayerCardState, 'level' | 'copies'> | null | undefined,
  royalGold: number
): boolean {
  if (!card) return false;
  const cost = getCardUpgradeCost(card.level);
  if (!cost) return false;
  return card.copies >= cost.copies && royalGold >= cost.royalGold;
}
