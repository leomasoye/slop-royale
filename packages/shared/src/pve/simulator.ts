import { getArenaDef } from '../arenas/registry.js';
import { generateBotDeck } from '../deck.js';
import { createBotState, stepTrainingBotForTeam } from '../engine/bot.js';
import { createInitialGameState, stepSimulation } from '../engine/simulation.js';
import type { BotDifficulty } from '../engine/types.js';
import { getExpectedCardLevelForPlayerLevel } from '../progression/scaling.js';
import { computePveStars, getPveStageDef } from './stages.js';
import type { PveStageKind } from './types.js';

export interface PveSimMatchOptions {
  difficulty?: BotDifficulty;
  cardLevel?: number;
  playerLevel?: number;
  deck?: string[];
  seed?: number;
  dt?: number;
  maxSimSec?: number;
  pveAware?: boolean;
}

export interface PveSimMatchResult {
  stageId: string;
  won: boolean;
  stars: number;
  durationSec: number;
  timeRemaining: number;
  towerHpRatio: number;
  bossHpRatio: number | null;
  baseHpRatio: number | null;
  lossReason: 'none' | 'tower_destroyed' | 'timeout';
  fatalWave: number | null;
  bossPhaseReached: number | null;
  cardsPlayed: number;
  ultimatesUsed: number;
  unitsKilled: number;
  deck: string[];
}

export interface PveSimBatchSummary {
  stageId: string;
  stageTitle: string;
  kind: PveStageKind;
  recommendedLevel: number;
  cardLevel: number;
  playerLevel: number;
  difficulty: BotDifficulty;
  runs: number;
  wins: number;
  losses: number;
  winRate: number;
  avgStars: number;
  avgStarsOnWin: number;
  starCounts: [number, number, number, number];
  avgDurationSec: number;
  avgTimeRemainingOnWinSec: number;
  avgTowerHpPctOnWin: number;
  avgBossHpLeftPctOnLoss: number | null;
  avgCardsPlayed: number;
  avgUltimatesUsed: number;
  avgUnitsKilled: number;
}

/**
 * Simulates a single Solo PvE match with the bot playing as Team 0.
 */
export function simulatePveMatch(
  stageId: string,
  options?: PveSimMatchOptions
): PveSimMatchResult {
  const stage = getPveStageDef(stageId);
  if (!stage) {
    throw new Error(`Unknown PvE stage: ${stageId}`);
  }

  const difficulty: BotDifficulty = options?.difficulty ?? 'god';
  const playerLevel = options?.playerLevel ?? stage.recommendedLevel;
  const cardLevel =
    options?.cardLevel ?? getExpectedCardLevelForPlayerLevel(playerLevel);
  const deck = options?.deck ? [...options.deck] : generateBotDeck(difficulty);
  const dt = options?.dt ?? 0.05;
  const maxSimSec = options?.maxSimSec ?? 240;

  const cardLevels: Record<string, number> = {};
  for (const id of deck) {
    cardLevels[id] = cardLevel;
  }

  const state = createInitialGameState([deck, undefined], {
    pveStageId: stageId,
    arenaSeed: options?.seed,
    cardLevels: [cardLevels, undefined],
    playerLevels: [playerLevel, 1],
    normalizeLevels: false,
  });

  const bot = createBotState();
  const maxSteps = Math.ceil(maxSimSec / dt);
  const pveAware = options?.pveAware ?? true;
  let steps = 0;

  while (state.status === 'playing' && steps < maxSteps) {
    stepTrainingBotForTeam(state, bot, dt, difficulty, 0, { pveAware });
    stepSimulation(state, dt);
    steps++;
  }

  const won = state.status === 'finished' && state.winner === 0;
  const stars = won ? computePveStars(stage, state) : 0;
  const durationSec = Math.round(steps * dt * 100) / 100;
  const noTowers = Boolean(getArenaDef(state.arenaId).noTowers);
  const towerHpRatio = noTowers
    ? 1
    : Math.max(0, state.towers[0].hp / Math.max(1, state.towers[0].maxHp));
  const bossHpRatio =
    stage.kind === 'boss_raid' || stage.kind === 'double_relic' || stage.kind === 'plant_hunt'
      ? Math.max(
          0,
          (state.pveState?.bossHp ?? 0) /
            Math.max(1, state.pveState?.bossMaxHp ?? 1)
        )
      : null;
  const baseHpRatio =
    stage.kind === 'base_assault'
      ? Math.max(0, state.towers[1].hp / Math.max(1, state.towers[1].maxHp))
      : null;
  const lossReason: 'none' | 'tower_destroyed' | 'timeout' = won
    ? 'none'
    : !noTowers && state.towers[0].hp <= 0
      ? 'tower_destroyed'
      : 'timeout';
  const fatalWave =
    !won && (stage.kind === 'wave_defense' || stage.kind === 'survival')
      ? (state.pveState?.currentWave ?? null)
      : null;
  const bossPhaseReached =
    stage.kind === 'boss_raid' || stage.kind === 'double_relic'
      ? (state.pveState?.bossPhase ?? 1)
      : null;

  const stats = state.players[0].stats;
  return {
    stageId,
    won,
    stars,
    durationSec,
    timeRemaining: Math.round(state.timeRemaining * 100) / 100,
    towerHpRatio,
    bossHpRatio,
    baseHpRatio,
    lossReason,
    fatalWave,
    bossPhaseReached,
    cardsPlayed: stats.cardsPlayed,
    ultimatesUsed: stats.ultimatesUsed,
    unitsKilled: stats.unitsKilled,
    deck,
  };
}

