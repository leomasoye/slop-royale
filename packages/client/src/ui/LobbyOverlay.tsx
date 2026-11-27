import { useState } from 'react';
import {
  DECK_SIZE,
  getAverageDeckCost,
  getCharacterDef,
  type BotDifficulty,
} from '@slop-royale/shared';
import { InstallBanner } from '../pwa/InstallBanner';
import { BronzeCoinIcon } from './BronzeCoinIcon';

interface LobbyOverlayProps {
  difficulty: BotDifficulty;
  onChangeDifficulty: (difficulty: BotDifficulty) => void;
  activeDeck: string[];
  activeDeckSlot: number;
  onOpenDeckBuilder: () => void;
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
  activeDeck,
  activeDeckSlot,
  onOpenDeckBuilder,
  onStartSolo,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onlineBusy,
  onlineError,
}: LobbyOverlayProps) {
  const [joinCode, setJoinCode] = useState('');
  const avgCost = getAverageDeckCost(activeDeck);

  return (
    <div className="relative h-full w-full flex flex-col items-center justify-center px-5 py-6 overflow-y-auto bg-[#060D1A]">
      {/* Fond arène + voile nuit arcanique Hextech */}
      <img
        src="/assets/ui/lobby-bg.png"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-30 saturate-75 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 25%, rgba(10, 200, 185, 0.14) 0%, rgba(9, 20, 38, 0.82) 55%, rgba(4, 9, 20, 0.96) 100%)',
        }}
      />

      {/* Particules arcaniques subtiles */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        {[
          { left: '16%', delay: '0s', dur: '3.2s' },
          { left: '38%', delay: '1.1s', dur: '3.8s' },
          { left: '64%', delay: '0.6s', dur: '3.4s' },
          { left: '84%', delay: '1.6s', dur: '3.6s' },
        ].map((sp, idx) => (
          <span
            key={idx}
            className="absolute bottom-12 w-1 h-1 rounded-full bg-[#0AC8B9] shadow-[0_0_8px_#0AC8B9] hex-spark-rise opacity-70"
            style={{
              left: sp.left,
              ['--spark-delay' as string]: sp.delay,
              ['--spark-dur' as string]: sp.dur,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 w-full max-w-sm flex flex-col gap-3.5">
        {/* Blason & Titre Hextech */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 royal-stone-bar px-3 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0AC8B9] shadow-[0_0_6px_#0AC8B9]" />
            <span className="font-royal font-bold text-[10px] uppercase tracking-[0.16em] text-[#C8AA6E]">
              1 Donjon · 2 Ponts · {DECK_SIZE} Cartes
            </span>
          </div>

          <div className="relative py-1">
            <h1 className="font-royal font-black text-3xl sm:text-4xl tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-[#FAF0D7] via-[#C8AA6E] to-[#8E6225] drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] leading-none">
              SLOP ROYALE
            </h1>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="h-[1px] w-14 bg-gradient-to-r from-transparent to-[#C8AA6E]/80" />
              <span className="w-2 h-2 rotate-45 bg-[#0AC8B9] border border-[#FAF0D7] shadow-[0_0_8px_#0AC8B9]" />
              <span className="h-[1px] w-14 bg-gradient-to-l from-transparent to-[#C8AA6E]/80" />
            </div>
          </div>

          <p className="text-sm font-medium text-[#A09B8C] leading-snug">
            Maîtrise tes pièces de bronze, contrôle les ponts et brise le bastion adverse.
          </p>
        </div>

        {/* Aperçu du Deck Actif */}
        <div className="royal-wood-panel rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E] truncate">
                Deck {activeDeckSlot + 1}
              </span>
              <span className="px-1.5 py-0.5 rounded-full royal-stone-bar flex items-center gap-1 font-royal font-black text-[10px] text-[#F0E6D2]">
                <BronzeCoinIcon className="w-2.5 h-2.5" />
                <span className="tabular-nums">{avgCost.toFixed(1)}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenDeckBuilder}
              className="px-3 py-1 rounded-lg royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer shrink-0"
            >
              Modifier
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {activeDeck.map((cardId) => {
              const def = getCharacterDef(cardId);
              return (
                <button
                  key={cardId}
                  type="button"
                  onClick={onOpenDeckBuilder}
                  className="relative h-[68px] flex flex-col justify-between royal-card-frame rounded-lg p-1 cursor-pointer hover:brightness-110 transition"
                >
                  <span className="absolute -top-1.5 -right-1 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9px] leading-none">
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-2.5 h-2.5" />
                  </span>

                  <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    {def.visuals.cardArt ? (
                      <img
                        src={def.visuals.cardArt}
                        alt={def.name}
                        draggable={false}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-royal text-[10px] text-[#F0E6D2]">
                        {def.visuals.placeholder.badge}
                      </div>
                    )}
                  </div>

                  <div className="mt-0.5 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/40 px-0.5 py-[1px] text-center leading-none">
                    <div className="font-royal font-black text-[8px] text-[#F0E6D2] truncate uppercase">
                      {def.name}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Panneau Duel entre Amis (En ligne) */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
              Duel en Ligne (1v1)
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#0A323C] border border-[#0AC8B9]/65 text-[#CDFAFA] font-royal font-black text-[10px] uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0AC8B9] animate-pulse" />
              Live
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
              className="flex-1 min-w-0 rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 font-royal font-black text-sm uppercase tracking-widest text-[#F0E6D2] placeholder:text-[#64748B] placeholder:tracking-normal focus:outline-none focus:border-[#0AC8B9] focus:shadow-[0_0_12px_rgba(10,200,185,0.28)]"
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
            <div className="rounded-lg bg-[#4C0519]/90 border border-[#FB7185]/50 px-3 py-1.5 text-xs font-semibold text-[#FFE4E6]">
              {onlineError}
            </div>
          )}
        </div>

        {/* Panneau Solo contre l'IA */}
        <div className="royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="royal-parchment rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#C8AA6E]">
                Entraînement Solo (IA)
              </span>
              <span className="text-xs font-semibold text-[#0AC8B9]">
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
                        : 'royal-stone-bar text-[#A09B8C] hover:text-[#F0E6D2]',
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
            className="w-full py-3 px-4 rounded-xl royal-gold-btn hex-shimmer font-royal font-black text-sm uppercase tracking-wider cursor-pointer"
          >
            Livrer Bataille (Solo)
          </button>
        </div>

        <InstallBanner />
      </div>
    </div>
  );
}
