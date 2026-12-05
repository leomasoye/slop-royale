import { ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import { nextHazardRandom } from './hazards.js';
import { pushFx, spawnPveUnit } from './state.js';
import type { GameState, UnitState } from './types.js';

function spawnPhaseMinions(
  state: GameState,
  boss: UnitState,
  spawns: readonly { defId: string; lane: string; count: number; statMultiplier?: number }[]
): void {
  const bridges = getArenaDef(state.arenaId).bridges;
  const leftX = bridges[0]?.x ?? 118;
  const rightX = bridges[bridges.length - 1]?.x ?? 422;

  for (const s of spawns) {
    for (let i = 0; i < s.count; i++) {
      const sideX =
        s.lane === 'left'
          ? leftX
          : s.lane === 'right'
            ? rightX
            : i % 2 === 0
              ? leftX
              : rightX;
      const x = Math.max(
        52,
        Math.min(ARENA_WIDTH - 52, sideX + (nextHazardRandom(state) - 0.5) * 44)
      );
      const y = Math.max(90, Math.min(240, boss.y + 24 + (nextHazardRandom(state) - 0.5) * 28));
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

      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 130,
        color: phaseTrigger.phase === 3 ? '#ef4444' : '#f59e0b',
      });

      spawnPhaseMinions(state, boss, phaseTrigger.spawns);
    }
  }

  // Télégraphe périodique d'écrasement du Boss (boss_slam)
  const activePhase =
    pve.bossPhase === 3
      ? bossDef.phases[1]
      : pve.bossPhase === 2
        ? bossDef.phases[0]
        : undefined;
  const slamInterval = activePhase?.slamIntervalSec ?? bossDef.baseSlamIntervalSec;
  const slamDamage = activePhase?.slamDamage ?? bossDef.baseSlamDamage;

  boss.bossSlamCooldown = (boss.bossSlamCooldown ?? slamInterval) - dt;
  if (boss.bossSlamCooldown <= 0) {
    boss.bossSlamCooldown = slamInterval;

    const allies = state.units.filter((u) => u.team === 0 && u.hp > 0);
    const slamCount = pve.bossPhase === 3 ? 2 : 1;
    for (let s = 0; s < slamCount; s++) {
      let targetX = boss.x + (s === 1 ? (nextHazardRandom(state) < 0.5 ? -90 : 90) : 0);
      let targetY = Math.min(340, boss.y + 70 + s * 35);
      if (allies.length > 0) {
        const picked =
          allies[Math.floor(nextHazardRandom(state) * allies.length)]!;
        const jitterX = s > 0 ? (nextHazardRandom(state) - 0.5) * 90 : 0;
        const jitterY = s > 0 ? (nextHazardRandom(state) - 0.5) * 60 : 0;
        targetX = Math.max(68, Math.min(ARENA_WIDTH - 68, picked.x + jitterX));
        targetY = Math.max(110, Math.min(720, picked.y + jitterY));
      }

      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `boss_slam_d${slamDamage}`,
        kind: 'boss_slam',
        shape: 'circle',
        phase: 'telegraph',
        x: targetX,
        y: targetY,
        radius: pve.bossPhase === 3 ? 80 : 74,
        width: pve.bossPhase === 3 ? 160 : 148,
        height: pve.bossPhase === 3 ? 160 : 148,
        remaining: 1.8,
        duration: 1.8,
        tickTimer: 0,
        impactApplied: false,
      });
    }
  }

  // Phase 3 : invocation continue de quelques sbires toutes les 3 secondes
  if (pve.bossPhase === 3) {
    boss.bossMinionSpawnTimer = (boss.bossMinionSpawnTimer ?? 3.0) - dt;
    if (boss.bossMinionSpawnTimer <= 0) {
      boss.bossMinionSpawnTimer = 3.0;
      const aliveEnemies = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
      if (aliveEnemies < 14) {
        const defId = nextHazardRandom(state) < 0.6 ? 'goblin_scout' : 'goblin_spear';
        spawnPhaseMinions(state, boss, [
          { defId, lane: 'both', count: 2 },
        ]);
      }
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}
