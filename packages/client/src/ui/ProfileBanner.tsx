import { getCharacterDef } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';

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

  const avatarDef = profile ? getCharacterDef(profile.avatarId) : getCharacterDef('leoy');

  return (
    <div className="royal-wood-panel rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => {
          audioEngine.playUiClick();
          onOpenProfileTab();
        }}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
      >
        <div className="relative w-10 h-10 rounded-xl royal-card-frame overflow-hidden shrink-0 border-[#C8AA6E] group-hover:border-[#FAF0D7] transition">
          <CardPortrait
            cardArt={avatarDef.visuals.cardArt}
            alt={profile?.displayName ?? 'Commandant'}
            badge={avatarDef.visuals.placeholder.badge}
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
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0A323C] border border-[#0AC8B9]/65 font-royal font-bold text-[9px] text-[#CDFAFA] truncate max-w-[130px]">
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
            className="px-2.5 py-1.5 rounded-lg royal-gold-btn font-royal font-black text-[10px] uppercase cursor-pointer"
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
            className="px-2.5 py-1.5 rounded-lg royal-blue-btn font-royal font-black text-[10px] uppercase cursor-pointer"
          >
            Connexion
          </button>
        )}
        <AudioToggleButton compact />
      </div>
    </div>
  );
}
