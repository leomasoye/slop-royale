import {
  PVE_STAGES,
  simulatePveStageBatch,
} from '../packages/shared/dist/index.js';

function parseArgs(argv) {
  const opts = {
    chapter: 'goblin_glade',
    runs: 50,
    level: 'recommended',
    cardLevel: 'auto',
    difficulty: 'god',
  };
  for (const arg of argv) {
    if (arg.startsWith('--chapter=')) {
      opts.chapter = arg.slice('--chapter='.length);
    } else if (arg.startsWith('--runs=')) {
      const n = Number(arg.slice('--runs='.length));
      if (Number.isFinite(n) && n > 0) opts.runs = Math.floor(n);
    } else if (arg.startsWith('--level=')) {
      opts.level = arg.slice('--level='.length);
    } else if (arg.startsWith('--card-level=')) {
      opts.cardLevel = arg.slice('--card-level='.length);
    } else if (arg.startsWith('--difficulty=')) {
      opts.difficulty = arg.slice('--difficulty='.length);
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

const parsedLevel =
  opts.level === 'recommended' ? undefined : Number(opts.level);
const parsedCardLevel =
  opts.cardLevel === 'auto' ? undefined : Number(opts.cardLevel);

console.log(
  `\n=== Simulation Solo PvE | chapter=${opts.chapter} | bot=${opts.difficulty} | playerLv=${opts.level} | cardLv=${opts.cardLevel} | runs=${opts.runs} ===\n`
);

const summaries = [];
for (const stage of stages) {
  const summary = simulatePveStageBatch(stage.id, opts.runs, {
    difficulty: opts.difficulty,
    cardLevel: Number.isFinite(parsedCardLevel) ? parsedCardLevel : undefined,
    playerLevel: Number.isFinite(parsedLevel) ? parsedLevel : undefined,
  });
  summaries.push(summary);

  const [s0, s1, s2, s3] = summary.starCounts;
  const extraMetric =
    summary.kind === 'wave_defense'
      ? `PV Tour moy (victoire): ${summary.avgTowerHpPctOnWin}%`
      : `Temps restant moy (victoire): ${summary.avgTimeRemainingOnWinSec}s`;
  const bossLoss =
    summary.avgBossHpLeftPctOnLoss !== null
      ? ` | PV Boss restant (défaite): ${summary.avgBossHpLeftPctOnLoss}%`
      : '';

  console.log(
    `[${summary.stageId}] ${summary.stageTitle} (${summary.kind}, rec Player Lv${summary.recommendedLevel}, sim Player Lv${summary.playerLevel} / Card Lv${summary.cardLevel})`
  );
  console.log(
    `  Winrate: ${summary.winRate}% (${summary.wins}/${summary.runs}) | Étoiles moy: ${summary.avgStars}★ (sur victoire: ${summary.avgStarsOnWin}★) | Répartition: [0★:${s0}, 1★:${s1}, 2★:${s2}, 3★:${s3}]`
  );
  console.log(
    `  Durée moy: ${summary.avgDurationSec}s | ${extraMetric}${bossLoss}`
  );
  console.log(
    `  Activité moy/partie: ${summary.avgCardsPlayed} cartes | ${summary.avgUltimatesUsed} ultimes | ${summary.avgUnitsKilled} éliminations\n`
  );
}

console.log('--- Résumé tabulaire ---');
console.table(
  summaries.map((s) => ({
    Stage: s.stageId,
    Lv: s.cardLevel,
    WinRate: `${s.winRate}%`,
    Wins: `${s.wins}/${s.runs}`,
    AvgStars: s.avgStars,
    Stars_0_1_2_3: s.starCounts.join('/'),
    AvgDurSec: s.avgDurationSec,
    TowerHP_Win: s.kind === 'wave_defense' ? `${s.avgTowerHpPctOnWin}%` : '-',
    TimeLeft_Win: s.kind !== 'wave_defense' ? `${s.avgTimeRemainingOnWinSec}s` : '-',
    BossLeft_Loss: s.avgBossHpLeftPctOnLoss !== null ? `${s.avgBossHpLeftPctOnLoss}%` : '-',
  }))
);
