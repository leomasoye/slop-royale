import { FX_EVENT_TTL } from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { getCharacterDef } from '../characters/registry.js';
import { getScaledCharacterStats } from '../progression/scaling.js';
import {
  acquireHealTarget,
  acquireUnitTarget,
  stepProjectiles,
  stepTowers,
  stepUnitDash,
  stepUnitInRangeAttack,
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
  isUnitDrogonInferno,
  isUnitFrozenByTimeStop,
  isUnitLeoyTimeStop,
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
  isInsideDeployZone,
  isTowerPoisoned,
  isUnitDrogonInferno,
  isUnitFrozenByTimeStop,
  isUnitLeoyTimeStop,
  isUnitPoisoned,
  isUnitShielded,
  isUnitStealthed,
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

  const arenaSlowMult = getArenaDef(state.arenaId).globalSlowFactor ?? 1;

  // 3. Ciblage, combat et déplacement des unités
  for (const unit of state.units) {
    if (unit.hp <= 0) continue;

    unit.hitFlash = Math.max(0, unit.hitFlash - clampedDt);
    unit.spawnAge += clampedDt;

    if (isUnitFrozenByTimeStop(state, unit)) {
      unit.vx = 0;
      unit.vy = 0;
      continue;
    }

    unit.attackCooldown = Math.max(0, unit.attackCooldown - clampedDt);
    unit.ultTimer = Math.max(0, unit.ultTimer - clampedDt);
    if (unit.ultTimer <= 0 && unit.shieldHp > 0) {
      unit.shieldHp = 0;
      unit.maxShieldHp = 0;
    }
    unit.ultRevealTimer = Math.max(0, unit.ultRevealTimer - clampedDt);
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

    const def = getCharacterDef(unit.defId);
    const scaled = getScaledCharacterStats(def, unit.level);
    const leoyUlt = isUnitLeoyTimeStop(unit);
    const drogonUlt = isUnitDrogonInferno(unit);
    const unitSlowMult = unit.slowTimer > 0 ? unit.slowFactor : 1;
    const slowMult = unitSlowMult * arenaSlowMult;
    const atkSpeedMult = leoyUlt
      ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
      : drogonUlt
        ? (def.ultimate?.attackSpeedMultiplier ?? 1.85)
        : 1;
    const effAttackInterval = def.stats.attackInterval / (atkSpeedMult * slowMult);
    const effAttackWindup =
      def.stats.attackWindup / ((leoyUlt || drogonUlt ? atkSpeedMult : 1) * slowMult);
    const effMoveSpeed =
      def.stats.moveSpeed *
      (leoyUlt ? (def.ultimate?.moveSpeedMultiplier ?? 1.75) : 1) *
      slowMult;
    const baseDamage = Math.round(scaled.damage * (unit.pveStatMult ?? 1));
    const effDamage = leoyUlt
      ? Math.round(baseDamage * (def.ultimate?.damageMultiplier ?? 2.15))
      : baseDamage;

    const healTarget =
      unit.tauntTimer > 0 ? null : acquireHealTarget(state, unit);
    const target = healTarget ?? acquireUnitTarget(state, unit);
    unit.targetId = target.id;

    const dxTarget = target.x - unit.x;
    const dyTarget = target.y - unit.y;
    const centerDist = Math.hypot(dxTarget, dyTarget);
    const effectiveDist = Math.max(0, centerDist - target.radius - def.stats.hitRadius);
    const effectiveRange = healTarget
      ? (def.behaviors?.healRange ?? def.stats.range)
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

    if (target.id !== 'rally_point' && effectiveDist <= effectiveRange) {
      unit.pounceWalkTimer = 0;
      if (unit.defId === 'antonn' && unit.ultAntonnReady) {
        unit.ultAntonnReady = false;
        triggerAntonnLightning(state, unit, target);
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

  // 7. Nettoyage des unités mortes
  cleanupDeadUnits(state);

  // 8. Conditions de victoire & 9. Chrono régulier / Mort Subite
  evaluateWinConditions(state, isTimeStopped);
}
