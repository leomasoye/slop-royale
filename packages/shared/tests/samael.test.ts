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
  it('registers Samaël with cost 8, stoneCharge passive, and meteor ascension ultimate', () => {
    const def = getCharacterDef('samael');
    expect(def.name).toBe('Samaël');
    expect(def.cost).toBe(8);
    expect(def.targeting.layer).toBe('ground');
    expect(def.targeting.targets).toBe('all');
    expect(def.behaviors?.projectileId).toBe('samael_shard');
    expect(def.behaviors?.stoneCharge?.delaySec).toBe(3.0);
    expect(def.ultimate?.kind).toBe('samael_meteor_ascension');
    expect(def.ultimate?.healMissingHpRatio).toBe(0.3);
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

  it('forms a growing boulder after 3s without attacking that deals scaled AoE damage and knockback', () => {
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
      const startHp1 = enemies[1]!.hp;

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
        dmg1: startHp1 - enemies[1]!.hp,
        resetRatio: samael.stoneChargeRatio ?? 0,
      };
    };

    const shortCharge = runChargeTest(3.6);
    const longCharge = runChargeTest(8.5);

    expect(shortCharge.ratioBeforeShot).toBeGreaterThan(0);
    expect(longCharge.ratioBeforeShot).toBeGreaterThan(shortCharge.ratioBeforeShot);

    expect(shortCharge.boulderProj).toBeDefined();
    expect(longCharge.boulderProj).toBeDefined();
    expect(shortCharge.boulderProj!.speed).toBe(265);
    expect(longCharge.boulderProj!.damage).toBeGreaterThan(shortCharge.boulderProj!.damage);
    expect(longCharge.boulderProj!.splashRadius).toBeGreaterThan(
      shortCharge.boulderProj!.splashRadius
    );
    expect(longCharge.boulderProj!.knockbackDist!).toBeGreaterThan(
      shortCharge.boulderProj!.knockbackDist!
    );
    expect(shortCharge.sawKnockback).toBe(true);
    expect(longCharge.sawKnockback).toBe(true);
    expect(longCharge.dmg0).toBeGreaterThan(shortCharge.dmg0);
    expect(longCharge.dmg1).toBeGreaterThan(0);
    expect(longCharge.resetRatio).toBe(0);
  });

  it('ascends into flight, heals 30% missing HP, and drops a knockback meteor on the densest cluster in range (including on himself)', () => {
    const state = spawnSamaelBattle();
    expect(playCard(state, 0, 'samael', 118, 560)).toBe(true);
    expect(playCard(state, 1, 'leoy', 118, 300)).toBe(true);
    state.players[1].cash = 10;
    state.players[1].hand = ['leoy', 'viktor', 'aleix'];
    expect(playCard(state, 1, 'viktor', 124, 300)).toBe(true);
    state.players[1].cash = 10;
    state.players[1].hand = ['aleix', 'leoy', 'viktor'];
    expect(playCard(state, 1, 'aleix', 118, 300)).toBe(true);
    for (let i = 0; i < 25; i++) stepSimulation(state, 0.05);

    const samael = state.units.find((u) => u.team === 0 && u.defId === 'samael')!;
    const leoy = state.units.find((u) => u.team === 1 && u.defId === 'leoy')!;
    const viktor = state.units.find((u) => u.team === 1 && u.defId === 'viktor')!;
    const aleix = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;

    samael.x = 200;
    samael.y = 540;
    samael.hp = samael.maxHp - 600;
    const expectedHeal = Math.round(600 * 0.3);

    // Put 2 enemies right on top of Samaël (self cluster) and 1 lone enemy farther away within range
    leoy.x = 204;
    leoy.y = 536;
    viktor.x = 194;
    viktor.y = 544;
    aleix.x = 320;
    aleix.y = 540;

    const leoyHpBefore = leoy.hp;
    const viktorHpBefore = viktor.hp;
    const aleixHpBefore = aleix.hp;

    expect(isUnitFlying(samael)).toBe(false);
    expect(getUnitLayer(samael)).toBe('ground');

    state.players[0].ultimateCharges.samael = 100;
    expect(activateUltimate(state, 0, 'samael')).toBe(true);

    // 1. Flying state active
    expect(isUnitFlying(samael)).toBe(true);
    expect(getUnitLayer(samael)).toBe('air');
    expect(samael.flyingTimer).toBeGreaterThanOrEqual(6.4);

    // 2. Healed 30% of missing HP
    expect(samael.hp).toBe(samael.maxHp - 600 + expectedHeal);

    // 3. Meteor landed on the densest cluster (right around Samaël), damaging & pushing Leoy + Viktor, not lone Aleix
    const meteorFx = state.fxEvents.find((fx) => fx.type === 'samael_meteor');
    expect(meteorFx).toBeDefined();
    expect(Math.hypot(meteorFx!.x - samael.x, meteorFx!.y - samael.y)).toBeLessThan(25);
    expect(leoy.hp).toBeLessThan(leoyHpBefore);
    expect(viktor.hp).toBeLessThan(viktorHpBefore);
    expect(aleix.hp).toBe(aleixHpBefore);
    expect(leoy.knockbackTimer).toBeGreaterThan(0);

    // 4. While flying, ground-only enemy Leoy cannot target Samaël
    leoy.knockbackTimer = 0;
    leoy.x = samael.x + 15;
    leoy.y = samael.y;
    stepSimulation(state, 0.05);
    expect(leoy.targetId).not.toBe(samael.id);

    // 5. Once flight duration expires, Samaël returns to ground layer
    samael.flyingTimer = 0.02;
    samael.ultTimer = 0.02;
    stepSimulation(state, 0.05);
    expect(isUnitFlying(samael)).toBe(false);
    expect(getUnitLayer(samael)).toBe('ground');
  });
});
