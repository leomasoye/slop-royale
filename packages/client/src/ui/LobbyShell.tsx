import { useState, type ReactNode } from 'react';
import { DEFAULT_AVATAR_ID, resolveAvatarVisual } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { AnimatedCounter } from './AnimatedCounter';
import { CardPortrait } from './CardPortrait';
import { RoyalGoldIcon, TranscendentCrystalIcon } from './CurrencyIcons';
import { CurrencyInfoModal, type CurrencyInfoKind } from './CurrencyInfoModal';
import {
  ArtworkFrame,
  MenuIcon,
  RoyalNotifSeal,
  type MenuIconName,
} from './MobileMenuPrimitives';

export type LobbyTabId = 'battle' | 'cards' | 'shop' | 'pve';

interface LobbyTabDef {
  id: LobbyTabId;
  label: string;
  icon: MenuIconName;
}

export const LOBBY_TABS: readonly LobbyTabDef[] = [
  { id: 'battle', label: 'Bataille', icon: 'swords' },
  { id: 'cards', label: 'Cartes', icon: 'cards' },
  { id: 'shop', label: 'Boutique', icon: 'shop' },
  { id: 'pve', label: 'Solo', icon: 'map' },
] as const;

interface LobbyShellProps {
  activeTab: LobbyTabId;
  onChangeTab: (tab: LobbyTabId) => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  upgradableCardsCount?: number;
  battleNotifCount?: number;
  notice?: string | null;
  children: ReactNode;
}

