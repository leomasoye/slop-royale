import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  getArenaDef,
  getCharacterDef,
  resolveCardPortraitArt,
  type ArenaId,
  type RoomMode,
  type RoomPhase,
  type TeamId,
} from '@slop-royale/shared';
import type { ConnectionStatus } from '../net/MultiplayerClient';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { copyToClipboard } from '../utils/clipboard';
import { ArenaSelector } from './ArenaSelector';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';

interface OnlineRoomModalProps {
  roomCode: string;
  roomMode: RoomMode;
  roomArenaId: ArenaId;
  roomLevelCap?: number | null;
  roomPhase: RoomPhase;
  playerCount: number;
  myTeam: TeamId;
  readyTeams: TeamId[];
  countdownSec: number | null;
  pingMs: number | null;
  activeDeck: string[];
  connectionStatus: ConnectionStatus;
  error: string | null;
  lanIps: string[];
  opponentLeftNotice: boolean;
  onToggleReady: (nextReady: boolean) => void;
  onSelectArena: (arenaId: ArenaId) => void;
  onOpenDeckBuilder: () => void;
  onCancel: () => void;
  onRetryCreate: () => void;
}

function isLocalOrVirtualHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('192.168.56.')
  );
}

function getPingColorClass(pingMs: number): string {
  if (pingMs < 80) return 'text-[#0AC8B9] border-[#0AC8B9]/55 bg-[#0A323C]';
  if (pingMs <= 160) return 'text-[#FACC15] border-[#FACC15]/55 bg-[#271C06]';
  return 'text-[#FB7185] border-[#FB7185]/55 bg-[#4C0519]/80';
}

