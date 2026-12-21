import { DurableObject } from 'cloudflare:workers';
import {
  GameRoomCore,
  ROOM_IDLE_TTL_MS,
  STARTER_CARD_IDS,
  resolveArenaId,
  resolveVersusArenaId,
  type ArenaId,
  type ClientMessage,
  type GameState,
  type MatchRewardPayload,
  type RoomMode,
  type RoomPhase,
  type RoomSocket,
  type SeatProgression,
  type SeatSnapshot,
  type ServerMessage,
  type TeamId,
} from '@slop-royale/shared';
import type { Env } from './env.js';
import {
  finalizeMatch,
  getPlayerMatchProgression,
} from './progression/service.js';
import { finalizePveStage } from './pve/service.js';
import {
  getMessageByteLength,
  MAX_WS_MESSAGE_BYTES,
  SocketRateLimiter,
} from './security.js';

type RoomMetaRow = {
  [key: string]: SqlStorageValue;
  code: string;
  mode: RoomMode;
  arena_id: string | null;
  phase: RoomPhase;
  created_at: number;
  finished_state: string | null;
  card_level_cap: number | null;
  player_level_cap: number | null;
  expected_users_json: string | null;
  match_seq: number | null;
  pve_stage_id: string | null;
};

type RoomAttachment = SeatSnapshot | { pendingUserId?: string | null };

function normalizeRoomMode(mode: unknown): RoomMode {
  if (mode === 'quick' || mode === 'ranked' || mode === 'pve') {
    return mode;
  }
  return 'private';
}

