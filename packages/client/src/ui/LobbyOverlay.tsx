import { DECK_SIZE, type BotDifficulty } from '@slop-royale/shared';
import { InstallBanner } from '../pwa/InstallBanner';

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  onStartSolo: () => void;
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
}: LobbyOverlayProps) {
  return (
    <div className="relative h-full w-full flex flex-col items-center justify-center px-5 py-6 overflow-y-auto bg-[#1A120B]">
      {/* Fond peint de cour royale + voile chaud */}
      <img
        src="/assets/ui/lobby-bg.png"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(26,18,11,0.2)_0%,_rgba(20,12,7,0.88)_85%)] pointer-events-none" />

      <div className="relative z-10 w-full max-w-sm flex flex-col gap-5">
        {/* Blason & Bannière Royale */}
        <div className="text-center space-y-2.5">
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

        {/* Coffre / Panneau Chêne & Parchemin */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-4">
          {/* Choix du rang du Bot */}
          <div className="royal-parchment rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-royal font-black text-xs uppercase text-[#3B2414]">
                Adversaire IA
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

          {/* Bouton Or Martelé */}
          <button
            type="button"
            onClick={onStartSolo}
            className="w-full py-3.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-base uppercase tracking-wider cursor-pointer"
          >
            Livrer Bataille (Solo)
          </button>

          {/* Encart Duel entre Amis */}
          <div className="royal-parchment rounded-xl p-3 space-y-1 opacity-90">
            <div className="flex items-center justify-between">
              <span className="font-royal font-black text-xs uppercase text-[#3B2414]">
                Duel entre Amis (Lien / Code)
              </span>
              <span className="px-2 py-0.5 rounded bg-[#3B2414] text-[#FEF08A] font-royal font-bold text-[10px] uppercase">
                Étape 3
              </span>
            </div>
            <p className="text-xs font-semibold text-[#5C3A21]">
              Salons privés par code court et invitation directe via lien mobile.
            </p>
          </div>
        </div>

        <InstallBanner />
      </div>
    </div>
  );
}
