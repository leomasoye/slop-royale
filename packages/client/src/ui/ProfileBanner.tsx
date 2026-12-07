import {
  DEFAULT_AVATAR_ID,
  getLeagueForTrophies,
  getPlayerXpProgress,
  resolveAvatarVisual,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { AudioToggleButton } from './AudioToggleButton';
import { AnimatedCounter } from './AnimatedCounter';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { LeagueBadge } from './LeagueBadge';

interface ProfileBannerProps {
  onOpenProfileTab: () => void;
  onOpenBindModal: () => void;
  onOpenLoginModal: () => void;
}

export function ProfileBanner({
  onOpenProfileTab,
  onOpenBindModal,
  onOpenLoginModal,
}: ProfileBannerProps) {
  const { status, profile } = useProfile();

  const avatarVisual = resolveAvatarVisual(profile?.avatarId ?? DEFAULT_AVATAR_ID);
  const xpProgress = profile ? getPlayerXpProgress(profile.xp) : null;

  return (
    <div className="royal-wood-panel rounded-2xl px-2.5 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioEngine.playUiClick();
            onOpenProfileTab();
          }}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <div className="relative w-10 h-10 rounded-xl royal-card-frame overflow-hidden shrink-0 border-[#C8AA6E] group-hover:border-[#FAF0D7] transition">
            <CardPortrait
              cardArt={avatarVisual.cardArt}
              alt={profile?.displayName ?? 'Commandant'}
              badge={avatarVisual.badge}
              sizes="40px"
              fallbackClassName="text-[11px]"
            />
            {profile && (
              <span className="absolute -bottom-0.5 -right-0.5 px-1 rounded bg-[#091428] border border-[#C8AA6E] font-royal font-black text-[8px] text-[#FAF0D7] leading-tight">
                {profile.level}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-royal font-black text-xs text-[#FAF0D7] truncate">
                {status === 'loading'
                  ? 'Chargement…'
                  : profile
                    ? profile.displayName
                    : status === 'offline'
                      ? 'Mode Hors-Ligne'
                      : 'Non connecté'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 mt-0.5">
              {profile ? (
                profile.isGuest ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1C1408] border border-[#FACC15]/55 font-royal font-bold text-[9px] uppercase text-[#FEF08A]">
                    Invité
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0A323C] border border-[#0AC8B9]/65 font-royal font-bold text-[9px] text-[#CDFAFA] truncate max-w-[120px]">
                    @{profile.username}
                  </span>
                )
              ) : status === 'offline' ? (
                <span className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Decks locaux actifs
                </span>
              ) : (
                <span className="font-royal font-bold text-[9px] uppercase text-[#0AC8B9]">
                  Connexion disponible
                </span>
              )}
              {xpProgress && (
                <div
                  title={
                    xpProgress.isMaxLevel
                      ? 'Niveau maximum atteint'
                      : `${xpProgress.xpIntoLevel}/${xpProgress.xpForNextLevel} XP`
                  }
                  className="hidden xs:flex items-center gap-1 flex-1 max-w-[70px]"
                >
                  <div className="h-1.5 flex-1 rounded-full bg-[#050B16] border border-[#785A28]/60 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#0AC8B9] to-[#FACC15]"
                      style={{ width: `${Math.round(xpProgress.progressRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {profile?.isGuest && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenBindModal();
              }}
              className="px-2 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[10px] uppercase cursor-pointer"
            >
              Sécuriser
            </button>
          )}
          {!profile && status === 'signed_out' && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenLoginModal();
              }}
              className="px-2 py-1.5 rounded-lg royal-blue-btn font-royal font-black text-[10px] uppercase cursor-pointer"
            >
              Connexion
            </button>
          )}
          <AudioToggleButton compact />
        </div>
      </div>

      {profile && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#785A28]/35">
          <div className="flex items-center gap-1.5 min-w-0">
            <LeagueBadge
              leagueId={getLeagueForTrophies(profile.trophies).id}
              size="xs"
              showLabel={false}
            />
            <span
              title="Trophées"
              className="px-1.5 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[10px] text-[#FAF0D7] tabular-nums"
            >
              <span>🏆</span>
              <AnimatedCounter value={profile.trophies} />
            </span>
            <span
              title="Or Royal"
              data-reward-target="gold"
              className="px-2 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[10px] text-[#FACC15] tabular-nums"
            >
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile.royalGold} />
            </span>
            <span
              title="Cristaux Transcendants"
              data-reward-target="crystals"
              className="px-2 py-0.5 rounded-full royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[10px] text-[#22D3EE] tabular-nums"
            >
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile.transcendentCrystals} />
            </span>
          </div>

          {xpProgress && (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-royal font-bold text-[9.5px] text-[#C8AA6E] tabular-nums">
                {xpProgress.isMaxLevel
                  ? 'Niv. MAX'
                  : `${xpProgress.xpIntoLevel}/${xpProgress.xpForNextLevel} XP`}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
