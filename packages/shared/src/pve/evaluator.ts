import { getCharacterDef } from '../characters/registry.js';
import {
  PLAYER_MAX_LEVEL,
  getExpectedCardLevelForPlayerLevel,
} from '../progression/scaling.js';
import { getPveStageDef } from './stages.js';
import { simulatePveMatch, type PveSimMatchResult } from './simulator.js';
import type { PveStageKind } from './types.js';

export type PveArchetypeId = 'starter' | 'balanced' | 'aoe' | 'boss_killer' | 'meta_sustain';

export interface PveArchetypeDeck {
  id: PveArchetypeId;
  label: string;
  deck: readonly string[];
}

export const PVE_ARCHETYPE_DECKS: readonly PveArchetypeDeck[] = [
  { id: 'starter', label: 'Starter', deck: ['tagi', 'leoy', 'aleix', 'viktor'] },
  { id: 'balanced', label: 'Équilibré', deck: ['yso', 'drogon', 'lantoin', 'saasha'] },
  { id: 'aoe', label: 'Anti-Horde / AoE', deck: ['al', 'drogon', 'antonn', 'elza'] },
  { id: 'boss_killer', label: 'Mono / Boss', deck: ['aleix', 'drogon', 'saasha', 'elza'] },
  { id: 'meta_sustain', label: 'Méta Sustain', deck: ['aleix', 'drogon', 'elza', 'eeve'] },
];

export interface PveStageStaticMetrics {
  stageId: string;
  totalEnemyHp: number;
  totalEnemyCount: number;
  spanSec: number;
  hpPerSec: number;
  dpsPerSec: number;
  requiredDps: number | null;
}

export type PveDifficultyVerdict =
  | 'Trop facile'
  | 'Facile'
  | 'Équilibré'
  | 'Difficile'
  | 'Très dur / Mur';

