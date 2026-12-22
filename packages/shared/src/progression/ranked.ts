import { getSelectableVersusArenas } from '../arenas/registry.js';
import type { ArenaId } from '../arenas/types.js';
import type { TeamId } from '../engine/types.js';
import { clampCardLevel, clampPlayerLevel } from './scaling.js';
import type { ChestTier, PlayerChestState } from './types.js';

export type LeagueId =
  | 'wooden'
  | 'bronze'
  | 'iron'
  | 'royal_gold'
  | 'obsidian'
  | 'transcendent';

export interface LeagueDef {
  id: LeagueId;
  name: string;
  shortName: string;
  minTrophies: number;
  cardLevelCap: number;
  playerLevelCap: number;
  victoryChestTier: ChestTier;
  promotionCrystals: number;
  accentHex: string;
  secondaryHex: string;
  bgHex: string;
}

export const LEAGUES: readonly LeagueDef[] = [
  {
    id: 'wooden',
    name: 'Ligue Bois',
    shortName: 'Bois',
    minTrophies: 0,
    cardLevelCap: 3,
    playerLevelCap: 4,
    victoryChestTier: 'wooden',
    promotionCrystals: 0,
    accentHex: '#C89B3C',
    secondaryHex: '#785A28',
    bgHex: '#24170D',
  },
  {
    id: 'bronze',
    name: 'Ligue Bronze',
    shortName: 'Bronze',
    minTrophies: 300,
    cardLevelCap: 4,
    playerLevelCap: 6,
    victoryChestTier: 'wooden',
    promotionCrystals: 2,
    accentHex: '#EA8C38',
    secondaryHex: '#9A4A12',
    bgHex: '#2B180C',
  },
  {
    id: 'iron',
    name: 'Ligue Fer',
    shortName: 'Fer',
    minTrophies: 600,
    cardLevelCap: 5,
    playerLevelCap: 8,
    victoryChestTier: 'silver',
    promotionCrystals: 4,
    accentHex: '#CBD5E1',
    secondaryHex: '#64748B',
    bgHex: '#182334',
  },
  {
    id: 'royal_gold',
    name: 'Ligue Or Royal',
    shortName: 'Or Royal',
    minTrophies: 1000,
    cardLevelCap: 7,
    playerLevelCap: 11,
    victoryChestTier: 'silver',
    promotionCrystals: 6,
    accentHex: '#FACC15',
    secondaryHex: '#A16207',
    bgHex: '#2D2207',
  },
  {
    id: 'obsidian',
    name: 'Ligue Obsidienne',
    shortName: 'Obsidienne',
    minTrophies: 1500,
    cardLevelCap: 9,
    playerLevelCap: 13,
    victoryChestTier: 'gold',
    promotionCrystals: 10,
    accentHex: '#C084FC',
    secondaryHex: '#6B21A8',
    bgHex: '#221036',
  },
  {
    id: 'transcendent',
    name: 'Ligue Transcendante',
    shortName: 'Transcendant',
    minTrophies: 2100,
    cardLevelCap: 10,
    playerLevelCap: 15,
    victoryChestTier: 'gold',
    promotionCrystals: 15,
    accentHex: '#0AC8B9',
    secondaryHex: '#0E7490',
    bgHex: '#082E3A',
  },
] as const;

export const RANKED_SEARCH_WINDOWS = [
  { maxWaitSec: 10, window: 100 },
  { maxWaitSec: 25, window: 250 },
  { maxWaitSec: 40, window: 500 },
  { maxWaitSec: Infinity, window: Infinity },
] as const;

export const RANKED_REMATCH_COOLDOWN_SEC = 30;
export const RANKED_RECENT_OPPONENT_TTL_MS = 10 * 60 * 1000;
export const QUICK_DAILY_REWARD_CAP = 10;
export const RANKED_DAILY_CHEST_CAP = 5;

export type MatchOutcome = 'victory' | 'defeat' | 'draw';

export const RANKED_MATCH_REWARDS: Record<
  MatchOutcome,
  { royalGold: number; xp: number }
> = {
  victory: { royalGold: 35, xp: 25 },
  draw: { royalGold: 18, xp: 14 },
  defeat: { royalGold: 12, xp: 10 },
};

export const QUICK_MATCH_REWARDS: Record<
  MatchOutcome,
  { royalGold: number; xp: number }
