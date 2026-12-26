import { resolveArenaId, resolveVersusArenaId } from '../arenas/registry.js';
import type { ArenaId } from '../arenas/types.js';
import { sanitizeDeck } from '../deck.js';
import { sanitizeEquippedSkins } from '../skins/registry.js';
import { sanitizeStateForViewer } from '../engine/perspective.js';
import {
  activateUltimate,
  createInitialGameState,
  playCard,
  stepSimulation,
} from '../engine/simulation.js';
import type { GameState, MatchStatus, TeamId } from '../engine/types.js';
import { capCardLevels, capPlayerLevel } from '../progression/ranked.js';
import type {
  RoomInfoResponse,
  RoomMode,
  RoomPhase,
  ServerMessage,
} from '../protocol.js';

export const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;
const TICK_MS = 50; // 20 Hz
const COUNTDOWN_SECONDS = 3;
const WAITING_DISCONNECT_GRACE_SEC = 15;
const PLAYING_DISCONNECT_GRACE_SEC = 30;
const MATCHMAKING_JOIN_TIMEOUT_SEC = 15;

export interface RoomSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readonly isOpen: boolean;
}

export interface SeatProgression {
  ownedCardIds?: ReadonlySet<string> | readonly string[];
  cardLevels?: Record<string, number>;
  playerLevel?: number;
  equippedSkins?: Record<string, string>;
}

export interface SeatSnapshot {
  team: TeamId;
  sessionToken: string;
  userId?: string | null;
  deck: string[];
  cardLevels?: Record<string, number>;
  playerLevel?: number;
  equippedSkins?: Record<string, string>;
  ready: boolean;
  rematchVoted: boolean;
}

export interface GameRoomHooks {
  onSeatStateChange?: (socket: RoomSocket, snapshot: SeatSnapshot) => void;
  onPhaseChange?: (
    phase: RoomPhase,
    finishedState?: GameState | null,
    matchSeq?: number
  ) => void;
  onArenaChange?: (arenaId: ArenaId) => void;
  onActivity?: () => void;
}

interface PlayerSeat {
  team: TeamId;
  sessionToken: string;
  userId: string | null;
  socket: RoomSocket | null;
  deck: string[];
  cardLevels: Record<string, number>;
  playerLevel: number;
  equippedSkins: Record<string, string>;
  ready: boolean;
  connected: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const webCrypto = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
  ).crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

