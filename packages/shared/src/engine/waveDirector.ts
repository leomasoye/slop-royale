import { getArenaDef } from '../arenas/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import type { PveLane, PveWaveDef } from '../pve/types.js';
import { nextHazardRandom } from './hazards.js';
import { pushFx, spawnPveUnit } from './state.js';
import type { GameState } from './types.js';

export const PVE_INTER_WAVE_DELAY_SEC = 5.0;

function resolveLaneX(
  state: GameState,
  lane: PveLane,
  laneToggle: number
): number {
  const bridges = getArenaDef(state.arenaId).bridges;
  const leftX = bridges[0]?.x ?? 118;
  const rightX = bridges[bridges.length - 1]?.x ?? 422;
  const centerX = bridges[Math.floor(bridges.length / 2)]?.x ?? 270;

  let baseX = centerX;
  if (lane === 'left') {
    baseX = leftX;
  } else if (lane === 'right') {
    baseX = rightX;
  } else if (lane === 'both') {
    baseX = laneToggle % 2 === 0 ? leftX : rightX;
  }

  const jitter = (nextHazardRandom(state) - 0.5) * 34;
  return Math.max(48, Math.min(492, baseX + jitter));
}

function triggerWave(state: GameState, wave: PveWaveDef): void {
  const pve = state.pveState;
  if (!pve) return;

  pve.currentWave += 1;
  pve.nextWaveIndex += 1;
  pve.waveBannerTitle = wave.title;
  pve.waveBannerTimer = 2.6;
  pve.waveClearPauseTimer = 0;

  for (const s of wave.spawns) {
    pve.activeSpawnGroups.push({
      defId: s.defId,
      lane: s.lane,
      remaining: s.count,
      intervalSec: Math.max(0.25, s.intervalSec),
      timer: 0,
      statMultiplier: s.statMultiplier ?? 1,
      laneToggle: 0,
    });
  }

  pushFx(state, {
    type: 'wave_banner',
    x: 270,
    y: 260,
    team: 1,
  });
}

export function stepBaseAssaultDirector(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve || pve.kind !== 'base_assault') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const stage = getPveStageDef(pve.stageId);
  const baseAssault = stage?.baseAssault;
  if (!baseAssault) return;

  const baseTower = state.towers[1];
  const baseHpRatio = baseTower.hp / Math.max(1, baseTower.maxHp);

  if (baseAssault.guardRelics) {
    const aliveRelics = state.units.filter((u) => u.team === 1 && u.isBoss && u.hp > 0);
    pve.guardRelicsRemaining = aliveRelics.length;
    if (!pve.guardShieldBroken && aliveRelics.length === 0) {
      pve.guardShieldBroken = true;
      pve.waveBannerTitle = baseAssault.guardRelics.shieldBrokenBannerTitle;
      pve.waveBannerTimer = 3.0;
      pushFx(state, {
        type: 'boss_roar',
        x: baseTower.x,
        y: baseTower.y,
        team: 1,
        radius: 155,
        color: '#facc15',
      });
      for (const s of baseAssault.guardRelics.shieldBrokenBurstSpawns ?? []) {
        pve.activeSpawnGroups.push({
          defId: s.defId,
          lane: s.lane,
          remaining: s.count,
          intervalSec: Math.max(0.25, s.intervalSec),
          timer: 0,
          statMultiplier: s.statMultiplier ?? 1,
          laneToggle: 0,
        });
      }
    }
  }

  for (let i = 0; i < baseAssault.defenseWaves.length && i < 2; i++) {
    const dw = baseAssault.defenseWaves[i]!;
    if (!pve.bossPhaseTriggered[i] && baseHpRatio <= dw.hpThresholdRatio) {
      pve.bossPhaseTriggered[i] = true;
      pve.waveBannerTitle = dw.bannerTitle;
      pve.waveBannerTimer = 2.8;
      for (const s of dw.spawns) {
        pve.activeSpawnGroups.push({
          defId: s.defId,
          lane: s.lane,
          remaining: s.count,
          intervalSec: Math.max(0.25, s.intervalSec),
          timer: 0,
          statMultiplier: s.statMultiplier ?? 1,
          laneToggle: 0,
        });
      }
      pushFx(state, {
        type: 'wave_banner',
        x: 270,
        y: 260,
        team: 1,
      });
    }
  }

  const hasThreatNearBase = state.units.some(
    (u) => u.team === 0 && u.hp > 0 && u.y < 360
  );
  const spawnRateMult = hasThreatNearBase ? 1.45 : 1;
  pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt * spawnRateMult);

  if (pve.nextWaveCountdown <= 0 && baseAssault.garrisonCycle.length > 0) {
    const cycleEntry =
      baseAssault.garrisonCycle[pve.nextWaveIndex % baseAssault.garrisonCycle.length]!;
    pve.nextWaveIndex += 1;
    pve.currentWave = pve.nextWaveIndex;
    pve.nextWaveCountdown = baseAssault.spawnIntervalSec;
    for (const s of cycleEntry.spawns) {
      pve.activeSpawnGroups.push({
        defId: s.defId,
        lane: s.lane,
        remaining: s.count,
        intervalSec: Math.max(0.25, s.intervalSec),
        timer: 0,
        statMultiplier: s.statMultiplier ?? 1,
        laneToggle: 0,
      });
    }
  }

  const stillActive = [];
  for (const group of pve.activeSpawnGroups) {
    group.timer -= dt;
    while (group.remaining > 0 && group.timer <= 0) {
      let x = resolveLaneX(state, group.lane, group.laneToggle);
      if (group.lane === 'center' && hasThreatNearBase) {
        const attacker = state.units.find(
          (u) => u.team === 0 && u.hp > 0 && u.y < 360
        );
        if (attacker) {
          x = Math.max(
            48,
            Math.min(492, (x + attacker.x) * 0.5 + (nextHazardRandom(state) - 0.5) * 20)
          );
        }
      }
      const y = 148 + nextHazardRandom(state) * 28;
      spawnPveUnit(state, group.defId, x, y, group.statMultiplier, false);
      group.remaining -= 1;
      group.laneToggle += 1;
      group.timer += group.intervalSec;
    }
    if (group.remaining > 0) {
      stillActive.push(group);
    }
  }
  pve.activeSpawnGroups = stillActive;

  pve.bossHp = baseTower.hp;
  pve.bossMaxHp = baseTower.maxHp;
  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

