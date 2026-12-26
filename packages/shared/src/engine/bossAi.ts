import { ARENA_HEIGHT, ARENA_WIDTH } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import { getPveStageDef } from '../pve/stages.js';
import type { PveBossDef } from '../pve/types.js';
import { dealDamageToUnit } from './combat.js';
import { nextHazardRandom } from './hazards.js';
import { applySlow, isStaticUnit, isUnitFadingOut, isUnitFlying, pushFx, spawnPveUnit } from './state.js';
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

function stepKrakenBossAi(
  state: GameState,
  dt: number,
  boss: UnitState,
  bossDef: PveBossDef
): void {
  const pve = state.pveState;
  const kr = pve?.kraken;
  const cfg = bossDef.kraken;
  if (!pve || !kr || !cfg) return;

  pve.bossHp = boss.hp;
  pve.bossMaxHp = boss.maxHp;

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
      kr.tentacleCooldown = Math.min(kr.tentacleCooldown, 1.2);
      if (phaseTrigger.phase === 2) {
        kr.whirlpoolCooldown = Math.min(kr.whirlpoolCooldown, 1.8);
      }

      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 140,
        color: phaseTrigger.phase >= totalPhases ? '#e11d48' : '#06b6d4',
      });

      spawnPhaseMinions(
        state,
        boss,
        phaseTrigger.spawns,
        Boolean(phaseTrigger.scatterAcrossMap)
      );
    }
  }

  // Track live tentacles and apply sever counter-damage when any dies
  const nextTentacles: Array<{ unitId: string; x: number; y: number }> = [];
  for (const tRef of kr.tentacles) {
    const live = state.units.find((u) => u.id === tRef.unitId && u.hp > 0);
    if (live) {
      nextTentacles.push({ unitId: live.id, x: live.x, y: live.y });
    } else if (boss.hp > 0) {
      // Tentacle severed -> direct true damage to Kraken (bypasses Abyssal Shell!)
      const severDmg = cfg.tentacleSeverDamage;
      const prevHp = boss.hp;
      boss.hp = Math.max(0, prevHp - severDmg);
      boss.hitFlash = 0.22;
      kr.severCount += 1;
      const actualDmg = prevHp - boss.hp;
      if (actualDmg > 0) {
        const stats0 = state.players[0].stats;
        stats0.totalDamageDealt += actualDmg;
        if (boss.hp <= 0) stats0.unitsKilled += 1;
      }
      pushFx(state, {
        type: 'kraken_sever',
        fromX: tRef.x,
        fromY: tRef.y,
        x: boss.x,
        y: boss.y,
        team: 0,
        value: severDmg,
        radius: 56,
      });
    }
  }
  kr.tentacles = nextTentacles;
  kr.shellActive = kr.tentacles.length >= 2;
  pve.bossHp = boss.hp;

  if (boss.hp <= 0) {
    pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
    return;
  }

  const isPhase3 = pve.bossPhase >= 3;
  const maxTentacles = pve.bossPhase >= 2 ? cfg.maxTentaclesP2 : cfg.maxTentaclesP1;
  const liveAllies = state.units.filter(
    (u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u)
  );
  const playerTower = state.towers[0];

  // 1. Spawn Tentacles near player troops
  kr.tentacleCooldown -= dt;
  if (kr.tentacleCooldown <= 0 && kr.tentacles.length < maxTentacles) {
    kr.tentacleCooldown = isPhase3
      ? cfg.enragedTentacleIntervalSec
      : cfg.tentacleIntervalSec;

    let tx = Math.round(110 + nextHazardRandom(state) * (ARENA_WIDTH - 220));
    let ty = Math.round(290 + nextHazardRandom(state) * 200);
    if (liveAllies.length > 0) {
      const picked =
        liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!;
      tx = clampVal(picked.x + (nextHazardRandom(state) - 0.5) * 70, 76, ARENA_WIDTH - 76);
      ty = clampVal(picked.y - 36 + (nextHazardRandom(state) - 0.5) * 45, 255, 575);
    }
    if (Math.hypot(tx - playerTower.x, ty - playerTower.y) < 118) {
      ty = Math.min(ty, playerTower.y - 122);
    }
    const tentacleUnit = spawnPveUnit(
      state,
      'kraken_tentacle',
      tx,
      ty,
      cfg.tentacleStatMult * (isPhase3 ? 1.12 : 1),
      false
    );
    kr.tentacles.push({ unitId: tentacleUnit.id, x: tx, y: ty });
  }
  kr.shellActive = kr.tentacles.length >= 2;

  // 2. Tentacle Whip band hazard
  kr.whipCooldown -= dt;
  if (kr.whipCooldown <= 0 && liveAllies.length > 0) {
    kr.whipCooldown = isPhase3 ? cfg.whipIntervalSec * 0.78 : cfg.whipIntervalSec;
    const picked =
      liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!;
    const horizontal = nextHazardRandom(state) < 0.65;
    const wx = horizontal
      ? ARENA_WIDTH * 0.5
      : clampVal(picked.x, 90, ARENA_WIDTH - 90);
    const wy = horizontal
      ? clampVal(picked.y, 240, 620)
      : 420;
    const whipDmg = Math.round(cfg.whipDamage * (isPhase3 ? 1.18 : 1));
    state.hazards.push({
      id: `haz_${state.nextEntityId++}`,
      ruleId: `tentacle_whip_d${whipDmg}`,
      kind: 'tentacle_whip',
      shape: 'band',
      phase: 'telegraph',
      x: wx,
      y: wy,
      radius: 0,
      width: horizontal ? 440 : 94,
      height: horizontal ? 88 : 340,
      remaining: 1.7,
      duration: 1.7,
      tickTimer: 0,
      impactApplied: false,
    });
  }

  // 3. Ink Cloud hazard
  kr.inkCooldown -= dt;
  if (kr.inkCooldown <= 0 && liveAllies.length > 0) {
    kr.inkCooldown = isPhase3 ? cfg.inkIntervalSec * 0.8 : cfg.inkIntervalSec;
    const rangedAllies = liveAllies.filter(
      (u) => getCharacterDef(u.defId).stats.range >= 90
    );
    const pool = rangedAllies.length > 0 ? rangedAllies : liveAllies;
    const picked = pool[Math.floor(nextHazardRandom(state) * pool.length) % pool.length]!;
    state.hazards.push({
      id: `haz_${state.nextEntityId++}`,
      ruleId: `ink_cloud_d${cfg.inkDps}`,
      kind: 'ink_cloud',
      shape: 'circle',
      phase: 'telegraph',
      x: clampVal(picked.x, 75, ARENA_WIDTH - 75),
      y: clampVal(picked.y, 210, 650),
      radius: cfg.inkRadius,
      width: cfg.inkRadius * 2,
      height: cfg.inkRadius * 2,
      remaining: 1.6,
      duration: 1.6,
      tickTimer: 0,
      impactApplied: false,
    });
  }

  // 4. Whirlpool (Phase 2 & 3)
  if (pve.bossPhase >= 2) {
    kr.whirlpoolCooldown -= dt;
    if (kr.whirlpoolCooldown <= 0) {
      kr.whirlpoolCooldown = isPhase3
        ? cfg.whirlpoolIntervalSec * 0.78
        : cfg.whirlpoolIntervalSec;
      const wx = liveAllies.length > 0
        ? clampVal(
            liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!.x,
            110,
            ARENA_WIDTH - 110
          )
        : ARENA_WIDTH * 0.5;
      const wy = liveAllies.length > 0
        ? clampVal(
            liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!.y,
            280,
            560
          )
        : 430;
      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `whirlpool_d${cfg.whirlpoolDps}`,
        kind: 'whirlpool',
        shape: 'circle',
        phase: 'telegraph',
        x: wx,
        y: wy,
        radius: 86,
        width: 172,
        height: 172,
        remaining: 1.8,
        duration: 1.8,
        tickTimer: 0,
        impactApplied: false,
      });
    }
  }

  // 5. Ranged Ink Bolt against air or backline units out of melee reach
  kr.rangedCooldown -= dt;
  if (kr.rangedCooldown <= 0 && liveAllies.length > 0) {
    const bossDefStats = getCharacterDef(boss.defId).stats;
    const rangedTargets = liveAllies.filter((u) => {
      const uDef = getCharacterDef(u.defId);
      const dist = Math.hypot(u.x - boss.x, u.y - boss.y) - uDef.stats.hitRadius - bossDefStats.hitRadius;
      return isUnitFlying(u) || (dist > bossDefStats.range + 6 && dist <= 340);
    });
    if (rangedTargets.length > 0) {
      kr.rangedCooldown = isPhase3 ? 1.8 : 2.4;
      rangedTargets.sort(
        (a, b) =>
          Math.hypot(a.x - boss.x, a.y - boss.y) -
          Math.hypot(b.x - boss.x, b.y - boss.y)
      );
      const t = rangedTargets[0]!;
      const ang = Math.atan2(t.y - boss.y, t.x - boss.x);
      state.projectiles.push({
        id: `p_${state.nextEntityId++}`,
        team: 1,
        sourceKind: 'unit',
        sourceDefId: boss.defId,
        style: 'kraken_ink_bolt',
        x: boss.x + Math.cos(ang) * 38,
        y: boss.y + Math.sin(ang) * 38,
        targetX: t.x,
        targetY: t.y,
        targetId: t.id,
        speed: 320,
        damage: Math.round(bossDefStats.damage * (isPhase3 ? 0.85 : 0.72)),
        splashRadius: 34,
        targetFilter: 'all',
        slowFactor: 0.75,
        slowDuration: 1.2,
      });
    } else {
      kr.rangedCooldown = 0.6;
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function stepLeviathanBossAi(
  state: GameState,
  dt: number,
  boss: UnitState,
  bossDef: PveBossDef
): void {
  const pve = state.pveState;
  const lv = pve?.leviathan;
  const cfg = bossDef.leviathan;
  if (!pve || !lv || !cfg) return;

  boss.attackCooldown = 999;
  pve.bossHp = boss.hp;
  pve.bossMaxHp = boss.maxHp;

  const totalPhases = pve.bossTotalPhases ?? bossDef.phases.length + 1;
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  const channelSec = cfg.shieldChannelSec ?? 12.0;

  for (let idx = 0; idx < bossDef.phases.length && idx < 2; idx++) {
    const phaseTrigger = bossDef.phases[idx]!;
    if (!pve.bossPhaseTriggered[idx] && hpRatio <= phaseTrigger.hpThresholdRatio) {
      pve.bossPhaseTriggered[idx] = true;
      pve.bossPhase = phaseTrigger.phase;
      boss.bossPhase = phaseTrigger.phase;
      pve.waveBannerTitle = phaseTrigger.bannerTitle;
      pve.waveBannerTimer = 2.8;

      const shieldAmt =
        phaseTrigger.phase === 2 ? cfg.phase2ShieldHp : cfg.phase3ShieldHp;
      boss.shieldHp = shieldAmt;
      boss.maxShieldHp = shieldAmt;
      boss.shieldTimer = Math.max(14, channelSec + 2);
      lv.shieldChannelDuration = channelSec;
      lv.shieldChannelRemaining = channelSec;

      // Spawn interactive Dorsal Spine Coils in mid-arena (breaking them shatters the Scale Shield!)
      const existingCoils = lv.coils ?? [];
      for (const oldCoil of existingCoils) {
        const oldUnit = state.units.find((u) => u.id === oldCoil.unitId);
        if (oldUnit) oldUnit.hp = 0;
      }
      const coilSpots: Array<[number, number]> =
        phaseTrigger.phase === 2
          ? [[270, 330]]
          : [
              [158, 336],
              [382, 336],
            ];
      lv.coils = [];
      lv.coilTotalForShield = coilSpots.length;
      const coilMult = phaseTrigger.phase === 3 ? 1.12 : 1.0;
      for (const [cx, cy] of coilSpots) {
        const coilUnit = spawnPveUnit(state, 'leviathan_coil', cx, cy, coilMult);
        lv.coils.push({ unitId: coilUnit.id, x: cx, y: cy });
        pushFx(state, {
          type: 'leviathan_dive',
          x: cx,
          y: cy,
          team: 1,
          radius: 44,
        });
      }

      // Trigger a dramatic tidal wave across the center
      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `tidal_wave_d${phaseTrigger.phase === 3 ? 95 : 70}`,
        kind: 'tidal_wave',
        shape: 'band',
        phase: 'telegraph',
        x: ARENA_WIDTH * 0.5,
        y: 420,
        radius: 0,
        width: 500,
        height: 175,
        remaining: 1.85,
        duration: 1.85,
        tickTimer: 0,
        impactApplied: false,
      });

      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 150,
        color: phaseTrigger.phase >= totalPhases ? '#ef4444' : '#22d3ee',
      });

      spawnPhaseMinions(
        state,
        boss,
        phaseTrigger.spawns,
        Boolean(phaseTrigger.scatterAcrossMap)
      );
    }
  }

  lv.enraged = pve.bossPhase >= 3;

  // Track interactive Dorsal Spine Coils: breaking a coil chunks the Scale Shield & damages Leviratr!
  if (lv.coils && lv.coils.length > 0) {
    const survivingCoils: typeof lv.coils = [];
    const totalCoils = Math.max(1, lv.coilTotalForShield ?? lv.coils.length);
    for (const ref of lv.coils) {
      const unit = state.units.find((u) => u.id === ref.unitId && u.hp > 0);
      if (unit) {
        survivingCoils.push({ unitId: unit.id, x: unit.x, y: unit.y });
      } else {
        // Coil broken by player!
        const shieldChunk = Math.ceil(boss.maxShieldHp / totalCoils);
        if (boss.shieldHp > 0) {
          boss.shieldHp = Math.max(0, boss.shieldHp - shieldChunk);
        }
        const severDmg = Math.round(boss.maxHp * 0.035);
        boss.hp = Math.max(1, boss.hp - severDmg);
        boss.hitFlash = 0.22;
        pve.bossHp = boss.hp;
        pushFx(state, {
          type: 'kraken_sever',
          x: ref.x,
          y: ref.y,
          team: 0,
          value: severDmg,
          radius: 56,
          isUltimate: true,
        });
      }
    }
    lv.coils = survivingCoils;
  }

  const clearLeftoverCoils = () => {
    if (!lv.coils || lv.coils.length === 0) return;
    for (const ref of lv.coils) {
      const unit = state.units.find((u) => u.id === ref.unitId);
      if (unit && unit.hp > 0) {
        unit.fadeOutDuration = 0.35;
        unit.fadeOutTimer = 0.35;
      }
    }
    lv.coils = [];
  };

  // Interactive Scale Shield channeling -> Stagger if broken in time, Tidal Cataclysm if not
  if ((lv.shieldChannelRemaining ?? 0) > 0) {
    if (boss.shieldHp <= 0) {
      clearLeftoverCoils();
      lv.shieldChannelRemaining = 0;
      lv.shieldActive = false;
      lv.breathCharge = 0;
      lv.sweepTimer = 0;
      lv.sweepTelegraph = 0;
      lv.tailWhipTelegraph = 0;
      const stagDur = cfg.staggerDurationSec ?? 3.5;
      lv.phase = 'staggered';
      lv.phaseElapsed = 0;
      lv.phaseDuration = stagDur;
      lv.staggerDuration = stagDur;
      lv.staggerRemaining = stagDur;
      boss.wormSubmerged = false;
      pushFx(state, {
        type: 'leviathan_stagger',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 95,
        isUltimate: true,
      });
    } else {
      lv.shieldChannelRemaining = Math.max(0, (lv.shieldChannelRemaining ?? 0) - dt);
      if (lv.shieldChannelRemaining <= 0 && boss.shieldHp > 0) {
        clearLeftoverCoils();
        boss.shieldHp = 0;
        boss.maxShieldHp = 0;
        boss.shieldTimer = 0;
        boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * 0.04));
        pve.bossHp = boss.hp;
        state.hazards.push({
          id: `haz_${state.nextEntityId++}`,
          ruleId: 'tidal_wave_d115',
          kind: 'tidal_wave',
          shape: 'band',
          phase: 'telegraph',
          x: ARENA_WIDTH * 0.5,
          y: 420,
          radius: 0,
          width: 520,
          height: 260,
          remaining: 1.45,
          duration: 1.45,
          tickTimer: 0,
          impactApplied: false,
        });
        pushFx(state, {
          type: 'boss_roar',
          x: boss.x,
          y: boss.y,
          team: 1,
          radius: 170,
          color: '#22d3ee',
        });
      }
    }
  }

  lv.shieldActive = boss.shieldHp > 0;

  const updateSpine = () => {
    const anchorX = lv.headX;
    const anchorY = lv.headY - 10;
    if (lv.spine.length === 0) {
      for (let i = 0; i < 16; i++) {
        lv.spine.push({ x: anchorX, y: anchorY - i * 15, angle: Math.PI / 2 });
      }
      return;
    }
    lv.spine[0] = { x: anchorX, y: anchorY, angle: lv.headAngle };
    const spacing = 15;
    const isSurfaced =
      lv.phase === 'patrolling' ||
      lv.phase === 'emerged' ||
      lv.phase === 'staggered';
    for (let i = 1; i < lv.spine.length; i++) {
      const prev = lv.spine[i - 1]!;
      const cur = lv.spine[i]!;
      let targetX = cur.x;
      let targetY = cur.y;
      if (isSurfaced) {
        // Gentle northward abyssal bias keeps the serpentine body behind his neck without 180-deg folds
        targetX = cur.x + (prev.x - cur.x) * 0.08;
        targetY = Math.min(cur.y, prev.y - 10);
      }
      const sdx = prev.x - targetX;
      const sdy = prev.y - targetY;
      const sdist = Math.hypot(sdx, sdy);
      if (sdist > 0.001) {
        const ang = Math.atan2(sdy, sdx);
        cur.x = prev.x - Math.cos(ang) * spacing;
        cur.y = prev.y - Math.sin(ang) * spacing;
        cur.angle = ang;
      }
    }
  };

  const liveAllies = state.units.filter(
    (u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u)
  );

  lv.coralGlow = Math.max(0, (lv.coralGlow ?? 0) - dt * 0.75);

  if (lv.phase === 'staggered') {
    boss.wormSubmerged = false;
    lv.phaseElapsed += dt;
    lv.staggerRemaining = Math.max(0, lv.phaseDuration - lv.phaseElapsed);
    lv.breathCharge = 0;
    lv.sweepTimer = 0;
    lv.sweepTelegraph = 0;
    lv.tailWhipTelegraph = 0;
    updateSpine();

    if (lv.phaseElapsed >= lv.phaseDuration) {
      lv.staggerRemaining = 0;
      if (lv.headY > cfg.patrolY + 40) {
        lv.resurfaceStartY = lv.headY;
        lv.phase = 'resurfacing';
        lv.phaseElapsed = 0;
        lv.phaseDuration = 0.75;
      } else {
        lv.phase = 'patrolling';
        lv.phaseElapsed = 0;
        lv.phaseDuration = 999;
        const midX = (cfg.patrolMinX + cfg.patrolMaxX) * 0.5;
        const ampX = Math.max(1, (cfg.patrolMaxX - cfg.patrolMinX) * 0.5);
        lv.patrolPhase = Math.asin(clampVal((lv.headX - midX) / ampX, -1, 1));
      }
    }
    pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
    return;
  }

  // Bioluminescent coral lateral current in Phase 3
  if (lv.enraged) {
    if ((lv.currentTimer ?? 0) > 0 && lv.currentDir) {
      lv.currentTimer = Math.max(0, (lv.currentTimer ?? 0) - dt);
      lv.coralGlow = 1;
      for (const u of liveAllies) {
        if (isStaticUnit(u.defId)) continue;
        const uHitR = getCharacterDef(u.defId).stats.hitRadius;
        u.x = clampVal(
          u.x + lv.currentDir * 26 * dt,
          uHitR + 24,
          ARENA_WIDTH - uHitR - 24
        );
      }
      if (lv.currentTimer <= 0) {
        lv.currentDir = 0;
      }
    } else {
      lv.currentCooldown = (lv.currentCooldown ?? 8.0) - dt;
      if (lv.currentCooldown <= 0 && liveAllies.length > 0) {
        lv.currentDir = nextHazardRandom(state) < 0.5 ? -1 : 1;
        lv.currentTimer = 4.0;
        lv.currentCooldown = 13.0;
        lv.coralGlow = 1;
      }
    }
  } else {
    lv.currentDir = 0;
    lv.currentTimer = 0;
  }

  // Periodic Abyss Geyser storm across all phases (pulsing side corals beforehand)
  lv.geyserCooldown -= dt;
  if (lv.geyserCooldown <= 1.1 && liveAllies.length > 0) {
    lv.coralGlow = Math.max(lv.coralGlow ?? 0, 0.85);
  }
  if (lv.geyserCooldown <= 0 && liveAllies.length > 0) {
    lv.coralGlow = 1;
    lv.geyserCooldown = lv.enraged
      ? cfg.enragedGeyserIntervalSec
      : cfg.geyserIntervalSec;
    const gCount =
      pve.bossPhase >= 3
        ? cfg.geyserCountP3
        : pve.bossPhase === 2
          ? cfg.geyserCountP2
          : cfg.geyserCountP1;
    for (let g = 0; g < gCount; g++) {
      let gx: number;
      let gy: number;
      if (g < liveAllies.length) {
        const picked =
          liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!;
        gx = clampVal(picked.x + (nextHazardRandom(state) - 0.5) * 80, 62, ARENA_WIDTH - 62);
        gy = clampVal(picked.y + (nextHazardRandom(state) - 0.5) * 65, 160, 660);
      } else {
        gx = Math.round(70 + nextHazardRandom(state) * (ARENA_WIDTH - 140));
        gy = Math.round(200 + nextHazardRandom(state) * 420);
      }
      const gDmg = Math.round(cfg.geyserDamage * (lv.enraged ? 1.15 : 1));
      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `abyss_geyser_d${gDmg}`,
        kind: 'abyss_geyser',
        shape: 'circle',
        phase: 'telegraph',
        x: gx,
        y: gy,
        radius: cfg.geyserRadius,
        width: cfg.geyserRadius * 2,
        height: cfg.geyserRadius * 2,
        remaining: 1.65,
        duration: 1.65,
        tickTimer: 0,
        impactApplied: false,
      });
    }
  }

  // Tail Whip punish against melee swarms (Phase 2+) when surfaced
  if (
    pve.bossPhase >= 2 &&
    (lv.phase === 'patrolling' || lv.phase === 'emerged')
  ) {
    if ((lv.tailWhipTelegraph ?? 0) > 0) {
      lv.tailWhipTelegraph = Math.max(0, (lv.tailWhipTelegraph ?? 0) - dt);
      if (lv.tailWhipTelegraph <= 0) {
        const whipX = lv.tailWhipX ?? boss.x;
        const whipY = lv.tailWhipY ?? Math.min(460, boss.y + 38);
        const whipR = lv.tailWhipRadius ?? cfg.tailWhipRadius ?? 118;
        const whipDmg = Math.round(
          (cfg.tailWhipDamage ?? 135) * (lv.enraged ? 1.15 : 1)
        );
        for (const u of liveAllies) {
          const uHitR = getCharacterDef(u.defId).stats.hitRadius;
          if (Math.hypot(u.x - whipX, u.y - whipY) <= whipR + uHitR) {
            dealDamageToUnit(state, 1, u, whipDmg, boss.defId);
            if (u.hp > 0 && !isStaticUnit(u.defId)) {
              const dxW = u.x - whipX;
              u.knockbackVx = dxW >= 0 ? 48 : -48;
              u.knockbackVy = 115;
              u.knockbackTimer = Math.max(u.knockbackTimer, 0.34);
            }
          }
        }
        pushFx(state, {
          type: 'leviathan_tail_whip',
          x: whipX,
          y: whipY,
          team: 1,
          radius: whipR,
        });
      }
    } else {
      lv.tailWhipCooldown = (lv.tailWhipCooldown ?? 6.0) - dt;
      if (lv.tailWhipCooldown <= 0) {
        const swarmCount = liveAllies.filter(
          (u) => Math.hypot(u.x - boss.x, u.y - (boss.y + 30)) <= 125
        ).length;
        if (swarmCount >= 2) {
          const dur = 0.95;
          lv.tailWhipDuration = dur;
          lv.tailWhipTelegraph = dur;
          lv.tailWhipX = boss.x;
          lv.tailWhipY = boss.y + 18;
          lv.tailWhipRadius = cfg.tailWhipRadius ?? 118;
          lv.tailWhipCooldown = lv.enraged ? 7.5 : (cfg.tailWhipCooldownSec ?? 9.5);
        }
      }
    }
  } else {
    lv.tailWhipTelegraph = 0;
  }

  const stepBreathOrSweep = () => {
    if (lv.enraged && lv.phase === 'patrolling') {
      if ((lv.sweepTelegraph ?? 0) > 0) {
        lv.sweepTelegraph = Math.max(0, (lv.sweepTelegraph ?? 0) - dt);
        const startA = lv.sweepStartAngle ?? Math.PI / 2 - 0.68;
        lv.breathAimAngle = startA;
        lv.sweepCurrentAngle = startA;
        lv.breathCharge = clampVal(1 - lv.sweepTelegraph / 0.85, 0, 1);
        if (lv.sweepTelegraph <= 0) {
          const dur = cfg.sweepDurationSec ?? 1.6;
          lv.sweepDuration = dur;
          lv.sweepTimer = dur;
          lv.sweepTickTimer = 0.05;
          lv.breathCharge = 0;
        }
        return;
      }

      if ((lv.sweepTimer ?? 0) > 0) {
        lv.sweepTimer = Math.max(0, (lv.sweepTimer ?? 0) - dt);
        const dur = Math.max(0.1, lv.sweepDuration ?? cfg.sweepDurationSec ?? 1.6);
        const prog = 1 - lv.sweepTimer / dur;
        const startA = lv.sweepStartAngle ?? Math.PI / 2 - 0.68;
        const endA = lv.sweepEndAngle ?? Math.PI / 2 + 0.68;
        const curA = startA + (endA - startA) * prog;
        lv.sweepCurrentAngle = curA;
        lv.breathAimAngle = curA;
        lv.breathCharge = 0;

        lv.sweepTickTimer = (lv.sweepTickTimer ?? 0) - dt;
        if (lv.sweepTickTimer <= 0) {
          lv.sweepTickTimer = 0.25;
          const beamLen = 340;
          const mouthX = lv.headX + Math.cos(curA) * 44;
          const mouthY = lv.headY + Math.sin(curA) * 44;
          const bx2 = mouthX + Math.cos(curA) * beamLen;
          const by2 = mouthY + Math.sin(curA) * beamLen;
          const tickDmg = cfg.sweepDamagePerTick ?? 55;
          for (const u of liveAllies) {
            const uHitR = getCharacterDef(u.defId).stats.hitRadius;
            if (pointToSegmentDist(u.x, u.y, mouthX, mouthY, bx2, by2) <= 26 + uHitR) {
              dealDamageToUnit(state, 1, u, tickDmg, boss.defId);
              if (u.hp > 0) {
                applySlow(u, 0.82, 0.6);
              }
            }
          }
        }
        return;
      }

      lv.sweepCooldown = (lv.sweepCooldown ?? 7.5) - dt;
      if (lv.sweepCooldown <= 0 && liveAllies.length > 0) {
        const leftToRight = (lv.sweepStartAngle ?? 0) > Math.PI / 2;
        lv.sweepStartAngle = leftToRight ? Math.PI / 2 - 0.68 : Math.PI / 2 + 0.68;
        lv.sweepEndAngle = leftToRight ? Math.PI / 2 + 0.68 : Math.PI / 2 - 0.68;
        lv.sweepCurrentAngle = lv.sweepStartAngle;
        lv.breathAimAngle = lv.sweepStartAngle;
        lv.sweepTelegraph = 0.85;
        lv.sweepCooldown = cfg.sweepCooldownSec ?? 11.0;
        lv.breathCharge = 0.05;
        return;
      }
    }

    lv.breathCooldown -= dt;
    const inRange = liveAllies
      .map((u) => ({
        u,
        d: Math.hypot(u.x - boss.x, u.y - boss.y),
      }))
      .filter((entry) => entry.d <= 380)
      .sort((a, b) => a.d - b.d);

    if (inRange.length > 0) {
      const target = inRange[0]!.u;
      const rawAng = Math.atan2(target.y - boss.y, target.x - boss.x);
      const aim = clampVal(rawAng, Math.PI / 2 - 0.72, Math.PI / 2 + 0.72);
      lv.breathAimAngle = aim;
      if (lv.breathCooldown <= 0.45 && lv.breathCooldown > 0) {
        lv.breathCharge = clampVal(1 - lv.breathCooldown / 0.45, 0, 1);
      }
      if (lv.breathCooldown <= 0) {
        lv.breathCharge = 0;
        lv.breathCooldown = lv.enraged
          ? cfg.enragedBreathIntervalSec
          : cfg.breathIntervalSec;
        const mouthX = boss.x + Math.cos(aim) * 44;
        const mouthY = boss.y + Math.sin(aim) * 44;
        state.projectiles.push({
          id: `p_${state.nextEntityId++}`,
          team: 1,
          sourceKind: 'unit',
          sourceDefId: boss.defId,
          style: 'leviathan_plasma',
          x: mouthX,
          y: mouthY,
          targetX: target.x,
          targetY: target.y,
          targetId: target.id,
          speed: 340,
          damage: Math.round(cfg.breathDamage * (lv.enraged ? 1.15 : 1)),
          splashRadius: cfg.breathSplashRadius,
          targetFilter: 'all',
          slowFactor: 0.78,
          slowDuration: 1.0,
        });
      }
    } else {
      lv.breathCharge = 0;
    }
  };

  lv.phaseElapsed += dt;

  if (lv.phase === 'patrolling') {
    boss.wormSubmerged = false;
    const isSweeping = (lv.sweepTelegraph ?? 0) > 0 || (lv.sweepTimer ?? 0) > 0;
    const baseSpeed = lv.enraged ? cfg.enragedPatrolSpeed : cfg.patrolSpeed;
    const speed = isSweeping ? baseSpeed * 0.15 : baseSpeed;
    lv.patrolPhase += dt * (speed / 95);
    const midX = (cfg.patrolMinX + cfg.patrolMaxX) * 0.5;
    const ampX = (cfg.patrolMaxX - cfg.patrolMinX) * 0.5;
    const nextX = midX + Math.sin(lv.patrolPhase) * ampX;
    const targetY = cfg.patrolY + Math.sin(lv.patrolPhase * 2) * 22;
    const nextY = lv.headY + (targetY - lv.headY) * Math.min(1, dt * 6);
    const dx = nextX - lv.headX;
    const dy = nextY - lv.headY;
    if (Math.hypot(dx, dy) > 0.1) {
      lv.headAngle = Math.atan2(dy, dx);
    }
    lv.headX = nextX;
    lv.headY = nextY;
    boss.x = lv.headX;
    boss.y = lv.headY;
    boss.facingLeft = dx < 0;
    updateSpine();

    stepBreathOrSweep();

    // Check Dive Surge trigger
    lv.diveCooldown -= dt;
    if (lv.diveCooldown <= 0 && !isSweeping) {
      const lanes = [115, 270, 425];
      let bestLane = lanes[1]!;
      let bestScore = -1;
      for (const lx of lanes) {
        let count = 0;
        for (const u of liveAllies) {
          if (Math.abs(u.x - lx) <= cfg.diveLaneWidth * 0.65) {
            count += 1;
          }
        }
        if (count > bestScore) {
          bestScore = count;
          bestLane = lx;
        }
      }
      if (bestScore <= 0 && liveAllies.length > 0) {
        bestLane = clampVal(liveAllies[0]!.x, 95, ARENA_WIDTH - 95);
      }

      lv.phase = 'diving_telegraph';
      lv.phaseElapsed = 0;
      lv.phaseDuration = cfg.diveTelegraphSec;
      lv.surgeLaneX = bestLane;
      lv.surgeWidth = cfg.diveLaneWidth;
      lv.surgeProgress = 0;
      lv.surgeDamageApplied = false;
      lv.surgeHitIds = [];
      lv.breathCharge = 0;
      lv.sweepTimer = 0;
      lv.sweepTelegraph = 0;
      lv.tailWhipTelegraph = 0;
      boss.wormSubmerged = true;
      pushFx(state, {
        type: 'leviathan_dive',
        x: lv.headX,
        y: lv.headY,
        team: 1,
        radius: 68,
      });
    }
  } else if (lv.phase === 'diving_telegraph') {
    boss.wormSubmerged = true;
    lv.breathCharge = 0;
    lv.sweepTimer = 0;
    lv.sweepTelegraph = 0;
    // Slide head underwater toward start of surge lane
    lv.headX += (lv.surgeLaneX - lv.headX) * Math.min(1, dt * 4.5);
    lv.headY += (120 - lv.headY) * Math.min(1, dt * 4.5);
    lv.headAngle = Math.PI / 2;
    boss.x = lv.headX;
    boss.y = lv.headY;
    updateSpine();

    if (lv.phaseElapsed >= lv.phaseDuration) {
      lv.phase = 'surging';
      lv.phaseElapsed = 0;
      lv.phaseDuration = cfg.diveSurgeSec;
      lv.surgeProgress = 0;
      lv.surgeDamageApplied = false;
      lv.surgeHitIds = [];
      pushFx(state, {
        type: 'leviathan_surge',
        x: lv.surgeLaneX,
        y: 360,
        team: 1,
        radius: lv.surgeWidth * 0.65,
      });
    }
  } else if (lv.phase === 'surging') {
    boss.wormSubmerged = true;
    const prog = Math.min(1, lv.phaseElapsed / Math.max(0.1, lv.phaseDuration));
    lv.surgeProgress = prog;
    const waveY = 120 + prog * 530;
    lv.headX = lv.surgeLaneX;
    lv.headY = 120 + Math.sin(prog * Math.PI * 0.5) * 215;
    lv.headAngle = Math.PI / 2;
    boss.x = lv.headX;
    boss.y = lv.headY;
    updateSpine();

    // Progressive wave hit detection as the tsunami crest sweeps southward
    const halfW = lv.surgeWidth * 0.5;
    const dmg = Math.round(cfg.diveDamage * (lv.enraged ? 1.18 : 1));
    const hitIds = (lv.surgeHitIds ??= []);
    for (const u of state.units) {
      if (u.team !== 0 || u.hp <= 0 || isUnitFadingOut(u) || hitIds.includes(u.id)) {
        continue;
      }
      const uHitR = getCharacterDef(u.defId).stats.hitRadius;
      if (
        Math.abs(u.x - lv.surgeLaneX) <= halfW + uHitR &&
        u.y >= waveY - 64 &&
        u.y <= waveY + 42
      ) {
        hitIds.push(u.id);
        lv.surgeDamageApplied = true;
        dealDamageToUnit(state, 1, u, dmg, boss.defId);
        if (u.hp > 0 && !isStaticUnit(u.defId)) {
          u.knockbackVx = u.x < lv.surgeLaneX ? -48 : 48;
          u.knockbackVy = cfg.diveKnockbackY;
          u.knockbackTimer = Math.max(u.knockbackTimer, 0.36);
        }
      }
    }

    if (lv.phaseElapsed >= lv.phaseDuration) {
      const emergedDur = cfg.emergedDurationSec ?? 2.6;
      const clampedX = clampVal(lv.surgeLaneX, 110, ARENA_WIDTH - 110);
      lv.phase = 'emerged';
      lv.phaseElapsed = 0;
      lv.phaseDuration = emergedDur;
      boss.wormSubmerged = false;
      lv.headX = clampedX;
      lv.headY = 335;
      lv.headAngle = Math.PI / 2;
      boss.x = lv.headX;
      boss.y = lv.headY;
      updateSpine();
      pushFx(state, {
        type: 'leviathan_dive',
        x: lv.headX,
        y: lv.headY,
        team: 1,
        radius: 62,
      });
    }
  } else if (lv.phase === 'emerged') {
    boss.wormSubmerged = false;
    const baseAnchorX = clampVal(lv.surgeLaneX, 110, ARENA_WIDTH - 110);
    lv.headX = baseAnchorX + Math.sin(lv.phaseElapsed * 2.2) * 10;
    lv.headY = 335 + Math.cos(lv.phaseElapsed * 1.8) * 5;
    lv.headAngle = Math.PI / 2;
    boss.x = lv.headX;
    boss.y = lv.headY;
    updateSpine();
    stepBreathOrSweep();

    if (lv.phaseElapsed >= lv.phaseDuration) {
      lv.breathCharge = 0;
      lv.resurfaceStartY = lv.headY;
      lv.phase = 'resurfacing';
      lv.phaseElapsed = 0;
      lv.phaseDuration = 0.75;
    }
  } else if (lv.phase === 'resurfacing') {
    const t = Math.min(1, lv.phaseElapsed / Math.max(0.1, lv.phaseDuration));
    const smoothT = t * t * (3 - 2 * t);
    const startY = lv.resurfaceStartY ?? 335;
    lv.headX = clampVal(lv.surgeLaneX, 110, ARENA_WIDTH - 110);
    lv.headY = startY + (cfg.patrolY - startY) * smoothT;
    lv.headAngle = -Math.PI / 2;
    boss.x = lv.headX;
    boss.y = lv.headY;
    updateSpine();

    if (t >= 0.55) {
      boss.wormSubmerged = false;
    }
    if (lv.phaseElapsed >= lv.phaseDuration) {
      boss.wormSubmerged = false;
      lv.phase = 'patrolling';
      lv.phaseElapsed = 0;
      lv.phaseDuration = 999;
      lv.diveCooldown = lv.enraged
        ? cfg.enragedDiveCooldownSec
        : cfg.diveCooldownSec;
      const midX = (cfg.patrolMinX + cfg.patrolMaxX) * 0.5;
      const ampX = Math.max(1, (cfg.patrolMaxX - cfg.patrolMinX) * 0.5);
      lv.patrolPhase = Math.asin(clampVal((lv.headX - midX) / ampX, -1, 1));
      lv.headAngle = 0;
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

function stepArebolaBossAi(
  state: GameState,
  dt: number,
  boss: UnitState,
  bossDef: PveBossDef
): void {
  const pve = state.pveState;
  const ar = pve?.arebola;
  const cfg = bossDef.arebola;
  if (!pve || !ar || !cfg) return;

  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  for (let idx = 0; idx < bossDef.phases.length && idx < 2; idx++) {
    const pt = bossDef.phases[idx]!;
    if (!pve.bossPhaseTriggered[idx] && hpRatio <= pt.hpThresholdRatio) {
      pve.bossPhaseTriggered[idx] = true;
      pve.bossPhase = pt.phase;
      boss.bossPhase = pt.phase;
      pve.waveBannerTitle = pt.bannerTitle;
      pve.waveBannerTimer = 2.8;
      if (pt.phase >= 3) {
        ar.enraged = true;
      }
      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 155,
        color: pt.phase >= 3 ? '#e879f9' : '#84cc16',
      });
      for (const s of pt.spawns) {
        const count = s.count;
        for (let i = 0; i < count; i++) {
          const sx = Math.max(60, Math.min(ARENA_WIDTH - 60, (s.lane === 'left' ? 120 : s.lane === 'right' ? 420 : i % 2 === 0 ? 120 : 420) + (nextHazardRandom(state) - 0.5) * 40));
          const sy = 150 + nextHazardRandom(state) * 45;
          spawnPveUnit(state, s.defId, sx, sy, s.statMultiplier ?? 1, false);
        }
      }
    }
  }

  // Synchroniser les bulbes vivants et détecter les bulbes détruits en P3
  const nextPods = [];
  for (const podRef of ar.pods) {
    const podUnit = state.units.find((u) => u.id === podRef.unitId && u.hp > 0);
    if (podUnit) {
      nextPods.push(podRef);
    } else if (ar.enraged && cfg.podExplodeOnDeathP3Damage > 0) {
      pushFx(state, {
        type: 'splash',
        x: podRef.x,
        y: podRef.y,
        team: 1,
        sourceDefId: 'arebola_pod',
        radius: 75,
        color: '#a3e635',
      });
      for (const u of state.units) {
        if (u.team !== 0 || u.hp <= 0 || isUnitFadingOut(u)) continue;
        if (Math.hypot(u.x - podRef.x, u.y - podRef.y) <= 75) {
          dealDamageToUnit(state, 1, u, cfg.podExplodeOnDeathP3Damage, 'arebola_pod');
        }
      }
    }
  }
  ar.pods = nextPods;
  ar.sapHealingActive = ar.pods.length > 0;

  // Soin d'Arebola via la sève de ses bulbes
  if (ar.pods.length > 0 && boss.hp > 0 && boss.hp < boss.maxHp) {
    const healGain = cfg.podHealPerSec * ar.pods.length * dt;
    boss.hp = Math.min(boss.maxHp, boss.hp + healGain);
    pve.bossHp = boss.hp;
  }

  // Faire pousser de nouveaux bulbes
  const maxPods = pve.bossPhase >= 3 ? cfg.maxPodsP3 : pve.bossPhase === 2 ? cfg.maxPodsP2 : cfg.maxPodsP1;
  ar.podCooldown -= dt;
  if (ar.podCooldown <= 0) {
    ar.podCooldown = ar.enraged ? cfg.enragedPodIntervalSec : cfg.podIntervalSec;
    if (ar.pods.length < maxPods) {
      const side = ar.pods.length % 2 === 0 ? -1 : 1;
      const px = clampVal(
        boss.x + side * (110 + nextHazardRandom(state) * 75),
        74,
        ARENA_WIDTH - 74
      );
      const py = clampVal(205 + nextHazardRandom(state) * 95, 165, 340);
      const pod = spawnPveUnit(state, 'arebola_pod', px, py, cfg.podStatMult, false);
      ar.pods.push({ unitId: pod.id, x: px, y: py });
      ar.sapHealingActive = true;
    }
  }

  // Éruption de racines ciblées (root_eruption)
  ar.rootCooldown -= dt;
  if (ar.rootCooldown <= 0) {
    ar.rootCooldown = ar.enraged ? cfg.enragedRootIntervalSec : cfg.rootIntervalSec;
    const rootCount =
      pve.bossPhase >= 3 ? cfg.rootCountP3 : pve.bossPhase === 2 ? cfg.rootCountP2 : cfg.rootCountP1;
    const liveAllies = state.units.filter((u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u));
    for (let r = 0; r < rootCount; r++) {
      let rx = Math.round(90 + nextHazardRandom(state) * (ARENA_WIDTH - 180));
      let ry = Math.round(240 + nextHazardRandom(state) * 320);
      if (liveAllies.length > 0) {
        const picked =
          liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!;
        rx = clampVal(picked.x + (nextHazardRandom(state) - 0.5) * 48, 66, ARENA_WIDTH - 66);
        ry = clampVal(picked.y + (nextHazardRandom(state) - 0.5) * 42, 135, 675);
      }
      state.hazards.push({
        id: `haz_${state.nextEntityId++}`,
        ruleId: `root_eruption_d${cfg.rootDamage}`,
        kind: 'root_eruption',
        shape: 'circle',
        phase: 'telegraph',
        x: rx,
        y: ry,
        radius: cfg.rootRadius,
        width: cfg.rootRadius * 2,
        height: cfg.rootRadius * 2,
        remaining: 1.65,
        duration: 1.65,
        tickTimer: 0,
        impactApplied: false,
      });
    }
  }

  // Nuage de spores dès la Phase 1 pour empêcher le stacking en retrait
  ar.sporeCooldown -= dt;
  if (ar.sporeCooldown <= 0) {
    ar.sporeCooldown = pve.bossPhase >= 2 ? cfg.sporeIntervalSec * 0.78 : cfg.sporeIntervalSec;
    const liveAllies = state.units.filter((u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u));
    const backline = liveAllies.filter((u) => getCharacterDef(u.defId).stats.range >= 95);
    const pool = backline.length > 0 ? backline : liveAllies;
    let sx = Math.round(95 + nextHazardRandom(state) * (ARENA_WIDTH - 190));
    let sy = Math.round(250 + nextHazardRandom(state) * 290);
    if (pool.length > 0) {
      const picked = pool[Math.floor(nextHazardRandom(state) * pool.length) % pool.length]!;
      sx = clampVal(picked.x + (nextHazardRandom(state) - 0.5) * 40, 68, ARENA_WIDTH - 68);
      sy = clampVal(picked.y + (nextHazardRandom(state) - 0.5) * 36, 150, 660);
    }
    state.hazards.push({
      id: `haz_${state.nextEntityId++}`,
      ruleId: 'toxic_spore_cloud_d18',
      kind: 'toxic_spore_cloud',
      shape: 'circle',
      phase: 'telegraph',
      x: sx,
      y: sy,
      radius: 68,
      width: 136,
      height: 136,
      remaining: 1.65,
      duration: 1.65,
      tickTimer: 0,
      impactApplied: false,
    });
  }

  // Renforts périodiques de la jungle pour contrer l'accumulation initiale
  const escortInterval = cfg.escortIntervalSec ?? 20;
  ar.escortCooldown = (ar.escortCooldown ?? escortInterval) - dt;
  if (ar.escortCooldown <= 0) {
    ar.escortCooldown = ar.enraged ? escortInterval * 0.82 : escortInterval;
    const aliveEnemies = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
    if (aliveEnemies < 6) {
      const leftSide = nextHazardRandom(state) < 0.5;
      const sx1 = leftSide ? 112 : 428;
      if (nextHazardRandom(state) < 0.55) {
        spawnPveUnit(state, 'acid_mantis', sx1, 165, 0.86, false);
      } else {
        spawnPveUnit(state, 'venom_hornet', sx1, 155, 0.86, false);
        spawnPveUnit(state, 'venom_hornet', leftSide ? 428 : 112, 155, 0.86, false);
      }
    }
  }

  // Salves d'épines à distance (thorn_volley)
  ar.thornCooldown -= dt;
  if (ar.thornCooldown <= 0) {
    ar.thornCooldown = ar.enraged ? cfg.thornIntervalSec * 0.78 : cfg.thornIntervalSec;
    const allies = state.units
      .filter((u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u))
      .sort((a, b) => Math.hypot(a.x - boss.x, a.y - boss.y) - Math.hypot(b.x - boss.x, b.y - boss.y));
    const shots = pve.bossPhase >= 2 ? 3 : 2;
    for (let i = 0; i < shots && i < allies.length; i++) {
      const target = allies[i]!;
      state.projectiles.push({
        id: `p_${state.nextEntityId++}`,
        team: 1,
        sourceKind: 'unit',
        sourceDefId: 'arebola',
        style: 'thorn_volley',
        x: boss.x,
        y: boss.y + 18,
        targetX: target.x,
        targetY: target.y,
        targetId: target.id,
        speed: 315,
        damage: cfg.thornDamage,
        splashRadius: 32,
        targetFilter: 'all',
        poisonDps: 32,
        poisonDuration: 2.5,
      });
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
}

function stepOscureovBossAi(
  state: GameState,
  dt: number,
  boss: UnitState,
  bossDef: PveBossDef
): void {
  const pve = state.pveState;
  const os = pve?.oscureov;
  const cfg = bossDef.oscureov;
  if (!pve || !os || !cfg) return;

  const hpRatio = boss.hp / Math.max(1, boss.maxHp);

  // Transitions de phase
  for (let idx = 0; idx < bossDef.phases.length && idx < 2; idx++) {
    const pt = bossDef.phases[idx]!;
    if (!pve.bossPhaseTriggered[idx] && hpRatio <= pt.hpThresholdRatio) {
      pve.bossPhaseTriggered[idx] = true;
      pve.bossPhase = pt.phase;
      boss.bossPhase = pt.phase;
      pve.waveBannerTitle = pt.bannerTitle;
      pve.waveBannerTimer = 2.8;
      if (pt.phase >= 3) {
        os.enraged = true;
      }
      // Déclencher un Voile d'Ombre dramatique à chaque transition de phase
      os.darknessTimer = cfg.darknessDurationSec;
      os.darknessDuration = cfg.darknessDurationSec;
      os.darknessCooldown = cfg.darknessCooldownSec;

      pushFx(state, {
        type: 'boss_roar',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 165,
        color: pt.phase >= 3 ? '#e11d48' : '#a855f7',
      });
      for (const s of pt.spawns) {
        for (let i = 0; i < s.count; i++) {
          const sx = clampVal(
            (i % 2 === 0 ? 115 : 425) + (nextHazardRandom(state) - 0.5) * 45,
            56,
            ARENA_WIDTH - 56
          );
          const sy = 130 + nextHazardRandom(state) * 55;
          spawnPveUnit(state, s.defId, sx, sy, s.statMultiplier ?? 1, false);
        }
      }
    }
  }

  // Mise à jour du Voile d'Ombre sur la carte (alpha lissé et plafonné)
  os.darknessCooldown = Math.max(0, os.darknessCooldown - dt);
  if (os.darknessTimer > 0) {
    os.darknessTimer = Math.max(0, os.darknessTimer - dt);
    const elapsedDark = os.darknessDuration - os.darknessTimer;
    const fadeIn = Math.min(1, elapsedDark / 0.6);
    const fadeOut = Math.min(1, os.darknessTimer / 0.9);
    os.darknessAlpha = Math.round(cfg.darknessMaxAlpha * Math.min(fadeIn, fadeOut) * 1000) / 1000;
  } else {
    os.darknessAlpha = 0;
  }

  // Nettoyer les clones morts
  os.cloneIds = os.cloneIds.filter((cid) =>
    state.units.some((u) => u.id === cid && u.hp > 0)
  );

  // Fissures d'Ombre périodiques (P2/P3)
  if (pve.bossPhase >= 2) {
    os.riftCooldown -= dt;
    if (os.riftCooldown <= 0) {
      os.riftCooldown = os.enraged ? cfg.enragedRiftIntervalSec : cfg.riftIntervalSec;
      const allies = state.units.filter((u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u));
      const riftCount = os.enraged ? 2 : 1;
      for (let r = 0; r < riftCount; r++) {
        let rx = Math.round(90 + nextHazardRandom(state) * (ARENA_WIDTH - 180));
        let ry = Math.round(240 + nextHazardRandom(state) * 340);
        if (allies.length > 0) {
          const picked =
            allies[Math.floor(nextHazardRandom(state) * allies.length) % allies.length]!;
          rx = clampVal(picked.x + (nextHazardRandom(state) - 0.5) * 44, 62, ARENA_WIDTH - 62);
          ry = clampVal(picked.y + (nextHazardRandom(state) - 0.5) * 44, 130, 680);
        }
        state.hazards.push({
          id: `haz_${state.nextEntityId++}`,
          ruleId: `shadow_rift_d${cfg.riftDamage}`,
          kind: 'shadow_rift',
          shape: 'circle',
          phase: 'telegraph',
          x: rx,
          y: ry,
          radius: cfg.riftRadius,
          width: cfg.riftRadius * 2,
          height: cfg.riftRadius * 2,
          remaining: 1.35,
          duration: 1.35,
          tickTimer: 0,
          impactApplied: false,
        });
      }
    }
  }

  os.phaseElapsed += dt;
  const liveAllies = state.units.filter((u) => u.team === 0 && u.hp > 0 && !isUnitFadingOut(u));

  if (os.phase === 'stalking') {
    boss.stealthTimer = 0;
    os.stealthCooldown -= dt;
    if (os.enraged) {
      os.dashCooldown -= dt;
    }

    if (os.enraged && os.dashCooldown <= 0 && liveAllies.length > 0) {
      const target =
        liveAllies[Math.floor(nextHazardRandom(state) * liveAllies.length) % liveAllies.length]!;
      os.phase = 'dashing';
      os.phaseElapsed = 0;
      os.phaseDuration = 0.45;
      os.dashOriginX = boss.x;
      os.dashOriginY = boss.y;
      os.dashTargetX = clampVal(target.x, 56, ARENA_WIDTH - 56);
      os.dashTargetY = clampVal(target.y, 120, 690);
      os.dashCooldown = cfg.dashCooldownSec;
      pushFx(state, {
        type: 'pauwl_dash',
        x: boss.x,
        y: boss.y,
        team: 1,
        color: '#c084fc',
      });
    } else if (os.stealthCooldown <= 0) {
      os.phase = 'vanishing';
      os.phaseElapsed = 0;
      os.phaseDuration = 0.35;
      os.stealthCooldown = os.enraged ? cfg.enragedStealthCooldownSec : cfg.stealthCooldownSec;
      if (os.darknessCooldown <= 0 && pve.bossPhase >= 2) {
        os.darknessTimer = cfg.darknessDurationSec;
        os.darknessDuration = cfg.darknessDurationSec;
        os.darknessCooldown = cfg.darknessCooldownSec;
      }
      pushFx(state, {
        type: 'deploy',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 56,
        color: '#a855f7',
      });
    }
  } else if (os.phase === 'vanishing') {
    boss.stealthTimer = 0.2;
    if (os.phaseElapsed >= os.phaseDuration) {
      os.phase = 'stealthed';
      os.phaseElapsed = 0;
      os.phaseDuration = os.enraged ? cfg.enragedStealthDurationSec : cfg.stealthDurationSec;
      os.trailTimer = 0.45;
      boss.stealthTimer = os.phaseDuration + cfg.ambushTelegraphSec;
      boss.targetId = null;

      // Choisir une cible prioritaire (tireur / soigneur en retrait ou allié proche)
      let targetX = state.towers[0].x + (nextHazardRandom(state) < 0.5 ? -55 : 55);
      let targetY = 560;
      if (liveAllies.length > 0) {
        const rangedOrBack = liveAllies.filter((u) => getCharacterDef(u.defId).stats.range >= 100);
        const pool = rangedOrBack.length > 0 ? rangedOrBack : liveAllies;
        const picked = pool[Math.floor(nextHazardRandom(state) * pool.length) % pool.length]!;
        targetX = clampVal(picked.x, 60, ARENA_WIDTH - 60);
        targetY = clampVal(picked.y - 18, 130, 680);
      }
      os.ambushX = targetX;
      os.ambushY = targetY;
    }
  } else if (os.phase === 'stealthed') {
    const remainingStealth = Math.max(0.05, os.phaseDuration - os.phaseElapsed);
    boss.stealthTimer = remainingStealth + cfg.ambushTelegraphSec;

    // Se déplacer rapidement vers le point d'embuscade pendant l'invisibilité
    const dx = os.ambushX - boss.x;
    const dy = os.ambushY - boss.y;
    const dist = Math.hypot(dx, dy);
    const speed = (os.enraged ? 185 : 155) * dt;
    if (dist > 2) {
      const step = Math.min(dist, speed);
      boss.x = clampVal(boss.x + (dx / dist) * step, 52, ARENA_WIDTH - 52);
      boss.y = clampVal(boss.y + (dy / dist) * step, 110, 690);
      boss.facingLeft = dx < 0;
    }

    os.trailTimer -= dt;
    if (os.trailTimer <= 0) {
      os.trailTimer = 0.55;
      pushFx(state, {
        type: 'splash',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 26,
        color: '#6b21a8',
      });
    }

    if (os.phaseElapsed >= os.phaseDuration) {
      os.ambushX = boss.x;
      os.ambushY = boss.y;
      os.phase = 'ambush_telegraph';
      os.phaseElapsed = 0;
      os.phaseDuration = cfg.ambushTelegraphSec;
    }
  } else if (os.phase === 'ambush_telegraph') {
    boss.stealthTimer = Math.max(0.05, os.phaseDuration - os.phaseElapsed);
    if (os.phaseElapsed >= os.phaseDuration) {
      boss.stealthTimer = 0;
      // Frappe Fantôme à la sortie de l'ombre
      pushFx(state, {
        type: 'ground_slam',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: cfg.ambushRadius,
        color: '#e11d48',
      });
      for (const u of liveAllies) {
        const d = Math.hypot(u.x - boss.x, u.y - boss.y);
        if (d <= cfg.ambushRadius) {
          dealDamageToUnit(state, 1, u, cfg.ambushDamage, 'oscureov');
          if (u.hp > 0 && cfg.ambushKnockback > 0) {
            const ang = Math.atan2(u.y - boss.y, u.x - boss.x);
            u.knockbackTimer = 0.22;
            u.knockbackVx = Math.cos(ang) * cfg.ambushKnockback;
            u.knockbackVy = Math.sin(ang) * cfg.ambushKnockback;
          }
        }
      }
      // Invoquer des Mirages d'Ombre en P2/P3 (plafonné à 2 clones vivants)
      const desiredClones =
        pve.bossPhase >= 3 ? cfg.cloneCountP3 : pve.bossPhase === 2 ? cfg.cloneCountP2 : 0;
      for (let c = 0; c < desiredClones && os.cloneIds.length < 2; c++) {
        const side = c % 2 === 0 ? -42 : 42;
        const cx = clampVal(boss.x + side, 56, ARENA_WIDTH - 56);
        const cy = clampVal(boss.y + 16, 120, 680);
        const clone = spawnPveUnit(state, 'oscureov_clone', cx, cy, cfg.cloneStatMult, false);
        os.cloneIds.push(clone.id);
      }

      os.phase = 'stalking';
      os.phaseElapsed = 0;
      os.phaseDuration = 999;
    }
  } else if (os.phase === 'dashing') {
    boss.stealthTimer = 0;
    const t = Math.min(1, os.phaseElapsed / Math.max(0.1, os.phaseDuration));
    boss.x = os.dashOriginX + (os.dashTargetX - os.dashOriginX) * t;
    boss.y = os.dashOriginY + (os.dashTargetY - os.dashOriginY) * t;
    if (os.phaseElapsed >= os.phaseDuration) {
      pushFx(state, {
        type: 'ground_slam',
        x: boss.x,
        y: boss.y,
        team: 1,
        radius: 72,
        color: '#c084fc',
      });
      for (const u of liveAllies) {
        if (Math.hypot(u.x - boss.x, u.y - boss.y) <= 72) {
          dealDamageToUnit(state, 1, u, cfg.dashDamage, 'oscureov');
        }
      }
      os.phase = 'recovering';
      os.phaseElapsed = 0;
      os.phaseDuration = cfg.dashRecoverySec;
    }
  } else if (os.phase === 'recovering') {
    boss.stealthTimer = 0;
    if (os.phaseElapsed >= os.phaseDuration) {
      os.phase = 'stalking';
      os.phaseElapsed = 0;
      os.phaseDuration = 999;
    }
  }

  pve.enemiesRemaining = state.units.filter((u) => u.team === 1 && u.hp > 0).length;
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
  if (bossDef.bossBehavior === 'kraken' && pve.kraken) {
    stepKrakenBossAi(state, dt, boss, bossDef);
    return;
  }
  if (bossDef.bossBehavior === 'leviathan' && pve.leviathan) {
    stepLeviathanBossAi(state, dt, boss, bossDef);
    return;
  }
  if (bossDef.bossBehavior === 'arebola' && pve.arebola) {
    stepArebolaBossAi(state, dt, boss, bossDef);
    return;
  }
  if (bossDef.bossBehavior === 'oscureov' && pve.oscureov) {
    stepOscureovBossAi(state, dt, boss, bossDef);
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
