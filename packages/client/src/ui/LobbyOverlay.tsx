import { useEffect, useState } from 'react';
import {
  DECK_SIZE,
  getAverageDeckCost,
  getCharacterDef,
  getLeagueForTrophies,
  resolveCardPortraitArt,
  type ArenaId,
  type BotDifficulty,
  type QueueMode,
} from '@slop-royale/shared';
import type { StoredSession } from '../net/MultiplayerClient';
import { audioEngine } from '../audio/AudioEngine';
import { InstallBanner } from '../pwa/InstallBanner';
import { extractRoomCode } from '../utils/clipboard';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';
import { useProfile } from '../context/ProfileContext';
import { AudioToggleButton } from './AudioToggleButton';
import { AccountAuthModal, type AccountModalMode } from './AccountAuthModal';
import { ArenaSelector } from './ArenaSelector';
import { CardsTabView } from './CardsTabView';
import { ChestShelfWidget } from './ChestShelfWidget';
import { LobbyShell, type LobbyTabId } from './LobbyShell';
import { LeagueBadge } from './LeagueBadge';
import { ProfileBanner } from './ProfileBanner';
import { ProfileTabView } from './ProfileTabView';
import { PveTabView } from './PveTabView';
import { QuestsBannerWidget } from './QuestsBannerWidget';
import { QuestsTabView } from './QuestsTabView';
import { RankedTabView } from './RankedTabView';
import { ShopTabView } from './ShopTabView';

