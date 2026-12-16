import {
  CASH_REGEN_PER_SEC,
  DOUBLE_CASH_TIME_REMAINING,
  MAX_CASH,
  OVERTIME_DURATION_SEC,
  TRIPLE_CASH_TIME_REMAINING,
} from '../constants.js';
import { getArenaDef } from '../arenas/registry.js';
import { pushFx } from './state.js';
import type { GameState } from './types.js';

export function stepClockAndCash(state: GameState, dt: number): void {
  state.elapsed += dt;
  if (state.pveState) {
    if (
      state.pveState.kind === 'boss_raid' ||
      state.pveState.kind === 'base_assault' ||
      state.pveState.kind === 'double_relic'
    ) {
      state.timeRemaining = Math.max(0, state.timeRemaining - dt);
      const limit = Math.max(1, state.pveState.timeLimitSec);
      state.cashMultiplier =
        state.timeRemaining <= limit * 0.15
          ? 3
          : state.timeRemaining <= limit * 0.35
            ? 2
            : 1;
      state.isDoubleCash = state.cashMultiplier >= 2;
    } else if (state.pveState.kind === 'plant_hunt') {
      state.timeRemaining = Math.max(0, state.timeRemaining - dt);
      const allSpawned =
        (state.pveState.plantsTotal ?? 0) > 0 &&
        (state.pveState.plantsSpawned ?? 0) >= (state.pveState.plantsTotal ?? 0);
      state.cashMultiplier =
        state.timeRemaining <= 25
          ? 3
          : state.timeRemaining <= 60 || allSpawned
            ? 2
            : 1;
      state.isDoubleCash = state.cashMultiplier >= 2;
    } else if (state.pveState.kind === 'survival') {
      state.timeRemaining = Math.max(0, state.timeRemaining - dt);
      state.cashMultiplier = state.timeRemaining <= 30 ? 2 : 1;
      state.isDoubleCash = state.cashMultiplier >= 2;
    } else {
      const isFinalWave =
        state.pveState.totalWaves > 0 &&
        state.pveState.currentWave >= state.pveState.totalWaves;
      state.cashMultiplier = isFinalWave ? 2 : 1;
      state.isDoubleCash = isFinalWave;
    }
  } else if (state.arenaMode === 'training') {
    state.cashMultiplier = 1;
    state.isDoubleCash = false;
  } else if (!state.isOvertime) {
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
    state.cashMultiplier =
      state.timeRemaining <= TRIPLE_CASH_TIME_REMAINING
        ? 3
        : state.timeRemaining <= DOUBLE_CASH_TIME_REMAINING
          ? 2
          : 1;
    state.isDoubleCash = state.cashMultiplier >= 2;
  } else {
    state.overtimeRemaining = Math.max(0, state.overtimeRemaining - dt);
    state.cashMultiplier = 3;
    state.isDoubleCash = true;
  }

  // 1. Régénération de l'argent (figée pendant l'arrêt du temps de Léoy)
  const cashRate = CASH_REGEN_PER_SEC * state.cashMultiplier;
  for (const player of state.players) {
    player.cash = Math.min(MAX_CASH, player.cash + cashRate * dt);
  }
}

export function finishByHpComparison(state: GameState): void {
  state.status = 'finished';
  const hp0 = state.towers[0].hp;
  const hp1 = state.towers[1].hp;
  if (hp0 > hp1) {
    state.winner = 0;
  } else if (hp1 > hp0) {
    state.winner = 1;
  } else {
    state.winner = 'draw';
  }
}

export function evaluateWinConditions(
  state: GameState,
  isTimeStopped: boolean
): void {
  const noTowers = Boolean(getArenaDef(state.arenaId).noTowers);
  if (state.pveState) {
    if (!noTowers && state.towers[0].hp <= 0) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[0].x,
        y: state.towers[0].y,
        team: 1,
        radius: state.towers[0].radius * 1.9,
      });
      state.status = 'finished';
      state.winner = 1;
      return;
    }

    if (state.pveState.kind === 'wave_defense') {
      const hasAliveEnemy = state.units.some((u) => u.team === 1 && u.hp > 0);
      if (state.pveState.allWavesSpawned && !hasAliveEnemy) {
        state.status = 'finished';
        state.winner = 0;
      }
      return;
    }

    if (state.pveState.kind === 'survival') {
      if (!isTimeStopped && state.timeRemaining <= 0) {
        state.status = 'finished';
        state.winner = 0;
      }
      return;
    }

    if (state.pveState.kind === 'plant_hunt') {
      const total = state.pveState.plantsTotal ?? 0;
      const destroyed = state.pveState.plantsDestroyed ?? 0;
      if (total > 0 && destroyed >= total) {
        state.status = 'finished';
        state.winner = 0;
        return;
      }
      if (!isTimeStopped && state.timeRemaining <= 0) {
        state.status = 'finished';
        state.winner = 1;
      }
      return;
    }

    if (state.pveState.kind === 'base_assault') {
      if (state.towers[1].hp <= 0) {
        pushFx(state, {
          type: 'tower_destroy',
          x: state.towers[1].x,
          y: state.towers[1].y,
          team: 0,
          radius: state.towers[1].radius * 1.9,
        });
        state.status = 'finished';
        state.winner = 0;
        return;
      }
      if (!isTimeStopped && state.timeRemaining <= 0) {
        state.status = 'finished';
        state.winner = 1;
      }
      return;
    }

    if (state.pveState.bossHp <= 0) {
      state.status = 'finished';
      state.winner = 0;
      return;
    }

    if (!isTimeStopped && state.timeRemaining <= 0) {
      state.status = 'finished';
      state.winner = 1;
    }
    return;
  }

  if (state.arenaMode === 'training') {
    if (state.towers[1].hp <= 0) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[1].x,
        y: state.towers[1].y,
        team: 0,
        radius: state.towers[1].radius * 1.9,
      });
      state.status = 'finished';
      state.winner = 0;
    }
    return;
  }

  if (noTowers) return;
  const t0Dead = state.towers[0].hp <= 0;
  const t1Dead = state.towers[1].hp <= 0;
  if (t0Dead || t1Dead) {
    if (t0Dead) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[0].x,
        y: state.towers[0].y,
        team: 1,
        radius: state.towers[0].radius * 1.9,
      });
    }
    if (t1Dead) {
      pushFx(state, {
        type: 'tower_destroy',
        x: state.towers[1].x,
        y: state.towers[1].y,
        team: 0,
        radius: state.towers[1].radius * 1.9,
      });
    }

    state.status = 'finished';
    if (t0Dead && t1Dead) state.winner = 'draw';
    else if (t1Dead) state.winner = 0;
    else state.winner = 1;
    return;
  }

  if (!isTimeStopped) {
    if (!state.isOvertime && state.timeRemaining <= 0) {
      if (Math.abs(state.towers[0].hp - state.towers[1].hp) > 0.1) {
        finishByHpComparison(state);
      } else {
        state.isOvertime = true;
        state.overtimeRemaining = OVERTIME_DURATION_SEC;
        state.cashMultiplier = 3;
        state.isDoubleCash = true;
      }
    } else if (state.isOvertime && state.overtimeRemaining <= 0) {
      finishByHpComparison(state);
    }
  }
}
