import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DECK_SIZE,
  canUpgradeCard,
  getAverageDeckCost,
  getCharacterDef,
  getLeagueForTrophies,
  getTotalKeyCount,
  isValidDeck,
  resolveCardPortraitArt,
  type ArenaId,
  type BotDifficulty,
  type QueueMode,
  type QuestsResponse,
} from '@slop-royale/shared';
import type { StoredSession } from '../net/MultiplayerClient';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { fetchQuestsApi } from '../net/questsApi';
import { InstallBanner } from '../pwa/InstallBanner';
import { extractRoomCode } from '../utils/clipboard';
import { scheduleLobbyImageWarmup } from '../utils/imagePreloader';
import { AccountAuthModal, type AccountModalMode } from './AccountAuthModal';
import { ArenaSelector } from './ArenaSelector';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardsTabView } from './CardsTabView';
import { ChampionSheetModal } from './ChampionSheetModal';
import { ChestIcon } from './CurrencyIcons';
import { InventoryModalView } from './InventoryModalView';
import { LeagueBadge } from './LeagueBadge';
import { LobbyShell, type LobbyTabId } from './LobbyShell';
import {
  ArchChampCard,
  Flourish,
  MenuIcon,
  RoyalNotifSeal,
  RoyalSheetModal,
  ScreenHeading,
  SegmentedControl,
} from './MobileMenuPrimitives';
import { ProfileTabView } from './ProfileTabView';
import { PveTabView } from './PveTabView';
import { QuestsTabView } from './QuestsTabView';
import { RankedTabView } from './RankedTabView';
import { SettingsModal } from './SettingsModal';
import { ShopTabView } from './ShopTabView';
import { TagiGuideOverlay } from './TagiGuideOverlay';
import { TAGI_TEST_ANNOUNCEMENT } from './tagiAnnouncements';

export type OnlineAction =
  | { kind: 'creating' }
  | { kind: 'joining'; code: string }
  | { kind: 'pve'; code?: string }
  | { kind: 'reconnecting'; code: string }
  | { kind: 'matchmaking'; mode: QueueMode };

type LobbySheetKind =
  | 'profile'
  | 'settings'
  | 'ranked'
  | 'chests'
  | 'quests'
  | 'friend'
  | null;

export interface LobbyNavState {
  activeTab: LobbyTabId;
  battleMode: 'online' | 'ai';
  soloSubTab: 'ai' | 'training';
  pveChapterId: string | null;
  pveFocusStageId: string | null;
}

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  selectedArenaId: ArenaId;
  onChangeArenaId: (arenaId: ArenaId) => void;
  activeDeck: string[];
  activeDeckSlot: number;
  onDeckUpdated?: (nextActiveDeck: string[]) => void;
  navState?: LobbyNavState;
  onChangeNavState?: (updater: (prev: LobbyNavState) => LobbyNavState) => void;
  onStartSolo: () => void;
  onStartTraining: () => void;
  onStartQuickMatch: () => void;
  onStartRankedMatch: () => void;
  onStartPveStage: (stageId: string, options?: { offlinePractice?: boolean }) => void;
  pveError?: string | null;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  serverStatus: 'checking' | 'online' | 'offline';
  serverErrorReason?: string | null;
  isBrowserOffline?: boolean;
  queueSize: number;
  quickQueueSize: number;
  rankedQueueSize: number;
  queueWaitingCount: number;
  queueSearchWindow: number | null;
  queueStartedAt: number | null;
  onRetryServerCheck: () => void;
  onlineAction: OnlineAction | null;
  onCancelOnlineAction: () => void;
  onlineError: string | null;
  onClearOnlineError: () => void;
  initialJoinCode?: string;
  storedSession: StoredSession | null;
  onReconnectStoredSession: (session: StoredSession) => void;
  onDismissStoredSession: () => void;
}

const DIFFICULTIES: { id: BotDifficulty; label: string; hint: string }[] = [
  { id: 'chill', label: 'Écuyer', hint: 'Donjon 2000 PV, rythme posé' },
  { id: 'normal', label: 'Chevalier', hint: 'Donjon 2500 PV, équilibré' },
  { id: 'hard', label: 'Roi', hint: 'Donjon 3000 PV, contres vifs' },
  { id: 'god', label: 'Dieu', hint: 'Donjon 5000 PV, adversaire redoutable' },
];