export function stepSurvivalDirector(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve || pve.kind !== 'survival') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const stage = getPveStageDef(pve.stageId);
  const phases = stage?.survival?.phases ?? [];
  if (phases.length === 0) return;

  const elapsed = Math.max(0, (stage?.timeLimitSec ?? 90) - state.timeRemaining);
  let activeIdx = 0;
  for (let i = 0; i < phases.length; i++) {
    if (elapsed >= phases[i]!.startSec) {
      activeIdx = i;
    }
  }
  const activePhase = phases[activeIdx]!;
  if (activeIdx + 1 > pve.currentWave) {
    pve.currentWave = activeIdx + 1;
    if (activePhase.bannerTitle) {
      pve.waveBannerTitle = activePhase.bannerTitle;
      pve.waveBannerTimer = 2.6;
      pushFx(state, { type: 'wave_banner', x: 270, y: 260, team: 1 });
    }
  }

  pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt);
  if (pve.nextWaveCountdown <= 0) {
    pve.nextWaveCountdown = Math.max(2, activePhase.spawnIntervalSec);
    for (const s of activePhase.spawns) {
      pve.activeSpawnGroups.push({
        defId: s.defId,
        lane: s.lane,
        remaining: s.count,
        intervalSec: Math.max(0.25, s.intervalSec),
        timer: 0,
        statMultiplier: s.statMultiplier ?? 1,
        laneToggle: 0,
      });
    }
  }

  const stillActive = [];
  for (const group of pve.activeSpawnGroups) {
    group.timer -= dt;
    while (group.remaining > 0 && group.timer <= 0) {
      const x = resolveLaneX(state, group.lane, group.laneToggle);
      const y = 92 + nextHazardRandom(state) * 32;
      spawnPveUnit(state, group.defId, x, y, group.statMultiplier, false);
      group.remaining -= 1;
      group.laneToggle += 1;
      group.timer += group.intervalSec;
    }
    if (group.remaining > 0) {
      stillActive.push(group);
    }
  }
  pve.activeSpawnGroups = stillActive;
  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

