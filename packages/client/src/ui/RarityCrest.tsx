import type { SkinRarity } from '@slop-royale/shared';

interface RarityCrestTheme {
  label: string;
  plateStyle: string;
  frameClass: string;
  gemColor: string;
  textColor: string;
  gemCount: 1 | 2 | 3;
}

export const RARITY_CREST_THEMES: Record<SkinRarity, RarityCrestTheme> = {
  rare: {
    label: 'Rare',
    plateStyle:
      'bg-[linear-gradient(180deg,#155E75_0%,#0C3B4A_48%,#061E26_100%)] border-[#38BDF8]/80 shadow-[inset_0_1px_0_rgba(205,250,250,0.45),inset_0_-1.5px_0_rgba(3,15,20,0.85),0_2px_0_#041117,0_5px_10px_rgba(0,0,0,0.65)]',
    frameClass:
      'border-[#2DD4BF]/60 shadow-[inset_0_1px_0_rgba(205,250,250,0.22),0_4px_12px_rgba(0,0,0,0.5)]',
    gemColor: 'bg-[#67E8F9] shadow-[0_0_5px_rgba(103,232,249,0.75)]',
    textColor: 'text-[#ECFEFF]',
    gemCount: 1,
  },
  epic: {
    label: 'Épique',
    plateStyle:
      'bg-[linear-gradient(180deg,#5B21B6_0%,#3B1478_48%,#1E093F_100%)] border-[#C084FC]/85 shadow-[inset_0_1px_0_rgba(233,213,255,0.48),inset_0_-1.5px_0_rgba(18,5,38,0.88),0_2px_0_#110524,0_5px_10px_rgba(0,0,0,0.68)]',
    frameClass:
      'border-[#C084FC]/65 shadow-[inset_0_1px_0_rgba(233,213,255,0.25),0_4px_14px_rgba(76,29,149,0.35)]',
    gemColor: 'bg-[#E879F9] shadow-[0_0_6px_rgba(232,121,249,0.8)]',
    textColor: 'text-[#FAF5FF]',
    gemCount: 2,
  },
  legendary: {
    label: 'Légendaire',
    plateStyle:
      'bg-[linear-gradient(180deg,#A16207_0%,#6B3A08_46%,#3B1C03_100%)] border-[#FACC15] shadow-[inset_0_1px_0_rgba(254,249,195,0.7),inset_0_-1.5px_0_rgba(40,18,2,0.9),0_2px_0_#210E01,0_5px_12px_rgba(0,0,0,0.72)]',
    frameClass:
      'border-[#EAB308]/80 shadow-[inset_0_1px_0_rgba(254,240,138,0.32),0_4px_16px_rgba(180,83,9,0.38)]',
    gemColor: 'bg-[#FEF08A] shadow-[0_0_6px_rgba(250,204,21,0.9)]',
    textColor: 'text-[#FEF9C3]',
    gemCount: 3,
  },
  mythic: {
    label: 'Mythique',
    plateStyle:
      'bg-[linear-gradient(180deg,#9F1239_0%,#680A24_48%,#350412_100%)] border-[#FACC15] shadow-[inset_0_1px_0_rgba(254,205,211,0.55),inset_0_-1.5px_0_rgba(32,3,11,0.92),0_2px_0_#1E020A,0_5px_12px_rgba(0,0,0,0.74)]',
    frameClass:
      'border-[#FB7185]/80 shadow-[inset_0_1px_0_rgba(254,205,211,0.3),0_4px_16px_rgba(159,18,57,0.4)]',
    gemColor: 'bg-[#FDE047] shadow-[0_0_6px_rgba(253,224,71,0.9)]',
    textColor: 'text-[#FFE4E6]',
    gemCount: 3,
  },
};

function GemPip({ colorClass }: { colorClass: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-[5px] rotate-45 border border-[#1A0F07]/70 shrink-0 ${colorClass}`}
    />
  );
}

interface RarityCrestProps {
  rarity: SkinRarity;
  size?: 'sm' | 'xs';
  className?: string;
}

/**
 * Forged metallic heraldic nameplate with flanking lozenge gems.
 * Designed to straddle the bottom seam of a skin portrait arch cleanly without clipping.
 */
export function RarityCrest({
  rarity,
  size = 'sm',
  className = '',
}: RarityCrestProps) {
  const theme = RARITY_CREST_THEMES[rarity];
  const isXs = size === 'xs';

  return (
    <span
      className={[
        'inline-flex items-center justify-center border font-royal font-black uppercase whitespace-nowrap select-none',
        isXs
          ? 'gap-1 px-1.5 py-[2px] text-[8px] tracking-[0.07em] rounded-[3px]'
          : 'gap-1.5 px-2.5 py-[3px] text-[9px] tracking-[0.08em] rounded-[4px]',
        theme.plateStyle,
        theme.textColor,
        className,
      ].join(' ')}
    >
      <GemPip colorClass={theme.gemColor} />
      <span className="leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
        {theme.label}
      </span>
      <GemPip colorClass={theme.gemColor} />
    </span>
  );
}
