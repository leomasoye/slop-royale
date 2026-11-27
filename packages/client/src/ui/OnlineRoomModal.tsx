import { useEffect, useRef, useState } from 'react';
import type { ConnectionStatus } from '../net/MultiplayerClient';
import { copyToClipboard } from '../utils/clipboard';

interface OnlineRoomModalProps {
  roomCode: string;
  connectionStatus: ConnectionStatus;
  error: string | null;
  lanIps: string[];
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

export function OnlineRoomModal({
  roomCode,
  connectionStatus,
  error,
  lanIps,
  onCancel,
  onRetryCreate,
}: OnlineRoomModalProps) {
  const [copiedTarget, setCopiedTarget] = useState<'link' | 'code' | null>(null);
  const [manualCopyHint, setManualCopyHint] = useState(false);
  const [useLanHost, setUseLanHost] = useState(false);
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
      // User dismissed share sheet; keep modal interactive without overriding link copy
    }
  };

  const isError = connectionStatus === 'error' || error !== null;
  const isReconnecting = !isError && connectionStatus === 'reconnecting';
  const canNativeShare = typeof navigator.share === 'function';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/85 backdrop-blur-sm px-4 py-6 overflow-y-auto hex-backdrop-in">
      <div className="w-full max-w-sm royal-wood-panel rounded-2xl p-4 pt-5 space-y-3.5 hex-modal-in">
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
        ) : (
          <div className="royal-blue-btn rounded-xl py-2.5 px-4 text-center -mt-8">
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#0AC8B9] animate-ping" />
              <h2 className="font-royal font-black text-lg uppercase tracking-wider text-[#F0E6D2]">
                Salon Prêt
              </h2>
            </div>
            <p className="text-xs font-semibold text-[#CDFAFA]/90">
              Envoie le lien à ton ami pour lancer le duel
            </p>
          </div>
        )}

        {/* État des 2 joueurs */}
        <div className="grid grid-cols-2 gap-2">
          <div className="royal-parchment rounded-xl px-3 py-2 flex items-center gap-2 border-[#0AC8B9]/45">
            <span className="w-2 h-2 rounded-full bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9] shrink-0" />
            <div className="min-w-0">
              <div className="font-royal font-black text-[11px] uppercase text-[#F0E6D2] truncate">
                Toi
              </div>
              <div className="text-[10px] font-semibold text-[#0AC8B9]">Prêt</div>
            </div>
          </div>

          <div className="royal-parchment rounded-xl px-3 py-2 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#FACC15] animate-pulse shrink-0" />
            <div className="min-w-0">
              <div className="font-royal font-black text-[11px] uppercase text-[#C8AA6E] truncate">
                Adversaire
              </div>
              <div className="text-[10px] font-semibold text-[#A09B8C]">En attente…</div>
            </div>
          </div>
        </div>

        {/* Carte principale : Lien d'invitation direct + copie en 1 clic */}
        <div className="royal-parchment rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-bold text-[11px] uppercase tracking-wider text-[#C8AA6E]">
              Lien d’invitation direct
            </span>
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
                  Actuel
                </button>
                <button
                  type="button"
                  onClick={() => setUseLanHost(true)}
                  className={[
                    'px-1.5 py-0.5 rounded cursor-pointer transition',
                    useLanHost ? 'bg-[#0A323C] text-[#CDFAFA]' : 'text-[#A09B8C]',
                  ].join(' ')}
                >
                  Wi-Fi ({preferredLanIp})
                </button>
              </div>
            )}
          </div>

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
              {copiedTarget === 'link' ? '✓' : '📋'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="w-full py-3 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wide cursor-pointer"
          >
            {copiedTarget === 'link' ? '✓ Lien Copié !' : 'Copier le Lien'}
          </button>

          {manualCopyHint && (
            <div className="text-center text-[11px] font-semibold text-[#FEF08A]">
              Appuie sur Ctrl+C pour copier le lien sélectionné.
            </div>
          )}
        </div>

        {/* Code du salon en format compact */}
        <div className="royal-parchment rounded-xl px-3 py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
              Code du salon
            </div>
            <div className="font-royal font-black text-2xl tracking-[0.22em] text-[#0AC8B9] select-all leading-tight">
              {roomCode}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="px-3 py-2 rounded-xl royal-blue-btn font-royal font-bold text-xs uppercase shrink-0 cursor-pointer"
          >
            {copiedTarget === 'code' ? '✓ Copié' : 'Copier Code'}
          </button>
        </div>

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
              onClick={onCancel}
              className="py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
            >
              Retour au menu
            </button>
          </div>
        ) : canNativeShare ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="py-2.5 px-3 rounded-xl royal-blue-btn font-royal font-bold text-xs uppercase cursor-pointer"
            >
              Partager…
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
            >
              Quitter
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 px-3 rounded-xl royal-stone-bar font-royal font-bold text-xs uppercase text-[#F0E6D2] cursor-pointer"
          >
            Quitter le salon
          </button>
        )}
      </div>
    </div>
  );
}
