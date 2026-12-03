import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BOT_TOWER_MAX_HP,
  TRAINING_TOWER_MAX_HP,
  activateUltimate,
  canActivateUltimate,
  canPlayCard,
  clampToDeployZone,
  createBotState,
  createInitialGameState,
  generateBotDeck,
  generateRandomDeck,
  getCharacterDef,
  getNextCardId,
  playCard,
  stepSimulation,
  stepTrainingBot,
  toCanonicalPoint,
  toDisplayState,
  type ArenaMode,
  type BotDifficulty,
  type BotState,
  type GameState,
  type MatchStatus,
  type PlayerMatchStats,
  type RoomMode,
  type RoomPhase,
  type TeamId,
  type TimeStopState,
} from '@slop-royale/shared';
import { ArenaRenderer } from './game/ArenaRenderer';
import { audioEngine } from './audio/AudioEngine';
import {
  MultiplayerClient,
  checkServerHealth,
  clearStoredSession,
  fetchRoomInfo,
  getStoredSession,
  type ConnectionStatus,
  type StoredSession,
} from './net/MultiplayerClient';
import { StateInterpolator } from './net/StateInterpolator';
import { loadDeckStore, saveDeckStore, type DeckStore } from './storage/deckStorage';
import { AudioToggleButton } from './ui/AudioToggleButton';
import { CashBar } from './ui/CashBar';
import { DeckBar } from './ui/DeckBar';
import { DeckBuilderModal } from './ui/DeckBuilderModal';
import { LobbyOverlay, type OnlineAction } from './ui/LobbyOverlay';
import { MatchEndModal } from './ui/MatchEndModal';
import { MatchPhaseOverlay, useMatchPhaseAlerts } from './ui/MatchPhaseOverlay';
import { OnlineRoomModal } from './ui/OnlineRoomModal';
import { UltimateBar, type UltimateHudItem } from './ui/UltimateBar';
import { extractRoomCode } from './utils/clipboard';

const DIFFICULTY_BADGES: Record<BotDifficulty, { label: string; colorClass: string }> = {
  chill: { label: 'Écuyer', colorClass: 'text-[#0AC8B9]' },
  normal: { label: 'Chevalier', colorClass: 'text-[#0AC8B9]' },
  hard: { label: 'Roi', colorClass: 'text-[#C8AA6E]' },
  god: { label: 'Dieu', colorClass: 'text-[#FACC15]' },
};

function readInitialRoomCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    if (!raw) return null;
    const clean = extractRoomCode(raw);
    return clean.length >= 4 ? clean : null;
  } catch {
    return null;
  }
}

