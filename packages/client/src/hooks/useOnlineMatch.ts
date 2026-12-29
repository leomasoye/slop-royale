import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  canActivateUltimate,
  canPlayCard,
  toCanonicalPoint,
  toDisplayState,
  type ArenaId,
  type GameState,
  type MatchRewardPayload,
  type QueueMode,
  type RoomMode,
  type RoomPhase,
  type TeamId,
} from '@slop-royale/shared';
import type { ArenaRenderer } from '../game/ArenaRenderer';
import {
  MultiplayerClient,
  checkServerHealth,
  clearStoredSession,
  fetchRoomInfo,
  getStoredSession,
  type ConnectionStatus,
  type StoredSession,
} from '../net/MultiplayerClient';
import { StateInterpolator } from '../net/StateInterpolator';
import { startPveStageApi } from '../net/pveApi';
import type { OnlineAction } from '../ui/LobbyOverlay';
import { extractRoomCode } from '../utils/clipboard';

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

interface UseOnlineMatchOptions {
  screen: 'lobby' | 'arena';
  activeDeckRef: MutableRefObject<string[]>;
  gameStateRef: MutableRefObject<GameState>;
  rendererRef: MutableRefObject<ArenaRenderer | null>;
  onOnlineMatchStart: (displayState: GameState) => void;
  onMatchRewards?: (reward: MatchRewardPayload) => void;
}

