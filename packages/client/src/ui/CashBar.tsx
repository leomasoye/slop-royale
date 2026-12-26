import { useEffect, useRef, useState } from 'react';
import { MAX_CASH } from '@slop-royale/shared';
import { BronzeCoinIcon } from './BronzeCoinIcon';

interface CashBarProps {
  cash: number;
  cashMultiplier: 1 | 2 | 3;
  isFrozen?: boolean;
}

export function CashBar({ cash, cashMultiplier, isFrozen = false }: CashBarProps) {
  const wholeCash = Math.floor(cash);
  const progressPct = Math.min(100, Math.max(0, (cash / MAX_CASH) * 100));
  const prevWholeRef = useRef(wholeCash);
  const [coinPopKey, setCoinPopKey] = useState(0);

  useEffect(() => {
    if (wholeCash > prevWholeRef.current) {
      setCoinPopKey((k) => k + 1);
    }
    prevWholeRef.current = wholeCash;
  }, [wholeCash]);

  return (
    <div className="w-full max-w-[460px] portrait:md:max-w-[600px] mx-auto px-2 sm:px-3 pb-1 sm:pb-1.5">
      <div
        className={[
          'battle-cash-panel flex items-center gap-1.5 sm:gap-2.5 royal-wood-panel rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5',
          isFrozen
            ? 'border-[#818CF8]/75'
            : cashMultiplier === 3
              ? 'border-[#FACC15]/75'
              : '',
        ].join(' ')}
      >
        {/* Médaillon Pièces de Bronze */}
        <div
          key={coinPopKey}
          className={[
            'royal-bronze-seal flex items-center justify-center gap-1 min-w-[50px] sm:min-w-[58px] h-7 sm:h-8 rounded-full px-1.5 sm:px-2',
            coinPopKey > 0 ? 'royal-coin-pop' : '',
          ].join(' ')}
        >
          <BronzeCoinIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="font-royal font-black text-xs sm:text-sm tabular-nums">{wholeCash}</span>
        </div>

        {/* Jauge Énergie Hextech / Bronze 0 à 10 */}
        <div className="relative flex-1 h-3.5 sm:h-4 bg-[#050B16] rounded-md overflow-hidden border border-[#785A28] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
          <div
            className={[
              'relative h-full transition-[width] duration-75',
              isFrozen
                ? 'bg-gradient-to-r from-[#4338CA] via-[#818CF8] to-[#E0E7FF] shadow-[0_0_12px_rgba(129,140,248,0.65)]'
                : cashMultiplier === 3
                  ? 'bg-gradient-to-r from-[#A855F7] via-[#FACC15] to-[#FEF08A] shadow-[0_0_14px_rgba(250,204,21,0.75)]'
                  : cashMultiplier === 2
                    ? 'bg-gradient-to-r from-[#0AC8B9] via-[#5EEAD4] to-[#C8AA6E] shadow-[0_0_12px_rgba(10,200,185,0.65)]'
                    : 'bg-gradient-to-r from-[#8E6225] via-[#C89B3C] to-[#F5E6C4]',
            ].join(' ')}
            style={{ width: `${progressPct}%` }}
          />
          <div className="absolute inset-0 grid grid-cols-10 pointer-events-none">
            {Array.from({ length: MAX_CASH }).map((_, idx) => (
              <div
                key={idx}
                className={idx < MAX_CASH - 1 ? 'border-r border-[#060D1A]/80' : ''}
              />
            ))}
          </div>
        </div>

        {/* État figé, surcharge x2 / x3 ou plafond */}
        {isFrozen ? (
          <div className="px-2 py-1 rounded-md border border-[#818CF8]/70 bg-[#1E1B4B]/90 flex items-center">
            <span className="font-royal font-black text-[10px] text-[#E0E7FF] tracking-wide leading-none uppercase">
              FIGÉ
            </span>
          </div>
        ) : cashMultiplier === 3 ? (
          <div className="royal-god-btn px-2 py-1 rounded-md flex items-center gap-1 animate-pulse">
            <span className="font-royal font-black text-[11px] text-[#FEF9C3] leading-none">
              x3
            </span>
            <BronzeCoinIcon className="w-3.5 h-3.5" />
          </div>
        ) : cashMultiplier === 2 ? (
          <div className="royal-blue-btn px-2 py-1 rounded-md flex items-center gap-1 animate-pulse">
            <span className="font-royal font-black text-[11px] text-[#CDFAFA] leading-none">
              x2
            </span>
            <BronzeCoinIcon className="w-3.5 h-3.5" />
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <span className="font-royal font-bold text-[10px] text-[#C8AA6E] tracking-tight">
              /{MAX_CASH}
            </span>
            <BronzeCoinIcon className="w-3.5 h-3.5 opacity-85" />
          </div>
        )}
      </div>
    </div>
  );
}
