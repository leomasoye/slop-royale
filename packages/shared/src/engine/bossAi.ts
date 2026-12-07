import { ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import { nextHazardRandom } from './hazards.js';
import { pushFx, spawnPveUnit } from './state.js';
import type { GameState, UnitState } from './types.js';

function spawnPhaseMinions(
  state: GameState,
  boss: UnitState,
  spawns: readonly { defId: string; lane: string; count: number; statMultiplier?: number }[],
  scatterAcrossMap = false
): void {
  const bridges = getArenaDef(state.arenaId).bridges;
  const leftX = bridges[0]?.x ?? 118;
  const rightX = bridges[bridges.length - 1]?.x ?? 422;
  const playerTower = state.towers[0];

  for (const s of spawns) {
    for (let i = 0; i < s.count; i++) {
      let x: number;
      let y: number;
      if (scatterAcrossMap) {
        x = Math.round(48 + nextHazardRandom(state) * (ARENA_WIDTH - 96));
        y = Math.round(115 + nextHazardRandom(state) * 495);
        if (Math.hypot(x - playerTower.x, y - playerTower.y) < 115) {
          y = Math.min(y, playerTower.y - 120);
        }
      } else {
        const sideX =
          s.lane === 'left'
            ? leftX
            : s.lane === 'right'
              ? rightX
              : i % 2 === 0
                ? leftX
                : rightX;
        x = Math.max(
          52,
          Math.min(ARENA_WIDTH - 52, sideX + (nextHazardRandom(state) - 0.5) * 44)
        );
        y = Math.max(
          90,
          Math.min(240, boss.y + 24 + (nextHazardRandom(state) - 0.5) * 28)
        );
      }
      spawnPveUnit(state, s.defId, x, y, s.statMultiplier ?? 1, false);
    }
  }
}

export function stepBossAi(state: GameState, dt: number): void {
  const pve = state.pveState;
  if (!pve || pve.kind !== 'boss_raid') return;

  if (pve.waveBannerTimer > 0) {
    pve.waveBannerTimer = Math.max(0, pve.waveBannerTimer - dt);
    if (pve.waveBannerTimer === 0) {
      pve.waveBannerTitle = null;
    }
  }

  const boss = pve.bossUnitId
    ? state.units.find((u) => u.id === pve.bossUnitId && u.hp > 0)
    : undefined;

  if (!boss) {
    pve.bossHp = 0;
    pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
    return;
  }

  pve.bossHp = boss.hp;
  pve.bossMaxHp = boss.maxHp;

  const stage = getPveStageDef(pve.stageId);
  const bossDef = stage?.boss;
  if (!bossDef) return;

  const totalPhases = pve.bossTotalPhases ?? bossDef.phases.length + 1;
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);

  for (let idx = 0; idx < bossDef.phases.length && idx < 2; idx++) {
    const phaseTrigger = bossDef.phases[idx]!;
    if (!pve.bossPhaseTriggered[idx] && hpRatio <= phaseTrigger.hpThresholdRatio) {
      pve.bossPhaseTriggered[idx] = true;
      pve.bossPhase = phaseTrigger.phase;
      boss.bossPhase = phaseTrigger.phase;
      pve.waveBannerTitle = phaseTrigger.bannerTitle;
      pve.waveBannerTimer = 2.8;
      boss.bossSlamCooldown = Math.min(boss.bossSlamCooldown ?? 3, 2.2);
      if (bossDef.rangedAttackKind === 'boss_ballista') {
        boss.bossSpikeCooldown = Math.min(boss.bossSpikeCooldown ?? 1.2, 0.8);
      }

      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 130,
        color: phaseTrigger.phase >= totalPhases ? '#ef4444' : '#f59e0b',
      });

      spawnPhaseMinions(
        state,
        boss,
        phaseTrigger.spawns,
        Boolean(phaseTrigger.scatterAcrossMap)
      );
    }
  }

  // Télégraphe périodique d'écrasement du Boss (boss_slam)
  const activePhase = bossDef.phases.find((p) => p.phase === pve.bossPhase);
  const isFinalPhase = pve.bossPhase >= totalPhases;
  const slamInterval = activePhase?.slamIntervalSec ?? bossDef.baseSlamIntervalSec;
  const slamDamage = activePhase?.slamDamage ?? bossDef.baseSlamDamage;

  boss.bossSlamCooldown = (boss.bossSlamCooldown ?? slamInterval) - dt;
  if (boss.bossSlamCooldown <= 0) {
    boss.bossSlamCooldown = slamInterval;

    const nearbyAllies = state.units.filter(
      (u) => u.team === 0 && u.hp > 0 && Math.hypot(u.x - boss.x, u.y - boss.y) <= 280
    );
    const slamCount = activePhase?.slamCount ?? (isFinalPhase ? 2 : 1);
    const slamRadius = isFinalPhase ? 68 : 62;
    const maxSlamY = Math.min(500, boss.y + 220);
    for (let s = 0; s < slamCount; s++) {
      let targetX = boss.x + (s === 1 ? (nextHazardRandom(state) < 0.5 ? -90 : 90) : 0);
      let targetY = Math.min(340, boss.y + 70 + s * 35);
      if (nearbyAllies.length > 0) {
        const picked =
          nearbyAllies[Math.floor(nextHazardRandom(state) * nearbyAllies.length)]!;
        const jitterX = s > 0 ? (nextHazardRandom(state) - 0.5) * 90 : 0;
        const jitterY = s > 0 ? (nextHazardRandom(state) - 0.5) * 60 : 0;
        targetX = Math.max(68, Math.min(ARENA_WIDTH - 68, picked.x + jitterX));
        targetY = Math.max(110, Math.min(maxSlamY, picked.y + jitterY));
      }

      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `boss_slam_d${slamDamage}`,
        kind: 'boss_slam',
        shape: 'circle',
        phase: 'telegraph',
        x: targetX,
        y: targetY,
        radius: slamRadius,
        width: slamRadius * 2,
        height: slamRadius * 2,
        remaining: 1.8,
        duration: 1.8,
        tickTimer: 0,
        impactApplied: false,
      });
    }
  }

  // Phase finale (Enragée) : invocation continue de sbires
  if (isFinalPhase) {
    const minionInterval = bossDef.enragedMinionIntervalSec ?? 3.0;
    const minionCount = bossDef.enragedMinionCount ?? 2;
    const scatter = Boolean(bossDef.enragedScatterAcrossMap);
    boss.bossMinionSpawnTimer = (boss.bossMinionSpawnTimer ?? minionInterval) - dt;
    if (boss.bossMinionSpawnTimer <= 0) {
      boss.bossMinionSpawnTimer = minionInterval;
      const aliveEnemies = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
      if (aliveEnemies < 10) {
        const pool = bossDef.enragedMinionPool;
        if (pool && pool.length > 0) {
          for (let m = 0; m < minionCount; m++) {
            const pickedDef =
              pool[Math.floor(nextHazardRandom(state) * pool.length) % pool.length]!;
            spawnPhaseMinions(
              state,
              boss,
              [{ defId: pickedDef, lane: 'both', count: 1 }],
              scatter
            );
          }
        } else {
          const defId = nextHazardRandom(state) < 0.6 ? 'goblin_scout' : 'goblin_spear';
          spawnPhaseMinions(
            state,
            boss,
            [{ defId, lane: 'both', count: minionCount }],
            scatter
          );
        }
      }
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}
