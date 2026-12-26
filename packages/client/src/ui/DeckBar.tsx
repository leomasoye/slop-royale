import { useEffect, useRef, useState } from 'react';
import { getCharacterDef, resolveCardPortraitArt } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';

interface DeckBarProps {
  hand: string[];
  nextCard: string | null;
  cash: number;
  equippedSkins?: Record<string, string>;
  selectedCardId: string | null;
  invalidPulseCardId?: string | null;
  onSelectCard: (cardId: string | null) => void;
  onStartDrag: (cardId: string, clientX: number, clientY: number, pointerType?: string) => void;
}

export function DeckBar({
  hand,
  nextCard,
  cash,
  equippedSkins,
  selectedCardId,
  invalidPulseCardId = null,
  onSelectCard,
  onStartDrag,
}: DeckBarProps) {
  const nextDef = nextCard ? getCharacterDef(nextCard) : null;
  const prevAffordableRef = useRef<Record<string, boolean>>({});
  const initializedRef = useRef(false);
  const [unlockedCards, setUnlockedCards] = useState<Record<string, number>>({});

  useEffect(() => {
    const nextMap: Record<string, boolean> = {};
    const newlyUnlocked: string[] = [];

    for (const cardId of hand) {
      const def = getCharacterDef(cardId);
      const affordable = cash >= def.cost;
      nextMap[cardId] = affordable;
      if (initializedRef.current && affordable && prevAffordableRef.current[cardId] === false) {
        newlyUnlocked.push(cardId);
      }
    }

    prevAffordableRef.current = nextMap;
    initializedRef.current = true;

    if (newlyUnlocked.length > 0) {
      audioEngine.playCardUnlocked();
      const stamp = Date.now();
      setUnlockedCards((prev) => {
        const copy = { ...prev };
        for (const id of newlyUnlocked) copy[id] = stamp;
        return copy;
      });
      const timer = window.setTimeout(() => {
        setUnlockedCards((prev) => {
          const copy = { ...prev };
          for (const id of newlyUnlocked) {
            if (copy[id] === stamp) delete copy[id];
          }
          return copy;
        });
      }, 380);
      return () => window.clearTimeout(timer);
    }
  }, [hand, cash]);

  return (
    <div className="w-full max-w-[460px] portrait:md:max-w-[600px] mx-auto px-2 sm:px-3 pb-[max(0.35rem,env(safe-area-inset-bottom))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="royal-wood-panel rounded-2xl p-1.5 sm:p-2 flex items-stretch gap-1.5 sm:gap-2">
        {/* 3 cartes jouables en main */}
        <div className="flex-1 min-w-0 grid grid-cols-3 gap-1.5 sm:gap-2">
          {hand.map((cardId, slotIndex) => {
            const def = getCharacterDef(cardId);
            const affordable = cash >= def.cost;
            const isSelected = selectedCardId === cardId;
            const isJustUnlocked = unlockedCards[cardId] !== undefined;
            const isInvalid = invalidPulseCardId === cardId;
            const missingRatio = affordable ? 0 : Math.max(0, Math.min(1, 1 - cash / def.cost));

            return (
              <div key={slotIndex} className="min-w-0">
                <button
                  key={cardId}
                  type="button"
                  onPointerDown={(e) => {
                    if (!affordable) {
                      audioEngine.playInvalidDrop();
                      return;
                    }
                    e.preventDefault();
                    audioEngine.playCardPick();
                    onStartDrag(cardId, e.clientX, e.clientY, e.pointerType);
                  }}
                  onClick={(e) => {
                    if (e.detail !== 0 || !affordable) return;
                    audioEngine.playCardPick();
                    onSelectCard(isSelected ? null : cardId);
                  }}
                  className={[
                    'battle-deck-card relative w-full flex flex-col justify-between rounded-lg p-1 transition-transform touch-none select-none overflow-visible royal-card-enter',
                    isInvalid
                      ? 'royal-card-frame royal-card-reject border-[#EF4444]'
                      : isSelected
                        ? 'royal-card-frame-selected -translate-y-2 scale-[1.03]'
                        : affordable
                          ? 'royal-card-frame active:translate-y-0.5 cursor-pointer'
                          : 'royal-card-frame opacity-80 cursor-not-allowed',
                    isJustUnlocked ? 'royal-card-unlock' : '',
                  ].join(' ')}
                >
                  {/* Sceau pièce de bronze (coût) */}
                  <span
                    className={[
                      'absolute -top-1.5 right-0.5 z-20 px-1.5 h-5 sm:h-6 rounded-full flex items-center justify-center gap-0.5 font-royal font-black text-[10.5px] sm:text-[11px] leading-none transition-transform tabular-nums',
                      affordable
                        ? 'royal-bronze-seal'
                        : 'bg-[#101C30] border border-[#475569] text-[#94A3B8]',
                      isJustUnlocked ? 'scale-115' : '',
                    ].join(' ')}
                  >
                    <span>{def.cost}</span>
                    <BronzeCoinIcon className="w-3 h-3" />
                  </span>

                  {/* Portrait stylisé encadré */}
                  <div className="relative w-full flex-1 min-h-0 rounded overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                    <CardPortrait
                      cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                      alt={def.name}
                      badge={def.visuals.placeholder.badge}
                      sizes="100px"
                      className={affordable ? 'transition' : 'grayscale brightness-65 transition'}
                    />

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
          className="w-[56px] min-[380px]:w-[62px] sm:w-[72px] shrink-0 flex flex-col items-center justify-between royal-next-slot rounded-xl p-1 sm:p-1.5 pointer-events-none select-none"
        >
          <span className="font-royal font-bold text-[8.5px] uppercase tracking-wider text-[#0AC8B9] leading-none">
            ↻ Suiv.
          </span>

          {nextDef ? (
            <div
              key={nextDef.id}
              className="relative w-full flex-1 mt-1 flex flex-col justify-between royal-card-frame rounded-md p-0.5 royal-next-enter"
            >
              <span className="absolute -top-1.5 -right-1 z-20 px-1 h-4 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[9.5px] leading-none tabular-nums">
                <span>{nextDef.cost}</span>
                <BronzeCoinIcon className="w-2.5 h-2.5" />
              </span>

              <div className="relative w-full flex-1 min-h-0 rounded-sm overflow-hidden border border-[#785A28]/60 bg-[#060D1A]">
                <CardPortrait
                  cardArt={resolveCardPortraitArt(nextDef.id, equippedSkins)}
                  alt={nextDef.name}
                  badge={nextDef.visuals.placeholder.badge}
                  sizes="60px"
                  className="brightness-90 saturate-95"
                  fallbackClassName="text-[10px]"
                />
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