export interface PveStageEvaluation {
  stageId: string;
  stageTitle: string;
  chapterId: string;
  kind: PveStageKind;
  recommendedLevel: number;
  expectedCardLevel: number;
  sweepCurve: { level: number; winRate: number }[];
  lv50: number | null;
  lv85: number | null;
  levelDelta: number | null;
  winRateExpert: number;
  avgStarsExpert: number;
  winRateStandard: number;
  avgStarsStandard: number;
  archetypeWinRates: Record<PveArchetypeId, number>;
  archetypeSpread: number;
  victoryMarginLabel: string;
  victoryMarginPct: number;
  dominantFailure: string;
  staticMetrics: PveStageStaticMetrics;
  difficultyScore: number;
  verdict: PveDifficultyVerdict;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function effectiveUnitHp(defId: string, statMult = 1): number {
  const def = getCharacterDef(defId);
  let hp = def.stats.hp * statMult;
  if (def.behaviors?.spawnOnDeath) {
    const child = getCharacterDef(def.behaviors.spawnOnDeath.id);
    hp += child.stats.hp * statMult * def.behaviors.spawnOnDeath.count;
  }
  return hp;
}

function effectiveUnitDps(defId: string, statMult = 1): number {
  const def = getCharacterDef(defId);
  const interval = Math.max(0.15, def.stats.attackInterval);
  return (def.stats.damage * statMult) / interval;
}

export function computeStageStaticMetrics(stageId: string): PveStageStaticMetrics {
  const stage = getPveStageDef(stageId);
  if (!stage) {
    throw new Error(`Unknown PvE stage: ${stageId}`);
  }

  let totalEnemyHp = 0;
  let totalEnemyCount = 0;
  let totalDpsPool = 0;
  let spanSec = Math.max(30, stage.timeLimitSec);
  let requiredDps: number | null = null;

  if (stage.kind === 'wave_defense' && stage.waves) {
    let maxDelay = 0;
    for (const w of stage.waves) {
      if (w.delaySec > maxDelay) maxDelay = w.delaySec;
      for (const s of w.spawns) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count;
        totalEnemyCount += s.count;
      }
    }
    spanSec = maxDelay + 25;
  } else if (stage.kind === 'boss_raid' && stage.boss) {
    const b = stage.boss;
    const bossMult = b.statMultiplier ?? 1;
    const bossHp = effectiveUnitHp(b.defId, bossMult);
    totalEnemyHp += bossHp;
    totalDpsPool += effectiveUnitDps(b.defId, bossMult);
    totalEnemyCount += 1;

    for (const p of b.phases) {
      for (const s of p.spawns) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    if ((b.enragedMinionCount ?? 0) > 0 && (b.enragedMinionIntervalSec ?? 0) > 0) {
      const estTicks = Math.floor((stage.timeLimitSec * 0.5) / b.enragedMinionIntervalSec!);
      const minionId = b.enragedMinionPool?.[0] ?? 'goblin_scout';
      const minionCount = estTicks * b.enragedMinionCount!;
      totalEnemyHp += effectiveUnitHp(minionId, 1) * minionCount;
      totalDpsPool += effectiveUnitDps(minionId, 1) * minionCount;
      totalEnemyCount += minionCount;
    }

    if (b.hpDropSpawn) {
      const drop = b.hpDropSpawn;
      const mult = drop.statMultiplier ?? 1;
      const p1Drops = Math.max(0, Math.floor((1 - (b.phases[0]?.hpThresholdRatio ?? 0.3)) / drop.phase1StepRatio) - 1);
      const p2Drops = Math.max(0, Math.floor((b.phases[0]?.hpThresholdRatio ?? 0.3) / drop.phase2StepRatio));
      const totalDrops = p1Drops * drop.phase1Count + p2Drops * drop.phase2Count;
      totalEnemyHp += effectiveUnitHp(drop.defId, mult) * totalDrops;
      totalDpsPool += effectiveUnitDps(drop.defId, mult) * totalDrops;
      totalEnemyCount += totalDrops;
    }

    spanSec = Math.max(1, stage.timeLimitSec);
    requiredDps = Math.round(bossHp / spanSec);
  } else if (stage.kind === 'base_assault' && stage.baseAssault) {
    const ba = stage.baseAssault;
    totalEnemyHp += ba.baseMaxHp;
    totalDpsPool += ba.baseDamage / Math.max(0.15, ba.baseAttackInterval);
    totalEnemyCount += 1;

    if (ba.guardRelics) {
      const gMult = ba.guardRelics.relicStatMultiplier ?? 1;
      totalEnemyHp += effectiveUnitHp(ba.guardRelics.relicDefId, gMult) * 2;
      totalDpsPool += effectiveUnitDps(ba.guardRelics.relicDefId, gMult) * 2;
      totalEnemyCount += 2;
      for (const s of ba.guardRelics.shieldBrokenBurstSpawns ?? []) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    const cycleLen = Math.max(1, ba.garrisonCycle.length);
    const estCycles = Math.floor(
      Math.max(0, stage.timeLimitSec - ba.initialSpawnDelaySec) / Math.max(1, ba.spawnIntervalSec)
    );
    for (let i = 0; i < estCycles; i++) {
      const entry = ba.garrisonCycle[i % cycleLen]!;
      for (const s of entry.spawns) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    for (const dw of ba.defenseWaves) {
      for (const s of dw.spawns) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    spanSec = Math.max(1, stage.timeLimitSec);
    requiredDps = Math.round(ba.baseMaxHp / spanSec);
  } else if (stage.kind === 'survival' && stage.survival) {
    const phases = stage.survival.phases;
    spanSec = Math.max(1, stage.timeLimitSec);
    for (let i = 0; i < phases.length; i++) {
      const p = phases[i]!;
      const nextStart = phases[i + 1]?.startSec ?? spanSec;
      const dur = Math.max(0, nextStart - p.startSec);
      const ticks = Math.max(1, Math.floor(dur / Math.max(1, p.spawnIntervalSec)));
      for (const s of p.spawns) {
        const mult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, mult) * s.count * ticks;
        totalDpsPool += effectiveUnitDps(s.defId, mult) * s.count * ticks;
        totalEnemyCount += s.count * ticks;
      }
    }
  } else if (stage.kind === 'double_relic' && stage.doubleRelic) {
    const dr = stage.doubleRelic;
    const mult = dr.relicStatMultiplier ?? 1;
    const relicHp = effectiveUnitHp(dr.relicDefId, mult) * 2;
    totalEnemyHp += relicHp;
    totalDpsPool += effectiveUnitDps(dr.relicDefId, mult) * 2;
    totalEnemyCount += 2;

    const cycleLen = Math.max(1, dr.garrisonCycle.length);
    const estCycles = Math.floor(
      Math.max(0, stage.timeLimitSec - dr.initialSpawnDelaySec) /
        Math.max(1, dr.spawnIntervalSec)
    );
    for (let i = 0; i < estCycles; i++) {
      const entry = dr.garrisonCycle[i % cycleLen]!;
      for (const s of entry.spawns) {
        const sMult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, sMult) * s.count * 2;
        totalDpsPool += effectiveUnitDps(s.defId, sMult) * s.count * 2;
        totalEnemyCount += s.count * 2;
      }
    }
    for (const s of dr.enragedBurstSpawns) {
      const sMult = s.statMultiplier ?? 1;
      totalEnemyHp += effectiveUnitHp(s.defId, sMult) * s.count;
      totalDpsPool += effectiveUnitDps(s.defId, sMult) * s.count;
      totalEnemyCount += s.count;
    }

    spanSec = Math.max(1, stage.timeLimitSec);
    requiredDps = Math.round(relicHp / spanSec);
  } else if (stage.kind === 'plant_hunt' && stage.plantHunt) {
    const ph = stage.plantHunt;
    const mult = ph.plantStatMultiplier ?? 1;
    const plantHp = effectiveUnitHp(ph.plantDefId, mult) * ph.plants.length;
    totalEnemyHp += plantHp;
    totalDpsPool += effectiveUnitDps(ph.plantDefId, mult) * ph.plants.length;
    totalEnemyCount += ph.plants.length;

    for (const spot of ph.plants) {
      for (const s of spot.escortSpawns ?? []) {
        const sMult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, sMult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, sMult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    const cycleLen = Math.max(1, ph.hordeCycle.length);
    const estCycles = Math.floor(
      Math.max(0, stage.timeLimitSec - ph.initialHordeDelaySec) /
        Math.max(1, ph.hordeIntervalSec)
    );
    for (let i = 0; i < estCycles; i++) {
      const entry = ph.hordeCycle[i % cycleLen]!;
      for (const s of entry.spawns) {
        const sMult = s.statMultiplier ?? 1;
        totalEnemyHp += effectiveUnitHp(s.defId, sMult) * s.count;
        totalDpsPool += effectiveUnitDps(s.defId, sMult) * s.count;
        totalEnemyCount += s.count;
      }
    }

    spanSec = Math.max(1, stage.timeLimitSec);
    requiredDps = Math.round(plantHp / spanSec);
  }

  return {
    stageId,
    totalEnemyHp: Math.round(totalEnemyHp),
    totalEnemyCount,
    spanSec,
    hpPerSec: Math.round(totalEnemyHp / Math.max(1, spanSec)),
    dpsPerSec: Math.round(totalDpsPool / Math.max(1, spanSec)),
    requiredDps,
  };
}

function interpolateThresholdLevel(
  curve: readonly { level: number; winRate: number }[],
  targetPct: number
): number | null {
  if (curve.length === 0) return null;
  if (curve[0]!.winRate >= targetPct) return 1;
  for (let i = 1; i < curve.length; i++) {
    const prev = curve[i - 1]!;
    const cur = curve[i]!;
    if (cur.winRate >= targetPct) {
      const span = Math.max(0.001, cur.winRate - prev.winRate);
      const frac = clamp((targetPct - prev.winRate) / span, 0, 1);
      return round1(prev.level + frac * (cur.level - prev.level));
    }
  }
  return null;
}

function summarizeDominantFailure(
  kind: PveStageKind,
  losses: readonly PveSimMatchResult[]
): string {
  if (losses.length === 0) return 'Aucune défaite';

  if (kind === 'wave_defense' || kind === 'survival') {
    const waveCounts = new Map<number, number>();
    for (const l of losses) {
      const w = l.fatalWave ?? 1;
      waveCounts.set(w, (waveCounts.get(w) ?? 0) + 1);
    }
    let topWave = 1;
    let topCount = 0;
    for (const [w, count] of waveCounts.entries()) {
      if (count > topCount) {
        topWave = w;
        topCount = count;
      }
    }
    const pct = Math.round((topCount / losses.length) * 100);
    return kind === 'survival' ? `Phase ${topWave} (${pct}%)` : `Vague ${topWave} (${pct}%)`;
  }

  const timeouts = losses.filter((l) => l.lossReason === 'timeout');
  const towerBreaks = losses.filter((l) => l.lossReason === 'tower_destroyed');
  const isTimeoutDominant = timeouts.length >= towerBreaks.length;
  const pct = Math.round(
    ((isTimeoutDominant ? timeouts.length : towerBreaks.length) / losses.length) * 100
  );

  if (kind === 'boss_raid' || kind === 'double_relic' || kind === 'plant_hunt') {
    const avgBossLeft = Math.round(
      (losses.reduce((s, l) => s + (l.bossHpRatio ?? 0), 0) / losses.length) * 100
    );
    const avgPhase =
      Math.round(
        (losses.reduce((s, l) => s + (l.bossPhaseReached ?? 1), 0) / losses.length) * 10
      ) / 10;
    const label =
      kind === 'double_relic'
        ? 'Reliques'
        : kind === 'plant_hunt'
          ? 'Plantes'
          : 'Boss';
    return isTimeoutDominant
      ? `Timeout (${pct}%, ${label} ~${avgBossLeft}% PV)`
      : `Tour détruite (${pct}%, P${avgPhase})`;
  }

  const avgBaseLeft = Math.round(
    (losses.reduce((s, l) => s + (l.baseHpRatio ?? 0), 0) / losses.length) * 100
  );
  return isTimeoutDominant
    ? `Timeout (${pct}%, Base ~${avgBaseLeft}% PV)`
    : `Tour détruite (${pct}%, Base ~${avgBaseLeft}% PV)`;
}

export function evaluatePveStage(
  stageId: string,
  options?: {
    sweepRunsPerLevel?: number;
    detailRunsPerArchetype?: number;
    baseSeed?: number;
  }
): PveStageEvaluation {
  const stage = getPveStageDef(stageId);
  if (!stage) {
    throw new Error(`Unknown PvE stage: ${stageId}`);
  }

  const sweepRunsPerLevel = Math.max(4, options?.sweepRunsPerLevel ?? 12);
  const detailRunsPerArchetype = Math.max(1, options?.detailRunsPerArchetype ?? 6);
  const baseSeed = options?.baseSeed ?? 0x2026_bebe;

  // 1. Player Level Sweep Lv 1..PLAYER_MAX_LEVEL with Expert bot across archetypes
  //    using the realistic card level mapped from each player level.
  const sweepCurve: { level: number; winRate: number }[] = [];
  let consecutivePerfect = 0;

  for (let lv = 1; lv <= PLAYER_MAX_LEVEL; lv++) {
    if (consecutivePerfect >= 2) {
      sweepCurve.push({ level: lv, winRate: 100 });
      continue;
    }
    const mappedCardLv = getExpectedCardLevelForPlayerLevel(lv);
    let wins = 0;
    for (let i = 0; i < sweepRunsPerLevel; i++) {
      const arch = PVE_ARCHETYPE_DECKS[i % PVE_ARCHETYPE_DECKS.length]!;
      const res = simulatePveMatch(stageId, {
        difficulty: 'god',
        cardLevel: mappedCardLv,
        playerLevel: lv,
        deck: [...arch.deck],
        seed: (baseSeed + lv * 1009 + i * 7919) >>> 0,
        pveAware: true,
      });
      if (res.won) wins += 1;
    }
    const wr = round1((wins / sweepRunsPerLevel) * 100);
    sweepCurve.push({ level: lv, winRate: wr });
    if (wr >= 100) {
      consecutivePerfect += 1;
    } else {
      consecutivePerfect = 0;
    }
  }

  const lv50 = interpolateThresholdLevel(sweepCurve, 50);
  const lv85 = interpolateThresholdLevel(sweepCurve, 85);
  const levelDelta = lv50 !== null ? round1(lv50 - stage.recommendedLevel) : null;

  const expectedCardLevel = getExpectedCardLevelForPlayerLevel(
    stage.recommendedLevel
  );

  // 2. Recommended-level runs across 4 archetypes for Expert & Standard
  const expertResults: PveSimMatchResult[] = [];
  const standardResults: PveSimMatchResult[] = [];
  const archetypeWinRates: Record<PveArchetypeId, number> = {
    starter: 0,
    balanced: 0,
    aoe: 0,
    boss_killer: 0,
    meta_sustain: 0,
  };

  for (let aIdx = 0; aIdx < PVE_ARCHETYPE_DECKS.length; aIdx++) {
    const arch = PVE_ARCHETYPE_DECKS[aIdx]!;
    let archExpWins = 0;

    for (let i = 0; i < detailRunsPerArchetype; i++) {
      const seedExp = (baseSeed + 50000 + aIdx * 997 + i * 7919) >>> 0;
      const expRes = simulatePveMatch(stageId, {
        difficulty: 'god',
        cardLevel: expectedCardLevel,
        playerLevel: stage.recommendedLevel,
        deck: [...arch.deck],
        seed: seedExp,
        pveAware: true,
      });
      expertResults.push(expRes);
      if (expRes.won) archExpWins += 1;

      const seedStd = (baseSeed + 90000 + aIdx * 997 + i * 7919) >>> 0;
      const stdRes = simulatePveMatch(stageId, {
        difficulty: 'normal',
        cardLevel: expectedCardLevel,
        playerLevel: stage.recommendedLevel,
        deck: [...arch.deck],
        seed: seedStd,
        pveAware: true,
      });
      standardResults.push(stdRes);
    }

    archetypeWinRates[arch.id] = round1((archExpWins / detailRunsPerArchetype) * 100);
  }

  const archValues = Object.values(archetypeWinRates);
  const archetypeSpread = round1(Math.max(...archValues) - Math.min(...archValues));

  const expWins = expertResults.filter((r) => r.won);
  const stdWins = standardResults.filter((r) => r.won);

  const winRateExpert = round1((expWins.length / expertResults.length) * 100);
  const avgStarsExpert = round2(
    expertResults.reduce((s, r) => s + r.stars, 0) / expertResults.length
  );
  const winRateStandard = round1((stdWins.length / standardResults.length) * 100);
  const avgStarsStandard = round2(
    standardResults.reduce((s, r) => s + r.stars, 0) / standardResults.length
  );

  let victoryMarginPct = 0;
  let victoryMarginLabel = '-';
  if (expWins.length > 0) {
    if (
      stage.kind === 'wave_defense' ||
      stage.kind === 'survival' ||
      stage.kind === 'plant_hunt'
    ) {
      victoryMarginPct = round1(
        (expWins.reduce((s, r) => s + r.towerHpRatio, 0) / expWins.length) * 100
      );
      victoryMarginLabel = `${victoryMarginPct}% PV`;
    } else {
      const limit = Math.max(1, stage.timeLimitSec);
      const avgTimeLeft =
        expWins.reduce((s, r) => s + r.timeRemaining, 0) / expWins.length;
      victoryMarginPct = round1((avgTimeLeft / limit) * 100);
      victoryMarginLabel = `${round1(avgTimeLeft)}s (${victoryMarginPct}%)`;
    }
  }

  const allLosses = [
    ...expertResults.filter((r) => !r.won),
    ...standardResults.filter((r) => !r.won),
  ];
  const dominantFailure = summarizeDominantFailure(stage.kind, allLosses);
  const staticMetrics = computeStageStaticMetrics(stageId);

  const bestArchetypeWr = Math.max(...archValues);
  const difficultyScore = Math.round(
    clamp(
      0.35 * (100 - winRateExpert) +
        0.25 * (100 - bestArchetypeWr) +
        0.15 * (100 - winRateStandard) +
        0.15 * clamp(50 + (levelDelta ?? 3) * 15, 0, 100) +
        0.1 * clamp(100 - victoryMarginPct, 0, 100),
      0,
      100
    )
  );

  const verdict: PveDifficultyVerdict =
    difficultyScore < 20
      ? 'Trop facile'
      : difficultyScore < 38
        ? 'Facile'
        : difficultyScore < 63
          ? 'Équilibré'
          : difficultyScore < 80
            ? 'Difficile'
            : 'Très dur / Mur';

  return {
    stageId,
    stageTitle: stage.title,
    chapterId: stage.chapterId,
    kind: stage.kind,
    recommendedLevel: stage.recommendedLevel,
    expectedCardLevel,
    sweepCurve,
    lv50,
    lv85,
    levelDelta,
    winRateExpert,
    avgStarsExpert,
    winRateStandard,
    avgStarsStandard,
    archetypeWinRates,
    archetypeSpread,
    victoryMarginLabel,
    victoryMarginPct,
    dominantFailure,
    staticMetrics,
    difficultyScore,
    verdict,
  };
}
