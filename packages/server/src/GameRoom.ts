import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  CHARACTER_REGISTRY,
  DECK_SIZE,
  DEFAULT_DECK_IDS,
  createInitialGameState,
  playCard,
  stepSimulation,
  type GameState,
  type MatchStatus,
  type ServerMessage,
  type TeamId,
} from '@slop-royale/shared';

const TICK_MS = 50; // 20 Hz
const DISCONNECT_GRACE_SEC = 30;

export interface PlayerSeat {
  team: TeamId;
  sessionToken: string;
  ws: WebSocket | null;
  deck: string[];
  connected: boolean;
  disconnectTimer: NodeJS.Timeout | null;
}

function sanitizeDeck(deck?: string[]): string[] {
  if (!deck || deck.length === 0) {
    return [...DEFAULT_DECK_IDS];
  }
  const valid = deck.filter((id) => Boolean(CHARACTER_REGISTRY[id]));
  if (valid.length === DECK_SIZE) {
    return valid;
  }
  return [...DEFAULT_DECK_IDS];
}

function generateToken(): string {
  return crypto.randomBytes(12).toString('hex');
}

export class GameRoom {
  readonly code: string;
  readonly createdAt = Date.now();
  lastActivityAt = Date.now();

  private seats: [PlayerSeat | null, PlayerSeat | null] = [null, null];
  private state: GameState | null = null;
  private tickInterval: NodeJS.Timeout | null = null;
  private rematchVotes = new Set<TeamId>();
  private disposed = false;

  constructor(code: string, hostWs: WebSocket, hostDeck?: string[]) {
    this.code = code;
    this.seats[0] = {
      team: 0,
      sessionToken: generateToken(),
      ws: hostWs,
      deck: sanitizeDeck(hostDeck),
      connected: true,
      disconnectTimer: null,
    };
  }

  getHostSeat(): PlayerSeat {
    return this.seats[0]!;
  }

  getPlayerCount(): number {
    return (this.seats[0] ? 1 : 0) + (this.seats[1] ? 1 : 0);
  }

  isEmpty(): boolean {
    const c0 = this.seats[0]?.connected ?? false;
    const c1 = this.seats[1]?.connected ?? false;
    const g0 = this.seats[0]?.disconnectTimer !== null;
    const g1 = this.seats[1]?.disconnectTimer !== null;
    return !c0 && !c1 && !g0 && !g1;
  }

  private sendTo(seat: PlayerSeat | null, msg: ServerMessage): void {
    if (!seat || !seat.connected || !seat.ws || seat.ws.readyState !== 1) return;
    seat.ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMessage): void {
    this.sendTo(this.seats[0], msg);
    this.sendTo(this.seats[1], msg);
  }

  private broadcastStatus(): void {
    const connectedTeams: TeamId[] = [];
    if (this.seats[0]?.connected) connectedTeams.push(0);
    if (this.seats[1]?.connected) connectedTeams.push(1);

    this.broadcast({
      type: 'ROOM_STATUS',
      code: this.code,
      playerCount: this.getPlayerCount(),
      connectedTeams,
      rematchVotes: Array.from(this.rematchVotes),
    });
  }

  join(ws: WebSocket, deck?: string[], sessionToken?: string): PlayerSeat | { error: string } {
    this.lastActivityAt = Date.now();

    // Support reconnect via JOIN_ROOM if sessionToken matches
    if (sessionToken) {
      const existing = this.reconnect(ws, sessionToken);
      if (!('error' in existing)) {
        return existing;
      }
    }

    if (this.seats[1]) {
      return { error: 'Ce salon est déjà complet.' };
    }

    const seat: PlayerSeat = {
      team: 1,
      sessionToken: generateToken(),
      ws,
      deck: sanitizeDeck(deck),
      connected: true,
      disconnectTimer: null,
    };
    this.seats[1] = seat;

    this.sendTo(seat, {
      type: 'ROOM_JOINED',
      code: this.code,
      team: 1,
      sessionToken: seat.sessionToken,
      playerCount: 2,
    });

    this.startMatch();
    return seat;
  }

  reconnect(ws: WebSocket, sessionToken: string): PlayerSeat | { error: string } {
    this.lastActivityAt = Date.now();
    const seat = this.seats.find((s) => s && s.sessionToken === sessionToken);
    if (!seat) {
      return { error: 'Session de reconnexion invalide ou expirée.' };
    }

    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }

