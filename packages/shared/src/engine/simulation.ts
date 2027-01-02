import { FX_EVENT_TTL } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import { getScaledCharacterStats } from '../progression/scaling.js';
import { getPveStageDef } from '../pve/stages.js';
import {
  acquireHealTarget,
  acquireUnitTarget,
  fireBossBallista,
  fireBossSpike,
  processDeathExplosions,
  stepPacifistHealer,
  stepProjectiles,
  stepTowers,
  stepUnitDash,
  stepUnitInRangeAttack,
  stepUnitPassiveSelfHeal,
  stepUnitPoison,
  stepUnitPounce,
} from './combat.js';
import {
  resolveUnitSeparationAndBounds,
  stepUnitKnockback,
  stepUnitMovement,
} from './movement.js';
import {
  cleanupDeadUnits,
  getUnitLayer,
  isUnitDrogonInferno,
  isUnitFadingOut,
  isUnitFlying,
  isUnitFrozenByTimeStop,
  isUnitLeoyTimeStop,
  isUnitSubmerged,
  stepPendingDeploys,
} from './state.js';
import {
  stepDrogonInfernoFx,
  triggerAntonnLightning,
} from './ultimates.js';
import { evaluateWinConditions, stepClockAndCash } from './winCondition.js';
import { stepHazards, stepPortals } from './hazards.js';
import { stepZones } from './zones.js';
import { stepWaveDirector } from './waveDirector.js';
import { stepBossAi } from './bossAi.js';
import type { GameState } from './types.js';

export {
  canPlayCard,
  clampToDeployZone,
  createInitialGameState,
  getUnitLayer,
  isInsideDeployZone,
  isStaticUnit,
  isTowerPoisoned,
  isUnitDrogonInferno,
  isUnitFadingOut,
  isUnitFlying,
  isUnitFrozenByTimeStop,
  isUnitLeoyTimeStop,
  isUnitPoisoned,
  isUnitShielded,
  isUnitStealthed,
  isUnitSubmerged,
  isUnitUndying,
  playCard,
  spawnPveUnit,
} from './state.js';
export {
  activateUltimate,
  canActivateUltimate,
  getUltimateTargetUnit,
} from './ultimates.js';
export { isPointInHazard, stepHazards, stepPortals } from './hazards.js';

