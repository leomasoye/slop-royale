import {
  PLAYER_MAX_LEVEL,
  PVE_STAGES,
  evaluatePveStage,
} from '../packages/shared/dist/index.js';

function parseArgs(argv) {
  const opts = {
    chapter: 'all',
    sweepRuns: 12,
    detailRuns: 6,
  };
  for (const arg of argv) {
    if (arg.startsWith('--chapter=')) {
      opts.chapter = arg.slice('--chapter='.length);
    } else if (arg.startsWith('--sweep-runs=')) {
      const n = Number(arg.slice('--sweep-runs='.length));
      if (Number.isFinite(n) && n > 0) opts.sweepRuns = Math.floor(n);
    } else if (arg.startsWith('--detail-runs=')) {
      const n = Number(arg.slice('--detail-runs='.length));
      if (Number.isFinite(n) && n > 0) opts.detailRuns = Math.floor(n);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const stages =
  opts.chapter === 'all'
    ? PVE_STAGES
    : PVE_STAGES.filter((s) => s.chapterId === opts.chapter);

if (stages.length === 0) {
  console.error(`No PvE stages matched --chapter=${opts.chapter}`);
  process.exit(1);
}

console.log(
  `\n=== Évaluation Comparative Solo PvE | chapter=${opts.chapter} | sweepRuns=${opts.sweepRuns}/lv | detailRuns=${opts.detailRuns}/arch ===\n`
);

const evals = [];
for (const stage of stages) {
  evals.push(
    evaluatePveStage(stage.id, {
      sweepRunsPerLevel: opts.sweepRuns,
      detailRunsPerArchetype: opts.detailRuns,
    })
  );
}

console.log('--- 1. Tableau Principal (Courbe Lv50/Lv85, Dual-Skill & Score) ---');
console.table(
  evals.map((e) => ({
    Stage: e.stageId,
    Type: e.kind,
    RecLv: e.recommendedLevel,
    CardLv: e.expectedCardLevel,
    Lv50: e.lv50 === null ? `>${PLAYER_MAX_LEVEL}` : e.lv50,
    Lv85: e.lv85 === null ? `>${PLAYER_MAX_LEVEL}` : e.lv85,
    DeltaLv: e.levelDelta === null ? '>+3' : `${e.levelDelta >= 0 ? '+' : ''}${e.levelDelta}`,
    Std_WR: `${e.winRateStandard}%`,
    Exp_WR: `${e.winRateExpert}%`,
    Marge: e.victoryMarginLabel,
    Score: `${e.difficultyScore}/100`,
    Verdict: e.verdict,
  }))
);

console.log('\n--- 2. Matrice par Archétype (Expert @ RecLv) ---');
console.table(
  evals.map((e) => ({
    Stage: e.stageId,
    Starter: `${e.archetypeWinRates.starter}%`,
    Equilibre: `${e.archetypeWinRates.balanced}%`,
    AoE: `${e.archetypeWinRates.aoe}%`,
    BossKiller: `${e.archetypeWinRates.boss_killer}%`,
    MetaSustain: `${e.archetypeWinRates.meta_sustain}%`,
    Ecart: `${e.archetypeSpread}%`,
  }))
);

console.log('\n--- 3. Point de Rupture & Pression Statique ---');
console.table(
  evals.map((e) => ({
    Stage: e.stageId,
    Rupture: e.dominantFailure,
    Enemies: e.staticMetrics.totalEnemyCount,
    TotalHP: e.staticMetrics.totalEnemyHp,
    HP_per_s: e.staticMetrics.hpPerSec,
    DPS_per_s: e.staticMetrics.dpsPerSec,
    ReqDPS: e.staticMetrics.requiredDps ?? '-',
  }))
);
