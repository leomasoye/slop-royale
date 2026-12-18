import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import {
  CHARACTER_REGISTRY,
  aggregateBalanceReport,
  buildDeckPool,
  getSelectableVersusArenas,
  isValidArenaId,
  sampleMatchPairTasks,
  simulateHeadToHead,
  simulateMatchPairChunk,
} from '../packages/shared/dist/index.js';

if (!isMainThread) {
  const { tasks, simOptions } = workerData;
  const results = simulateMatchPairChunk(tasks, simOptions);
  parentPort.postMessage(results);
} else {
  const parseArgs = (argv) => {
    const opts = {
      pairs: 1500,
      pool: 'viable',
      arenas: 'royal_courtyard',
      difficulty: 'god',
      level: 5,
      focus: undefined,
      deckA: undefined,
      deckB: undefined,
      workers: 'auto',
      seed: 0x2026_1218,
      json: undefined,
      md: undefined,
    };

    for (const arg of argv) {
      if (arg.startsWith('--pairs=')) {
        const n = Number(arg.slice('--pairs='.length));
        if (Number.isFinite(n) && n > 0) opts.pairs = Math.floor(n);
      } else if (arg.startsWith('--pool=')) {
        const v = arg.slice('--pool='.length);
        if (v === 'viable' || v === 'all') opts.pool = v;
      } else if (arg.startsWith('--arenas=')) {
        opts.arenas = arg.slice('--arenas='.length);
      } else if (arg.startsWith('--difficulty=')) {
        opts.difficulty = arg.slice('--difficulty='.length);
      } else if (arg.startsWith('--level=')) {
        const n = Number(arg.slice('--level='.length));
        if (Number.isFinite(n) && n >= 1) opts.level = Math.floor(n);
      } else if (arg.startsWith('--focus=')) {
        opts.focus = arg.slice('--focus='.length);
      } else if (arg.startsWith('--deckA=')) {
        opts.deckA = arg
          .slice('--deckA='.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (arg.startsWith('--deckB=')) {
        opts.deckB = arg
          .slice('--deckB='.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (arg.startsWith('--workers=')) {
        opts.workers = arg.slice('--workers='.length);
      } else if (arg.startsWith('--seed=')) {
        const n = Number(arg.slice('--seed='.length));
        if (Number.isFinite(n)) opts.seed = n >>> 0;
      } else if (arg.startsWith('--json=')) {
        opts.json = arg.slice('--json='.length);
      } else if (arg.startsWith('--md=')) {
        opts.md = arg.slice('--md='.length);
      }
    }
    return opts;
  };

  const resolveArenas = (raw) => {
    if (raw === 'versus') {
      return getSelectableVersusArenas().map((a) => a.id);
    }
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter((id) => isValidArenaId(id));
    return list.length > 0 ? list : ['royal_courtyard'];
  };

  const runWorkers = (tasks, simOptions, workerCount) => {
    if (workerCount <= 1 || tasks.length < 40) {
      return Promise.resolve(simulateMatchPairChunk(tasks, simOptions));
    }

    const scriptPath = fileURLToPath(import.meta.url);
    const actualWorkers = Math.min(workerCount, tasks.length);
    const chunkSize = Math.ceil(tasks.length / actualWorkers);
    const promises = [];

    for (let i = 0; i < actualWorkers; i++) {
      const slice = tasks.slice(i * chunkSize, (i + 1) * chunkSize);
      if (slice.length === 0) continue;
      promises.push(
        new Promise((resolve, reject) => {
          const w = new Worker(scriptPath, {
            workerData: { tasks: slice, simOptions },
          });
          let settled = false;
          w.on('message', (data) => {
            settled = true;
            resolve(data);
          });
          w.on('error', (err) => {
            if (!settled) reject(err);
          });
          w.on('exit', (code) => {
            if (!settled && code !== 0) {
              reject(new Error(`Balance worker exited with code ${code}`));
            }
          });
        })
      );
    }

    return Promise.all(promises).then((chunks) => chunks.flat());
  };

  const formatMarkdownReport = (report) => {
    const lines = [];
    lines.push(`# Rapport d'Équilibrage Slop Royale`);
    lines.push(``);
    lines.push(
      `- **Matchs simulés** : ${report.totalMatches} (${report.totalPairs} paires symétriques)`
    );
    lines.push(
      `- **Pool** : \`${report.poolMode}\` (${report.poolSize} decks) | **Bot** : \`${report.difficulty}\` | **Niveau** : ${report.cardLevel}`
    );
    lines.push(`- **Arènes** : ${report.arenas.join(', ')}`);
    lines.push(
      `- **Durée moy.** : ${report.avgDurationSec}s | **Nuls** : ${report.drawRate}% | **Overtime** : ${report.overtimeRate}%`
    );
    lines.push(``);
    lines.push(`## 1. Classement des Troupes (Winrate Non-Miroir)`);
    lines.push(
      `| Troupe | Coût | Games | WR% (±CI95) | Value/Bronze | Poses/M | Ults/Pose | Meilleure Synergie | Pire Contre | Verdict |`
    );
    lines.push(`| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- | :--- |`);
    for (const c of report.cards) {
      const syn = c.bestPartner
        ? `${c.bestPartner.partnerName} (${c.bestPartner.synergyLift >= 0 ? '+' : ''}${c.bestPartner.synergyLift}%)`
        : '-';
      const ctr = c.worstCounter ? `${c.worstCounter.name} (${c.worstCounter.winRate}%)` : '-';
      lines.push(
        `| ${c.name} | ${c.cost} | ${c.nonMirrorGames} | ${c.winRate}% ±${c.ci95}% | ${c.valuePerBronze} | ${c.avgCardsPlayed} | ${c.ultsPerPlay} | ${syn} | ${ctr} | ${c.verdict} |`
      );
    }
    lines.push(``);
    lines.push(`## 2. Top 10 Synergies (Lift)`);
    lines.push(`| Duo | Games | WR Ensemble | WR A seul | WR B seul | SynergyLift |`);
    lines.push(`| :--- | :---: | :---: | :---: | :---: | :---: |`);
    for (const s of report.synergies.slice(0, 10)) {
      lines.push(
        `| ${s.nameA} + ${s.nameB} | ${s.gamesTogether} | ${s.winRateTogether}% | ${s.winRateAWithoutB}% | ${s.winRateBWithoutA}% | ${s.synergyLift >= 0 ? '+' : ''}${s.synergyLift}% |`
      );
    }
    lines.push(``);
    lines.push(`## 3. Breakpoints Statiques (Niveau ${report.cardLevel})`);
    lines.push(`| Troupe | Coût | PV | Dégâts | DPS | PV/Bronze | DPS/Bronze | Tirs Tour | +PV Prochain Tir |`);
    lines.push(`| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |`);
    for (const b of report.breakpoints) {
      lines.push(
        `| ${b.name} | ${b.cost} | ${b.hp} | ${b.damage} | ${b.dps} | ${b.hpPerBronze} | ${b.dpsPerBronze} | ${b.towerShotsToKill} | +${b.hpToNextTowerShot} |`
      );
    }
    return lines.join('\n');
  };

  const main = async () => {
    const opts = parseArgs(process.argv.slice(2));
    const arenas = resolveArenas(opts.arenas);

    if (opts.deckA && opts.deckB) {
      const h2h = simulateHeadToHead(opts.deckA, opts.deckB, opts.pairs, {
        arenaId: arenas[0],
        difficulty: opts.difficulty,
        cardLevel: opts.level,
        playerLevel: opts.level,
        baseSeed: opts.seed,
      });
      console.log('\n=== Duel Direct Symétrique ===');
      console.log(
        `Deck A: [${h2h.deckA.join(', ')}] vs Deck B: [${h2h.deckB.join(', ')}] | Arène: ${h2h.arenaId}`
      );
      console.table([
        {
          Matches: h2h.matches,
          DeckA_Wins: h2h.deckAWins,
          DeckB_Wins: h2h.deckBWins,
          Draws: h2h.draws,
          DeckA_WR: `${h2h.deckAWinRate}%`,
          DeckB_WR: `${h2h.deckBWinRate}%`,
          AvgDurSec: h2h.avgDurationSec,
          AvgTowerDiff: `${h2h.avgTowerHpDiffPct >= 0 ? '+' : ''}${h2h.avgTowerHpDiffPct}%`,
        },
      ]);
      return;
    }

    const cpuCount = Math.max(1, os.cpus().length - 1);
    const workerCount =
      opts.workers === 'auto'
        ? cpuCount
        : Math.max(1, Math.floor(Number(opts.workers) || 1));

    const pool = buildDeckPool(opts.pool);
    const tasks = sampleMatchPairTasks({
      pairs: opts.pairs,
      poolMode: opts.pool,
      arenas,
      seed: opts.seed,
      focusCardId: opts.focus,
    });

    const simOptions = {
      difficulty: opts.difficulty,
      cardLevel: opts.level,
      playerLevel: opts.level,
      normalizeLevels: opts.level === 5,
    };

    const t0 = performance.now();
    console.log(
      `\n=== Simulation Équilibrage PvP | pairs=${opts.pairs} (${opts.pairs * 2} matchs) | pool=${opts.pool} (${pool.length} decks) | arenas=${arenas.join(',')} | bot=${opts.difficulty} | lv=${opts.level} | workers=${workerCount} ===`
    );

    const pairResults = await runWorkers(tasks, simOptions, workerCount);
    const report = aggregateBalanceReport(pairResults, {
      seed: opts.seed,
      poolMode: opts.pool,
      poolSize: pool.length,
      difficulty: opts.difficulty,
      cardLevel: opts.level,
      playerLevel: opts.level,
      arenas,
    });
    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);

    console.log(
      `Terminé en ${elapsedSec}s | Durée moy match: ${report.avgDurationSec}s | Nuls: ${report.drawRate}% | Overtime: ${report.overtimeRate}%\n`
    );

    console.log('--- 1. Classement des 14 Troupes (Non-Miroir) ---');
    console.table(
      report.cards.map((c) => ({
        Card: c.name,
        Cost: c.cost,
        Games: c.nonMirrorGames,
        WR: `${c.winRate}% ±${c.ci95}%`,
        Val_Bronze: c.valuePerBronze,
        Plays_M: c.avgCardsPlayed,
        Ults_Play: c.ultsPerPlay,
        Dmg_M: c.avgDamageDealt,
        Tower_M: c.avgTowerDamage,
        Heal_M: c.avgHealingDone,
        BestPartner: c.bestPartner
          ? `${c.bestPartner.partnerName} (${c.bestPartner.synergyLift >= 0 ? '+' : ''}${c.bestPartner.synergyLift}%)`
          : '-',
        WorstCounter: c.worstCounter
          ? `${c.worstCounter.name} (${c.worstCounter.winRate}%)`
          : '-',
        Verdict: c.verdict,
      }))
    );

    console.log('\n--- 2. Top 12 Synergies (SynergyLift) ---');
    console.table(
      report.synergies.slice(0, 12).map((s) => ({
        Duo: `${s.nameA} + ${s.nameB}`,
        Games: s.gamesTogether,
        WR_Together: `${s.winRateTogether}%`,
        WR_A_Only: `${s.winRateAWithoutB}%`,
        WR_B_Only: `${s.winRateBWithoutA}%`,
        SynergyLift: `${s.synergyLift >= 0 ? '+' : ''}${s.synergyLift}%`,
        AdditiveDelta: `${s.additiveInteraction >= 0 ? '+' : ''}${s.additiveInteraction}%`,
      }))
    );

    console.log('\n--- 3. Top 8 Anti-Synergies (Pires Duos) ---');
    console.table(
      report.antiSynergies.slice(0, 8).map((s) => ({
        Duo: `${s.nameA} + ${s.nameB}`,
        Games: s.gamesTogether,
        WR_Together: `${s.winRateTogether}%`,
        WR_A_Only: `${s.winRateAWithoutB}%`,
        WR_B_Only: `${s.winRateBWithoutA}%`,
        SynergyLift: `${s.synergyLift >= 0 ? '+' : ''}${s.synergyLift}%`,
      }))
    );

    console.log('\n--- 4. Contres & Cibles par Troupe ---');
    console.table(
      report.cards.map((c) => ({
        Card: c.name,
        WR: `${c.winRate}%`,
        WorstCounter: c.worstCounter
          ? `${c.worstCounter.name} (${c.worstCounter.winRate}%)`
          : '-',
        BestTarget: c.bestTarget
          ? `${c.bestTarget.name} (${c.bestTarget.winRate}%)`
          : '-',
        ArenaSpread: `${c.arenaSpread}%`,
      }))
    );

    if (report.arenaBreakdown.length > 1) {
      console.log('\n--- 5. Répartition par Arène ---');
      console.table(
        report.arenaBreakdown.map((a) => ({
          Arena: a.arenaName,
          Matches: a.matches,
          AvgDurSec: a.avgDurationSec,
          DrawRate: `${a.drawRate}%`,
          OvertimeRate: `${a.overtimeRate}%`,
        }))
      );
    }

    console.log('\n--- 6. Top 8 Decks & Bottom 5 Decks ---');
    console.table(
      [...report.topDecks.slice(0, 8), ...report.bottomDecks.slice(0, 5)].map((d) => ({
        Deck: d.cards.join(' + '),
        AvgCost: d.avgCost,
        Games: d.games,
        WR: `${d.winRate}%`,
        AvgTowerDiff: `${d.avgTowerHpDiffPct >= 0 ? '+' : ''}${d.avgTowerHpDiffPct}%`,
      }))
    );

    console.log(`\n--- 7. Breakpoints Statiques (Niveau ${report.cardLevel}) ---`);
    console.table(
      report.breakpoints.map((b) => ({
        Card: b.name,
        Cost: b.cost,
        HP: b.hp,
        DMG: b.damage,
        DPS: b.dps,
        HP_Bronze: b.hpPerBronze,
        DPS_Bronze: b.dpsPerBronze,
        TowerShots: b.towerShotsToKill,
        NextShot: `+${b.hpToNextTowerShot} HP`,
        PrevShot: `-${b.hpDropToPrevTowerShot} HP`,
        HitsForUlt: b.attacksRequiredForUlt ?? '-',
      }))
    );

    if (opts.focus && CHARACTER_REGISTRY[opts.focus]) {
      const focusCard = report.cards.find((c) => c.cardId === opts.focus);
      const focusPairs = report.synergies
        .filter((s) => s.cardA === opts.focus || s.cardB === opts.focus)
        .map((s) => {
          const isA = s.cardA === opts.focus;
          return {
            Partner: isA ? s.nameB : s.nameA,
            Games: s.gamesTogether,
            WR_Together: `${s.winRateTogether}%`,
            WR_Focus_Only: `${isA ? s.winRateAWithoutB : s.winRateBWithoutA}%`,
            SynergyLift: `${s.synergyLift >= 0 ? '+' : ''}${s.synergyLift}%`,
          };
        });
      const focusMatchups = Object.entries(report.matchupMatrix[opts.focus] ?? {})
        .filter(([other]) => other !== opts.focus)
        .map(([other, m]) => ({
          Opponent: CHARACTER_REGISTRY[other]?.name ?? other,
          Games: m.games,
          WR: `${m.winRate}%`,
        }))
        .sort((a, b) => parseFloat(a.WR) - parseFloat(b.WR));

      console.log(`\n=== Dossier Focus : ${focusCard?.name ?? opts.focus} (WR ${focusCard?.winRate}%) ===`);
      console.table(focusPairs);
      console.table(focusMatchups);
    }

    if (opts.json) {
      const outPath = path.resolve(opts.json);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');
      console.log(`JSON exporté : ${outPath}`);
    }
    if (opts.md) {
      const outPath = path.resolve(opts.md);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, formatMarkdownReport(report), 'utf8');
      console.log(`Markdown exporté : ${outPath}`);
    }
  };

  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
