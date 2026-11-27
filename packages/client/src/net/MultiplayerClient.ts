import type {
  ClientMessage,
  GameState,
  ServerMessage,
  TeamId,
} from '@slop-royale/shared';

const SESSION_KEY = 'slop_royale_online_session';

export interface StoredSession {
  code: string;
  sessionToken: string;
  team: TeamId;
}

export interface MultiplayerCallbacks {
  onRoomCreated?: (code: string, team: TeamId, sessionToken: string) => void;
  onRoomJoined?: (code: string, team: TeamId, sessionToken: string, playerCount: number) => void;
  onRoomStatus?: (msg: Extract<ServerMessage, { type: 'ROOM_STATUS' }>) => void;
  onMatchStart?: (state: GameState) => void;
  onSnapshot?: (state: GameState) => void;
  onOpponentDisconnected?: (graceSeconds: number) => void;
  onOpponentReconnected?: () => void;
  onError?: (message: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export function getStoredSession(code?: string): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.code || !parsed.sessionToken) return null;
    if (code && parsed.code.toUpperCase() !== code.toUpperCase()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage failures
  }
}

function resolveWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) return configured;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private activeSession: StoredSession | null = null;
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private connectAndSend(msg: ClientMessage): void {
    this.clearReconnectTimer();
    this.intentionalClose = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const ws = new WebSocket(resolveWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange?.(true);
      ws.send(JSON.stringify(msg));
    };

    ws.onmessage = (event) => {
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (parsed.type === 'ROOM_CREATED') {
        this.activeSession = {
          code: parsed.code,
          sessionToken: parsed.sessionToken,
          team: parsed.team,
        };
        saveStoredSession(this.activeSession);
        this.callbacks.onRoomCreated?.(parsed.code, parsed.team, parsed.sessionToken);
      } else if (parsed.type === 'ROOM_JOINED') {
        this.activeSession = {
          code: parsed.code,
          sessionToken: parsed.sessionToken,
          team: parsed.team,
        };
        saveStoredSession(this.activeSession);
        this.callbacks.onRoomJoined?.(
          parsed.code,
          parsed.team,
          parsed.sessionToken,
          parsed.playerCount
        );
      } else if (parsed.type === 'ROOM_STATUS') {
        this.callbacks.onRoomStatus?.(parsed);
      } else if (parsed.type === 'MATCH_START') {
        this.callbacks.onMatchStart?.(parsed.state);
      } else if (parsed.type === 'SNAPSHOT') {
        this.callbacks.onSnapshot?.(parsed.state);
      } else if (parsed.type === 'OPPONENT_DISCONNECTED') {
        this.callbacks.onOpponentDisconnected?.(parsed.graceSeconds);
      } else if (parsed.type === 'OPPONENT_RECONNECTED') {
        this.callbacks.onOpponentReconnected?.();
      } else if (parsed.type === 'ERROR') {
        this.callbacks.onError?.(parsed.message);
      }
    };

    ws.onerror = () => {
      // handled in onclose if connection drops
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
      }
      this.callbacks.onConnectionChange?.(false);

      if (this.intentionalClose) return;

      if (this.activeSession && this.reconnectAttempts < 5) {
        const delayMs = 1000 + this.reconnectAttempts * 750;
        this.reconnectAttempts += 1;
        const session = this.activeSession;
        this.reconnectTimer = window.setTimeout(() => {
          this.connectAndSend({
            type: 'RECONNECT',
            code: session.code,
            sessionToken: session.sessionToken,
          });
        }, delayMs);
      } else if (!this.activeSession) {
        this.callbacks.onError?.(
          'Impossible de joindre le serveur multijoueur (vérifie qu’il est démarré).'
        );
      }
    };
  }

  createRoom(deck?: string[]): void {
    this.activeSession = null;
    saveStoredSession(null);
    this.connectAndSend({ type: 'CREATE_ROOM', deck });
  }

  joinRoom(code: string, deck?: string[], sessionToken?: string): void {
    const clean = code.trim().toUpperCase();
    this.connectAndSend({ type: 'JOIN_ROOM', code: clean, deck, sessionToken });
  }

  reconnect(code: string, sessionToken: string): void {
    this.connectAndSend({
      type: 'RECONNECT',
      code: code.trim().toUpperCase(),
      sessionToken,
    });
  }

  playCard(cardId: string, canonicalX: number, canonicalY: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = {
      type: 'PLAY_CARD',
      cardId,
      x: canonicalX,
      y: canonicalY,
    };
    this.ws.send(JSON.stringify(msg));
  }

  activateUltimate(defId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = {
      type: 'ACTIVATE_ULTIMATE',
      defId,
    };
    this.ws.send(JSON.stringify(msg));
  }

  voteRematch(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'REMATCH_VOTE' };
    this.ws.send(JSON.stringify(msg));
  }

  leaveRoom(): void {
    this.intentionalClose = true;
    this.clearReconnectTimer();
    this.activeSession = null;
    saveStoredSession(null);
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        const msg: ClientMessage = { type: 'LEAVE_ROOM' };
        this.ws.send(JSON.stringify(msg));
      }
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  close(): void {
    this.intentionalClose = true;
    this.clearReconnectTimer();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
