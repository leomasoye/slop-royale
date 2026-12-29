import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BOT_TOWER_MAX_HP,
  PVE_CHAPTERS,
  PVE_STAGES,
  createInitialGameState,
  generateBotDeck,
  getArenaDef,
  getPveStageDef,
  type ArenaId,
  type BotDifficulty,
  type GameState,
  type MatchStatus,
  type TeamId,
} from '@slop-royale/shared';
import { ArenaRenderer } from './game/ArenaRenderer';
import { audioEngine } from './audio/AudioEngine';
import {
  getGraphicsQuality,
  is3DModeEnabled,
  subscribe3DMode,
  subscribeGraphicsQuality,
  type GraphicsQualityMode,
} from './storage/graphicsStorage';
import { extractHud, type HudSnapshot, type MatchMode } from './hooks/matchTypes';
import { useArenaInput } from './hooks/useArenaInput';
import { useChestOpener } from './hooks/useChestOpener';
import { useLocalMatch } from './hooks/useLocalMatch';
import { useOnlineMatch } from './hooks/useOnlineMatch';
import { useProfile } from './context/ProfileContext';
import { reportSoloQuestApi } from './net/questsApi';
import { AudioToggleButton } from './ui/AudioToggleButton';
import { CashBar } from './ui/CashBar';
import { ChestKeyPrepModal } from './ui/ChestKeyPrepModal';
import { ChestOpeningModal } from './ui/ChestOpeningModal';
import { DeckBar } from './ui/DeckBar';
import { DeckBuilderModal } from './ui/DeckBuilderModal';
import { LoadingScreen } from './ui/LoadingScreen';
import { LobbyOverlay, type LobbyNavState } from './ui/LobbyOverlay';
import { MatchEndModal } from './ui/MatchEndModal';
import { MatchPhaseOverlay, useMatchPhaseAlerts } from './ui/MatchPhaseOverlay';
import { OnlineRoomModal } from './ui/OnlineRoomModal';
import { PveHudBanner } from './ui/PveHudBanner';
import { UltimateBar } from './ui/UltimateBar';

const SHOW_PERF_OVERLAY = false;

const DIFFICULTY_BADGES: Record<BotDifficulty, { label: string; colorClass: string }> = {
  chill: { label: 'Écuyer', colorClass: 'text-[#0AC8B9]' },
  normal: { label: 'Chevalier', colorClass: 'text-[#0AC8B9]' },
  hard: { label: 'Roi', colorClass: 'text-[#C8AA6E]' },
  god: { label: 'Dieu', colorClass: 'text-[#FACC15]' },
};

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

function hasHudChanged(prev: HudSnapshot, next: HudSnapshot): boolean {
  if (
    prev.status !== next.status ||
    prev.winner !== next.winner ||
    prev.cashMultiplier !== next.cashMultiplier ||
    prev.isOvertime !== next.isOvertime ||
    prev.nextCard !== next.nextCard ||
    Math.floor(prev.cash * 10) !== Math.floor(next.cash * 10) ||
    Math.ceil(prev.myHp) !== Math.ceil(next.myHp) ||
    Math.ceil(prev.enemyHp) !== Math.ceil(next.enemyHp) ||
    Math.ceil(prev.timeRemaining) !== Math.ceil(next.timeRemaining) ||
    Math.ceil(prev.overtimeRemaining) !== Math.ceil(next.overtimeRemaining) ||
    Math.floor(prev.elapsed) !== Math.floor(next.elapsed)
  ) {
    return true;
  }
  if (
    Boolean(prev.timeStop) !== Boolean(next.timeStop) ||
    (prev.timeStop &&
      next.timeStop &&
      (prev.timeStop.team !== next.timeStop.team ||
        Math.round(prev.timeStop.remaining * 10) !== Math.round(next.timeStop.remaining * 10)))
  ) {
    return true;
  }
  if (prev.hand.length !== next.hand.length) return true;
  for (let i = 0; i < prev.hand.length; i++) {
    if (prev.hand[i] !== next.hand[i]) return true;
  }
  if (prev.ultimates.length !== next.ultimates.length) return true;
  for (let i = 0; i < prev.ultimates.length; i++) {
    const a = prev.ultimates[i]!;
    const b = next.ultimates[i]!;
    if (
      a.defId !== b.defId ||
      Math.floor(a.charge) !== Math.floor(b.charge) ||
      a.canActivate !== b.canActivate ||
      a.isActive !== b.isActive ||
      a.isOnField !== b.isOnField
    ) {
      return true;
    }
  }
  if (Boolean(prev.pveState) !== Boolean(next.pveState)) return true;
  if (prev.pveState && next.pveState) {
    const a = prev.pveState;
    const b = next.pveState;
    if (
      a.currentWave !== b.currentWave ||
      a.enemiesRemaining !== b.enemiesRemaining ||
      a.bossPhase !== b.bossPhase ||
      a.guardRelicsRemaining !== b.guardRelicsRemaining ||
      a.waveBannerTitle !== b.waveBannerTitle ||
      (a.waveBannerTimer > 0) !== (b.waveBannerTimer > 0) ||
      Math.ceil(a.nextWaveCountdown) !== Math.ceil(b.nextWaveCountdown) ||
      Math.ceil(a.bossHp) !== Math.ceil(b.bossHp) ||
      a.sandworm?.enraged !== b.sandworm?.enraged ||
      a.sandworm?.phase !== b.sandworm?.phase ||
      a.leviathan?.enraged !== b.leviathan?.enraged ||
      a.leviathan?.phase !== b.leviathan?.phase ||
      a.oscureov?.phase !== b.oscureov?.phase
    ) {
      return true;
    }
  }
  return false;
}

