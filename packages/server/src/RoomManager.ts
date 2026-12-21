import type { WebSocket } from 'ws';
import {
  GameRoomCore,
  ROOM_IDLE_TTL_MS,
  generateRoomCode,
  resolveVersusArenaId,
  type ArenaId,
  type ClientMessage,
  type RoomInfoResponse,
  type RoomMode,
  type RoomSocket,
  type ServerMessage,
  type TeamId,
} from '@slop-royale/shared';

interface SocketBinding {
  code: string;
  team: TeamId;
}

interface QueueEntry {
  ws: WebSocket;
  deck?: string[];
  joinedAt: number;
}

export class RoomManager {
  private rooms = new Map<string, GameRoomCore>();
  private socketAdapters = new WeakMap<WebSocket, RoomSocket>();
  private bindings = new WeakMap<WebSocket, SocketBinding>();
  private queue: QueueEntry[] = [];
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms) {
        if (room.isEmpty() && now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
          room.dispose();
          this.rooms.delete(code);
        }
      }
    }, 60_000);
    this.cleanupTimer.unref();
  }

  private wrapSocket(ws: WebSocket): RoomSocket {
    const existing = this.socketAdapters.get(ws);
    if (existing) return existing;

    const adapter: RoomSocket = {
      send: (data: string) => {
        if (ws.readyState === 1) {
          ws.send(data);
        }
      },
      close: (code?: number, reason?: string) => {
        try {
          ws.close(code, reason);
        } catch {
          // ignore
        }
      },
      get isOpen() {
        return ws.readyState === 1;
      },
    };
    this.socketAdapters.set(ws, adapter);
    return adapter;
  }

  private sendRaw(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState !== 1) return;
    ws.send(JSON.stringify(msg));
  }

  private sendError(ws: WebSocket, message: string): void {
    this.sendRaw(ws, { type: 'ERROR', message });
  }

  allocateRoom(mode: RoomMode = 'private', arenaId?: ArenaId): string {
    const resolvedArenaId = resolveVersusArenaId(arenaId);
    for (let attempt = 0; attempt < 25; attempt++) {
      const code = generateRoomCode(6);
      if (!this.rooms.has(code)) {
        this.rooms.set(
          code,
          new GameRoomCore(code, mode, {}, Date.now(), { arenaId: resolvedArenaId })
        );
        return code;
      }
    }
    throw new Error('Could not allocate room code');
  }

  getRoomInfo(rawCode: string): RoomInfoResponse {
    const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { exists: false, code, playerCount: 0, joinable: false };
    }
    return room.getInfo();
  }

  private detachPrevious(ws: WebSocket, intentional = true): void {
    const prev = this.bindings.get(ws);
    if (!prev) return;
    this.bindings.delete(ws);
    const room = this.rooms.get(prev.code);
    if (!room) return;
    room.handleDisconnect(prev.team, this.wrapSocket(ws), intentional);
    if (room.isEmpty() && room.getPhase() !== 'playing') {
      room.dispose();
      this.rooms.delete(prev.code);
    }
  }

  handleRoomMessage(ws: WebSocket, codeHint: string | null, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.sendError(ws, 'Message JSON invalide.');
      return;
    }

    if (msg.type === 'PING') {
      this.sendRaw(ws, { type: 'PONG', t: msg.t });
      return;
    }

    const socket = this.wrapSocket(ws);

    if (msg.type === 'CREATE_ROOM') {
      this.detachPrevious(ws, true);
      let code = codeHint?.trim().toUpperCase() || '';
      let room = code ? this.rooms.get(code) : undefined;
      const arenaId = typeof msg.arenaId === 'string' ? resolveVersusArenaId(msg.arenaId) : undefined;
      if (!room) {
        code = this.allocateRoom('private', arenaId);
        room = this.rooms.get(code)!;
      }
      const seat = room.createHost(socket, msg.deck, msg.autoReady, null, undefined, arenaId);
      this.bindings.set(ws, { code, team: seat.team });
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      const code = (msg.code || codeHint || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.sendError(ws, `Salon "${code}" introuvable.`);
        return;
      }
      this.detachPrevious(ws, true);
      const result = room.join(socket, msg.deck, msg.sessionToken, msg.autoReady);
      if ('error' in result) {
        this.sendError(ws, result.error);
        return;
      }
      this.bindings.set(ws, { code, team: result.team });
      return;
    }

    if (msg.type === 'RECONNECT') {
      const code = (msg.code || codeHint || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.sendError(ws, `Salon "${code}" expiré.`);
        return;
      }
      const result = room.reconnect(socket, msg.sessionToken);
      if ('error' in result) {
        this.sendError(ws, result.error);
        return;
      }
      this.bindings.set(ws, { code, team: result.team });
      return;
    }

    const binding = this.bindings.get(ws);
    if (!binding) return;
    const room = this.rooms.get(binding.code);
    if (!room) return;

    if (msg.type === 'SET_READY') {
      room.setReady(binding.team, msg.ready);
    } else if (msg.type === 'SET_ARENA') {
      if (typeof msg.arenaId === 'string') {
        room.setArena(binding.team, msg.arenaId);
      }
    } else if (msg.type === 'UPDATE_DECK') {
      room.updateDeck(binding.team, msg.deck);
    } else if (msg.type === 'PLAY_CARD') {
      room.handlePlayCard(binding.team, msg.cardId, msg.x, msg.y);
    } else if (msg.type === 'ACTIVATE_ULTIMATE') {
      room.handleActivateUltimate(binding.team, msg.defId);
    } else if (msg.type === 'REMATCH_VOTE') {
      room.handleRematchVote(binding.team);
    } else if (msg.type === 'FORFEIT') {
      room.handleForfeit(binding.team);
    } else if (msg.type === 'LEAVE_ROOM') {
      this.detachPrevious(ws, true);
    }
  }

  handleRoomClose(ws: WebSocket): void {
    const binding = this.bindings.get(ws);
    if (!binding) return;
    this.bindings.delete(ws);
    const room = this.rooms.get(binding.code);
    if (!room) return;
    room.handleDisconnect(binding.team, this.wrapSocket(ws), false);
    if (room.isEmpty() && room.getPhase() !== 'playing') {
      room.dispose();
      this.rooms.delete(binding.code);
    }
  }

  private broadcastQueueStatus(): void {
    this.queue = this.queue.filter((entry) => entry.ws.readyState === 1);
    const waitingCount = this.queue.length;
    this.queue.forEach((entry, idx) => {
      this.sendRaw(entry.ws, {
        type: 'QUEUE_STATUS',
        position: idx + 1,
        waitingCount,
      });
    });
  }

  private tryPairQueue(): void {
    this.queue = this.queue.filter((entry) => entry.ws.readyState === 1);
    while (this.queue.length >= 2) {
      const p0 = this.queue.shift()!;
      const p1 = this.queue.shift()!;
      const code = this.allocateRoom('quick');
      this.sendRaw(p0.ws, { type: 'MATCH_FOUND', code, team: 0 });
      this.sendRaw(p1.ws, { type: 'MATCH_FOUND', code, team: 1 });
    }
    this.broadcastQueueStatus();
  }

  handleMatchmakingMessage(ws: WebSocket, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'PING') {
      this.sendRaw(ws, { type: 'PONG', t: msg.t });
      return;
    }

    if (msg.type === 'QUEUE_JOIN') {
      if (msg.mode === 'ranked') {
        this.sendError(ws, 'Le mode Classé nécessite le serveur Cloudflare Worker.');
        return;
      }
      if (!this.queue.some((e) => e.ws === ws)) {
        this.queue.push({ ws, deck: msg.deck, joinedAt: Date.now() });
      }
      this.tryPairQueue();
      return;
    }

    if (msg.type === 'QUEUE_LEAVE') {
      this.handleMatchmakingClose(ws);
    }
  }

  handleMatchmakingClose(ws: WebSocket): void {
    const before = this.queue.length;
    this.queue = this.queue.filter((e) => e.ws !== ws);
    if (this.queue.length !== before) {
      this.broadcastQueueStatus();
    }
  }

  getQueueSize(): number {
    this.queue = this.queue.filter((e) => e.ws.readyState === 1);
    return this.queue.length;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  disposeAll(): void {
    clearInterval(this.cleanupTimer);
    for (const room of this.rooms.values()) {
      room.dispose();
    }
    this.rooms.clear();
    this.queue = [];
  }
}
