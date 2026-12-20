import { useEffect, useState } from 'react';
import {
  DEFAULT_AVATAR_ID,
  getAllCharacters,
  getLeagueForTrophies,
  getPlayerXpProgress,
  getTowerMaxHpForPlayerLevel,
  resolveAvatarVisual,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import type { AccountModalMode } from './AccountAuthModal';
import { AnimatedCounter } from './AnimatedCounter';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { LeagueBadge } from './LeagueBadge';
import { MenuIcon } from './MobileMenuPrimitives';

interface ProfileTabViewProps {
  activeDeckSlot: number;
  onOpenAuthModal: (mode: AccountModalMode) => void;
  onOpenQuests: () => void;
  onOpenRanked?: () => void;
  onOpenSettings?: () => void;
  embedded?: boolean;
}

export function ProfileTabView({
  onOpenAuthModal,
  onOpenQuests,
  onOpenRanked,
  onOpenSettings,
  embedded = false,
}: ProfileTabViewProps) {
  const {
    status,
    profile,
    retryBootstrap,
    logout,
    startGuestSession,
  } = useProfile();
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(() => audioEngine.isMuted());
  const [hapticsEnabled, setHapticsEnabled] = useState(() =>
    audioEngine.isHapticsEnabled()
  );

  useEffect(() => {
    return audioEngine.subscribe(() => {
      setMuted(audioEngine.isMuted());
      setHapticsEnabled(audioEngine.isHapticsEnabled());
    });
  }, []);

  const avatarVisual = resolveAvatarVisual(profile?.avatarId ?? DEFAULT_AVATAR_ID);
  const xpProgress = profile ? getPlayerXpProgress(profile.xp) : null;
  const totalCards = getAllCharacters().length;
  const ownedCount = profile ? profile.cards.length : totalCards;
  const towerHp = profile ? getTowerMaxHpForPlayerLevel(profile.level) : 2500;

  const handleGuestStart = async () => {
    setBusy(true);
    try {
      await startGuestSession();
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!embedded && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-royal font-black text-xl tracking-wider text-[#fff5dd] uppercase">
            Profil
          </h2>
          <AudioToggleButton />
        </div>
      )}

      {status === 'offline' && !profile && (
        <div className="mobile-bevel-panel p-4 space-y-3">
          <div className="royal-crimson-banner rounded-xl p-3 space-y-1">
            <div className="font-royal font-black text-xs uppercase text-[#FFE4E6]">
              Serveur indisponible
            </div>
            <p className="text-xs text-[#FECDD3]/90 leading-relaxed">
              Tes 3 decks locaux restent actifs pour les duels hors ligne.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void retryBootstrap()}
            className="mobile-crown-btn w-full py-2.5 px-4 font-royal font-black text-xs uppercase cursor-pointer"
          >
            Réessayer la connexion
          </button>
        </div>
      )}

      {status === 'signed_out' && !profile && (
        <div className="mobile-bevel-panel p-4 space-y-3">
          <div className="rounded-lg border border-[#61543f] bg-[#091522] p-3 space-y-1">
            <div className="font-royal font-black text-xs uppercase text-[#f7d18a]">
              Session déconnectée
            </div>
            <p className="text-xs text-[#b8c6d0] leading-relaxed">
              Connecte-toi ou crée un profil invité instantané.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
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
        </div>
      )}

      {profile && (
        <>
          <div className="mobile-bevel-panel p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="relative size-14 rounded-t-[26%] rounded-b-lg overflow-hidden shrink-0 border border-[#a88652] bg-[#091522]">
                <CardPortrait
                  cardArt={avatarVisual.cardArt}
                  alt={profile.displayName}
                  badge={avatarVisual.badge}
                  sizes="60px"
                  fallbackClassName="text-sm"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <span className="block font-royal font-black text-base text-[#fff5dd] truncate">
                  {profile.displayName}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span className="text-[#f7d18a]">Niv. {profile.level}</span>
                  <span aria-hidden="true" className="text-[#61543f]">·</span>
                  <LeagueBadge leagueId={getLeagueForTrophies(profile.trophies).id} size="xs" />
                  <span aria-hidden="true" className="text-[#61543f]">·</span>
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
                  onOpenAuthModal('edit');
                }}
                className="mobile-bevel-panel px-2.5 py-1.5 font-royal font-bold text-[10.5px] uppercase text-[#f7d18a] shrink-0 cursor-pointer"
              >
                Éditer
              </button>
            </div>

            {profile.isGuest && (
              <div className="rounded-xl border border-[#f7d18a]/45 bg-[#091522] p-3 space-y-2">
                <span className="block font-royal font-black text-[11px] uppercase text-[#FEF08A]">
                  Compte Invité non sécurisé
                </span>
                <p className="text-xs text-[#b8c6d0] leading-snug">
                  Lie ton profil à un identifiant pour conserver ta progression sur tous tes appareils.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      onOpenAuthModal('bind');
                    }}
                    className="mobile-crown-btn py-2 px-2.5 font-royal font-black text-[11px] uppercase cursor-pointer"
                  >
                    Sécuriser
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      onOpenAuthModal('login');
                    }}
                    className="mobile-bevel-panel py-2 px-2.5 font-royal font-black text-[11px] uppercase text-[#abe0f7] cursor-pointer"
                  >
                    J&apos;ai un compte
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 divide-x divide-[#61543f]/50 py-1.5 border-y border-[#61543f]/40">
              <div className="px-1 text-center">
                <div className="font-royal font-bold text-[9.5px] uppercase text-[#b8c6d0]">
                  Trophées
                </div>
                <div className="font-royal font-black text-sm text-[#fff5dd] tabular-nums">
                  <AnimatedCounter value={profile.trophies} />
                </div>
              </div>
              <div data-reward-target="gold" className="px-1 text-center">
                <div className="font-royal font-bold text-[9.5px] uppercase text-[#b8c6d0]">
                  Or Royal
                </div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-royal font-black text-sm text-[#f7d18a] tabular-nums">
                  <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.royalGold} />
                </div>
              </div>
              <div data-reward-target="crystals" className="px-1 text-center">
                <div className="font-royal font-bold text-[9.5px] uppercase text-[#b8c6d0]">
                  Cristaux
                </div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-royal font-black text-sm text-[#76e8c6] tabular-nums">
                  <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.transcendentCrystals} />
                </div>
              </div>
            </div>

            {xpProgress && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-royal font-black uppercase text-[#f7d18a]">
                    Niveau {profile.level}
                  </span>
                  <span className="font-royal font-bold text-[#76e8c6] tabular-nums">
                    {xpProgress.isMaxLevel
                      ? 'MAX'
                      : `${xpProgress.xpIntoLevel} / ${xpProgress.xpForNextLevel} XP`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#07121e] border border-[#61543f] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0AC8B9] via-[#76e8c6] to-[#f7d18a] transition-all"
                    style={{ width: `${Math.round(xpProgress.progressRatio * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#b8c6d0]">
                  <span>Donjon : {towerHp} PV</span>
                  <span>
                    Champions : {ownedCount}/{totalCards}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Raccourcis Quêtes & Classement */}
          <div className={onOpenRanked ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1'}>
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenQuests();
              }}
              className="mobile-bevel-panel px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2 font-royal font-black text-xs uppercase text-[#f7d18a]">
                <MenuIcon name="scroll" size={16} />
                <span>Quêtes</span>
              </span>
              <MenuIcon name="right" size={15} className="text-[#b8c6d0]" />
            </button>

            {onOpenRanked && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onOpenRanked();
                }}
                className="mobile-bevel-panel px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="flex items-center gap-2 font-royal font-black text-xs uppercase text-[#abe0f7]">
                  <MenuIcon name="trophy" size={16} />
                  <span>Classement</span>
                </span>
                <MenuIcon name="right" size={15} className="text-[#b8c6d0]" />
              </button>
            )}
          </div>
        </>
      )}

      {/* Paramètres Son, Vibrations & Déconnexion */}
      <div className="mobile-bevel-panel p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
            Paramètres
          </span>
          {onOpenSettings && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenSettings();
              }}
              className="inline-flex items-center gap-1 text-[10.5px] font-royal font-bold uppercase text-[#abe0f7] hover:text-[#f7d18a] cursor-pointer"
            >
              <MenuIcon name="settings" size={13} />
              <span>Complets</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => audioEngine.toggleMute()}
            aria-pressed={!muted}
            className={[
              'py-2.5 px-3 rounded-lg border font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-2 transition',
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
              'py-2.5 px-3 rounded-lg border font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-2 transition',
              hapticsEnabled
                ? 'border-[#0AC8B9] bg-[#0A323C] text-[#CDFAFA]'
                : 'border-[#61543f] bg-[#091522] text-[#b8c6d0]',
            ].join(' ')}
          >
            <span>Vibrations</span>
            <span className="text-[10px]">{hapticsEnabled ? 'Actives' : 'Off'}</span>
          </button>
        </div>

        {profile && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
            className="w-full py-2 px-3 rounded-lg border border-[#61543f] bg-[#091522] hover:border-[#FB7185]/70 font-royal font-black text-[11px] uppercase text-[#FB7185] cursor-pointer disabled:opacity-60 transition"
          >
            Déconnexion
          </button>
        )}
      </div>
    </>
  );
}
