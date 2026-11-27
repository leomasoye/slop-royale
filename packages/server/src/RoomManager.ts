import type { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage, TeamId } from '@slop-royale/shared';
import { GameRoom } from './GameRoom.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;

interface SocketBinding {
  code: string;
  team: TeamId;
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private bindings = new WeakMap<WebSocket, SocketBinding>();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms) {
        if (room.isEmpty() || now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
          room.dispose();
          this.rooms.delete(code);
        }
      }
    }, 60_000);
    this.cleanupTimer.unref();
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]!;
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not allocate room code');
  }

  private sendError(ws: WebSocket, message: string): void {
    if (ws.readyState !== 1) return;
    const msg: ServerMessage = { type: 'ERROR', message };
    ws.send(JSON.stringify(msg));
  }

  private detachPrevious(ws: WebSocket, intentional = true): void {
    const prev = this.bindings.get(ws);
    if (!prev) return;
    this.bindings.delete(ws);
    const room = this.rooms.get(prev.code);
    if (!room) return;
    room.handleDisconnect(prev.team, ws, intentional);
    if (room.isEmpty()) {
      room.dispose();
      this.rooms.delete(prev.code);
    }
  }

  handleMessage(ws: WebSocket, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.sendError(ws, 'Message JSON invalide.');
      return;
    }

    if (msg.type === 'CREATE_ROOM') {
      this.detachPrevious(ws, true);
      const code = this.generateCode();
      const room = new GameRoom(code, ws, msg.deck);
      this.rooms.set(code, room);
      const seat = room.getHostSeat();
      this.bindings.set(ws, { code, team: 0 });
      const created: ServerMessage = {
        type: 'ROOM_CREATED',
        code,
        team: 0,
        sessionToken: seat.sessionToken,
        playerCount: 1,
      };
      ws.send(JSON.stringify(created));
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      const code = msg.code.trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.sendError(ws, `Salon "${code}" introuvable.`);
        return;
      }
      this.detachPrevious(ws, true);
      const result = room.join(ws, msg.deck, msg.sessionToken);
      if ('error' in result) {
        this.sendError(ws, result.error);
        return;
      }
      this.bindings.set(ws, { code, team: result.team });
      return;
    }

    if (msg.type === 'RECONNECT') {
      const code = msg.code.trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.sendError(ws, `Salon "${code}" expiré.`);
        return;
      }
      const result = room.reconnect(ws, msg.sessionToken);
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

    if (msg.type === 'PLAY_CARD') {
      room.handlePlayCard(binding.team, msg.cardId, msg.x, msg.y);
    } else if (msg.type === 'ACTIVATE_ULTIMATE') {
      room.handleActivateUltimate(binding.team, msg.defId);
    } else if (msg.type === 'REMATCH_VOTE') {
      room.handleRematchVote(binding.team);
    } else if (msg.type === 'LEAVE_ROOM') {
      this.detachPrevious(ws, true);
    }
  }

  handleClose(ws: WebSocket): void {
    const binding = this.bindings.get(ws);
    if (!binding) return;
    this.bindings.delete(ws);
    const room = this.rooms.get(binding.code);
    if (!room) return;
    room.handleDisconnect(binding.team, ws, false);
    if (room.isEmpty()) {
      room.dispose();
      this.rooms.delete(binding.code);
    }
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
  }
}