export function stepDoubleRelicDirector(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve || pve.kind !== 'double_relic') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const stage = getPveStageDef(pve.stageId);
  const cfg = stage?.doubleRelic;
  if (!cfg) return;

  const aliveRelics = state.units.filter((u) => u.team === 1 && u.isBoss && u.hp > 0);
  pve.bossHp = aliveRelics.reduce((sum, u) => sum + u.hp, 0);
  pve.bossUnitId = aliveRelics[0]?.id ?? null;

  if (!pve.bossPhaseTriggered[0] && aliveRelics.length === 1) {
    pve.bossPhaseTriggered[0] = true;
    pve.bossPhase = 2;
    pve.waveBannerTitle = cfg.enragedBannerTitle;
    pve.waveBannerTimer = 2.8;
    const survivor = aliveRelics[0]!;
    pushFx(state, {
      type: 'boss_roar',
      x: survivor.x,
      y: survivor.y,
      team: 1,
      radius: 130,
      color: '#f59e0b',
    });
    for (const s of cfg.enragedBurstSpawns) {
      pve.activeSpawnGroups.push({
        defId: s.defId,
        lane: survivor.x < 270 ? 'left' : 'right',
        remaining: s.count,
        intervalSec: Math.max(0.25, s.intervalSec),
        timer: 0,
        statMultiplier: s.statMultiplier ?? 1,
        laneToggle: 0,
      });
    }
  }

  if (aliveRelics.length > 0 && cfg.garrisonCycle.length > 0) {
    pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt);
    if (pve.nextWaveCountdown <= 0) {
      const cycleEntry =
        cfg.garrisonCycle[pve.nextWaveIndex % cfg.garrisonCycle.length]!;
      pve.nextWaveIndex += 1;
      pve.currentWave = pve.nextWaveIndex;
      pve.nextWaveCountdown =
        aliveRelics.length === 1 ? cfg.enragedSpawnIntervalSec : cfg.spawnIntervalSec;
      for (const relic of aliveRelics) {
        const lane = relic.x < 270 ? 'left' : 'right';
        for (const s of cycleEntry.spawns) {
          pve.activeSpawnGroups.push({
            defId: s.defId,
            lane,
            remaining: s.count,
            intervalSec: Math.max(0.25, s.intervalSec),
            timer: 0,
            statMultiplier: s.statMultiplier ?? 1,
            laneToggle: 0,
          });
        }
      }
    }
  }

  const stillActive = [];
  for (const group of pve.activeSpawnGroups) {
    group.timer -= dt;
    while (group.remaining > 0 && group.timer <= 0) {
      const baseX = group.lane === 'left' ? cfg.leftX : cfg.rightX;
      const x = Math.max(
        48,
        Math.min(492, baseX + (nextHazardRandom(state) - 0.5) * 44)
      );
      const y = cfg.y + 30 + nextHazardRandom(state) * 24;
      spawnPveUnit(state, group.defId, x, y, group.statMultiplier, false);
      group.remaining -= 1;
      group.laneToggle += 1;
      group.timer += group.intervalSec;
    }
    if (group.remaining > 0) {
      stillActive.push(group);
    }
  }
  pve.activeSpawnGroups = stillActive;
  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

export function stepPlantHuntDirector(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve || pve.kind !== 'plant_hunt') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const stage = getPveStageDef(pve.stageId);
  const cfg = stage?.plantHunt;
  if (!cfg) return;

  const alivePlants = state.units.filter((u) => u.team === 1 && u.isBoss && u.hp > 0);
  const spawnedSoFar = pve.plantsSpawned ?? 0;
  pve.plantsAlive = alivePlants.length;
  pve.plantsDestroyed = Math.max(0, spawnedSoFar - alivePlants.length);
  pve.bossHp = alivePlants.reduce((sum, u) => sum + u.hp, 0);
  pve.bossUnitId = alivePlants[0]?.id ?? null;

  // Éclosion progressive des plantes carnivores
  if (spawnedSoFar < cfg.plants.length) {
    let nextCd = pve.nextPlantCountdown ?? cfg.plantSpawnIntervalSec;
    if (alivePlants.length === 0) {
      nextCd = Math.min(nextCd, cfg.earlySpawnDelaySec ?? 2.2);
    }
    nextCd = Math.max(0, nextCd - dt);

    if (nextCd <= 0) {
      const idx = spawnedSoFar;
      const spot = cfg.plants[idx]!;
      const mult = cfg.plantStatMultiplier ?? 1;
      const plant = spawnPveUnit(state, cfg.plantDefId, spot.x, spot.y, mult, true);
      pve.plantsSpawned = idx + 1;
      pve.plantsAlive = alivePlants.length + 1;
      pve.bossUnitId = pve.bossUnitId ?? plant.id;
      pve.bossHp += plant.hp;
      pve.waveBannerTitle = `🌱 PLANTE CARNIVORE ! (${idx + 1}/${cfg.plants.length})`;
      pve.waveBannerTimer = 2.6;
      pve.nextPlantCountdown =
        idx + 1 < cfg.plants.length ? cfg.plantSpawnIntervalSec : 0;

      pushFx(state, {
        type: 'boss_roar',
        x: spot.x,
        y: spot.y,
        team: 1,
        radius: 120,
        color: '#a3e635',
      });

      const escortLane = spot.x < 240 ? 'left' : spot.x > 300 ? 'right' : 'center';
      for (const s of spot.escortSpawns ?? []) {
        pve.activeSpawnGroups.push({
          defId: s.defId,
          lane: s.lane ?? escortLane,
          remaining: s.count,
          intervalSec: Math.max(0.25, s.intervalSec),
          timer: 0,
          statMultiplier: s.statMultiplier ?? 1,
          laneToggle: 0,
        });
      }
    } else {
      pve.nextPlantCountdown = nextCd;
    }
  } else {
    pve.nextPlantCountdown = 0;
  }

  // Hordes continues tant que toutes les plantes n'ont pas été détruites
  if ((pve.plantsDestroyed ?? 0) < cfg.plants.length && cfg.hordeCycle.length > 0) {
    pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt);
    if (pve.nextWaveCountdown <= 0) {
      const cycleEntry =
        cfg.hordeCycle[pve.nextWaveIndex % cfg.hordeCycle.length]!;
      pve.nextWaveIndex += 1;
      pve.currentWave = pve.nextWaveIndex;
      pve.nextWaveCountdown = cfg.hordeIntervalSec;
      for (const s of cycleEntry.spawns) {
        pve.activeSpawnGroups.push({
          defId: s.defId,
          lane: s.lane,
          remaining: s.count,
          intervalSec: Math.max(0.25, s.intervalSec),
          timer: 0,
          statMultiplier: s.statMultiplier ?? 1,
          laneToggle: 0,
        });
      }
    }
  }

  const stillActive = [];
  for (const group of pve.activeSpawnGroups) {
    group.timer -= dt;
    while (group.remaining > 0 && group.timer <= 0) {
      const x = resolveLaneX(state, group.lane, group.laneToggle);
      const y = 92 + nextHazardRandom(state) * 32;
      spawnPveUnit(state, group.defId, x, y, group.statMultiplier, false);
      group.remaining -= 1;
      group.laneToggle += 1;
      group.timer += group.intervalSec;
    }
    if (group.remaining > 0) {
      stillActive.push(group);
    }
  }
  pve.activeSpawnGroups = stillActive;
  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

