import type { ArenaId } from '../arenas/types.js';
import type { BotDifficulty, PlayerMatchStats, TeamId } from '../engine/types.js';

export type BalanceDeckPoolMode = 'viable' | 'all';

export type BalanceVerdict =
  | 'OP (Nerf)'
  | 'Fort (Surveiller)'
  | 'Dépendant Synergie'
  | 'Équilibré'
  | 'Sous-performant'
  | 'Faible (Buff)';

export interface VersusSimMatchOptions {
  arenaId?: ArenaId;
  seed?: number;
  difficulty?: BotDifficulty;
  difficulties?: [BotDifficulty, BotDifficulty];
  cardLevel?: number;
  playerLevel?: number;
  normalizeLevels?: boolean;
  dt?: number;
  maxSimSec?: number;
}

export interface VersusSimMatchResult {
  winner: TeamId | 'draw';
  arenaId: ArenaId;
  durationSec: number;
  isOvertime: boolean;
  towerHp: [number, number];
  towerHpRatio: [number, number];
  decks: [string[], string[]];
  stats: [PlayerMatchStats, PlayerMatchStats];
}

export interface MatchPairTask {
  pairIndex: number;
  deckA: string[];
  deckB: string[];
  arenaId: ArenaId;
  seed: number;
}

export interface MatchPairResult {
  pairIndex: number;
  arenaId: ArenaId;
  deckA: string[];
  deckB: string[];
  match1: VersusSimMatchResult;
  match2: VersusSimMatchResult;
}

export interface ArenaWinRateEntry {
  arenaId: ArenaId;
  arenaName: string;
  games: number;
  winRate: number;
}

export interface CardMatchupRef {
  cardId: string;
  name: string;
  games: number;
  winRate: number;
}

export interface CardSynergyRef {
  partnerId: string;
  partnerName: string;
  gamesTogether: number;
  winRateTogether: number;
  synergyLift: number;
}

export interface CardBalanceMetrics {
  cardId: string;
  name: string;
  roleTag: string;
  cost: number;
  nonMirrorGames: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  ci95: number;
  poolShare: number;
  avgCardsPlayed: number;
  valuePerBronze: number;
  avgDamageDealt: number;
  avgTowerDamage: number;
  avgDamageTanked: number;
  avgHealingDone: number;
  avgKills: number;
  avgUltimatesUsed: number;
  ultsPerPlay: number;
  bestPartner: CardSynergyRef | null;
  worstCounter: CardMatchupRef | null;
  bestTarget: CardMatchupRef | null;
  arenaSpread: number;
  byArena: ArenaWinRateEntry[];
  verdict: BalanceVerdict;
}

export interface PairSynergyMetrics {
  cardA: string;
  cardB: string;
  nameA: string;
  nameB: string;
  gamesTogether: number;
  winRateTogether: number;
  winRateAWithoutB: number;
  winRateBWithoutA: number;
  synergyLift: number;
  additiveInteraction: number;
}

export interface DeckPerformanceMetrics {
  deckKey: string;
  cards: string[];
  avgCost: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgTowerHpDiffPct: number;
}

export interface ArenaBalanceBreakdown {
  arenaId: ArenaId;
  arenaName: string;
  matches: number;
  avgDurationSec: number;
  drawRate: number;
  overtimeRate: number;
}

export interface StaticCardBreakpoint {
  cardId: string;
  name: string;
  cost: number;
  level: number;
  hp: number;
  damage: number;
  attackInterval: number;
  dps: number;
  hpPerBronze: number;
  dpsPerBronze: number;
  towerShotsToKill: number;
  hpToNextTowerShot: number;
  hpDropToPrevTowerShot: number;
  damageRequiredForUlt: number | null;
  attacksRequiredForUlt: number | null;
}

export interface HeadToHeadSummary {
  deckA: string[];
  deckB: string[];
  arenaId: ArenaId;
  pairs: number;
  matches: number;
  deckAWins: number;
  deckBWins: number;
  draws: number;
  deckAWinRate: number;
  deckBWinRate: number;
  avgDurationSec: number;
  avgTowerHpDiffPct: number;
}

export interface BalanceSimulationOptions {
  pairs?: number;
  poolMode?: BalanceDeckPoolMode;
  arenas?: ArenaId[];
  difficulty?: BotDifficulty;
  cardLevel?: number;
  playerLevel?: number;
  normalizeLevels?: boolean;
  seed?: number;
  focusCardId?: string;
  dt?: number;
  maxSimSec?: number;
}

export interface BalanceSimulationReport {
  generatedAt: string;
  seed: number;
  poolMode: BalanceDeckPoolMode;
  poolSize: number;
  totalPairs: number;
  totalMatches: number;
  difficulty: BotDifficulty;
  cardLevel: number;
  playerLevel: number;
  arenas: ArenaId[];
  avgDurationSec: number;
  drawRate: number;
  overtimeRate: number;
  cards: CardBalanceMetrics[];
  synergies: PairSynergyMetrics[];
  antiSynergies: PairSynergyMetrics[];
  matchupMatrix: Record<string, Record<string, { games: number; winRate: number }>>;
  topDecks: DeckPerformanceMetrics[];
  bottomDecks: DeckPerformanceMetrics[];
  arenaBreakdown: ArenaBalanceBreakdown[];
  breakpoints: StaticCardBreakpoint[];
}
