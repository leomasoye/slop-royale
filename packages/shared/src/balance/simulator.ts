import { DEFAULT_ARENA_ID, getArenaDef } from '../arenas/registry.js';
import type { ArenaId } from '../arenas/types.js';
import { CHARACTER_REGISTRY } from '../characters/registry.js';
import { DECK_SIZE } from '../constants.js';
import { getAverageDeckCost } from '../deck.js';
import { createBotState, stepTrainingBotForTeam } from '../engine/bot.js';
import { createInitialGameState, stepSimulation } from '../engine/simulation.js';
import type { BotDifficulty, TeamId } from '../engine/types.js';
import {
  NORMALIZED_CARD_LEVEL,
  NORMALIZED_PLAYER_LEVEL,
  getScaledCharacterStats,
  getTowerDamageForPlayerLevel,
} from '../progression/scaling.js';
import type {
  ArenaBalanceBreakdown,
  ArenaWinRateEntry,
  BalanceDeckPoolMode,
  BalanceSimulationOptions,
  BalanceSimulationReport,
  BalanceVerdict,
  CardBalanceMetrics,
  CardMatchupRef,
  CardSynergyRef,
  DeckPerformanceMetrics,
  HeadToHeadSummary,
  MatchPairResult,
  MatchPairTask,
  PairSynergyMetrics,
  StaticCardBreakpoint,
  VersusSimMatchOptions,
  VersusSimMatchResult,
} from './types.js';

/** Mulberry32 deterministic PRNG in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeededRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function makeDeckKey(deck: readonly string[]): string {
  return [...deck].sort().join('+');
}

function makePairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Enumerates all C(N, DECK_SIZE) unique sorted decks from CHARACTER_REGISTRY (or custom IDs). */
export function enumerateAllDecks(
  cardIds: readonly string[] = Object.keys(CHARACTER_REGISTRY)
): string[][] {
  const sorted = [...new Set(cardIds)].filter((id) => Boolean(CHARACTER_REGISTRY[id])).sort();
  const result: string[][] = [];
  const current: string[] = [];

  function backtrack(start: number): void {
    if (current.length === DECK_SIZE) {
      result.push([...current]);
      return;
    }
    const needed = DECK_SIZE - current.length;
    for (let i = start; i <= sorted.length - needed; i++) {
      current.push(sorted[i]!);
      backtrack(i + 1);
      current.pop();
    }
  }

  backtrack(0);
  return result;
}

/** Checks if a 4-card deck satisfies minimal PvP viability rules. */
export function isViablePvpDeck(deck: readonly string[]): boolean {
  if (deck.length !== DECK_SIZE) return false;
  let hasOffensiveAntiAir = false;
  let hasFrontline = false;
  let pacifistCount = 0;
  let effectiveDeckDps = 0;

  for (const id of deck) {
    const def = CHARACTER_REGISTRY[id];
    if (!def) return false;
    const canAttack = def.stats.damage > 0 && def.behaviors?.canAttackEnemies !== false;
    if (!canAttack) {
      pacifistCount += 1;
    } else {
      if (def.targeting.targets === 'all' || def.targeting.targets === 'air') {
        hasOffensiveAntiAir = true;
      }
      if (def.stats.hp >= 600) {
        hasFrontline = true;
      }
      const baseDps =
        (def.stats.damage / Math.max(0.1, def.stats.attackInterval)) *
        (def.behaviors?.multiTargetCount ?? 1) *
        ((def.behaviors?.splashRadius ?? 0) > 0 ? 1.25 : 1) *
        (def.behaviors?.rampDamage ? 1.35 : 1) *
        (def.behaviors?.allyAuraAttackSpeed ? 1.25 : 1);
      effectiveDeckDps += baseDps;
    }
  }

  if (
    !hasOffensiveAntiAir ||
    !hasFrontline ||
    pacifistCount > 1 ||
    effectiveDeckDps < 260
  ) {
    return false;
  }

  const avgCost = getAverageDeckCost(deck);
  return avgCost >= 2.5 && avgCost <= 5.25;
}

/** Builds either the full 1001-deck space or the viable PvP subset. */
export function buildDeckPool(
  mode: BalanceDeckPoolMode = 'viable',
  cardIds?: readonly string[]
): string[][] {
  const all = enumerateAllDecks(cardIds);
  if (mode === 'all') return all;
  return all.filter(isViablePvpDeck);
}

