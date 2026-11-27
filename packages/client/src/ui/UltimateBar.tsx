import { getCharacterDef } from '@slop-royale/shared';

export interface UltimateHudItem {
  defId: string;
  charge: number;
  maxCharge: number;
  isOnField: boolean;
  isActive: boolean;
  canActivate: boolean;
}

interface UltimateBarProps {
  ultimates: UltimateHudItem[];
  onActivate: (defId: string) => void;
}

export function UltimateBar({ ultimates, onActivate }: UltimateBarProps) {
  if (ultimates.length === 0) return null;

  return (
    <div className="w-full max-w-[440px] mx-auto px-3 pb-1.5">
      <div className="royal-wood-panel rounded-xl px-2 py-1.5 flex items-center gap-1.5">
        <span className="font-royal font-black text-[9px] uppercase tracking-wider text-[#C8AA6E] shrink-0 px-1">
          Ultimes
        </span>

        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          {ultimates.map((item) => {
            const def = getCharacterDef(item.defId);
            const ult = def.ultimate;
            if (!ult) return null;

            const pct = Math.max(
              0,
              Math.min(100, (item.charge / Math.max(1, item.maxCharge)) * 100)
            );
            const isFull = item.charge >= item.maxCharge;

            return (
              <button
                key={item.defId}
                type="button"
                disabled={!item.canActivate}
                onClick={() => onActivate(item.defId)}
                title={`${ult.name} : ${ult.description}`}
                className={[
                  'relative flex-1 min-w-0 h-10 rounded-lg px-1.5 py-1 flex items-center gap-1.5 text-left transition-transform overflow-hidden select-none',
                  item.canActivate
                    ? 'royal-gold-btn hex-shimmer royal-ult-ready cursor-pointer active:translate-y-0.5'
                    : item.isActive
                      ? 'royal-blue-btn cursor-default'
                      : 'royal-stone-bar opacity-90 cursor-not-allowed',
                ].join(' ')}
              >
                <div
                  className={[
                    'w-7 h-7 shrink-0 rounded overflow-hidden border bg-[#060D1A]',
                    item.canActivate
                      ? 'border-[#451A03]'
                      : item.isActive
                        ? 'border-[#0AC8B9]'
                        : 'border-[#785A28]/70',
                  ].join(' ')}
                >
                  {def.visuals.cardArt ? (
                    <img
                      src={def.visuals.cardArt}
                      alt={def.name}
                      draggable={false}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-royal text-[9px] text-[#F0E6D2]">
                      {def.visuals.placeholder.badge}
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="flex items-center justify-between gap-1 leading-none">
                    <span
                      className={[
                        'font-royal font-black text-[9px] uppercase truncate',
                        item.canActivate ? 'text-[#091428]' : 'text-[#F0E6D2]',
                      ].join(' ')}
                    >
                      {def.name}
                    </span>
                    <span
                      className={[
                        'font-royal font-black text-[8.5px] uppercase shrink-0 tabular-nums',
                        item.canActivate
                          ? 'text-[#091428]'
                          : item.isActive
                            ? 'text-[#5EEAD4]'
                            : isFull
                              ? 'text-[#FACC15]'
                              : 'text-[#C8AA6E]',
                      ].join(' ')}
                    >
                      {item.canActivate
                        ? 'ULTIME!'
                        : item.isActive
                          ? 'ACTIF'
                          : isFull && !item.isOnField
                            ? 'Hors jeu'
                            : `${Math.floor(pct)}%`}
                    </span>
                  </div>

                  <div
                    className={[
                      'h-1.5 w-full rounded-sm overflow-hidden border',
                      item.canActivate
                        ? 'bg-[#451A03]/30 border-[#451A03]/60'
                        : 'bg-[#050B16] border-[#785A28]/60',
                    ].join(' ')}
                  >
                    <div
                      className={[
                        'h-full transition-[width] duration-100',
                        item.canActivate
                          ? 'bg-[#091428]'
                          : item.isActive
                            ? 'bg-gradient-to-r from-[#0AC8B9] to-[#A5F3FC]'
                            : isFull
                              ? 'bg-gradient-to-r from-[#EAB308] to-[#FEF08A]'
                              : 'bg-gradient-to-r from-[#8E6225] via-[#C89B3C] to-[#0AC8B9]',
                      ].join(' ')}
                      style={{ width: `${item.isActive ? 100 : pct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
