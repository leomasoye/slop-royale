import { describe, expect, it } from 'vitest';
import {
  activateUltimate,
  createInitialGameState,
  getCharacterDef,
  getUnitLayer,
  isUnitFlying,
  playCard,
  stepSimulation,
} from '../src/index.js';

function spawnSamaelBattle() {
  const state = createInitialGameState(
    [
      ['samael', 'leoy', 'tagi', 'aleix'],
      ['leoy', 'aleix', 'viktor', 'tagi'],
    ],
    { arenaMode: 'standard', shuffle: false }
  );
  state.players[0].cash = 10;
  state.players[1].cash = 10;
  state.players[0].hand = ['samael', 'leoy', 'tagi'];
  state.players[1].hand = ['leoy', 'aleix', 'viktor'];
  return state;
}

describe('Samaël champion mechanics', () => {
  it('registers Samaël with cost 8, upgraded stoneCharge passive, and sovereign flight ultimate', () => {
    const def = getCharacterDef('samael');
    expect(def.name).toBe('Samaël');
    expect(def.cost).toBe(8);
    expect(def.targeting.layer).toBe('ground');
    expect(def.targeting.targets).toBe('all');
    expect(def.behaviors?.projectileId).toBe('samael_shard');
    expect(def.behaviors?.stoneCharge?.delaySec).toBe(2.8);
    expect(def.behaviors?.stoneCharge?.maxDamageMultiplier).toBe(7.5);
    expect(def.behaviors?.stoneCharge?.maxSplashRadius).toBe(108);
    expect(def.ultimate?.kind).toBe('samael_meteor_ascension');
    expect(def.ultimate?.durationSec).toBe(16);
    expect(def.ultimate?.healMissingHpRatio).toBe(0.35);
    expect(def.ultimate?.empoweredStoneChargeRatio).toBe(0.22);
    expect(def.ultimate?.stoneChargeSpeedMultiplier).toBe(1.4);
  });

  it('fires fast rock shards without knockback when enemies are already in range', () => {
    const state = spawnSamaelBattle();
    expect(playCard(state, 0, 'samael', 118, 560)).toBe(true);
    expect(playCard(state, 1, 'aleix', 118, 300)).toBe(true);
    for (let i = 0; i < 25; i++) stepSimulation(state, 0.05);

    const samael = state.units.find((u) => u.team === 0 && u.defId === 'samael')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    samael.x = 118;
    samael.y = 560;
    samael.stoneIdleTimer = 0;
    samael.stoneChargeRatio = 0;
    enemy.x = 118;
    enemy.y = 460;

    let sawShard = false;
    for (let i = 0; i < 16; i++) {
      stepSimulation(state, 0.05);
      const shard = state.projectiles.find((p) => p.style === 'samael_shard');
      if (shard) {
        sawShard = true;
        expect(shard.speed).toBe(440);
        expect(shard.splashRadius).toBe(0);
        expect(shard.knockbackDist).toBeUndefined();
      }
    }
    expect(sawShard).toBe(true);
    expect(enemy.knockbackTimer).toBe(0);
  });

  it('forms a growing boulder out of combat that reaches devastating max damage and wider splash zone', () => {
    const runChargeTest = (idleSec: number) => {
      const state = spawnSamaelBattle();
      expect(playCard(state, 0, 'samael', 118, 660)).toBe(true);
      for (let i = 0; i < 25; i++) stepSimulation(state, 0.05);

      const samael = state.units.find((u) => u.team === 0 && u.defId === 'samael')!;
      samael.stoneIdleTimer = 0;
      samael.stoneChargeRatio = 0;

      // Keep Samaël walking without enemies in range for `idleSec`
      const ticks = Math.round(idleSec / 0.05);
      for (let i = 0; i < ticks; i++) {
        samael.x = 118;
        samael.y = 660;
        stepSimulation(state, 0.05);
      }
      const ratioBeforeShot = samael.stoneChargeRatio ?? 0;

      // Now place two enemy Leoys in range
      expect(playCard(state, 1, 'leoy', 118, 300)).toBe(true);
      state.players[1].cash = 10;
      state.players[1].hand = ['leoy', 'aleix', 'viktor'];
      expect(playCard(state, 1, 'leoy', 142, 300)).toBe(true);
      for (let i = 0; i < 25; i++) {
        samael.x = 118;
        samael.y = 660;
        stepSimulation(state, 0.05);
      }

      const enemies = state.units.filter((u) => u.team === 1 && u.defId === 'leoy');
      expect(enemies.length).toBe(2);
      enemies[0]!.x = 118;
      enemies[0]!.y = 560;
      enemies[1]!.x = 142;
      enemies[1]!.y = 562;
      const startHp0 = enemies[0]!.hp;

      let boulderProj: (typeof state.projectiles)[number] | undefined;
      let sawKnockback = false;
      for (let i = 0; i < 40; i++) {
        stepSimulation(state, 0.05);
        if (!boulderProj) {
          boulderProj = state.projectiles.find((p) => p.style === 'samael_boulder');
        }
        if (enemies.some((e) => e.knockbackTimer > 0)) {
          sawKnockback = true;
        }
      }

      return {
        ratioBeforeShot,
        boulderProj,
        sawKnockback,
        dmg0: startHp0 - enemies[0]!.hp,
        resetRatio: samael.stoneChargeRatio ?? 0,
      };
    };

    const baseDamage = getCharacterDef('samael').stats.damage;
    const shortCharge = runChargeTest(3.6);
    const fullCharge = runChargeTest(12.0);

    expect(shortCharge.ratioBeforeShot).toBeGreaterThan(0);
    expect(fullCharge.ratioBeforeShot).toBeCloseTo(1, 2);

    expect(shortCharge.boulderProj).toBeDefined();
    expect(fullCharge.boulderProj).toBeDefined();
    expect(shortCharge.boulderProj!.speed).toBe(265);
    expect(fullCharge.boulderProj!.damage).toBeGreaterThan(shortCharge.boulderProj!.damage);
    expect(fullCharge.boulderProj!.damage).toBeCloseTo(baseDamage * 7.5, -1);
    expect(fullCharge.boulderProj!.splashRadius).toBe(108);
    expect(fullCharge.boulderProj!.splashRadius).toBeGreaterThan(
      shortCharge.boulderProj!.splashRadius
    );
    expect(fullCharge.boulderProj!.chargeRatio).toBeCloseTo(1, 2);
    expect(fullCharge.boulderProj!.boulderScale).toBeGreaterThan(
      shortCharge.boulderProj!.boulderScale!
    );
    expect(fullCharge.boulderProj!.knockbackDist!).toBeGreaterThan(
      shortCharge.boulderProj!.knockbackDist!
    );
    expect(shortCharge.sawKnockback).toBe(true);
    expect(fullCharge.sawKnockback).toBe(true);
    expect(fullCharge.dmg0).toBeGreaterThan(shortCharge.dmg0);
    expect(fullCharge.resetRatio).toBe(0);
  });

  it('ascends into flight, heals 35% missing HP with zero direct damage, throws empowered boulders, and charges faster out of combat', () => {
    const state = spawnSamaelBattle();
    expect(playCard(state, 0, 'samael', 118, 560)).toBe(true);
    expect(playCard(state, 1, 'leoy', 118, 300)).toBe(true);
    state.players[1].cash = 10;
    state.players[1].hand = ['leoy', 'viktor', 'aleix'];
    expect(playCard(state, 1, 'viktor', 124, 300)).toBe(true);
    for (let i = 0; i < 25; i++) stepSimulation(state, 0.05);

    const samael = state.units.find((u) => u.team === 0 && u.defId === 'samael')!;
    const leoy = state.units.find((u) => u.team === 1 && u.defId === 'leoy')!;
    const viktor = state.units.find((u) => u.team === 1 && u.defId === 'viktor')!;

    samael.x = 200;
    samael.y = 540;
    samael.hp = samael.maxHp - 600;
    samael.stoneIdleTimer = 0;
    samael.stoneChargeRatio = 0;
    const expectedHeal = Math.round(600 * 0.35);

    leoy.x = 204;
    leoy.y = 536;
    viktor.x = 194;
    viktor.y = 544;

    const leoyHpBefore = leoy.hp;
    const viktorHpBefore = viktor.hp;

    expect(isUnitFlying(samael)).toBe(false);
    expect(getUnitLayer(samael)).toBe('ground');

    state.players[0].ultimateCharges.samael = 100;
    expect(activateUltimate(state, 0, 'samael')).toBe(true);

    // 1. Flying state active for 16s
    expect(isUnitFlying(samael)).toBe(true);
    expect(getUnitLayer(samael)).toBe('air');
    expect(samael.flyingTimer).toBeGreaterThanOrEqual(15.5);

    // 2. Healed 35% of missing HP
    expect(samael.hp).toBe(samael.maxHp - 600 + expectedHeal);

    // 3. ZERO direct damage, ZERO knockback, and NO samael_meteor FX on activation
    expect(state.fxEvents.find((fx) => fx.type === 'samael_meteor')).toBeUndefined();
    expect(leoy.hp).toBe(leoyHpBefore);
    expect(viktor.hp).toBe(viktorHpBefore);
    expect(leoy.knockbackTimer).toBe(0);
    expect(viktor.knockbackTimer).toBe(0);

    // 4. While flying, ground-only enemy Leoy cannot target Samaël
    leoy.x = samael.x + 15;
    leoy.y = samael.y;
    stepSimulation(state, 0.05);
    expect(leoy.targetId).not.toBe(samael.id);

    // 5. While in ult with stoneChargeRatio === 0, attacks throw empowered samael_boulder (NOT samael_shard)
    samael.stoneIdleTimer = 0;
    samael.stoneChargeRatio = 0;
    samael.attackCooldown = 0;
    samael.isWindingUp = false;
    // Keep Viktor at medium range so the boulder projectile stays in flight for inspection
    viktor.x = samael.x;
    viktor.y = samael.y - 105;
    leoy.x = samael.x;
    leoy.y = samael.y - 110;
    let empoweredBoulder: (typeof state.projectiles)[number] | undefined;
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
      if (!empoweredBoulder) {
        empoweredBoulder = state.projectiles.find((p) => p.style === 'samael_boulder');
      }
      expect(state.projectiles.find((p) => p.style === 'samael_shard')).toBeUndefined();
    }
    expect(empoweredBoulder).toBeDefined();
    expect(empoweredBoulder!.splashRadius).toBeGreaterThan(0);
    expect(empoweredBoulder!.knockbackDist).toBeGreaterThan(0);
    expect(empoweredBoulder!.fromUltimate).toBe(true);
    expect(empoweredBoulder!.chargeRatio).toBeGreaterThanOrEqual(0.22);

    // 6. While in ult with no enemies in range, charge progresses 1.4x faster than outside ult
    const speedState = spawnSamaelBattle();
    expect(playCard(speedState, 0, 'samael', 118, 660)).toBe(true);
    for (let i = 0; i < 25; i++) stepSimulation(speedState, 0.05);
    const sNormal = speedState.units.find((u) => u.team === 0 && u.defId === 'samael')!;
    sNormal.stoneIdleTimer = 0;
    sNormal.stoneChargeRatio = 0;
    sNormal.ultTimer = 0;
    for (let i = 0; i < 20; i++) {
      sNormal.x = 118;
      sNormal.y = 660;
      stepSimulation(speedState, 0.05);
    }
    const normalIdle = sNormal.stoneIdleTimer ?? 0;

    sNormal.stoneIdleTimer = 0;
    sNormal.stoneChargeRatio = 0;
    sNormal.ultTimer = 5;
    for (let i = 0; i < 20; i++) {
      sNormal.x = 118;
      sNormal.y = 660;
      stepSimulation(speedState, 0.05);
    }
    const ultIdle = sNormal.stoneIdleTimer ?? 0;
    expect(ultIdle).toBeCloseTo(normalIdle * 1.4, 2);

    // 7. Once flight/ult expires, Samaël returns to ground layer and fires normal shards again
    samael.flyingTimer = 0.02;
    samael.ultTimer = 0.02;
    samael.stoneIdleTimer = 0;
    samael.stoneChargeRatio = 0;
    samael.attackCooldown = 0;
    stepSimulation(state, 0.05);
    expect(isUnitFlying(samael)).toBe(false);
    expect(getUnitLayer(samael)).toBe('ground');

    state.projectiles.length = 0;
    samael.stoneIdleTimer = 0;
    samael.stoneChargeRatio = 0;
    let sawShardAfterUlt = false;
    for (let i = 0; i < 24; i++) {
      stepSimulation(state, 0.05);
      if (state.projectiles.find((p) => p.style === 'samael_shard')) {
        sawShardAfterUlt = true;
        break;
      }
    }
    expect(sawShardAfterUlt).toBe(true);
  });
});