export class GameRoomDO extends DurableObject<Env> {
  private room: GameRoomCore | null = null;
  private socketAdapters = new WeakMap<WebSocket, RoomSocket>();
  private rawSockets = new WeakMap<RoomSocket, WebSocket>();
  private socketUserIds = new WeakMap<WebSocket, string | null>();
  private rateLimiter = new SocketRateLimiter();
  private cardLevelCap: number | null = null;
  private playerLevelCap: number | null = null;
  private expectedUserIds: string[] | null = null;
  private pveStageId: string | null = null;
  private pveDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingFinalization: Promise<void> | null = null;
  private lastRewards: [MatchRewardPayload | null, MatchRewardPayload | null] = [
    null,
    null,
  ];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    void this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          code TEXT NOT NULL,
          mode TEXT NOT NULL,
          arena_id TEXT NOT NULL DEFAULT 'royal_courtyard',
          phase TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          finished_state TEXT,
          card_level_cap INTEGER,
          player_level_cap INTEGER,
          expected_users_json TEXT,
          match_seq INTEGER NOT NULL DEFAULT 0,
          pve_stage_id TEXT
        )
      `);
      for (const alterSql of [
        "ALTER TABLE room_meta ADD COLUMN arena_id TEXT NOT NULL DEFAULT 'royal_courtyard'",
        'ALTER TABLE room_meta ADD COLUMN card_level_cap INTEGER',
        'ALTER TABLE room_meta ADD COLUMN player_level_cap INTEGER',
        'ALTER TABLE room_meta ADD COLUMN expected_users_json TEXT',
        'ALTER TABLE room_meta ADD COLUMN match_seq INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE room_meta ADD COLUMN pve_stage_id TEXT',
      ]) {
        try {
          this.ctx.storage.sql.exec(alterSql);
        } catch {
          // Column already exists
        }
      }

      const rows = this.ctx.storage.sql
        .exec<RoomMetaRow>(
          `SELECT code, mode, arena_id, phase, created_at, finished_state,
                  card_level_cap, player_level_cap, expected_users_json, match_seq, pve_stage_id
           FROM room_meta WHERE id = 1`
        )
        .toArray();

      const meta = rows[0];
      if (!meta) return;

      const sockets = this.ctx.getWebSockets();
      if (sockets.length === 0 && Date.now() - meta.created_at > ROOM_IDLE_TTL_MS) {
        this.ctx.storage.sql.exec('DELETE FROM room_meta');
        return;
      }

      this.cardLevelCap =
        typeof meta.card_level_cap === 'number' ? meta.card_level_cap : null;
      this.playerLevelCap =
        typeof meta.player_level_cap === 'number' ? meta.player_level_cap : null;
      if (meta.expected_users_json) {
        try {
          const parsedUsers = JSON.parse(meta.expected_users_json) as unknown;
          if (Array.isArray(parsedUsers)) {
            this.expectedUserIds = parsedUsers.filter(
              (u): u is string => typeof u === 'string' && u.length > 0
            );
          }
        } catch {
          this.expectedUserIds = null;
        }
      }

      const mode = normalizeRoomMode(meta.mode);
      this.pveStageId =
        typeof meta.pve_stage_id === 'string' && meta.pve_stage_id.length > 0
          ? meta.pve_stage_id
          : null;
      this.room = this.createRoomCore(
        meta.code,
        mode,
        meta.created_at,
        mode === 'pve'
          ? resolveArenaId(meta.arena_id ?? undefined)
          : resolveVersusArenaId(meta.arena_id ?? undefined),
        this.cardLevelCap,
        this.playerLevelCap,
        typeof meta.match_seq === 'number' ? meta.match_seq : 0,
        this.pveStageId
      );
      let parsedFinished: GameState | null = null;
      if (meta.finished_state) {
        try {
          parsedFinished = JSON.parse(meta.finished_state) as GameState;
        } catch {
          parsedFinished = null;
        }
      }
      this.room.restorePersistedState(
        meta.phase,
        parsedFinished,
        typeof meta.match_seq === 'number' ? meta.match_seq : 0
      );

      for (const ws of sockets) {
        const snap = ws.deserializeAttachment() as RoomAttachment | null;
        if (
          snap &&
          'team' in snap &&
          (snap.team === 0 || snap.team === 1) &&
          typeof snap.sessionToken === 'string'
        ) {
          this.socketUserIds.set(
            ws,
            typeof snap.userId === 'string' && snap.userId.length > 0 ? snap.userId : null
          );
          this.room.rehydrateSeat(this.wrapSocket(ws), snap);
        } else if (snap && 'pendingUserId' in snap) {
          this.socketUserIds.set(
            ws,
            typeof snap.pendingUserId === 'string' && snap.pendingUserId.length > 0
              ? snap.pendingUserId
              : null
          );
        }
      }
    });
  }

  private wrapSocket(ws: WebSocket): RoomSocket {
    const existing = this.socketAdapters.get(ws);
    if (existing) return existing;

    const adapter: RoomSocket = {
      send: (data: string) => {
        try {
          ws.send(data);
        } catch {
          // ignore closed socket send errors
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
        return ws.readyState === WebSocket.OPEN;
      },
    };
    this.socketAdapters.set(ws, adapter);
    this.rawSockets.set(adapter, ws);
    return adapter;
  }

  private createRoomCore(
    code: string,
    mode: RoomMode,
    createdAt: number,
    arenaId?: ArenaId,
    cardLevelCap: number | null = null,
    playerLevelCap: number | null = null,
    matchSeq = 0,
    pveStageId: string | null = null
  ): GameRoomCore {
    return new GameRoomCore(
      code,
      mode,
      {
        onSeatStateChange: (socket, snapshot) => {
          const raw = this.rawSockets.get(socket);
          if (raw) {
            try {
              raw.serializeAttachment(snapshot);
            } catch {
              // ignore if socket is closing
            }
          }
        },
        onPhaseChange: (phase, finishedState, nextMatchSeq) => {
          const serializedState =
            phase === 'finished' && finishedState ? JSON.stringify(finishedState) : null;
          const seq = typeof nextMatchSeq === 'number' ? nextMatchSeq : 0;
          this.ctx.storage.sql.exec(
            'UPDATE room_meta SET phase = ?, finished_state = ?, match_seq = ? WHERE id = 1',
            phase,
            serializedState,
            seq
          );

          if (phase === 'playing') {
            this.lastRewards = [null, null];
          } else if (
            phase === 'finished' &&
            finishedState &&
            finishedState.winner !== null
          ) {
            if (mode === 'ranked' || mode === 'quick') {
              this.trackFinalization(
                this.finalizeCompletedMatch(finishedState, Math.max(1, seq))
              );
            } else if (mode === 'pve') {
              this.trackFinalization(
                this.finalizeCompletedPveMatch(finishedState, Math.max(1, seq))
              );
            }
          }
        },
        onArenaChange: (nextArenaId) => {
          this.ctx.storage.sql.exec(
            'UPDATE room_meta SET arena_id = ? WHERE id = 1',
            nextArenaId
          );
        },
      },
      createdAt,
      {
        arenaId,
        normalizeLevels: mode !== 'ranked' && mode !== 'pve',
        cardLevelCap,
        playerLevelCap,
        matchSeq,
        pveStageId,
      }
    );
  }

  private trackFinalization(task: Promise<void>): void {
    const tracked = task.finally(() => {
      if (this.pendingFinalization === tracked) {
        this.pendingFinalization = null;
      }
    });
    this.pendingFinalization = tracked;
    this.ctx.waitUntil(tracked);
  }

  private async finalizeCompletedPveMatch(
    finishedState: GameState,
    matchSeq: number
  ): Promise<void> {
    const room = this.room;
    if (!room || finishedState.winner === null || !this.pveStageId) return;
    try {
      const result = await finalizePveStage(this.env.DB, {
        roomCode: room.code,
        matchSeq,
        userId: room.getSeatUserId(0),
        stageId: this.pveStageId,
        winner: finishedState.winner,
        finishedState,
      });

      if (!result.alreadyFinalized && result.reward) {
        this.lastRewards[0] = result.reward;
        if (this.room === room) {
          room.sendToTeam(0, { type: 'MATCH_REWARDS', reward: result.reward });
        }
      }
    } catch (err) {
      console.error('[GameRoomDO.finalizeCompletedPveMatch]', err);
    } finally {
      if (this.pveDisposeTimer) {
        clearTimeout(this.pveDisposeTimer);
      }
      this.pveDisposeTimer = setTimeout(() => {
        this.pveDisposeTimer = null;
        if (this.room && this.room.mode === 'pve' && this.room.getPhase() === 'finished') {
          this.room.dispose();
          this.room = null;
          this.ctx.storage.sql.exec('DELETE FROM room_meta');
          void this.ctx.storage.deleteAlarm();
        }
      }, 2000);
    }
  }

  private async finalizeCompletedMatch(
    finishedState: GameState,
    matchSeq: number
  ): Promise<void> {
    const room = this.room;
    if (!room || finishedState.winner === null) return;
    try {
      const result = await finalizeMatch(this.env.DB, {
        roomCode: room.code,
        matchSeq,
        mode: room.mode,
        arenaId: finishedState.arenaId,
        p0UserId: room.getSeatUserId(0),
        p1UserId: room.getSeatUserId(1),
        winner: finishedState.winner,
        forfeitTeam: finishedState.forfeitedBy ?? null,
        durationSec: Math.round(finishedState.elapsed),
        levelCapApplied:
          room.mode === 'ranked' ? this.cardLevelCap : null,
        p0Stats: finishedState.players[0].stats,
        p1Stats: finishedState.players[1].stats,
      });

      if (result.alreadyFinalized) return;

      for (const team of [0, 1] as const) {
        const reward = result.rewards[team];
        if (!reward) continue;
        this.lastRewards[team] = reward;
        if (this.room === room) {
          room.sendToTeam(team, { type: 'MATCH_REWARDS', reward });
        }
      }
    } catch (err) {
      console.error('[GameRoomDO.finalizeCompletedMatch]', err);
    }
  }

  private async resolveSeatProgression(userId: string | null): Promise<SeatProgression> {
    if (!userId) {
      return {
        ownedCardIds: new Set(STARTER_CARD_IDS),
        cardLevels: {},
        playerLevel: 1,
        equippedSkins: {},
      };
    }
    try {
      return await getPlayerMatchProgression(this.env.DB, userId);
    } catch {
      return {
        ownedCardIds: new Set(STARTER_CARD_IDS),
        cardLevels: {},
        playerLevel: 1,
        equippedSkins: {},
      };
    }
  }

  private getSocketUserId(ws: WebSocket): string | null {
    if (this.socketUserIds.has(ws)) {
      return this.socketUserIds.get(ws) ?? null;
    }
    try {
      const att = ws.deserializeAttachment() as RoomAttachment | null;
      if (att && 'pendingUserId' in att && typeof att.pendingUserId === 'string') {
        return att.pendingUserId || null;
      }
      if (att && 'userId' in att && typeof att.userId === 'string') {
        return att.userId || null;
      }
    } catch {
      // ignore
    }
    return null;
  }

  private sendRawError(ws: WebSocket, message: string): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    const msg: ServerMessage = { type: 'ERROR', message };
    ws.send(JSON.stringify(msg));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/init') {
      const body = (await request.json()) as {
        code: string;
        mode?: RoomMode;
        arenaId?: ArenaId;
        cardLevelCap?: number | null;
        playerLevelCap?: number | null;
        expectedUserIds?: string[];
        pveStageId?: string | null;
      };
      const code = body.code.trim().toUpperCase();
      const mode = normalizeRoomMode(body.mode);
      const arenaId =
        mode === 'pve'
          ? resolveArenaId(body.arenaId)
          : resolveVersusArenaId(body.arenaId);
      const cardLevelCap =
        typeof body.cardLevelCap === 'number' ? body.cardLevelCap : null;
      const playerLevelCap =
        typeof body.playerLevelCap === 'number' ? body.playerLevelCap : null;
      const expectedUserIds = Array.isArray(body.expectedUserIds)
        ? body.expectedUserIds.filter(
            (u): u is string => typeof u === 'string' && u.length > 0
          )
        : null;
      const pveStageId =
        typeof body.pveStageId === 'string' && body.pveStageId.length > 0
          ? body.pveStageId
          : null;

      const activeSockets = this.ctx.getWebSockets();
      if (this.room && (!this.room.isEmpty() || activeSockets.length > 0)) {
        return new Response('Room already active', { status: 409 });
      }

      if (this.room) {
        this.room.dispose();
        this.room = null;
      }

      const now = Date.now();
      this.cardLevelCap = cardLevelCap;
      this.playerLevelCap = playerLevelCap;
      this.expectedUserIds =
        expectedUserIds && expectedUserIds.length > 0 ? expectedUserIds : null;
      this.pveStageId = pveStageId;
      this.lastRewards = [null, null];

      this.ctx.storage.sql.exec('DELETE FROM room_meta');
      this.ctx.storage.sql.exec(
        `INSERT INTO room_meta (
          id, code, mode, arena_id, phase, created_at, finished_state,
          card_level_cap, player_level_cap, expected_users_json, match_seq, pve_stage_id
        ) VALUES (1, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, ?)`,
        code,
        mode,
        arenaId,
        'waiting',
        now,
        cardLevelCap,
        playerLevelCap,
        this.expectedUserIds ? JSON.stringify(this.expectedUserIds) : null,
        this.pveStageId
      );

      this.room = this.createRoomCore(
        code,
        mode,
        now,
        arenaId,
        cardLevelCap,
        playerLevelCap,
        0,
        this.pveStageId
      );
      await this.ctx.storage.setAlarm(now + ROOM_IDLE_TTL_MS);
      return Response.json({ ok: true, code, arenaId, mode });
    }

    if (request.method === 'GET' && url.pathname === '/info') {
      const code = url.searchParams.get('code')?.trim().toUpperCase() ?? '';
      if (!this.room) {
        return Response.json({
          exists: false,
          code,
          playerCount: 0,
          joinable: false,
        });
      }
      return Response.json(this.room.getInfo());
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const userId = request.headers.get('X-Slop-User-Id')?.trim() || null;
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      this.socketUserIds.set(server, userId);
      try {
        server.serializeAttachment({ pendingUserId: userId } satisfies RoomAttachment);
      } catch {
        // ignore
      }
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
      this.sendRawError(ws, 'Message JSON invalide.');
      return;
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as { type?: unknown }).type !== 'string'
    ) {
      this.sendRawError(ws, 'Message invalide.');
      return;
    }

    const msg = parsed as ClientMessage;

    if (msg.type === 'PING') {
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

    if (!this.room) {
      if (msg.type === 'RECONNECT' && typeof msg.code === 'string') {
        this.sendRawError(ws, `Salon "${msg.code.trim().toUpperCase()}" expiré.`);
      } else {
        const rawCode =
          'code' in msg && typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        this.sendRawError(ws, `Salon "${rawCode}" introuvable ou expiré.`);
      }
      return;
    }

    const socket = this.wrapSocket(ws);
    const userId = this.getSocketUserId(ws);

    if (msg.type === 'CREATE_ROOM') {
      const deck = Array.isArray(msg.deck) ? msg.deck : undefined;
      const arenaId =
        typeof msg.arenaId === 'string' ? resolveVersusArenaId(msg.arenaId) : undefined;
      const progression = await this.resolveSeatProgression(userId);
      this.room.createHost(
        socket,
        deck,
        Boolean(msg.autoReady),
        userId,
        progression,
        arenaId
      );
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_TTL_MS);
      return;
    }

    if (msg.type === 'JOIN_ROOM') {
      const deck = Array.isArray(msg.deck) ? msg.deck : undefined;
      const sessionToken =
        typeof msg.sessionToken === 'string' ? msg.sessionToken : undefined;

      if ((this.room.mode === 'ranked' || this.room.mode === 'pve') && !sessionToken) {
        if (!userId) {
          this.room.sendError(
            socket,
            'Un profil actif est requis pour rejoindre cette partie.'
          );
          return;
        }
        if (this.expectedUserIds && !this.expectedUserIds.includes(userId)) {
          this.room.sendError(
            socket,
            'Ce salon est réservé au joueur apparié.'
          );
          return;
        }
        const s0User = this.room.getSeatUserId(0);
        const s1User = this.room.getSeatUserId(1);
        if (s0User === userId || s1User === userId) {
          this.room.sendError(
            socket,
            'Tu occupes déjà une place dans ce salon.'
          );
          return;
        }
      }

      const progression = await this.resolveSeatProgression(userId);
      const result = this.room.join(
        socket,
        deck,
        sessionToken,
        Boolean(msg.autoReady),
        userId,
        progression
      );
      if ('error' in result) {
        this.room.sendError(socket, result.error);
        return;
      }
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_TTL_MS);
      return;
    }

    if (msg.type === 'RECONNECT') {
      if (typeof msg.sessionToken !== 'string') {
        this.room.sendError(socket, 'Session de reconnexion invalide.');
        return;
      }
      const result = this.room.reconnect(socket, msg.sessionToken);
      if ('error' in result) {
        this.room.sendError(socket, result.error);
        return;
      }
      if (this.room.getPhase() === 'finished') {
        const reward = this.lastRewards[result.team];
        if (reward) {
          this.room.sendToTeam(result.team, { type: 'MATCH_REWARDS', reward });
        }
      }
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_TTL_MS);
      return;
    }

    const team = this.room.findTeamBySocket(socket);
    if (team === null) return;

    if (msg.type === 'SET_READY') {
      this.room.setReady(team, Boolean(msg.ready));
    } else if (msg.type === 'SET_ARENA') {
      if (typeof msg.arenaId === 'string') {
        this.room.setArena(team, msg.arenaId);
      }
    } else if (msg.type === 'UPDATE_DECK') {
      if (Array.isArray(msg.deck)) {
        const progression = await this.resolveSeatProgression(userId);
        this.room.updateDeck(team, msg.deck, progression);
      }
    } else if (msg.type === 'PLAY_CARD') {
      if (
        typeof msg.cardId === 'string' &&
        typeof msg.x === 'number' &&
        typeof msg.y === 'number'
      ) {
        this.room.handlePlayCard(team, msg.cardId, msg.x, msg.y);
      }
    } else if (msg.type === 'ACTIVATE_ULTIMATE') {
      if (typeof msg.defId === 'string') {
        this.room.handleActivateUltimate(team, msg.defId);
      }
    } else if (msg.type === 'REMATCH_VOTE') {
      this.room.handleRematchVote(team);
    } else if (msg.type === 'FORFEIT') {
      this.room.handleForfeit(team);
    } else if (msg.type === 'LEAVE_ROOM') {
      this.room.handleDisconnect(team, socket, true);
      try {
        ws.serializeAttachment(null);
      } catch {
        // ignore
      }
      await this.cleanupIfEmpty();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleSocketDrop(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleSocketDrop(ws);
  }

  private async handleSocketDrop(ws: WebSocket): Promise<void> {
    if (!this.room) return;
    const socket = this.wrapSocket(ws);
    const team = this.room.findTeamBySocket(socket);
    if (team !== null) {
      this.room.handleDisconnect(team, socket, false);
    }
    try {
      ws.serializeAttachment(null);
    } catch {
      // ignore
    }
    await this.cleanupIfEmpty();
  }

  private async cleanupIfEmpty(): Promise<void> {
    if (!this.room) return;
    if (this.room.isEmpty()) {
      if (this.pendingFinalization) {
        await this.pendingFinalization.catch(() => {});
      }
      if (!this.room || !this.room.isEmpty()) return;
      this.room.dispose();
      this.room = null;
      this.ctx.storage.sql.exec('DELETE FROM room_meta');
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_TTL_MS);
    }
  }

  async alarm(): Promise<void> {
    if (!this.room) {
      this.ctx.storage.sql.exec('DELETE FROM room_meta');
      return;
    }

    const activeSockets = this.ctx.getWebSockets();
    const idleMs = Date.now() - this.room.lastActivityAt;
    if (activeSockets.length === 0 && idleMs >= ROOM_IDLE_TTL_MS) {
      this.room.dispose();
      this.room = null;
      this.ctx.storage.sql.exec('DELETE FROM room_meta');
      return;
    }

    await this.ctx.storage.setAlarm(this.room.lastActivityAt + ROOM_IDLE_TTL_MS);
  }
}
