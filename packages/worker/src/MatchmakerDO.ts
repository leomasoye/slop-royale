import { DurableObject } from 'cloudflare:workers';
import {
  RANKED_RECENT_OPPONENT_TTL_MS,
  canPairRankedPlayers,
  getRankedLevelCapForMatch,
  getRankedSearchWindow,
  isValidDeck,
  sanitizeDeck,
  selectRankedArenaForTrophies,
  type ClientMessage,
  type QueueMode,
  type ServerMessage,
} from '@slop-royale/shared';
import { allocateRoomCode, type Env } from './env.js';
import { getPlayerMatchProgression } from './progression/service.js';
import { getPlayerRankedQueueInfo } from './ranked/service.js';
import {
  getMessageByteLength,
  MAX_WS_MESSAGE_BYTES,
  SocketRateLimiter,
} from './security.js';

interface QueueAttachment {
  queued: boolean;
  mode?: QueueMode;
  deck?: string[];
  joinedAt: number;
  lastSeenAt?: number;
  userId?: string | null;
  trophies?: number;
  lastOpponentId?: string | null;
}

const QUEUE_STALE_TIMEOUT_MS = 25_000;

export class MatchmakerDO extends DurableObject<Env> {
  private rateLimiter = new SocketRateLimiter();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS recent_opponents (
          user_id TEXT PRIMARY KEY,
          opponent_id TEXT NOT NULL,
          matched_at INTEGER NOT NULL
        )
      `);
    });
  }

  private getRecentOpponentId(userId: string): string | null {
    try {
      const rows = this.ctx.storage.sql
        .exec<{ opponent_id: string; matched_at: number }>(
          'SELECT opponent_id, matched_at FROM recent_opponents WHERE user_id = ?',
          userId
        )
        .toArray();
      const row = rows[0];
      if (!row) return null;
      if (Date.now() - row.matched_at > RANKED_RECENT_OPPONENT_TTL_MS) return null;
      return row.opponent_id;
    } catch {
      return null;
    }
  }

  private recordRecentPair(u0: string, u1: string, nowMs: number): void {
    try {
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO recent_opponents (user_id, opponent_id, matched_at) VALUES (?, ?, ?)',
        u0,
        u1,
        nowMs
      );
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO recent_opponents (user_id, opponent_id, matched_at) VALUES (?, ?, ?)',
        u1,
        u0,
        nowMs
      );
    } catch {
      // ignore local SQLite errors
    }
  }

  private getQueuedEntries(
    filterMode?: QueueMode
  ): Array<{ ws: WebSocket; attachment: QueueAttachment }> {
    const now = Date.now();
    const entries: Array<{ ws: WebSocket; attachment: QueueAttachment }> = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const att = ws.deserializeAttachment() as QueueAttachment | null;
      if (!att?.queued) continue;
      const lastSeen = att.lastSeenAt ?? att.joinedAt;
      if (now - lastSeen > QUEUE_STALE_TIMEOUT_MS) {
        this.clearQueueAttachment(ws, att.userId ?? null);
        try {
          ws.close(4001, 'Queue heartbeat timeout');
        } catch {
          // ignore
        }
        continue;
      }
      const entryMode: QueueMode = att.mode === 'ranked' ? 'ranked' : 'quick';
      if (filterMode && entryMode !== filterMode) continue;
      entries.push({ ws, attachment: { ...att, mode: entryMode } });
    }
    entries.sort((a, b) => a.attachment.joinedAt - b.attachment.joinedAt);
    return entries;
  }

  private broadcastQueueStatus(): void {
    const now = Date.now();
    const quickEntries = this.getQueuedEntries('quick');
    quickEntries.forEach(({ ws }, index) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const msg: ServerMessage = {
        type: 'QUEUE_STATUS',
        mode: 'quick',
        position: index + 1,
        waitingCount: quickEntries.length,
        searchWindow: null,
      };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore
      }
    });

    const rankedEntries = this.getQueuedEntries('ranked');
    rankedEntries.forEach(({ ws, attachment }, index) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const waitSec = Math.max(0, (now - attachment.joinedAt) / 1000);
      const rawWindow = getRankedSearchWindow(waitSec);
      const msg: ServerMessage = {
        type: 'QUEUE_STATUS',
        mode: 'ranked',
        position: index + 1,
        waitingCount: rankedEntries.length,
        searchWindow: Number.isFinite(rawWindow) ? rawWindow : null,
      };
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore
      }
    });
  }

  private clearQueueAttachment(ws: WebSocket, userId: string | null): void {
    try {
      ws.serializeAttachment({
        queued: false,
        joinedAt: 0,
        userId,
      } satisfies QueueAttachment);
    } catch {
      // ignore
    }
  }

  private async tryPairQuickPlayers(): Promise<void> {
    while (true) {
      const entries = this.getQueuedEntries('quick');
      if (entries.length < 2) break;

      const p0 = entries[0]!;
      const p1 = entries[1]!;

      let code: string;
      try {
        code = await allocateRoomCode(this.env, 'quick', 'royal_courtyard');
      } catch {
        break;
      }

      this.clearQueueAttachment(p0.ws, p0.attachment.userId ?? null);
      this.clearQueueAttachment(p1.ws, p1.attachment.userId ?? null);

      const msg0: ServerMessage = {
        type: 'MATCH_FOUND',
        code,
        team: 0,
        mode: 'quick',
        arenaId: 'royal_courtyard',
      };
      const msg1: ServerMessage = {
        type: 'MATCH_FOUND',
        code,
        team: 1,
        mode: 'quick',
        arenaId: 'royal_courtyard',
      };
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
  }

  private async tryPairRankedPlayers(): Promise<void> {
    const now = Date.now();
    const entries = this.getQueuedEntries('ranked');
    const pairedSockets = new Set<WebSocket>();

    for (let i = 0; i < entries.length; i++) {
      const a = entries[i]!;
      if (pairedSockets.has(a.ws)) continue;
      const aUserId = a.attachment.userId;
      if (!aUserId) continue;

      let bestPartner: { ws: WebSocket; attachment: QueueAttachment } | null = null;
      let bestDiff = Infinity;

      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j]!;
        if (pairedSockets.has(b.ws)) continue;
        const bUserId = b.attachment.userId;
        if (!bUserId) continue;

        const eligible = canPairRankedPlayers(
          {
            userId: aUserId,
            trophies: a.attachment.trophies ?? 0,
            joinedAt: a.attachment.joinedAt,
            lastOpponentId: a.attachment.lastOpponentId ?? null,
          },
          {
            userId: bUserId,
            trophies: b.attachment.trophies ?? 0,
            joinedAt: b.attachment.joinedAt,
            lastOpponentId: b.attachment.lastOpponentId ?? null,
          },
          now
        );
        if (!eligible) continue;

        const diff = Math.abs(
          (a.attachment.trophies ?? 0) - (b.attachment.trophies ?? 0)
        );
        if (diff < bestDiff) {
          bestDiff = diff;
          bestPartner = b;
        }
      }

      if (!bestPartner || !bestPartner.attachment.userId) continue;

      const t0 = a.attachment.trophies ?? 0;
      const t1 = bestPartner.attachment.trophies ?? 0;
      const arenaId = selectRankedArenaForTrophies(t0, t1);
      const { cardLevelCap, playerLevelCap } = getRankedLevelCapForMatch(t0, t1);

      let code: string;
      try {
        code = await allocateRoomCode(this.env, 'ranked', arenaId, {
          cardLevelCap,
          playerLevelCap,
          expectedUserIds: [aUserId, bestPartner.attachment.userId],
        });
      } catch {
        break;
      }

      pairedSockets.add(a.ws);
      pairedSockets.add(bestPartner.ws);
      this.recordRecentPair(aUserId, bestPartner.attachment.userId, now);
      this.clearQueueAttachment(a.ws, aUserId);
      this.clearQueueAttachment(bestPartner.ws, bestPartner.attachment.userId);

      const msg0: ServerMessage = {
        type: 'MATCH_FOUND',
        code,
        team: 0,
        mode: 'ranked',
        arenaId,
      };
      const msg1: ServerMessage = {
        type: 'MATCH_FOUND',
        code,
        team: 1,
        mode: 'ranked',
        arenaId,
      };
      try {
        a.ws.send(JSON.stringify(msg0));
      } catch {
        // ignore
      }
      try {
        bestPartner.ws.send(JSON.stringify(msg1));
      } catch {
        // ignore
      }
    }
  }

  private async tryPairPlayers(): Promise<void> {
    await this.tryPairQuickPlayers();
    await this.tryPairRankedPlayers();
    this.broadcastQueueStatus();

    const remainingRanked = this.getQueuedEntries('ranked');
    const remainingQuick = this.getQueuedEntries('quick');
    if (remainingRanked.length >= 2) {
      await this.ctx.storage.setAlarm(Date.now() + 2000);
    } else if (remainingRanked.length === 1 || remainingQuick.length >= 1) {
      await this.ctx.storage.setAlarm(Date.now() + 5000);
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  async alarm(): Promise<void> {
    await this.tryPairPlayers();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/stats') {
      const quickQueueSize = this.getQueuedEntries('quick').length;
      const rankedQueueSize = this.getQueuedEntries('ranked').length;
      return Response.json({
        queueSize: quickQueueSize + rankedQueueSize,
        quickQueueSize,
        rankedQueueSize,
      });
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

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as { type?: unknown }).type !== 'string'
    ) {
      return;
    }

    const msg = parsed as ClientMessage;

    if (msg.type === 'PING') {
      const prevPingAtt = ws.deserializeAttachment() as QueueAttachment | null;
      if (prevPingAtt?.queued) {
        try {
          ws.serializeAttachment({
            ...prevPingAtt,
            lastSeenAt: Date.now(),
          } satisfies QueueAttachment);
        } catch {
          // ignore
        }
      }
      if (
        ws.readyState === WebSocket.OPEN &&
        typeof msg.t === 'number' &&
        Number.isFinite(msg.t)
      ) {
        const pong: ServerMessage = { type: 'PONG', t: msg.t };
        ws.send(JSON.stringify(pong));
      }
      return;
    }

    const prevAtt = ws.deserializeAttachment() as QueueAttachment | null;
    const existingUserId = prevAtt?.userId ?? null;

    if (msg.type === 'QUEUE_JOIN') {
      const mode: QueueMode = msg.mode === 'ranked' ? 'ranked' : 'quick';

      if (mode === 'ranked') {
        if (!existingUserId) {
          const errMsg: ServerMessage = {
            type: 'ERROR',
            message: 'Un profil actif est requis pour entrer en Partie Classée.',
          };
          ws.send(JSON.stringify(errMsg));
          return;
        }

        const [progression, rankedInfo] = await Promise.all([
          getPlayerMatchProgression(this.env.DB, existingUserId),
          getPlayerRankedQueueInfo(this.env.DB, existingUserId),
        ]);

        const rawDeck = Array.isArray(msg.deck) ? msg.deck : undefined;
        if (!rawDeck || !isValidDeck(rawDeck, progression.ownedCardIds)) {
          const errMsg: ServerMessage = {
            type: 'ERROR',
            message:
              'Ton deck contient une carte invalide ou non débloquée pour la Partie Classée.',
          };
          ws.send(JSON.stringify(errMsg));
          return;
        }

        // Dequeue any previous open ranked socket from the same userId
        for (const other of this.getQueuedEntries('ranked')) {
          if (other.ws !== ws && other.attachment.userId === existingUserId) {
            this.clearQueueAttachment(other.ws, existingUserId);
            try {
              other.ws.close(4002, 'Replaced by newer ranked queue connection');
            } catch {
              // ignore
            }
          }
        }

        const recentOpponentId =
          this.getRecentOpponentId(existingUserId) ?? rankedInfo.lastOpponentId;

        const nowMs = Date.now();
        const att: QueueAttachment = {
          queued: true,
          mode: 'ranked',
          deck: sanitizeDeck(rawDeck, progression.ownedCardIds),
          joinedAt: nowMs,
          lastSeenAt: nowMs,
          userId: existingUserId,
          trophies: rankedInfo.trophies,
          lastOpponentId: recentOpponentId,
        };
        ws.serializeAttachment(att);
        await this.tryPairPlayers();
        return;
      }

      const nowMs = Date.now();
      const att: QueueAttachment = {
        queued: true,
        mode: 'quick',
        deck: sanitizeDeck(Array.isArray(msg.deck) ? msg.deck : undefined),
        joinedAt: nowMs,
        lastSeenAt: nowMs,
        userId: existingUserId,
      };
      ws.serializeAttachment(att);
      await this.tryPairPlayers();
      return;
    }

    if (msg.type === 'QUEUE_LEAVE') {
      this.clearQueueAttachment(ws, existingUserId);
      this.broadcastQueueStatus();
      const remainingRanked = this.getQueuedEntries('ranked');
      const remainingQuick = this.getQueuedEntries('quick');
      if (remainingRanked.length === 0 && remainingQuick.length === 0) {
        await this.ctx.storage.deleteAlarm();
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.clearQueueAttachment(ws, null);
    this.broadcastQueueStatus();
    const remainingRanked = this.getQueuedEntries('ranked');
    const remainingQuick = this.getQueuedEntries('quick');
    if (remainingRanked.length === 0 && remainingQuick.length === 0) {
      await this.ctx.storage.deleteAlarm();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
