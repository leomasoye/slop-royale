import { useState } from 'react';
import { getCharacterDef } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import type { AccountModalMode } from './AccountAuthModal';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';

interface ProfileTabViewProps {
  activeDeckSlot: number;
  onOpenDeckBuilder: () => void;
  onOpenAuthModal: (mode: AccountModalMode) => void;
}

export function ProfileTabView({
  activeDeckSlot,
  onOpenDeckBuilder,
  onOpenAuthModal,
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

  const avatarDef = profile
    ? getCharacterDef(profile.avatarId)
    : getCharacterDef('leoy');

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
                  cardArt={avatarDef.visuals.cardArt}
                  alt={profile.displayName}
                  badge={avatarDef.visuals.placeholder.badge}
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
                  {profile.trophies}
                </div>
              </div>
              <div className="royal-parchment rounded-xl p-2 text-center">
                <div className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Or Royal
                </div>
                <div className="font-royal font-black text-sm text-[#FACC15] tabular-nums">
                  {profile.royalGold}
                </div>
              </div>
              <div className="royal-parchment rounded-xl p-2 text-center">
                <div className="font-royal font-bold text-[9px] uppercase text-[#A09B8C]">
                  Cristaux
                </div>
                <div className="font-royal font-black text-sm text-[#0AC8B9] tabular-nums">
                  {profile.transcendentCrystals}
                </div>
              </div>
            </div>
          </div>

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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onOpenDeckBuilder();
                }}
                className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-black text-[11px] uppercase text-[#F0E6D2] cursor-pointer"
              >
                Gérer mes Decks
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogout()}
                className="py-2 px-3 rounded-xl royal-stone-bar font-royal font-black text-[11px] uppercase text-[#FB7185] cursor-pointer disabled:opacity-60"
              >
                Déconnexion
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