export function generateToken(): string {
  const bytes = getRandomBytes(24);
  let out = '';
  for (const b of bytes) {
    out += b.toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function generateRoomCode(length = 4): string {
  const bytes = getRandomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_CHARS[bytes[i]! % ROOM_CODE_CHARS.length]!;
  }
  return code;
}

export class GameRoomCore {
  readonly code: string;
  readonly mode: RoomMode;
  readonly createdAt: number;
  lastActivityAt: number;

  private phase: RoomPhase = 'waiting';
  private countdownSec: number | null = null;
  private seats: [PlayerSeat | null, PlayerSeat | null] = [null, null];
  private state: GameState | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  private matchmakingJoinTimer: ReturnType<typeof setTimeout> | null = null;
  private rematchVotes = new Set<TeamId>();
  private disposed = false;
  private hooks: GameRoomHooks;
  private normalizeLevels: boolean;
  private arenaId: ArenaId;
  private cardLevelCap: number | null;
  private playerLevelCap: number | null;
  private matchSeq: number;
  private pveStageId: string | null;

  constructor(
    code: string,
    mode: RoomMode = 'private',
    hooks: GameRoomHooks = {},
    createdAt = Date.now(),
    options?: {
      normalizeLevels?: boolean;
      arenaId?: ArenaId;
      cardLevelCap?: number | null;
      playerLevelCap?: number | null;
      matchSeq?: number;
      pveStageId?: string | null;
    }
  ) {
    this.code = code.trim().toUpperCase();
    this.mode = mode;
    this.hooks = hooks;
    this.createdAt = createdAt;
    this.lastActivityAt = createdAt;
    this.normalizeLevels =
      options?.normalizeLevels ?? (mode !== 'ranked' && mode !== 'pve');
    this.arenaId =
      mode === 'pve'
        ? resolveArenaId(options?.arenaId)
        : resolveVersusArenaId(options?.arenaId);
    this.pveStageId =
      typeof options?.pveStageId === 'string' && options.pveStageId.length > 0
        ? options.pveStageId
        : null;
    this.cardLevelCap =
      typeof options?.cardLevelCap === 'number' ? options.cardLevelCap : null;
    this.playerLevelCap =
      typeof options?.playerLevelCap === 'number' ? options.playerLevelCap : null;
    this.matchSeq =
      typeof options?.matchSeq === 'number' && Number.isFinite(options.matchSeq)
        ? Math.max(0, Math.floor(options.matchSeq))
        : 0;
  }

  getMatchSeq(): number {
    return this.matchSeq;
  }

  getCardLevelCap(): number | null {
    return this.cardLevelCap;
  }

  getPlayerLevelCap(): number | null {
    return this.playerLevelCap;
  }

  sendToTeam(team: TeamId, msg: ServerMessage): void {
    this.sendTo(this.seats[team], msg);
  }

  getArenaId(): ArenaId {
    return this.arenaId;
  }

  setArena(team: TeamId, arenaId: unknown): boolean {
    if (team !== 0 || this.mode !== 'private' || this.phase !== 'waiting') {
      return false;
    }
    const nextArenaId = resolveVersusArenaId(arenaId);
    if (nextArenaId === this.arenaId) return true;
    this.touchActivity();
    this.arenaId = nextArenaId;
    this.hooks.onArenaChange?.(nextArenaId);
    this.broadcastStatus();
    return true;
  }

  getPhase(): RoomPhase {
    return this.phase;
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

  getInfo(): RoomInfoResponse {
    const playerCount = this.getPlayerCount();
    const isMatchmakingRoom = this.mode === 'quick' || this.mode === 'ranked';
    const joinable =
      !this.disposed &&
      this.phase === 'waiting' &&
      (isMatchmakingRoom ? playerCount < 2 : Boolean(this.seats[0]) && !this.seats[1]);
    return {
      exists: !this.disposed,
      code: this.code,
      mode: this.mode,
      arenaId: this.arenaId,
      phase: this.phase,
      playerCount,
      joinable,
    };
  }

  findTeamBySocket(socket: RoomSocket): TeamId | null {
    if (this.seats[0]?.socket === socket) return 0;
    if (this.seats[1]?.socket === socket) return 1;
    return null;
  }

  /**
   * Restores a hibernated room's finished state and phase before rehydrating sockets.
   */
  restorePersistedState(
    phase: RoomPhase,
    finishedState?: GameState | null,
    matchSeq?: number
  ): void {
    this.phase = phase === 'playing' || phase === 'countdown' ? 'waiting' : phase;
    if (typeof matchSeq === 'number' && Number.isFinite(matchSeq)) {
      this.matchSeq = Math.max(0, Math.floor(matchSeq));
    }
    if (this.phase === 'finished' && finishedState) {
      this.state = finishedState;
    }
  }

  /**
   * Rehydrates a connected seat after Durable Object hibernation wake-up.
   */
  rehydrateSeat(socket: RoomSocket, snap: SeatSnapshot): void {
    const seat: PlayerSeat = {
      team: snap.team,
      sessionToken: snap.sessionToken,
      userId: typeof snap.userId === 'string' && snap.userId.length > 0 ? snap.userId : null,
      socket,
      deck: sanitizeDeck(snap.deck),
      cardLevels: snap.cardLevels ? { ...snap.cardLevels } : {},
      playerLevel: typeof snap.playerLevel === 'number' ? snap.playerLevel : 1,
      equippedSkins: sanitizeEquippedSkins(snap.equippedSkins),
      ready: snap.ready,
      connected: true,
      disconnectTimer: null,
    };
    this.seats[snap.team] = seat;
    if (snap.rematchVoted) {
      this.rematchVotes.add(snap.team);
    }
    this.lastActivityAt = Date.now();
  }

  getSeatUserId(team: TeamId): string | null {
    return this.seats[team]?.userId ?? null;
  }

  private touchActivity(): void {
    this.lastActivityAt = Date.now();
    this.hooks.onActivity?.();
  }

  private emitSeatState(seat: PlayerSeat): void {
    if (!seat.socket || !seat.connected) return;
    this.hooks.onSeatStateChange?.(seat.socket, {
      team: seat.team,
      sessionToken: seat.sessionToken,
      userId: seat.userId,
      deck: [...seat.deck],
      cardLevels: { ...seat.cardLevels },
      playerLevel: seat.playerLevel,
      equippedSkins: { ...seat.equippedSkins },
      ready: seat.ready,
      rematchVoted: this.rematchVotes.has(seat.team),
    });
  }

  private setPhase(next: RoomPhase): void {
    if (this.phase === next) return;
    this.phase = next;
    this.hooks.onPhaseChange?.(
      next,
      next === 'finished' ? this.state : null,
      this.matchSeq
    );
  }

  private sendTo(seat: PlayerSeat | null, msg: ServerMessage): void {
    if (!seat || !seat.connected || !seat.socket || !seat.socket.isOpen) return;
    seat.socket.send(JSON.stringify(msg));
  }

  sendError(socket: RoomSocket, message: string): void {
    if (!socket.isOpen) return;
    const msg: ServerMessage = { type: 'ERROR', message };
    socket.send(JSON.stringify(msg));
  }

  handlePing(socket: RoomSocket, t: number): void {
    if (!socket.isOpen) return;
    const msg: ServerMessage = { type: 'PONG', t };
    socket.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMessage): void {
    this.sendTo(this.seats[0], msg);
    this.sendTo(this.seats[1], msg);
  }

  private sendStateTo(seat: PlayerSeat | null, type: 'MATCH_START' | 'SNAPSHOT'): void {
    if (!seat || !seat.connected || !seat.socket || !seat.socket.isOpen || !this.state) return;
    this.sendTo(seat, {
      type,
      state: sanitizeStateForViewer(this.state, seat.team),
    });
  }

  private broadcastState(type: 'MATCH_START' | 'SNAPSHOT'): void {
    this.sendStateTo(this.seats[0], type);
    this.sendStateTo(this.seats[1], type);
  }

  private broadcastStatus(): void {
    const connectedTeams: TeamId[] = [];
    const readyTeams: TeamId[] = [];
    if (this.seats[0]?.connected) {
      connectedTeams.push(0);
      if (this.seats[0].ready) readyTeams.push(0);
    }
    if (this.seats[1]?.connected) {
      connectedTeams.push(1);
      if (this.seats[1].ready) readyTeams.push(1);
    }

    this.broadcast({
      type: 'ROOM_STATUS',
      code: this.code,
      mode: this.mode,
      arenaId: this.arenaId,
      phase: this.phase,
      playerCount: this.getPlayerCount(),
      connectedTeams,
      readyTeams,
      countdownSec: this.countdownSec,
      rematchVotes: Array.from(this.rematchVotes),
      levelCap: this.normalizeLevels ? null : this.cardLevelCap,
    });
  }

  createHost(
    socket: RoomSocket,
    deck?: string[],
    autoReady = false,
    userId: string | null = null,
    progression?: SeatProgression,
    arenaId?: ArenaId
  ): PlayerSeat {
    this.touchActivity();
    if (this.mode === 'private' && this.phase === 'waiting' && arenaId !== undefined) {
      const nextArenaId = resolveVersusArenaId(arenaId);
      if (nextArenaId !== this.arenaId) {
        this.arenaId = nextArenaId;
        this.hooks.onArenaChange?.(nextArenaId);
      }
    }
    if (this.seats[0]?.disconnectTimer) {
      clearTimeout(this.seats[0].disconnectTimer);
    }
    const seat: PlayerSeat = {
      team: 0,
      sessionToken: generateToken(),
      userId: typeof userId === 'string' && userId.length > 0 ? userId : null,
      socket,
      deck: sanitizeDeck(deck, progression?.ownedCardIds),
      cardLevels: progression?.cardLevels ? { ...progression.cardLevels } : {},
      playerLevel: typeof progression?.playerLevel === 'number' ? progression.playerLevel : 1,
      equippedSkins: sanitizeEquippedSkins(progression?.equippedSkins),
      ready: Boolean(autoReady),
      connected: true,
      disconnectTimer: null,
    };
    this.seats[0] = seat;
    this.emitSeatState(seat);

    this.sendTo(seat, {
      type: 'ROOM_CREATED',
      code: this.code,
      team: 0,
      sessionToken: seat.sessionToken,
      playerCount: this.getPlayerCount(),
      phase: this.phase,
      mode: this.mode,
      arenaId: this.arenaId,
      levelCap: this.normalizeLevels ? null : this.cardLevelCap,
    });
    this.broadcastStatus();
    return seat;
  }

  join(
    socket: RoomSocket,
    deck?: string[],
    sessionToken?: string,
    autoReady = false,
    userId: string | null = null,
    progression?: SeatProgression
  ): PlayerSeat | { error: string } {
    this.touchActivity();

    if (sessionToken) {
      const existing = this.reconnect(socket, sessionToken);
      if (!('error' in existing)) {
        return existing;
      }
    }

    if (this.phase === 'playing' || this.phase === 'finished') {
      return { error: 'Ce duel a déjà commencé.' };
    }

    let targetTeam: TeamId | null = null;
    if (!this.seats[0]) {
      if (this.mode === 'quick' || this.mode === 'ranked' || this.mode === 'pve') {
        targetTeam = 0;
      } else {
        return { error: `Salon "${this.code}" introuvable ou expiré.` };
      }
    } else if (this.mode === 'pve') {
      return { error: 'Cette instance PvE est réservée à un seul joueur.' };
    } else if (!this.seats[1]) {
      targetTeam = 1;
    } else {
      return { error: 'Ce salon est déjà complet.' };
    }

    const seat: PlayerSeat = {
      team: targetTeam,
      sessionToken: generateToken(),
      userId: typeof userId === 'string' && userId.length > 0 ? userId : null,
      socket,
      deck: sanitizeDeck(deck, progression?.ownedCardIds),
      cardLevels: progression?.cardLevels ? { ...progression.cardLevels } : {},
      playerLevel: typeof progression?.playerLevel === 'number' ? progression.playerLevel : 1,
      equippedSkins: sanitizeEquippedSkins(progression?.equippedSkins),
      ready: Boolean(autoReady),
      connected: true,
      disconnectTimer: null,
    };
    this.seats[targetTeam] = seat;
    this.emitSeatState(seat);

    this.sendTo(seat, {
      type: 'ROOM_JOINED',
      code: this.code,
      team: targetTeam,
      sessionToken: seat.sessionToken,
      playerCount: this.getPlayerCount(),
      phase: this.phase,
      mode: this.mode,
      arenaId: this.arenaId,
      levelCap: this.normalizeLevels ? null : this.cardLevelCap,
    });

    this.broadcastStatus();
    if (this.mode === 'quick' || this.mode === 'ranked') {
      if (this.getPlayerCount() === 1) {
        this.startMatchmakingJoinTimer();
      } else {
        this.stopMatchmakingJoinTimer();
      }
    }
    this.checkStartCountdown();
    return seat;
  }

  reconnect(socket: RoomSocket, sessionToken: string): PlayerSeat | { error: string } {
    this.touchActivity();
    if (
      typeof sessionToken !== 'string' ||
      sessionToken.length === 0 ||
      sessionToken.length > 128
    ) {
      return { error: 'Session de reconnexion invalide ou expirée.' };
    }
    const seat = this.seats.find(
      (s) => s && constantTimeEqual(s.sessionToken, sessionToken)
    );
    if (!seat) {
      return { error: 'Session de reconnexion invalide ou expirée.' };
    }

    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }

    if (seat.socket && seat.socket !== socket && seat.socket.isOpen) {
      try {
        seat.socket.close(4000, 'Replaced by reconnection');
      } catch {
        // ignore
      }
    }

    seat.socket = socket;
    seat.connected = true;
    this.emitSeatState(seat);

    this.sendTo(seat, {
      type: 'ROOM_JOINED',
      code: this.code,
      team: seat.team,
      sessionToken: seat.sessionToken,
      playerCount: this.getPlayerCount(),
      phase: this.phase,
      mode: this.mode,
      arenaId: this.arenaId,
      levelCap: this.normalizeLevels ? null : this.cardLevelCap,
    });

    if (this.state && (this.phase === 'playing' || this.phase === 'finished')) {
      this.sendStateTo(seat, 'MATCH_START');
    }

    const other = this.seats[seat.team === 0 ? 1 : 0];
    this.sendTo(other, { type: 'OPPONENT_RECONNECTED' });
    this.broadcastStatus();
    this.checkStartCountdown();

    return seat;
  }

  setReady(team: TeamId, ready: boolean): void {
    const seat = this.seats[team];
    if (!seat || !seat.connected) return;
    if (this.phase !== 'waiting' && this.phase !== 'countdown') return;

    this.touchActivity();
    seat.ready = Boolean(ready);
    this.emitSeatState(seat);

    if (!seat.ready && this.phase === 'countdown') {
      this.cancelCountdown();
    }

    this.broadcastStatus();
    this.checkStartCountdown();
  }

  updateDeck(team: TeamId, deck: string[], progression?: SeatProgression): void {
    const seat = this.seats[team];
    if (!seat || !seat.connected) return;
    if (this.phase !== 'waiting' && this.phase !== 'finished') return;

    this.touchActivity();
    seat.deck = sanitizeDeck(deck, progression?.ownedCardIds);
    if (progression?.cardLevels) {
      seat.cardLevels = { ...progression.cardLevels };
    }
    if (typeof progression?.playerLevel === 'number') {
      seat.playerLevel = progression.playerLevel;
    }
    if (progression?.equippedSkins) {
      seat.equippedSkins = sanitizeEquippedSkins(progression.equippedSkins);
    }
    this.emitSeatState(seat);
    this.broadcastStatus();
  }

  private checkStartCountdown(): void {
    if (this.disposed || this.phase !== 'waiting') return;
    const s0 = this.seats[0];
    if (this.mode === 'pve') {
      if (s0?.connected && s0.ready) {
        this.startMatch();
      }
      return;
    }
    const s1 = this.seats[1];
    if (!s0 || !s1 || !s0.connected || !s1.connected) return;
    if (!s0.ready || !s1.ready) return;

    this.stopCountdownInterval();
    this.countdownSec = COUNTDOWN_SECONDS;
    this.setPhase('countdown');
    this.broadcastStatus();

    this.countdownInterval = setInterval(() => {
      if (this.disposed || this.phase !== 'countdown') {
        this.stopCountdownInterval();
        return;
      }
      const cur0 = this.seats[0];
      const cur1 = this.seats[1];
      if (!cur0?.connected || !cur1?.connected || !cur0.ready || !cur1.ready) {
        this.cancelCountdown();
        this.broadcastStatus();
        return;
      }

      if (this.countdownSec !== null && this.countdownSec > 1) {
        this.countdownSec -= 1;
        this.broadcastStatus();
      } else {
        this.stopCountdownInterval();
        this.countdownSec = null;
        this.startMatch();
      }
    }, 1000);
  }

  private stopCountdownInterval(): void {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private startMatchmakingJoinTimer(): void {
    this.stopMatchmakingJoinTimer();
    this.matchmakingJoinTimer = setTimeout(() => {
      this.matchmakingJoinTimer = null;
      if (this.disposed || this.phase !== 'waiting' || this.getPlayerCount() >= 2) {
        return;
      }
      const waitingSeat = this.seats[0] ?? this.seats[1];
      if (!waitingSeat) return;
      if (waitingSeat.socket) {
        this.sendError(
          waitingSeat.socket,
          'Ton adversaire n’a pas réussi à rejoindre le salon. Relance une recherche.'
        );
        try {
          waitingSeat.socket.close(4003, 'Opponent join timeout');
        } catch {
          // ignore
        }
      }
      if (waitingSeat.disconnectTimer) {
        clearTimeout(waitingSeat.disconnectTimer);
        waitingSeat.disconnectTimer = null;
      }
      this.seats[waitingSeat.team] = null;
    }, MATCHMAKING_JOIN_TIMEOUT_SEC * 1000);
  }

  private stopMatchmakingJoinTimer(): void {
    if (this.matchmakingJoinTimer) {
      clearTimeout(this.matchmakingJoinTimer);
      this.matchmakingJoinTimer = null;
    }
  }

  private cancelCountdown(): void {
    this.stopCountdownInterval();
    this.countdownSec = null;
    if (this.phase === 'countdown') {
      this.setPhase('waiting');
    }
  }

  private startMatch(): void {
    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (!s0) return;
    if (this.mode !== 'pve' && !s1) return;

    this.matchSeq += 1;
    this.stopCountdownInterval();
    this.stopMatchmakingJoinTimer();
    this.countdownSec = null;
    this.rematchVotes.clear();
    s0.ready = false;
    this.emitSeatState(s0);
    if (s1) {
      s1.ready = false;
      this.emitSeatState(s1);
    }

    const seedBytes = getRandomBytes(4);
    const arenaSeed =
      (((seedBytes[0]! << 24) |
        (seedBytes[1]! << 16) |
        (seedBytes[2]! << 8) |
        seedBytes[3]!) >>>
        0) || 1;

    const cardLevels0 =
      !this.normalizeLevels && this.cardLevelCap !== null
        ? capCardLevels(s0.cardLevels, this.cardLevelCap)
        : s0.cardLevels;
    const cardLevels1 = s1
      ? !this.normalizeLevels && this.cardLevelCap !== null
        ? capCardLevels(s1.cardLevels, this.cardLevelCap)
        : s1.cardLevels
      : {};
    const playerLevel0 =
      !this.normalizeLevels && this.playerLevelCap !== null
        ? capPlayerLevel(s0.playerLevel, this.playerLevelCap)
        : s0.playerLevel;
    const playerLevel1 = s1
      ? !this.normalizeLevels && this.playerLevelCap !== null
        ? capPlayerLevel(s1.playerLevel, this.playerLevelCap)
        : s1.playerLevel
      : 1;

    this.state = createInitialGameState([s0.deck, s1?.deck], {
      arenaId: this.arenaId,
      arenaSeed,
      cardLevels: [cardLevels0, cardLevels1],
      playerLevels: [playerLevel0, playerLevel1],
      equippedSkins: [s0.equippedSkins, s1?.equippedSkins],
      normalizeLevels: this.normalizeLevels,
      pveStageId: this.mode === 'pve' ? (this.pveStageId ?? undefined) : undefined,
    });
    this.setPhase('playing');
    this.broadcastState('MATCH_START');
    this.broadcastStatus();
    this.startTickLoop();
  }

  private startTickLoop(): void {
    this.stopTickLoop();
    let lastTickAt = Date.now();
    this.tickInterval = setInterval(() => {
      if (this.disposed || !this.state) {
        this.stopTickLoop();
        return;
      }

      const now = Date.now();
      const dtSec = Math.max(0.01, Math.min(0.12, (now - lastTickAt) / 1000));
      lastTickAt = now;

      if (this.state.status === 'playing') {
        stepSimulation(this.state, dtSec);
        this.broadcastState('SNAPSHOT');

        if ((this.state.status as MatchStatus) === 'finished') {
          this.stopTickLoop();
          this.setPhase('finished');
          this.broadcastState('SNAPSHOT');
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
    if (this.phase !== 'playing' || !this.state || this.state.status !== 'playing') return;
    if (typeof cardId !== 'string' || !cardId) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.touchActivity();
    playCard(this.state, team, cardId, x, y);
  }

  handleActivateUltimate(team: TeamId, defId: string): void {
    if (this.phase !== 'playing' || !this.state || this.state.status !== 'playing') return;
    if (typeof defId !== 'string' || !defId) return;
    this.touchActivity();
    activateUltimate(this.state, team, defId);
  }

  handleRematchVote(team: TeamId): void {
    if (this.mode === 'ranked' || this.mode === 'pve') return;
    if (this.phase !== 'finished' || !this.state || this.state.status !== 'finished') return;
    const seat = this.seats[team];
    if (!seat || !seat.connected) return;

    this.touchActivity();
    this.rematchVotes.add(team);
    this.emitSeatState(seat);
    this.broadcastStatus();

    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (this.rematchVotes.size === 2 && s0?.connected && s1?.connected) {
      this.startMatch();
    }
  }

  handleForfeit(team: TeamId): void {
    if (this.phase !== 'playing' || !this.state || this.state.status !== 'playing') return;
    const otherTeam: TeamId = team === 0 ? 1 : 0;
    this.touchActivity();
    this.state.status = 'finished';
    this.state.winner = otherTeam;
    this.state.forfeitedBy = team;
    this.stopTickLoop();
    this.setPhase('finished');
    this.sendStateTo(this.seats[0], 'SNAPSHOT');
    this.sendStateTo(this.seats[1], 'SNAPSHOT');
    this.broadcastStatus();
  }

  handleDisconnect(team: TeamId, socket: RoomSocket, intentional = false): void {
    const seat = this.seats[team];
    if (!seat || seat.socket !== socket) return;

    seat.connected = false;
    seat.socket = null;
    this.touchActivity();

    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }

    const otherTeam: TeamId = team === 0 ? 1 : 0;
    const other = this.seats[otherTeam];

    if (this.phase === 'countdown' || this.phase === 'waiting') {
      if (this.phase === 'countdown') {
        this.cancelCountdown();
      }
      seat.ready = false;

      if (intentional) {
        this.seats[team] = null;
        if (!this.seats[0] && !this.seats[1]) {
          this.stopMatchmakingJoinTimer();
        }
        if (other?.connected) {
          this.sendTo(other, { type: 'OPPONENT_DISCONNECTED', graceSeconds: 0 });
          this.broadcastStatus();
        }
        return;
      }

      if (other?.connected) {
        this.sendTo(other, {
          type: 'OPPONENT_DISCONNECTED',
          graceSeconds: WAITING_DISCONNECT_GRACE_SEC,
        });
      }
      this.broadcastStatus();

      seat.disconnectTimer = setTimeout(() => {
        seat.disconnectTimer = null;
        if (this.disposed) return;
        if (!seat.connected && (this.phase === 'waiting' || this.phase === 'countdown')) {
          this.seats[team] = null;
          if (other?.connected) {
            this.sendTo(other, { type: 'OPPONENT_DISCONNECTED', graceSeconds: 0 });
            this.broadcastStatus();
          }
        }
      }, WAITING_DISCONNECT_GRACE_SEC * 1000);
      return;
    }

    if (intentional || this.mode === 'pve' || !this.state || this.state.status !== 'playing') {
      if (this.state && this.state.status === 'playing') {
        this.state.status = 'finished';
        this.state.winner = otherTeam;
        if (intentional) {
          this.state.forfeitedBy = team;
        }
        this.stopTickLoop();
        this.setPhase('finished');
        this.sendStateTo(other, 'SNAPSHOT');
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
      graceSeconds: PLAYING_DISCONNECT_GRACE_SEC,
    });
    this.broadcastStatus();

    seat.disconnectTimer = setTimeout(() => {
      seat.disconnectTimer = null;
      if (this.disposed) return;
      if (!seat.connected && this.state && this.state.status === 'playing') {
        this.state.status = 'finished';
        this.state.winner = otherTeam;
        this.stopTickLoop();
        this.setPhase('finished');
        this.sendStateTo(other, 'SNAPSHOT');
        this.broadcastStatus();
      }
    }, PLAYING_DISCONNECT_GRACE_SEC * 1000);
  }

  dispose(): void {
    this.disposed = true;
    this.stopTickLoop();
    this.stopCountdownInterval();
    this.stopMatchmakingJoinTimer();
    for (const seat of this.seats) {
      if (!seat) continue;
      if (seat.disconnectTimer) {
        clearTimeout(seat.disconnectTimer);
        seat.disconnectTimer = null;
      }
      if (seat.socket && seat.socket.isOpen) {
        try {
          seat.socket.close(1000, 'Room closed');
        } catch {
          // ignore
        }
      }
      seat.socket = null;
      seat.connected = false;
    }
  }
}