export type OnlineAction =
  | { kind: 'creating' }
  | { kind: 'joining'; code: string }
  | { kind: 'reconnecting'; code: string }
  | { kind: 'matchmaking'; mode: QueueMode };

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  selectedArenaId: ArenaId;
  onChangeArenaId: (arenaId: ArenaId) => void;
  activeDeck: string[];
  activeDeckSlot: number;
  onDeckUpdated?: (nextActiveDeck: string[]) => void;
  onStartSolo: () => void;
  onStartTraining: () => void;
  onStartQuickMatch: () => void;
  onStartRankedMatch: () => void;
  onStartPveStage: (stageId: string) => void;
  pveError?: string | null;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  serverStatus: 'checking' | 'online' | 'offline';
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
  { id: 'chill', label: 'Écuyer', hint: '2000 PV · Rythme posé' },
  { id: 'normal', label: 'Chevalier', hint: '2500 PV · Équilibré' },
  { id: 'hard', label: 'Roi', hint: '3000 PV · Contres vifs' },
  { id: 'god', label: 'Dieu', hint: '5000 PV · IA impitoyable' },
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
  onStartSolo,
  onStartTraining,
  onStartQuickMatch,
  onStartRankedMatch,
  onStartPveStage,
  pveError,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  serverStatus,
  queueSize,
  quickQueueSize,
  rankedQueueSize,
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
  const [activeTab, setActiveTab] = useState<LobbyTabId>('battle');
  const [questsReturnTab, setQuestsReturnTab] = useState<'battle' | 'profile'>('battle');
  const [accountModalMode, setAccountModalMode] = useState<AccountModalMode | null>(null);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [showJoinByCode, setShowJoinByCode] = useState(
    Boolean(initialJoinCode.trim())
  );
  const [soloSubTab, setSoloSubTab] = useState<'ai' | 'training'>('ai');
  const [searchElapsedSec, setSearchElapsedSec] = useState(0);
  const { profile, equippedSkins } = useProfile();
  const cardLevelMap = new Map(
    (profile?.cards ?? []).map((c) => [c.cardId, c.level] as const)
  );
  const avgCost = getAverageDeckCost(activeDeck);
  const myTrophies = profile?.trophies ?? 0;
  const myLeague = getLeagueForTrophies(myTrophies);
  const isBusy = onlineAction !== null;
  const isMatchmaking = onlineAction?.kind === 'matchmaking';
  const matchmakingMode: QueueMode =
    onlineAction?.kind === 'matchmaking' ? onlineAction.mode : 'quick';

  useEffect(() => {
    if (onlineAction !== null || onlineError !== null) {
      setActiveTab('battle');
    }
  }, [onlineAction, onlineError]);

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

  const actionLabel = onlineAction
    ? onlineAction.kind === 'creating'
      ? 'Création du salon…'
      : onlineAction.kind === 'reconnecting'
        ? `Reconnexion au salon ${onlineAction.code}…`
        : onlineAction.kind === 'joining'
          ? `Connexion au salon ${onlineAction.code}…`
          : null
    : null;

  return (
    <>
      <LobbyShell activeTab={activeTab} onChangeTab={setActiveTab}>
        {activeTab === 'battle' && (
          <>
            <ProfileBanner
              onOpenProfileTab={() => setActiveTab('profile')}
              onOpenBindModal={() => setAccountModalMode('bind')}
              onOpenLoginModal={() => setAccountModalMode('login')}
            />

            <QuestsBannerWidget
              onOpenQuests={() => {
                setQuestsReturnTab('battle');
                setActiveTab('quests');
              }}
            />

            <ChestShelfWidget />

            {/* Blason & Titre Hextech épuré */}
            <div className="relative flex flex-col items-center text-center gap-2 py-1">
              <div className="flex items-center justify-center gap-3">
                <img
                  src="/assets/ui/game-icon.png"
                  alt="Emblème Slop Royale"
                  className="w-11 h-11 rounded-xl border border-[#C8AA6E]/80 shadow-[0_6px_16px_rgba(0,0,0,0.65)] shrink-0"
                />
                <h1 className="font-royal font-black text-3xl sm:text-4xl tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-[#FAF0D7] via-[#C8AA6E] to-[#8E6225] drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] leading-none">
                  SLOP ROYALE
                </h1>
              </div>
              <div className="flex items-center justify-center gap-2">
                <span className="h-[1px] w-14 bg-gradient-to-r from-transparent to-[#C8AA6E]/80" />
                <span className="w-2 h-2 rotate-45 bg-[#0AC8B9] border border-[#FAF0D7] shadow-[0_0_8px_#0AC8B9]" />
                <span className="h-[1px] w-14 bg-gradient-to-l from-transparent to-[#C8AA6E]/80" />
              </div>
            </div>

        {/* Aperçu du Deck Actif */}
        <div className="royal-wood-panel rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E] truncate">
                Deck {activeDeckSlot + 1}
              </span>
              <span className="px-1.5 py-0.5 rounded-full royal-stone-bar flex items-center gap-1 font-royal font-black text-[10px] text-[#F0E6D2]">
                <BronzeCoinIcon className="w-2.5 h-2.5" />
                <span className="tabular-nums">{avgCost.toFixed(1)}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                setActiveTab('cards');
              }}
              className="px-3 py-1 rounded-lg royal-stone-bar font-royal font-black text-[11px] uppercase text-[#C8AA6E] hover:text-[#FAF0D7] cursor-pointer shrink-0"
            >
              Modifier
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            {activeDeck.map((cardId, idx) => {
              const def = getCharacterDef(cardId);
              return (
                <button
                  key={cardId}
                  type="button"
                  style={{ ['--stagger-delay' as string]: `${idx * 38}ms` }}
                  onClick={() => {
                    audioEngine.playUiClick();
                    setActiveTab('cards');
                  }}
                  className="relative h-[88px] flex flex-col justify-between royal-card-frame royal-card-press rounded-lg p-1 cursor-pointer hover:border-[#C8AA6E] ui-stagger-item"
                >
                  <span className="absolute -top-1.5 right-0.5 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9px] leading-none tabular-nums">
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-2.5 h-2.5" />
                  </span>

                  <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    <CardPortrait
                      cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                      alt={def.name}
                      badge={def.visuals.placeholder.badge}
                      sizes="76px"
                      fallbackClassName="text-[10px]"
                    />
                  </div>

                  <div className="mt-0.5 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/40 px-0.5 py-[1px] text-center leading-none">
                    <div className="font-royal font-black text-[8px] text-[#F0E6D2] truncate uppercase">
                      {def.name}
                    </div>
                  </div>

                  {profile && (
                    <span className="absolute -top-1.5 left-0.5 z-20 px-1 rounded bg-[#091428] border border-[#C8AA6E]/80 font-royal font-black text-[8px] text-[#FAF0D7] leading-tight tabular-nums">
                      N.{cardLevelMap.get(cardId) ?? 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Panneau Duel en Ligne (Partie Rapide + Défier un ami) */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
              Duel en Ligne (1v1)
            </span>

            <div className="flex items-center gap-1.5">
              {serverStatus === 'online' && queueSize > 0 && !isMatchmaking && (
                <span className="px-2 py-0.5 rounded-full bg-[#1C1408] border border-[#FACC15]/50 text-[#FEF08A] font-royal font-bold text-[10px] tabular-nums">
                  {queueSize} en file
                </span>
              )}

              {serverStatus === 'online' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0A323C] border border-[#0AC8B9]/65 text-[#CDFAFA] font-royal font-black text-[10px] uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0AC8B9] animate-pulse" />
                  En ligne
                </span>
              ) : serverStatus === 'checking' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full royal-stone-bar text-[#FEF08A] font-royal font-black text-[10px] uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FACC15] animate-pulse" />
                  Connexion…
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onRetryServerCheck}
                  title="Cliquer pour revérifier la connexion"
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#4C0519]/90 border border-[#FB7185]/60 text-[#FFE4E6] font-royal font-black text-[10px] uppercase cursor-pointer hover:brightness-110"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FB7185]" />
                  Indisponible
                </button>
              )}
            </div>
          </div>

          {/* Alerte claire si le serveur ne répond pas */}
          {serverStatus === 'offline' && (
            <div className="royal-crimson-banner rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-royal font-bold text-[11px] text-[#FFE4E6]">
                  Serveur multijoueur indisponible
                </div>
                <div className="text-[11px] text-[#FECDD3]/90 leading-snug">
                  Réessaie dans un instant ou joue en Solo contre l&apos;IA.
                </div>
              </div>
              <button
                type="button"
                onClick={onRetryServerCheck}
                className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase shrink-0 cursor-pointer"
              >
                Réessayer
              </button>
            </div>
          )}

          {/* Bannière de reprise si une session récente existe */}
          {storedSession && !isBusy && (
            <div className="royal-parchment rounded-xl p-2.5 flex items-center justify-between gap-2 border-[#0AC8B9]/45">
              <div className="min-w-0">
                <div className="font-royal font-bold text-[11px] text-[#0AC8B9] uppercase">
                  Salon {storedSession.code} en cours
                </div>
                <div className="text-[11px] text-[#A09B8C]">
                  Tu peux reprendre ton duel interrompu.
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onReconnectStoredSession(storedSession)}
                  className="px-2.5 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[10px] uppercase cursor-pointer"
                >
                  Reprendre
                </button>
                <button
                  type="button"
                  onClick={onDismissStoredSession}
                  aria-label="Ignorer la session"
                  className="w-7 h-7 rounded-lg royal-stone-bar font-bold text-xs text-[#A09B8C] hover:text-[#F0E6D2] cursor-pointer"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {/* État Matchmaking actif */}
          {isMatchmaking ? (
            <div className="royal-parchment rounded-xl p-3.5 space-y-3 border-[#0AC8B9]/65">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={[
                      'w-2.5 h-2.5 rounded-full animate-ping shrink-0',
                      matchmakingMode === 'ranked' ? 'bg-[#FACC15]' : 'bg-[#0AC8B9]',
                    ].join(' ')}
                  />
                  <span className="font-royal font-black text-xs uppercase tracking-wider text-[#CDFAFA] truncate">
                    {matchmakingMode === 'ranked'
                      ? 'Recherche Duel Classé…'
                      : 'Recherche Partie Rapide…'}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded royal-stone-bar font-royal font-black text-xs text-[#FACC15] tabular-nums shrink-0">
                  {formatSearchDuration(searchElapsedSec)}
                </span>
              </div>

              {matchmakingMode === 'ranked' && (
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <LeagueBadge leagueId={myLeague.id} size="xs" />
                  <span className="font-royal font-bold text-[#FACC15] tabular-nums">
                    Fenêtre ±{queueSearchWindow ?? 100} 🏆
                  </span>
                </div>
              )}

              <p className="text-[11px] text-[#A09B8C] leading-snug">
                {matchmakingMode === 'ranked'
                  ? queueWaitingCount > 1
                    ? `${queueWaitingCount} duellistes en file classée — appariement par trophées…`
                    : 'Recherche d’un adversaire proche en trophées. La fenêtre s’élargit automatiquement.'
                  : queueWaitingCount > 1
                    ? `${queueWaitingCount} joueurs dans la file — création du duel…`
                    : 'Dès qu’un autre joueur lance une Partie Rapide, le duel démarre automatiquement.'}
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClose();
                    onCancelOnlineAction();
                  }}
                  className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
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
                  className="py-2 px-3 rounded-xl royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer"
                >
                  Jouer vs IA
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Bouton principal unique (Point focal) : Partie Classée */}
              <button
                type="button"
                disabled={isBusy || !profile}
                onClick={() => {
                  audioEngine.playUiConfirm();
                  onStartRankedMatch();
                }}
                className="w-full py-3.5 px-4 rounded-xl royal-gold-btn flex items-center justify-between gap-2.5 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0 text-left">
                  <LeagueBadge leagueId={myLeague.id} size="sm" showLabel={false} />
                  <div className="min-w-0">
                    <div className="font-royal font-black text-sm uppercase tracking-wide leading-tight">
                      Partie Classée (Ranked)
                    </div>
                    <div className="text-[10.5px] font-bold text-[#3B2414] leading-tight truncate tabular-nums">
                      {myLeague.name} · {myTrophies} 🏆 · Max Niv. {myLeague.cardLevelCap}
                    </div>
                  </div>
                </div>
                {rankedQueueSize > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-[#091428]/90 border border-[#C8AA6E] font-royal font-black text-[9.5px] text-[#FAF0D7] tabular-nums shrink-0">
                    {rankedQueueSize} en file
                  </span>
                ) : (
                  <span className="font-royal font-black text-xs uppercase tracking-wider shrink-0">
                    Jouer →
                  </span>
                )}
              </button>

              {/* Boutons secondaires : Partie Rapide (Détente) + Défier un Ami */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    audioEngine.playUiConfirm();
                    onStartQuickMatch();
                  }}
                  className="py-2.5 px-2.5 rounded-xl royal-stone-bar font-royal font-black text-[11px] uppercase tracking-wide cursor-pointer flex flex-col items-center justify-center leading-tight"
                >
                  <span>Partie Rapide</span>
                  <span className="text-[9px] font-sans font-semibold text-[#0AC8B9] normal-case mt-0.5 tabular-nums">
                    Détente · 0 🏆
                    {quickQueueSize > 0 ? ` (${quickQueueSize})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    audioEngine.playUiConfirm();
                    onCreateOnlineRoom();
                  }}
                  className="py-2.5 px-2.5 rounded-xl royal-blue-btn font-royal font-black text-[11px] uppercase tracking-wide cursor-pointer flex flex-col items-center justify-center leading-tight"
                >
                  <span>Défier un Ami</span>
                  <span className="text-[9px] font-sans font-semibold text-[#CDFAFA]/85 normal-case mt-0.5">
                    Salon privé &amp; QR
                  </span>
                </button>
              </div>

              {/* Rejoindre via un code (replié par défaut pour épurer l'écran) */}
              {!showJoinByCode ? (
                <div className="flex justify-center pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setShowJoinByCode(true);
                    }}
                    className="px-3 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E] hover:text-[#FAF0D7] cursor-pointer"
                  >
                    Rejoindre via un code
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]/80">
                      Rejoindre un ami
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playUiClose();
                        setShowJoinByCode(false);
                      }}
                      className="text-[10px] font-royal font-bold uppercase text-[#A09B8C] hover:text-[#FAF0D7] cursor-pointer"
                    >
                      Masquer
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (joinCode.trim().length >= 4 && !isBusy) {
                        audioEngine.playUiConfirm();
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
                      placeholder="Code (K7M2) ou lien collé"
                      aria-label="Code du salon ou lien d'invitation"
                      className="flex-1 min-w-0 rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 font-royal font-black text-sm uppercase tracking-widest text-[#F0E6D2] placeholder:text-[#64748B] placeholder:tracking-normal placeholder:font-sans placeholder:font-medium placeholder:text-xs placeholder:normal-case focus:outline-none focus:border-[#0AC8B9] focus:shadow-[0_0_12px_rgba(10,200,185,0.28)]"
                    />
                    <button
                      type="submit"
                      disabled={isBusy || joinCode.trim().length < 4}
                      className="px-4 py-2 rounded-xl royal-blue-btn font-royal font-black text-xs uppercase cursor-pointer"
                    >
                      Rejoindre
                    </button>
                  </form>
                </div>
              )}
            </>
          )}

          {/* État de connexion en cours avec bouton Annuler */}
          {actionLabel && (
            <div className="royal-parchment rounded-xl px-3 py-2 flex items-center justify-between gap-2 border-[#0AC8B9]/55">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#0AC8B9] animate-pulse shrink-0" />
                <span className="text-xs font-bold text-[#CDFAFA] truncate">{actionLabel}</span>
              </div>
              <button
                type="button"
                onClick={onCancelOnlineAction}
                className="px-2.5 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#F0E6D2] shrink-0 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}

          {/* Erreur lisible avec fermeture */}
          {onlineError && (
            <div className="rounded-xl bg-[#4C0519]/90 border border-[#FB7185]/60 px-3 py-2 flex items-start justify-between gap-2 text-xs font-semibold text-[#FFE4E6]">
              <span>{onlineError}</span>
              <button
                type="button"
                onClick={onClearOnlineError}
                aria-label="Fermer l'erreur"
                className="text-[#FECDD3] hover:text-white font-bold leading-none px-1 cursor-pointer shrink-0"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Panneau Solo & Entraînement (carte unifiée) */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Mode Solo">
            <button
              type="button"
              role="tab"
              aria-selected={soloSubTab === 'ai'}
              onClick={() => {
                audioEngine.playUiClick();
                setSoloSubTab('ai');
              }}
              className={[
                'py-2 px-2.5 rounded-xl font-royal font-black text-[11px] uppercase cursor-pointer',
                soloSubTab === 'ai'
                  ? 'royal-blue-btn'
                  : 'royal-stone-bar text-[#A09B8C] hover:text-[#FAF0D7]',
              ].join(' ')}
            >
              Combat IA
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={soloSubTab === 'training'}
              onClick={() => {
                audioEngine.playUiClick();
                setSoloSubTab('training');
              }}
              className={[
                'py-2 px-2.5 rounded-xl font-royal font-black text-[11px] uppercase cursor-pointer',
                soloSubTab === 'training'
                  ? 'royal-training-btn'
                  : 'royal-stone-bar text-[#A09B8C] hover:text-[#FAF0D7]',
              ].join(' ')}
            >
              Entraînement
            </button>
          </div>

          {soloSubTab === 'ai' ? (
            <>
              <div className="royal-parchment rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                    Difficulté IA
                  </span>
                  <span
                    className={[
                      'text-xs font-semibold tabular-nums',
                      difficulty === 'god' ? 'text-[#FACC15]' : 'text-[#0AC8B9]',
                    ].join(' ')}
                  >
                    {DIFFICULTIES.find((d) => d.id === difficulty)?.hint}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DIFFICULTIES.map((d) => {
                    const active = d.id === difficulty;
                    const activeClass = d.id === 'god' ? 'royal-god-btn' : 'royal-blue-btn';
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          onChangeDifficulty(d.id);
                        }}
                        className={[
                          'py-2 px-2 rounded-lg font-royal font-bold text-[11px] uppercase cursor-pointer',
                          active
                            ? activeClass
                            : 'royal-stone-bar text-[#A09B8C] hover:text-[#F0E6D2]',
                        ].join(' ')}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>

                <ArenaSelector
                  selectedArenaId={selectedArenaId}
                  onSelectArena={onChangeArenaId}
                  compact
                />
              </div>

              <button
                type="button"
                onClick={onStartSolo}
                className="w-full py-2.5 px-4 rounded-xl royal-blue-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
              >
                Livrer Bataille (Solo)
              </button>
            </>
          ) : (
            <>
              <div className="royal-parchment rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                    Camp d&apos;Entraînement
                  </span>
                  <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#FACC15] tabular-nums">
                    1 Pont · 10 000 PV
                  </span>
                </div>
                <p className="text-xs text-[#A09B8C] leading-snug">
                  Teste ton deck et tes ultimes librement sans adversaire.
                </p>
              </div>
              <button
                type="button"
                onClick={onStartTraining}
                className="w-full py-2.5 px-4 rounded-xl royal-training-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
              >
                Lancer l&apos;Entraînement
              </button>
            </>
          )}
        </div>

          <InstallBanner />
        </>
      )}

      {activeTab === 'cards' && (
        <CardsTabView
          onDeckUpdated={onDeckUpdated}
          onOpenShop={() => setActiveTab('shop')}
        />
      )}

      {activeTab === 'shop' && <ShopTabView />}

      {activeTab === 'pve' && (
        <PveTabView
          activeDeck={activeDeck}
          serverStatus={serverStatus}
          isBusy={isBusy}
          pveError={pveError ?? null}
          onStartPveStage={onStartPveStage}
        />
      )}

      {activeTab === 'ranked' && (
        <RankedTabView
          serverStatus={serverStatus}
          isBusy={isBusy}
          onStartRankedMatch={onStartRankedMatch}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileTabView
          activeDeckSlot={activeDeckSlot}
          onOpenAuthModal={(m) => setAccountModalMode(m)}
          onOpenQuests={() => {
            setQuestsReturnTab('profile');
            setActiveTab('quests');
          }}
        />
      )}

      {activeTab === 'quests' && (
        <QuestsTabView onBack={() => setActiveTab(questsReturnTab)} />
      )}
    </LobbyShell>
      {accountModalMode && (
        <AccountAuthModal
          initialMode={accountModalMode}
          onClose={() => setAccountModalMode(null)}
        />
      )}
    </>
  );
}
