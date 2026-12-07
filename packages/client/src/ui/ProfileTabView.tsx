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
import { QuestsBannerWidget } from './QuestsBannerWidget';

interface ProfileTabViewProps {
  activeDeckSlot: number;
  onOpenAuthModal: (mode: AccountModalMode) => void;
  onOpenQuests: () => void;
}

export function ProfileTabView({
  activeDeckSlot,
  onOpenAuthModal,
  onOpenQuests,
}: ProfileTabViewProps) {
  const {
    status,
    profile,
    syncStatus,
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

      {status === 'offline' && !profile && (
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="royal-crimson-banner rounded-xl p-3 space-y-1">
            <div className="font-royal font-black text-xs uppercase text-[#FFE4E6]">
              Serveur de profils indisponible
            </div>
            <p className="text-xs text-[#FECDD3]/90 leading-relaxed">
              Tes 3 decks locaux restent actifs pour les duels contre l&apos;IA et le Camp d&apos;Entraînement.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void retryBootstrap()}
            className="w-full py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer"
          >
            Réessayer la connexion
          </button>
        </div>
      )}

      {status === 'signed_out' && !profile && (
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="royal-parchment rounded-xl p-3 space-y-1.5">
            <div className="font-royal font-black text-xs uppercase text-[#C8AA6E]">
              Session déconnectée
            </div>
            <p className="text-xs text-[#A09B8C] leading-relaxed">
              Connecte-toi à ton compte existant ou crée un nouveau profil invité instantané.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenAuthModal('login');
              }}
              className="py-2.5 px-3 rounded-xl royal-blue-btn font-royal font-black text-xs uppercase cursor-pointer"
            >
              Connexion
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuestStart()}
              className="py-2.5 px-3 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-60"
            >
              Mode Invité
            </button>
          </div>
        </div>
      )}

      {profile && (
        <>
          <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="relative w-16 h-16 rounded-xl royal-card-frame overflow-hidden shrink-0 border-[#C8AA6E]">
                <CardPortrait
                  cardArt={avatarVisual.cardArt}
                  alt={profile.displayName}
                  badge={avatarVisual.badge}
                  sizes="64px"
                  fallbackClassName="text-sm"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-royal font-black text-base text-[#FAF0D7] truncate">
                    {profile.displayName}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-black text-[10px] text-[#C8AA6E]">
                    Niv. {profile.level}
                  </span>
                  <LeagueBadge leagueId={getLeagueForTrophies(profile.trophies).id} size="xs" />
                  {profile.isGuest ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#1C1408] border border-[#FACC15]/55 font-royal font-bold text-[10px] uppercase text-[#FEF08A]">
                      Invité
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-[#0A323C] border border-[#0AC8B9]/65 font-royal font-bold text-[10px] text-[#CDFAFA]">
                      @{profile.username}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onOpenAuthModal('edit');
                }}
                className="px-2.5 py-1.5 rounded-lg royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#F0E6D2] shrink-0 cursor-pointer"
              >
                Éditer
              </button>
            </div>

            {profile.isGuest && (
              <div className="royal-parchment rounded-xl p-3 space-y-2 border-[#FACC15]/45">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-royal font-black text-[11px] uppercase text-[#FEF08A]">
                    Compte Invité non sécurisé
                  </span>
                </div>
                <p className="text-xs text-[#A09B8C] leading-snug">
                  Lie ton profil à un identifiant pour ne jamais perdre tes decks si tu changes d&apos;appareil ou effaces tes cookies.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      onOpenAuthModal('bind');
                    }}
                    className="py-2 px-2.5 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer"
                  >
                    Sécuriser
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      onOpenAuthModal('login');
                    }}
                    className="py-2 px-2.5 rounded-lg royal-blue-btn font-royal font-black text-[11px] uppercase cursor-pointer"
                  >
                    J&apos;ai un compte
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="royal-parchment rounded-xl p-2 text-center">
                <div className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Trophées
                </div>
                <div className="font-royal font-black text-sm text-[#FAF0D7] tabular-nums">
                  <AnimatedCounter value={profile.trophies} />
                </div>
              </div>
              <div
                data-reward-target="gold"
                className="royal-parchment rounded-xl p-2 text-center"
              >
                <div className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Or Royal
                </div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-royal font-black text-sm text-[#FACC15] tabular-nums">
                  <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.royalGold} />
                </div>
              </div>
              <div
                data-reward-target="crystals"
                className="royal-parchment rounded-xl p-2 text-center"
              >
                <div className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Cristaux
                </div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-royal font-black text-sm text-[#22D3EE] tabular-nums">
                  <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.transcendentCrystals} />
                </div>
              </div>
            </div>

            {xpProgress && (
              <div className="royal-parchment rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-royal font-black uppercase text-[#C8AA6E]">
                    Expérience · Niveau {profile.level}
                  </span>
                  <span className="font-royal font-bold text-[#0AC8B9] tabular-nums">
                    {xpProgress.isMaxLevel
                      ? 'Niveau MAX'
                      : `${xpProgress.xpIntoLevel} / ${xpProgress.xpForNextLevel} XP`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#050B16] border border-[#785A28]/70 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0AC8B9] via-[#38BDF8] to-[#FACC15] transition-all"
                    style={{ width: `${Math.round(xpProgress.progressRatio * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#A09B8C]">
                  <span>Donjon : {towerHp} PV</span>
                  <span>
                    Collection : {ownedCount}/{totalCards} champions
                  </span>
                </div>
              </div>
            )}
          </div>

          <QuestsBannerWidget onOpenQuests={onOpenQuests} />

          <div className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-bold text-xs text-[#F0E6D2]">
                Decks synchronisés (Actif : {activeDeckSlot + 1}/3)
              </span>
              <span
                className={[
                  'px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[9.5px] uppercase',
                  syncStatus === 'synced'
                    ? 'text-[#0AC8B9]'
                    : syncStatus === 'syncing'
                      ? 'text-[#FACC15]'
                      : 'text-[#A09B8C]',
                ].join(' ')}
              >
                {syncStatus === 'synced'
                  ? 'Cloud OK'
                  : syncStatus === 'syncing'
                    ? 'Synchro…'
                    : 'Local'}
              </span>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="w-full py-2 px-3 rounded-xl royal-stone-bar font-royal font-black text-[11px] uppercase text-[#FB7185] cursor-pointer disabled:opacity-60"
            >
              Déconnexion
            </button>
          </div>
        </>
      )}

      {/* Paramètres & Retours (toujours accessible) */}
      <div className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
            Paramètres &amp; Retours
          </span>
          <span className="text-[10px] font-semibold text-[#A09B8C]">
            Préférences locales
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => audioEngine.toggleMute()}
            aria-pressed={!muted}
            className={[
              'py-2 px-3 rounded-xl font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-2',
              !muted ? 'royal-blue-btn' : 'royal-stone-bar text-[#A09B8C]',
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
              'py-2 px-3 rounded-xl font-royal font-black text-[11px] uppercase cursor-pointer flex items-center justify-between gap-2',
              hapticsEnabled ? 'royal-blue-btn' : 'royal-stone-bar text-[#A09B8C]',
            ].join(' ')}
          >
            <span>Vibrations</span>
            <span className="text-[10px]">{hapticsEnabled ? 'Actives' : 'Off'}</span>
          </button>
        </div>
      </div>
    </>
  );
}
