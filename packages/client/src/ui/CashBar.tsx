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

        {/* Jauge Pièces de Bronze 0 à 10 */}
        <div className="relative flex-1 h-4 bg-[#140B05] rounded-md overflow-hidden border-2 border-[#1A0F07] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]">
          <div
            className="h-full bg-gradient-to-b from-[#F8CFA0] via-[#CD7F32] to-[#8A4414] transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
          <div className="absolute inset-0 grid grid-cols-10 pointer-events-none">
            {Array.from({ length: MAX_CASH }).map((_, idx) => (
              <div
                key={idx}
                className={idx < MAX_CASH - 1 ? 'border-r border-[#140B05]/85' : ''}
              />
            ))}
          </div>
        </div>

        {/* Bannière x2 Pièces de Bronze en dernière minute / Mort Subite */}
        {isDoubleCash ? (
          <div className="royal-crimson-banner px-2 py-1 rounded-md flex items-center gap-1 animate-pulse">
            <span className="font-royal font-black text-[11px] text-[#F8D2A6] leading-none">
              x2
            </span>
            <BronzeCoinIcon className="w-3.5 h-3.5" />
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <span className="font-royal font-bold text-[10px] text-[#E3CFA6] tracking-tight">
              /{MAX_CASH}
            </span>
            <BronzeCoinIcon className="w-3.5 h-3.5 opacity-85" />
          </div>
        )}
      </div>
    </div>
  );
}
