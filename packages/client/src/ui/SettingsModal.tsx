import { useEffect, useState } from 'react';
import { DEFAULT_AVATAR_ID, resolveAvatarVisual } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import {
  getGraphicsQuality,
  is3DModeEnabled,
  resolveGraphicsProfile,
  setGraphicsQuality,
  subscribe3DMode,
  subscribeGraphicsQuality,
  toggle3DMode,
  type GraphicsQualityMode,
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
  onTestTagi?: () => void;
}

export function SettingsModal({
  open,
  onClose,
  serverStatus,
  onRetryServerCheck,
  onOpenAuthModal,
  onTestTagi,
}: SettingsModalProps) {
  const { profile, logout, startGuestSession } = useProfile();
  const [muted, setMuted] = useState(() => audioEngine.isMuted());
  const [musicMuted, setMusicMuted] = useState(() => audioEngine.isMusicMuted());
  const [musicVolume, setMusicVolume] = useState(() => audioEngine.getMusicVolume());
  const [sfxMuted, setSfxMuted] = useState(() => audioEngine.isSfxMuted());
  const [sfxVolume, setSfxVolume] = useState(() => audioEngine.getSfxVolume());
  const [hapticsEnabled, setHapticsEnabled] = useState(() =>
    audioEngine.isHapticsEnabled()
  );
  const [threeDMode, setThreeDMode] = useState(() => is3DModeEnabled());
  const [graphicsQuality, setGraphicsQualityState] = useState<GraphicsQualityMode>(() =>
    getGraphicsQuality()
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return audioEngine.subscribe(() => {
      setMuted(audioEngine.isMuted());
      setMusicMuted(audioEngine.isMusicMuted());
      setMusicVolume(audioEngine.getMusicVolume());
      setSfxMuted(audioEngine.isSfxMuted());
      setSfxVolume(audioEngine.getSfxVolume());
      setHapticsEnabled(audioEngine.isHapticsEnabled());
    });
  }, []);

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

  const effectiveQuality = resolveGraphicsProfile(graphicsQuality).effective;

  const avatarVisual = resolveAvatarVisual(profile?.avatarId ?? DEFAULT_AVATAR_ID);
  const musicPercent = Math.round(musicVolume * 100);
  const sfxPercent = Math.round(sfxVolume * 100);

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
      {/* 1. Audio & Vibrations */}
      <section className="mobile-bevel-panel p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
            Audio &amp; Vibrations
          </span>
          <button
            type="button"
            onClick={() => {
              if (muted) audioEngine.setMuted(false);
              audioEngine.playUiConfirm();
            }}
            className="px-2.5 py-1 rounded-md border border-[#61543f] bg-[#091522] hover:border-[#f7d18a] font-royal font-bold text-[10px] uppercase text-[#abe0f7] cursor-pointer transition"
          >
            Tester
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => audioEngine.toggleMute()}
            aria-pressed={!muted}
            className={[
              'py-2.5 px-3 rounded-lg border font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-1.5 transition',
              !muted
                ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
                : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
            ].join(' ')}
          >
            <span>Son</span>
            <span className="text-[10px]">{muted ? 'Coupé' : 'Actif'}</span>
          </button>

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
              'py-2.5 px-3 rounded-lg border font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-1.5 transition',
              hapticsEnabled
                ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
                : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
            ].join(' ')}
          >
            <span>Vibrations</span>
            <span className="text-[10px]">{hapticsEnabled ? 'Actives' : 'Off'}</span>
          </button>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="slop-settings-music-volume"
              className="font-royal font-bold uppercase text-[#fff5dd]"
            >
              Musique
            </label>
            <button
              type="button"
              onClick={() => audioEngine.toggleMusicMute()}
              className="font-royal font-black text-[10.5px] text-[#f7d18a] tabular-nums cursor-pointer hover:underline"
            >
              {muted || musicMuted ? 'Coupée' : `${musicPercent}%`}
            </button>
          </div>
          <input
            id="slop-settings-music-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={musicMuted || muted ? 0 : musicPercent}
            onChange={(e) => {
              const nextVol = Number(e.target.value) / 100;
              audioEngine.setMusicVolume(nextVol);
              if (nextVol > 0) {
                if (muted) audioEngine.setMuted(false);
                if (musicMuted) audioEngine.setMusicMuted(false);
              } else if (!musicMuted) {
                audioEngine.setMusicMuted(true);
              }
            }}
            className="w-full h-2 rounded-full appearance-none bg-[#07121e] border border-[#61543f] accent-[#f7d18a] cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="slop-settings-sfx-volume"
              className="font-royal font-bold uppercase text-[#fff5dd]"
            >
              Effets (SFX)
            </label>
            <button
              type="button"
              onClick={() => audioEngine.toggleSfxMute()}
              className="font-royal font-black text-[10.5px] text-[#0AC8B9] tabular-nums cursor-pointer hover:underline"
            >
              {muted || sfxMuted ? 'Coupés' : `${sfxPercent}%`}
            </button>
          </div>
          <input
            id="slop-settings-sfx-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={sfxMuted || muted ? 0 : sfxPercent}
            onChange={(e) => {
              const nextVol = Number(e.target.value) / 100;
              audioEngine.setSfxVolume(nextVol);
              if (nextVol > 0) {
                if (muted) audioEngine.setMuted(false);
                if (sfxMuted) audioEngine.setSfxMuted(false);
              } else if (!sfxMuted) {
                audioEngine.setSfxMuted(true);
              }
            }}
            className="w-full h-2 rounded-full appearance-none bg-[#07121e] border border-[#61543f] accent-[#0AC8B9] cursor-pointer"
          />
        </div>
      </section>

      {/* Affichage */}
      <section className="mobile-bevel-panel p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
            Affichage
          </span>
          <span className="rounded border border-[#f7d18a]/60 bg-[#091522] px-1.5 py-0.5 font-royal text-[9.5px] font-black uppercase tracking-wider text-[#f7d18a]">
            Test
          </span>
        </div>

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
            'w-full py-2.5 px-3 rounded-lg border font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-2 transition',
            threeDMode
              ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
              : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
          ].join(' ')}
        >
          <span>Mode 3D (Test)</span>
          <span className="text-[10px]">
            {threeDMode ? 'Activé' : 'Désactivé (2D)'}
          </span>
        </button>

        <p className="text-[10.5px] leading-snug text-[#b8c6d0]/90">
          Active les modèles 3D animés en test (champions, skins, tours et Cour Royale).
          Désactivé par défaut pour conserver le rendu 2D classique.
        </p>

        <div className="pt-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-royal font-bold uppercase text-[#fff5dd]">
              Qualité graphique
            </span>
            <span className="font-royal font-bold text-[10px] uppercase text-[#76e8c6]">
              {graphicsQuality === 'auto'
                ? `Auto (${effectiveQuality === 'low' ? 'Éco' : 'Haute'})`
                : graphicsQuality === 'low'
                  ? 'Éco'
                  : 'Haute'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'high', label: 'Haute' },
                { id: 'low', label: 'Éco' },
              ] as const
            ).map((opt) => {
              const active = graphicsQuality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    audioEngine.playUiClick();
                    setGraphicsQuality(opt.id);
                  }}
                  className={[
                    'py-2 px-2 rounded-lg border font-royal font-black text-[10.5px] uppercase cursor-pointer transition',
                    active
                      ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
                      : 'border-[#61543f] bg-[#091522] text-[#b8c6d0] hover:border-[#a88652]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] leading-snug text-[#b8c6d0]/90">
            Le mode Éco réduit la résolution interne et les particules pour rester fluide sur les téléphones plus anciens.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.playUiConfirm();
            onClose();
            onTestTagi?.();
          }}
          className="w-full py-2.5 px-3 rounded-lg border border-[#61543f] bg-[#091522] hover:border-[#f7d18a] font-royal font-black text-[11px] uppercase text-[#fff5dd] cursor-pointer flex items-center justify-between gap-2 transition"
        >
          <span>Afficher Tagi</span>
          <span className="text-[10px] text-[#f7d18a]">Tester</span>
        </button>
      </section>

      {/* 2. Compte */}
      <section className="mobile-bevel-panel p-3.5 space-y-2.5">
        <span className="block font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
          Compte
        </span>

        {profile ? (
          <>
            <div className="flex items-center gap-2.5">
              <div className="size-10 rounded-t-[24%] rounded-b-md overflow-hidden border border-[#d3a459]/75 bg-[#07121e] shrink-0">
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
                    <span className="text-[#FEF08A]">Invité</span>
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

            <div className={profile.isGuest ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1'}>
              {profile.isGuest && (
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onClose();
                    onOpenAuthModal('bind');
                  }}
                  className="mobile-crown-btn py-2 px-3 font-royal font-black text-[11px] uppercase cursor-pointer"
                >
                  Sécuriser
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogout()}
                className="py-2 px-3 rounded-lg border border-[#61543f] bg-[#091522] hover:border-[#FB7185]/70 font-royal font-black text-[11px] uppercase text-[#FB7185] cursor-pointer disabled:opacity-60 transition"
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
              Invité
            </button>
          </div>
        )}
      </section>

      {/* 3. Serveur */}
      <div className="mobile-bevel-panel px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={[
              'size-2 rounded-full shrink-0',
              serverStatus === 'online'
                ? 'bg-[#2DD4BF]'
                : serverStatus === 'checking'
                  ? 'bg-[#FACC15] animate-pulse'
                  : 'bg-[#FB7185]',
            ].join(' ')}
          />
          <span className="font-royal font-bold uppercase text-[11px] text-[#fff5dd]">
            {serverStatus === 'online'
              ? 'Serveur en ligne'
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

      <p className="text-center text-[9.5px] text-[#9fb3c4]/70">
        Musiques : Kevin MacLeod (CC BY 4.0) · SFX : OpenGameArt (CC0)
      </p>
    </RoyalSheetModal>
  );
}
