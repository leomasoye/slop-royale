import type { ReactNode } from 'react';
import { audioEngine } from '../audio/AudioEngine';

export type LobbyTabId = 'battle' | 'cards' | 'shop' | 'pve' | 'ranked' | 'profile' | 'quests';

interface LobbyTabDef {
  id: Exclude<LobbyTabId, 'quests'>;
  label: string;
}

export const LOBBY_TABS: readonly LobbyTabDef[] = [
  { id: 'battle', label: 'Bataille' },
  { id: 'cards', label: 'Cartes' },
  { id: 'shop', label: 'Boutique' },
  { id: 'pve', label: 'Solo PvE' },
  { id: 'ranked', label: 'Classement' },
  { id: 'profile', label: 'Profil' },
] as const;

interface LobbyShellProps {
  activeTab: LobbyTabId;
  onChangeTab: (tab: LobbyTabId) => void;
  children: ReactNode;
}

function TabIcon({ id, active }: { id: Exclude<LobbyTabId, 'quests'>; active: boolean }) {
  const stroke = active ? '#091428' : '#C8AA6E';
  const accent = active ? '#091428' : '#0AC8B9';

  switch (id) {
    case 'battle':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M5 19L19 5M15 5H19V9M5 5L19 19M5 9V5H9"
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'cards':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <rect
            x="4"
            y="5"
            width="10"
            height="14"
            rx="1.5"
            stroke={stroke}
            strokeWidth="1.9"
          />
          <path
            d="M14 7.5H17.5C18.33 7.5 19 8.17 19 9V18.5C19 19.33 18.33 20 17.5 20H9.5"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="9" cy="12" r="1.5" fill={accent} />
        </svg>
      );
    case 'shop':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M4 9L5.5 4.5H18.5L20 9M4 9H20M4 9C4 10.66 5.34 12 7 12C8.66 12 10 10.66 10 9C10 10.66 11.34 12 13 12C14.66 12 16 10.66 16 9C16 10.66 17.34 12 19 12C19.35 12 19.69 11.94 20 11.83"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.5 12V19.5H18.5V12"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M10 19.5V15.5H14V19.5" stroke={stroke} strokeWidth="1.7" strokeLinejoin="round" />
        </svg>
      );
    case 'pve':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M4 17L6 8L10.5 12L12 6L13.5 12L18 8L20 17H4Z"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M5 19.5H19" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'ranked':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M7 5H17V10C17 12.76 14.76 15 12 15C9.24 15 7 12.76 7 10V5Z"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M7 7H4.5C4.5 9.5 5.5 11 7 11M17 7H19.5C19.5 9.5 18.5 11 17 11M12 15V19M8.5 19H15.5"
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'profile':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
          <path
            d="M12 3.5L19 6.5V12C19 16.2 15.9 19.6 12 20.8C8.1 19.6 5 16.2 5 12V6.5L12 3.5Z"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="10.2" r="2.2" stroke={accent} strokeWidth="1.7" />
          <path
            d="M8.6 16.2C9.5 14.7 10.6 14 12 14C13.4 14 14.5 14.7 15.4 16.2"
            stroke={accent}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function LobbyShell({ activeTab, onChangeTab, children }: LobbyShellProps) {
  return (
    <div className="relative h-full w-full flex flex-col bg-[#060D1A] overflow-hidden">
      {/* Fond arène portrait centré + fondu latéral sur grand écran */}
      <div
        aria-hidden="true"
        className="absolute left-1/2 -translate-x-1/2 top-0 h-full w-full max-w-[460px] pointer-events-none overflow-hidden"
        style={{
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, black 7%, black 93%, transparent 100%)',
          maskImage:
            'linear-gradient(90deg, transparent 0%, black 7%, black 93%, transparent 100%)',
        }}
      >
        <img
          src="/assets/ui/lobby-bg.jpg"
          alt=""
          className="w-full h-full object-cover opacity-85"
        />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 25%, rgba(6, 13, 26, 0.25) 0%, rgba(6, 13, 26, 0.56) 55%, rgba(4, 9, 20, 0.72) 100%)',
        }}
      />

      {/* Micro-animation d'arrière-plan discrète (dégradé respirant + géométrie sacrée) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none ui-ambient-breathe"
        style={{
          background:
            'radial-gradient(circle at 50% 32%, rgba(10, 200, 185, 0.42) 0%, rgba(200, 170, 110, 0.16) 45%, transparent 72%)',
        }}
      />
      <svg
        viewBox="0 0 200 200"
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] opacity-[0.07] pointer-events-none ui-ambient-rotate"
      >
        <circle cx="100" cy="100" r="88" fill="none" stroke="#C8AA6E" strokeWidth="0.8" strokeDasharray="6 6" />
        <circle cx="100" cy="100" r="64" fill="none" stroke="#0AC8B9" strokeWidth="0.7" strokeDasharray="3 5" />
        <polygon points="100,14 174,57 174,143 100,186 26,143 26,57" fill="none" stroke="#C8AA6E" strokeWidth="0.7" />
      </svg>

      {/* Particules arcaniques subtiles */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        {[
          { left: '10%', delay: '0s', dur: '3.4s', gold: false },
          { left: '22%', delay: '0.8s', dur: '3.9s', gold: true },
          { left: '36%', delay: '1.3s', dur: '3.6s', gold: false },
          { left: '50%', delay: '0.4s', dur: '4.1s', gold: true },
          { left: '64%', delay: '1.7s', dur: '3.5s', gold: false },
          { left: '76%', delay: '0.9s', dur: '3.8s', gold: true },
          { left: '88%', delay: '1.4s', dur: '3.3s', gold: false },
          { left: '94%', delay: '2.1s', dur: '4.0s', gold: true },
        ].map((sp, idx) => (
          <span
            key={idx}
            className={[
              'absolute bottom-16 w-1 h-1 rounded-full hex-spark-rise opacity-70',
              sp.gold
                ? 'bg-[#FACC15] shadow-[0_0_8px_#FACC15]'
                : 'bg-[#0AC8B9] shadow-[0_0_8px_#0AC8B9]',
            ].join(' ')}
            style={{
              left: sp.left,
              ['--spark-delay' as string]: sp.delay,
              ['--spark-dur' as string]: sp.dur,
            }}
          />
        ))}
      </div>

      {/* Zone de contenu défilable */}
      <main className="relative z-10 flex-1 min-h-0 w-full overflow-y-auto touch-pan-y px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
        <div
          key={activeTab}
          className="w-full max-w-sm mx-auto flex flex-col gap-4 ui-view-enter"
        >
          {children}
        </div>
      </main>

      {/* Barre de navigation inférieure Obsidienne & Or Forgé */}
      <nav
        aria-label="Navigation du lobby"
        className="relative z-20 shrink-0 w-full border-t-2 border-[#C8AA6E]/75 bg-gradient-to-b from-[#112036] via-[#091428] to-[#040914] shadow-[0_-8px_24px_rgba(0,0,0,0.75)] pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 px-1.5 sm:px-3"
      >
        <div className="w-full max-w-md mx-auto grid grid-cols-6 gap-0.5 sm:gap-1">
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
                  'flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 sm:px-1 rounded-xl font-royal font-black uppercase tracking-tight transition cursor-pointer',
                  active
                    ? 'royal-gold-btn'
                    : 'royal-stone-bar text-[#C8AA6E] hover:text-[#F0E6D2]',
                ].join(' ')}
              >
                <TabIcon id={tab.id} active={active} />
                <span className="text-[8px] sm:text-[9.5px] leading-none truncate max-w-full">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
