import type { BotDifficulty } from '../engine/types.js';
import type { PlayerProfile } from '../profile.js';
import type { MatchOutcome } from '../progression/ranked.js';
import type { ChestTier, PlayerChestState } from '../progression/types.js';

export type QuestCategory = 'daily' | 'milestone';

export interface QuestRewardDef {
  royalGold: number;
  transcendentCrystals: number;
  xp: number;
  chestTier?: ChestTier;
  skinId?: string;
}

export interface QuestDef {
  id: string;
  category: QuestCategory;
  title: string;
  description: string;
  target: number;
  reward: QuestRewardDef;
  accentColor: string;
  badgeLabel: string;
}

export interface QuestView extends QuestDef {
  periodKey: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
  claimedAt: number | null;
  expiresAt: number | null;
}

export interface QuestsResponse {
  dailyResetAt: number;
  periodDate: string;
  claimableCount: number;
  quests: QuestView[];
}

export interface QuestClaimResponse {
  profile: PlayerProfile;
  questId: string;
  periodKey: string;
  reward: QuestRewardDef;
  grantedChest: PlayerChestState | null;
  grantedMilestoneChests: PlayerChestState[];
  grantedSkinId?: string | null;
  leveledUpPlayer: boolean;
  quests: QuestsResponse;
}

export interface SoloQuestReportPayload {
  difficulty: BotDifficulty;
  outcome: MatchOutcome;
  durationSec: number;
}
