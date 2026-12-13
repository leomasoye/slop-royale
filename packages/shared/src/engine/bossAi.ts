import { ARENA_HEIGHT, ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import type { PveBossDef } from '../pve/types.js';
import { dealDamageToUnit } from './combat.js';
import { nextHazardRandom } from './hazards.js';
import { isUnitFadingOut, pushFx, spawnPveUnit } from './state.js';
import type { GameState, UnitState } from './types.js';

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngleDiff(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function createWormSegmentUnit(
  state: GameState,
  boss: UnitState,
  x: number,
  y: number
): UnitState {
  const unitId = `u_${state.nextEntityId++}`;
  const hp = Math.max(1, boss.hp);
  const unit: UnitState = {
    id: unitId,
    defId: 'shailud_segment',
    team: 1,
    level: 1,
    x,
    y,
    vx: 0,
    vy: 0,
    hp,
    maxHp: boss.maxHp,
    shieldHp: 0,
    maxShieldHp: 0,
    shieldTimer: 0,
    damageBuffTimer: 0,
    damageBuffMultiplier: 1,
    attackSpeedBuffTimer: 0,
    attackSpeedBuffMultiplier: 1,
    undyingTimer: 0,
    animState: 'idle',
    facingUp: false,
    facingLeft: false,
    targetId: null,
    attackCooldown: 0,
    windupTimer: 0,
    isWindingUp: false,
    attackAngle: Math.PI / 2,
    hitFlash: 0,
    spawnAge: 0,
    ultTimer: 0,
    ultRevealTimer: 0,
    ultTagiReady: false,
    ultSaashaReady: false,
    ultAntonnReady: false,
    ultYsoActive: false,
    ultTickTimer: 0,
    poisonTimer: 0,
    poisonDps: 0,
    poisonTickTimer: 0,
    poisonTeam: null,
    tauntTargetId: null,
    tauntTimer: 0,
    slowTimer: 0,
    slowFactor: 1,
    pounceReady: false,
    pounceTimer: 0,
    pounceDuration: 0,
    pounceWalkTimer: 0,
    knockbackTimer: 0,
    knockbackVx: 0,
    knockbackVy: 0,
    rampTargetId: null,
    rampStacks: 0,
    axeHand: 0,
    dashTimer: 0,
    dashDuration: 0,
    dashVx: 0,
    dashVy: 0,
    dashDamage: 0,
    dashWidth: 0,
    dashHitIds: [],
    isBoss: true,
    bossPhase: 1,
    pveStatMult: boss.pveStatMult,
    wormSubmerged: false,
    wormLinkBossId: boss.id,
    wormPart: 'segment',
  };
  state.units.push(unit);
  return unit;
}

function clearWormSegments(state: GameState): void {
  state.units = state.units.filter((u) => u.defId !== 'shailud_segment');
  if (state.pveState?.sandworm) {
    state.pveState.sandworm.exposedSegments = [];
  }
}

function stepSandwormBossAi(
  state: GameState,
  dt: number,
  boss: UnitState,
  bossDef: PveBossDef
): void {
  const pve = state.pveState;
  const sw = pve?.sandworm;
  const cfg = bossDef.sandworm;
  if (!pve || !sw || !cfg) return;

  pve.bossHp = boss.hp;
  pve.bossMaxHp = boss.maxHp;
  pve.enemiesRemaining = boss.hp > 0 ? 1 : 0;

  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  if (!sw.enraged && hpRatio <= cfg.enrageHpRatio) {
    sw.enraged = true;
    pve.waveBannerTitle = 'SHAILUD ACCÉLÈRE SES ATTAQUES !';
    pve.waveBannerTimer = 2.8;
    pushFx(state, {
      type: 'boss_roar',
      x: sw.headX,
      y: sw.headY,
      team: 1,
      radius: 140,
      color: '#f59e0b',
    });
  }

  // Age sand trails
  const nextTrails = [];
  for (const t of sw.trails) {
    t.life -= dt;
    if (t.life > 0) {
      nextTrails.push(t);
    }
  }
  sw.trails = nextTrails.slice(-44);

  // Sync & age exposed dorsal body segments
  const activeSegments = [];
  const expiredSegmentIds = new Set<string>();
  for (const seg of sw.exposedSegments) {
    seg.elapsed += dt;
    seg.progress = Math.min(1, seg.elapsed / Math.max(0.1, seg.duration));
    if (seg.elapsed >= seg.duration || boss.hp <= 0) {
      expiredSegmentIds.add(seg.unitId);
    } else {
      const segUnit = state.units.find((u) => u.id === seg.unitId);
      if (segUnit) {
        segUnit.hp = Math.max(1, boss.hp);
        segUnit.maxHp = boss.maxHp;
        activeSegments.push(seg);
      }
    }
  }
  if (expiredSegmentIds.size > 0) {
    state.units = state.units.filter((u) => !expiredSegmentIds.has(u.id));
  }
  sw.exposedSegments = activeSegments;

  const advanceWormBurrow = (targetX: number, targetY: number, speed: number) => {
    const dx = targetX - sw.headX;
    const dy = targetY - sw.headY;
    const dist = Math.hypot(dx, dy);
    const turnRate = sw.enraged ? 3.4 : 2.6;
    sw.slitherPhase += dt * (sw.enraged ? 5.2 : 3.8);

    if (dist > 2) {
      const desired = Math.atan2(dy, dx);
      const diff = normalizeAngleDiff(desired - sw.headAngle);
      const maxTurn = turnRate * dt;
      sw.headAngle += clampVal(diff, -maxTurn, maxTurn);
    }

    const slitherAngle = sw.headAngle + Math.sin(sw.slitherPhase) * 0.24;
    const stepDist = Math.min(speed * dt, Math.max(speed * dt * 0.5, dist));
    sw.headX = clampVal(
      sw.headX + Math.cos(slitherAngle) * stepDist,
      56,
      ARENA_WIDTH - 56
    );
    sw.headY = clampVal(
      sw.headY + Math.sin(slitherAngle) * stepDist,
      80,
      ARENA_HEIGHT - 80
    );
    boss.x = sw.headX;
    boss.y = sw.headY;

    // Follow-the-leader spine kinematics (22 points, 22px spacing)
    if (sw.spine.length === 0) {
      for (let i = 0; i < 22; i++) {
        sw.spine.push({
          x: sw.headX - Math.cos(sw.headAngle) * i * 22,
          y: sw.headY - Math.sin(sw.headAngle) * i * 22,
          angle: sw.headAngle,
        });
      }
    } else {
      sw.spine[0] = { x: sw.headX, y: sw.headY, angle: sw.headAngle };
      const spacing = 22;
      for (let i = 1; i < sw.spine.length; i++) {
        const prev = sw.spine[i - 1]!;
        const cur = sw.spine[i]!;
        const sdx = prev.x - cur.x;
        const sdy = prev.y - cur.y;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist > 0.001) {
          const ang = Math.atan2(sdy, sdx);
          cur.x = prev.x - Math.cos(ang) * spacing;
          cur.y = prev.y - Math.sin(ang) * spacing;
          cur.angle = ang;
        }
      }
    }

    // Sample sand trail
    sw.trailSampleTimer -= dt;
    if (sw.trailSampleTimer <= 0) {
      sw.trailSampleTimer = 0.16;
      sw.trails.push({
        x: sw.headX,
        y: sw.headY,
        life: 7.0,
        maxLife: 7.0,
        width: 56,
      });
      if (sw.trails.length > 44) {
        sw.trails.shift();
      }
    }
  };

  sw.phaseElapsed += dt;
  const liveAllies = state.units.filter(
    (u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u)
  );

  if (sw.phase === 'burrowing') {
    boss.wormSubmerged = true;
    const speed = sw.enraged ? cfg.enragedBurrowSpeed : cfg.burrowSpeed;

    // Steer toward closest sensed troop, or cruise patrol waypoint
    let steerX = sw.waypointX;
    let steerY = sw.waypointY;
    if (liveAllies.length > 0) {
      let nearest = liveAllies[0]!;
      let bestDist = Math.hypot(nearest.x - sw.headX, nearest.y - sw.headY);
      for (let i = 1; i < liveAllies.length; i++) {
        const cand = liveAllies[i]!;
        const d = Math.hypot(cand.x - sw.headX, cand.y - sw.headY);
        if (d < bestDist) {
          bestDist = d;
          nearest = cand;
        }
      }
      steerX = nearest.x;
      steerY = nearest.y;
    } else if (Math.hypot(sw.waypointX - sw.headX, sw.waypointY - sw.headY) < 65) {
      sw.waypointX = Math.round(80 + nextHazardRandom(state) * (ARENA_WIDTH - 160));
      sw.waypointY = Math.round(140 + nextHazardRandom(state) * 520);
      steerX = sw.waypointX;
      steerY = sw.waypointY;
    }

    advanceWormBurrow(steerX, steerY, speed);

    // Expose dorsal body segment periodically
    sw.segmentCooldown -= dt;
    if (sw.segmentCooldown <= 0 && sw.exposedSegments.length < cfg.maxExposedSegments) {
      const candidates: Array<{ x: number; y: number; angle: number }> = [];
      for (let idx = 4; idx <= 10 && idx < sw.spine.length; idx++) {
        const pt = sw.spine[idx]!;
        if (pt.x < 68 || pt.x > ARENA_WIDTH - 68 || pt.y < 100 || pt.y > ARENA_HEIGHT - 100) {
          continue;
        }
        const farEnough = sw.exposedSegments.every(
          (seg) => Math.hypot(seg.x - pt.x, seg.y - pt.y) >= 115
        );
        if (farEnough) {
          candidates.push(pt);
        }
      }
      if (candidates.length > 0) {
        const chosen =
          candidates[Math.floor(nextHazardRandom(state) * candidates.length) % candidates.length]!;
        const segDur = sw.enraged ? cfg.enragedSegmentDurationSec : cfg.segmentDurationSec;
        const segUnit = createWormSegmentUnit(state, boss, chosen.x, chosen.y);
        sw.exposedSegments.push({
          unitId: segUnit.id,
          x: chosen.x,
          y: chosen.y,
          angle: chosen.angle,
          progress: 0,
          duration: segDur,
          elapsed: 0,
          radius: 34,
        });
        pushFx(state, {
          type: 'worm_segment_breach',
          x: chosen.x,
          y: chosen.y,
          team: 1,
          radius: 42,
        });
        sw.segmentCooldown = sw.enraged
          ? cfg.enragedSegmentIntervalSec
          : cfg.segmentIntervalSec;
      }
    }

    // Ambush sensing trigger
    sw.ambushCooldown -= dt;
    if (sw.ambushCooldown <= 0 && liveAllies.length > 0) {
      let bestTarget = liveAllies[0]!;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const cand of liveAllies) {
        let clusterCount = 0;
        for (const other of liveAllies) {
          if (Math.hypot(other.x - cand.x, other.y - cand.y) <= cfg.strikeRadius) {
            clusterCount += 1;
          }
        }
        const distToHead = Math.hypot(cand.x - sw.headX, cand.y - sw.headY);
        const score = clusterCount * 1000 - distToHead * 0.45;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = cand;
        }
      }
      sw.strikeX = clampVal(bestTarget.x, 76, ARENA_WIDTH - 76);
      sw.strikeY = clampVal(bestTarget.y, 100, ARENA_HEIGHT - 100);
      sw.phase = 'telegraph';
      sw.phaseElapsed = 0;
      sw.phaseDuration = sw.enraged ? cfg.enragedTelegraphSec : cfg.telegraphSec;
      sw.biteApplied = false;
    }
  } else if (sw.phase === 'telegraph') {
    boss.wormSubmerged = true;
    const speed = (sw.enraged ? cfg.enragedBurrowSpeed : cfg.burrowSpeed) * 1.45;
    advanceWormBurrow(sw.strikeX, sw.strikeY, speed);

    if (sw.phaseElapsed >= sw.phaseDuration) {
      clearWormSegments(state);
      sw.headX = sw.strikeX;
      sw.headY = sw.strikeY;
      boss.x = sw.strikeX;
      boss.y = sw.strikeY;
      sw.phase = 'erupting';
      sw.phaseElapsed = 0;
      sw.phaseDuration = sw.enraged ? cfg.enragedEruptSec : cfg.eruptSec;
      sw.biteApplied = false;
      pushFx(state, {
        type: 'worm_erupt',
        x: sw.strikeX,
        y: sw.strikeY,
        team: 1,
        radius: cfg.strikeRadius,
      });
    }
  } else if (sw.phase === 'erupting') {
    boss.x = sw.strikeX;
    boss.y = sw.strikeY;

    if (!sw.biteApplied && sw.phaseElapsed >= sw.phaseDuration * 0.32) {
      sw.biteApplied = true;
      for (const u of state.units) {
        if (u.team !== 0 || u.hp <= 0 || isUnitFadingOut(u)) continue;
        const uHitR = getCharacterDef(u.defId).stats.hitRadius;
        if (Math.hypot(u.x - sw.strikeX, u.y - sw.strikeY) <= cfg.strikeRadius + uHitR) {
          u.shieldHp = 0;
          u.maxShieldHp = 0;
          u.undyingTimer = 0;
          dealDamageToUnit(state, 1, u, Math.max(u.hp, 99999), 'shailud');
        }
      }
    }

    if (sw.phaseElapsed >= sw.phaseDuration * 0.65) {
      boss.wormSubmerged = false;
    }

    if (sw.phaseElapsed >= sw.phaseDuration) {
      boss.wormSubmerged = false;
      sw.phase = 'vulnerable';
      sw.phaseElapsed = 0;
      sw.phaseDuration = sw.enraged ? cfg.enragedVulnerableSec : cfg.vulnerableSec;
    }
  } else if (sw.phase === 'vulnerable') {
    boss.wormSubmerged = false;
    boss.x = sw.strikeX;
    boss.y = sw.strikeY;

    if (sw.phaseElapsed >= sw.phaseDuration) {
      sw.phase = 'submerging';
      sw.phaseElapsed = 0;
      sw.phaseDuration = sw.enraged ? cfg.enragedSubmergeSec : cfg.submergeSec;
      pushFx(state, {
        type: 'worm_submerge',
        x: sw.strikeX,
        y: sw.strikeY,
        team: 1,
        radius: cfg.strikeRadius * 0.85,
      });
    }
  } else if (sw.phase === 'submerging') {
    boss.x = sw.strikeX;
    boss.y = sw.strikeY;
    if (sw.phaseElapsed >= sw.phaseDuration * 0.35) {
      boss.wormSubmerged = true;
    }

    if (sw.phaseElapsed >= sw.phaseDuration) {
      boss.wormSubmerged = true;
      sw.phase = 'burrowing';
      sw.phaseElapsed = 0;
      sw.phaseDuration = 999;
      sw.ambushCooldown = sw.enraged
        ? cfg.enragedAmbushCooldownSec
        : cfg.ambushCooldownSec;
      sw.segmentCooldown = Math.min(sw.segmentCooldown, 1.4);
      // Pick a patrol waypoint away from the crater
      let nextWpX = Math.round(80 + nextHazardRandom(state) * (ARENA_WIDTH - 160));
      let nextWpY = Math.round(140 + nextHazardRandom(state) * 520);
      if (Math.hypot(nextWpX - sw.strikeX, nextWpY - sw.strikeY) < 150) {
        nextWpY = sw.strikeY > ARENA_HEIGHT * 0.5 ? 190 : 650;
      }
      sw.waypointX = nextWpX;
      sw.waypointY = nextWpY;
    }
  }
}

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

  if (bossDef.bossBehavior === 'sandworm' && pve.sandworm) {
    stepSandwormBossAi(state, dt, boss, bossDef);
    return;
  }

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

  // Perte de golemites par palier de PV perdus (ex: Rockaror tous les 10% en P1, 5% en P2)
  if (bossDef.hpDropSpawn && pve.bossNextDropHpRatio !== undefined) {
    const dropCfg = bossDef.hpDropSpawn;
    const phase2Threshold = bossDef.phases[0]?.hpThresholdRatio ?? 0.3;
    const bossHitR = getCharacterDef(boss.defId).stats.hitRadius;
    while (
      pve.bossNextDropHpRatio > 0.001 &&
      hpRatio <= pve.bossNextDropHpRatio + 1e-6
    ) {
      const threshold: number = pve.bossNextDropHpRatio;
      const inPhase2 = threshold <= phase2Threshold + 1e-6;
      const count = inPhase2 ? dropCfg.phase2Count : dropCfg.phase1Count;
      for (let i = 0; i < count; i++) {
        const sideSign = i % 2 === 0 ? -1 : 1;
        const spreadOffset = (Math.floor(i / 2) + 1) * (bossHitR + 24);
        const sx = Math.max(
          52,
          Math.min(
            ARENA_WIDTH - 52,
            boss.x + sideSign * spreadOffset + (nextHazardRandom(state) - 0.5) * 18
          )
        );
        const sy = Math.max(
          90,
          Math.min(
            ARENA_HEIGHT - 120,
            boss.y + 12 + nextHazardRandom(state) * 26
          )
        );
        spawnPveUnit(
          state,
          dropCfg.defId,
          sx,
          sy,
          dropCfg.statMultiplier ?? 1,
          false
        );
      }
      pushFx(state, {
        type: 'splash',
        x: boss.x,
        y: boss.y,
        team: 1,
        sourceDefId: boss.defId,
        radius: 48,
      });
      const step = inPhase2 ? dropCfg.phase2StepRatio : dropCfg.phase1StepRatio;
      pve.bossNextDropHpRatio = Math.round((threshold - step) * 1000) / 1000;
    }
  }

  // Télégraphe périodique d'écrasement ou pluie de roches du Boss
  const activePhase = bossDef.phases.find((p) => p.phase === pve.bossPhase);
  const isFinalPhase = pve.bossPhase >= totalPhases;
  const slamInterval = activePhase?.slamIntervalSec ?? bossDef.baseSlamIntervalSec;
  const slamDamage = activePhase?.slamDamage ?? bossDef.baseSlamDamage;
  const hazardKind = bossDef.slamHazardKind ?? 'boss_slam';
  const slamCount =
    activePhase?.slamCount ?? bossDef.baseSlamCount ?? (isFinalPhase ? 2 : 1);
  const slamRadius = bossDef.slamRadius ?? (isFinalPhase ? 68 : 62);
  const telegraphSec = bossDef.slamTelegraphSec ?? 1.8;

  boss.bossSlamCooldown = (boss.bossSlamCooldown ?? slamInterval) - dt;
  if (boss.bossSlamCooldown <= 0) {
    boss.bossSlamCooldown = slamInterval;

    if (bossDef.slamTargetsAllMap) {
      const candidateAllies = state.units.filter(
        (u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u)
      );
      for (let s = 0; s < slamCount; s++) {
        let targetX: number;
        let targetY: number;
        if (candidateAllies.length > 0 && s < slamCount - 1) {
          const picked =
            candidateAllies[
              Math.floor(nextHazardRandom(state) * candidateAllies.length) %
                candidateAllies.length
            ]!;
          targetX = Math.max(
            56,
            Math.min(
              ARENA_WIDTH - 56,
              picked.x + (nextHazardRandom(state) - 0.5) * 92
            )
          );
          targetY = Math.max(
            110,
            Math.min(665, picked.y + (nextHazardRandom(state) - 0.5) * 68)
          );
        } else {
          targetX = Math.round(70 + nextHazardRandom(state) * (ARENA_WIDTH - 140));
          targetY = Math.round(180 + nextHazardRandom(state) * 430);
        }

        state.hazards.push({
          id: `haz_${state.nextEntityId++}`,
          ruleId: `${hazardKind}_d${slamDamage}`,
          kind: hazardKind,
          shape: 'circle',
          phase: 'telegraph',
          x: targetX,
          y: targetY,
          radius: slamRadius,
          width: slamRadius * 2,
          height: slamRadius * 2,
          remaining: telegraphSec,
          duration: telegraphSec,
          tickTimer: 0,
          impactApplied: false,
        });
      }
    } else {
      const nearbyAllies = state.units.filter(
        (u) =>
          u.team === 0 &&
          u.hp > 0 &&
          Math.hypot(u.x - boss.x, u.y - boss.y) <= 280
      );
      const maxSlamY = Math.min(500, boss.y + 220);
      for (let s = 0; s < slamCount; s++) {
        let targetX =
          boss.x + (s === 1 ? (nextHazardRandom(state) < 0.5 ? -90 : 90) : 0);
        let targetY = Math.min(340, boss.y + 70 + s * 35);
        if (nearbyAllies.length > 0) {
          const picked =
            nearbyAllies[
              Math.floor(nextHazardRandom(state) * nearbyAllies.length)
            ]!;
          const jitterX = s > 0 ? (nextHazardRandom(state) - 0.5) * 90 : 0;
          const jitterY = s > 0 ? (nextHazardRandom(state) - 0.5) * 60 : 0;
          targetX = Math.max(
            68,
            Math.min(ARENA_WIDTH - 68, picked.x + jitterX)
          );
          targetY = Math.max(110, Math.min(maxSlamY, picked.y + jitterY));
        }

        state.hazards.push({
          id: `haz_${state.nextEntityId++}`,
          ruleId: `${hazardKind}_d${slamDamage}`,
          kind: hazardKind,
          shape: 'circle',
          phase: 'telegraph',
          x: targetX,
          y: targetY,
          radius: slamRadius,
          width: slamRadius * 2,
          height: slamRadius * 2,
          remaining: telegraphSec,
          duration: telegraphSec,
          tickTimer: 0,
          impactApplied: false,
        });
      }
    }
  }

  // Phase finale (Enragée) : invocation continue de sbires (si activée)
  if (isFinalPhase && (bossDef.enragedMinionCount ?? 2) > 0) {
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
