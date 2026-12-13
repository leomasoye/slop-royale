import { getArenaDef, isValidArenaId } from './arenas/registry.js';
import type { ArenaId, BridgeRect } from './arenas/types.js';

export type { BridgeRect };

export const ARENA_WIDTH = 540;
export const ARENA_HEIGHT = 840;

export const RIVER_Y_MIN = 390;
export const RIVER_Y_MAX = 450;

export type ArenaMode = 'standard' | 'training';

export const BRIDGES: readonly BridgeRect[] = [
  { id: 'left', x: 110, width: 76, yMin: 382, yMax: 458 },
  { id: 'right', x: 430, width: 76, yMin: 382, yMax: 458 },
] as const;

export const TRAINING_BRIDGES: readonly BridgeRect[] = [
  { id: 'center', x: 270, width: 96, yMin: 382, yMax: 458 },
] as const;

export const TRAINING_TOWER_MAX_HP = 10_000;

export function getArenaBridges(
  arenaIdOrMode: ArenaId | ArenaMode = 'royal_courtyard'
): readonly BridgeRect[] {
  if (isValidArenaId(arenaIdOrMode)) {
    return getArenaDef(arenaIdOrMode).bridges;
  }
  return arenaIdOrMode === 'training' ? TRAINING_BRIDGES : BRIDGES;
}

export function getArenaRiverBounds(
  arenaIdOrMode: ArenaId | ArenaMode = 'royal_courtyard'
): { yMin: number; yMax: number } {
  if (isValidArenaId(arenaIdOrMode)) {
    const arena = getArenaDef(arenaIdOrMode);
    return { yMin: arena.riverYMin, yMax: arena.riverYMax };
  }
  return { yMin: RIVER_Y_MIN, yMax: RIVER_Y_MAX };
}

export const TOWERS = {
  0: { x: 270, y: 745, radius: 42, maxHp: 2500 },
  1: { x: 270, y: 95, radius: 42, maxHp: 2500 },
} as const;

export const TOWER_RANGE = 245;
export const TOWER_DAMAGE = 90;
export const TOWER_ATTACK_INTERVAL = 0.85;
export const TOWER_PROJECTILE_SPEED = 430;

export const DEPLOY_ZONE_PLAYER_0 = {
  xMin: 24,
  xMax: 516,
  yMin: 460,
  yMax: 810,
} as const;

export const DEPLOY_ZONE_PLAYER_1 = {
  xMin: 24,
  xMax: 516,
  yMin: 30,
  yMax: 380,
} as const;

export const FULL_ARENA_DEPLOY_ZONE = {
  xMin: 24,
  xMax: 516,
  yMin: 30,
  yMax: 810,
} as const;

export const MAX_CASH = 10;
export const STARTING_CASH = 5;
export const CASH_REGEN_PER_SEC = 0.45;
export const DOUBLE_CASH_TIME_REMAINING = 180;
export const TRIPLE_CASH_TIME_REMAINING = 60;
export const MATCH_DURATION_SEC = 300;
export const OVERTIME_DURATION_SEC = 60;
export const DEPLOY_DELAY_SEC = 0.8;
export const DECK_SIZE = 4;
export const HAND_SIZE = 3;
export const FX_EVENT_TTL = 0.5;