/** Simulates a single deterministic PvP Bot-vs-Bot match. */
export function simulateVersusMatch(
  deck0: readonly string[],
  deck1: readonly string[],
  options?: VersusSimMatchOptions
): VersusSimMatchResult {
  const arenaId: ArenaId = options?.arenaId ?? DEFAULT_ARENA_ID;
  const seed = (options?.seed ?? 0x510b_0001) >>> 0;
  const normalizeLevels = options?.normalizeLevels ?? true;
  const cardLevel = options?.cardLevel ?? NORMALIZED_CARD_LEVEL;
  const playerLevel = options?.playerLevel ?? NORMALIZED_PLAYER_LEVEL;
  const dt = options?.dt ?? 0.05;
  const maxSimSec = options?.maxSimSec ?? 380;
  const diff0: BotDifficulty = options?.difficulties?.[0] ?? options?.difficulty ?? 'god';
  const diff1: BotDifficulty = options?.difficulties?.[1] ?? options?.difficulty ?? 'god';

  const rngDeck0 = createSeededRng((seed ^ 0x9e3779b9) >>> 0);
  const rngDeck1 = createSeededRng((seed ^ 0x85ebca6b) >>> 0);
  const shuffled0 = shuffleWithSeededRng(deck0, rngDeck0);
  const shuffled1 = shuffleWithSeededRng(deck1, rngDeck1);

  const cardLevels0: Record<string, number> = {};
  const cardLevels1: Record<string, number> = {};
  for (const id of shuffled0) cardLevels0[id] = cardLevel;
  for (const id of shuffled1) cardLevels1[id] = cardLevel;

  const state = createInitialGameState([shuffled0, shuffled1], {
    shuffle: false,
    arenaId,
    arenaSeed: seed,
    normalizeLevels,
    cardLevels: [cardLevels0, cardLevels1],
    playerLevels: [playerLevel, playerLevel],
  });

  const bot0 = createBotState(createSeededRng((seed ^ 0xc2b2ae35) >>> 0));
  const bot1 = createBotState(createSeededRng((seed ^ 0x27d4eb2f) >>> 0));
  const maxSteps = Math.ceil(maxSimSec / dt);
  let steps = 0;

  while (state.status === 'playing' && steps < maxSteps) {
    if ((steps & 1) === 0) {
      stepTrainingBotForTeam(state, bot0, dt, diff0, 0, { pveAware: false });
      stepTrainingBotForTeam(state, bot1, dt, diff1, 1, { pveAware: false });
    } else {
      stepTrainingBotForTeam(state, bot1, dt, diff1, 1, { pveAware: false });
      stepTrainingBotForTeam(state, bot0, dt, diff0, 0, { pveAware: false });
    }
    stepSimulation(state, dt);
    steps += 1;
  }

  let winner: TeamId | 'draw' = state.winner ?? 'draw';
  if (state.status !== 'finished') {
    const hp0 = state.towers[0].hp;
    const hp1 = state.towers[1].hp;
    winner = hp0 === hp1 ? 'draw' : hp0 > hp1 ? 0 : 1;
  }

  const maxHp0 = Math.max(1, state.towers[0].maxHp);
  const maxHp1 = Math.max(1, state.towers[1].maxHp);

  return {
    winner,
    arenaId,
    durationSec: roundTo(steps * dt, 2),
    isOvertime: state.isOvertime,
    towerHp: [Math.max(0, state.towers[0].hp), Math.max(0, state.towers[1].hp)],
    towerHpRatio: [
      Math.max(0, state.towers[0].hp / maxHp0),
      Math.max(0, state.towers[1].hp / maxHp1),
    ],
    decks: [shuffled0, shuffled1],
    stats: [state.players[0].stats, state.players[1].stats],
  };
}

