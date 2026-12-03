import { useEffect, useState } from 'react';
import {
  DECK_SIZE,
  getAllCharacters,
  getAverageDeckCost,
  getCharacterDef,
  type BotDifficulty,
} from '@slop-royale/shared';
import type { StoredSession } from '../net/MultiplayerClient';
import { InstallBanner } from '../pwa/InstallBanner';
import { extractRoomCode } from '../utils/clipboard';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';
import { AudioToggleButton } from './AudioToggleButton';
import { LobbyShell, type LobbyTabId } from './LobbyShell';

export type OnlineAction =
  | { kind: 'creating' }
  | { kind: 'joining'; code: string }
  | { kind: 'reconnecting'; code: string }
  | { kind: 'matchmaking' };

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  activeDeck: string[];
  activeDeckSlot: number;
  onOpenDeckBuilder: () => void;
  onStartSolo: () => void;
  onStartTraining: () => void;
  onStartQuickMatch: () => void;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  serverStatus: 'checking' | 'online' | 'offline';
  queueSize: number;
  queueWaitingCount: number;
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
  activeDeck,
  activeDeckSlot,
  onOpenDeckBuilder,
  onStartSolo,
  onStartTraining,
  onStartQuickMatch,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  serverStatus,
  queueSize,
  queueWaitingCount,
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
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [searchElapsedSec, setSearchElapsedSec] = useState(0);
  const avgCost = getAverageDeckCost(activeDeck);
  const isBusy = onlineAction !== null;
  const isMatchmaking = onlineAction?.kind === 'matchmaking';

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

  const allCharacters = getAllCharacters();

  return (
    <LobbyShell activeTab={activeTab} onChangeTab={setActiveTab}>
      {activeTab === 'battle' && (
        <>
          {/* Blason & Titre Hextech */}
          <div className="relative text-center space-y-2">
            <AudioToggleButton className="absolute right-0 top-0" />
            <div className="inline-flex items-center gap-2 royal-stone-bar px-3 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]" />
              <span className="font-royal font-bold text-[10px] uppercase tracking-[0.16em] text-[#C8AA6E]">
                1 Donjon · 2 Ponts · {DECK_SIZE} Cartes
            </span>
          </div>

          <div className="relative py-1">
            <h1 className="font-royal font-black text-3xl sm:text-4xl tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-[#FAF0D7] via-[#C8AA6E] to-[#8E6225] drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] leading-none">
              SLOP ROYALE
            </h1>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="h-[1px] w-14 bg-gradient-to-r from-transparent to-[#C8AA6E]/80" />
              <span className="w-2 h-2 rotate-45 bg-[#0AC8B9] border border-[#FAF0D7] shadow-[0_0_8px_#0AC8B9]" />
              <span className="h-[1px] w-14 bg-gradient-to-l from-transparent to-[#C8AA6E]/80" />
            </div>
          </div>

          <p className="text-sm font-medium text-[#A09B8C] leading-snug">
            Maîtrise tes pièces de bronze, contrôle les ponts et brise le bastion adverse.
          </p>
        </div>

        {/* Aperçu du Deck Actif */}
        <div className="royal-wood-panel rounded-2xl p-3 space-y-2.5">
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
              onClick={onOpenDeckBuilder}
              className="px-3 py-1 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer shrink-0"
            >
              Modifier
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {activeDeck.map((cardId) => {
              const def = getCharacterDef(cardId);
              return (
                <button
                  key={cardId}
                  type="button"
                  onClick={onOpenDeckBuilder}
                  className="relative h-[88px] flex flex-col justify-between royal-card-frame rounded-lg p-1 cursor-pointer hover:border-[#C8AA6E] transition"
                >
                  <span className="absolute -top-1.5 right-0.5 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9px] leading-none">
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-2.5 h-2.5" />
                  </span>

                  <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    <CardPortrait
                      cardArt={def.visuals.cardArt}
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
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0AC8B9] animate-ping shrink-0" />
                  <span className="font-royal font-black text-xs uppercase tracking-wider text-[#CDFAFA] truncate">
                    Recherche d&apos;adversaire…
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded royal-stone-bar font-royal font-black text-xs text-[#FACC15] tabular-nums shrink-0">
                  {formatSearchDuration(searchElapsedSec)}
                </span>
              </div>

              <p className="text-[11px] text-[#A09B8C] leading-snug">
                {queueWaitingCount > 1
                  ? `${queueWaitingCount} joueurs dans la file — création du duel…`
                  : 'Dès qu’un autre joueur lance une Partie Rapide, le duel démarre automatiquement.'}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onCancelOnlineAction}
                  className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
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
              {/* Boutons principaux : Partie Rapide + Défier un Ami */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onStartQuickMatch}
                  className="py-3 px-2.5 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-xs uppercase tracking-wide cursor-pointer disabled:opacity-60"
                >
                  Partie Rapide
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onCreateOnlineRoom}
                  className="py-3 px-2.5 rounded-xl royal-blue-btn font-royal font-black text-xs uppercase tracking-wide cursor-pointer disabled:opacity-60"
                >
                  Défier un Ami
                </button>
              </div>
              <p className="text-center text-[11px] text-[#A09B8C] -mt-1">
                Matchmaking auto en 1 clic ou salon privé par lien &amp; QR code
              </p>

              {/* Séparateur clair */}
              <div className="flex items-center gap-2">
                <span className="h-[1px] flex-1 bg-[#785A28]/50" />
                <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]/80">
                  ou rejoindre un ami
                </span>
                <span className="h-[1px] flex-1 bg-[#785A28]/50" />
              </div>

              {/* Rejoindre via code ou lien collé */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim().length >= 4 && !isBusy) {
                    onJoinOnlineRoom(joinCode.trim());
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
                  className="px-4 py-2 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50"
                >
                  Rejoindre
                </button>
              </form>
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

        {/* Panneau Solo contre l'IA */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="royal-parchment rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Combat Solo (IA)
              </span>
              <span
                className={[
                  'text-xs font-semibold',
                  difficulty === 'god' ? 'text-[#FACC15]' : 'text-[#0AC8B9]',
                ].join(' ')}
              >
                {DIFFICULTIES.find((d) => d.id === difficulty)?.hint}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DIFFICULTIES.map((d) => {
                const active = d.id === difficulty;
                const activeClass = d.id === 'god' ? 'royal-god-btn' : 'royal-blue-btn';
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onChangeDifficulty(d.id)}
                    className={[
                      'py-2 px-2 rounded-lg font-royal font-bold text-[11px] uppercase transition cursor-pointer',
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
          </div>

          <button
            type="button"
            onClick={onStartSolo}
            className="w-full py-3 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            Livrer Bataille (Solo)
          </button>
        </div>

        {/* Panneau Camp d'Entraînement (Sans adversaire · 1 Pont · 10 000 PV) */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
              Camp d&apos;Entraînement
            </span>
            <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#FACC15]">
              1 Pont · 10 000 PV
            </span>
          </div>
          <p className="text-xs text-[#A09B8C] leading-snug">
            Teste ton deck et tes ultimes librement sans adversaire.
          </p>
          <button
            type="button"
            onClick={onStartTraining}
            className="w-full py-2.5 px-4 rounded-xl royal-training-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            Lancer l&apos;Entraînement
          </button>
        </div>

          <InstallBanner />
        </>
      )}

      {activeTab === 'cards' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
                Grimoire des Cartes
              </h2>
              <p className="text-xs text-[#A09B8C]">
                {allCharacters.length} champions disponibles · Deck {activeDeckSlot + 1} actif
              </p>
            </div>
            <AudioToggleButton />
          </div>

          <div className="royal-wood-panel rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Deck Actif ({avgCost.toFixed(1)} bronze)
              </span>
              <button
                type="button"
                onClick={onOpenDeckBuilder}
                className="px-3 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer"
              >
                Gérer mes 3 Decks
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {activeDeck.map((cardId) => {
                const def = getCharacterDef(cardId);
                return (
                  <button
                    key={cardId}
                    type="button"
                    onClick={onOpenDeckBuilder}
                    className="relative h-[88px] flex flex-col justify-between royal-card-frame rounded-lg p-1 cursor-pointer hover:border-[#C8AA6E] transition"
                  >
                    <span className="absolute -top-1.5 right-0.5 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9px] leading-none">
                      <span>{def.cost}</span>
                      <BronzeCoinIcon className="w-2.5 h-2.5" />
                    </span>
                    <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                      <CardPortrait
                        cardArt={def.visuals.cardArt}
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
                  </button>
                );
              })}
            </div>
          </div>

          <div className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Collection Royale
              </span>
              <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9]">
                Niveaux &amp; Coffres · Phase 2
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {allCharacters.map((def) => {
                const inDeck = activeDeck.includes(def.id);
                return (
                  <div
                    key={def.id}
                    className={[
                      'relative h-[104px] flex flex-col justify-between rounded-lg p-1',
                      inDeck ? 'royal-card-frame-selected' : 'royal-card-frame',
                    ].join(' ')}
                  >
                    <span className="absolute -top-1.5 right-0.5 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9px] leading-none">
                      <span>{def.cost}</span>
                      <BronzeCoinIcon className="w-2.5 h-2.5" />
                    </span>
                    <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                      <CardPortrait
                        cardArt={def.visuals.cardArt}
                        alt={def.name}
                        badge={def.visuals.placeholder.badge}
                        sizes="96px"
                        fallbackClassName="text-[11px]"
                      />
                    </div>
                    <div className="mt-0.5 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/40 px-1 py-[2px] text-center leading-none">
                      <div className="font-royal font-black text-[9px] text-[#F0E6D2] truncate uppercase">
                        {def.name}
                      </div>
                      <div className="text-[8px] text-[#A09B8C] truncate">{def.roleTag}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {activeTab === 'pve' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
                Campagne Solo PvE
              </h2>
              <p className="text-xs text-[#A09B8C]">
                Défense par vagues &amp; Grands Boss de donjon
              </p>
            </div>
            <AudioToggleButton />
          </div>

          <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
            <div className="royal-parchment rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-xs uppercase text-[#C8AA6E]">
                  Épreuves &amp; Boss Chronométrés
                </span>
                <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#FACC15]">
                  Phase 5
                </span>
              </div>
              <p className="text-xs text-[#A09B8C] leading-relaxed">
                Les vagues PvE et boss multi-phases server-authoritative arriveront après les arènes et la progression. En attendant, affronte l&apos;IA ou teste tes decks au Camp d&apos;Entraînement.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onStartSolo}
                className="py-2.5 px-3 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer"
              >
                Duel vs IA
              </button>
              <button
                type="button"
                onClick={onStartTraining}
                className="py-2.5 px-3 rounded-xl royal-training-btn font-royal font-black text-xs uppercase cursor-pointer"
              >
                Entraînement
              </button>
            </div>
          </div>
        </>
      )}

      {activeTab === 'ranked' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
                Arène Classée
              </h2>
              <p className="text-xs text-[#A09B8C]">
                Ligues royales, trophées &amp; classement mondial
              </p>
            </div>
            <AudioToggleButton />
          </div>

          <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
            <div className="royal-parchment rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-xs uppercase text-[#C8AA6E]">
                  Saison Classée &amp; Ligues
                </span>
                <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9]">
                  Phase 4
                </span>
              </div>
              <p className="text-xs text-[#A09B8C] leading-relaxed">
                La file Ranked par trophées, les ligues avec plafonds de niveau et le classement en direct seront activés en Phase 4.
              </p>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={onStartQuickMatch}
              className="w-full py-3 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              Lancer une Partie Rapide (1v1)
            </button>
          </div>
        </>
      )}

      {activeTab === 'profile' && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
                Profil Royal
              </h2>
              <p className="text-xs text-[#A09B8C]">
                Identité de commandant &amp; sauvegarde cloud
              </p>
            </div>
            <AudioToggleButton />
          </div>

          <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
            <div className="royal-parchment rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-xs uppercase text-[#C8AA6E]">
                  Compte Invité &amp; Liaison
                </span>
                <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase text-[#0AC8B9]">
                  Phase 1
                </span>
              </div>
              <p className="text-xs text-[#A09B8C] leading-relaxed">
                Ton profil invité instantané (cookies HttpOnly sécurisés), la liaison de compte et la synchronisation cloud de tes decks sur Cloudflare D1 arrivent dès la Phase 1.
              </p>
            </div>

            <div className="royal-stone-bar rounded-xl px-3 py-2.5 flex items-center justify-between">
              <span className="font-royal font-bold text-xs text-[#F0E6D2]">
                Decks locaux sauvegardés
              </span>
              <span className="font-royal font-black text-xs text-[#0AC8B9]">
                Deck {activeDeckSlot + 1} / 3
              </span>
            </div>
          </div>
        </>
      )}
    </LobbyShell>
  );
}