> = {
  victory: { royalGold: 15, xp: 12 },
  draw: { royalGold: 10, xp: 8 },
  defeat: { royalGold: 8, xp: 6 },
};

export interface SeasonInfo {
  id: string;
  name: string;
  startsAt: number;
  endsAt: number;
  isActive: boolean;
}

export const DEFAULT_SEASON: SeasonInfo = {
  id: 'season-1',
  name: 'Saison 1 — L’Avènement Royal',
  startsAt: 1767225600000,
  endsAt: 1798761600000,
  isActive: true,
};

export interface MatchRewardPayload {
  matchId: string;
  mode: 'ranked' | 'quick' | 'pve';
  arenaId: ArenaId;
  outcome: MatchOutcome;
  trophyDelta: number;
  previousTrophies: number;
  newTrophies: number;
  previousLeagueId: LeagueId;
  newLeagueId: LeagueId;
  promoted: boolean;
  promotionCrystals: number;
  royalGold: number;
  xp: number;
  leveledUpPlayer: boolean;
  newPlayerLevel: number;
  grantedChest: PlayerChestState | null;
  grantedMilestoneChests: PlayerChestState[];
  dailyCapReached: boolean;
  levelCapApplied: number | null;
  pveStageId?: string;
  pveStars?: number;
  pveIsFirstClear?: boolean;
  transcendentCrystals?: number;
  grantedSkinId?: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarId: string;
  isGuest: boolean;
  trophies: number;
  bestTrophies: number;
  leagueId: LeagueId;
  level: number;
}