/** Generates stratified symmetric match-pair tasks across the deck pool and arenas. */
export function sampleMatchPairTasks(
  options?: BalanceSimulationOptions
): MatchPairTask[] {
  const poolMode: BalanceDeckPoolMode = options?.poolMode ?? 'viable';
  const pool = buildDeckPool(poolMode);
  if (pool.length < 2) {
    throw new Error(`Deck pool too small (${pool.length}) for mode=${poolMode}`);
  }

  const pairs = Math.max(1, Math.floor(options?.pairs ?? 1500));
  const arenas: ArenaId[] =
    options?.arenas && options.arenas.length > 0 ? options.arenas : [DEFAULT_ARENA_ID];
  const baseSeed = (options?.seed ?? 0x2026_1218) >>> 0;
  const rng = createSeededRng(baseSeed);

  const focusId =
    options?.focusCardId && CHARACTER_REGISTRY[options.focusCardId]
      ? options.focusCardId
      : undefined;

  const focusWith = focusId ? pool.filter((d) => d.includes(focusId)) : [];
  const focusWithout = focusId ? pool.filter((d) => !d.includes(focusId)) : [];
  const canFocusSample =
    Boolean(focusId) && focusWith.length > 0 && focusWithout.length > 0;

  let shuffledPool = shuffleWithSeededRng(pool, rng);
  let poolCursor = 0;

  const nextDeck = (): string[] => {
    if (poolCursor >= shuffledPool.length) {
      shuffledPool = shuffleWithSeededRng(pool, rng);
      poolCursor = 0;
    }
    return shuffledPool[poolCursor++]!;
  };

  let shuffledWith = canFocusSample ? shuffleWithSeededRng(focusWith, rng) : [];
  let withCursor = 0;
  let shuffledWithout = canFocusSample ? shuffleWithSeededRng(focusWithout, rng) : [];
  let withoutCursor = 0;

  const nextFocusWith = (): string[] => {
    if (withCursor >= shuffledWith.length) {
      shuffledWith = shuffleWithSeededRng(focusWith, rng);
      withCursor = 0;
    }
    return shuffledWith[withCursor++]!;
  };
  const nextFocusWithout = (): string[] => {
    if (withoutCursor >= shuffledWithout.length) {
      shuffledWithout = shuffleWithSeededRng(focusWithout, rng);
      withoutCursor = 0;
    }
    return shuffledWithout[withoutCursor++]!;
  };

  const tasks: MatchPairTask[] = [];
  for (let i = 0; i < pairs; i++) {
    let deckA: string[];
    let deckB: string[];

    if (canFocusSample && i % 5 < 3) {
      deckA = nextFocusWith();
      deckB = nextFocusWithout();
    } else {
      deckA = nextDeck();
      deckB = nextDeck();
      let guard = 0;
      while (makeDeckKey(deckA) === makeDeckKey(deckB) && guard < 8) {
        deckB = nextDeck();
        guard += 1;
      }
    }

    const arenaId = arenas[i % arenas.length]!;
    const seed = (baseSeed + Math.imul(i + 1, 0x9e3779b1)) >>> 0;
    tasks.push({
      pairIndex: i,
      deckA,
      deckB,
      arenaId,
      seed,
    });
  }

  return tasks;
}

/** Executes a chunk of symmetric match-pair tasks (suitable for worker_threads). */
export function simulateMatchPairChunk(
  tasks: readonly MatchPairTask[],
  options?: Omit<VersusSimMatchOptions, 'arenaId' | 'seed'>
): MatchPairResult[] {
  const results: MatchPairResult[] = [];
  for (const task of tasks) {
    const match1 = simulateVersusMatch(task.deckA, task.deckB, {
      ...options,
      arenaId: task.arenaId,
      seed: task.seed,
    });
    const match2 = simulateVersusMatch(task.deckB, task.deckA, {
      ...options,
      arenaId: task.arenaId,
      seed: task.seed,
    });
    results.push({
      pairIndex: task.pairIndex,
      arenaId: task.arenaId,
      deckA: task.deckA,
      deckB: task.deckB,
      match1,
      match2,
    });
  }
  return results;
}

function classifyBalanceVerdict(
  winRate: number,
  maxSynergyLift: number,
  games: number
): BalanceVerdict {
  if (games < 20) return 'Équilibré';
  if (winRate >= 55) return 'OP (Nerf)';
  if (winRate >= 52.5) return 'Fort (Surveiller)';
  if (winRate <= 44.5 && maxSynergyLift >= 7) return 'Dépendant Synergie';
  if (winRate <= 45) return 'Faible (Buff)';
  if (winRate <= 47.5) return 'Sous-performant';
  return 'Équilibré';
}

interface MutableCardAccum {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  scoreSum: number;
  cardsPlayed: number;
  damageDealt: number;
  towerDamage: number;
  damageTanked: number;
  healingDone: number;
  kills: number;
  ultimatesUsed: number;
  byArena: Record<string, { games: number; scoreSum: number }>;
}

interface MutablePairAccum {
  gamesTogether: number;
  scoreTogether: number;
  gamesAOnly: number;
  scoreAOnly: number;
  gamesBOnly: number;
  scoreBOnly: number;
}

interface MutableDeckAccum {
  cards: string[];
  games: number;
  wins: number;
  losses: number;
  draws: number;
  scoreSum: number;
  towerHpDiffPctSum: number;
}

