import type { BotDifficulty, PlayerMatchStats } from '../engine/types.js';
import type { PlayerProfile } from '../profile.js';
import type { MatchOutcome } from '../progression/ranked.js';
import type { ChestTier, PlayerChestState } from '../progression/types.js';

export type QuestCategory = 'daily' | 'milestone';

export type MilestoneMetric =
  | { kind: 'pve_chapter_stars'; chapterId: string }
  | { kind: 'pve_stage_clear'; stageId: string }
  | { kind: 'best_trophies' }
  | { kind: 'owned_cards' }
  | { kind: 'max_card_level' }
  | { kind: 'player_level' };

export type QuestMetricCondition =
  | { kind: 'play_matches' }
  | { kind: 'win_matches' }
  | { kind: 'win_vs_knight_plus' }
  | { kind: 'pve_or_online' }
  | { kind: 'cast_ultimates' }
  | { kind: 'deploy_troops' }
  | { kind: 'total_damage' }
  | { kind: 'tower_damage' }
  | { kind: 'kill_units' }
  | { kind: 'spend_bronze' }
  | { kind: 'tank_damage' }
  | { kind: 'char_damage'; characterId: string }
  | { kind: 'char_deploy'; characterId: string }
  | { kind: 'char_kills'; characterId: string }
  | { kind: 'char_ult'; characterId: string };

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
  condition?: QuestMetricCondition;
  chainId?: string;
  tier?: number;
  totalTiers?: number;
  featured?: boolean;
  milestoneMetric?: MilestoneMetric;
}

export interface DailyQuestBonusStatus {
  claimedCount: number;
  requiredCount: number;
  chestTier: ChestTier;
  granted: boolean;
}

export interface QuestView extends QuestDef {
  periodKey: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
  claimedAt: number | null;
  expiresAt: number | null;
}

export interface MilestoneSummary {
  claimedTiers: number;
  totalTiers: number;
}

export interface QuestsResponse {
  dailyResetAt: number;
  periodDate: string;
  claimableCount: number;
  dailyBonus: DailyQuestBonusStatus;
  milestoneSummary?: MilestoneSummary;
  quests: QuestView[];
}

export interface QuestClaimResponse {
  profile: PlayerProfile;
  questId: string;
  periodKey: string;
  reward: QuestRewardDef;
  grantedChest: PlayerChestState | null;
  grantedDailyBonusChest: PlayerChestState | null;
  grantedMilestoneChests: PlayerChestState[];
  grantedSkinId?: string | null;
  leveledUpPlayer: boolean;
  quests: QuestsResponse;
}

export interface SoloQuestReportPayload {
  difficulty: BotDifficulty;
  outcome: MatchOutcome;
  durationSec: number;
  stats?: PlayerMatchStats;
}

export interface MatchQuestEvaluationInput {
  mode: 'solo' | 'quick' | 'ranked' | 'pve';
  outcome: MatchOutcome;
  botDifficulty?: BotDifficulty;
  stats?: PlayerMatchStats | null;
}