/**
 * Runs a batch of Solo PvE simulations for a given stage and aggregates statistics.
 */
export function simulatePveStageBatch(
  stageId: string,
  runs = 30,
  options?: Omit<PveSimMatchOptions, 'seed'> & { baseSeed?: number }
): PveSimBatchSummary {
  const stage = getPveStageDef(stageId);
  if (!stage) {
    throw new Error(`Unknown PvE stage: ${stageId}`);
  }

  const difficulty: BotDifficulty = options?.difficulty ?? 'god';
  const playerLevel = options?.playerLevel ?? stage.recommendedLevel;
  const cardLevel =
    options?.cardLevel ?? getExpectedCardLevelForPlayerLevel(playerLevel);
  const baseSeed = options?.baseSeed ?? 0x1337_cafe;

  const starCounts: [number, number, number, number] = [0, 0, 0, 0];
  let wins = 0;
  let totalStars = 0;
  let totalDuration = 0;
  let totalTimeRemainingOnWin = 0;
  let totalTowerHpOnWin = 0;
  let totalBossHpOnLoss = 0;
  let bossLossCount = 0;
  let totalCardsPlayed = 0;
  let totalUltimatesUsed = 0;
  let totalUnitsKilled = 0;

  for (let i = 0; i < runs; i++) {
    const seed = (baseSeed + i * 7919) >>> 0;
    const res = simulatePveMatch(stageId, {
      ...options,
      difficulty,
      cardLevel,
      playerLevel,
      seed,
    });

    const clampedStars = Math.max(0, Math.min(3, res.stars)) as 0 | 1 | 2 | 3;
    starCounts[clampedStars] += 1;
    totalStars += clampedStars;
    totalDuration += res.durationSec;
    totalCardsPlayed += res.cardsPlayed;
    totalUltimatesUsed += res.ultimatesUsed;
    totalUnitsKilled += res.unitsKilled;

    if (res.won) {
      wins += 1;
      totalTimeRemainingOnWin += res.timeRemaining;
      totalTowerHpOnWin += res.towerHpRatio;
    } else if (res.bossHpRatio !== null) {
      totalBossHpOnLoss += res.bossHpRatio;
      bossLossCount += 1;
    }
  }

  const safeRuns = Math.max(1, runs);
  const losses = runs - wins;

  return {
    stageId,
    stageTitle: stage.title,
    kind: stage.kind,
    recommendedLevel: stage.recommendedLevel,
    cardLevel,
    playerLevel,
    difficulty,
    runs,
    wins,
    losses,
    winRate: Math.round((wins / safeRuns) * 1000) / 10,
    avgStars: Math.round((totalStars / safeRuns) * 100) / 100,
    avgStarsOnWin:
      wins > 0 ? Math.round((totalStars / wins) * 100) / 100 : 0,
    starCounts,
    avgDurationSec: Math.round((totalDuration / safeRuns) * 10) / 10,
    avgTimeRemainingOnWinSec:
      wins > 0 ? Math.round((totalTimeRemainingOnWin / wins) * 10) / 10 : 0,
    avgTowerHpPctOnWin:
      wins > 0 ? Math.round((totalTowerHpOnWin / wins) * 1000) / 10 : 0,
    avgBossHpLeftPctOnLoss:
      bossLossCount > 0
        ? Math.round((totalBossHpOnLoss / bossLossCount) * 1000) / 10
        : null,
    avgCardsPlayed: Math.round((totalCardsPlayed / safeRuns) * 10) / 10,
    avgUltimatesUsed: Math.round((totalUltimatesUsed / safeRuns) * 10) / 10,
    avgUnitsKilled: Math.round((totalUnitsKilled / safeRuns) * 10) / 10,
  };
}