export default function App() {
  const [screen, setScreen] = useState<'lobby' | 'arena'>('lobby');
  const [mode, setMode] = useState<MatchMode>('solo');
  const {
    status: profileStatus,
    profile,
    deckStore,
    ownedSkinIds,
    equippedSkins,
    retryBootstrap,
    saveDecks,
    upgradeCard,
    equipSkin,
    refreshProfile,
  } = useProfile();
  const [arenaMounting, setArenaMounting] = useState(false);
  const [deckBuilderOpen, setDeckBuilderOpen] = useState(false);
  const [lobbyNav, setLobbyNav] = useState<LobbyNavState>({
    activeTab: 'battle',
    battleMode: 'online',
    soloSubTab: 'ai',
    pveChapterId: null,
    pveFocusStageId: null,
  });
  const [openedRewardChestIds, setOpenedRewardChestIds] = useState<string[]>([]);
  const [forfeitConfirmOpen, setForfeitConfirmOpen] = useState(false);

  const rewardChestOpener = useChestOpener({
    onChestOpened: (chestId) => {
      setOpenedRewardChestIds((prev) =>
        prev.includes(chestId) ? prev : [...prev, chestId]
      );
    },
  });

  const activeDeck = deckStore.decks[deckStore.activeIndex]!;
  const activeDeckRef = useRef<string[]>(activeDeck);
  useEffect(() => {
    activeDeckRef.current = activeDeck;
  }, [activeDeck]);

  const equippedSkinsRef = useRef<Record<string, string>>(equippedSkins);
  useEffect(() => {
    equippedSkinsRef.current = equippedSkins;
  }, [equippedSkins]);

  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const perfOverlayRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const gameStateRef = useRef<GameState>(
    createInitialGameState([activeDeck, generateBotDeck('normal', activeDeck)], {
      towerMaxHp: [undefined, BOT_TOWER_MAX_HP.normal],
    })
  );
  const modeRef = useRef<MatchMode>(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const [hudState, setHudState] = useState<HudSnapshot>(() =>
    extractHud(gameStateRef.current)
  );
  const [activeArenaId, setActiveArenaId] = useState<ArenaId>('royal_courtyard');
  const [threeDMode, setThreeDMode] = useState<boolean>(() => is3DModeEnabled());
  const [graphicsQuality, setGraphicsQualityState] = useState<GraphicsQualityMode>(() =>
    getGraphicsQuality()
  );
  const [showEndModal, setShowEndModal] = useState(false);

  useEffect(() => {
    return subscribe3DMode((enabled) => {
      setThreeDMode(enabled);
    });
  }, []);

  useEffect(() => {
    return subscribeGraphicsQuality((mode) => {
      setGraphicsQualityState(mode);
    });
  }, []);
  const [matchKey, setMatchKey] = useState(0);
  const reportedSoloMatchKeyRef = useRef<number>(-1);

  // Tentative d'activation immédiate + déverrouillage AudioContext dès la toute première interaction (capture phase)
  useEffect(() => {
    audioEngine.tryAutoStart();
    const unlock = () => audioEngine.unlock();
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'pointerup',
      'touchend',
      'click',
      'keydown',
    ];
    for (const ev of events) {
      window.addEventListener(ev, unlock, { capture: true, passive: true });
    }
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, unlock, { capture: true });
      }
    };
  }, []);

  const clearInputRef = useRef<() => void>(() => {});

  const handleMatchReset = useCallback((nextState: GameState) => {
    clearInputRef.current();
    setShowEndModal(false);
    setActiveArenaId(nextState.arenaId);
    setMatchKey((k) => k + 1);
    setHudState(extractHud(nextState));
  }, []);

  const handleOnlineMatchStart = useCallback((displayState: GameState) => {
    clearInputRef.current();
    setShowEndModal(false);
    setOpenedRewardChestIds([]);
    rewardChestOpener.closeActiveChest();
    rewardChestOpener.closePrep();
    setActiveArenaId(displayState.arenaId);
    setMode('online');
    modeRef.current = 'online';
    setArenaMounting(true);
    setScreen('arena');
    setMatchKey((k) => k + 1);
    setHudState(extractHud(displayState));
  }, []);

  const localMatch = useLocalMatch({
    activeDeckRef,
    equippedSkinsRef,
    gameStateRef,
    rendererRef,
    onMatchReset: handleMatchReset,
  });

  const onlineMatch = useOnlineMatch({
    screen,
    activeDeckRef,
    gameStateRef,
    rendererRef,
    onOnlineMatchStart: handleOnlineMatchStart,
    onMatchRewards: () => {
      void refreshProfile();
    },
  });

  const {
    stepLocalFrame,
    playLocalCard,
    activateLocalUltimate,
  } = localMatch;
  const {
    getOnlineRenderState,
    playOnlineCard,
    activateOnlineUltimate,
    leaveOnlineSession,
  } = onlineMatch;

  const attemptPlaceCard = useCallback(
    (cardId: string, arenaX: number, arenaY: number): boolean => {
      if (modeRef.current === 'online') {
        return playOnlineCard(cardId, arenaX, arenaY);
      }
      return playLocalCard(cardId, arenaX, arenaY);
    },
    [playOnlineCard, playLocalCard]
  );

  const arenaInput = useArenaInput({
    screen,
    hand: hudState.hand,
    equippedSkinsRef,
    rendererRef,
    onAttemptPlaceCard: attemptPlaceCard,
  });

  clearInputRef.current = arenaInput.clearInputState;

  const {
    clearInputState,
    clearTransientFeedback,
    clearSelectionOnFinish,
    syncPreview,
  } = arenaInput;

  const exitToMenu = useCallback(() => {
    audioEngine.playUiClose();
    audioEngine.setTimeStop(false);
    clearInputState();
    const currentPveStageId = gameStateRef.current.pveState?.stageId ?? null;
    if (currentPveStageId) {
      const stageDef = getPveStageDef(currentPveStageId);
      if (stageDef) {
        setLobbyNav((prev) => ({
          ...prev,
          activeTab: 'pve',
          pveChapterId: stageDef.chapterId,
          pveFocusStageId: stageDef.id,
        }));
      }
    } else if (modeRef.current === 'training') {
      setLobbyNav((prev) => ({
        ...prev,
        activeTab: 'battle',
        battleMode: 'ai',
        soloSubTab: 'training',
      }));
    } else if (modeRef.current === 'solo') {
      setLobbyNav((prev) => ({
        ...prev,
        activeTab: 'battle',
        battleMode: 'ai',
        soloSubTab: 'ai',
      }));
    } else if (modeRef.current === 'online') {
      setLobbyNav((prev) => ({
        ...prev,
        activeTab: 'battle',
        battleMode: 'online',
      }));
    }
    const wasOnline = modeRef.current === 'online';
    leaveOnlineSession(wasOnline);
    setForfeitConfirmOpen(false);
    setShowEndModal(false);
    rewardChestOpener.closeActiveChest();
    rewardChestOpener.closePrep();
    setScreen('lobby');
    if (wasOnline) {
      void refreshProfile();
    }
  }, [clearInputState, leaveOnlineSession, refreshProfile]);

  const handleConfirmForfeit = useCallback(() => {
    audioEngine.playUiClose();
    setForfeitConfirmOpen(false);
    if (modeRef.current === 'online') {
      onlineMatch.forfeitOnlineMatch();
      return;
    }
    exitToMenu();
  }, [exitToMenu, onlineMatch]);

  const handleQueueRankedAgain = useCallback(() => {
    audioEngine.setTimeStop(false);
    clearInputState();
    leaveOnlineSession(true);
    setShowEndModal(false);
    rewardChestOpener.closeActiveChest();
    rewardChestOpener.closePrep();
    setScreen('lobby');
    void refreshProfile();
    onlineMatch.handleStartRankedMatch();
  }, [clearInputState, leaveOnlineSession, onlineMatch, refreshProfile]);

  const startTrainingWithProfileLevels = useCallback(() => {
    const cardLevels: Record<string, number> = {};
    if (profile?.cards) {
      for (const c of profile.cards) {
        cardLevels[c.cardId] = c.level;
      }
    }
    localMatch.resetTrainingMatch(cardLevels, profile?.level ?? 1);
  }, [localMatch, profile]);

  useEffect(() => {
    if (onlineMatch.serverStatus === 'online' && profileStatus === 'offline') {
      void retryBootstrap();
    }
  }, [onlineMatch.serverStatus, profileStatus, retryBootstrap]);

  const launchPveStage = useCallback(
    (stageId: string, options?: { offlinePractice?: boolean }) => {
      const stageDef = getPveStageDef(stageId);
      if (stageDef) {
        setLobbyNav((prev) => ({
          ...prev,
          activeTab: 'pve',
          pveChapterId: stageDef.chapterId,
          pveFocusStageId: stageDef.id,
        }));
      }
      if (options?.offlinePractice) {
        const cardLevels: Record<string, number> = {};
        if (profile?.cards) {
          for (const c of profile.cards) {
            cardLevels[c.cardId] = c.level;
          }
        }
        const ok = localMatch.resetLocalPveMatch(
          stageId,
          cardLevels,
          profile?.level ?? 1
        );
        if (ok) {
          audioEngine.playUiConfirm();
          setMode('pve_offline');
          modeRef.current = 'pve_offline';
          setShowEndModal(false);
          rewardChestOpener.closeActiveChest();
          rewardChestOpener.closePrep();
          setArenaMounting(true);
          setScreen('arena');
        }
        return;
      }
      if (onlineMatch.serverStatus !== 'online' || !profile) {
        void onlineMatch.refreshServerHealth();
        if (profileStatus === 'offline') {
          void retryBootstrap();
        }
        onlineMatch.setPveLaunchError(
          'Serveur injoignable. Réessaie dans un instant ou active explicitement le mode hors ligne (pratique sans récompenses).'
        );
        return;
      }
      void onlineMatch.handleStartPveStage(stageId);
    },
    [localMatch, onlineMatch, profile, profileStatus, retryBootstrap]
  );

  const handleLaunchPveStage = useCallback(
    (stageId: string) => {
      const wasOfflinePve = modeRef.current === 'pve_offline';
      audioEngine.setTimeStop(false);
      clearInputState();
      if (modeRef.current === 'online') {
        onlineMatch.leaveOnlineSession(true);
      }
      setShowEndModal(false);
      rewardChestOpener.closeActiveChest();
      rewardChestOpener.closePrep();
      if (onlineMatch.serverStatus === 'online' && profile && !wasOfflinePve) {
        setScreen('lobby');
      }
      launchPveStage(stageId, wasOfflinePve ? { offlinePractice: true } : undefined);
    },
    [clearInputState, launchPveStage, onlineMatch, profile]
  );

  const handleActivateUltimate = useCallback(
    (defId: string) => {
      if (modeRef.current === 'online') {
        activateOnlineUltimate(defId);
        return;
      }
      const updated = activateLocalUltimate(defId);
      if (updated) {
        setHudState(extractHud(updated));
      }
    },
    [activateOnlineUltimate, activateLocalUltimate]
  );

  useEffect(() => {
    if (screen !== 'arena' || !arenaContainerRef.current) return;

    const arenaId: ArenaId = mode === 'training' ? 'training_camp' : activeArenaId;
    const force2D = mode === 'pve_offline' || Boolean(gameStateRef.current.pveState);
    const renderer = new ArenaRenderer(arenaId, {
      force2D,
      initialState: gameStateRef.current,
    });
    rendererRef.current = renderer;
    let mounted = true;
    setArenaMounting(true);

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let lastStatus: MatchStatus = gameStateRef.current.status;
    let lastHudSnapshot: HudSnapshot = extractHud(gameStateRef.current);

    let perfWindowStart = lastTime;
    let perfFrames = 0;
    let perfMaxFrameMs = 0;
    let perfSumStepMs = 0;
    let perfSumSyncMs = 0;
    let perfSumVfxMs = 0;

    const loop = (now: number) => {
      if (!mounted) return;
      const rawFrameMs = Math.max(0, now - lastTime);
      const dt = Math.min(0.05, rawFrameMs / 1000);
      lastTime = now;

      const currentMode = modeRef.current;
      const tStep0 = SHOW_PERF_OVERLAY ? performance.now() : 0;
      const state =
        currentMode === 'online'
          ? getOnlineRenderState(now)
          : stepLocalFrame(currentMode, dt);
      const stepMs = SHOW_PERF_OVERLAY ? performance.now() - tStep0 : 0;

      syncPreview(renderer, state.status === 'playing');
      const tSync0 = SHOW_PERF_OVERLAY ? performance.now() : 0;
      renderer.sync(state, dt);
      const syncMs = SHOW_PERF_OVERLAY ? performance.now() - tSync0 : 0;

      if (SHOW_PERF_OVERLAY) {
        perfFrames += 1;
        if (rawFrameMs > perfMaxFrameMs) perfMaxFrameMs = rawFrameMs;
        perfSumStepMs += stepMs;
        perfSumSyncMs += syncMs;
        perfSumVfxMs += renderer.lastVfxMs;

        const perfElapsed = now - perfWindowStart;
        if (perfElapsed >= 250) {
          if (perfOverlayRef.current) {
            const fps = Math.round((perfFrames * 1000) / perfElapsed);
            const avgFrame = perfElapsed / Math.max(1, perfFrames);
            const avgStep = perfSumStepMs / Math.max(1, perfFrames);
            const avgSync = perfSumSyncMs / Math.max(1, perfFrames);
            const avgVfx = perfSumVfxMs / Math.max(1, perfFrames);
            const modeTag =
              currentMode === 'online'
                ? state.pveState
                  ? 'pve-online'
                  : 'pvp-online'
                : currentMode;
            perfOverlayRef.current.textContent =
              `${fps} FPS · dt ${avgFrame.toFixed(1)}ms (max ${perfMaxFrameMs.toFixed(0)}) · step ${avgStep.toFixed(1)} · sync ${avgSync.toFixed(1)} (vfx ${avgVfx.toFixed(1)}) · U:${state.units.length} P:${state.projectiles.length} · ${modeTag} ${renderer.isUsing3D() ? '3D' : '2D'}`;
          }
          perfWindowStart = now;
          perfFrames = 0;
          perfMaxFrameMs = 0;
          perfSumStepMs = 0;
          perfSumSyncMs = 0;
          perfSumVfxMs = 0;
        }
      }

      if (state.status === 'finished' && lastStatus !== 'finished') {
        clearSelectionOnFinish();
      }

      if (now - lastHudSync > 100 || state.status !== lastStatus) {
        lastHudSync = now;
        const statusChanged = state.status !== lastStatus;
        lastStatus = state.status;
        const nextHud = extractHud(state);
        if (statusChanged || hasHudChanged(lastHudSnapshot, nextHud)) {
          lastHudSnapshot = nextHud;
          setHudState(nextHud);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    void renderer.mount(arenaContainerRef.current).finally(() => {
      if (!mounted) return;
      lastTime = performance.now();
      perfWindowStart = lastTime;
      setArenaMounting(false);
      rafId = requestAnimationFrame(loop);
    });

    return () => {
      mounted = false;
      setArenaMounting(false);
      cancelAnimationFrame(rafId);
      clearTransientFeedback();
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [
    screen,
    mode,
    activeArenaId,
    threeDMode,
    graphicsQuality,
    stepLocalFrame,
    getOnlineRenderState,
    clearTransientFeedback,
    clearSelectionOnFinish,
    syncPreview,
  ]);

  const arenaHasNoTowers = Boolean(getArenaDef(activeArenaId).noTowers);
  const hasTowerExplosion = arenaHasNoTowers
    ? false
    : hudState.pveState
      ? hudState.pveState.kind === 'base_assault'
        ? hudState.myHp <= 0 || hudState.enemyHp <= 0
        : hudState.myHp <= 0
      : mode === 'training'
        ? hudState.enemyHp <= 0
        : hudState.myHp <= 0 || hudState.enemyHp <= 0;

  const sandwormEnraged = Boolean(hudState.pveState?.sandworm?.enraged);
  const krakenEnraged = Boolean(
    hudState.pveState?.kraken && (hudState.pveState?.bossPhase ?? 1) >= 3
  );
  const leviathanEnraged = Boolean(hudState.pveState?.leviathan?.enraged);
  const bossEnraged = sandwormEnraged || krakenEnraged || leviathanEnraged;
  const isBossStage = Boolean(
    hudState.pveState?.sandworm ||
      hudState.pveState?.kraken ||
      hudState.pveState?.leviathan ||
      hudState.pveState?.arebola ||
      hudState.pveState?.oscureov
  );

  // Duck la musique pendant l'ouverture d'un coffre
  useEffect(() => {
    audioEngine.setChestDuck(Boolean(rewardChestOpener.activeChest));
  }, [rewardChestOpener.activeChest]);

  // Précharge les sons de combat et joue le cor d'ouverture à chaque nouveau match
  useEffect(() => {
    if (screen !== 'arena') return;
    audioEngine.preloadBattleAssets(isBossStage);
    audioEngine.playMatchStart();
  }, [screen, matchKey, isBossStage]);

  useEffect(() => {
    const active = screen === 'arena' && hudState.status === 'playing';
    const lowTower =
      !arenaHasNoTowers &&
      ((mode !== 'training' && hudState.myHp / Math.max(1, hudState.myMaxHp) < 0.3) ||
        hudState.enemyHp / Math.max(1, hudState.enemyMaxHp) < 0.3);
    const intensity: 0 | 1 | 2 =
      hudState.isOvertime || hudState.cashMultiplier === 3
        ? 2
        : hudState.cashMultiplier === 2 || lowTower || bossEnraged
          ? 1
          : 0;
    audioEngine.setMatchAmbience(active, intensity);
    if (screen === 'lobby') {
      audioEngine.setMusicContext({ mode: 'lobby' });
    } else if (hudState.status === 'finished') {
      audioEngine.setMusicContext({ mode: 'silent' });
    } else if (active) {
      audioEngine.setMusicContext({
        mode: isBossStage ? 'boss' : 'battle',
        arenaId: activeArenaId,
        intensity,
      });
    }
    return () => {
      audioEngine.setMatchAmbience(false, 0);
    };
  }, [
    screen,
    mode,
    activeArenaId,
    arenaHasNoTowers,
    bossEnraged,
    isBossStage,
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
    setForfeitConfirmOpen(false);

    const delayMs = hasTowerExplosion ? 1750 : 450;
    const timer = window.setTimeout(() => {
      setShowEndModal(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [hudState.status, hudState.winner, hasTowerExplosion]);

  useEffect(() => {
    if (
      mode !== 'solo' ||
      hudState.status !== 'finished' ||
      hudState.winner === null ||
      !profile ||
      reportedSoloMatchKeyRef.current === matchKey
    ) {
      return;
    }
    const durationSec = Math.round(gameStateRef.current.elapsed);
    if (durationSec < 10) return;

    reportedSoloMatchKeyRef.current = matchKey;
    const outcome =
      hudState.winner === 0
        ? 'victory'
        : hudState.winner === 1
          ? 'defeat'
          : 'draw';

    void reportSoloQuestApi({
      difficulty: localMatch.difficulty,
      outcome,
      durationSec,
      stats: gameStateRef.current.players[0].stats,
    }).catch(() => {
      // Silent fallback if server is unavailable
    });
  }, [
    mode,
    hudState.status,
    hudState.winner,
    profile,
    matchKey,
    localMatch.difficulty,
  ]);

  const { announcement, finalCountdown } = useMatchPhaseAlerts({
    active:
      screen === 'arena' &&
      mode !== 'training' &&
      hudState.pveState?.kind !== 'wave_defense' &&
      hudState.status === 'playing',
    matchKey,
    timeRemaining: hudState.timeRemaining,
    isOvertime: hudState.isOvertime,
    overtimeRemaining: hudState.overtimeRemaining,
    isPve: Boolean(hudState.pveState),
  });

  if (screen === 'lobby') {
    return (
      <>
        <LobbyOverlay
          difficulty={localMatch.difficulty}
          onChangeDifficulty={localMatch.setDifficulty}
          selectedArenaId={localMatch.selectedArenaId}
          onChangeArenaId={localMatch.setSelectedArenaId}
          activeDeck={activeDeck}
          activeDeckSlot={deckStore.activeIndex}
          onDeckUpdated={onlineMatch.updateOnlineDeck}
          navState={lobbyNav}
          onChangeNavState={setLobbyNav}
          onStartSolo={() => {
            audioEngine.playUiConfirm();
            setLobbyNav((prev) => ({
              ...prev,
              activeTab: 'battle',
              battleMode: 'ai',
              soloSubTab: 'ai',
            }));
            setMode('solo');
            modeRef.current = 'solo';
            localMatch.resetSoloMatch(localMatch.difficulty, localMatch.selectedArenaId);
            setArenaMounting(true);
            setScreen('arena');
          }}
          onStartTraining={() => {
            audioEngine.playUiConfirm();
            setLobbyNav((prev) => ({
              ...prev,
              activeTab: 'battle',
              battleMode: 'ai',
              soloSubTab: 'training',
            }));
            setMode('training');
            modeRef.current = 'training';
            startTrainingWithProfileLevels();
            setArenaMounting(true);
            setScreen('arena');
          }}
          onStartQuickMatch={onlineMatch.handleStartQuickMatch}
          onStartRankedMatch={onlineMatch.handleStartRankedMatch}
          onStartPveStage={launchPveStage}
          pveError={onlineMatch.pveLaunchError}
          onCreateOnlineRoom={() => onlineMatch.handleCreateOnlineRoom(localMatch.selectedArenaId)}
          onJoinOnlineRoom={onlineMatch.handleJoinOnlineRoom}
          serverStatus={onlineMatch.serverStatus}
          serverErrorReason={onlineMatch.serverErrorReason}
          isBrowserOffline={onlineMatch.isBrowserOffline}
          queueSize={onlineMatch.queueSize}
          quickQueueSize={onlineMatch.quickQueueSize}
          rankedQueueSize={onlineMatch.rankedQueueSize}
          queueWaitingCount={onlineMatch.queueWaitingCount}
          queueSearchWindow={onlineMatch.queueSearchWindow}
          queueStartedAt={onlineMatch.queueStartedAt}
          onRetryServerCheck={() => void onlineMatch.refreshServerHealth()}
          onlineAction={onlineMatch.onlineAction}
          onCancelOnlineAction={onlineMatch.handleCancelOnlineAction}
          onlineError={onlineMatch.onlineError}
          onClearOnlineError={onlineMatch.clearOnlineError}
          initialJoinCode={onlineMatch.initialJoinCode}
          storedSession={onlineMatch.storedSession}
          onReconnectStoredSession={onlineMatch.handleReconnectStoredSession}
          onDismissStoredSession={onlineMatch.handleDismissStoredSession}
        />
        {onlineMatch.waitingRoomCode && (
          <OnlineRoomModal
            roomCode={onlineMatch.waitingRoomCode}
            roomMode={onlineMatch.roomMode}
            roomArenaId={onlineMatch.roomArenaId}
            roomLevelCap={onlineMatch.roomLevelCap}
            roomPhase={onlineMatch.roomPhase}
            playerCount={onlineMatch.roomPlayerCount}
            myTeam={onlineMatch.localTeamRef.current}
            readyTeams={onlineMatch.readyTeams}
            countdownSec={onlineMatch.countdownSec}
            pingMs={onlineMatch.pingMs}
            activeDeck={activeDeck}
            connectionStatus={onlineMatch.connectionStatus}
            error={onlineMatch.onlineError}
            lanIps={onlineMatch.lanIps}
            opponentLeftNotice={onlineMatch.opponentLeftInRoom}
            onToggleReady={onlineMatch.handleToggleReady}
            onSelectArena={onlineMatch.handleSetRoomArena}
            onOpenDeckBuilder={() => setDeckBuilderOpen(true)}
            onCancel={exitToMenu}
            onRetryCreate={() => onlineMatch.handleCreateOnlineRoom(localMatch.selectedArenaId)}
          />
        )}
        {deckBuilderOpen && (
          <DeckBuilderModal
            decks={deckStore.decks}
            activeIndex={deckStore.activeIndex}
            playerCards={profile?.cards}
            royalGold={profile?.royalGold}
            ownedSkinIds={ownedSkinIds}
            equippedSkins={equippedSkins}
            onUpgradeCard={
              profile
                ? async (cardId) => {
                    await upgradeCard(cardId);
                  }
                : undefined
            }
            onEquipSkin={
              profile
                ? async (cardId, skinId) => {
                    await equipSkin(cardId, skinId);
                  }
                : undefined
            }
            onSave={(nextDecks, nextActiveIndex) => {
              void saveDecks(nextDecks, nextActiveIndex);
              const nextActiveDeck = nextDecks[nextActiveIndex];
              if (nextActiveDeck) {
                onlineMatch.updateOnlineDeck(nextActiveDeck);
              }
              setDeckBuilderOpen(false);
            }}
            onClose={() => setDeckBuilderOpen(false)}
          />
        )}
      </>
    );
  }

  const isPveWaveDefense = hudState.pveState?.kind === 'wave_defense';
  const displayedClock =
    mode === 'training' || isPveWaveDefense
      ? formatElapsedClock(hudState.elapsed)
      : hudState.isOvertime
        ? formatClock(hudState.overtimeRemaining)
        : formatClock(hudState.timeRemaining);

  const returnLabel = (() => {
    const pveStageId = hudState.pveState?.stageId;
    if (pveStageId) {
      const stageDef = getPveStageDef(pveStageId);
      const chapter = stageDef
        ? PVE_CHAPTERS.find((c) => c.id === stageDef.chapterId)
        : undefined;
      return `← ${chapter?.worldLabel ?? 'Campagne'}`;
    }
    if (mode === 'online' && onlineMatch.roomMode === 'ranked') return '← Classé';
    if (mode === 'training') return '← Entraînement';
    if (mode === 'solo') return '← Duel IA';
    return '← Bataille';
  })();

  const localTeam = onlineMatch.localTeamRef.current;
  const enemyTeam: TeamId = localTeam === 0 ? 1 : 0;
  const myRematchVoted = onlineMatch.rematchVotes.includes(localTeam);
  const opponentRematchVoted = onlineMatch.rematchVotes.includes(enemyTeam);

  return (
    <div className="relative h-full w-full flex flex-col bg-[#060D1A] royal-grain overflow-hidden">
      <img
        src="/assets/ui/lobby-bg.jpg"
        alt=""
        aria-hidden="true"
        className="absolute left-1/2 -translate-x-1/2 top-0 h-full w-full max-w-[460px] portrait:md:max-w-[600px] object-cover opacity-40 pointer-events-none"
      />
      {/* HUD Supérieur Hextech */}
      <header className="relative z-10 w-full max-w-[460px] portrait:md:max-w-[600px] mx-auto px-1.5 min-[380px]:px-2 sm:px-3 pt-[max(0.2rem,env(safe-area-inset-top))] sm:pt-[max(0.5rem,env(safe-area-inset-top))] pb-0.5 sm:pb-1 flex items-center justify-between gap-1 sm:gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {hudState.status === 'playing' && mode !== 'training' ? (
            <button
              type="button"
              aria-label="Abandonner le combat"
              title="Abandonner"
              onClick={() => {
                audioEngine.playUiClick();
                setForfeitConfirmOpen(true);
              }}
              className="royal-stone-bar size-8 rounded-lg inline-flex items-center justify-center text-[#C8AA6E] hover:text-[#FFE4E6] hover:border-[#FB7185]/70 transition cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 21V4" />
                <path d="M5 5h11l-2.5 4.5L16 14H5" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              onClick={exitToMenu}
              className="px-2 sm:px-2.5 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[10px] sm:text-[11px] uppercase text-[#F0E6D2] cursor-pointer whitespace-nowrap"
            >
              {returnLabel}
            </button>
          )}
          <AudioToggleButton compact />
        </div>

        <div
          className={[
            'flex items-center gap-1 sm:gap-1.5 royal-wood-panel rounded-xl px-2 sm:px-2.5 py-1 whitespace-nowrap min-w-0',
            finalCountdown !== null ? 'royal-clock-urgent' : '',
          ].join(' ')}
        >
          {mode === 'training' ? (
            <span className="font-royal font-bold text-[10px] text-[#FACC15] uppercase">
              Entraînement
            </span>
          ) : isPveWaveDefense ? (
            <span className="font-royal font-bold text-[10px] text-[#4ADE80] uppercase">
              Solo PvE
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
            title={`Salon ${onlineMatch.activeRoomCode ?? ''}${onlineMatch.pingMs !== null ? ` · ${onlineMatch.pingMs} ms` : ''}`}
            className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center gap-1.5 font-royal font-bold text-[10px] uppercase text-[#F0E6D2]"
          >
            {onlineMatch.roomMode === 'ranked' && (
              <span className="px-1 py-0.5 rounded bg-[#2D2207] border border-[#FACC15]/70 text-[8.5px] font-black text-[#FACC15]">
                CLASSÉ
              </span>
            )}
            {onlineMatch.roomMode === 'pve' && (
              <span className="px-1 py-0.5 rounded bg-[#052E16] border border-[#4ADE80]/70 text-[8.5px] font-black text-[#86EFAC]">
                PVE
              </span>
            )}
            <span
              className={[
                'w-2 h-2 rounded-full',
                onlineMatch.connectionStatus === 'error'
                  ? 'bg-[#FB7185] shadow-[0_0_6px_#FB7185]'
                  : onlineMatch.connectionStatus === 'reconnecting'
                    ? 'bg-[#FACC15] animate-pulse shadow-[0_0_6px_#FACC15]'
                    : onlineMatch.pingMs !== null && onlineMatch.pingMs > 160
                      ? 'bg-[#FB7185] shadow-[0_0_6px_#FB7185]'
                      : onlineMatch.pingMs !== null && onlineMatch.pingMs >= 80
                        ? 'bg-[#FACC15] shadow-[0_0_6px_#FACC15]'
                        : 'bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]',
              ].join(' ')}
            />
            <span
              className={[
                'tabular-nums',
                onlineMatch.pingMs !== null && onlineMatch.pingMs > 160
                  ? 'text-[#FB7185]'
                  : onlineMatch.pingMs !== null && onlineMatch.pingMs >= 80
                    ? 'text-[#FACC15]'
                    : 'text-[#0AC8B9]',
              ].join(' ')}
            >
              {onlineMatch.pingMs !== null
                ? `${onlineMatch.pingMs} ms`
                : (onlineMatch.activeRoomCode ?? 'LIVE')}
            </span>
          </div>
        ) : mode === 'training' ? (
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClick();
              startTrainingWithProfileLevels();
            }}
            className="px-2.5 py-1 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer"
          >
            Reset
          </button>
        ) : mode === 'pve_offline' ? (
          <div className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center font-royal font-bold text-[10px] uppercase text-[#76E8C6]">
            Solo hors ligne
          </div>
        ) : (
          <div className="px-2.5 py-1 rounded-lg royal-stone-bar flex items-center font-royal font-bold text-[10px] uppercase">
            <span className={DIFFICULTY_BADGES[localMatch.difficulty].colorClass}>
              {DIFFICULTY_BADGES[localMatch.difficulty].label}
            </span>
          </div>
        )}
      </header>

      {/* Bandeau reconnexion / erreur réseau du joueur local */}
      {mode === 'online' && onlineMatch.connectionStatus === 'reconnecting' && (
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-stone-bar border-[#FACC15]/70 rounded-lg px-3 py-1 text-center text-xs font-bold text-[#FEF08A]">
            Connexion instable — reconnexion au serveur…
          </div>
        </div>
      )}

      {mode === 'online' && onlineMatch.connectionStatus === 'error' && (
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-crimson-banner rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-bold text-[#FFE4E6]">
            <span className="truncate">
              {onlineMatch.onlineError ?? 'Connexion au serveur perdue.'}
            </span>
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
      {mode === 'online' &&
        onlineMatch.opponentDisconnectSec !== null &&
        hudState.status === 'playing' && (
          <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
            <div className="royal-crimson-banner rounded-lg px-3 py-1 text-center text-xs font-bold text-[#FFE4E6]">
              {onlineMatch.opponentDisconnectSec > 0
                ? `Ton ami a perdu la connexion (attente ${onlineMatch.opponentDisconnectSec}s)…`
                : 'Ton ami a quitté la partie.'}
            </div>
          </div>
        )}

      {/* Bandeau Vide Statique (Arrêt du temps de Léoy) */}
      {hudState.timeStop && hudState.status === 'playing' && (
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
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
                ? 'Vide Statique — Temps figé'
                : 'Vide Statique adverse — Temps figé'}
            </span>
            <span className="tabular-nums text-[#FEF08A] shrink-0">
              {hudState.timeStop.remaining.toFixed(1)}s
            </span>
          </div>
        </div>
      )}

      {/* Bandeau PvE (Vagues ou Barre de vie du Boss) */}
      {hudState.pveState && hudState.status === 'playing' && (
        <PveHudBanner pveState={hudState.pveState} />
      )}

      {/* Canvas PixiJS de l'arène + Indicateurs de phase */}
      <div className="flex-1 min-h-0 w-full relative">
        {SHOW_PERF_OVERLAY && (
          <div
            ref={perfOverlayRef}
            className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-30 rounded bg-black/75 border border-white/15 px-2 py-0.5 font-mono text-[10px] leading-tight text-[#76e8c6] whitespace-nowrap"
          >
            perf…
          </div>
        )}
        <main
          ref={arenaContainerRef}
          onPointerDown={(e) => {
            arenaInput.handleArenaPointerDown(e.clientX, e.clientY);
          }}
          className="absolute inset-0 cursor-crosshair"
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
          equippedSkins={
            Object.keys(hudState.equippedSkins).length > 0
              ? hudState.equippedSkins
              : equippedSkins
          }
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
          equippedSkins={
            Object.keys(hudState.equippedSkins).length > 0
              ? hudState.equippedSkins
              : equippedSkins
          }
          selectedCardId={arenaInput.selectedCardId}
          invalidPulseCardId={arenaInput.invalidPulseCardId}
          onSelectCard={arenaInput.setSelectedCardId}
          onStartDrag={arenaInput.handleStartDrag}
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
          equippedSkins={
            Object.keys(hudState.equippedSkins).length > 0
              ? hudState.equippedSkins
              : equippedSkins
          }
          isTraining={mode === 'training'}
          isOnline={mode === 'online'}
          roomMode={onlineMatch.roomMode}
          matchReward={onlineMatch.matchReward}
          openedChestIds={openedRewardChestIds}
          openingChestId={rewardChestOpener.busyKey}
          onOpenRewardChest={(chest) => {
            void rewardChestOpener.requestOpenChest(chest);
          }}
          onQueueRankedAgain={handleQueueRankedAgain}
          pveState={hudState.pveState}
          nextPveStageId={(() => {
            if (!hudState.pveState) return null;
            const curIndex = PVE_STAGES.findIndex(
              (s) => s.id === hudState.pveState?.stageId
            );
            if (curIndex < 0) return null;
            return PVE_STAGES[curIndex + 1]?.id ?? null;
          })()}
          onRetryPveStage={
            hudState.pveState
              ? () => handleLaunchPveStage(hudState.pveState!.stageId)
              : undefined
          }
          onNextPveStage={handleLaunchPveStage}
          myRematchVoted={myRematchVoted}
          opponentRematchVoted={opponentRematchVoted}
          opponentConnected={onlineMatch.opponentConnected}
          onRematch={() => {
            if (mode === 'online') {
              onlineMatch.voteOnlineRematch();
            } else if (mode === 'training') {
              startTrainingWithProfileLevels();
            } else {
              localMatch.resetSoloMatch();
            }
          }}
          onMenu={exitToMenu}
          returnLabel={returnLabel}
        />
      )}

      {forfeitConfirmOpen && hudState.status === 'playing' && mode !== 'training' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forfeit-dialog-title"
          onClick={() => {
            audioEngine.playUiClose();
            setForfeitConfirmOpen(false);
          }}
        >
          <div
            className="w-full max-w-[340px] royal-wood-panel rounded-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="forfeit-dialog-title"
              className="font-royal font-black text-base uppercase tracking-wider text-[#FAF0D7]"
            >
              Abandonner ?
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              Ce combat comptera comme une défaite et ne fera pas avancer tes quêtes.
              {mode === 'online' && onlineMatch.roomMode === 'pve' && (
                <> L’énergie utilisée ne sera pas rendue.</>
              )}
              {mode === 'online' && onlineMatch.roomMode === 'ranked' && (
                <> Tu perdras des trophées.</>
              )}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setForfeitConfirmOpen(false);
                }}
                className="flex-1 min-h-[40px] px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
              >
                Continuer
              </button>
              <button
                type="button"
                onClick={handleConfirmForfeit}
                className="flex-1 min-h-[40px] px-3 rounded-xl royal-crimson-banner font-royal font-black text-xs uppercase text-[#FFE4E6] cursor-pointer"
              >
                Abandonner
              </button>
            </div>
          </div>
        </div>
      )}

      {rewardChestOpener.pendingPrep && profile && (
        <ChestKeyPrepModal
          tier={rewardChestOpener.pendingPrep.tier}
          source={rewardChestOpener.pendingPrep.source}
          inventory={profile.inventory}
          ownedCards={profile.cards}
          equippedSkins={equippedSkins}
          busy={rewardChestOpener.busyKey !== null}
          onConfirm={(opts) => void rewardChestOpener.confirmPrep(opts)}
          onClose={rewardChestOpener.closePrep}
        />
      )}

      {rewardChestOpener.activeChest && (
        <ChestOpeningModal
          reward={rewardChestOpener.activeChest.reward}
          onClaim={rewardChestOpener.claimActiveChest}
          onClose={rewardChestOpener.closeActiveChest}
        />
      )}

      <LoadingScreen
        active={profileStatus === 'loading' || arenaMounting}
        message={
          arenaMounting
            ? 'Chargement de l’arène…'
            : 'Préparation de la cour royale…'
        }
      />
    </div>
  );
}
