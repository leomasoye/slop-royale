import type { PlayerProfile } from '../profile.js';
import type { InventoryItemId, KeyItemId } from './items.js';

export type ChestTier = 'wooden' | 'silver' | 'gold' | 'obsidian' | 'crystal' | 'legendary';

export interface PlayerInventoryItem {
  itemId: InventoryItemId;
  quantity: number;
  updatedAt: number;
}

export interface ChestOpenOptions {
  useUpgradeKey?: boolean;
  chosenCardId?: string | null;
}

export interface ChestKeyDropReward {
  itemId: KeyItemId;
  quantity: number;
}

export interface ChestAppliedKeys {
  upgradeKey?: boolean;
  choiceKeyCardId?: string | null;
  crystalKey?: boolean;
}

export interface PlayerCardState {
  cardId: string;
  level: number;
  copies: number;
  unlockedAt: number;
}

export interface PlayerChestState {
  id: string;
  tier: ChestTier;
  source: string;
  createdAt: number;
  openedAt: number | null;
}

export interface DailyChestStatus {
  claimDate: string;
  claimedToday: boolean;
  nextResetAt: number;
}

export interface ChestCardReward {
  cardId: string;
  copies: number;
  isNewUnlock: boolean;
  totalCopies: number;
  level: number;
  isChosen?: boolean;
}

export interface ChestSkinReward {
  skinId: string;
  characterId: string;
  isDuplicate: boolean;
}

export interface ChestOpenReward {
  chestId: string;
  tier: ChestTier;
  source: string;
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  cards: ChestCardReward[];
  skin?: ChestSkinReward | null;
  bonusKey?: ChestKeyDropReward | null;
  appliedKeys?: ChestAppliedKeys;
  idempotencyKey: string;
}

export interface CardUpgradeCost {
  copies: number;
  royalGold: number;
  xpGain: number;
}

export interface ScaledCharacterStats {
  level: number;
  multiplier: number;
  hp: number;
  damage: number;
  healAmount?: number;
  passiveSelfHealPerSec?: number;
  overhealShieldAmount?: number;
  overhealMaxShield?: number;
  shieldHp?: number;
  poisonDps?: number;
  auraDps?: number;
}

export interface PlayerXpProgress {
  level: number;
  totalXp: number;
  levelFloorXp: number;
  nextLevelXp: number | null;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressRatio: number;
  isMaxLevel: boolean;
}

export interface ProgressionSnapshotResponse {
  profile: PlayerProfile;
  recentOpenedChests: PlayerChestState[];
}

export interface ChestOpenResponse {
  profile: PlayerProfile;
  reward: ChestOpenReward;
}

export interface CardUpgradeResponse {
  profile: PlayerProfile;
  card: PlayerCardState;
  cost: CardUpgradeCost;
  leveledUpPlayer: boolean;
  grantedMilestoneChests: PlayerChestState[];
}