export function useOnlineMatch({
  screen,
  activeDeckRef,
  gameStateRef,
  rendererRef,
  onOnlineMatchStart,
  onMatchRewards,
}: UseOnlineMatchOptions) {
  const [serverStatus, setServerStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [serverErrorReason, setServerErrorReason] = useState<string | null>(null);
  const [isBrowserOffline, setIsBrowserOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [queueSize, setQueueSize] = useState(0);
  const [quickQueueSize, setQuickQueueSize] = useState(0);
  const [rankedQueueSize, setRankedQueueSize] = useState(0);
  const [queueWaitingCount, setQueueWaitingCount] = useState(0);
  const [queueSearchWindow, setQueueSearchWindow] = useState<number | null>(null);
  const [queueStartedAt, setQueueStartedAt] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [onlineAction, setOnlineAction] = useState<OnlineAction | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [waitingRoomCode, setWaitingRoomCode] = useState<string | null>(null);
  const [roomMode, setRoomMode] = useState<RoomMode>('private');
  const [roomArenaId, setRoomArenaId] = useState<ArenaId>('royal_courtyard');
  const [roomLevelCap, setRoomLevelCap] = useState<number | null>(null);
  const [roomPhase, setRoomPhase] = useState<RoomPhase>('waiting');
  const [roomPlayerCount, setRoomPlayerCount] = useState(1);
  const [readyTeams, setReadyTeams] = useState<TeamId[]>([]);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [opponentLeftInRoom, setOpponentLeftInRoom] = useState(false);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [opponentDisconnectSec, setOpponentDisconnectSec] = useState<number | null>(null);
  const [rematchVotes, setRematchVotes] = useState<TeamId[]>([]);
  const [opponentConnected, setOpponentConnected] = useState(true);
  const [matchReward, setMatchReward] = useState<MatchRewardPayload | null>(null);
  const [activePveStageId, setActivePveStageId] = useState<string | null>(null);
  const [pveLaunchError, setPveLaunchError] = useState<string | null>(null);
  const [storedSession, setStoredSession] = useState<StoredSession | null>(() =>
    getStoredSession()
  );

  const pendingInviteCodeRef = useRef<string | null>(readInitialRoomCode());
  const [initialJoinCode] = useState<string>(() => pendingInviteCodeRef.current ?? '');
  const interpolatorRef = useRef<StateInterpolator>(new StateInterpolator());
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const localTeamRef = useRef<TeamId>(0);
  const onOnlineMatchStartRef = useRef(onOnlineMatchStart);
  onOnlineMatchStartRef.current = onOnlineMatchStart;
  const onMatchRewardsRef = useRef(onMatchRewards);
  onMatchRewardsRef.current = onMatchRewards;

  const serverStatusRef = useRef(serverStatus);
  serverStatusRef.current = serverStatus;

  const mapServerErrorReason = useCallback(
    (reason?: 'browser_offline' | 'timeout' | 'server_error' | 'unreachable'): string => {
      switch (reason) {
        case 'browser_offline':
          return 'Connexion internet perdue. Le mode hors ligne reste disponible.';
        case 'timeout':
          return 'Le serveur met trop de temps à répondre. Nouvelle tentative en cours…';
        case 'server_error':
        case 'unreachable':
        default:
          return 'Serveur temporairement injoignable. Tes actions en ligne sont suspendues.';
      }
    },
    []
  );

  const applyHealthResult = useCallback(
    (res: Awaited<ReturnType<typeof checkServerHealth>>) => {
      setServerStatus(res.online ? 'online' : 'offline');
      setServerErrorReason(res.online ? null : mapServerErrorReason(res.reason));
      setIsBrowserOffline(
        res.reason === 'browser_offline' ||
          (typeof navigator !== 'undefined' && navigator.onLine === false)
      );
      if (res.lanIps) {
        setLanIps(res.lanIps);
      }
      setQueueSize(res.queueSize ?? 0);
      setQuickQueueSize(res.quickQueueSize ?? 0);
      setRankedQueueSize(res.rankedQueueSize ?? 0);
    },
    [mapServerErrorReason]
  );

  const refreshServerHealth = useCallback(async () => {
    const wasOnline = serverStatusRef.current === 'online';
    if (!wasOnline) {
      setServerStatus('checking');
    }
    const res = await checkServerHealth(4500, wasOnline ? 1 : 1);
    applyHealthResult(res);
  }, [applyHealthResult]);

  useEffect(() => {
    if (screen !== 'lobby') return;
    let active = true;
    const wasOnline = serverStatusRef.current === 'online';
    if (!wasOnline) {
      setServerStatus('checking');
    }
    void checkServerHealth(4500, 1).then((res) => {
      if (!active) return;
      applyHealthResult(res);
    });
    return () => {
      active = false;
    };
  }, [screen, applyHealthResult]);

  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOffline(false);
      if (screen === 'lobby') {
        void refreshServerHealth();
      }
    };
    const handleOffline = () => {
      setIsBrowserOffline(true);
      setServerStatus('offline');
      setServerErrorReason('Connexion internet perdue. Le mode hors ligne reste disponible.');
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && screen === 'lobby') {
        void refreshServerHealth();
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [screen, refreshServerHealth]);

  useEffect(() => {
    if (screen !== 'lobby' || serverStatus !== 'offline' || isBrowserOffline) return;
    const id = window.setInterval(() => {
      void refreshServerHealth();
    }, 15000);
    return () => window.clearInterval(id);
  }, [screen, serverStatus, isBrowserOffline, refreshServerHealth]);

  const ensureMpClient = useCallback((): MultiplayerClient => {
    if (mpClientRef.current) return mpClientRef.current;

    const client = new MultiplayerClient({
      onStatusChange: (status) => {
        setConnectionStatus(status);
      },
      onPingUpdate: (rtt) => {
        setPingMs(rtt);
      },
      onQueueStatus: (_position, waitingCount, _queueMode, searchWindow) => {
        setQueueWaitingCount(waitingCount);
        setQueueSearchWindow(typeof searchWindow === 'number' ? searchWindow : null);
      },
      onMatchFound: (code) => {
        setQueueStartedAt(null);
        setQueueSearchWindow(null);
        setOnlineAction({ kind: 'joining', code });
      },
      onRoomCreated: (
        code,
        team,
        _token,
        modeCreated,
        phaseCreated,
        arenaIdCreated,
        levelCap
      ) => {
        localTeamRef.current = team;
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setQueueSearchWindow(null);
        setActiveRoomCode(code);
        setWaitingRoomCode(code);
        setRoomMode(modeCreated);
        setRoomArenaId(arenaIdCreated);
        setRoomLevelCap(typeof levelCap === 'number' ? levelCap : null);
        setRoomPhase(phaseCreated);
        setRoomPlayerCount(1);
        setReadyTeams([]);
        setCountdownSec(null);
        setOpponentLeftInRoom(false);
        setOpponentDisconnectSec(null);
        setRematchVotes([]);
        setOpponentConnected(true);
        setMatchReward(null);
        setStoredSession(getStoredSession());
      },
      onRoomJoined: (
        code,
        team,
        _token,
        playerCount,
        modeJoined,
        phaseJoined,
        arenaIdJoined,
        levelCap
      ) => {
        localTeamRef.current = team;
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setQueueSearchWindow(null);
        setActiveRoomCode(code);
        setWaitingRoomCode(modeJoined === 'pve' ? null : code);
        setRoomMode(modeJoined);
        setRoomArenaId(arenaIdJoined);
        setRoomLevelCap(typeof levelCap === 'number' ? levelCap : null);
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
        setRoomArenaId(status.arenaId);
        setRoomLevelCap(typeof status.levelCap === 'number' ? status.levelCap : null);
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
        clearRoomQueryParam();
        setOnlineAction(null);
        setOnlineError(null);
        setQueueStartedAt(null);
        setQueueSearchWindow(null);
        setWaitingRoomCode(null);
        setRoomPhase('playing');
        setReadyTeams([]);
        setCountdownSec(null);
        setOpponentLeftInRoom(false);
        setOpponentDisconnectSec(null);
        setRematchVotes([]);
        setOpponentConnected(true);
        setMatchReward(null);
        onOnlineMatchStartRef.current(display);
      },
      onSnapshot: (canonicalState) => {
        const display = toDisplayState(canonicalState, localTeamRef.current);
        interpolatorRef.current.pushSnapshot(display, performance.now());
        gameStateRef.current = display;
      },
      onMatchRewards: (reward) => {
        setMatchReward(reward);
        onMatchRewardsRef.current?.(reward);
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
  }, [gameStateRef, rendererRef, refreshServerHealth]);

  const startQueue = useCallback(
    (queueMode: QueueMode) => {
      setOnlineError(null);
      setMatchReward(null);
      setQueueWaitingCount(1);
      setQueueSearchWindow(queueMode === 'ranked' ? 100 : null);
      setQueueStartedAt(Date.now());
      setOnlineAction({ kind: 'matchmaking', mode: queueMode });
      ensureMpClient().startMatchmaking(activeDeckRef.current, queueMode);
    },
    [activeDeckRef, ensureMpClient]
  );

  const handleStartQuickMatch = useCallback(() => {
    startQueue('quick');
  }, [startQueue]);

  const handleStartRankedMatch = useCallback(() => {
    startQueue('ranked');
  }, [startQueue]);

  const handleStartPveStage = useCallback(
    async (stageId: string) => {
      setPveLaunchError(null);
      setOnlineError(null);
      setOnlineAction({ kind: 'pve' });
      try {
        const res = await startPveStageApi(stageId);
        setActivePveStageId(res.stageId);
        const client = ensureMpClient();
        await client.joinRoom(res.code, activeDeckRef.current, undefined, true);
      } catch (err) {
        setOnlineAction(null);
        setPveLaunchError(
          err instanceof Error
            ? err.message
            : 'Impossible de lancer le niveau PvE.'
        );
      }
    },
    [ensureMpClient, activeDeckRef]
  );

  const handleCreateOnlineRoom = useCallback(
    (arenaId?: ArenaId) => {
      setOnlineError(null);
      setQueueStartedAt(null);
      setOnlineAction({ kind: 'creating' });
      void ensureMpClient().createRoom(activeDeckRef.current, arenaId);
    },
    [activeDeckRef, ensureMpClient]
  );

  const handleSetRoomArena = useCallback((arenaId: ArenaId) => {
    mpClientRef.current?.setArena(arenaId);
  }, []);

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
    [activeDeckRef, ensureMpClient]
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
    setQueueSearchWindow(null);
    setWaitingRoomCode(null);
    setActiveRoomCode(null);
    setRoomLevelCap(null);
    setMatchReward(null);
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

  const leaveOnlineSession = useCallback(
    (isOnlineMode: boolean) => {
      if (isOnlineMode || waitingRoomCode || onlineAction) {
        mpClientRef.current?.leaveRoom();
      }
      setWaitingRoomCode(null);
      setActiveRoomCode(null);
      setOnlineAction(null);
      setOnlineError(null);
      setQueueStartedAt(null);
      setQueueWaitingCount(0);
      setQueueSearchWindow(null);
      setRoomMode('private');
      setRoomArenaId('royal_courtyard');
      setRoomLevelCap(null);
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
      setMatchReward(null);
      setActivePveStageId(null);
      setPveLaunchError(null);
    },
    [waitingRoomCode, onlineAction]
  );

  const updateOnlineDeck = useCallback(
    (deck: string[]) => {
      if (waitingRoomCode) {
        mpClientRef.current?.updateDeck(deck);
      }
    },
    [waitingRoomCode]
  );

  const voteOnlineRematch = useCallback(() => {
    mpClientRef.current?.voteRematch();
  }, []);

  const forfeitOnlineMatch = useCallback(() => {
    mpClientRef.current?.forfeit();
  }, []);

  const playOnlineCard = useCallback(
    (cardId: string, x: number, y: number): boolean => {
      const current = interpolatorRef.current.getLatestState() ?? gameStateRef.current;
      if (!canPlayCard(current, 0, cardId, x, y)) {
        return false;
      }
      const canonical = toCanonicalPoint(localTeamRef.current, x, y);
      mpClientRef.current?.playCard(cardId, canonical.x, canonical.y);
      return true;
    },
    [gameStateRef]
  );

  const activateOnlineUltimate = useCallback(
    (defId: string) => {
      const current = interpolatorRef.current.getLatestState() ?? gameStateRef.current;
      if (!canActivateUltimate(current, 0, defId)) return;
      mpClientRef.current?.activateUltimate(defId);
    },
    [gameStateRef]
  );

  const getOnlineRenderState = useCallback(
    (now: number): GameState => {
      return interpolatorRef.current.getRenderState(now) ?? gameStateRef.current;
    },
    [gameStateRef]
  );

  const clearOnlineError = useCallback(() => {
    setOnlineError(null);
  }, []);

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

  return {
    serverStatus,
    serverErrorReason,
    isBrowserOffline,
    lanIps,
    queueSize,
    quickQueueSize,
    rankedQueueSize,
    queueWaitingCount,
    queueSearchWindow,
    queueStartedAt,
    connectionStatus,
    pingMs,
    onlineAction,
    onlineError,
    waitingRoomCode,
    roomMode,
    roomArenaId,
    roomLevelCap,
    roomPhase,
    roomPlayerCount,
    readyTeams,
    countdownSec,
    opponentLeftInRoom,
    activeRoomCode,
    opponentDisconnectSec,
    rematchVotes,
    opponentConnected,
    matchReward,
    activePveStageId,
    pveLaunchError,
    setPveLaunchError,
    storedSession,
    initialJoinCode,
    localTeamRef,
    refreshServerHealth,
    handleStartQuickMatch,
    handleStartRankedMatch,
    handleStartPveStage,
    handleCreateOnlineRoom,
    handleSetRoomArena,
    handleJoinOnlineRoom,
    handleCancelOnlineAction,
    handleToggleReady,
    handleReconnectStoredSession,
    handleDismissStoredSession,
    clearOnlineError,
    leaveOnlineSession,
    updateOnlineDeck,
    voteOnlineRematch,
    forfeitOnlineMatch,
    playOnlineCard,
    activateOnlineUltimate,
    getOnlineRenderState,
  };
}
