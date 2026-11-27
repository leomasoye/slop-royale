import { MAX_CASH } from '@slop-royale/shared';
import { BronzeCoinIcon } from './BronzeCoinIcon';

interface CashBarProps {
  cash: number;
  isDoubleCash: boolean;
}

export function CashBar({ cash, isDoubleCash }: CashBarProps) {
  const wholeCash = Math.floor(cash);
  const progressPct = Math.min(100, Math.max(0, (cash / MAX_CASH) * 100));

  return (
    <div className="w-full max-w-[440px] mx-auto px-3 pb-2">
      <div className="flex items-center gap-2.5 royal-wood-panel rounded-xl px-2.5 py-1.5">
        {/* Médaillon Pièces de Bronze */}
        <div className="royal-bronze-seal flex items-center justify-center gap-1 min-w-[58px] h-8 rounded-full px-2">
          <BronzeCoinIcon className="w-4 h-4 shrink-0" />
          <span className="font-royal font-black text-sm tabular-nums">{wholeCash}</span>
        </div>

        {/* Jauge Énergie Hextech / Bronze 0 à 10 */}
        <div className="relative flex-1 h-4 bg-[#050B16] rounded-md overflow-hidden border border-[#785A28] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
          <div
            className={[
              'relative h-full transition-[width] duration-75 hex-shimmer',
              isDoubleCash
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

        {/* Surcharge x2 en fin de match / Mort Subite */}
        {isDoubleCash ? (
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
