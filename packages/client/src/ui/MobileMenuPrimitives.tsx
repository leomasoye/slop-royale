import { useEffect, type ReactNode } from 'react';
import type { CharacterDef } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';

export type MenuIconName =
  | 'swords'
  | 'cards'
  | 'shop'
  | 'map'
  | 'bolt'
  | 'friend'
  | 'arrow'
  | 'right'
  | 'left'
  | 'shield'
  | 'trophy'
  | 'cross'
  | 'lock'
  | 'check'
  | 'user'
  | 'scroll'
  | 'chest'
  | 'sparkles'
  | 'refresh'
  | 'settings'
  | 'key'
  | 'backpack';

const MENU_ICON_PATHS: Record<MenuIconName, ReactNode> = {
  swords: (
    <>
      <path d="m3 3 5 1 12 12-4 4L4 8 3 3Zm11 13 6 6m0-6-4 4M21 3l-5 1-4 4m-4 4-4 4 4 4 4-4M8 16l-6 6" />
    </>
  ),
  cards: (
    <>
      <rect x="8" y="5" width="12" height="16" rx="2" />
      <path d="m5 17-2-1L5 3l11 1m-2 5 2.5 4-2.5 4-2.5-4 2.5-4Z" />
    </>
  ),
  shop: (
    <>
      <path d="M4 9 6 4h12l2 5v2a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0V9Zm1 5v6h14v-6m-9 6v-5h4v5M4 9h16" />
    </>
  ),
  map: (
    <>
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" />
    </>
  ),
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z" />,
  friend: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m2-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2" />
    </>
  ),
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  right: <path d="m9 5 7 7-7 7" />,
  left: <path d="m15 5-7 7 7 7" />,
  shield: (
    <>
      <path d="M12 22s7-4 7-10V5l-7-3-7 3v7c0 6 7 10 7 10Z" />
      <path d="m12 7 2 4-2 4-2-4 2-4Z" />
    </>
  ),
  trophy: (
    <path d="M8 21h8m-4-5v5m-5-18h10v7a5 5 0 0 1-10 0V3Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4" />
  ),
  cross: <path d="m6 6 12 12M18 6 6 18" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  check: <path d="m5 12 5 5L20 7" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  scroll: (
    <>
      <path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" />
      <path d="M19 17V5a2 2 0 0 0-2-2H4" />
      <path d="M10 8h5M10 12h5" />
    </>
  ),
  chest: (
    <>
      <rect x="3" y="8" width="18" height="12" rx="2" />
      <path d="M3 12h18M7 8V6a5 5 0 0 1 10 0v2M12 11v4" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3ZM5 16l.9 2.1L8 19l-2.1.9L5 22l-.9-2.1L2 19l2.1-.9L5 16ZM19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 0-15.5-6.3L3 8m0-5v5h5M3 12a9 9 0 0 0 15.5 6.3L21 16m0 5v-5h-5" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="14" r="4" />
      <path d="m11 11 9-7m-3 2 2 2m-4.5 0 2 2" />
    </>
  ),
  backpack: (
    <>
      <path d="M5 10a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9Z" />
      <path d="M9 5V4a3 3 0 0 1 6 0v1M5 13h14M10 13v3h4v-3" />
    </>
  ),
};

export function MenuIcon({
  name,
  size = 18,
  className = '',
}: {
  name: MenuIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {MENU_ICON_PATHS[name]}
    </svg>
  );
}

