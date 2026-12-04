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
        <span className="font-royal font-black text-[11px] uppercase tracking-wider text-[#C8AA6E]">
          Arène de Combat
        </span>
        {readOnly && (
          <span className="text-[10px] font-semibold text-[#A09B8C]">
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
                'text-left rounded-xl border transition relative overflow-hidden',
                compact ? 'p-2' : 'p-2.5',
                isSelected
                  ? 'bg-[#0E1E38] border-[#C8AA6E] shadow-[0_0_12px_rgba(200,170,110,0.28)]'
                  : 'royal-stone-bar border-[#785A28]/55 opacity-85 hover:opacity-100',
                isInteractive ? 'cursor-pointer' : 'cursor-default',
                disabled && !isSelected ? 'opacity-50' : '',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={[
                    'font-royal font-black uppercase truncate',
                    compact ? 'text-[10px]' : 'text-[11px]',
                    isSelected ? 'text-[#FAF0D7]' : 'text-[#E2D9C5]',
                  ].join(' ')}
                >
                  {arena.name}
                </span>
                <span
                  className="w-2 h-2 rounded-full shrink-0 border border-[#091428]"
                  style={{
                    backgroundColor: arena.visualTheme.accentHex,
                    boxShadow: isSelected ? `0 0 8px ${arena.visualTheme.accentHex}` : undefined,
                  }}
                />
              </div>

              <div className="mt-1 flex items-center justify-between gap-1 text-[9.5px] font-semibold">
                <span className="text-[#A09B8C]">{bridgeLabel}</span>
                <span
                  className="px-1.5 py-0.5 rounded bg-[#060D1A]/85 border border-[#785A28]/50 truncate"
                  style={{ color: arena.visualTheme.accentHex }}
                >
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
