import { useEffect, useState } from 'react';
import { DEFAULT_AVATAR_ID, resolveAvatarVisual } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import {
  is3DModeEnabled,
  subscribe3DMode,
  toggle3DMode,
} from '../storage/graphicsStorage';
import { useProfile } from '../context/ProfileContext';
import type { AccountModalMode } from './AccountAuthModal';
import { CardPortrait } from './CardPortrait';
import { MenuIcon, RoyalSheetModal } from './MobileMenuPrimitives';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  serverStatus: 'checking' | 'online' | 'offline';
  onRetryServerCheck: () => void;
  onOpenAuthModal: (mode: AccountModalMode) => void;
}

export function SettingsModal({
  open,
  onClose,
  serverStatus,
  onRetryServerCheck,
  onOpenAuthModal,
}: SettingsModalProps) {
  const { profile, logout, startGuestSession } = useProfile();
  const [muted, setMuted] = useState(() => audioEngine.isMuted());
  const [volume, setVolume] = useState(() => audioEngine.getVolume());
  const [hapticsEnabled, setHapticsEnabled] = useState(() =>
    audioEngine.isHapticsEnabled()
  );
  const [threeDMode, setThreeDMode] = useState(() => is3DModeEnabled());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return audioEngine.subscribe(() => {
      setMuted(audioEngine.isMuted());
      setVolume(audioEngine.getVolume());
      setHapticsEnabled(audioEngine.isHapticsEnabled());
    });
  }, []);

  useEffect(() => {
    return subscribe3DMode((enabled) => {
      setThreeDMode(enabled);
    });
  }, []);

  const avatarVisual = resolveAvatarVisual(profile?.avatarId ?? DEFAULT_AVATAR_ID);
  const volumePercent = Math.round(volume * 100);

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleGuestStart = async () => {
    setBusy(true);
    try {
      await startGuestSession();
    } finally {
      setBusy(false);
    }
  };

  return (
    <RoyalSheetModal
      open={open}
      onClose={onClose}
      title="Paramètres"
      kicker="Configuration"
    >
      {/* Audio */}
      <section className="mobile-bevel-panel p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
            Audio
          </span>
          <button
            type="button"
            onClick={() => {
              if (muted) {
                audioEngine.setMuted(false);
              }
              audioEngine.playUiConfirm();
            }}
            className="px-2.5 py-1 rounded-md border border-[#61543f] bg-[#091522] hover:border-[#f7d18a] font-royal font-bold text-[10px] uppercase text-[#abe0f7] cursor-pointer transition"
          >
            Tester le son
          </button>
        </div>

        <button
          type="button"
          onClick={() => audioEngine.toggleMute()}
          aria-pressed={!muted}
          className={[
            'w-full py-2.5 px-3 rounded-lg border font-royal font-black text-xs uppercase cursor-pointer flex items-center justify-between gap-2 transition',
            !muted
              ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
              : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
          ].join(' ')}
        >
          <span>Son du jeu</span>
          <span className="text-[10.5px]">{muted ? 'Coupé' : 'Actif'}</span>
        </button>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="slop-settings-volume"
              className="font-royal font-bold uppercase text-[#fff5dd]"
            >
              Volume principal
            </label>
            <span className="font-royal font-black text-[#f7d18a] tabular-nums">
              {muted ? '0%' : `${volumePercent}%`}
            </span>
          </div>
          <input
            id="slop-settings-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumePercent}
            onChange={(e) => {
              const nextPct = Number(e.target.value);
              const nextVol = nextPct / 100;
              audioEngine.setVolume(nextVol);
              if (nextVol > 0 && muted) {
                audioEngine.setMuted(false);
              } else if (nextVol === 0 && !muted) {
                audioEngine.setMuted(true);
              }
            }}
            className="w-full h-2 rounded-full appearance-none bg-[#07121e] border border-[#61543f] accent-[#0AC8B9] cursor-pointer"
          />
        </div>
      </section>

      {/* Affichage */}
      <section className="mobile-bevel-panel p-3.5 space-y-2.5">
        <span className="block font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
          Affichage
        </span>

        <button
          type="button"
          onClick={() => {
            const next = toggle3DMode();
            if (next) {
              audioEngine.playUiConfirm();
            } else {
              audioEngine.playUiClose();
            }
          }}
          aria-pressed={threeDMode}
          className={[
            'w-full py-2.5 px-3 rounded-lg border font-royal font-black text-xs uppercase cursor-pointer flex items-center justify-between gap-2 transition',
            threeDMode
              ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
              : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
          ].join(' ')}
        >
          <span>Mode 3D (Personnages &amp; Arène)</span>
          <span className="text-[10.5px]">
            {threeDMode ? 'Activé' : '2D Classique'}
          </span>
        </button>

        <p className="text-[10.5px] leading-snug text-[#b8c6d0]/90">
          Désactiver le mode 3D revient aux illustrations 2D classiques (personnages,
          skins, tours et Cour Royale) et allège la mémoire sur les appareils modestes.
        </p>
      </section>

      {/* Sensations */}
      <section className="mobile-bevel-panel p-3.5 space-y-2.5">
        <span className="block font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
          Sensations
        </span>

        <button
          type="button"
          onClick={() => {
            const next = audioEngine.toggleHaptics();
            if (!next) {
              audioEngine.playUiClose();
            } else {
              audioEngine.playUiConfirm();
            }
          }}
          aria-pressed={hapticsEnabled}
          className={[
            'w-full py-2.5 px-3 rounded-lg border font-royal font-black text-xs uppercase cursor-pointer flex items-center justify-between gap-2 transition',
            hapticsEnabled
              ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
              : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
          ].join(' ')}
        >
          <span>Vibrations / Haptique</span>
          <span className="text-[10.5px]">{hapticsEnabled ? 'Actives' : 'Off'}</span>
        </button>
      </section>

      {/* Compte */}
      <section className="mobile-bevel-panel p-3.5 space-y-2.5">
        <span className="block font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
          Compte
        </span>

        {profile ? (
          <>
            <div className="flex items-center gap-2.5 rounded-lg bg-[#091522] border border-[#61543f]/70 p-2.5">
              <div className="size-10 rounded-t-[24%] rounded-b-md overflow-hidden border border-[#a88652] bg-[#07121e] shrink-0">
                <CardPortrait
                  cardArt={avatarVisual.cardArt}
                  alt={profile.displayName}
                  badge={avatarVisual.badge}
                  sizes="40px"
                  fallbackClassName="text-xs"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-royal font-black text-xs text-[#fff5dd] truncate">
                  {profile.displayName}
                </div>
                <div className="text-[10.5px] font-bold">
                  {profile.isGuest ? (
                    <span className="text-[#FEF08A]">Compte Invité</span>
                  ) : (
                    <span className="text-[#76e8c6]">@{profile.username}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onClose();
                  onOpenAuthModal('edit');
                }}
                className="mobile-bevel-panel px-2.5 py-1.5 font-royal font-bold text-[10px] uppercase text-[#f7d18a] shrink-0 cursor-pointer"
              >
                Éditer
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {profile.isGuest && (
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onClose();
                    onOpenAuthModal('bind');
                  }}
                  className="mobile-crown-btn w-full py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer"
                >
                  Sécuriser mon compte
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogout()}
                className="w-full py-2.5 px-3 rounded-lg border border-[#61543f] bg-[#091522] hover:border-[#FB7185]/70 font-royal font-black text-xs uppercase text-[#FB7185] cursor-pointer disabled:opacity-60 transition"
              >
                Déconnexion
              </button>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onClose();
                onOpenAuthModal('login');
              }}
              className="mobile-bevel-panel py-2.5 px-3 font-royal font-black text-xs uppercase text-[#abe0f7] cursor-pointer"
            >
              Connexion
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuestStart()}
              className="mobile-crown-btn py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              Mode Invité
            </button>
          </div>
        )}
      </section>

      {/* Serveur & Infos */}
      <section className="mobile-bevel-panel p-3.5 space-y-2">
        <span className="block font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
          Serveur
        </span>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={[
                'size-2.5 rounded-full shrink-0',
                serverStatus === 'online'
                  ? 'bg-[#2DD4BF]'
                  : serverStatus === 'checking'
                    ? 'bg-[#FACC15] animate-pulse'
                    : 'bg-[#FB7185]',
              ].join(' ')}
            />
            <span className="font-semibold text-[#fff5dd]">
              {serverStatus === 'online'
                ? 'En ligne'
                : serverStatus === 'checking'
                  ? 'Vérification…'
                  : 'Hors ligne'}
            </span>
          </div>

          {serverStatus !== 'online' && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onRetryServerCheck();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#61543f] bg-[#091522] font-royal font-bold text-[10px] uppercase text-[#abe0f7] cursor-pointer"
            >
              <MenuIcon name="refresh" size={12} />
              <span>Réessayer</span>
            </button>
          )}
        </div>
      </section>
    </RoyalSheetModal>
  );
}