/** Aggregates symmetric match-pair results into a full balance report. */
export function aggregateBalanceReport(
  pairResults: readonly MatchPairResult[],
  meta?: {
    seed?: number;
    poolMode?: BalanceDeckPoolMode;
    poolSize?: number;
    difficulty?: BotDifficulty;
    cardLevel?: number;
    playerLevel?: number;
    arenas?: ArenaId[];
  }
): BalanceSimulationReport {
  const poolMode = meta?.poolMode ?? 'viable';
  const pool = buildDeckPool(poolMode);
  const poolSize = meta?.poolSize ?? pool.length;
  const cardIds = Object.keys(CHARACTER_REGISTRY);

  const poolShareMap: Record<string, number> = {};
  for (const id of cardIds) poolShareMap[id] = 0;
  for (const deck of pool) {
    for (const id of deck) {
      poolShareMap[id] = (poolShareMap[id] ?? 0) + 1;
    }
  }

  const cardAccum: Record<string, MutableCardAccum> = {};
  for (const id of cardIds) {
    cardAccum[id] = {
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      scoreSum: 0,
      cardsPlayed: 0,
      damageDealt: 0,
      towerDamage: 0,
      damageTanked: 0,
      healingDone: 0,
      kills: 0,
      ultimatesUsed: 0,
      byArena: {},
    };
  }

  const pairAccum: Record<string, MutablePairAccum> = {};
  for (let i = 0; i < cardIds.length; i++) {
    for (let j = i + 1; j < cardIds.length; j++) {
      const a = cardIds[i]!;
      const b = cardIds[j]!;
      pairAccum[makePairKey(a, b)] = {
        gamesTogether: 0,
        scoreTogether: 0,
        gamesAOnly: 0,
        scoreAOnly: 0,
        gamesBOnly: 0,
        scoreBOnly: 0,
      };
    }
  }

  const matchupAccum: Record<string, Record<string, { games: number; scoreSum: number }>> = {};
  for (const a of cardIds) {
    matchupAccum[a] = {};
    for (const b of cardIds) {
      matchupAccum[a]![b] = { games: 0, scoreSum: 0 };
    }
  }

  const deckAccum: Record<string, MutableDeckAccum> = {};
  const arenaAccum: Record<
    string,
    { matches: number; durationSum: number; draws: number; overtimes: number }
  > = {};

  let totalMatches = 0;
  let totalDuration = 0;
  let totalDraws = 0;
  let totalOvertimes = 0;

  const recordSingleMatch = (match: VersusSimMatchResult): void => {
    totalMatches += 1;
    totalDuration += match.durationSec;
    if (match.winner === 'draw') totalDraws += 1;
    if (match.isOvertime) totalOvertimes += 1;

    const aStats = arenaAccum[match.arenaId] ?? {
      matches: 0,
      durationSum: 0,
      draws: 0,
      overtimes: 0,
    };
    aStats.matches += 1;
    aStats.durationSum += match.durationSec;
    if (match.winner === 'draw') aStats.draws += 1;
    if (match.isOvertime) aStats.overtimes += 1;
    arenaAccum[match.arenaId] = aStats;

    const set0 = new Set(match.decks[0]);
    const set1 = new Set(match.decks[1]);
    const score0 = match.winner === 0 ? 1 : match.winner === 'draw' ? 0.5 : 0;
    const score1 = 1 - score0;

    // 1. Deck stats
    for (const team of [0, 1] as const) {
      const cards = [...match.decks[team]].sort();
      const key = cards.join('+');
      const d = deckAccum[key] ?? {
        cards,
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        scoreSum: 0,
        towerHpDiffPctSum: 0,
      };
      const teamScore = team === 0 ? score0 : score1;
      const oppTeam = team === 0 ? 1 : 0;
      d.games += 1;
      d.scoreSum += teamScore;
      if (teamScore === 1) d.wins += 1;
      else if (teamScore === 0) d.losses += 1;
      else d.draws += 1;
      d.towerHpDiffPctSum +=
        (match.towerHpRatio[team] - match.towerHpRatio[oppTeam]) * 100;
      deckAccum[key] = d;
    }

    // 2. Non-mirror card stats
    for (const id of cardIds) {
      const in0 = set0.has(id);
      const in1 = set1.has(id);
      if (in0 === in1) continue;

      const team: TeamId = in0 ? 0 : 1;
      const teamScore = team === 0 ? score0 : score1;
      const acc = cardAccum[id]!;
      acc.games += 1;
      acc.scoreSum += teamScore;
      if (teamScore === 1) acc.wins += 1;
      else if (teamScore === 0) acc.losses += 1;
      else acc.draws += 1;

      const uStats = match.stats[team].byUnit[id];
      if (uStats) {
        acc.cardsPlayed += uStats.cardsPlayed;
        acc.damageDealt += uStats.damageDealt;
        acc.towerDamage += uStats.towerDamage;
        acc.damageTanked += uStats.damageTanked;
        acc.healingDone += uStats.healingDone;
        acc.kills += uStats.kills;
        acc.ultimatesUsed += uStats.ultimatesUsed;
      }

      const arenaEntry = acc.byArena[match.arenaId] ?? { games: 0, scoreSum: 0 };
      arenaEntry.games += 1;
      arenaEntry.scoreSum += teamScore;
      acc.byArena[match.arenaId] = arenaEntry;
    }

    // 3. Pair synergy stats (non-mirror for the pair)
    for (let i = 0; i < cardIds.length; i++) {
      for (let j = i + 1; j < cardIds.length; j++) {
        const a = cardIds[i]!;
        const b = cardIds[j]!;
        const [first, second] = a < b ? [a, b] : [b, a];
        const pAcc = pairAccum[makePairKey(first, second)]!;

        const hasBoth0 = set0.has(first) && set0.has(second);
        const hasBoth1 = set1.has(first) && set1.has(second);
        if (hasBoth0 !== hasBoth1) {
          pAcc.gamesTogether += 1;
          pAcc.scoreTogether += hasBoth0 ? score0 : score1;
        }

        const aOnly0 = set0.has(first) && !set0.has(second);
        const aOnly1 = set1.has(first) && !set1.has(second);
        if (aOnly0 !== aOnly1) {
          pAcc.gamesAOnly += 1;
          pAcc.scoreAOnly += aOnly0 ? score0 : score1;
        }

        const bOnly0 = !set0.has(first) && set0.has(second);
        const bOnly1 = !set1.has(first) && set1.has(second);
        if (bOnly0 !== bOnly1) {
          pAcc.gamesBOnly += 1;
          pAcc.scoreBOnly += bOnly0 ? score0 : score1;
        }
      }
    }

    // 4. Head-to-head card matchup matrix (A in one deck without B vs B in other without A)
    for (const a of cardIds) {
      for (const b of cardIds) {
        if (a === b) continue;
        const a0b1 = set0.has(a) && !set0.has(b) && set1.has(b) && !set1.has(a);
        const a1b0 = set1.has(a) && !set1.has(b) && set0.has(b) && !set0.has(a);
        if (!a0b1 && !a1b0) continue;

        const mAcc = matchupAccum[a]![b]!;
        mAcc.games += 1;
        mAcc.scoreSum += a0b1 ? score0 : score1;
      }
    }
  };

  for (const pair of pairResults) {
    recordSingleMatch(pair.match1);
    recordSingleMatch(pair.match2);
  }

  // Finalize synergies
  const allSynergies: PairSynergyMetrics[] = [];
  for (let i = 0; i < cardIds.length; i++) {
    for (let j = i + 1; j < cardIds.length; j++) {
      const id1 = cardIds[i]!;
      const id2 = cardIds[j]!;
      const [a, b] = id1 < id2 ? [id1, id2] : [id2, id1];
      const pAcc = pairAccum[makePairKey(a, b)]!;
      const wrTogether =
        pAcc.gamesTogether > 0 ? (pAcc.scoreTogether / pAcc.gamesTogether) * 100 : 50;
      const wrAOnly = pAcc.gamesAOnly > 0 ? (pAcc.scoreAOnly / pAcc.gamesAOnly) * 100 : 50;
      const wrBOnly = pAcc.gamesBOnly > 0 ? (pAcc.scoreBOnly / pAcc.gamesBOnly) * 100 : 50;
      const wrA =
        cardAccum[a]!.games > 0 ? (cardAccum[a]!.scoreSum / cardAccum[a]!.games) * 100 : 50;
      const wrB =
        cardAccum[b]!.games > 0 ? (cardAccum[b]!.scoreSum / cardAccum[b]!.games) * 100 : 50;

      const synergyLift = wrTogether - Math.max(wrAOnly, wrBOnly);
      const additiveInteraction = wrTogether - (wrA + wrB - 50);

      allSynergies.push({
        cardA: a,
        cardB: b,
        nameA: CHARACTER_REGISTRY[a]!.name,
        nameB: CHARACTER_REGISTRY[b]!.name,
        gamesTogether: pAcc.gamesTogether,
        winRateTogether: roundTo(wrTogether, 2),
        winRateAWithoutB: roundTo(wrAOnly, 2),
        winRateBWithoutA: roundTo(wrBOnly, 2),
        synergyLift: roundTo(synergyLift, 2),
        additiveInteraction: roundTo(additiveInteraction, 2),
      });
    }
  }

  const synergies = [...allSynergies].sort((x, y) => y.synergyLift - x.synergyLift);
  const antiSynergies = [...allSynergies].sort((x, y) => x.synergyLift - y.synergyLift);

  // Finalize matchup matrix
  const matchupMatrix: Record<string, Record<string, { games: number; winRate: number }>> = {};
  for (const a of cardIds) {
    matchupMatrix[a] = {};
    for (const b of cardIds) {
      const m = matchupAccum[a]![b]!;
      matchupMatrix[a]![b] = {
        games: m.games,
        winRate: m.games > 0 ? roundTo((m.scoreSum / m.games) * 100, 2) : 50,
      };
    }
  }

  const arenasUsed = (meta?.arenas ??
    (Object.keys(arenaAccum) as ArenaId[])) as ArenaId[];

  // Finalize card metrics
  const cards: CardBalanceMetrics[] = cardIds
    .map((id) => {
      const def = CHARACTER_REGISTRY[id]!;
      const acc = cardAccum[id]!;
      const p = acc.games > 0 ? acc.scoreSum / acc.games : 0.5;
      const winRate = roundTo(p * 100, 2);
      const ci95 =
        acc.games > 0 ? roundTo(1.96 * Math.sqrt((p * (1 - p)) / acc.games) * 100, 2) : 0;

      const safeGames = Math.max(1, acc.games);
      const totalBronze = Math.max(1, acc.cardsPlayed * def.cost);
      const valueScore =
        acc.damageDealt +
        acc.towerDamage * 0.5 +
        acc.damageTanked * 0.45 +
        acc.healingDone * 0.85;

      // Best partner by synergyLift
      let bestPartner: CardSynergyRef | null = null;
      for (const syn of synergies) {
        if (syn.cardA !== id && syn.cardB !== id) continue;
        if (syn.gamesTogether < 5) continue;
        const partnerId = syn.cardA === id ? syn.cardB : syn.cardA;
        const partnerName = syn.cardA === id ? syn.nameB : syn.nameA;
        if (!bestPartner || syn.synergyLift > bestPartner.synergyLift) {
          bestPartner = {
            partnerId,
            partnerName,
            gamesTogether: syn.gamesTogether,
            winRateTogether: syn.winRateTogether,
            synergyLift: syn.synergyLift,
          };
        }
      }

      // Worst counter & best target
      let worstCounter: CardMatchupRef | null = null;
      let bestTarget: CardMatchupRef | null = null;
      for (const otherId of cardIds) {
        if (otherId === id) continue;
        const m = matchupMatrix[id]![otherId]!;
        if (m.games < 5) continue;
        const ref: CardMatchupRef = {
          cardId: otherId,
          name: CHARACTER_REGISTRY[otherId]!.name,
          games: m.games,
          winRate: m.winRate,
        };
        if (!worstCounter || ref.winRate < worstCounter.winRate) {
          worstCounter = ref;
        }
        if (!bestTarget || ref.winRate > bestTarget.winRate) {
          bestTarget = ref;
        }
      }

      const byArena: ArenaWinRateEntry[] = arenasUsed.map((arenaId) => {
        const entry = acc.byArena[arenaId];
        return {
          arenaId,
          arenaName: getArenaDef(arenaId).name,
          games: entry?.games ?? 0,
          winRate:
            entry && entry.games > 0 ? roundTo((entry.scoreSum / entry.games) * 100, 2) : 50,
        };
      });
      const validArenaWrs = byArena.filter((e) => e.games >= 5).map((e) => e.winRate);
      const arenaSpread =
        validArenaWrs.length >= 2
          ? roundTo(Math.max(...validArenaWrs) - Math.min(...validArenaWrs), 2)
          : 0;

      const maxLift = bestPartner?.synergyLift ?? 0;

      return {
        cardId: id,
        name: def.name,
        roleTag: def.roleTag,
        cost: def.cost,
        nonMirrorGames: acc.games,
        wins: acc.wins,
        losses: acc.losses,
        draws: acc.draws,
        winRate,
        ci95,
        poolShare: roundTo(((poolShareMap[id] ?? 0) / Math.max(1, poolSize)) * 100, 1),
        avgCardsPlayed: roundTo(acc.cardsPlayed / safeGames, 2),
        valuePerBronze: roundTo(valueScore / totalBronze, 1),
        avgDamageDealt: roundTo(acc.damageDealt / safeGames, 0),
        avgTowerDamage: roundTo(acc.towerDamage / safeGames, 0),
        avgDamageTanked: roundTo(acc.damageTanked / safeGames, 0),
        avgHealingDone: roundTo(acc.healingDone / safeGames, 0),
        avgKills: roundTo(acc.kills / safeGames, 2),
        avgUltimatesUsed: roundTo(acc.ultimatesUsed / safeGames, 2),
        ultsPerPlay:
          acc.cardsPlayed > 0 ? roundTo(acc.ultimatesUsed / acc.cardsPlayed, 2) : 0,
        bestPartner,
        worstCounter,
        bestTarget,
        arenaSpread,
        byArena,
        verdict: classifyBalanceVerdict(winRate, maxLift, acc.games),
      };
    })
    .sort((a, b) => b.winRate - a.winRate);

  const deckList: DeckPerformanceMetrics[] = Object.entries(deckAccum)
    .map(([deckKey, d]) => ({
      deckKey,
      cards: d.cards,
      avgCost: roundTo(getAverageDeckCost(d.cards), 2),
      games: d.games,
      wins: d.wins,
      losses: d.losses,
      draws: d.draws,
      winRate: d.games > 0 ? roundTo((d.scoreSum / d.games) * 100, 2) : 50,
      avgTowerHpDiffPct: d.games > 0 ? roundTo(d.towerHpDiffPctSum / d.games, 1) : 0,
    }))
    .filter((d) => d.games >= 4)
    .sort((a, b) =>
      b.winRate !== a.winRate
        ? b.winRate - a.winRate
        : b.avgTowerHpDiffPct - a.avgTowerHpDiffPct
    );

  const arenaBreakdown: ArenaBalanceBreakdown[] = arenasUsed.map((arenaId) => {
    const a = arenaAccum[arenaId];
    const m = Math.max(1, a?.matches ?? 0);
    return {
      arenaId,
      arenaName: getArenaDef(arenaId).name,
      matches: a?.matches ?? 0,
      avgDurationSec: a ? roundTo(a.durationSum / m, 1) : 0,
      drawRate: a ? roundTo((a.draws / m) * 100, 2) : 0,
      overtimeRate: a ? roundTo((a.overtimes / m) * 100, 2) : 0,
    };
  });

  const safeMatches = Math.max(1, totalMatches);
  const cardLevel = meta?.cardLevel ?? NORMALIZED_CARD_LEVEL;
  const playerLevel = meta?.playerLevel ?? NORMALIZED_PLAYER_LEVEL;

  return {
    generatedAt: new Date().toISOString(),
    seed: meta?.seed ?? 0x2026_1218,
    poolMode,
    poolSize,
    totalPairs: pairResults.length,
    totalMatches,
    difficulty: meta?.difficulty ?? 'god',
    cardLevel,
    playerLevel,
    arenas: arenasUsed,
    avgDurationSec: roundTo(totalDuration / safeMatches, 1),
    drawRate: roundTo((totalDraws / safeMatches) * 100, 2),
    overtimeRate: roundTo((totalOvertimes / safeMatches) * 100, 2),
    cards,
    synergies,
    antiSynergies,
    matchupMatrix,
    topDecks: deckList.slice(0, 12),
    bottomDecks: [...deckList].reverse().slice(0, 12),
    arenaBreakdown,
    breakpoints: computeStaticBreakpoints({ cardLevel, playerLevel }),
  };
}