export function LobbyShell({
  activeTab,
  onChangeTab,
  onOpenProfile,
  onOpenSettings,
  upgradableCardsCount = 0,
  battleNotifCount = 0,
  notice = null,
  children,
}: LobbyShellProps) {
  const { profile } = useProfile();
  const [currencyInfo, setCurrencyInfo] = useState<CurrencyInfoKind | null>(null);
  const avatarVisual = resolveAvatarVisual(profile?.avatarId ?? DEFAULT_AVATAR_ID);

  return (
    <div className="relative grid h-dvh w-full place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_25%,#183851_0%,#0b1c2c_50%,#040b12_82%)]">
      {/* Fond illustré discret sur desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-cover bg-center opacity-40 sm:block"
        style={{
          backgroundImage:
            "linear-gradient(0deg, #050c17 0%, rgba(7, 19, 36, 0.72) 65%, rgba(6, 16, 26, 0.88) 100%), url('/assets/ui/lobby-bg.jpg')",
        }}
      />
      <div className="hidden sm:block">
        <ArtworkFrame />
      </div>

      {/* Conteneur mobile centré (plein écran sur mobile, cadre royal sur desktop) */}
      <div className="relative flex h-dvh w-full max-w-[548px] flex-col overflow-hidden mobile-frame-shell sm:h-[min(900px,calc(100dvh-28px))] sm:rounded-[12px] sm:border">
        {/* En-tête permanent du jeu */}
        <header className="relative z-20 flex min-h-[58px] shrink-0 items-center justify-between gap-1.5 border-b border-[#ad8753] mobile-steel-bar px-2.5 pt-[max(0.3rem,env(safe-area-inset-top))] pb-1.5 shadow-[inset_0_-3px_#07111c] sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src="/assets/ui/game-icon.png"
              alt="Slop Royale"
              className="h-9 w-9 shrink-0 rounded-lg border border-[#d3a459] shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
            />
            <span className="font-royal text-[14px] min-[400px]:text-[17px] leading-[1.05] font-black tracking-[0.04em] text-[#f7d18a] drop-shadow-[0_2px_1px_#000] truncate">
              Slop Royale
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              title="Or Royal — cliquer pour plus d'infos"
              data-reward-target="gold"
              onClick={() => {
                audioEngine.playUiClick();
                setCurrencyInfo('gold');
              }}
              className="flex items-center gap-1 rounded-[5px] border border-[#61543f] bg-[#091522] px-1.5 py-1 font-royal text-[11px] sm:text-xs font-extrabold text-[#f7d18a] tabular-nums shadow-[inset_0_1px_3px_rgba(0,0,0,0.65)] hover:border-[#f7d18a] active:scale-95 transition cursor-pointer"
            >
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile?.royalGold ?? 0} />
            </button>

            <button
              type="button"
              title="Cristaux Transcendants — cliquer pour plus d'infos"
              data-reward-target="crystals"
              onClick={() => {
                audioEngine.playUiClick();
                setCurrencyInfo('crystals');
              }}
              className="flex items-center gap-1 rounded-[5px] border border-[#61543f] bg-[#091522] px-1.5 py-1 font-royal text-[11px] sm:text-xs font-extrabold text-[#76e8c6] tabular-nums shadow-[inset_0_1px_3px_rgba(0,0,0,0.65)] hover:border-[#76e8c6] active:scale-95 transition cursor-pointer"
            >
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              <AnimatedCounter value={profile?.transcendentCrystals ?? 0} />
            </button>

            <button
              type="button"
              aria-label="Ouvrir les paramètres"
              title="Paramètres"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenSettings();
              }}
              className="mobile-bevel-panel grid size-10 shrink-0 place-items-center text-[#f7d18a] hover:text-[#fff5dd] cursor-pointer"
            >
              <MenuIcon name="settings" size={19} />
            </button>

            <button
              type="button"
              aria-label="Ouvrir le profil"
              onClick={() => {
                audioEngine.playUiClick();
                onOpenProfile();
              }}
              className="relative mobile-bevel-panel grid size-10 shrink-0 place-items-center p-0.5 cursor-pointer"
            >
              <div className="w-full h-full rounded-[6px] overflow-hidden bg-[#091522]">
                <CardPortrait
                  cardArt={avatarVisual.cardArt}
                  alt={profile?.displayName ?? 'Profil'}
                  badge={avatarVisual.badge}
                  sizes="36px"
                  fallbackClassName="text-[10px]"
                />
              </div>
              {profile && (
                <span className="absolute -bottom-1 -right-1 rounded-[3px] bg-[#091522] border border-[#d3a459] px-1 font-royal text-[8.5px] font-black text-[#fff5dd] leading-tight tabular-nums">
                  {profile.level}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Zone centrale de contenu (chaque vue gère son propre scroll fluide) */}
        <main className="relative z-10 flex flex-1 min-h-0 w-full flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top_right,#17415955,transparent_62%)] px-3.5 py-2.5 sm:px-5 sm:py-3.5">
          <div key={activeTab} className="flex flex-1 min-h-0 flex-col gap-2.5 ui-view-enter">
            {children}
          </div>
        </main>

        {/* Toast de retour discret */}
        <div
          aria-live="polite"
          className={
            notice
              ? 'pointer-events-none absolute inset-x-3 bottom-[74px] z-30 rounded-xl border border-[#426a5d] bg-[#142d2b]/95 px-3 py-2 text-center text-xs font-extrabold text-[#76e8c6] shadow-lg'
              : 'sr-only'
          }
        >
          {notice ?? ''}
        </div>

        {/* Barre de navigation basse à 4 onglets */}
        <nav
          aria-label="Navigation du lobby"
          className="relative z-20 grid shrink-0 grid-cols-4 items-center gap-1 border-t border-[#ac8752] mobile-steel-bar px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] shadow-[inset_0_3px_#07111c] sm:px-4"
        >
          {LOBBY_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (!active) {
                    audioEngine.playUiClick();
                    onChangeTab(tab.id);
                  }
                }}
                className={[
                  'relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-t-[48%] border-t py-1 font-royal text-[11px] sm:text-xs font-extrabold uppercase tracking-tight transition cursor-pointer',
                  active
                    ? 'border-[#c99e63] bg-[radial-gradient(ellipse_at_top,rgba(197,140,63,0.34),transparent_77%)] text-[#f7d18a] before:absolute before:-top-[3px] before:left-[calc(50%-3px)] before:size-1.5 before:rotate-45 before:bg-[#f7d18a]'
                    : 'border-transparent text-[#b8c6d0] hover:bg-[#102437]/70 hover:text-[#fff5dd]',
                ].join(' ')}
              >
                <MenuIcon name={tab.icon} size={19} />
                <span className="leading-none">{tab.label}</span>
                {tab.id === 'cards' && upgradableCardsCount > 0 && (
                  <RoyalNotifSeal
                    count={upgradableCardsCount}
                    variant="emerald"
                    className="absolute top-0.5 right-[calc(50%-24px)] z-10"
                  />
                )}
                {tab.id === 'battle' && battleNotifCount > 0 && activeTab !== 'battle' && (
                  <RoyalNotifSeal
                    count={battleNotifCount}
                    variant="ruby"
                    className="absolute top-0.5 right-[calc(50%-24px)] z-10"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <CurrencyInfoModal
        kind={currencyInfo}
        onClose={() => setCurrencyInfo(null)}
        royalGold={profile?.royalGold ?? 0}
        transcendentCrystals={profile?.transcendentCrystals ?? 0}
      />
    </div>
  );
}