export function OnlineRoomModal({
  roomCode,
  roomMode,
  roomArenaId,
  roomLevelCap = null,
  roomPhase,
  playerCount,
  myTeam,
  readyTeams,
  countdownSec,
  pingMs,
  activeDeck,
  connectionStatus,
  error,
  lanIps,
  opponentLeftNotice,
  onToggleReady,
  onSelectArena,
  onOpenDeckBuilder,
  onCancel,
  onRetryCreate,
}: OnlineRoomModalProps) {
  const { equippedSkins } = useProfile();
  const [copiedTarget, setCopiedTarget] = useState<'link' | 'code' | null>(null);
  const [manualCopyHint, setManualCopyHint] = useState(false);
  const [useLanHost, setUseLanHost] = useState(true);
  const [shareTab, setShareTab] = useState<'link' | 'qr'>('link');
  const [showShareWhenFull, setShowShareWhenFull] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const currentOriginUrl = `${window.location.origin}/?room=${roomCode}`;
  const preferredLanIp = lanIps[0];
  const showLanToggle =
    Boolean(preferredLanIp) &&
    preferredLanIp !== window.location.hostname &&
    isLocalOrVirtualHost(window.location.hostname);

  const portSegment = window.location.port ? `:${window.location.port}` : '';
  const lanUrl = preferredLanIp
    ? `${window.location.protocol}//${preferredLanIp}${portSegment}/?room=${roomCode}`
    : currentOriginUrl;

  const shareUrl = showLanToggle && useLanHost ? lanUrl : currentOriginUrl;

  useEffect(() => {
    if (shareTab !== 'qr') return;
    let active = true;
    void QRCode.toDataURL(shareUrl, {
      width: 196,
      margin: 2,
      color: { dark: '#091428', light: '#FAF0D7' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [shareUrl, shareTab]);

  const triggerFeedback = (target: 'link' | 'code') => {
    setCopiedTarget(target);
    setManualCopyHint(false);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setCopiedTarget(null);
    }, 2500);
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      triggerFeedback('link');
    } else {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
      setManualCopyHint(true);
    }
  };

  const handleCopyCode = async () => {
    const ok = await copyToClipboard(roomCode);
    if (ok) {
      triggerFeedback('code');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator.share !== 'function') {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: 'Slop Royale — Duel 1v1',
        text: `Rejoins mon salon Slop Royale (${roomCode}) !`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const enemyTeam: TeamId = myTeam === 0 ? 1 : 0;
  const myReady = readyTeams.includes(myTeam);
  const opponentReady = readyTeams.includes(enemyTeam);
  const isError = connectionStatus === 'error' || error !== null;
  const isReconnecting = !isError && connectionStatus === 'reconnecting';
  const isCountdown = !isError && !isReconnecting && roomPhase === 'countdown';
  const canNativeShare = typeof navigator.share === 'function';
  const showShareCard =
    !isError &&
    roomMode === 'private' &&
    roomPhase !== 'countdown' &&
    (playerCount < 2 || showShareWhenFull);

  let readyHint: string;
  if (roomPhase === 'countdown') {
    readyHint = 'Tous les joueurs sont prêts ! Prépare-toi au duel…';
  } else if (opponentLeftNotice) {
    readyHint = 'Ton adversaire a quitté le salon.';
  } else if ((roomMode === 'quick' || roomMode === 'ranked') && playerCount < 2) {
    readyHint = 'Connexion de ton adversaire au salon…';
  } else if (playerCount < 2) {
    readyHint = 'Envoie le lien ou le QR code, puis clique sur « Je suis Prêt ! ».';
  } else if (opponentReady && !myReady) {
    readyHint = 'Ton adversaire est prêt — clique sur « Je suis Prêt ! » pour lancer !';
  } else if (myReady && !opponentReady) {
    readyHint = 'Tu es prêt — en attente de la confirmation adverse…';
  } else {
    readyHint = 'Les deux joueurs doivent cliquer sur « Je suis Prêt ! » pour démarrer.';
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/85 backdrop-blur-sm px-4 py-6 overflow-y-auto hex-backdrop-in">
      <div className="w-full max-w-sm royal-wood-panel rounded-2xl p-4 pt-5 space-y-3 hex-modal-in">
        {/* Bannière dynamique d'état du salon */}
        {isError ? (
          <div className="royal-crimson-banner rounded-xl py-2.5 px-4 text-center -mt-8">
            <h2 className="font-royal font-black text-base uppercase tracking-wider text-[#FFE4E6]">
              Connexion Perdue
            </h2>
            <p className="text-xs font-semibold text-[#FECDD3] mt-0.5">
              {error ?? 'Impossible de maintenir la connexion au salon.'}
            </p>
          </div>
        ) : isReconnecting ? (
          <div className="royal-stone-bar border-[#FACC15]/70 rounded-xl py-2.5 px-4 text-center -mt-8">
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#FACC15] animate-pulse" />
              <h2 className="font-royal font-black text-base uppercase tracking-wider text-[#FEF08A]">
                Reconnexion…
              </h2>
            </div>
            <p className="text-xs font-semibold text-[#E2D9C5]">
              Rétablissement de la connexion au serveur
            </p>
          </div>
        ) : isCountdown ? (
          <div className="royal-gold-btn rounded-xl py-2.5 px-4 text-center -mt-8">
            <h2
              key={countdownSec ?? 'go'}
              className="font-royal font-black text-xl uppercase tracking-wider text-[#091428] royal-countdown-tick tabular-nums"
            >
              Duel dans {countdownSec ?? 1}…
            </h2>
            <p className="text-xs font-bold text-[#3B2414]">
              Les deux duellistes sont prêts !
            </p>
          </div>
        ) : (
          <div className="royal-blue-btn rounded-xl py-2.5 px-4 text-center -mt-8">
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#0AC8B9] animate-ping" />
              <h2 className="font-royal font-black text-base uppercase tracking-wider text-[#F0E6D2]">
                {roomMode === 'ranked'
                  ? 'Duel Classé · Trouvé !'
                  : roomMode === 'quick'
                    ? 'Partie Rapide · Trouvé !'
                    : playerCount === 2
                      ? `Salon ${roomCode} · 2/2`
                      : `Salon ${roomCode} · Prêt`}
              </h2>
            </div>
            <p className="text-xs font-semibold text-[#CDFAFA]/90">
              {playerCount === 2
                ? 'Vérifie ton deck et confirme pour lancer'
                : 'En attente de ton adversaire'}
            </p>
          </div>
        )}

        {/* Barre méta : Mode + Ping */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
            {roomMode === 'ranked'
              ? `Match Classé${roomLevelCap ? ` · Plafond Niv. ${roomLevelCap}` : ''}`
              : roomMode === 'quick'
                ? 'Matchmaking 1v1'
                : `Salon privé · ${roomCode}`}
          </span>
          {pingMs !== null && (
            <span
              className={[
                'px-2 py-0.5 rounded-full border font-royal font-bold text-[10px] tabular-nums',
                getPingColorClass(pingMs),
              ].join(' ')}
            >
              {pingMs} ms
            </span>
          )}
        </div>

        {/* État des 2 joueurs */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className={[
              'royal-parchment rounded-xl px-3 py-2 flex items-center gap-2',
              myReady ? 'border-[#0AC8B9]/75' : 'border-[#C8AA6E]/40',
            ].join(' ')}
          >
            <span
              className={[
                'w-2 h-2 rounded-full shrink-0',
                myReady
                  ? 'bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]'
                  : 'bg-[#FACC15] animate-pulse',
              ].join(' ')}
            />
            <div className="min-w-0">
              <div className="font-royal font-black text-[11px] uppercase text-[#F0E6D2] truncate">
                Toi
              </div>
              <div
                className={[
                  'text-[10px] font-semibold',
                  myReady ? 'text-[#0AC8B9]' : 'text-[#FEF08A]',
                ].join(' ')}
              >
                {myReady ? 'Prêt ✓' : 'En préparation'}
              </div>
            </div>
          </div>

          <div
            className={[
              'royal-parchment rounded-xl px-3 py-2 flex items-center gap-2',
              opponentReady ? 'border-[#0AC8B9]/75' : '',
            ].join(' ')}
          >
            <span
              className={[
                'w-2 h-2 rounded-full shrink-0',
                playerCount < 2
                  ? 'bg-[#64748B]'
                  : opponentReady
                    ? 'bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]'
                    : 'bg-[#FACC15] animate-pulse',
              ].join(' ')}
            />
            <div className="min-w-0">
              <div className="font-royal font-black text-[11px] uppercase text-[#C8AA6E] truncate">
                Adversaire
              </div>
              <div
                className={[
                  'text-[10px] font-semibold',
                  playerCount < 2
                    ? 'text-[#A09B8C]'
                    : opponentReady
                      ? 'text-[#0AC8B9]'
                      : 'text-[#FEF08A]',
                ].join(' ')}
              >
                {playerCount < 2
                  ? 'En attente…'
                  : opponentReady
                    ? 'Prêt ✓'
                    : 'Connecté'}
              </div>
            </div>
          </div>
        </div>

        {/* Toggle compact pour réafficher le partage quand le salon privé est déjà 2/2 */}
        {!isError && roomMode === 'private' && playerCount === 2 && roomPhase !== 'countdown' && (
          <button
            type="button"
            onClick={() => setShowShareWhenFull((v) => !v)}
            className="w-full py-1.5 px-3 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E] cursor-pointer"
          >
            {showShareWhenFull ? 'Masquer le lien / QR code' : `Code salon : ${roomCode} (Partager)`}
          </button>
        )}

        {/* Carte de partage : Lien, Code & QR Code */}
        {showShareCard && (
          <div className="royal-parchment rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[#050B16] border border-[#785A28]/70 p-0.5 text-[10px] font-royal font-bold uppercase">
                <button
                  type="button"
                  onClick={() => setShareTab('link')}
                  className={[
                    'px-2 py-1 rounded cursor-pointer transition',
                    shareTab === 'link' ? 'bg-[#0A323C] text-[#CDFAFA]' : 'text-[#A09B8C]',
                  ].join(' ')}
                >
                  Lien &amp; Code
                </button>
                <button
                  type="button"
                  onClick={() => setShareTab('qr')}
                  className={[
                    'px-2 py-1 rounded cursor-pointer transition',
                    shareTab === 'qr' ? 'bg-[#0A323C] text-[#CDFAFA]' : 'text-[#A09B8C]',
                  ].join(' ')}
                >
                  QR Code
                </button>
              </div>

              {showLanToggle && preferredLanIp && (
                <div className="inline-flex rounded-lg bg-[#050B16] border border-[#785A28]/70 p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setUseLanHost(false)}
                    className={[
                      'px-1.5 py-0.5 rounded cursor-pointer transition',
                      !useLanHost ? 'bg-[#0A323C] text-[#CDFAFA]' : 'text-[#A09B8C]',
                    ].join(' ')}
                  >
                    Local
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLanHost(true)}
                    className={[
                      'px-1.5 py-0.5 rounded cursor-pointer transition',
                      useLanHost ? 'bg-[#0A323C] text-[#CDFAFA]' : 'text-[#A09B8C]',
                    ].join(' ')}
                  >
                    Wi-Fi
                  </button>
                </div>
              )}
            </div>

            {shareTab === 'link' ? (
              <>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={linkInputRef}
                    type="text"
                    readOnly
                    value={shareUrl}
                    onClick={(e) => e.currentTarget.select()}
                    aria-label="Lien d'invitation direct"
                    className="flex-1 min-w-0 rounded-lg bg-[#050B16] border border-[#785A28]/80 px-2.5 py-2 text-xs font-medium text-[#CDFAFA] select-all focus:outline-none focus:border-[#0AC8B9]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    title="Copier le lien"
                    aria-label="Copier le lien"
                    className="px-2.5 py-2 rounded-lg royal-stone-bar text-xs font-bold text-[#F0E6D2] shrink-0 cursor-pointer"
                  >
                    {copiedTarget === 'link' ? '✓' : 'Copier'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#050B16]/85 border border-[#785A28]/55 px-3 py-2">
                  <div>
                    <div className="font-royal font-bold text-[9px] uppercase tracking-wider text-[#C8AA6E]">
                      Code du salon
                    </div>
                    <div className="font-royal font-black text-xl tracking-[0.22em] text-[#0AC8B9] select-all leading-tight">
                      {roomCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase cursor-pointer"
                    >
                      {copiedTarget === 'code' ? '✓ Copié' : 'Copier'}
                    </button>
                    {canNativeShare && (
                      <button
                        type="button"
                        onClick={() => void handleNativeShare()}
                        className="px-2.5 py-1.5 rounded-lg royal-blue-btn font-royal font-bold text-[10px] uppercase cursor-pointer"
                      >
                        Partager
                      </button>
                    )}
                  </div>
                </div>

                {manualCopyHint && (
                  <div className="text-center text-[11px] font-semibold text-[#FEF08A]">
                    Appuie sur Ctrl+C pour copier le lien sélectionné.
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 py-1">
                <div className="p-2 rounded-xl bg-[#FAF0D7] border-2 border-[#C8AA6E] shadow-[0_6px_18px_rgba(0,0,0,0.55)]">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR code du salon ${roomCode}`}
                      className="w-44 h-44 block rounded"
                    />
                  ) : (
                    <div className="w-44 h-44 flex items-center justify-center text-xs font-bold text-[#091428]">
                      Génération…
                    </div>
                  )}
                </div>
                <p className="text-center text-[11px] font-medium text-[#A09B8C]">
                  Scanne avec un téléphone pour rejoindre le salon <strong className="text-[#0AC8B9]">{roomCode}</strong>
                </p>
              </div>
            )}
          </div>
        )}

        {/* Arène du duel classé (lecture seule) */}
        {!isError && roomMode === 'ranked' && (() => {
          const arena = getArenaDef(roomArenaId);
          return (
            <div className="royal-parchment rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                  Arène du Duel Classé
                </div>
                <div className="font-royal font-black text-xs text-[#FAF0D7] truncate">
                  {arena.name} · {arena.bridges.length}{' '}
                  {arena.bridges.length > 1 ? 'ponts' : 'pont'}
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded bg-[#060D1A]/85 border border-[#785A28]/50 text-[10px] font-bold shrink-0"
                style={{ color: arena.visualTheme.accentHex }}
              >
                {arena.visualTheme.badgeLabel}
              </span>
            </div>
          );
        })()}

        {/* Sélecteur d'arène pour Salon Privé */}
        {!isError && roomMode === 'private' && (
          <div className="royal-parchment rounded-xl p-3">
            {myTeam === 0 ? (
              <ArenaSelector
                selectedArenaId={roomArenaId}
                onSelectArena={onSelectArena}
                disabled={isCountdown || roomPhase !== 'waiting'}
                compact
              />
            ) : (
              (() => {
                const arena = getArenaDef(roomArenaId);
                return (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                        Arène choisie par l&apos;hôte
                      </div>
                      <div className="font-royal font-black text-xs text-[#FAF0D7] truncate">
                        {arena.name} · {arena.bridges.length} {arena.bridges.length > 1 ? 'ponts' : 'pont'}
                      </div>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded bg-[#060D1A]/85 border border-[#785A28]/50 text-[10px] font-bold shrink-0"
                      style={{ color: arena.visualTheme.accentHex }}
                    >
                      {arena.visualTheme.badgeLabel}
                    </span>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Deck actif + bouton Prêt */}
        {!isError && (
          <div className="royal-parchment rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Ton deck pour ce duel
              </span>
              <button
                type="button"
                disabled={isCountdown}
                onClick={onOpenDeckBuilder}
                className="px-2.5 py-1 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#F0E6D2] cursor-pointer disabled:opacity-50"
              >
                Modifier Deck
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {activeDeck.map((cardId) => {
                const def = getCharacterDef(cardId);
                return (
                  <button
                    key={cardId}
                    type="button"
                    disabled={isCountdown}
                    onClick={onOpenDeckBuilder}
                    className="relative h-16 flex flex-col justify-between royal-card-frame rounded-lg p-0.5 cursor-pointer hover:border-[#C8AA6E] disabled:opacity-80"
                  >
                    <span className="absolute -top-1 right-0 z-20 px-1 h-3.5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[8px] leading-none">
                      <span>{def.cost}</span>
                      <BronzeCoinIcon className="w-2 h-2" />
                    </span>
                    <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                      <CardPortrait
                        cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                        alt={def.name}
                        badge={def.visuals.placeholder.badge}
                        sizes="56px"
                        fallbackClassName="text-[9px]"
                      />
                    </div>
                    <div className="mt-0.5 w-full rounded-sm bg-[#091428]/95 px-0.5 text-center leading-none">
                      <div className="font-royal font-black text-[7px] text-[#F0E6D2] truncate uppercase">
                        {def.name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isCountdown}
              onClick={() => {
                if (!myReady) {
                  audioEngine.playUiConfirm();
                } else {
                  audioEngine.playUiClose();
                }
                onToggleReady(!myReady);
              }}
              className={[
                'w-full py-3 px-4 rounded-xl font-royal font-black text-sm uppercase tracking-wider cursor-pointer tabular-nums',
                myReady ? 'royal-blue-btn' : 'royal-gold-btn',
              ].join(' ')}
            >
              {isCountdown
                ? `Lancement dans ${countdownSec ?? 1}…`
                : myReady
                  ? 'Prêt ✓ (Annuler)'
                  : 'Je suis Prêt !'}
            </button>

            <p className="text-center text-[11px] font-medium text-[#A09B8C] leading-snug">
              {readyHint}
            </p>
          </div>
        )}

        {/* Actions inférieures */}
        {isError ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRetryCreate}
              className="py-2.5 px-3 rounded-xl royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer"
            >
              Recréer un salon
            </button>
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClose();
                onCancel();
              }}
              className="py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
            >
              Retour au menu
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClose();
              onCancel();
            }}
            className="w-full py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
          >
            Quitter le salon
          </button>
        )}
      </div>
    </div>
  );
}