    if (seat.ws && seat.ws !== ws && seat.ws.readyState === 1) {
      try {
        seat.ws.close(4000, 'Replaced by reconnection');
      } catch {
        // ignore
      }
    }

    seat.ws = ws;
    seat.connected = true;

    this.sendTo(seat, {
      type: 'ROOM_JOINED',
      code: this.code,
      team: seat.team,
      sessionToken: seat.sessionToken,
      playerCount: this.getPlayerCount(),
    });

    if (this.state) {
      this.sendTo(seat, { type: 'SNAPSHOT', state: this.state });
    }

    const other = this.seats[seat.team === 0 ? 1 : 0];
    this.sendTo(other, { type: 'OPPONENT_RECONNECTED' });
    this.broadcastStatus();

    return seat;
  }

  private startMatch(): void {
    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (!s0 || !s1) return;

    this.rematchVotes.clear();
    this.state = createInitialGameState([s0.deck, s1.deck]);
    this.broadcast({ type: 'MATCH_START', state: this.state });
    this.broadcastStatus();
    this.startTickLoop();
  }

  private startTickLoop(): void {
    this.stopTickLoop();
    this.tickInterval = setInterval(() => {
      if (this.disposed || !this.state) return;

      if (this.state.status === 'playing') {
        stepSimulation(this.state, TICK_MS / 1000);
        this.broadcast({ type: 'SNAPSHOT', state: this.state });

        if ((this.state.status as MatchStatus) === 'finished') {
          this.stopTickLoop();
          this.broadcastStatus();
        }
      }
    }, TICK_MS);
  }

  private stopTickLoop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  handlePlayCard(team: TeamId, cardId: string, x: number, y: number): void {
    if (!this.state || this.state.status !== 'playing') return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.lastActivityAt = Date.now();
    playCard(this.state, team, cardId, x, y);
  }

  handleRematchVote(team: TeamId): void {
    if (!this.state || this.state.status !== 'finished') return;
    this.lastActivityAt = Date.now();
    this.rematchVotes.add(team);
    this.broadcastStatus();

    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (this.rematchVotes.size === 2 && s0?.connected && s1?.connected) {
      this.startMatch();
    }
  }

  handleDisconnect(team: TeamId, ws: WebSocket, intentional = false): void {
    const seat = this.seats[team];
    if (!seat || seat.ws !== ws) return;

    seat.connected = false;
    seat.ws = null;
    this.lastActivityAt = Date.now();

    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }

    const otherTeam: TeamId = team === 0 ? 1 : 0;
    const other = this.seats[otherTeam];

    if (intentional || !this.state || this.state.status !== 'playing') {
      if (this.state && this.state.status === 'playing') {
        this.state.status = 'finished';
        this.state.winner = otherTeam;
        this.stopTickLoop();
        this.sendTo(other, { type: 'SNAPSHOT', state: this.state });
      }
      this.rematchVotes.delete(team);
      if (other?.connected) {
        this.sendTo(other, {
          type: 'OPPONENT_DISCONNECTED',
          graceSeconds: 0,
        });
        this.broadcastStatus();
      }
      return;
    }

    this.sendTo(other, {
      type: 'OPPONENT_DISCONNECTED',
      graceSeconds: DISCONNECT_GRACE_SEC,
    });
    this.broadcastStatus();

    seat.disconnectTimer = setTimeout(() => {
      seat.disconnectTimer = null;
      if (this.disposed) return;
      if (!seat.connected && this.state && this.state.status === 'playing') {
        this.state.status = 'finished';
        this.state.winner = otherTeam;
        this.stopTickLoop();
        this.sendTo(other, { type: 'SNAPSHOT', state: this.state });
        this.broadcastStatus();
      }
    }, DISCONNECT_GRACE_SEC * 1000);
  }

  dispose(): void {
    this.disposed = true;
    this.stopTickLoop();
    for (const seat of this.seats) {
      if (!seat) continue;
      if (seat.disconnectTimer) {
        clearTimeout(seat.disconnectTimer);
        seat.disconnectTimer = null;
      }
      if (seat.ws && seat.ws.readyState === 1) {
        try {
          seat.ws.close(1000, 'Room closed');
        } catch {
          // ignore
        }
      }
      seat.ws = null;
      seat.connected = false;
    }
  }
}
