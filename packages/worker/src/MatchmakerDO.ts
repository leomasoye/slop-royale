import { DurableObject } from 'cloudflare:workers';
import { sanitizeDeck, type ClientMessage, type ServerMessage } from '@slop-royale/shared';
import { allocateRoomCode, type Env } from './env.js';
import {
  getMessageByteLength,
  MAX_WS_MESSAGE_BYTES,
  SocketRateLimiter,
} from './security.js';

interface QueueAttachment {
  queued: boolean;
  deck?: string[];
  joinedAt: number;
  userId?: string | null;
}

export class MatchmakerDO extends DurableObject<Env> {
  private rateLimiter = new SocketRateLimiter();
  private getQueuedEntries(): Array<{ ws: WebSocket; attachment: QueueAttachment }> {
    const entries: Array<{ ws: WebSocket; attachment: QueueAttachment }> = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const att = ws.deserializeAttachment() as QueueAttachment | null;
      if (att?.queued) {
        entries.push({ ws, attachment: att });
      }
    }
    entries.sort((a, b) => a.attachment.joinedAt - b.attachment.joinedAt);
    return entries;
  }

  private broadcastQueueStatus(): void {
    const entries = this.getQueuedEntries();
    const waitingCount = entries.length;
    entries.forEach(({ ws }, index) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const msg: ServerMessage = {
        type: 'QUEUE_STATUS',
        position: index + 1,
        waitingCount,
      };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore
      }
    });
  }

  private async tryPairPlayers(): Promise<void> {
    while (true) {
      const entries = this.getQueuedEntries();
      if (entries.length < 2) break;

      const p0 = entries[0]!;
      const p1 = entries[1]!;

      let code: string;
      try {
        code = await allocateRoomCode(this.env, 'quick');
      } catch {
        break;
      }

      const att0 = p0.ws.deserializeAttachment() as QueueAttachment | null;
      const att1 = p1.ws.deserializeAttachment() as QueueAttachment | null;
      try {
        p0.ws.serializeAttachment({
          queued: false,
          joinedAt: 0,
          userId: att0?.userId ?? null,
        } satisfies QueueAttachment);
      } catch {
        // ignore
      }
      try {
        p1.ws.serializeAttachment({
          queued: false,
          joinedAt: 0,
          userId: att1?.userId ?? null,
        } satisfies QueueAttachment);
      } catch {
        // ignore
      }

      const msg0: ServerMessage = { type: 'MATCH_FOUND', code, team: 0 };
      const msg1: ServerMessage = { type: 'MATCH_FOUND', code, team: 1 };
      try {
        p0.ws.send(JSON.stringify(msg0));
      } catch {
        // ignore
      }
      try {
        p1.ws.send(JSON.stringify(msg1));
      } catch {
        // ignore
      }
    }

    this.broadcastQueueStatus();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/stats') {
      const queueSize = this.getQueuedEntries().length;
      return Response.json({ queueSize });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const userId = request.headers.get('X-Slop-User-Id')?.trim() || null;
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        queued: false,
        joinedAt: 0,
        userId,
      } satisfies QueueAttachment);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (getMessageByteLength(message) > MAX_WS_MESSAGE_BYTES) {
      try {
        ws.close(1009, 'Message too large');
      } catch {
        // ignore
      }
      return;
    }

    if (!this.rateLimiter.allow(ws)) {
      try {
        ws.close(1008, 'Rate limit exceeded');
      } catch {
        // ignore
      }
      return;
    }

    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
      return;
    }

    const msg = parsed as ClientMessage;

    if (msg.type === 'PING') {
      if (ws.readyState === WebSocket.OPEN && typeof msg.t === 'number' && Number.isFinite(msg.t)) {
        const pong: ServerMessage = { type: 'PONG', t: msg.t };
        ws.send(JSON.stringify(pong));
      }
      return;
    }

    const prevAtt = ws.deserializeAttachment() as QueueAttachment | null;
    const existingUserId = prevAtt?.userId ?? null;

    if (msg.type === 'QUEUE_JOIN') {
      const att: QueueAttachment = {
        queued: true,
        deck: sanitizeDeck(Array.isArray(msg.deck) ? msg.deck : undefined),
        joinedAt: Date.now(),
        userId: existingUserId,
      };
      ws.serializeAttachment(att);
      await this.tryPairPlayers();
      return;
    }

    if (msg.type === 'QUEUE_LEAVE') {
      const cleared: QueueAttachment = {
        queued: false,
        joinedAt: 0,
        userId: existingUserId,
      };
      ws.serializeAttachment(cleared);
      this.broadcastQueueStatus();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.serializeAttachment({ queued: false, joinedAt: 0 } satisfies QueueAttachment);
    } catch {
      // ignore
    }
    this.broadcastQueueStatus();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