/** Runs a complete single-threaded balance simulation and returns the aggregated report. */
export function runBalanceSimulation(
  options?: BalanceSimulationOptions
): BalanceSimulationReport {
  const poolMode: BalanceDeckPoolMode = options?.poolMode ?? 'viable';
  const pool = buildDeckPool(poolMode);
  const arenas: ArenaId[] =
    options?.arenas && options.arenas.length > 0 ? options.arenas : [DEFAULT_ARENA_ID];
  const seed = (options?.seed ?? 0x2026_1218) >>> 0;
  const difficulty: BotDifficulty = options?.difficulty ?? 'god';
  const cardLevel = options?.cardLevel ?? NORMALIZED_CARD_LEVEL;
  const playerLevel = options?.playerLevel ?? NORMALIZED_PLAYER_LEVEL;

  const tasks = sampleMatchPairTasks({
    ...options,
    poolMode,
    arenas,
    seed,
  });

  const pairResults = simulateMatchPairChunk(tasks, {
    difficulty,
    cardLevel,
    playerLevel,
    normalizeLevels: options?.normalizeLevels ?? true,
    dt: options?.dt,
    maxSimSec: options?.maxSimSec,
  });

  return aggregateBalanceReport(pairResults, {
    seed,
    poolMode,
    poolSize: pool.length,
    difficulty,
    cardLevel,
    playerLevel,
    arenas,
  });
}

