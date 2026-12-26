import { useState } from 'react';
import {
  DEFAULT_AVATAR_ID,
  getAllCharacters,
  getLeagueForTrophies,
  getPlayerXpProgress,
  getTotalKeyCount,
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
  onOpenInventory?: () => void;
  onOpenQuests: () => void;
  onOpenRanked?: () => void;
  onOpenSettings?: () => void;
  embedded?: boolean;
}

export function ProfileTabView({
  onOpenAuthModal,
  onOpenInventory,
  onOpenQuests,
  onOpenRanked,
  onOpenSettings,
  embedded = false,
}: ProfileTabViewProps) {
  const {
    status,
    profile,
    retryBootstrap,
    startGuestSession,
  } = useProfile();
  const [busy, setBusy] = useState(false);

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
              Tes 3 decks locaux restent actifs hors ligne.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void retryBootstrap()}
            className="mobile-crown-btn w-full py-2.5 px-4 font-royal font-black text-xs uppercase cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {status === 'signed_out' && !profile && (
        <div className="mobile-bevel-panel p-4 space-y-3">
          <div className="font-royal font-black text-xs uppercase text-[#f7d18a]">
            Session déconnectée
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
              Invité
            </button>
          </div>
        </div>
      )}

      {profile && (
        <>
          <div className="mobile-bevel-panel p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="relative size-14 rounded-t-[26%] rounded-b-lg overflow-hidden shrink-0 border-2 border-[#d3a459]/85 bg-[#091522] shadow-[0_6px_14px_rgba(0,0,0,0.5)]">
                <CardPortrait
                  cardArt={avatarVisual.cardArt}
                  alt={profile.displayName}
                  badge={avatarVisual.badge}
                  sizes="60px"
                  fallbackClassName="text-sm"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <span className="block font-royal font-black text-base text-[#fff5dd] truncate">
                  {profile.displayName}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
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

            {xpProgress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-royal font-black uppercase text-[#f7d18a]">
                    Niv. {profile.level}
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
                <div className="flex items-center justify-between text-[10.5px] text-[#b8c6d0]">
                  <span>Donjon {towerHp} PV</span>
                  <span>
                    {ownedCount}/{totalCards} champions
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 divide-x divide-[#61543f]/45 pt-2 border-t border-[#61543f]/40">
              <div className="px-1 text-center">
                <div className="font-royal font-black text-sm text-[#fff5dd] tabular-nums">
                  <AnimatedCounter value={profile.trophies} />
                </div>
                <div className="font-royal font-bold text-[9px] uppercase text-[#b8c6d0]">
                  Trophées
                </div>
              </div>
              <div data-reward-target="gold" className="px-1 text-center">
                <div className="flex items-center justify-center gap-1 font-royal font-black text-sm text-[#f7d18a] tabular-nums">
                  <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.royalGold} />
                </div>
                <div className="font-royal font-bold text-[9px] uppercase text-[#b8c6d0]">
                  Or
                </div>
              </div>
              <div data-reward-target="crystals" className="px-1 text-center">
                <div className="flex items-center justify-center gap-1 font-royal font-black text-sm text-[#76e8c6] tabular-nums">
                  <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
                  <AnimatedCounter value={profile.transcendentCrystals} />
                </div>
                <div className="font-royal font-bold text-[9px] uppercase text-[#b8c6d0]">
                  Cristaux
                </div>
              </div>
            </div>
          </div>

          {profile.isGuest && (
            <div className="mobile-bevel-panel p-3 space-y-2 border border-[#f7d18a]/45">
              <span className="block font-royal font-black text-[11px] uppercase text-[#FEF08A]">
                Sauvegarde ton compte invité
              </span>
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
                  Connexion
                </button>
              </div>
            </div>
          )}

          {/* Raccourci Inventaire (Coffres, Clés & Ressources) */}
          {onOpenInventory && (() => {
            const totalKeys = getTotalKeyCount(profile.inventory);
            const chestsReady =
              (!profile.dailyChest.claimedToday ? 1 : 0) +
              profile.unopenedChests.length;
            return (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onOpenInventory();
                }}
                className="w-full mobile-bevel-panel px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="flex items-center gap-2 font-royal font-black text-xs uppercase text-[#f7d18a]">
                  <MenuIcon name="chest" size={16} />
                  <span>Inventaire</span>
                </span>
                <span className="flex items-center gap-2 text-[10.5px] font-royal font-bold tabular-nums">
                  {chestsReady > 0 && (
                    <span className="text-[#f7d18a]">
                      {chestsReady} coffre{chestsReady > 1 ? 's' : ''}
                    </span>
                  )}
                  {totalKeys > 0 && (
                    <span className="text-[#67e8f9]">
                      {totalKeys} clé{totalKeys > 1 ? 's' : ''}
                    </span>
                  )}
                  <MenuIcon name="right" size={15} className="text-[#b8c6d0]" />
                </span>
              </button>
            );
          })()}

          {/* Raccourcis Quêtes & Classé */}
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
                  <span>Classé</span>
                </span>
                <MenuIcon name="right" size={15} className="text-[#b8c6d0]" />
              </button>
            )}
          </div>
        </>
      )}

      {onOpenSettings && (
        <button
          type="button"
          onClick={() => {
            audioEngine.playUiClick();
            onOpenSettings();
          }}
          className="w-full mobile-bevel-panel px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="flex items-center gap-2 font-royal font-black text-xs uppercase text-[#b8c6d0]">
            <MenuIcon name="settings" size={15} />
            <span>Paramètres</span>
          </span>
          <MenuIcon name="right" size={15} className="text-[#64748b]" />
        </button>
      )}
    </>
  );
}
