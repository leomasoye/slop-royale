import {
  getSelectableVersusArenas,
  type ArenaId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';

interface ArenaSelectorProps {
  selectedArenaId: ArenaId;
  onSelectArena?: (arenaId: ArenaId) => void;
  disabled?: boolean;
  readOnly?: boolean;
  compact?: boolean;
}

export function ArenaSelector({
  selectedArenaId,
  onSelectArena,
  disabled = false,
  readOnly = false,
  compact = false,
}: ArenaSelectorProps) {
  const arenas = getSelectableVersusArenas();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-royal font-black text-[10.5px] uppercase tracking-wider text-[#f7d18a]">
          Arène
        </span>
        {readOnly && (
          <span className="text-[10px] font-semibold text-[#b8c6d0]">
            Choisie par l&apos;hôte
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {arenas.map((arena) => {
          const isSelected = arena.id === selectedArenaId;
          const isInteractive = !disabled && !readOnly && Boolean(onSelectArena);
          const bridgeLabel = `${arena.bridges.length} ${arena.bridges.length > 1 ? 'ponts' : 'pont'}`;

          return (
            <button
              key={arena.id}
              type="button"
              disabled={!isInteractive}
              onClick={() => {
                if (!isInteractive) return;
                audioEngine.playUiClick();
                onSelectArena?.(arena.id);
              }}
              title={arena.description}
              className={[
                'text-left rounded-lg border transition relative overflow-hidden',
                compact ? 'p-2' : 'p-2.5',
                isSelected
                  ? 'border-[#f7d18a] bg-[#152d44] shadow-[inset_0_1px_0_rgba(255,240,186,0.22),0_0_12px_rgba(247,209,138,0.2)]'
                  : 'border-[#61543f] bg-[#091522]/90 hover:border-[#a88652]',
                isInteractive ? 'cursor-pointer' : 'cursor-default',
                disabled && !isSelected ? 'opacity-50' : '',
              ].join(' ')}
            >
              <img
                src={`/assets/arenas/arena-banner-${arena.id}.webp`}
                alt=""
                aria-hidden="true"
                loading="eager"
                decoding="sync"
                className={[
                  'pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity',
                  isSelected ? 'opacity-55' : 'opacity-35',
                ].join(' ')}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(7,20,34,0.92)_0%,rgba(7,20,34,0.72)_60%,rgba(7,20,34,0.38)_100%)]"
              />
              <div className="relative flex items-center justify-between gap-1.5">
                <span
                  className={[
                    'font-royal font-black uppercase truncate',
                    compact ? 'text-[10px]' : 'text-[11px]',
                    isSelected ? 'text-[#fff5dd]' : 'text-[#e2e8f0]',
                  ].join(' ')}
                >
                  {arena.name}
                </span>
              </div>

              <div className="relative mt-0.5 flex items-center gap-2 text-[10px] font-medium truncate">
                <span className="text-[#cbd5e1] shrink-0">{bridgeLabel}</span>
                <span className="truncate font-semibold" style={{ color: arena.visualTheme.accentHex }}>
                  {arena.visualTheme.badgeLabel}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