/** Runs a symmetric head-to-head series between two specific 4-card decks. */
export function simulateHeadToHead(
  deckA: readonly string[],
  deckB: readonly string[],
  pairs = 25,
  options?: Omit<VersusSimMatchOptions, 'seed'> & { baseSeed?: number }
): HeadToHeadSummary {
  const arenaId: ArenaId = options?.arenaId ?? DEFAULT_ARENA_ID;
  const baseSeed = (options?.baseSeed ?? 0x4242_0001) >>> 0;

  let deckAWins = 0;
  let deckBWins = 0;
  let draws = 0;
  let scoreA = 0;
  let durationSum = 0;
  let diffSum = 0;

  for (let i = 0; i < pairs; i++) {
    const seed = (baseSeed + Math.imul(i + 1, 7919)) >>> 0;
    const m1 = simulateVersusMatch(deckA, deckB, { ...options, arenaId, seed });
    const m2 = simulateVersusMatch(deckB, deckA, { ...options, arenaId, seed });

    // Match 1: A is team 0
    if (m1.winner === 0) {
      deckAWins += 1;
      scoreA += 1;
    } else if (m1.winner === 1) {
      deckBWins += 1;
    } else {
      draws += 1;
      scoreA += 0.5;
    }
    durationSum += m1.durationSec;
    diffSum += (m1.towerHpRatio[0] - m1.towerHpRatio[1]) * 100;

    // Match 2: A is team 1
    if (m2.winner === 1) {
      deckAWins += 1;
      scoreA += 1;
    } else if (m2.winner === 0) {
      deckBWins += 1;
    } else {
      draws += 1;
      scoreA += 0.5;
    }
    durationSum += m2.durationSec;
    diffSum += (m2.towerHpRatio[1] - m2.towerHpRatio[0]) * 100;
  }

  const totalMatches = Math.max(1, pairs * 2);
  const deckAWinRate = roundTo((scoreA / totalMatches) * 100, 2);

  return {
    deckA: [...deckA],
    deckB: [...deckB],
    arenaId,
    pairs,
    matches: pairs * 2,
    deckAWins,
    deckBWins,
    draws,
    deckAWinRate,
    deckBWinRate: roundTo(100 - deckAWinRate, 2),
    avgDurationSec: roundTo(durationSum / totalMatches, 1),
    avgTowerHpDiffPct: roundTo(diffSum / totalMatches, 1),
  };
}

