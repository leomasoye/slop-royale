import { useEffect, useRef, useState } from 'react';
import { getCharacterDef, resolveCardPortraitArt } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { CardPortrait } from './CardPortrait';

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
  equippedSkins?: Record<string, string>;
  timeStopActive?: boolean;
  onActivate: (defId: string) => void;
}

function getGridClass(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-2';
  if (count === 3) return 'grid-cols-3';
  return 'grid-cols-4';
}

export function UltimateBar({
  ultimates,
  equippedSkins,
  timeStopActive = false,
  onActivate,
}: UltimateBarProps) {
  const prevReadyRef = useRef<Record<string, boolean>>({});
  const prevChargeRef = useRef<Record<string, number>>({});
  const initRef = useRef(false);
  const [absorbingIds, setAbsorbingIds] = useState<Record<string, number>>({});

  useEffect(() => {
    const nextReady: Record<string, boolean> = {};
    const nextCharge: Record<string, number> = {};
    let triggered = false;
    const absorbed: string[] = [];

    for (const item of ultimates) {
      nextReady[item.defId] = item.canActivate;
      nextCharge[item.defId] = item.charge;
      if (initRef.current && item.canActivate && prevReadyRef.current[item.defId] === false) {
        triggered = true;
      }
      const prevC = prevChargeRef.current[item.defId];
      if (initRef.current && prevC !== undefined && item.charge - prevC >= 10) {
        absorbed.push(item.defId);
      }
    }
    prevReadyRef.current = nextReady;
    prevChargeRef.current = nextCharge;
    initRef.current = true;
    if (triggered) {
      audioEngine.playUltimateReady();
    }
    if (absorbed.length > 0) {
      const stamp = Date.now();
      setAbsorbingIds((prev) => {
        const next = { ...prev };
        for (const id of absorbed) next[id] = stamp;
        return next;
      });
      const timer = window.setTimeout(() => {
        setAbsorbingIds((prev) => {
          const next = { ...prev };
          for (const id of absorbed) {
            if (next[id] === stamp) delete next[id];
          }
          return next;
        });
      }, 240);
      return () => window.clearTimeout(timer);
    }
  }, [ultimates]);

  if (ultimates.length === 0) return null;

  return (
    <div className="w-full max-w-[460px] portrait:md:max-w-[600px] mx-auto px-2 sm:px-3 pb-1">
      <div
        className={[
          'royal-wood-panel rounded-xl p-1 sm:p-1.5 grid gap-1',
          getGridClass(ultimates.length),
          timeStopActive ? 'border-[#A855F7]/70' : '',
        ].join(' ')}
      >
        {ultimates.map((item) => {
          const def = getCharacterDef(item.defId);
          const ult = def.ultimate;
          if (!ult) return null;

          const pct = Math.max(
            0,
            Math.min(100, (item.charge / Math.max(1, item.maxCharge)) * 100)
          );
          const isFull = item.charge >= item.maxCharge;
          const isBlockedByTimeStop = timeStopActive && !item.isActive;
          const statusLabel = item.isActive
            ? 'ACTIF'
            : isBlockedByTimeStop
              ? 'FIGÉ'
              : item.canActivate
                ? 'ULTIME!'
                : isFull && !item.isOnField
                  ? 'Hors jeu'
                  : `${Math.floor(pct)}%`;

          const isCrowded = ultimates.length >= 3;
          return (
            <button
              key={item.defId}
              type="button"
              disabled={!item.canActivate}
              onClick={() => onActivate(item.defId)}
              title={`${ult.name} : ${ult.description}`}
              className={[
                'battle-ult-slot royal-ult-slot relative min-w-0 h-11 sm:h-13 rounded-lg py-1 flex items-center text-left transition-transform overflow-hidden select-none',
                isCrowded ? 'px-1.5 gap-1.5 sm:px-2 sm:gap-2' : 'px-2 gap-2',
                absorbingIds[item.defId] !== undefined ? 'royal-ult-absorb' : '',
                item.canActivate
                  ? 'royal-gold-btn royal-ult-ready cursor-pointer active:translate-y-0.5'
                  : item.isActive
                    ? 'royal-blue-btn cursor-default'
                    : isBlockedByTimeStop
                      ? 'royal-stone-bar border-[#818CF8]/60 opacity-75 cursor-not-allowed'
                      : 'royal-stone-bar opacity-95 cursor-not-allowed',
              ].join(' ')}
            >
              <div
                className={[
                  'shrink-0 rounded overflow-hidden border bg-[#060D1A]',
                  isCrowded
                    ? 'w-6 h-6 min-[390px]:w-7 min-[390px]:h-7 sm:w-9 sm:h-9'
                    : 'w-8 h-8 sm:w-9 sm:h-9',
                  item.canActivate
                    ? 'border-[#451A03]'
                    : item.isActive
                      ? 'border-[#0AC8B9]'
                      : isBlockedByTimeStop
                        ? 'border-[#818CF8]/70'
                        : 'border-[#785A28]/70',
                ].join(' ')}
              >
                <CardPortrait
                  cardArt={resolveCardPortraitArt(def.id, equippedSkins)}
                  alt={def.name}
                  badge={def.visuals.placeholder.badge}
                  sizes="40px"
                  fallbackClassName="text-[10px]"
                />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                <span
                  className={[
                    'font-royal font-black text-[10px] sm:text-[11px] uppercase truncate leading-none',
                    item.canActivate ? 'text-[#091428]' : 'text-[#F0E6D2]',
                  ].join(' ')}
                >
                  {def.name}
                </span>

                <span
                  className={[
                    'font-royal font-black text-[9px] sm:text-[10px] uppercase leading-none truncate tabular-nums',
                    item.canActivate
                      ? 'text-[#091428]'
                      : item.isActive
                        ? 'text-[#5EEAD4]'
                        : isBlockedByTimeStop
                          ? 'text-[#C7D2FE]'
                          : isFull
                            ? 'text-[#FACC15]'
                            : 'text-[#C8AA6E]',
                  ].join(' ')}
                >
                  {statusLabel}
                </span>

                <div
                  className={[
                    'h-2 w-full rounded-sm overflow-hidden border',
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
                          : isBlockedByTimeStop
                            ? 'bg-gradient-to-r from-[#4338CA] to-[#A5B4FC]'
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
  );
}
