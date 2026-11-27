import { useState } from 'react';
import { DECK_SIZE, type BotDifficulty } from '@slop-royale/shared';
import { InstallBanner } from '../pwa/InstallBanner';

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  onStartSolo: () => void;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  onlineBusy: boolean;
  onlineError: string | null;
}

const DIFFICULTIES: { id: BotDifficulty; label: string; hint: string }[] = [
  { id: 'chill', label: 'Écuyer', hint: 'Rythme posé' },
  { id: 'normal', label: 'Chevalier', hint: 'Équilibré' },
  { id: 'hard', label: 'Roi', hint: 'Contres vifs' },
];

export function LobbyOverlay({
  difficulty,
  onChangeDifficulty,
  onStartSolo,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onlineBusy,
  onlineError,
}: LobbyOverlayProps) {
  const [joinCode, setJoinCode] = useState('');

  return (
    <div className="relative h-full w-full flex flex-col items-center justify-center px-5 py-6 overflow-y-auto bg-[#1A120B]">
      {/* Fond cartoon cour royale + voile chaud */}
      <img
        src="/assets/ui/lobby-bg.png"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(26,18,11,0.22)_0%,_rgba(20,12,7,0.88)_85%)] pointer-events-none" />

      <div className="relative z-10 w-full max-w-sm flex flex-col gap-4">
        {/* Blason & Bannière Royale */}
        <div className="text-center space-y-2">
          <div className="inline-block royal-stone-bar px-3 py-1 rounded-md">
            <span className="font-royal font-bold text-[10px] uppercase tracking-widest text-[#FEF3C7]">
              1 Donjon · 2 Ponts · {DECK_SIZE} Cartes
            </span>
          </div>

          <div className="royal-crimson-banner rounded-xl px-5 py-3 mx-auto inline-block relative">
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-5 h-3 bg-[#EAB308] border border-[#451A03] rounded-t-sm" />
            <h1 className="font-royal font-black text-3xl sm:text-4xl tracking-wider text-[#FEF08A] drop-shadow-[0_2px_0_#450A0A] leading-none">
              SLOP ROYALE
            </h1>
          </div>

          <p className="text-base font-semibold text-[#EFE2C4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            Gère tes pièces de bronze, tiens les deux ponts et fais tomber le donjon adverse.
          </p>
        </div>

        {/* Panneau Duel entre Amis (En ligne) */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#FEF08A]">
              Duel entre Amis (En ligne)
            </span>
            <span className="px-2 py-0.5 rounded bg-[#22C55E] text-[#14110F] font-royal font-black text-[10px] uppercase">
              1v1 Live
            </span>
          </div>

          <button
            type="button"
            disabled={onlineBusy}
            onClick={onCreateOnlineRoom}
            className="w-full py-3 px-4 rounded-xl royal-blue-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
          >
            {onlineBusy ? 'Connexion...' : 'Créer un Salon'}
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length >= 4 && !onlineBusy) {
                onJoinOnlineRoom(joinCode.trim());
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
              placeholder="CODE (EX: K7M2)"
              aria-label="Code du salon"
              className="flex-1 min-w-0 rounded-xl bg-[#F5ECD4] border-2 border-[#3B2414] px-3 py-2 font-royal font-black text-sm uppercase tracking-widest text-[#2C160B] placeholder:text-[#8C7A5B] placeholder:tracking-normal focus:outline-none focus:border-[#EAB308]"
            />
            <button
              type="submit"
              disabled={onlineBusy || joinCode.trim().length < 4}
              className="px-4 py-2 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-50"
            >
              Rejoindre
            </button>
          </form>

          {onlineError && (
            <div className="rounded-lg bg-[#7F1D1D] border border-[#FCA5A5]/40 px-3 py-1.5 text-xs font-bold text-[#FEE2E2]">
              {onlineError}
            </div>
          )}
        </div>

        {/* Panneau Solo contre l'IA */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="royal-parchment rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-royal font-black text-xs uppercase text-[#3B2414]">
                Entraînement Solo (IA)
              </span>
              <span className="text-xs font-bold text-[#78350F]">
                {DIFFICULTIES.find((d) => d.id === difficulty)?.hint}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTIES.map((d) => {
                const active = d.id === difficulty;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onChangeDifficulty(d.id)}
                    className={[
                      'py-2 px-2 rounded-lg font-royal font-bold text-[11px] uppercase transition cursor-pointer',
                      active
                        ? 'royal-blue-btn'
                        : 'royal-stone-bar text-[#F5ECD4] hover:brightness-110',
                    ].join(' ')}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onStartSolo}
            className="w-full py-3 px-4 rounded-xl royal-gold-btn font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            Livrer Bataille (Solo)
          </button>
        </div>

        <InstallBanner />
      </div>
    </div>
  );
}
