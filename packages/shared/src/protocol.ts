import type { GameState, TeamId } from './engine/types.js';

export type ClientMessage =
  | { type: 'CREATE_ROOM'; deck?: string[] }
  | { type: 'JOIN_ROOM'; code: string; deck?: string[]; sessionToken?: string }
  | { type: 'PLAY_CARD'; cardId: string; x: number; y: number };

export type ServerMessage =
  | { type: 'ROOM_CREATED'; code: string; team: TeamId; sessionToken: string }
  | { type: 'ROOM_JOINED'; code: string; team: TeamId; sessionToken: string }
  | { type: 'SNAPSHOT'; state: GameState }
  | { type: 'ERROR'; message: string };
