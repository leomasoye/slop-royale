import type { GameState, TeamId } from './engine/types.js';

export type ClientMessage =
  | { type: 'CREATE_ROOM'; deck?: string[] }
  | { type: 'JOIN_ROOM'; code: string; deck?: string[]; sessionToken?: string }
  | { type: 'RECONNECT'; code: string; sessionToken: string }
  | { type: 'PLAY_CARD'; cardId: string; x: number; y: number }
  | { type: 'ACTIVATE_ULTIMATE'; defId: string }
  | { type: 'REMATCH_VOTE' }
  | { type: 'LEAVE_ROOM' };

export type ServerMessage =
  | {
      type: 'ROOM_CREATED';
      code: string;
      team: TeamId;
      sessionToken: string;
      playerCount: number;
    }
  | {
      type: 'ROOM_JOINED';
      code: string;
      team: TeamId;
      sessionToken: string;
      playerCount: number;
    }
  | {
      type: 'ROOM_STATUS';
      code: string;
      playerCount: number;
      connectedTeams: TeamId[];
      rematchVotes: TeamId[];
    }
  | { type: 'MATCH_START'; state: GameState }
  | { type: 'SNAPSHOT'; state: GameState }
  | { type: 'OPPONENT_DISCONNECTED'; graceSeconds: number }
  | { type: 'OPPONENT_RECONNECTED' }
  | { type: 'ERROR'; message: string };