export function stepSimulation(state: GameState, dt: number): void {
  // Faire vieillir les effets visuels même juste après la fin du match pour l'explosion finale
  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  state.fxEvents = state.fxEvents.filter((fx) => {
    fx.age += clampedDt;
    return fx.age < FX_EVENT_TTL;
  });

  for (const tower of state.towers) {
    tower.hitFlash = Math.max(0, tower.hitFlash - clampedDt);
    tower.recoil = Math.max(0, tower.recoil - clampedDt * 5);
  }

  if (state.status !== 'playing') return;

  state.tick += 1;

  if (state.timeStop) {
    state.timeStop.remaining = Math.max(0, state.timeStop.remaining - clampedDt);
    if (state.timeStop.remaining <= 0) {
      state.timeStop = null;
    }
  }
  const isTimeStopped = state.timeStop !== null;

  if (!isTimeStopped) {
    stepClockAndCash(state, clampedDt);
  }

  // 2. Déploiements en attente (les cartes posées pendant l'arrêt du temps se matérialisent puis sont figées)
  stepPendingDeploys(state, clampedDt);

  const arenaDef = getArenaDef(state.arenaId);
  const arenaSlowMult = arenaDef.globalSlowFactor ?? 1;
  const isWaveDefense =
    state.pveState?.kind === 'wave_defense' ||
    state.pveState?.kind === 'survival';
  const bridgeExitY =
    arenaDef.riverKind === 'none' ? 155 : arenaDef.riverYMin - 16;
  const bossCfg =
    state.pveState?.kind === 'boss_raid'
      ? getPveStageDef(state.pveState.stageId)?.boss
      : undefined;

  // 3. Ciblage, combat et déplacement des unités
  for (const unit of state.units) {
    if (unit.hp <= 0 && !isUnitFadingOut(unit)) continue;

    unit.hitFlash = Math.max(0, unit.hitFlash - clampedDt);
    unit.spawnAge += clampedDt;

    if (unit.defId === 'shailud' || unit.defId === 'shailud_segment') {
      if (unit.defId === 'shailud' && !isUnitFrozenByTimeStop(state, unit)) {
        stepUnitPoison(state, unit, clampedDt);
      }
      continue;
    }

    if (
      unit.defId === 'oscureov' &&
      state.pveState?.oscureov &&
      state.pveState.oscureov.phase !== 'stalking'
    ) {
      unit.vx = 0;
      unit.vy = 0;
      unit.isWindingUp = false;
      unit.windupTimer = 0;
      if (!isUnitFrozenByTimeStop(state, unit)) {
        stepUnitPoison(state, unit, clampedDt);
      }
      continue;
    }

    if (isWaveDefense && unit.team === 0 && unit.fadeOutDuration === undefined && unit.y < bridgeExitY) {
      unit.fadeOutDuration = 0.85;
      unit.fadeOutTimer = 0.85;
      unit.isWindingUp = false;
      unit.windupTimer = 0;
      unit.tauntTimer = 0;
      unit.tauntTargetId = null;
      unit.targetId = null;
    }

    if (unit.fadeOutDuration !== undefined) {
      const defFade = getCharacterDef(unit.defId);
      unit.fadeOutTimer = Math.max(0, (unit.fadeOutTimer ?? 0) - clampedDt);
      unit.vx = 0;
      unit.vy = -defFade.stats.moveSpeed * 0.55;
      unit.y += unit.vy * clampedDt;
      unit.animState = 'walk';
      unit.facingUp = true;
      continue;
    }

    if (isUnitFrozenByTimeStop(state, unit)) {
      unit.vx = 0;
      unit.vy = 0;
      continue;
    }

    unit.attackCooldown = Math.max(0, unit.attackCooldown - clampedDt);
    unit.bossSpikeCooldown = Math.max(0, (unit.bossSpikeCooldown ?? 0) - clampedDt);
    unit.ultTimer = Math.max(0, unit.ultTimer - clampedDt);
    if ((unit.flyingTimer ?? 0) > 0) {
      unit.flyingTimer = Math.max(0, (unit.flyingTimer ?? 0) - clampedDt);
    }
    const def = getCharacterDef(unit.defId);
    const stoneDef = def.behaviors?.stoneCharge;
    if (stoneDef) {
      const ultChargeSpeed =
        unit.ultTimer > 0 && def.ultimate?.stoneChargeSpeedMultiplier
          ? def.ultimate.stoneChargeSpeedMultiplier
          : 1;
      const nextIdle = (unit.stoneIdleTimer ?? 0) + clampedDt * ultChargeSpeed;
      unit.stoneIdleTimer = nextIdle;
      if (nextIdle >= stoneDef.delaySec) {
        const extra = Math.min(stoneDef.maxChargeSec, nextIdle - stoneDef.delaySec);
        unit.stoneChargeRatio = Math.max(
          0.05,
          Math.min(1, extra / Math.max(0.01, stoneDef.maxChargeSec))
        );
      } else {
        unit.stoneChargeRatio = 0;
      }
    }
    unit.shieldTimer = Math.max(0, unit.shieldTimer - clampedDt);
    if (unit.shieldTimer <= 0 && unit.shieldHp > 0) {
      unit.shieldHp = 0;
      unit.maxShieldHp = 0;
    }
    unit.damageBuffTimer = Math.max(0, unit.damageBuffTimer - clampedDt);
    if (unit.damageBuffTimer <= 0) {
      unit.damageBuffMultiplier = 1;
    }
    unit.attackSpeedBuffTimer = Math.max(0, unit.attackSpeedBuffTimer - clampedDt);
    if (unit.attackSpeedBuffTimer <= 0) {
      unit.attackSpeedBuffMultiplier = 1;
    }
    unit.undyingTimer = Math.max(0, unit.undyingTimer - clampedDt);
    unit.ultRevealTimer = Math.max(0, unit.ultRevealTimer - clampedDt);
    if (!unit.isBoss && unit.stealthTimer && unit.stealthTimer > 0) {
      unit.stealthTimer = Math.max(0, unit.stealthTimer - clampedDt);
    }
    unit.tauntTimer = Math.max(0, unit.tauntTimer - clampedDt);
    if (unit.tauntTimer <= 0) {
      unit.tauntTargetId = null;
    }
    unit.slowTimer = Math.max(0, unit.slowTimer - clampedDt);
    if (unit.slowTimer <= 0) {
      unit.slowFactor = 1;
    }

    if (stepUnitPoison(state, unit, clampedDt)) continue;
    if (stepUnitKnockback(unit, clampedDt)) continue;
    if (stepUnitDash(state, unit, clampedDt)) continue;

    // Visuel des gerbes enflammées autour de Drogon pendant son ultime (sans dégâts d'aura)
    stepDrogonInfernoFx(state, unit, clampedDt);
    // Régénération passive hors combat (ex: Eeve après 2s sans subir de dégâts)
    stepUnitPassiveSelfHeal(state, unit, clampedDt);

    const scaled = getScaledCharacterStats(def, unit.level);
    const leoyUlt = isUnitLeoyTimeStop(unit);
    const drogonUlt = isUnitDrogonInferno(unit);
    const unitSlowMult = unit.slowTimer > 0 ? unit.slowFactor : 1;
    const slowMult = unitSlowMult * arenaSlowMult;
    const activeBossPhaseCfg = unit.isBoss
      ? bossCfg?.phases.find((p) => p.phase === (unit.bossPhase ?? 1))
      : undefined;
    const bossAtkSpeedMult = activeBossPhaseCfg?.attackSpeedMultiplier ?? 1;
    const buffAtkSpeedMult =
      unit.attackSpeedBuffTimer > 0 ? unit.attackSpeedBuffMultiplier : 1;
    const auraCfg = def.behaviors?.allyAuraAttackSpeed;
    let allyAuraAtkSpeedMult = 1;
    if (auraCfg) {
      const auraRadius = auraCfg.radius ?? def.stats.range;
      let nearbyAllies = 0;
      for (const other of state.units) {
        if (
          other.team !== unit.team ||
          other.id === unit.id ||
          other.hp <= 0 ||
          isUnitFadingOut(other) ||
          isUnitSubmerged(other)
        ) {
          continue;
        }
        const otherDef = getCharacterDef(other.defId);
        const dist = Math.hypot(other.x - unit.x, other.y - unit.y);
        if (dist <= auraRadius + otherDef.stats.hitRadius) {
          nearbyAllies += 1;
        }
      }
      const cappedAllies =
        auraCfg.maxStacks !== undefined
          ? Math.min(nearbyAllies, auraCfg.maxStacks)
          : nearbyAllies;
      unit.nearbyAlliesCount = cappedAllies;
      if (cappedAllies > 0) {
        const rawMult = Math.pow(auraCfg.multiplierPerAlly, cappedAllies);
        allyAuraAtkSpeedMult =
          auraCfg.maxMultiplier !== undefined
            ? Math.min(rawMult, auraCfg.maxMultiplier)
            : rawMult;
      }
    }
    const atkSpeedMult =
      (leoyUlt
        ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
        : drogonUlt
          ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
          : 1) *
      bossAtkSpeedMult *
      buffAtkSpeedMult *
      allyAuraAtkSpeedMult;
    const effAttackInterval = def.stats.attackInterval / (atkSpeedMult * slowMult);
    const effAttackWindup =
      def.stats.attackWindup / ((atkSpeedMult || 1) * slowMult);
    const effMoveSpeed =
      def.stats.moveSpeed *
      (leoyUlt ? (def.ultimate?.moveSpeedMultiplier ?? 1.75) : 1) *
      slowMult;
    const bossPhaseDmgMult = unit.isBoss
      ? (activeBossPhaseCfg?.damageMultiplier ??
        (unit.bossPhase === 3
          ? 1.35
          : unit.bossPhase === 2
            ? 1.15
            : 1))
      : 1;
    const buffDmgMult = unit.damageBuffTimer > 0 ? unit.damageBuffMultiplier : 1;
    const baseDamage = Math.round(
      scaled.damage * (unit.pveStatMult ?? 1) * bossPhaseDmgMult * buffDmgMult
    );
    const effDamage = leoyUlt
      ? Math.round(baseDamage * (def.ultimate?.damageMultiplier ?? 2.15))
      : baseDamage;

    const healTarget =
      unit.tauntTimer > 0 ? null : acquireHealTarget(state, unit);
    const target = healTarget ?? acquireUnitTarget(state, unit);
    unit.targetId = target.id;

    if (def.behaviors?.canAttackEnemies === false || def.stats.damage <= 0) {
      stepPacifistHealer(
        state,
        unit,
        healTarget,
        target,
        effAttackInterval,
        effAttackWindup,
        effMoveSpeed,
        clampedDt
      );
      continue;
    }

    const dxTarget = target.x - unit.x;
    const dyTarget = target.y - unit.y;
    const centerDist = Math.hypot(dxTarget, dyTarget);
    const effectiveDist = Math.max(0, centerDist - target.radius - def.stats.hitRadius);
    const bossTargetIsAir =
      Boolean(unit.isBoss) &&
      state.pveState?.kind === 'boss_raid' &&
      bossCfg?.rangedAttackKind !== 'none' &&
      !target.isTower &&
      state.units.some(
        (u) =>
          u.id === target.id &&
          isUnitFlying(u)
      );
    const effectiveRange = healTarget
      ? (def.behaviors?.healRange ?? def.stats.range)
      : bossTargetIsAir
        ? 250
        : def.stats.range;

    if (
      stepUnitPounce(
        state,
        unit,
        target,
        centerDist,
        dxTarget,
        dyTarget,
        effectiveDist,
        effDamage,
        effAttackInterval,
        slowMult,
        clampedDt
      )
    ) {
      continue;
    }

    if (
      target.id !== 'rally_point' &&
      target.id !== 'retreat_north' &&
      effectiveDist <= effectiveRange
    ) {
      unit.pounceWalkTimer = 0;
      if (!unit.chargeReady) {
        unit.chargeWalkTimer = 0;
      }
      if (unit.defId === 'antonn' && unit.ultAntonnReady) {
        unit.ultAntonnReady = false;
        triggerAntonnLightning(state, unit, target);
      }

      // Baliste destructrice du Roi des Nains : vise les troupes reculées avec dégâts de zone
      if (
        unit.isBoss &&
        bossCfg?.rangedAttackKind === 'boss_ballista' &&
        (unit.bossSpikeCooldown ?? 0) <= 0
      ) {
        const isEnraged =
          (unit.bossPhase ?? 1) >= (state.pveState?.bossTotalPhases ?? 3);
        const fired = fireBossBallista(
          state,
          unit,
          effDamage,
          isEnraged
            ? (bossCfg.ballistaEnragedVolleyCount ?? 3)
            : (bossCfg.ballistaVolleyCount ?? 1),
          bossCfg.ballistaDamageRatio ?? 0.9,
          bossCfg.ballistaSplashRadius ?? 64
        );
        if (fired) {
          unit.bossSpikeCooldown = isEnraged
            ? (bossCfg.ballistaEnragedIntervalSec ?? 2.3)
            : (bossCfg.ballistaIntervalSec ?? 4.0);
        }
      }

      // À partir de la phase 2, le Boss tire aussi ses piques en même temps que ses attaques au corps-à-corps
      if (
        unit.isBoss &&
        state.pveState?.kind === 'boss_raid' &&
        bossCfg?.rangedAttackKind !== 'boss_ballista' &&
        bossCfg?.rangedAttackKind !== 'none' &&
        (unit.bossPhase ?? 1) >= 2 &&
        !bossTargetIsAir &&
        !target.isTower &&
        (unit.bossSpikeCooldown ?? 0) <= 0
      ) {
        fireBossSpike(state, unit, target, effDamage);
        unit.bossSpikeCooldown = unit.bossPhase === 3 ? 3.0 : 3.6;
      }

      stepUnitInRangeAttack(
        state,
        unit,
        target,
        healTarget,
        centerDist,
        dxTarget,
        dyTarget,
        effDamage,
        effAttackInterval,
        effAttackWindup,
        leoyUlt,
        drogonUlt,
        clampedDt
      );
      continue;
    }

    // Hors de portée : annule un windup interrompu et marche vers la cible
    if (
      unit.isBoss &&
      bossCfg?.rangedAttackKind === 'boss_ballista' &&
      (unit.bossSpikeCooldown ?? 0) <= 0
    ) {
      const isEnraged =
        (unit.bossPhase ?? 1) >= (state.pveState?.bossTotalPhases ?? 3);
      const fired = fireBossBallista(
        state,
        unit,
        effDamage,
        isEnraged
          ? (bossCfg.ballistaEnragedVolleyCount ?? 3)
          : (bossCfg.ballistaVolleyCount ?? 1),
        bossCfg.ballistaDamageRatio ?? 0.9,
        bossCfg.ballistaSplashRadius ?? 64
      );
      if (fired) {
        unit.bossSpikeCooldown = isEnraged
          ? (bossCfg.ballistaEnragedIntervalSec ?? 2.3)
          : (bossCfg.ballistaIntervalSec ?? 4.0);
      }
    } else if (
      unit.isBoss &&
      state.pveState?.kind === 'boss_raid' &&
      bossCfg?.rangedAttackKind !== 'boss_ballista' &&
      bossCfg?.rangedAttackKind !== 'none' &&
      !target.isTower &&
      target.id !== 'rally_point' &&
      target.id !== 'retreat_north' &&
      effectiveDist <= 240 &&
      (unit.bossSpikeCooldown ?? 0) <= 0
    ) {
      fireBossSpike(state, unit, target, effDamage);
      unit.bossSpikeCooldown =
        unit.bossPhase === 3 ? 2.6 : unit.bossPhase === 2 ? 3.0 : 3.4;
    }

    stepUnitMovement(
      state,
      unit,
      target.x,
      target.y,
      target.isTower,
      effMoveSpeed,
      clampedDt
    );
  }

  // 3b. Zones actives (Vortex de Lantoin / Blizzard d'Elza), Hazards d'arène & PvE
  if (!isTimeStopped) {
    stepWaveDirector(state, clampedDt);
    stepBossAi(state, clampedDt);
    stepZones(state, clampedDt);
    stepHazards(state, clampedDt);
    stepPortals(state, clampedDt);
  }

  // 4. Séparation douce & limites du canal/arène
  resolveUnitSeparationAndBounds(state);

  // 5. Tours QG défensives & 6. Projectiles (figés pendant l'arrêt du temps)
  if (!isTimeStopped) {
    stepTowers(state, clampedDt);
    stepProjectiles(state, clampedDt);
  }

  // 7. Explosions de mort & nettoyage des unités mortes
  processDeathExplosions(state);
  cleanupDeadUnits(state);

  // 8. Conditions de victoire & 9. Chrono régulier / Mort Subite
  evaluateWinConditions(state, isTimeStopped);
}
