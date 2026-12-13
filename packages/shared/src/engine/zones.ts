import { getCharacterDef } from '../characters/registry.js';
import { dealDamageToTower, dealDamageToUnit } from './combat.js';
import { applySlow, isStaticUnit, isUnitSubmerged, pushFx } from './state.js';
import type { GameState, TeamId } from './types.js';

export function stepZones(state: GameState, dt: number): void {
  if (state.zones.length === 0) return;

  const activeZones = [];
  for (const zone of state.zones) {
    zone.remaining -= dt;
    const enemyTeam: TeamId = zone.team === 0 ? 1 : 0;

    if ((zone.pullDelayRemaining ?? 0) > 0) {
      zone.pullDelayRemaining = Math.max(0, (zone.pullDelayRemaining ?? 0) - dt);
      if (zone.pullDelayRemaining <= 0) {
        pushFx(state, {
          type: 'splash',
          x: zone.x,
          y: zone.y,
          team: zone.team,
          sourceDefId: zone.sourceDefId,
          sourceSkinId: zone.sourceSkinId,
          radius: zone.radius,
          isUltimate: true,
        });
      }
      if (zone.remaining > 0) {
        activeZones.push(zone);
      }
      continue;
    }

    zone.tickTimer -= dt;

    if (zone.pullSpeed > 0) {
      for (const u of state.units) {
        if (
          u.team !== enemyTeam ||
          u.hp <= 0 ||
          isStaticUnit(u.defId) ||
          isUnitSubmerged(u) ||
          u.defId === 'shailud' ||
          u.defId === 'shailud_segment' ||
          u.defId === 'kraken' ||
          u.defId === 'kraken_tentacle' ||
          u.defId === 'leviathan'
        ) {
          continue;
        }
        const dx = zone.x - u.x;
        const dy = zone.y - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= zone.radius && dist > 10) {
          const pullStep = Math.min(dist - 8, zone.pullSpeed * dt);
          u.x += (dx / dist) * pullStep;
          u.y += (dy / dist) * pullStep;
        }
      }
    }

    if (zone.slowFactor < 1) {
      for (const u of state.units) {
        if (u.team !== enemyTeam || u.hp <= 0 || isUnitSubmerged(u)) continue;
        const uDef = getCharacterDef(u.defId);
        if (Math.hypot(u.x - zone.x, u.y - zone.y) <= zone.radius + uDef.stats.hitRadius) {
          applySlow(u, zone.slowFactor, 0.3);
        }
      }
    }

    if (zone.dps > 0 && zone.tickTimer <= 0) {
      zone.tickTimer += 0.5;
      const tickDmg = Math.max(1, Math.round(zone.dps * 0.5));
      for (const u of state.units) {
        if (u.team !== enemyTeam || u.hp <= 0 || isUnitSubmerged(u)) continue;
        const uDef = getCharacterDef(u.defId);
        if (Math.hypot(u.x - zone.x, u.y - zone.y) <= zone.radius + uDef.stats.hitRadius) {
          dealDamageToUnit(state, zone.team, u, tickDmg, zone.sourceDefId, {
            isProjectile: false,
            fromUltimate: true,
            sourceSkinId: zone.sourceSkinId,
          });
        }
      }
      const enemyTower = state.towers[enemyTeam];
      if (
        enemyTower.hp > 0 &&
        Math.hypot(enemyTower.x - zone.x, enemyTower.y - zone.y) <=
          zone.radius + enemyTower.radius
      ) {
        dealDamageToTower(
          state,
          zone.team,
          enemyTower,
          enemyTower.x,
          enemyTower.y,
          tickDmg,
          zone.sourceDefId,
          { isProjectile: false, fromUltimate: true, sourceSkinId: zone.sourceSkinId }
        );
      }
    }

    if (zone.remaining > 0) {
      activeZones.push(zone);
    }
  }
  state.zones = activeZones;
}
