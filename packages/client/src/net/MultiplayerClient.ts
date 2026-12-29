import type {
  ArenaId,
  ClientMessage,
  GameState,
  MatchRewardPayload,
  QueueMode,
  RoomInfoResponse,
  RoomMode,
  RoomPhase,
  ServerMessage,
  TeamId,
} from '@slop-royale/shared';
import { resolveApiBase, resolveWsBase } from './apiBase';

const SESSION_KEY = 'slop_royale_online_session';
const CONNECT_TIMEOUT_MS = 8500;
const PING_INTERVAL_MS = 5000;
const HEARTBEAT_TIMEOUT_MS = 16000;

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

  export interface ServerHealthResult {
    online: boolean;
    reason?: 'browser_offline' | 'timeout' | 'server_error' | 'unreachable';
    runtime?: 'cloudflare' | 'node';
    activeRooms?: number;
    queueSize?: number;
    quickQueueSize?: number;
    rankedQueueSize?: number;
    lanIps?: string[];
  }

export interface StoredSession {
  code: string;
  sessionToken: string;
  team: TeamId;
}

export interface MultiplayerCallbacks {
  onRoomCreated?: (
    code: string,
    team: TeamId,
    sessionToken: string,
    mode: RoomMode,
    phase: RoomPhase,
    arenaId: ArenaId,
    levelCap?: number | null
  ) => void;
  onRoomJoined?: (
    code: string,
    team: TeamId,
    sessionToken: string,
    playerCount: number,
    mode: RoomMode,
    phase: RoomPhase,
    arenaId: ArenaId,
    levelCap?: number | null
  ) => void;
  onRoomStatus?: (msg: Extract<ServerMessage, { type: 'ROOM_STATUS' }>) => void;
  onMatchStart?: (state: GameState) => void;
  onSnapshot?: (state: GameState) => void;
  onMatchRewards?: (reward: MatchRewardPayload) => void;
  onOpponentDisconnected?: (graceSeconds: number) => void;
  onOpponentReconnected?: () => void;
  onPingUpdate?: (rttMs: number | null) => void;
  onQueueStatus?: (
    position: number,
    waitingCount: number,
    mode?: QueueMode,
    searchWindow?: number | null
  ) => void;
  onMatchFound?: (
    code: string,
    team: TeamId,
    mode?: QueueMode,
    arenaId?: ArenaId
  ) => void;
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

export async function checkServerHealth(
  timeoutMs = 4500,
  retries = 1
): Promise<ServerHealthResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { online: false, reason: 'browser_offline' };
  }

  let lastReason: ServerHealthResult['reason'] = 'unreachable';
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${resolveApiBase()}/health`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) {
        lastReason = res.status >= 500 ? 'server_error' : 'unreachable';
        if (res.status >= 500 && attempt < retries) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        return { online: false, reason: lastReason };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        runtime?: 'cloudflare' | 'node';
        activeRooms?: number;
        queueSize?: number;
        quickQueueSize?: number;
        rankedQueueSize?: number;
        lanIps?: string[];
      };
      if (data?.ok !== true) {
        lastReason = 'server_error';
        if (attempt < retries) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        return { online: false, reason: lastReason };
      }
      return {
        online: true,
        runtime: data.runtime,
        activeRooms: typeof data.activeRooms === 'number' ? data.activeRooms : undefined,
        queueSize: typeof data.queueSize === 'number' ? data.queueSize : undefined,
        quickQueueSize:
          typeof data.quickQueueSize === 'number' ? data.quickQueueSize : undefined,
        rankedQueueSize:
          typeof data.rankedQueueSize === 'number' ? data.rankedQueueSize : undefined,
        lanIps: Array.isArray(data.lanIps) ? data.lanIps : undefined,
      };
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { online: false, reason: 'browser_offline' };
      }
      lastReason =
        err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'unreachable';
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 600));
        continue;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }
  return { online: false, reason: lastReason };
}

export async function createRoomApi(
  arenaId?: ArenaId,
  timeoutMs = 5500
): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${resolveApiBase()}/api/rooms`, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'include',
      headers: arenaId ? { 'Content-Type': 'application/json' } : undefined,
      body: arenaId ? JSON.stringify({ arenaId }) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error('Impossible de créer le salon pour le moment.');
    }
    const data = (await res.json()) as { code?: string };
    if (!data.code) {
      throw new Error('Réponse serveur invalide lors de la création du salon.');
    }
    return data.code;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Le serveur met trop de temps à répondre.');
    }
    throw err instanceof Error
      ? err
      : new Error('Impossible de joindre le serveur multijoueur.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchRoomInfo(
  code: string,
  timeoutMs = 4500
): Promise<RoomInfoResponse> {
  const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${resolveApiBase()}/api/rooms/${encodeURIComponent(clean)}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { exists: false, code: clean, playerCount: 0, joinable: false };
    }
    return (await res.json()) as RoomInfoResponse;
  } finally {
    window.clearTimeout(timer);
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private queueWs: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private activeSession: StoredSession | null = null;
  private intentionalClose = false;
  private intentionalQueueClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private connectTimer: number | null = null;
  private queueConnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private queueHeartbeatTimer: number | null = null;
  private lastServerMessageAt = 0;
  private lastQueueMessageAt = 0;
  private pendingRequest = false;
  private opSeq = 0;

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

  private clearQueueConnectTimer(): void {
    if (this.queueConnectTimer !== null) {
      window.clearTimeout(this.queueConnectTimer);
      this.queueConnectTimer = null;
    }
  }

  private clearHeartbeatTimer(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearQueueHeartbeatTimer(): void {
    if (this.queueHeartbeatTimer !== null) {
      window.clearInterval(this.queueHeartbeatTimer);
      this.queueHeartbeatTimer = null;
    }
  }

  private safeCloseSocket(ws: WebSocket, sendMessage?: ClientMessage): void {
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;

    if (ws.readyState === WebSocket.OPEN) {
      if (sendMessage) {
        try {
          ws.send(JSON.stringify(sendMessage));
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

  private startRoomHeartbeat(ws: WebSocket): void {
    this.clearHeartbeatTimer();
    this.lastServerMessageAt = Date.now();

    const sendPing = () => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastServerMessageAt > HEARTBEAT_TIMEOUT_MS) {
        try {
          ws.close(4001, 'Heartbeat timeout');
        } catch {
          // ignore
        }
        return;
      }
      const ping: ClientMessage = { type: 'PING', t: Date.now() };
      try {
        ws.send(JSON.stringify(ping));
      } catch {
        // ignore
      }
    };

    sendPing();
    this.heartbeatTimer = window.setInterval(sendPing, PING_INTERVAL_MS);
  }

  private connectRoomAndSend(code: string, msg: ClientMessage): void {
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.clearHeartbeatTimer();
    this.intentionalClose = false;
    this.pendingRequest = true;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.callbacks.onStatusChange?.('connected');
      this.startRoomHeartbeat(this.ws);
      this.ws.send(JSON.stringify(msg));
      return;
    }

    if (this.ws) {
      this.safeCloseSocket(this.ws);
      this.ws = null;
    }

    this.callbacks.onStatusChange?.(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(`${resolveWsBase()}/ws/room/${encodeURIComponent(clean)}`);
    this.ws = ws;

    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null;
      if (this.ws !== ws || ws.readyState === WebSocket.OPEN) return;
      this.safeCloseSocket(ws);
      this.ws = null;
      this.pendingRequest = false;
      this.callbacks.onConnectionChange?.(false);
      this.callbacks.onPingUpdate?.(null);
      this.callbacks.onStatusChange?.('error');
      this.callbacks.onError?.(
        'Délai de connexion dépassé. Vérifie ta connexion et réessaie.'
      );
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.clearConnectTimer();
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange?.(true);
      this.callbacks.onStatusChange?.('connected');
      this.startRoomHeartbeat(ws);
      ws.send(JSON.stringify(msg));
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      this.lastServerMessageAt = Date.now();
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (parsed.type === 'PONG') {
        const rtt = Math.max(1, Date.now() - parsed.t);
        this.callbacks.onPingUpdate?.(rtt);
      } else if (parsed.type === 'ROOM_CREATED') {
        this.pendingRequest = false;
        this.activeSession = {
          code: parsed.code,
          sessionToken: parsed.sessionToken,
          team: parsed.team,
        };
        saveStoredSession(this.activeSession);
        this.callbacks.onRoomCreated?.(
          parsed.code,
          parsed.team,
          parsed.sessionToken,
          parsed.mode,
          parsed.phase,
          parsed.arenaId,
          parsed.levelCap
        );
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
          parsed.playerCount,
          parsed.mode,
          parsed.phase,
          parsed.arenaId,
          parsed.levelCap
        );
      } else if (parsed.type === 'ROOM_STATUS') {
        this.callbacks.onRoomStatus?.(parsed);
      } else if (parsed.type === 'MATCH_START') {
        this.pendingRequest = false;
        this.callbacks.onMatchStart?.(parsed.state);
      } else if (parsed.type === 'SNAPSHOT') {
        this.callbacks.onSnapshot?.(parsed.state);
      } else if (parsed.type === 'MATCH_REWARDS') {
        this.callbacks.onMatchRewards?.(parsed.reward);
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
      this.clearHeartbeatTimer();
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);
      this.callbacks.onPingUpdate?.(null);

      if (this.intentionalClose) {
        this.callbacks.onStatusChange?.('idle');
        return;
      }

      if (this.activeSession) {
        if (this.reconnectAttempts < 5) {
          this.callbacks.onStatusChange?.('reconnecting');
          const delayMs = 900 + this.reconnectAttempts * 700;
          this.reconnectAttempts += 1;
          const session = this.activeSession;
          this.reconnectTimer = window.setTimeout(() => {
            this.connectRoomAndSend(session.code, {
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
          'Impossible de joindre le serveur multijoueur pour le moment.'
        );
      } else {
        this.callbacks.onStatusChange?.('idle');
      }
    };
  }

  async createRoom(deck?: string[], arenaId?: ArenaId): Promise<void> {
    const seq = ++this.opSeq;
    this.cancelQueueInternal();
    this.activeSession = null;
    saveStoredSession(null);
    this.callbacks.onStatusChange?.('connecting');

    try {
      const code = await createRoomApi(arenaId);
      if (seq !== this.opSeq) return;
      this.connectRoomAndSend(code, { type: 'CREATE_ROOM', deck, arenaId });
    } catch (err) {
      if (seq !== this.opSeq) return;
      this.callbacks.onStatusChange?.('error');
      this.callbacks.onError?.(
        err instanceof Error ? err.message : 'Impossible de créer le salon.'
      );
    }
  }

  joinRoom(code: string, deck?: string[], sessionToken?: string, autoReady = false): void {
    this.opSeq += 1;
    this.cancelQueueInternal();
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    this.connectRoomAndSend(clean, {
      type: 'JOIN_ROOM',
      code: clean,
      deck,
      sessionToken,
      autoReady,
    });
  }

  reconnect(code: string, sessionToken: string): void {
    this.opSeq += 1;
    this.cancelQueueInternal();
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    this.activeSession = {
      code: clean,
      sessionToken,
      team: this.activeSession?.team ?? 0,
    };
    this.connectRoomAndSend(clean, {
      type: 'RECONNECT',
      code: clean,
      sessionToken,
    });
  }

  startMatchmaking(deck?: string[], mode: QueueMode = 'quick'): void {
    this.opSeq += 1;
    this.leaveRoom();
    this.cancelQueueInternal();
    this.intentionalQueueClose = false;
    this.callbacks.onStatusChange?.('connecting');

    const qws = new WebSocket(`${resolveWsBase()}/ws/matchmaking`);
    this.queueWs = qws;

    this.queueConnectTimer = window.setTimeout(() => {
      this.queueConnectTimer = null;
      if (this.queueWs !== qws || qws.readyState === WebSocket.OPEN) return;
      this.safeCloseSocket(qws);
      this.queueWs = null;
      this.callbacks.onStatusChange?.('error');
      this.callbacks.onError?.('Impossible de joindre le matchmaking pour le moment.');
    }, CONNECT_TIMEOUT_MS);

    qws.onopen = () => {
      if (this.queueWs !== qws) return;
      this.clearQueueConnectTimer();
      this.lastQueueMessageAt = Date.now();
      this.callbacks.onStatusChange?.('connected');
      qws.send(JSON.stringify({ type: 'QUEUE_JOIN', mode, deck } satisfies ClientMessage));

      this.clearQueueHeartbeatTimer();
      const sendQueuePing = () => {
        if (this.queueWs !== qws || qws.readyState !== WebSocket.OPEN) return;
        if (Date.now() - this.lastQueueMessageAt > HEARTBEAT_TIMEOUT_MS) {
          try {
            qws.close(4001, 'Queue heartbeat timeout');
          } catch {
            // ignore
          }
          return;
        }
        qws.send(JSON.stringify({ type: 'PING', t: Date.now() } satisfies ClientMessage));
      };
      sendQueuePing();
      this.queueHeartbeatTimer = window.setInterval(sendQueuePing, PING_INTERVAL_MS);
    };

    qws.onmessage = (event) => {
      if (this.queueWs !== qws) return;
      this.lastQueueMessageAt = Date.now();
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (parsed.type === 'PONG') {
        const rtt = Math.max(1, Date.now() - parsed.t);
        this.callbacks.onPingUpdate?.(rtt);
      } else if (parsed.type === 'QUEUE_STATUS') {
        this.callbacks.onQueueStatus?.(
          parsed.position,
          parsed.waitingCount,
          parsed.mode,
          parsed.searchWindow
        );
      } else if (parsed.type === 'MATCH_FOUND') {
        this.intentionalQueueClose = true;
        this.clearQueueConnectTimer();
        this.clearQueueHeartbeatTimer();
        this.safeCloseSocket(qws);
        this.queueWs = null;
        this.callbacks.onMatchFound?.(parsed.code, parsed.team, parsed.mode, parsed.arenaId);
        this.joinRoom(parsed.code, deck, undefined, true);
      } else if (parsed.type === 'ERROR') {
        this.cancelQueueInternal();
        this.callbacks.onStatusChange?.('error');
        this.callbacks.onError?.(parsed.message);
      }
    };

    qws.onerror = () => {
      // handled in onclose
    };

    qws.onclose = () => {
      if (this.queueWs !== qws) return;
      this.clearQueueConnectTimer();
      this.clearQueueHeartbeatTimer();
      this.queueWs = null;

      if (!this.intentionalQueueClose) {
        this.callbacks.onPingUpdate?.(null);
        this.callbacks.onStatusChange?.('error');
        this.callbacks.onError?.('Connexion à la recherche d’adversaire interrompue.');
      }
    };
  }

  private cancelQueueInternal(): void {
    this.intentionalQueueClose = true;
    this.clearQueueConnectTimer();
    this.clearQueueHeartbeatTimer();
    if (this.queueWs) {
      this.safeCloseSocket(this.queueWs, { type: 'QUEUE_LEAVE' });
      this.queueWs = null;
    }
  }

  cancelMatchmaking(): void {
    this.opSeq += 1;
    this.cancelQueueInternal();
    this.callbacks.onPingUpdate?.(null);
    this.callbacks.onStatusChange?.('idle');
  }

  setReady(ready: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'SET_READY', ready };
    this.ws.send(JSON.stringify(msg));
  }

  setArena(arenaId: ArenaId): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'SET_ARENA', arenaId };
    this.ws.send(JSON.stringify(msg));
  }

  updateDeck(deck: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'UPDATE_DECK', deck };
    this.ws.send(JSON.stringify(msg));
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

  forfeit(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg: ClientMessage = { type: 'FORFEIT' };
    this.ws.send(JSON.stringify(msg));
  }

  leaveRoom(): void {
    this.opSeq += 1;
    this.intentionalClose = true;
    this.pendingRequest = false;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.clearHeartbeatTimer();
    this.cancelQueueInternal();
    this.activeSession = null;
    saveStoredSession(null);
    if (this.ws) {
      this.safeCloseSocket(this.ws, { type: 'LEAVE_ROOM' });
      this.ws = null;
    }
    this.callbacks.onPingUpdate?.(null);
    this.callbacks.onStatusChange?.('idle');
  }

  close(): void {
    this.opSeq += 1;
    this.intentionalClose = true;
    this.pendingRequest = false;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.clearHeartbeatTimer();
    this.cancelQueueInternal();
    if (this.ws) {
      this.safeCloseSocket(this.ws);
      this.ws = null;
    }
    this.callbacks.onPingUpdate?.(null);
    this.callbacks.onStatusChange?.('idle');
  }
}
