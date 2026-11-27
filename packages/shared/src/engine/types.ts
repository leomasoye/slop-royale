import type { TargetFilter } from '../characters/types.js';

export type TeamId = 0 | 1;
export type UnitAnimState = 'idle' | 'walk' | 'attack' | 'die';
export type MatchStatus = 'waiting' | 'playing' | 'finished';
export type BotDifficulty = 'chill' | 'normal' | 'hard';

export interface TowerState {
  team: TeamId;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  range: number;
  damage: number;
  attackInterval: number;
  attackCooldown: number;
  targetId: string | null;
  aimAngle: number;
  recoil: number;
  hitFlash: number;
}

export interface UnitState {
  id: string;
  defId: string;
  team: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  animState: UnitAnimState;
  facingUp: boolean;
  facingLeft: boolean;
  targetId: string | null;
  attackCooldown: number;
  windupTimer: number;
  isWindingUp: boolean;
  attackAngle: number;
  hitFlash: number;
  spawnAge: number;
}

export interface ProjectileState {
  id: string;
  team: TeamId;
  sourceKind: 'unit' | 'tower';
  sourceDefId?: string;
  style: 'tower_shell' | 'tagi_orb';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  targetId: string | null;
  speed: number;
  damage: number;
  splashRadius: number;
  targetFilter: TargetFilter;
}

export interface FxEvent {
  id: number;
  type: 'hit' | 'splash' | 'death' | 'tower_hit' | 'tower_destroy' | 'deploy';
  x: number;
  y: number;
  team: TeamId;
  sourceDefId?: string;
  value?: number;
  radius?: number;
  color?: string;
  age: number;
}

export interface PendingDeploy {
  id: string;
  team: TeamId;
  defId: string;
  x: number;
  y: number;
  remaining: number;
  totalDuration: number;
}

export interface PlayerState {
  team: TeamId;
  cash: number;
  deck: string[];
  hand: string[];
  queue: string[];
}

export interface GameState {
  tick: number;
  elapsed: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
  isDoubleCash: boolean;
  status: MatchStatus;
  winner: TeamId | 'draw' | null;
  players: [PlayerState, PlayerState];
  towers: [TowerState, TowerState];
  units: UnitState[];
  projectiles: ProjectileState[];
  pendingDeploys: PendingDeploy[];
  fxEvents: FxEvent[];
  nextEntityId: number;
  nextFxId: number;
}

export interface PlayCardCommand {
  team: TeamId;
  cardId: string;
  x: number;
  y: number;
}
