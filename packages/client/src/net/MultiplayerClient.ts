import type {
  ClientMessage,
  GameState,
  ServerMessage,
  TeamId,
} from '@slop-royale/shared';

const SESSION_KEY = 'slop_royale_online_session';
const CONNECT_TIMEOUT_MS = 6000;

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface ServerHealthResult {
  online: boolean;
  activeRooms?: number;
  lanIps?: string[];
}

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
  onStatusChange?: (status: ConnectionStatus) => void;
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

export function clearStoredSession(): void {
  saveStoredSession(null);
}

function resolveWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) return configured;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function resolveHealthUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) {
    try {
      const parsed = new URL(configured);
      const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      return `${httpProto}//${parsed.host}/health`;
    } catch {
      // fall back to relative /health
    }
  }
  return '/health';
}

export async function checkServerHealth(timeoutMs = 3500): Promise<ServerHealthResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(resolveHealthUrl(), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return { online: false };
    const data = (await res.json()) as {
      ok?: boolean;
      activeRooms?: number;
      lanIps?: string[];
    };
    if (data?.ok !== true) return { online: false };
    return {
      online: true,
      activeRooms: typeof data.activeRooms === 'number' ? data.activeRooms : undefined,
      lanIps: Array.isArray(data.lanIps) ? data.lanIps : undefined,
    };
  } catch {
    return { online: false };
  } finally {
    window.clearTimeout(timer);
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private activeSession: StoredSession | null = null;
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private connectTimer: number | null = null;
  private pendingRequest = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private safeCloseSocket(ws: WebSocket, sendLeave = false): void {
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;

    if (ws.readyState === WebSocket.OPEN) {
      if (sendLeave) {
        try {
          const msg: ClientMessage = { type: 'LEAVE_ROOM' };
          ws.send(JSON.stringify(msg));
        } catch {
          // ignore
        }
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
      return;
    }

    // Avoid calling ws.close() while CONNECTING, which triggers a browser console error.
    if (ws.readyState === WebSocket.CONNECTING) {
      ws.onopen = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
      return;
    }

    ws.onopen = null;
  }

  private connectAndSend(msg: ClientMessage): void {
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.intentionalClose = false;
    this.pendingRequest = true;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.callbacks.onStatusChange?.('connected');
      this.ws.send(JSON.stringify(msg));
      return;
    }

    if (this.ws) {
      this.safeCloseSocket(this.ws, false);
      this.ws = null;
    }

    this.callbacks.onStatusChange?.(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(resolveWsUrl());
    this.ws = ws;

    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null;
      if (this.ws !== ws || ws.readyState === WebSocket.OPEN) return;
      this.safeCloseSocket(ws, false);
      this.ws = null;
      this.pendingRequest = false;
      this.callbacks.onConnectionChange?.(false);
      this.callbacks.onStatusChange?.('error');
      this.callbacks.onError?.(
        'Délai de connexion dépassé. Vérifie que le serveur est bien lancé.'
      );
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.clearConnectTimer();
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange?.(true);
      this.callbacks.onStatusChange?.('connected');
      ws.send(JSON.stringify(msg));
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (parsed.type === 'ROOM_CREATED') {
        this.pendingRequest = false;
        this.activeSession = {
          code: parsed.code,
          sessionToken: parsed.sessionToken,
          team: parsed.team,
        };
        saveStoredSession(this.activeSession);
        this.callbacks.onRoomCreated?.(parsed.code, parsed.team, parsed.sessionToken);
      } else if (parsed.type === 'ROOM_JOINED') {
        this.pendingRequest = false;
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
        this.pendingRequest = false;
        this.callbacks.onMatchStart?.(parsed.state);
      } else if (parsed.type === 'SNAPSHOT') {
        this.callbacks.onSnapshot?.(parsed.state);
      } else if (parsed.type === 'OPPONENT_DISCONNECTED') {
        this.callbacks.onOpponentDisconnected?.(parsed.graceSeconds);
      } else if (parsed.type === 'OPPONENT_RECONNECTED') {
        this.callbacks.onOpponentReconnected?.();
      } else if (parsed.type === 'ERROR') {
        this.pendingRequest = false;
        const isDeadSession =
          this.reconnectAttempts > 0 ||
          /expir|invalide|introuvable/i.test(parsed.message);
        if (this.activeSession && isDeadSession) {
          this.activeSession = null;
          saveStoredSession(null);
        }
        this.callbacks.onError?.(parsed.message);
      }
    };

    ws.onerror = () => {
      // handled in onclose or timeout
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearConnectTimer();
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);

      if (this.intentionalClose) {
        this.callbacks.onStatusChange?.('idle');
        return;
      }

      if (this.activeSession) {
        if (this.reconnectAttempts < 5) {
          this.callbacks.onStatusChange?.('reconnecting');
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
        } else {
          this.pendingRequest = false;
          this.callbacks.onStatusChange?.('error');
          this.callbacks.onError?.(
            'Connexion au serveur perdue. Impossible de rétablir le salon.'
          );
        }
        return;
      }

      if (this.pendingRequest) {
        this.pendingRequest = false;
        this.callbacks.onStatusChange?.('error');
        this.callbacks.onError?.(
          'Impossible de joindre le serveur multijoueur. Vérifie qu’il est démarré.'
        );
      } else {
        this.callbacks.onStatusChange?.('idle');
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
    const clean = code.trim().toUpperCase();
    this.activeSession = {
      code: clean,
      sessionToken,
      team: this.activeSession?.team ?? 0,
    };
    this.connectAndSend({
      type: 'RECONNECT',
      code: clean,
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
    this.pendingRequest = false;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.activeSession = null;
    saveStoredSession(null);
    if (this.ws) {
      this.safeCloseSocket(this.ws, true);
      this.ws = null;
    }
    this.callbacks.onStatusChange?.('idle');
  }

  close(): void {
    this.intentionalClose = true;
    this.pendingRequest = false;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    if (this.ws) {
      this.safeCloseSocket(this.ws, false);
      this.ws = null;
    }
    this.callbacks.onStatusChange?.('idle');
  }
}