export function stepWaveDirector(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve) return;
  if (pve.kind === 'base_assault') {
    stepBaseAssaultDirector(state, dt);
    return;
  }
  if (pve.kind === 'survival') {
    stepSurvivalDirector(state, dt);
    return;
  }
  if (pve.kind === 'double_relic') {
    stepDoubleRelicDirector(state, dt);
    return;
  }
  if (pve.kind === 'plant_hunt') {
    stepPlantHuntDirector(state, dt);
    return;
  }
  if (pve.kind !== 'wave_defense') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const stage = getPveStageDef(pve.stageId);
  const waves = stage?.waves ?? [];

  if (pve.nextWaveIndex < waves.length) {
    const nextWave = waves[pve.nextWaveIndex]!;
    const aliveEnemies = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
    const noActiveSpawns = pve.activeSpawnGroups.length === 0;

    if (pve.nextWaveIndex === 0) {
      pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt);
      if (pve.nextWaveCountdown <= 0) {
        triggerWave(state, nextWave);
      }
    } else if (noActiveSpawns && aliveEnemies === 0) {
      if (pve.waveClearPauseTimer === 0) {
        pve.waveClearPauseTimer = 1;
        pve.nextWaveCountdown = PVE_INTER_WAVE_DELAY_SEC;
      } else {
        pve.nextWaveCountdown = Math.max(0, pve.nextWaveCountdown - dt);
      }
      if (pve.nextWaveCountdown <= 0) {
        pve.waveClearPauseTimer = 0;
        triggerWave(state, nextWave);
      }
    } else {
      pve.waveClearPauseTimer = 0;
      pve.nextWaveCountdown = 0;
    }
  } else {
    pve.nextWaveCountdown = 0;
  }

  const stillActive = [];
  for (const group of pve.activeSpawnGroups) {
    group.timer -= dt;
    while (group.remaining > 0 && group.timer <= 0) {
      const x = resolveLaneX(state, group.lane, group.laneToggle);
      const y = 92 + nextHazardRandom(state) * 32;
      spawnPveUnit(state, group.defId, x, y, group.statMultiplier, false);
      group.remaining -= 1;
      group.laneToggle += 1;
      group.timer += group.intervalSec;
    }
    if (group.remaining > 0) {
      stillActive.push(group);
    }
  }
  pve.activeSpawnGroups = stillActive;

  const futureWaveEnemies = waves
    .slice(pve.nextWaveIndex)
    .reduce(
      (acc, w) => acc + w.spawns.reduce((sAcc, s) => sAcc + s.count, 0),
      0
    );
  const queuedInGroup = pve.activeSpawnGroups.reduce(
    (acc, g) => acc + g.remaining,
    0
  );
  const aliveOnField = state.units.filter((u) => u.team === 1 && u.hp > 0).length;

  pve.enemiesRemaining = aliveOnField + queuedInGroup + futureWaveEnemies;
  pve.allWavesSpawned =
    pve.nextWaveIndex >= waves.length && pve.activeSpawnGroups.length === 0;
}
