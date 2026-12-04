import type { ArenaId } from './arenas/types.js';
import type { GameState, TeamId } from './engine/types.js';

export type RoomPhase = 'waiting' | 'countdown' | 'playing' | 'finished';
export type RoomMode = 'private' | 'quick';

export interface RoomInfoResponse {
  exists: boolean;
  code: string;
  mode?: RoomMode;
  arenaId?: ArenaId;
  phase?: RoomPhase;
  playerCount: number;
  joinable: boolean;
}

export type ClientMessage =
  | { type: 'CREATE_ROOM'; deck?: string[]; autoReady?: boolean; arenaId?: ArenaId }
  | { type: 'JOIN_ROOM'; code: string; deck?: string[]; sessionToken?: string; autoReady?: boolean }
  | { type: 'RECONNECT'; code: string; sessionToken: string }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'SET_ARENA'; arenaId: ArenaId }
  | { type: 'UPDATE_DECK'; deck: string[] }
  | { type: 'PLAY_CARD'; cardId: string; x: number; y: number }
  | { type: 'ACTIVATE_ULTIMATE'; defId: string }
  | { type: 'REMATCH_VOTE' }
  | { type: 'LEAVE_ROOM' }
  | { type: 'PING'; t: number }
  | { type: 'QUEUE_JOIN'; deck?: string[] }
  | { type: 'QUEUE_LEAVE' };

export type ServerMessage =
  | {
      type: 'ROOM_CREATED';
      code: string;
      team: TeamId;
      sessionToken: string;
      playerCount: number;
      phase: RoomPhase;
      mode: RoomMode;
      arenaId: ArenaId;
    }
  | {
      type: 'ROOM_JOINED';
      code: string;
      team: TeamId;
      sessionToken: string;
      playerCount: number;
      phase: RoomPhase;
      mode: RoomMode;
      arenaId: ArenaId;
    }
  | {
      type: 'ROOM_STATUS';
      code: string;
      mode: RoomMode;
      arenaId: ArenaId;
      phase: RoomPhase;
      playerCount: number;
      connectedTeams: TeamId[];
      readyTeams: TeamId[];
      countdownSec: number | null;
      rematchVotes: TeamId[];
    }
  | { type: 'MATCH_START'; state: GameState }
  | { type: 'SNAPSHOT'; state: GameState }
  | { type: 'OPPONENT_DISCONNECTED'; graceSeconds: number }
  | { type: 'OPPONENT_RECONNECTED' }
  | { type: 'PONG'; t: number }
  | { type: 'QUEUE_STATUS'; position: number; waitingCount: number }
  | { type: 'MATCH_FOUND'; code: string; team: TeamId }
  | { type: 'ERROR'; message: string };
