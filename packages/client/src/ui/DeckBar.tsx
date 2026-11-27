import { getCharacterDef } from '@slop-royale/shared';
import { BronzeCoinIcon } from './BronzeCoinIcon';

interface DeckBarProps {
  hand: string[];
  nextCard: string | null;
  cash: number;
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onStartDrag: (cardId: string, clientX: number, clientY: number) => void;
}

export function DeckBar({
  hand,
  nextCard,
  cash,
  selectedCardId,
  onSelectCard,
  onStartDrag,
}: DeckBarProps) {
  const nextDef = nextCard ? getCharacterDef(nextCard) : null;

  return (
    <div className="w-full max-w-[440px] mx-auto px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="royal-wood-panel rounded-2xl p-2 flex items-stretch gap-2">
        {/* 3 cartes jouables en main */}
        <div className="flex-1 min-w-0 grid grid-cols-3 gap-2">
          {hand.map((cardId, slotIndex) => {
            const def = getCharacterDef(cardId);
            const affordable = cash >= def.cost;
            const isSelected = selectedCardId === cardId;
            const missingRatio = affordable ? 0 : Math.max(0, Math.min(1, 1 - cash / def.cost));

            return (
              <div key={slotIndex} className="min-w-0">
                <button
                  key={cardId}
                  type="button"
                  onPointerDown={(e) => {
                    if (!affordable) return;
                    e.preventDefault();
                    onStartDrag(cardId, e.clientX, e.clientY);
                  }}
                  onClick={(e) => {
                    if (e.detail !== 0 || !affordable) return;
                    onSelectCard(isSelected ? null : cardId);
                  }}
                  className={[
                    'relative w-full flex flex-col justify-between rounded-lg p-1 transition-transform touch-none select-none overflow-visible royal-card-enter',
                    'h-[98px]',
                    isSelected
                      ? 'royal-card-frame-selected -translate-y-2'
                      : affordable
                        ? 'royal-card-frame active:translate-y-0.5 cursor-pointer'
                        : 'royal-card-frame opacity-80 cursor-not-allowed',
                  ].join(' ')}
                >
                  {/* Sceau pièce de bronze (coût) */}
                  <span
                    className={[
                      'absolute -top-2.5 -right-1.5 z-20 px-1.5 h-6 rounded-full flex items-center justify-center gap-0.5 font-royal font-black text-[11px] leading-none',
                      affordable
                        ? 'royal-bronze-seal'
                        : 'bg-[#101C30] border border-[#475569] text-[#94A3B8]',
                    ].join(' ')}
                  >
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-3 h-3" />
                  </span>

                  {/* Portrait stylisé encadré */}
                  <div className="relative w-full flex-1 min-h-0 rounded overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    {def.visuals.cardArt ? (
                      <img
                        src={def.visuals.cardArt}
                        alt={def.name}
                        draggable={false}
                        className={[
                          'w-full h-full object-cover object-top transition',
                          affordable ? '' : 'grayscale brightness-65',
                        ].join(' ')}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-royal text-xs text-[#F0E6D2]">
                        {def.visuals.placeholder.badge}
                      </div>
                    )}

                    {!affordable && (
                      <div
                        className="absolute inset-x-0 top-0 bg-[#060D1A]/70 pointer-events-none transition-[height] duration-75"
                        style={{ height: `${missingRatio * 100}%` }}
                      />
                    )}
                  </div>

                  {/* Cartouche Hextech du nom */}
                  <div className="mt-1 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/45 px-1 py-0.5 text-center leading-none">
                    <div className="font-royal font-black text-[9.5px] text-[#F0E6D2] truncate uppercase tracking-wide">
                      {def.name}
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* Séparateur arcanique or & cyan */}
        <div
          aria-hidden="true"
          className="w-[1.5px] my-1 rounded-full bg-gradient-to-b from-transparent via-[#C8AA6E]/60 to-transparent shrink-0"
        />

        {/* 4e carte en attente (Suivante) */}
        <div
          aria-label={nextDef ? `Prochaine carte : ${nextDef.name}` : 'Prochaine carte'}
          className="w-[72px] shrink-0 flex flex-col items-center justify-between royal-next-slot rounded-xl p-1.5 pointer-events-none select-none"
        >
          <span className="font-royal font-bold text-[8.5px] uppercase tracking-wider text-[#0AC8B9] leading-none">
            ↻ Suiv.
          </span>

          {nextDef ? (
            <div
              key={nextDef.id}
              className="relative w-full flex-1 mt-1 flex flex-col justify-between royal-card-frame rounded-md p-0.5 royal-next-enter"
            >
              <span className="absolute -top-1.5 -right-1 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9.5px] leading-none">
                <span>{nextDef.cost}</span>
                <BronzeCoinIcon className="w-2.5 h-2.5" />
              </span>

              <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/60 bg-[#060D1A]">
                {nextDef.visuals.cardArt ? (
                  <img
                    src={nextDef.visuals.cardArt}
                    alt={nextDef.name}
                    draggable={false}
                    className="w-full h-full object-cover object-top brightness-90 saturate-95"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-royal text-[10px] text-[#F0E6D2]">
                    {nextDef.visuals.placeholder.badge}
                  </div>
                )}
              </div>

              <div className="mt-0.5 w-full rounded-sm bg-[#091428]/95 border border-[#C8AA6E]/40 px-0.5 py-[1px] text-center leading-none">
                <div className="font-royal font-black text-[8px] text-[#F0E6D2] truncate uppercase">
                  {nextDef.name}
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full flex-1 mt-1 rounded-md royal-slot-empty" />
          )}
        </div>
      </div>
    </div>
  );
}