export interface LeaderboardResponse {
  season: SeasonInfo;
  entries: LeaderboardEntry[];
  myRank: number | null;
  myEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

export interface MatchHistoryItem {
  id: string;
  mode: 'ranked' | 'quick' | 'private';
  arenaId: ArenaId;
  seasonId: string | null;
  outcome: MatchOutcome;
  trophyDelta: number;
  durationSec: number;
  finishedAt: number;
  opponent: {
    userId: string | null;
    displayName: string;
    avatarId: string;
    leagueId: LeagueId;
  };
}

export interface MatchHistoryResponse {
  matches: MatchHistoryItem[];
}

export function isValidLeagueId(id: unknown): id is LeagueId {
  return typeof id === 'string' && LEAGUES.some((l) => l.id === id);
}

export function getLeagueById(id: string | null | undefined): LeagueDef {
  if (id) {
    const found = LEAGUES.find((l) => l.id === id);
    if (found) return found;
  }
  return LEAGUES[0]!;
}

export function getLeagueIndex(id: LeagueId): number {
  const idx = LEAGUES.findIndex((l) => l.id === id);
  return idx >= 0 ? idx : 0;
}

export function getLeagueForTrophies(trophies: number): LeagueDef {
  const safe = Number.isFinite(trophies) ? Math.max(0, Math.floor(trophies)) : 0;
  let current = LEAGUES[0]!;
  for (const league of LEAGUES) {
    if (safe >= league.minTrophies) {
      current = league;
    } else {
      break;
    }
  }
  return current;
}

export function getNextLeague(leagueId: LeagueId): LeagueDef | null {
  const idx = getLeagueIndex(leagueId);
  return LEAGUES[idx + 1] ?? null;
}

export function getRankedLevelCapForMatch(
  p0Trophies: number,
  p1Trophies: number
): { league: LeagueDef; cardLevelCap: number; playerLevelCap: number } {
  const r0 = Number.isFinite(p0Trophies) ? Math.max(0, Math.floor(p0Trophies)) : 0;
  const r1 = Number.isFinite(p1Trophies) ? Math.max(0, Math.floor(p1Trophies)) : 0;
  const avg = Math.round((r0 + r1) / 2);
  const league = getLeagueForTrophies(avg);
  return {
    league,
    cardLevelCap: league.cardLevelCap,
    playerLevelCap: league.playerLevelCap,
  };
}

export function capCardLevels(
  cardLevels: Record<string, number>,
  cardLevelCap: number
): Record<string, number> {
  const safeCap = clampCardLevel(cardLevelCap);
  const out: Record<string, number> = {};
  for (const [cardId, lv] of Object.entries(cardLevels)) {
    out[cardId] = Math.min(safeCap, clampCardLevel(lv));
  }
  return out;
}

export function capPlayerLevel(playerLevel: number, playerLevelCap: number): number {
  const safeCap = clampPlayerLevel(playerLevelCap);
  return Math.min(safeCap, clampPlayerLevel(playerLevel));
}

export function selectRankedArenaForTrophies(
  p0Trophies: number,
  p1Trophies: number
): ArenaId {
  const r0 = Number.isFinite(p0Trophies) ? Math.max(0, Math.floor(p0Trophies)) : 0;
  const r1 = Number.isFinite(p1Trophies) ? Math.max(0, Math.floor(p1Trophies)) : 0;
  const avgTrophies = Math.round((r0 + r1) / 2);

  const versusArenas = getSelectableVersusArenas()
    .slice()
    .sort((a, b) => a.requiredTrophies - b.requiredTrophies);

  let chosen: ArenaId = versusArenas[0]?.id ?? 'royal_courtyard';
  for (const arena of versusArenas) {
    if (avgTrophies >= arena.requiredTrophies) {
      chosen = arena.id;
    } else {
      break;
    }
  }
  return chosen;
}

export function calculateRankedTrophyDeltas(
  p0Trophies: number,
  p1Trophies: number,
  winner: TeamId | 'draw'
): {
  p0Delta: number;
  p1Delta: number;
  p0NewTrophies: number;
  p1NewTrophies: number;
} {
  const r0 = Number.isFinite(p0Trophies) ? Math.max(0, Math.floor(p0Trophies)) : 0;
  const r1 = Number.isFinite(p1Trophies) ? Math.max(0, Math.floor(p1Trophies)) : 0;

  const E0 = 1 / (1 + Math.pow(10, (r1 - r0) / 400));
  const E1 = 1 - E0;
  const K = 48;

  let p0NewTrophies = r0;
  let p1NewTrophies = r1;

  if (winner === 0) {
    const gain = Math.max(12, Math.min(42, Math.round(K * (1 - E0))));
    const defeatGain = Math.max(4, Math.min(8, Math.round(10 * (1 - E1))));
    p0NewTrophies = r0 + gain;
    p1NewTrophies = r1 + defeatGain;
  } else if (winner === 1) {
    const gain = Math.max(12, Math.min(42, Math.round(K * (1 - E1))));
    const defeatGain = Math.max(4, Math.min(8, Math.round(10 * (1 - E0))));
    p1NewTrophies = r1 + gain;
    p0NewTrophies = r0 + defeatGain;
  } else {
    const shift =
      Math.abs(r0 - r1) < 50
        ? 0
        : Math.max(-6, Math.min(6, Math.round(16 * (0.5 - E0))));
    p0NewTrophies = Math.max(0, r0 + shift);
    p1NewTrophies = Math.max(0, r1 - shift);
  }

  return {
    p0Delta: p0NewTrophies - r0,
    p1Delta: p1NewTrophies - r1,
    p0NewTrophies,
    p1NewTrophies,
  };
}

export function getRankedSearchWindow(waitSec: number): number {
  const safeWait = Number.isFinite(waitSec) ? Math.max(0, waitSec) : 0;
  if (safeWait < 10) return 100;
  if (safeWait < 25) return 250;
  if (safeWait < 40) return 500;
  return Infinity;
}

export interface RankedQueueCandidate {
  userId: string;
  trophies: number;
  joinedAt: number;
  lastOpponentId?: string | null;
}

export function canPairRankedPlayers(
  a: RankedQueueCandidate,
  b: RankedQueueCandidate,
  nowMs: number
): boolean {
  if (!a.userId || !b.userId || a.userId === b.userId) return false;

  const waitA = Math.max(0, (nowMs - a.joinedAt) / 1000);
  const waitB = Math.max(0, (nowMs - b.joinedAt) / 1000);
  const allowedWindow = Math.max(
    getRankedSearchWindow(waitA),
    getRankedSearchWindow(waitB)
  );

  if (Math.abs(a.trophies - b.trophies) > allowedWindow) {
    return false;
  }

  const isRecentRematch =
    a.lastOpponentId === b.userId || b.lastOpponentId === a.userId;
  if (isRecentRematch && Math.min(waitA, waitB) < RANKED_REMATCH_COOLDOWN_SEC) {
    return false;
  }

  return true;
}
