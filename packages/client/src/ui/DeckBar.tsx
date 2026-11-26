import { getCharacterDef } from '@slop-royale/shared';
import { BronzeCoinIcon } from './BronzeCoinIcon';

interface DeckBarProps {
  deck: string[];
  cash: number;
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onStartDrag: (cardId: string, clientX: number, clientY: number) => void;
}

export function DeckBar({
  deck,
  cash,
  selectedCardId,
  onSelectCard,
  onStartDrag,
}: DeckBarProps) {
  return (
    <div className="w-full max-w-[440px] mx-auto px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="royal-wood-panel rounded-2xl p-2 grid grid-cols-4 gap-2">
        {deck.map((cardId) => {
          const def = getCharacterDef(cardId);
          const affordable = cash >= def.cost;
          const isSelected = selectedCardId === cardId;
          const missingRatio = affordable ? 0 : Math.max(0, Math.min(1, 1 - cash / def.cost));

          return (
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
                'relative flex flex-col justify-between rounded-lg p-1 transition-transform touch-none select-none overflow-visible',
                'h-[96px]',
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
                    : 'bg-[#595247] border-2 border-[#1C1917] text-[#D6CFC2]',
                ].join(' ')}
              >
                <span>{def.cost}</span>
                <BronzeCoinIcon className="w-3 h-3" />
              </span>

              {/* Portrait stylisé encadré */}
              <div className="relative w-full flex-1 min-h-0 rounded overflow-hidden border border-[#1A0F07] bg-[#1A120B]">
                {def.visuals.cardArt ? (
                  <img
                    src={def.visuals.cardArt}
                    alt={def.name}
                    draggable={false}
                    className={[
                      'w-full h-full object-cover object-top transition',
                      affordable ? '' : 'grayscale brightness-75',
                    ].join(' ')}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-royal text-xs text-[#EFE2C4]">
                    {def.visuals.placeholder.badge}
                  </div>
                )}

                {!affordable && (
                  <div
                    className="absolute inset-x-0 top-0 bg-[#14110F]/60 pointer-events-none transition-[height] duration-75"
                    style={{ height: `${missingRatio * 100}%` }}
                  />
                )}
              </div>

              {/* Cartouche parchemin du nom */}
              <div className="mt-1 w-full rounded-sm bg-[#EFE2C4] border border-[#3B2414] px-1 py-0.5 text-center leading-none">
                <div className="font-royal font-black text-[9.5px] text-[#2C160B] truncate uppercase">
                  {def.name}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