function clearRoomQueryParam(): void {
  if (window.location.search) {
    window.history.replaceState({}, '', window.location.pathname);
  }
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function formatElapsedClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

interface HudSnapshot {
  cash: number;
  hand: string[];
  nextCard: string | null;
  elapsed: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
  cashMultiplier: 1 | 2 | 3;
  timeStop: TimeStopState | null;
  status: MatchStatus;
  winner: TeamId | 'draw' | null;
  myHp: number;
  myMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  ultimates: UltimateHudItem[];
  myStats: PlayerMatchStats;
  enemyStats: PlayerMatchStats;
}

function extractHud(state: GameState): HudSnapshot {
  const player = state.players[0];
  const ultimates: UltimateHudItem[] = [];
  for (const defId of player.deck) {
    const def = getCharacterDef(defId);
    if (!def.ultimate) continue;
    const charge = player.ultimateCharges[defId] ?? 0;
    const myUnits = state.units.filter(
      (u) => u.team === 0 && u.defId === defId && u.hp > 0
    );
    const isOnField = myUnits.length > 0;
    const isActive = myUnits.some(
      (u) =>
        u.ultTimer > 0 ||
        u.ultTagiReady ||
        u.ultSaashaReady ||
        u.ultAntonnReady ||
        u.ultYsoActive
    );
    ultimates.push({
      defId,
      charge,
      maxCharge: def.ultimate.maxCharge,
      isOnField,
      isActive,
      canActivate: canActivateUltimate(state, 0, defId),
    });
  }

  return {
    cash: player.cash,
    hand: [...player.hand],
    nextCard: getNextCardId(player),
    elapsed: state.elapsed,
    timeRemaining: state.timeRemaining,
    isOvertime: state.isOvertime,
    overtimeRemaining: state.overtimeRemaining,
    cashMultiplier: state.cashMultiplier,
    timeStop: state.timeStop ? { ...state.timeStop } : null,
    status: state.status,
    winner: state.winner,
    myHp: state.towers[0].hp,
    myMaxHp: state.towers[0].maxHp,
    enemyHp: state.towers[1].hp,
    enemyMaxHp: state.towers[1].maxHp,
    ultimates,
    myStats: player.stats,
    enemyStats: state.players[1].stats,
  };
}

export default function App() {
  const [screen, setScreen] = useState<'lobby' | 'arena'>('lobby');
  const [mode, setMode] = useState<'solo' | 'training' | 'online'>('solo');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('normal');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [deckStore, setDeckStore] = useState<DeckStore>(() => loadDeckStore());
  const [deckBuilderOpen, setDeckBuilderOpen] = useState(false);

  const [serverStatus, setServerStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [queueSize, setQueueSize] = useState(0);
  const [queueWaitingCount, setQueueWaitingCount] = useState(0);
  const [queueStartedAt, setQueueStartedAt] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [onlineAction, setOnlineAction] = useState<OnlineAction | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [waitingRoomCode, setWaitingRoomCode] = useState<string | null>(null);
  const [roomMode, setRoomMode] = useState<RoomMode>('private');
  const [roomPhase, setRoomPhase] = useState<RoomPhase>('waiting');
  const [roomPlayerCount, setRoomPlayerCount] = useState(1);
  const [readyTeams, setReadyTeams] = useState<TeamId[]>([]);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [opponentLeftInRoom, setOpponentLeftInRoom] = useState(false);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [opponentDisconnectSec, setOpponentDisconnectSec] = useState<number | null>(null);
  const [rematchVotes, setRematchVotes] = useState<TeamId[]>([]);
  const [opponentConnected, setOpponentConnected] = useState(true);
  const [storedSession, setStoredSession] = useState<StoredSession | null>(() =>
    getStoredSession()
  );
  const pendingInviteCodeRef = useRef<string | null>(readInitialRoomCode());
  const [initialJoinCode] = useState<string>(() => pendingInviteCodeRef.current ?? '');

  const activeDeck = deckStore.decks[deckStore.activeIndex]!;
  const activeDeckRef = useRef<string[]>(activeDeck);
  useEffect(() => {
    activeDeckRef.current = activeDeck;
  }, [activeDeck]);

  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const gameStateRef = useRef<GameState>(
    createInitialGameState([activeDeck, generateBotDeck(difficulty, activeDeck)], {
      towerMaxHp: [undefined, BOT_TOWER_MAX_HP[difficulty]],
    })
  );
  const botStateRef = useRef<BotState>(createBotState());
  const interpolatorRef = useRef<StateInterpolator>(new StateInterpolator());
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const modeRef = useRef<'solo' | 'training' | 'online'>(mode);
  const localTeamRef = useRef<TeamId>(0);
  const difficultyRef = useRef<BotDifficulty>(difficulty);
  const selectedCardRef = useRef<string | null>(null);
  const draggingCardRef = useRef<string | null>(null);
  const wasSelectedBeforeDragRef = useRef<boolean>(false);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);

  const [hudState, setHudState] = useState<HudSnapshot>(() =>
    extractHud(gameStateRef.current)
  );
  const [showEndModal, setShowEndModal] = useState(false);
  const [matchKey, setMatchKey] = useState(0);
  const [invalidPulseCardId, setInvalidPulseCardId] = useState<string | null>(null);
  const invalidPulseTimerRef = useRef<number | null>(null);

  // Déverrouillage AudioContext dès la première interaction utilisateur
  useEffect(() => {
    const unlock = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const clearTransientFeedback = useCallback(() => {
    if (invalidPulseTimerRef.current !== null) {
      window.clearTimeout(invalidPulseTimerRef.current);
      invalidPulseTimerRef.current = null;
    }
    setInvalidPulseCardId(null);
  }, []);

  useEffect(() => {
    selectedCardRef.current = selectedCardId;
  }, [selectedCardId]);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (selectedCardId && !hudState.hand.includes(selectedCardId)) {
      setSelectedCardId(null);
    }
  }, [hudState.hand, selectedCardId]);

  const resetSoloMatch = useCallback((targetDifficulty?: BotDifficulty) => {
    const diff = targetDifficulty ?? difficultyRef.current;
    gameStateRef.current = createInitialGameState(
      [activeDeckRef.current, generateBotDeck(diff, activeDeckRef.current)],
      { towerMaxHp: [undefined, BOT_TOWER_MAX_HP[diff]] }
    );
    botStateRef.current = createBotState();
    rendererRef.current?.resetVisuals();
    clearTransientFeedback();
    setShowEndModal(false);
    setSelectedCardId(null);
    draggingCardRef.current = null;
    pointerPosRef.current = null;
    setMatchKey((k) => k + 1);
    setHudState(extractHud(gameStateRef.current));
  }, [clearTransientFeedback]);

  const resetTrainingMatch = useCallback(() => {
    gameStateRef.current = createInitialGameState([activeDeckRef.current, undefined], {
      arenaMode: 'training',
      towerMaxHp: [undefined, TRAINING_TOWER_MAX_HP],
    });
    rendererRef.current?.resetVisuals();
    clearTransientFeedback();
    setShowEndModal(false);
    setSelectedCardId(null);
    draggingCardRef.current = null;
    pointerPosRef.current = null;
    setMatchKey((k) => k + 1);
    setHudState(extractHud(gameStateRef.current));
  }, [clearTransientFeedback]);

  const refreshServerHealth = useCallback(async () => {
    setServerStatus((prev) => (prev === 'online' ? prev : 'checking'));
    const res = await checkServerHealth();
    setServerStatus(res.online ? 'online' : 'offline');
    if (res.lanIps) {
      setLanIps(res.lanIps);
    }
    setQueueSize(res.queueSize ?? 0);
  }, []);

  useEffect(() => {
    if (screen !== 'lobby') return;
    let active = true;
    setServerStatus('checking');
    void checkServerHealth().then((res) => {
      if (!active) return;
      setServerStatus(res.online ? 'online' : 'offline');
      if (res.lanIps) {
        setLanIps(res.lanIps);
      }
      setQueueSize(res.queueSize ?? 0);
    });
    return () => {
      active = false;
    };
  }, [screen]);

  const ensureMpClient = useCallback((): MultiplayerClient => {
    if (mpClientRef.current) return mpClientRef.current;

    const client = new MultiplayerClient({
      onStatusChange: (status) => {
        setConnectionStatus(status);
      },
      onPingUpdate: (rtt) => {
        setPingMs(rtt);
      },
      onQueueStatus: (_position, waitingCount) => {
        setQueueWaitingCount(waitingCount);
      },
      onMatchFound: (code) => {
        setQueueStartedAt(null);
        setOnlineAction({ kind: 'joining', code });
      },
      onRoomCreated: (code, team, _token, modeCreated, phaseCreated) => {
        localTeamRef.current = team;
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setActiveRoomCode(code);
        setWaitingRoomCode(code);
        setRoomMode(modeCreated);
        setRoomPhase(phaseCreated);
        setRoomPlayerCount(1);
        setReadyTeams([]);
        setCountdownSec(null);
        setOpponentLeftInRoom(false);
        setOpponentDisconnectSec(null);
        setRematchVotes([]);
        setOpponentConnected(true);
        setStoredSession(getStoredSession());
      },
      onRoomJoined: (code, team, _token, playerCount, modeJoined, phaseJoined) => {
        localTeamRef.current = team;
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setActiveRoomCode(code);
        setWaitingRoomCode(code);
        setRoomMode(modeJoined);
        setRoomPhase(phaseJoined);
        setRoomPlayerCount(playerCount);
        setReadyTeams([]);
        setCountdownSec(null);
        setOpponentLeftInRoom(false);
        setOpponentDisconnectSec(null);
        setStoredSession(getStoredSession());
        clearRoomQueryParam();
      },
      onRoomStatus: (status) => {
        setRoomMode(status.mode);
        setRoomPhase(status.phase);
        setRoomPlayerCount(status.playerCount);
        setReadyTeams(status.readyTeams);
        setCountdownSec(status.countdownSec);
        setRematchVotes(status.rematchVotes);
        const enemyTeam: TeamId = localTeamRef.current === 0 ? 1 : 0;
        const enemyIsConnected = status.connectedTeams.includes(enemyTeam);
        setOpponentConnected(enemyIsConnected);
        if (status.playerCount === 2 && enemyIsConnected) {
          setOpponentLeftInRoom(false);
        }
      },
      onMatchStart: (canonicalState) => {
        const display = toDisplayState(canonicalState, localTeamRef.current);
        interpolatorRef.current.reset();
        interpolatorRef.current.pushSnapshot(display, performance.now());
        gameStateRef.current = display;
        rendererRef.current?.resetVisuals();
        clearTransientFeedback();
        clearRoomQueryParam();
        setShowEndModal(false);
        setSelectedCardId(null);
        draggingCardRef.current = null;
        pointerPosRef.current = null;
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setWaitingRoomCode(null);
        setRoomPhase('playing');
        setReadyTeams([]);
        setCountdownSec(null);
        setOpponentLeftInRoom(false);
        setOpponentDisconnectSec(null);
        setRematchVotes([]);
        setOpponentConnected(true);
        setMode('online');
        modeRef.current = 'online';
        setScreen('arena');
        setMatchKey((k) => k + 1);
        setHudState(extractHud(display));
      },
      onSnapshot: (canonicalState) => {
        const display = toDisplayState(canonicalState, localTeamRef.current);
        interpolatorRef.current.pushSnapshot(display, performance.now());
        gameStateRef.current = display;
      },
      onOpponentDisconnected: (graceSeconds) => {
        setOpponentDisconnectSec(graceSeconds);
        setOpponentConnected(false);
        if (graceSeconds === 0) {
          setOpponentLeftInRoom(true);
        }
      },
      onOpponentReconnected: () => {
        setOpponentDisconnectSec(null);
        setOpponentConnected(true);
        setOpponentLeftInRoom(false);
      },
      onError: (msg) => {
        setOnlineAction(null);
        setQueueStartedAt(null);
        setOnlineError(msg);
        setStoredSession(getStoredSession());
        void refreshServerHealth();
      },
    });

    mpClientRef.current = client;
    return client;
  }, [refreshServerHealth]);

  const handleStartQuickMatch = useCallback(() => {
    setOnlineError(null);
    setQueueWaitingCount(1);
    setQueueStartedAt(Date.now());
    setOnlineAction({ kind: 'matchmaking' });
    ensureMpClient().startMatchmaking(activeDeckRef.current);
  }, [ensureMpClient]);

  const handleCreateOnlineRoom = useCallback(() => {
    setOnlineError(null);
    setQueueStartedAt(null);
    setOnlineAction({ kind: 'creating' });
    void ensureMpClient().createRoom(activeDeckRef.current);
  }, [ensureMpClient]);

  const handleJoinOnlineRoom = useCallback(
    (code: string) => {
      const clean = extractRoomCode(code);
      if (clean.length < 4) return;
      setOnlineError(null);
      setQueueStartedAt(null);
      setOnlineAction({ kind: 'joining', code: clean });
      const stored = getStoredSession(clean);
      ensureMpClient().joinRoom(clean, activeDeckRef.current, stored?.sessionToken);
    },
    [ensureMpClient]
  );

  const handleCancelOnlineAction = useCallback(() => {
    if (onlineAction?.kind === 'matchmaking') {
      mpClientRef.current?.cancelMatchmaking();
    } else {
      mpClientRef.current?.leaveRoom();
    }
    setOnlineAction(null);
    setOnlineError(null);
    setQueueStartedAt(null);
    setQueueWaitingCount(0);
    setWaitingRoomCode(null);
    setActiveRoomCode(null);
    setStoredSession(null);
    setPingMs(null);
  }, [onlineAction]);

  const handleToggleReady = useCallback((nextReady: boolean) => {
    mpClientRef.current?.setReady(nextReady);
  }, []);

  const handleReconnectStoredSession = useCallback(
    (session: StoredSession) => {
      setOnlineError(null);
      setQueueStartedAt(null);
      setActiveRoomCode(session.code);
      setOnlineAction({ kind: 'reconnecting', code: session.code });
      ensureMpClient().reconnect(session.code, session.sessionToken);
    },
    [ensureMpClient]
  );

  const handleDismissStoredSession = useCallback(() => {
    clearStoredSession();
    setStoredSession(null);
  }, []);

  const exitToMenu = useCallback(() => {
    audioEngine.playUiClick();
    audioEngine.setTimeStop(false);
    clearTransientFeedback();
    if (modeRef.current === 'online' || waitingRoomCode || onlineAction) {
      mpClientRef.current?.leaveRoom();
    }
    setShowEndModal(false);
    setWaitingRoomCode(null);
    setActiveRoomCode(null);
    setOnlineAction(null);
    setOnlineError(null);
    setQueueStartedAt(null);
    setQueueWaitingCount(0);
    setRoomMode('private');
    setRoomPhase('waiting');
    setRoomPlayerCount(1);
    setReadyTeams([]);
    setCountdownSec(null);
    setOpponentLeftInRoom(false);
    setStoredSession(null);
    setConnectionStatus('idle');
    setPingMs(null);
    setOpponentDisconnectSec(null);
    setRematchVotes([]);
    setScreen('lobby');
  }, [waitingRoomCode, onlineAction]);

  // Détection différée d'un lien d'invitation ?room=XXXX (résistant au StrictMode)
  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    if (pendingInviteCodeRef.current) {
      timer = window.setTimeout(() => {
        const code = pendingInviteCodeRef.current;
        if (!active || !code) return;
        pendingInviteCodeRef.current = null;
        void fetchRoomInfo(code)
          .then((info) => {
            if (!active) return;
            if (info.exists && info.joinable) {
              handleJoinOnlineRoom(code);
            } else {
              clearRoomQueryParam();
              setOnlineError(`Le salon "${code}" n’existe plus ou est déjà complet.`);
            }
          })
          .catch(() => {
            if (active) {
              handleJoinOnlineRoom(code);
            }
          });
      }, 0);
    }

    return () => {
      active = false;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      mpClientRef.current?.close();
      mpClientRef.current = null;
    };
  }, [handleJoinOnlineRoom]);

  const triggerInvalidCardFeedback = useCallback((cardId: string, arenaX: number, arenaY: number) => {
    audioEngine.playInvalidDrop();
    rendererRef.current?.triggerInvalidPlacementFeedback(arenaX, arenaY);
    if (invalidPulseTimerRef.current !== null) {
      window.clearTimeout(invalidPulseTimerRef.current);
    }
    setInvalidPulseCardId(cardId);
    invalidPulseTimerRef.current = window.setTimeout(() => {
      invalidPulseTimerRef.current = null;
      setInvalidPulseCardId(null);
    }, 280);
  }, []);

  const tryPlaceCardAtClientPoint = useCallback(
    (cardId: string, clientX: number, clientY: number, isDrag = false) => {
      const renderer = rendererRef.current;
      if (!renderer) return false;
      const arenaPos = renderer.screenToArena(clientX, clientY, { clampEdges: isDrag });
      if (!arenaPos) return false;
      const pos = clampToDeployZone(0, arenaPos.x, arenaPos.y);

      if (modeRef.current === 'online') {
        const current = interpolatorRef.current.getLatestState() ?? gameStateRef.current;
        if (!canPlayCard(current, 0, cardId, pos.x, pos.y)) {
          triggerInvalidCardFeedback(cardId, pos.x, pos.y);
          return false;
        }
        const canonical = toCanonicalPoint(localTeamRef.current, pos.x, pos.y);
        mpClientRef.current?.playCard(cardId, canonical.x, canonical.y);
        setSelectedCardId(null);
        return true;
      }

      const placed = playCard(gameStateRef.current, 0, cardId, pos.x, pos.y);
      if (placed) {
        setSelectedCardId(null);
      } else {
        triggerInvalidCardFeedback(cardId, pos.x, pos.y);
      }
      return placed;
    },
    [triggerInvalidCardFeedback]
  );

  const handleActivateUltimate = useCallback((defId: string) => {
    if (modeRef.current === 'online') {
      const current = interpolatorRef.current.getLatestState() ?? gameStateRef.current;
      if (!canActivateUltimate(current, 0, defId)) return;
      mpClientRef.current?.activateUltimate(defId);
      return;
    }

    if (activateUltimate(gameStateRef.current, 0, defId)) {
      setHudState(extractHud(gameStateRef.current));
    }
  }, []);

  useEffect(() => {
    if (screen !== 'arena' || !arenaContainerRef.current) return;

    const arenaMode: ArenaMode = mode === 'training' ? 'training' : 'standard';
    const renderer = new ArenaRenderer(arenaMode);
    rendererRef.current = renderer;
    let mounted = true;

    void renderer.mount(arenaContainerRef.current);

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let lastStatus: MatchStatus = gameStateRef.current.status;

    const loop = (now: number) => {
      if (!mounted) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      let state: GameState;
      if (modeRef.current === 'online') {
        state = interpolatorRef.current.getRenderState(now) ?? gameStateRef.current;
      } else {
        state = gameStateRef.current;
        if (modeRef.current === 'solo') {
          stepTrainingBot(state, botStateRef.current, dt, difficultyRef.current);
        }
        stepSimulation(state, dt);
      }

      const activeCard = draggingCardRef.current ?? selectedCardRef.current;
      renderer.setPlacementPreview(
        state.status === 'playing' && activeCard !== null,
        activeCard,
        pointerPosRef.current
      );
      renderer.sync(state, dt);

      if (state.status === 'finished' && lastStatus !== 'finished') {
        selectedCardRef.current = null;
        draggingCardRef.current = null;
        setSelectedCardId(null);
      }

      if (now - lastHudSync > 70 || state.status !== lastStatus) {
        lastHudSync = now;
        lastStatus = state.status;
        setHudState(extractHud(state));
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      clearTransientFeedback();
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [screen, mode, clearTransientFeedback]);

  useEffect(() => {
    if (screen !== 'arena') return;

    const handlePointerMove = (e: PointerEvent) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      const isDragging = draggingCardRef.current !== null;
      const dragClientY = isDragging && e.pointerType === 'touch' ? e.clientY - 34 : e.clientY;
      pointerPosRef.current = renderer.screenToArena(e.clientX, dragClientY, {
        clampEdges: isDragging,
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dragCard = draggingCardRef.current;
      if (!dragCard) return;
      draggingCardRef.current = null;
      const dragClientY = e.pointerType === 'touch' ? e.clientY - 34 : e.clientY;
      const placed = tryPlaceCardAtClientPoint(dragCard, e.clientX, dragClientY, true);
      if (!placed && wasSelectedBeforeDragRef.current) {
        const renderer = rendererRef.current;
        const onArena =
          renderer?.screenToArena(e.clientX, dragClientY, { clampEdges: true }) !== null;
        if (!onArena) {
          setSelectedCardId(null);
        }
      }
      wasSelectedBeforeDragRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [screen, tryPlaceCardAtClientPoint]);

  const hasTowerExplosion =
    mode === 'training'
      ? hudState.enemyHp <= 0
      : hudState.myHp <= 0 || hudState.enemyHp <= 0;

  useEffect(() => {
    const active = screen === 'arena' && hudState.status === 'playing';
    const lowTower =
      (mode !== 'training' && hudState.myHp / Math.max(1, hudState.myMaxHp) < 0.3) ||
      hudState.enemyHp / Math.max(1, hudState.enemyMaxHp) < 0.3;
    const intensity: 0 | 1 | 2 =
      hudState.isOvertime || hudState.cashMultiplier === 3
        ? 2
        : hudState.cashMultiplier === 2 || lowTower
          ? 1
          : 0;
    audioEngine.setMatchAmbience(active, intensity);
    return () => {
      audioEngine.setMatchAmbience(false, 0);
    };
  }, [
    screen,
    mode,
    hudState.status,
    hudState.isOvertime,
    hudState.cashMultiplier,
    hudState.myHp,
    hudState.myMaxHp,
    hudState.enemyHp,
    hudState.enemyMaxHp,
  ]);

  useEffect(() => {
    if (hudState.status !== 'finished' || hudState.winner === null) {
      setShowEndModal(false);
      return;
    }

    const delayMs = hasTowerExplosion ? 1750 : 450;
    const timer = window.setTimeout(() => {
      setShowEndModal(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [hudState.status, hudState.winner, hasTowerExplosion]);

  const { announcement, finalCountdown } = useMatchPhaseAlerts({
    active: screen === 'arena' && mode !== 'training' && hudState.status === 'playing',
    matchKey,
    timeRemaining: hudState.timeRemaining,
    isOvertime: hudState.isOvertime,
    overtimeRemaining: hudState.overtimeRemaining,
  });

  if (screen === 'lobby') {
    return (
      <>
        <LobbyOverlay
          difficulty={difficulty}
          onChangeDifficulty={setDifficulty}
          activeDeck={activeDeck}
          activeDeckSlot={deckStore.activeIndex}
          onOpenDeckBuilder={() => {
            audioEngine.playUiClick();
            setDeckBuilderOpen(true);
          }}
          onStartSolo={() => {
            audioEngine.playUiClick();
            setMode('solo');
            modeRef.current = 'solo';
            resetSoloMatch(difficulty);
            setScreen('arena');
          }}
          onStartTraining={() => {
            audioEngine.playUiClick();
            setMode('training');
            modeRef.current = 'training';
            resetTrainingMatch();
            setScreen('arena');
          }}
          onStartQuickMatch={handleStartQuickMatch}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onJoinOnlineRoom={handleJoinOnlineRoom}
          serverStatus={serverStatus}
          queueSize={queueSize}
          queueWaitingCount={queueWaitingCount}
          queueStartedAt={queueStartedAt}
          onRetryServerCheck={() => void refreshServerHealth()}
          onlineAction={onlineAction}
          onCancelOnlineAction={handleCancelOnlineAction}
          onlineError={onlineError}
          onClearOnlineError={() => setOnlineError(null)}
          initialJoinCode={initialJoinCode}
          storedSession={storedSession}
          onReconnectStoredSession={handleReconnectStoredSession}
          onDismissStoredSession={handleDismissStoredSession}
        />
        {waitingRoomCode && (
          <OnlineRoomModal
            roomCode={waitingRoomCode}
            roomMode={roomMode}
            roomPhase={roomPhase}
            playerCount={roomPlayerCount}
            myTeam={localTeamRef.current}
            readyTeams={readyTeams}
            countdownSec={countdownSec}
            pingMs={pingMs}
            activeDeck={activeDeck}
            connectionStatus={connectionStatus}
            error={onlineError}
            lanIps={lanIps}
            opponentLeftNotice={opponentLeftInRoom}
            onToggleReady={handleToggleReady}
            onOpenDeckBuilder={() => setDeckBuilderOpen(true)}
            onCancel={exitToMenu}
            onRetryCreate={handleCreateOnlineRoom}
          />
        )}
        {deckBuilderOpen && (
          <DeckBuilderModal
            decks={deckStore.decks}
            activeIndex={deckStore.activeIndex}
            onSave={(nextDecks, nextActiveIndex) => {
              const nextStore: DeckStore = {
                activeIndex: nextActiveIndex,
                decks: nextDecks,
              };
              setDeckStore(nextStore);
              saveDeckStore(nextStore);
              const nextActiveDeck = nextDecks[nextActiveIndex];
              if (waitingRoomCode && nextActiveDeck) {
                mpClientRef.current?.updateDeck(nextActiveDeck);
              }
              setDeckBuilderOpen(false);
            }}
            onClose={() => setDeckBuilderOpen(false)}
          />
        )}
      </>
    );
  }

  const displayedClock =
    mode === 'training'
      ? formatElapsedClock(hudState.elapsed)
      : hudState.isOvertime
        ? formatClock(hudState.overtimeRemaining)
        : formatClock(hudState.timeRemaining);

  const localTeam = localTeamRef.current;
  const enemyTeam: TeamId = localTeam === 0 ? 1 : 0;
  const myRematchVoted = rematchVotes.includes(localTeam);
  const opponentRematchVoted = rematchVotes.includes(enemyTeam);

  return (
    <div className="relative h-full h-[100dvh] w-full flex flex-col bg-[#060D1A] royal-grain overflow-hidden">
      {/* HUD Supérieur Hextech */}
      <header className="w-full max-w-[460px] mx-auto px-2 sm:px-3 pt-[max(0.25rem,env(safe-area-inset-top))] sm:pt-[max(0.5rem,env(safe-area-inset-top))] pb-0.5 sm:pb-1 flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={exitToMenu}
            className="px-2 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[11px] uppercase text-[#F0E6D2] cursor-pointer"
          >
            ← Menu
          </button>
          <AudioToggleButton compact />
        </div>

        <div
          className={[
            'flex items-center gap-1.5 royal-wood-panel rounded-xl px-2.5 py-1 whitespace-nowrap',
            finalCountdown !== null ? 'royal-clock-urgent' : '',
          ].join(' ')}
        >
          {mode === 'training' ? (
            <span className="font-royal font-bold text-[10px] text-[#FACC15] uppercase">
              Entraînement
            </span>
          ) : hudState.isOvertime ? (
            <span className="px-1.5 py-0.5 rounded royal-crimson-banner font-royal font-black text-[9.5px] text-[#FFE4E6] uppercase animate-pulse">
              Mort Subite
            </span>
          ) : (
            <span className="font-royal font-bold text-[10px] text-[#C8AA6E] uppercase">
              Temps
            </span>
          )}
          <span
            className={[
              'font-royal font-black text-sm tabular-nums',
              mode === 'training'
                ? 'text-[#F0E6D2]'
                : finalCountdown !== null
                  ? 'text-[#FFE4E6]'
                  : hudState.isOvertime
                    ? 'text-[#FB7185]'
                    : hudState.cashMultiplier === 3
                      ? 'text-[#FACC15]'
                      : hudState.cashMultiplier === 2
                        ? 'text-[#0AC8B9]'
                        : 'text-[#F0E6D2]',
            ].join(' ')}
          >
            {displayedClock}
          </span>
          {mode !== 'training' && hudState.cashMultiplier > 1 && (
            <span
              className={[
                'px-1.5 py-0.5 rounded font-royal font-black text-[9.5px] leading-none border',
                hudState.cashMultiplier === 3
                  ? 'bg-[#4C1D95] border-[#FACC15]/85 text-[#FEF9C3]'
                  : 'bg-[#0A323C] border-[#0AC8B9]/80 text-[#CDFAFA]',
              ].join(' ')}
            >
              ×{hudState.cashMultiplier}
            </span>
          )}
        </div>

        {mode === 'online' ? (
          <div
            title={`Salon ${activeRoomCode ?? ''}${pingMs !== null ? ` · ${pingMs} ms` : ''}`}
            className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center gap-1.5 font-royal font-bold text-[10px] uppercase text-[#F0E6D2]"
          >
            <span
              className={[
                'w-2 h-2 rounded-full',
                connectionStatus === 'error'
                  ? 'bg-[#FB7185] shadow-[0_0_6px_#FB7185]'
                  : connectionStatus === 'reconnecting'
                    ? 'bg-[#FACC15] animate-pulse shadow-[0_0_6px_#FACC15]'
                    : pingMs !== null && pingMs > 160
                      ? 'bg-[#FB7185] shadow-[0_0_6px_#FB7185]'
                      : pingMs !== null && pingMs >= 80
                        ? 'bg-[#FACC15] shadow-[0_0_6px_#FACC15]'
                        : 'bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]',
              ].join(' ')}
            />
            <span
              className={[
                'tabular-nums',
                pingMs !== null && pingMs > 160
                  ? 'text-[#FB7185]'
                  : pingMs !== null && pingMs >= 80
                    ? 'text-[#FACC15]'
                    : 'text-[#0AC8B9]',
              ].join(' ')}
            >
              {pingMs !== null ? `${pingMs} ms` : activeRoomCode ?? 'LIVE'}
            </span>
          </div>
        ) : mode === 'training' ? (
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClick();
              resetTrainingMatch();
            }}
            className="px-2.5 py-1 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer"
          >
            Reset
          </button>
        ) : (
          <div className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center font-royal font-bold text-[10px] uppercase">
            <span className={DIFFICULTY_BADGES[difficulty].colorClass}>
              IA · {DIFFICULTY_BADGES[difficulty].label}
            </span>
          </div>
        )}
      </header>

      {/* Bandeau reconnexion / erreur réseau du joueur local */}
      {mode === 'online' && connectionStatus === 'reconnecting' && (
        <div className="w-full max-w-[440px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-stone-bar border-[#FACC15]/70 rounded-lg px-3 py-1 text-center text-xs font-bold text-[#FEF08A]">
            Connexion instable — reconnexion au serveur…
          </div>
        </div>
      )}

      {mode === 'online' && connectionStatus === 'error' && (
        <div className="w-full max-w-[440px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-crimson-banner rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-bold text-[#FFE4E6]">
            <span className="truncate">{onlineError ?? 'Connexion au serveur perdue.'}</span>
            <button
              type="button"
              onClick={exitToMenu}
              className="px-2 py-0.5 rounded bg-[#091428]/80 border border-[#C8AA6E]/60 font-royal text-[10px] uppercase text-[#F0E6D2] shrink-0 cursor-pointer"
            >
              Menu
            </button>
          </div>
        </div>
      )}

      {/* Bandeau déconnexion temporaire de l'adversaire */}
      {mode === 'online' && opponentDisconnectSec !== null && hudState.status === 'playing' && (
        <div className="w-full max-w-[440px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-crimson-banner rounded-lg px-3 py-1 text-center text-xs font-bold text-[#FFE4E6]">
            {opponentDisconnectSec > 0
              ? `Ton ami a perdu la connexion (attente ${opponentDisconnectSec}s)…`
              : 'Ton ami a quitté la partie.'}
          </div>
        </div>
      )}

      {/* Bandeau Vide Statique (Arrêt du temps de Léoy) */}
      {hudState.timeStop && hudState.status === 'playing' && (
        <div className="w-full max-w-[440px] mx-auto px-3 pb-1 shrink-0">
          <div
            className={[
              'rounded-lg px-3 py-1 flex items-center justify-between gap-2 text-xs font-royal font-black uppercase tracking-wider border',
              hudState.timeStop.team === 0
                ? 'bg-[#2E1065]/95 border-[#C084FC] text-[#F3E8FF] shadow-[0_0_14px_rgba(168,85,247,0.45)]'
                : 'royal-crimson-banner border-[#C084FC] text-[#FFE4E6]',
            ].join(' ')}
          >
            <span className="truncate">
              {hudState.timeStop.team === 0
                ? 'Vide Statique · Temps figé'
                : 'Vide Statique adverse · Temps figé'}
            </span>
            <span className="tabular-nums text-[#FEF08A] shrink-0">
              {hudState.timeStop.remaining.toFixed(1)}s
            </span>
          </div>
        </div>
      )}

      {/* Canvas PixiJS de l'arène + Indicateurs de phase */}
      <div className="flex-1 min-h-0 w-full relative">
        <main
          ref={arenaContainerRef}
          onPointerDown={(e) => {
            const cardId = selectedCardRef.current;
            if (!cardId) return;
            tryPlaceCardAtClientPoint(cardId, e.clientX, e.clientY);
          }}
          className="h-full w-full relative cursor-crosshair"
        />
        <MatchPhaseOverlay
          announcement={announcement}
          finalCountdown={finalCountdown}
          isOvertime={hudState.isOvertime}
          isFrozen={hudState.timeStop !== null}
        />
      </div>

      {/* HUD Inférieur : Ultimes + Trésor Bronze + Main 3 cartes & Suivante */}
      <footer className="shrink-0 pt-0.5 sm:pt-1">
        <UltimateBar
          ultimates={hudState.ultimates}
          timeStopActive={hudState.timeStop !== null}
          onActivate={handleActivateUltimate}
        />
        <CashBar
          cash={hudState.cash}
          cashMultiplier={hudState.cashMultiplier}
          isFrozen={hudState.timeStop !== null}
        />
        <DeckBar
          hand={hudState.hand}
          nextCard={hudState.nextCard}
          cash={hudState.cash}
          selectedCardId={selectedCardId}
          invalidPulseCardId={invalidPulseCardId}
          onSelectCard={setSelectedCardId}
          onStartDrag={(cardId, clientX, clientY, pointerType) => {
            wasSelectedBeforeDragRef.current = selectedCardRef.current === cardId;
            draggingCardRef.current = cardId;
            setSelectedCardId(cardId);
            const renderer = rendererRef.current;
            if (renderer) {
              const dragY = pointerType === 'touch' ? clientY - 34 : clientY;
              pointerPosRef.current = renderer.screenToArena(clientX, dragY, { clampEdges: true });
            }
          }}
        />
      </footer>

      {hudState.status === 'finished' && hudState.winner !== null && showEndModal && (
        <MatchEndModal
          winner={hudState.winner}
          myHp={hudState.myHp}
          myMaxHp={hudState.myMaxHp}
          enemyHp={hudState.enemyHp}
          enemyMaxHp={hudState.enemyMaxHp}
          elapsedSec={hudState.elapsed}
          isOvertime={hudState.isOvertime}
          myStats={hudState.myStats}
          enemyStats={hudState.enemyStats}
          isTraining={mode === 'training'}
          isOnline={mode === 'online'}
          myRematchVoted={myRematchVoted}
          opponentRematchVoted={opponentRematchVoted}
          opponentConnected={opponentConnected}
          onRematch={() => {
            if (mode === 'online') {
              mpClientRef.current?.voteRematch();
            } else if (mode === 'training') {
              resetTrainingMatch();
            } else {
              resetSoloMatch();
            }
          }}
          onMenu={exitToMenu}
        />
      )}
    </div>
  );
}