/** Computes static level-scaled breakpoints (tower shots to kill, DPS/Bronze, ult charge) for all cards. */
export function computeStaticBreakpoints(options?: {
  cardLevel?: number;
  playerLevel?: number;
}): StaticCardBreakpoint[] {
  const cardLevel = options?.cardLevel ?? NORMALIZED_CARD_LEVEL;
  const playerLevel = options?.playerLevel ?? NORMALIZED_PLAYER_LEVEL;
  const towerDmg = Math.max(1, getTowerDamageForPlayerLevel(playerLevel));

  return Object.values(CHARACTER_REGISTRY).map((def) => {
    const scaled = getScaledCharacterStats(def, cardLevel);
    const canAttack = scaled.damage > 0 && def.behaviors?.canAttackEnemies !== false;
    const effectiveHits = def.behaviors?.multiTargetCount ?? 1;
    const dps = canAttack
      ? roundTo((scaled.damage * effectiveHits) / Math.max(0.1, def.stats.attackInterval), 1)
      : 0;
    const towerShotsToKill = Math.ceil(scaled.hp / towerDmg);
    const hpToNextTowerShot = towerShotsToKill * towerDmg + 1 - scaled.hp;
    const prevThreshold = (towerShotsToKill - 1) * towerDmg;
    const hpDropToPrevTowerShot = scaled.hp - prevThreshold;

    let damageRequiredForUlt: number | null = null;
    let attacksRequiredForUlt: number | null = null;
    if (def.ultimate && def.ultimate.chargePerDamage > 0) {
      damageRequiredForUlt = Math.ceil(def.ultimate.maxCharge / def.ultimate.chargePerDamage);
      if (canAttack && def.stats.damage > 0) {
        attacksRequiredForUlt = Math.ceil(damageRequiredForUlt / def.stats.damage);
      }
    }

    return {
      cardId: def.id,
      name: def.name,
      cost: def.cost,
      level: cardLevel,
      hp: scaled.hp,
      damage: scaled.damage,
      attackInterval: def.stats.attackInterval,
      dps,
      hpPerBronze: roundTo(scaled.hp / Math.max(1, def.cost), 1),
      dpsPerBronze: roundTo(dps / Math.max(1, def.cost), 1),
      towerShotsToKill,
      hpToNextTowerShot,
      hpDropToPrevTowerShot,
      damageRequiredForUlt,
      attacksRequiredForUlt,
    };
  });
}