function formatSearchDuration(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function LobbyOverlay({
  difficulty,
  onChangeDifficulty,
  selectedArenaId,
  onChangeArenaId,
  activeDeck,
  activeDeckSlot,
  onDeckUpdated,
  navState,
  onChangeNavState,
  onStartSolo,
  onStartTraining,
  onStartQuickMatch,
  onStartRankedMatch,
  onStartPveStage,
  pveError,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  serverStatus,
  serverErrorReason = null,
  isBrowserOffline = false,
  quickQueueSize: _quickQueueSize,
  rankedQueueSize: _rankedQueueSize,
  queueWaitingCount,
  queueSearchWindow,
  queueStartedAt,
  onRetryServerCheck,
  onlineAction,
  onCancelOnlineAction,
  onlineError,
  onClearOnlineError,
  initialJoinCode = '',
  storedSession,
  onReconnectStoredSession,
  onDismissStoredSession,
}: LobbyOverlayProps) {
  const {
    status: profileStatus,
    lastError: profileLastError,
    profile,
    deckStore,
    ownedSkinIds,
    equippedSkins,
    retryBootstrap,
    saveDecks,
    upgradeCard,
    equipSkin,
  } = useProfile();

  const [activeTab, setActiveTabState] = useState<LobbyTabId>(
    navState?.activeTab ?? 'battle'
  );
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<LobbyTabId>>(
    () => new Set<LobbyTabId>([navState?.activeTab ?? 'battle'])
  );
  const [battleMode, setBattleModeState] = useState<'online' | 'ai'>(
    navState?.battleMode ?? 'online'
  );
  const [soloSubTab, setSoloSubTabState] = useState<'ai' | 'training'>(
    navState?.soloSubTab ?? 'ai'
  );

  useEffect(() => {
    setMountedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  useEffect(() => {
    scheduleLobbyImageWarmup(activeDeck, equippedSkins);
  }, [activeDeck, equippedSkins]);

  const setActiveTab = useCallback(
    (nextTab: LobbyTabId) => {
      setActiveTabState(nextTab);
      onChangeNavState?.((prev) => ({ ...prev, activeTab: nextTab }));
    },
    [onChangeNavState]
  );
  const setBattleMode = useCallback(
    (nextMode: 'online' | 'ai') => {
      setBattleModeState(nextMode);
      onChangeNavState?.((prev) => ({ ...prev, battleMode: nextMode }));
    },
    [onChangeNavState]
  );
  const setSoloSubTab = useCallback(
    (nextSub: 'ai' | 'training') => {
      setSoloSubTabState(nextSub);
      onChangeNavState?.((prev) => ({ ...prev, soloSubTab: nextSub }));
    },
    [onChangeNavState]
  );
  const [activeSheet, setActiveSheet] = useState<LobbySheetKind>(() =>
    initialJoinCode.trim() ? 'friend' : null
  );
  const [testTagiNonce, setTestTagiNonce] = useState<number | null>(null);
  const [accountModalMode, setAccountModalMode] = useState<AccountModalMode | null>(
    null
  );
  const [inspectedCardId, setInspectedCardId] = useState<string | null>(null);
  const [cardsInitialReplacementSlot, setCardsInitialReplacementSlot] = useState<number | null>(null);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [searchElapsedSec, setSearchElapsedSec] = useState(0);
  const [questsSummary, setQuestsSummary] = useState<QuestsResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const refreshQuestsSummary = useCallback(() => {
    void fetchQuestsApi()
      .then((res) => setQuestsSummary(res))
      .catch(() => {
        // Silent fallback when offline
      });
  }, []);

  useEffect(() => {
    refreshQuestsSummary();
  }, [refreshQuestsSummary, profile?.id, profile?.xp, profile?.trophies, profile?.royalGold]);

  useEffect(() => {
    if (onlineAction?.kind === 'pve') {
      setActiveSheet(null);
      return;
    }
    if (onlineAction !== null || onlineError !== null) {
      setActiveSheet(null);
      if (onlineAction !== null || activeTab !== 'pve') {
        setActiveTab('battle');
      }
      if (onlineAction !== null) {
        setBattleMode('online');
      }
    }
  }, [onlineAction, onlineError, activeTab, setActiveTab, setBattleMode]);

  const isBusy = onlineAction !== null;
  const isMatchmaking = onlineAction?.kind === 'matchmaking';
  const matchmakingMode: QueueMode =
    onlineAction?.kind === 'matchmaking' ? onlineAction.mode : 'quick';

  useEffect(() => {
    if (!isMatchmaking || !queueStartedAt) {
      setSearchElapsedSec(0);
      return;
    }
    const update = () => {
      setSearchElapsedSec(Math.floor((Date.now() - queueStartedAt) / 1000));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [isMatchmaking, queueStartedAt]);

  const cardStateMap = useMemo(
    () => new Map((profile?.cards ?? []).map((c) => [c.cardId, c] as const)),
    [profile?.cards]
  );
  const ownedSet = useMemo(
    () =>
      profile?.cards && profile.cards.length > 0
        ? new Set(profile.cards.map((c) => c.cardId))
        : undefined,
    [profile?.cards]
  );
  const upgradableCardsCount = useMemo(() => {
    if (!profile) return 0;
    return profile.cards.filter((c) => canUpgradeCard(c, profile.royalGold)).length;
  }, [profile]);

  const avgCost = getAverageDeckCost(activeDeck);
  const myTrophies = profile?.trophies ?? 0;
  const myLeague = getLeagueForTrophies(myTrophies);

  const pendingChestsCount = profile
    ? (!profile.dailyChest.claimedToday ? 1 : 0) + profile.unopenedChests.length
    : 0;
  const totalKeysCount = getTotalKeyCount(profile?.inventory);
  const dailyReady = Boolean(profile && !profile.dailyChest.claimedToday);
  const claimableQuestsCount = questsSummary?.claimableCount ?? 0;
  const dailyQuestsDone = questsSummary
    ? questsSummary.quests.filter((q) => q.category === 'daily' && q.completed).length
    : 0;
  const dailyQuestsTotal = questsSummary
    ? questsSummary.quests.filter((q) => q.category === 'daily').length
    : 3;

  const actionLabel = onlineAction
    ? onlineAction.kind === 'creating'
      ? 'Création du salon…'
      : onlineAction.kind === 'pve'
        ? 'Connexion à l’arène…'
        : onlineAction.kind === 'reconnecting'
          ? `Reconnexion au salon ${onlineAction.code}…`
          : onlineAction.kind === 'joining'
            ? `Connexion au salon ${onlineAction.code}…`
            : null
    : null;

  const handleReplaceInActiveDeck = (slotIdx: number, newCardId: string) => {
    const nextDecks = deckStore.decks.map((d, i) => {
      if (i !== deckStore.activeIndex) return d;
      if (d.includes(newCardId)) return d;
      const copy = [...d];
      copy[slotIdx] = newCardId;
      return copy;
    });
    if (!nextDecks.every((d) => isValidDeck(d, ownedSet))) return;
    void saveDecks(nextDecks, deckStore.activeIndex);
    const nextActive = nextDecks[deckStore.activeIndex];
    if (nextActive && onDeckUpdated) {
      onDeckUpdated(nextActive);
    }
    showNotice(`${getCharacterDef(newCardId).name} ajouté au Deck ${deckStore.activeIndex + 1}.`);
  };

  return (
    <>
      <LobbyShell
        activeTab={activeTab}
        onChangeTab={(nextTab) => {
          if (nextTab === 'cards') {
            setCardsInitialReplacementSlot(null);
          }
          setActiveTab(nextTab);
        }}
        onOpenProfile={() => setActiveSheet('profile')}
        onOpenSettings={() => setActiveSheet('settings')}
        upgradableCardsCount={upgradableCardsCount}
        battleNotifCount={pendingChestsCount + claimableQuestsCount}
        notice={notice}
      >
        {mountedTabs.has('battle') && (
          <div
            aria-hidden={activeTab !== 'battle'}
            className={
              activeTab === 'battle'
                ? 'flex flex-1 min-h-0 flex-col gap-2 overflow-y-auto mobile-scroll pr-0.5 pb-2 ui-view-enter'
                : 'hidden'
            }
          >
            <ScreenHeading title="Bataille" />

            {/* Accès rapides Coffres & Quêtes */}
            <div className="grid shrink-0 grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setActiveSheet('chests');
                }}
                className={[
                  'relative overflow-visible mobile-bevel-panel px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer',
                  pendingChestsCount > 0 ? 'royal-notif-ready' : '',
                ].join(' ')}
              >
                <RoyalNotifSeal
                  count={pendingChestsCount}
                  variant="ruby"
                  className="absolute -top-2 -right-1.5 z-10"
                />
                <div className="flex items-center gap-2 min-w-0">
                  <ChestIcon tier="wooden" className="w-6 h-6 shrink-0" />
                  <span className="font-royal text-xs font-black uppercase text-[#fff5dd] truncate">
                    Inventaire
                  </span>
                </div>
                {pendingChestsCount > 0 ? (
                  <span className="font-royal text-[10.5px] font-black uppercase text-[#f7d18a] shrink-0 tabular-nums">
                    {dailyReady ? 'Gratuit' : `${pendingChestsCount}`}
                  </span>
                ) : totalKeysCount > 0 ? (
                  <span className="font-royal text-[10px] font-bold uppercase text-[#67e8f9] shrink-0 tabular-nums">
                    {totalKeysCount} clé{totalKeysCount > 1 ? 's' : ''}
                  </span>
                ) : (
                  <span className="font-royal text-[10px] font-bold uppercase text-[#b8c6d0] shrink-0">
                    Vide
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setActiveSheet('quests');
                }}
                className={[
                  'relative overflow-visible mobile-bevel-panel px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer',
                  claimableQuestsCount > 0 ? 'royal-notif-ready' : '',
                ].join(' ')}
              >
                <RoyalNotifSeal
                  count={claimableQuestsCount}
                  variant="ruby"
                  className="absolute -top-2 -right-1.5 z-10"
                />
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[#f7d18a]">
                    <MenuIcon name="scroll" size={18} />
                  </span>
                  <span className="font-royal text-xs font-black uppercase text-[#fff5dd] truncate">
                    Quêtes
                  </span>
                </div>
                {claimableQuestsCount > 0 ? (
                  <span className="font-royal text-[10.5px] font-black text-[#f7d18a] shrink-0 tabular-nums">
                    {claimableQuestsCount} prête{claimableQuestsCount > 1 ? 's' : ''}
                  </span>
                ) : (
                  <span className="font-royal text-[10px] font-bold text-[#b8c6d0] shrink-0 tabular-nums">
                    {dailyQuestsDone}/{dailyQuestsTotal}
                  </span>
                )}
              </button>
            </div>

            {/* Alerte globale de connexion (jamais de bascule silencieuse en hors ligne) */}
            {(serverStatus === 'offline' || profileStatus === 'offline' || isBrowserOffline) && (
              <div
                role="alert"
                className="shrink-0 rounded-xl border border-[#F59E0B]/70 bg-[#2A1B08]/95 px-3 py-2.5 flex flex-col gap-2 shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 size-2.5 rounded-full bg-[#FBBF24] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-royal text-[11px] font-black uppercase text-[#FDE68A]">
                      {isBrowserOffline ? 'Aucune connexion internet' : 'Connexion serveur interrompue'}
                    </div>
                    <p className="text-[11px] text-[#FEF3C7]/90 leading-snug">
                      {serverErrorReason ?? profileLastError ?? 'Impossible de joindre le serveur pour le moment.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      onRetryServerCheck();
                      if (profileStatus === 'offline') {
                        void retryBootstrap();
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/75 bg-[#091522] px-2.5 py-1 font-royal text-[10px] font-black uppercase text-[#FDE68A] hover:border-[#FEF3C7] cursor-pointer"
                  >
                    <MenuIcon name="refresh" size={12} />
                    <span>Réessayer</span>
                  </button>
                  {!(activeTab === 'battle' && battleMode === 'ai') && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        setActiveTab('battle');
                        setBattleMode('ai');
                      }}
                      className="rounded-md border border-[#0AC8B9]/65 bg-[#0A2536] px-2.5 py-1 font-royal text-[10px] font-black uppercase text-[#76E8C6] hover:border-[#76E8C6] cursor-pointer"
                    >
                      Jouer hors ligne
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Switch En ligne / Hors ligne */}
            <SegmentedControl
              label="Mode de bataille"
              options={[
                { id: 'online', label: 'En ligne' },
                { id: 'ai', label: 'Hors ligne' },
              ]}
              value={battleMode}
              onChange={setBattleMode}
            />

            {/* Alertes réseau / reprise de session */}
            {storedSession && !isBusy && (
              <div className="shrink-0 rounded-xl border border-[#0AC8B9]/60 bg-[#0A2536]/90 px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-royal text-[11px] font-black uppercase text-[#76e8c6]">
                    Salon {storedSession.code} en cours
                  </div>
                  <div className="text-[11px] text-[#b8c6d0] truncate">
                    Reprends ton duel interrompu.
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onReconnectStoredSession(storedSession)}
                    className="mobile-crown-btn px-2.5 py-1 font-royal text-[10px] font-black uppercase cursor-pointer"
                  >
                    Reprendre
                  </button>
                  <button
                    type="button"
                    aria-label="Ignorer la session"
                    onClick={onDismissStoredSession}
                    className="size-7 rounded bg-[#091522] border border-[#61543f] text-xs font-bold text-[#b8c6d0] hover:text-white cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}

            {onlineError && (
              <div className="shrink-0 royal-crimson-banner rounded-xl px-3 py-2 flex items-start justify-between gap-2 text-xs font-semibold">
                <span>{onlineError}</span>
                <button
                  type="button"
                  aria-label="Fermer l'erreur"
                  onClick={onClearOnlineError}
                  className="font-bold px-1 cursor-pointer shrink-0"
                >
                  ×
                </button>
              </div>
            )}

            {actionLabel && (
              <div className="shrink-0 rounded-xl border border-[#0AC8B9]/65 bg-[#091D2C]/95 px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[#0AC8B9] animate-pulse shrink-0" />
                  <span className="text-xs font-bold text-[#CDFAFA] truncate">{actionLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={onCancelOnlineAction}
                  className="px-2.5 py-1 rounded bg-[#091522] border border-[#61543f] font-royal text-[10px] font-bold uppercase text-[#fff5dd] shrink-0 cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            )}

            {battleMode === 'online' ? (
              <>
                {/* Carte Hero Partie Classée */}
                <section className="relative flex min-h-[126px] sm:min-h-[146px] flex-[1_0_auto] flex-col justify-between overflow-hidden rounded-tl-[24px] rounded-tr-[42px] rounded-br-[22px] rounded-bl-md border border-[#b6925d] bg-[#102a42] px-3 py-2.5 sm:px-4 sm:py-3 shadow-[0_6px_20px_rgba(3,11,20,0.65)]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-cover bg-right opacity-85"
                    style={{ backgroundImage: "url('/assets/ui/ranked-banner.webp')" }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#071422_0%,#071422e0_32%,#07142266_58%,transparent_88%),linear-gradient(0deg,#061020b8,transparent_45%)]"
                  />
                  <Flourish className="pointer-events-none absolute right-4 bottom-2 w-20 text-[#f7d18a]/65" />

                  {/* Rangée supérieure : Badge Ligue + État Serveur */}
                  <div className="relative flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClick();
                        setActiveSheet('ranked');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#aa8352] bg-[#152337]/95 px-2 py-1 font-royal text-xs font-extrabold text-[#f7d18a] hover:border-[#f7d18a] cursor-pointer"
                    >
                      <LeagueBadge leagueId={myLeague.id} size="xs" showLabel={false} />
                      <span>{myLeague.name}</span>
                      <MenuIcon name="right" size={13} />
                    </button>

                    {serverStatus === 'checking' ? (
                      <span className="font-royal font-bold text-[10px] uppercase text-[#FEF08A]">
                        Connexion…
                      </span>
                    ) : serverStatus === 'offline' ? (
                      <button
                        type="button"
                        onClick={onRetryServerCheck}
                        className="font-royal font-bold text-[10px] uppercase text-[#FB7185] hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <MenuIcon name="refresh" size={12} />
                        <span>Hors-ligne</span>
                      </button>
                    ) : null}
                  </div>

                  {/* Contenu Hero : Matchmaking actif ou CTA Partie Classée */}
                  {isMatchmaking ? (
                    <div className="relative mt-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={[
                              'w-2.5 h-2.5 rounded-full animate-ping shrink-0',
                              matchmakingMode === 'ranked' ? 'bg-[#FACC15]' : 'bg-[#0AC8B9]',
                            ].join(' ')}
                          />
                          <span className="font-royal font-black text-sm uppercase text-[#fff1ce] truncate">
                            {matchmakingMode === 'ranked'
                              ? 'Recherche Classée…'
                              : 'Recherche Rapide…'}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#091522]/90 border border-[#aa8352] font-royal font-black text-xs text-[#FACC15] tabular-nums shrink-0">
                          {formatSearchDuration(searchElapsedSec)}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#f7e9ce]/90 leading-snug">
                        {matchmakingMode === 'ranked'
                          ? queueSearchWindow === null
                            ? `Tous niveaux 🏆 — ${
                                queueWaitingCount > 1
                                  ? `${queueWaitingCount} joueurs en file`
                                  : 'Appariement ouvert…'
                              }`
                            : `Écart ±${queueSearchWindow} 🏆 — ${
                                queueWaitingCount > 1
                                  ? `${queueWaitingCount} joueurs en file`
                                  : 'Appariement par trophées…'
                              }`
                          : queueWaitingCount > 1
                            ? `${queueWaitingCount} joueurs en file — création du duel…`
                            : 'Dès qu’un adversaire rejoint, le duel démarre.'}
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClose();
                            onCancelOnlineAction();
                          }}
                          className="mobile-bevel-panel py-2 px-3 font-royal text-xs font-extrabold uppercase text-[#fff5dd] cursor-pointer"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.playUiConfirm();
                            onCancelOnlineAction();
                            onStartSolo();
                          }}
                          className="royal-blue-btn rounded-md py-2 px-3 font-royal text-xs font-black uppercase cursor-pointer"
                        >
                          Duel hors ligne
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative mt-1.5 sm:mt-2 flex flex-col items-start gap-1 sm:gap-1.5">
                      <h2 className="font-royal text-[22px] min-[380px]:text-[26px] sm:text-[32px] leading-[1.04] font-black text-[#fff1ce] drop-shadow-[0_2px_2px_#000]">
                        Partie classée
                      </h2>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-bold text-[#f7e9ce] tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <MenuIcon name="trophy" size={14} className="text-[#f7d18a]" />
                          <span>{myTrophies} trophées</span>
                        </span>
                        <span className="text-[#76e8c6]">Niv. max {myLeague.cardLevelCap}</span>
                      </p>

                      <button
                        type="button"
                        disabled={isBusy || !profile}
                        onClick={() => {
                          audioEngine.playUiConfirm();
                          onStartRankedMatch();
                        }}
                        className="mobile-crown-btn mt-1 min-h-[42px] px-4 inline-flex items-center gap-2 font-royal text-xs sm:text-sm font-black uppercase cursor-pointer"
                      >
                        <span>Jouer en classé</span>
                        <MenuIcon name="arrow" size={16} />
                      </button>
                    </div>
                  )}
                </section>

                {/* Tuiles secondaires : Partie Rapide & Défier un Ami */}
                <div className="grid shrink-0 grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      audioEngine.playUiConfirm();
                      onStartQuickMatch();
                    }}
                    className="mobile-bevel-panel flex min-h-[54px] items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer disabled:opacity-50"
                  >
                    <span className="relative grid size-9 shrink-0 place-items-center text-[#abe0f7] before:absolute before:inset-[4px] before:rotate-45 before:rounded-[3px] before:border before:border-current before:opacity-50">
                      <MenuIcon name="bolt" size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-royal text-xs sm:text-[13px] font-extrabold text-[#fff5dd] truncate">
                        Partie rapide
                      </span>
                      <span className="block text-[11px] leading-tight text-[#b8c6d0] truncate">
                        Match sans enjeu
                      </span>
                    </span>
                    <span className="hidden text-[#b8c6d0] sm:block">
                      <MenuIcon name="right" size={15} />
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      audioEngine.playUiClick();
                      setActiveSheet('friend');
                    }}
                    className="mobile-bevel-panel flex min-h-[54px] items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer disabled:opacity-50"
                  >
                    <span className="relative grid size-9 shrink-0 place-items-center text-[#76e8c6] before:absolute before:inset-[4px] before:rotate-45 before:rounded-[3px] before:border before:border-current before:opacity-50">
                      <MenuIcon name="friend" size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-royal text-xs sm:text-[13px] font-extrabold text-[#fff5dd] truncate">
                        Défier un ami
                      </span>
                      <span className="block text-[11px] leading-tight text-[#b8c6d0] truncate">
                        Créer ou rejoindre
                      </span>
                    </span>
                    <span className="hidden text-[#b8c6d0] sm:block">
                      <MenuIcon name="right" size={15} />
                    </span>
                  </button>
                </div>
              </>
            ) : (
              /* Mode Hors ligne : Duel Solo & Entraînement (même style illustré que En ligne) */
              <section className="relative flex min-h-[146px] flex-[1_0_auto] flex-col justify-between overflow-hidden rounded-tl-[24px] rounded-tr-[42px] rounded-br-[22px] rounded-bl-md border border-[#b6925d] bg-[#102a42] p-3 sm:p-3.5 shadow-[0_6px_20px_rgba(3,11,20,0.65)] gap-2 sm:gap-2.5">
                <div
                  aria-hidden="true"
                  className={[
                    'pointer-events-none absolute inset-0 bg-cover bg-right transition-all duration-300',
                    soloSubTab === 'training' ? 'opacity-80' : 'opacity-60',
                  ].join(' ')}
                  style={{
                    backgroundImage:
                      soloSubTab === 'training'
                        ? "url('/assets/arenas/arena-banner-training_camp.webp')"
                        : `url('/assets/arenas/arena-banner-${selectedArenaId}.webp')`,
                  }}
                />
                <div
                  aria-hidden="true"
                  className={[
                    'pointer-events-none absolute inset-0',
                    soloSubTab === 'training'
                      ? 'bg-[linear-gradient(90deg,rgba(7,20,34,0.92)_0%,rgba(7,20,34,0.6)_55%,rgba(7,20,34,0.12)_100%)]'
                      : 'bg-[linear-gradient(180deg,rgba(7,20,34,0.72)_0%,rgba(9,21,34,0.9)_100%)]',
                  ].join(' ')}
                />

                <div className="relative">
                  <SegmentedControl
                    label="Mode hors ligne"
                    options={[
                      { id: 'ai', label: 'Duel Solo' },
                      { id: 'training', label: 'Entraînement' },
                    ]}
                    value={soloSubTab}
                    onChange={setSoloSubTab}
                    size="sm"
                  />
                </div>

                {soloSubTab === 'ai' ? (
                  <div className="relative flex flex-col gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-royal text-[10.5px] font-black uppercase tracking-wider text-[#f7d18a]">
                          Difficulté
                        </span>
                        <span
                          className={[
                            'text-[11px] font-semibold tabular-nums',
                            difficulty === 'god' ? 'text-[#FACC15]' : 'text-[#76e8c6]',
                          ].join(' ')}
                        >
                          {DIFFICULTIES.find((d) => d.id === difficulty)?.hint}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {DIFFICULTIES.map((d) => {
                          const active = d.id === difficulty;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                audioEngine.playUiClick();
                                onChangeDifficulty(d.id);
                              }}
                              className={[
                                'py-2 px-1 rounded-lg font-royal font-extrabold text-[10.5px] uppercase cursor-pointer transition border',
                                active
                                  ? d.id === 'god'
                                    ? 'border-[#f7d18a] bg-[#3b1557] text-[#FEF9C3]'
                                    : 'border-[#f7d18a] bg-[#152d44] text-[#fff5dd]'
                                  : 'border-[#61543f] bg-[#091522]/90 text-[#b8c6d0] hover:border-[#a88652]',
                              ].join(' ')}
                            >
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <ArenaSelector
                      selectedArenaId={selectedArenaId}
                      onSelectArena={onChangeArenaId}
                      compact
                    />

                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiConfirm();
                        onStartSolo();
                      }}
                      className="mobile-crown-btn w-full min-h-[42px] px-4 inline-flex items-center justify-center gap-2 font-royal text-xs sm:text-sm font-black uppercase cursor-pointer"
                    >
                      <span>Lancer le duel</span>
                      <MenuIcon name="arrow" size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="relative flex flex-col justify-between flex-1 gap-3 py-1">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-royal text-xl font-black text-[#fff1ce]">
                          Camp d&apos;Entraînement
                        </h2>
                        <span className="font-royal text-[11px] font-bold text-[#f7d18a] tabular-nums shrink-0">
                          1 pont central, 10 000 PV
                        </span>
                      </div>
                      <p className="text-xs text-[#b8c6d0] leading-snug">
                        Teste ton deck, tes placements et tes ultimes librement sans adversaire.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiConfirm();
                        onStartTraining();
                      }}
                      className="mobile-crown-btn w-full min-h-[44px] px-4 inline-flex items-center justify-center gap-2 font-royal text-xs sm:text-sm font-black uppercase cursor-pointer"
                    >
                      <span>Lancer l&apos;entraînement</span>
                      <MenuIcon name="arrow" size={16} />
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Plateau Deck Actif ancré en bas */}
            <section className="relative shrink-0 mobile-deck-tray p-2 pt-3 sm:p-3">
              <Flourish className="pointer-events-none absolute -top-2 left-1/2 h-4 w-24 -translate-x-1/2 text-[#c5a46a]" />

              <div className="mb-1.5 sm:mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[#f7d18a]">
                    <MenuIcon name="cards" size={17} />
                  </span>
                  <h2 className="font-royal text-xs sm:text-sm font-black uppercase text-[#fff5dd]">
                    Deck {activeDeckSlot + 1}
                  </h2>
                  <span className="inline-flex items-center gap-1 font-royal text-[11px] font-black text-[#f7d18a] tabular-nums">
                    <BronzeCoinIcon className="w-3 h-3" />
                    {avgCost.toFixed(1)}
                  </span>
                  {(() => {
                    const deckUpCount = profile
                      ? activeDeck.filter((id) =>
                          canUpgradeCard(cardStateMap.get(id), profile.royalGold)
                        ).length
                      : 0;
                    if (deckUpCount <= 0) return null;
                    return (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-b from-[#4ADE80] to-[#15803D] border border-[#FEF08A] px-1.5 py-[1px] font-royal text-[9.5px] font-black text-[#052E16] leading-tight shrink-0 shadow">
                        ▲ {deckUpCount}
                      </span>
                    );
                  })()}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    setCardsInitialReplacementSlot(null);
                    setActiveTab('cards');
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 font-royal text-xs font-extrabold text-[#abe0f7] hover:text-[#f7d18a] cursor-pointer shrink-0"
                >
                  <span>Modifier</span>
                  <MenuIcon name="right" size={14} />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {activeDeck.map((cardId, idx) => {
                  const def = getCharacterDef(cardId);
                  const cardState = cardStateMap.get(cardId);
                  const isUpgradable =
                    Boolean(profile) &&
                    canUpgradeCard(cardState, profile!.royalGold);
                  return (
                    <ArchChampCard
                      key={cardId}
                      def={def}
                      portraitArt={resolveCardPortraitArt(def.id, equippedSkins)}
                      level={cardState?.level ?? 1}
                      upgradable={isUpgradable}
                      compact
                      staggerIndex={idx}
                      onClick={() => setInspectedCardId(cardId)}
                    />
                  );
                })}
              </div>
            </section>

            <InstallBanner />
          </div>
        )}

        {mountedTabs.has('cards') && (
          <div
            aria-hidden={activeTab !== 'cards'}
            className={
              activeTab === 'cards'
                ? 'flex flex-1 min-h-0 flex-col gap-2 sm:gap-2.5 ui-view-enter'
                : 'hidden'
            }
          >
            <CardsTabView
              isActive={activeTab === 'cards'}
              onDeckUpdated={onDeckUpdated}
              onOpenShop={() => setActiveTab('shop')}
              onNotify={showNotice}
              initialReplacementSlot={cardsInitialReplacementSlot}
            />
          </div>
        )}

        {mountedTabs.has('shop') && (
          <div
            aria-hidden={activeTab !== 'shop'}
            className={
              activeTab === 'shop'
                ? 'flex flex-1 min-h-0 flex-col gap-2 sm:gap-2.5 ui-view-enter'
                : 'hidden'
            }
          >
            <ShopTabView isActive={activeTab === 'shop'} />
          </div>
        )}

        {mountedTabs.has('pve') && (
          <div
            aria-hidden={activeTab !== 'pve'}
            className={
              activeTab === 'pve'
                ? 'flex flex-1 min-h-0 flex-col gap-2 sm:gap-2.5 ui-view-enter'
                : 'hidden'
            }
          >
            <PveTabView
              isActive={activeTab === 'pve'}
              activeDeck={activeDeck}
              serverStatus={serverStatus}
              isBusy={isBusy}
              pveError={pveError ?? null}
              initialChapterId={navState?.pveChapterId ?? null}
              focusStageId={navState?.pveFocusStageId ?? null}
              onSelectChapterId={(chapterId) => {
                onChangeNavState?.((prev) => ({
                  ...prev,
                  pveChapterId: chapterId,
                  pveFocusStageId: null,
                }));
              }}
              onStartPveStage={(stageId, opts) => onStartPveStage(stageId, opts)}
              onRetryServerCheck={() => {
                onRetryServerCheck();
                if (profileStatus === 'offline') {
                  void retryBootstrap();
                }
              }}
            />
          </div>
        )}
      </LobbyShell>

      {/* Modales secondaires hors-combat */}
      <RoyalSheetModal
        open={activeSheet === 'friend'}
        onClose={() => setActiveSheet(null)}
        title="Défier un ami"
        kicker="Salon privé"
      >
        <div className="mobile-bevel-panel p-3.5 space-y-2.5">
          <div className="font-royal text-xs font-black uppercase text-[#f7d18a]">
            Créer un salon
          </div>
          <p className="text-xs text-[#b8c6d0] leading-snug">
            Génère un code d&apos;invitation et un QR code pour affronter un ami sur l&apos;arène de ton choix.
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              audioEngine.playUiConfirm();
              setActiveSheet(null);
              onCreateOnlineRoom();
            }}
            className="mobile-crown-btn w-full min-h-[42px] px-4 font-royal text-xs font-black uppercase cursor-pointer"
          >
            Créer un salon privé (Code &amp; QR)
          </button>
        </div>

        <div className="mobile-bevel-panel p-3.5 space-y-2.5">
          <div className="font-royal text-xs font-black uppercase text-[#76e8c6]">
            Rejoindre via un code
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length >= 4 && !isBusy) {
                audioEngine.playUiConfirm();
                setActiveSheet(null);
                onJoinOnlineRoom(joinCode.trim());
              } else {
                audioEngine.playUiError();
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(extractRoomCode(e.target.value))}
              placeholder="Code (K7M2) ou lien"
              aria-label="Code du salon ou lien d'invitation"
              className="flex-1 min-w-0 rounded-[6px] bg-[#07121e] border border-[#61543f] px-3 py-2 font-royal font-black text-sm uppercase tracking-widest text-[#fff5dd] placeholder:text-[#64748B] placeholder:tracking-normal placeholder:font-sans placeholder:font-medium placeholder:text-xs placeholder:normal-case focus:outline-none focus:border-[#0AC8B9]"
            />
            <button
              type="submit"
              disabled={isBusy || joinCode.trim().length < 4}
              className="mobile-crown-btn px-4 py-2 font-royal text-xs font-black uppercase cursor-pointer"
            >
              Rejoindre
            </button>
          </form>
        </div>
      </RoyalSheetModal>

      <RoyalSheetModal
        open={activeSheet === 'chests'}
        onClose={() => setActiveSheet(null)}
        title="Inventaire"
        kicker="Coffres, Clés & Ressources"
      >
        <InventoryModalView />
      </RoyalSheetModal>

      <RoyalSheetModal
        open={activeSheet === 'quests'}
        onClose={() => setActiveSheet(null)}
        title="Quêtes Royales"
        kicker="Missions & Exploits"
      >
        <QuestsTabView
          embedded
          onBack={() => setActiveSheet(null)}
          onQuestClaimed={refreshQuestsSummary}
        />
      </RoyalSheetModal>

      <RoyalSheetModal
        open={activeSheet === 'ranked'}
        onClose={() => setActiveSheet(null)}
        title="Arène Classée"
        kicker="Ligues & Classement"
      >
        <RankedTabView
          embedded
          serverStatus={serverStatus}
          isBusy={isBusy}
          onStartRankedMatch={() => {
            setActiveSheet(null);
            onStartRankedMatch();
          }}
        />
      </RoyalSheetModal>

      <RoyalSheetModal
        open={activeSheet === 'profile'}
        onClose={() => setActiveSheet(null)}
        title="Profil Royal"
        kicker="Commandant"
      >
        <ProfileTabView
          embedded
          activeDeckSlot={activeDeckSlot}
          onOpenAuthModal={(m) => setAccountModalMode(m)}
          onOpenInventory={() => setActiveSheet('chests')}
          onOpenQuests={() => setActiveSheet('quests')}
          onOpenRanked={() => setActiveSheet('ranked')}
          onOpenSettings={() => setActiveSheet('settings')}
        />
      </RoyalSheetModal>

      <SettingsModal
        open={activeSheet === 'settings'}
        onClose={() => setActiveSheet(null)}
        serverStatus={serverStatus}
        onRetryServerCheck={onRetryServerCheck}
        onOpenAuthModal={(m) => setAccountModalMode(m)}
        onTestTagi={() => setTestTagiNonce((n) => (n ?? 0) + 1)}
      />

      <ChampionSheetModal
        cardId={inspectedCardId}
        onClose={() => setInspectedCardId(null)}
        currentDeck={activeDeck}
        activeDeckSlot={deckStore.activeIndex}
        playerCard={inspectedCardId ? cardStateMap.get(inspectedCardId) : undefined}
        hasProgression={Boolean(profile?.cards && profile.cards.length > 0)}
        royalGold={profile?.royalGold ?? 0}
        ownedSkinIds={ownedSkinIds}
        equippedSkins={equippedSkins}
        onUpgradeCard={profile ? upgradeCard : undefined}
        onEquipSkin={profile ? equipSkin : undefined}
        onReplaceInDeck={handleReplaceInActiveDeck}
        onChooseReplacementFromCollection={(slotIdx) => {
          setCardsInitialReplacementSlot(slotIdx);
          setActiveTab('cards');
        }}
        onOpenShop={() => setActiveTab('shop')}
      />

      {accountModalMode && (
        <AccountAuthModal
          initialMode={accountModalMode}
          onClose={() => setAccountModalMode(null)}
        />
      )}

      <TagiGuideOverlay
        suppressed={Boolean(activeSheet || inspectedCardId || accountModalMode)}
        forcedAnnouncement={
          testTagiNonce !== null
            ? { ...TAGI_TEST_ANNOUNCEMENT, id: `tagi_test_noel_${testTagiNonce}` }
            : null
        }
        onDismissForced={() => setTestTagiNonce(null)}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onOpenSettings={() => setActiveSheet('settings')}
      />
    </>
  );
}