/** Ornamental royal filigree divider. */
export function Flourish({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 118 20" fill="none" className={className}>
      <path
        d="M1 10h39c7 0 13-5 19-9 6 4 12 9 19 9h39M1 10h39c7 0 13 5 19 9 6-4 12-9 19-9h39M10 14c14 0 21-1 27-4M108 6c-14 0-21 1-27 4"
        stroke="currentColor"
      />
      <path
        d="m59 6 4 4-4 4-4-4Zm-32 2 2 2-2 2-2-2Zm64 0 2 2-2 2-2-2Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Subtle geometric sacred backdrop rendered behind the desktop phone frame. */
export function ArtworkFrame() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full text-[#bd9863]"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <g stroke="currentColor" strokeOpacity=".22">
        <circle cx="720" cy="450" r="480" />
        <circle cx="720" cy="450" r="466" />
        <circle cx="720" cy="450" r="411" strokeDasharray="2 12" />
        <path d="m160 450 560-386 560 386-560 386zm24 0 536-368 536 368-536 368zM0 450h1440" />
        <path d="m182 450 20-20 20 20-20 20zm1036 0 20-20 20 20-20 20z" />
      </g>
      <path d="m202 445 5 5-5 5-5-5zm1036 0 5 5-5 5-5-5z" fill="currentColor" opacity=".7" />
    </svg>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  badge?: string | number;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
}: {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-w-0 shrink-0 gap-1 rounded-[6px] border border-[#61543f] bg-[#07121e] p-0.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) {
                audioEngine.playUiClick();
                onChange(opt.id);
              }
            }}
            className={[
              'relative flex-1 rounded-[4px] border px-2 font-royal font-extrabold uppercase tracking-wide whitespace-nowrap transition cursor-pointer flex items-center justify-center gap-1.5',
              size === 'sm' ? 'min-h-[34px] text-[10.5px]' : 'min-h-[40px] text-xs sm:text-[13px]',
              active
                ? 'border-[#987447] mobile-steel-bar text-[#f7d18a] shadow-[inset_0_-2px_#cda265]'
                : 'border-transparent text-[#b8c6d0] hover:bg-[#102437]/70 hover:text-[#fff5dd]',
            ].join(' ')}
          >
            <span className="truncate">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={[
                  'text-[10px] font-bold leading-none tabular-nums',
                  active ? 'text-[#f7d18a]/90' : 'text-[#b8c6d0]/80',
                ].join(' ')}
              >
                ({opt.badge})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ScreenHeading({
  title,
  rightSlot,
}: {
  kicker?: string;
  kickerColorClass?: string;
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
}) {
  return (
    <div className="shrink-0 flex items-center justify-between gap-2 min-h-[34px]">
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="font-royal text-xl sm:text-2xl leading-none font-black tracking-wide uppercase text-[#fff5dd] drop-shadow-[0_2px_0_rgba(0,0,0,0.55)] truncate">
          {title}
        </h1>
        <Flourish className="w-12 text-[#c5a46a]/80 shrink-0 hidden min-[370px]:block" />
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

interface ArchChampCardProps {
  def: CharacterDef;
  portraitArt?: string;
  level?: number;
  locked?: boolean;
  equippedInDeck?: boolean;
  selected?: boolean;
  swapTarget?: boolean;
  dropActive?: boolean;
  isDragging?: boolean;
  dragTouchNone?: boolean;
  upgradable?: boolean;
  copies?: { current: number; required: number | null };
  compact?: boolean;
  staggerIndex?: number;
  onClick: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onRemove?: () => void;
}

/** Arched royal champion card shared across Battle Deck Tray, Mes decks, and Champions Grid. */
export function ArchChampCard({
  def,
  portraitArt,
  level = 1,
  locked = false,
  equippedInDeck = false,
  selected = false,
  swapTarget = false,
  dropActive = false,
  isDragging = false,
  dragTouchNone = false,
  upgradable = false,
  copies,
  compact = false,
  staggerIndex,
  onClick,
  onPointerDown,
  onRemove,
}: ArchChampCardProps) {
  const copyPct =
    copies && copies.required
      ? Math.min(100, Math.round((copies.current / Math.max(1, copies.required)) * 100))
      : 100;

  return (
    <div
      style={
        staggerIndex !== undefined
          ? { ['--stagger-delay' as string]: `${Math.min(staggerIndex, 10) * 30}ms` }
          : undefined
      }
      className={[
        'group relative flex min-w-0 flex-col',
        staggerIndex !== undefined ? 'ui-stagger-item' : '',
      ].join(' ')}
    >
      <button
        type="button"
        aria-label={`Fiche de ${def.name}, niveau ${level}${upgradable ? ', améliorable' : ''}`}
        onPointerDown={onPointerDown}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          audioEngine.playUiClick();
          onClick();
        }}
        className={[
          'relative flex w-full min-w-0 flex-col overflow-hidden p-0.5 text-center cursor-pointer select-none no-touch-callout',
          dragTouchNone ? 'touch-none' : '',
          dropActive
            ? 'mobile-arch-card deck-drop-active'
            : swapTarget
              ? 'mobile-arch-card royal-slot-swap-target'
              : selected
                ? 'mobile-arch-card-selected'
                : 'mobile-arch-card',
          upgradable && !locked && !dropActive && !swapTarget ? 'deck-upgradable-pulse' : '',
          isDragging ? 'opacity-35 scale-95' : '',
          locked ? 'opacity-70' : '',
        ].join(' ')}
      >
        {/* Top-left status pill (Equipped / Upgradable) */}
        {!onRemove && equippedInDeck && !locked && (
          <span
            title="Dans le deck actif"
            className="absolute left-1 top-1 z-20 grid size-5 place-items-center rounded-full bg-[#0A323C] border border-[#0AC8B9] font-royal font-black text-[9px] text-[#CDFAFA] shadow"
          >
            ✓
          </span>
        )}
        {upgradable && !locked && (
          <span
            title="Amélioration disponible"
            className={[
              'absolute top-1 z-20 px-1.5 h-[18px] rounded-full bg-gradient-to-b from-[#4ADE80] to-[#15803D] border border-[#FEF08A] font-royal font-black text-[9px] text-[#052E16] flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.65)]',
              !onRemove && equippedInDeck ? 'left-6' : 'left-1',
            ].join(' ')}
          >
            ▲
          </span>
        )}

        {/* Bronze cost seal */}
        <span className="absolute right-1 top-1 z-20 px-1.5 h-5 rounded-full flex items-center justify-center gap-0.5 royal-bronze-seal font-royal font-black text-[10px] leading-none">
          <span>{def.cost}</span>
          <BronzeCoinIcon className="w-2.5 h-2.5" />
        </span>

        {/* Arched Portrait */}
        <div
          className={[
            'relative w-full overflow-hidden rounded-t-[20%] rounded-b-[2px] bg-[#091522]',
            compact ? 'aspect-[1.28] [@media(max-height:700px)]:aspect-[1.45]' : 'aspect-[1.18]',
            locked ? 'grayscale contrast-75' : '',
          ].join(' ')}
        >
          <CardPortrait
            cardArt={portraitArt}
            alt={def.name}
            badge={def.visuals.placeholder.badge}
            sizes={compact ? '88px' : '116px'}
            fallbackClassName="text-[10px]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-black/55 to-transparent"
          />
          {locked ? (
            <span className="absolute bottom-1 left-1 rounded-[3px] bg-[#091522]/95 border border-[#64748B]/70 p-0.5 text-[#CBD5E1]">
              <MenuIcon name="lock" size={11} />
            </span>
          ) : (
            <span
              className={[
                'absolute bottom-1 left-1 rounded-[4px] border px-1.5 py-[2px] font-royal text-[10px] font-black leading-none tabular-nums shadow-[0_1px_4px_rgba(0,0,0,0.85)]',
                upgradable
                  ? 'bg-[#052e16]/95 border-[#4ADE80] text-[#BBF7D0]'
                  : 'bg-[#091522]/95 border-[#c8aa6e]/85 text-[#fff5dd]',
              ].join(' ')}
            >
              N.{level}
            </span>
          )}
        </div>

        {/* Optional copies progress bar in collection */}
        {!locked && copies && (
          <div className="w-full px-1 py-[3px] bg-[#07121e]">
            <div className="h-1 w-full rounded-full bg-[#040b12] overflow-hidden">
              <div
                className={
                  upgradable
                    ? 'h-full bg-gradient-to-r from-[#22C55E] to-[#FACC15]'
                    : 'h-full bg-gradient-to-r from-[#0AC8B9] to-[#76e8c6]'
                }
                style={{ width: `${copyPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Champion Nameplate */}
        <div className="w-full truncate border-t border-[#806444] mobile-steel-bar px-1 py-1 font-royal text-[10px] sm:text-[11px] font-extrabold text-[#fff5dd] leading-none">
          {def.name}
        </div>
      </button>

      {/* Optional corner remove button (for deck editing) */}
      {onRemove && !swapTarget && (
        <button
          type="button"
          aria-label={`Retirer ${def.name}`}
          onClick={(e) => {
            e.stopPropagation();
            audioEngine.playUiClose();
            onRemove();
          }}
          className="absolute -top-1.5 -left-1 z-30 w-5 h-5 rounded-full bg-[#881337] border border-[#F0E6D2]/75 text-[#FFE4E6] font-royal font-black text-[11px] leading-none flex items-center justify-center shadow cursor-pointer hover:bg-[#BE123C]"
        >
          ×
        </button>
      )}
    </div>
  );
}

interface RoyalSheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  kicker?: string;
  zIndexClass?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

/** Unified mobile-frame modal sheet with steel header, Escape support, and smooth scrolling. */
export function RoyalSheetModal({
  open,
  onClose,
  title,
  kicker,
  zIndexClass = 'z-40',
  headerRight,
  children,
}: RoyalSheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        audioEngine.playUiClose();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          audioEngine.playUiClose();
          onClose();
        }
      }}
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-[#030a15]/84 p-2.5 sm:p-4 hex-backdrop-in`}
    >
      <div className="w-full max-w-[460px] max-h-[calc(var(--app-height,100svh)-16px)] flex flex-col rounded-[10px] border border-[#a5875b] mobile-steel-bar text-[#fff5dd] shadow-[0_0_0_2px_#071421,0_20px_60px_rgba(0,0,0,0.85)] overflow-hidden hex-modal-in">
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[#806444]/80 bg-[#091522]/75">
          <div className="min-w-0">
            <h2 className="font-royal text-lg sm:text-xl font-black uppercase tracking-wide text-[#fff5dd] truncate leading-tight">
              {title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => {
                audioEngine.playUiClose();
                onClose();
              }}
              className="mobile-bevel-panel grid size-9 place-items-center text-[#f7d18a] cursor-pointer"
            >
              <MenuIcon name="cross" size={16} />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto mobile-scroll p-3.5 sm:p-4 space-y-3">
          {children}
        </div>
      </div>
    </div>
  );
}

export function RoyalNotifSeal({
  count,
  label,
  variant = 'ruby',
  className = '',
}: {
  count?: number;
  label?: string;
  variant?: 'ruby' | 'emerald';
  className?: string;
}) {
  if (!label && (count === undefined || count <= 0)) {
    return null;
  }
  const text = label ?? (count !== undefined && count > 99 ? '99+' : String(count));
  return (
    <span
      aria-hidden="true"
      className={[
        'royal-notif-seal',
        variant === 'emerald' ? 'royal-notif-seal-emerald' : 'royal-notif-seal-ruby',
        className,
      ].join(' ')}
    >
      {text}
    </span>
  );
}
