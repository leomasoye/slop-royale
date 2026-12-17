import type { ChestTier } from '@slop-royale/shared';

interface IconProps {
  className?: string;
}

export function RoyalGoldIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="royalGoldGrad" cx="34%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="45%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#A16207" />
        </radialGradient>
      </defs>
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="url(#royalGoldGrad)"
        stroke="#451A03"
        strokeWidth="1.7"
      />
      <circle
        cx="12"
        cy="12"
        r="7.1"
        fill="none"
        stroke="#FEF9C3"
        strokeWidth="1"
        opacity="0.72"
      />
      <path
        d="M7.5 14.5L8.6 9.6L12 11.8L15.4 9.6L16.5 14.5H7.5Z"
        fill="#451A03"
        opacity="0.9"
      />
    </svg>
  );
}

export function TranscendentCrystalIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="crystalGrad" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#ECFEFF" />
          <stop offset="42%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#0E7490" />
        </linearGradient>
      </defs>
      <polygon
        points="12,2 19,8.5 16,21 8,21 5,8.5"
        fill="url(#crystalGrad)"
        stroke="#083344"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <polygon
        points="12,2 15.5,8.5 12,21 8.5,8.5"
        fill="#A5F3FC"
        opacity="0.45"
      />
      <line x1="5" y1="8.5" x2="19" y2="8.5" stroke="#ECFEFF" strokeWidth="1" opacity="0.75" />
    </svg>
  );
}

interface ChestIconProps {
  tier: ChestTier;
  opened?: boolean;
  className?: string;
}

const CHEST_PALETTES: Record<
  ChestTier,
  { bodyTop: string; bodyBot: string; lidTop: string; trim: string; lock: string }
> = {
  wooden: {
    bodyTop: '#8B5A2B',
    bodyBot: '#4A2C11',
    lidTop: '#A46D39',
    trim: '#C8AA6E',
    lock: '#FACC15',
  },
  silver: {
    bodyTop: '#64748B',
    bodyBot: '#334155',
    lidTop: '#94A3B8',
    trim: '#E2E8F0',
    lock: '#38BDF8',
  },
  gold: {
    bodyTop: '#D97706',
    bodyBot: '#78350F',
    lidTop: '#FBBF24',
    trim: '#FEF08A',
    lock: '#0AC8B9',
  },
  obsidian: {
    bodyTop: '#312E81',
    bodyBot: '#0F172A',
    lidTop: '#4C1D95',
    trim: '#C084FC',
    lock: '#22D3EE',
  },
  crystal: {
    bodyTop: '#0891B2',
    bodyBot: '#164E63',
    lidTop: '#22D3EE',
    trim: '#E0F2FE',
    lock: '#C084FC',
  },
  legendary: {
    bodyTop: '#7E22CE',
    bodyBot: '#2E1065',
    lidTop: '#FACC15',
    trim: '#FEF08A',
    lock: '#22D3EE',
  },
};

export function ChestIcon({ tier, opened = false, className = 'w-10 h-10' }: ChestIconProps) {
  const p = CHEST_PALETTES[tier];
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      {/* Ombre */}
      <ellipse cx="24" cy="42" rx="16" ry="3.5" fill="#000000" opacity="0.45" />
      {/* Corps du coffre */}
      <rect
        x="8"
        y="22"
        width="32"
        height="18"
        rx="3"
        fill={p.bodyBot}
        stroke="#091428"
        strokeWidth="2.2"
      />
      <rect x="9.5" y="23" width="29" height="8" rx="1.5" fill={p.bodyTop} opacity="0.85" />
      {/* Bandes métalliques */}
      <rect x="13" y="22" width="4" height="18" fill={p.trim} opacity="0.9" />
      <rect x="31" y="22" width="4" height="18" fill={p.trim} opacity="0.9" />
      {/* Couvercle */}
      <path
        d={
          opened
            ? 'M8 19 C8 9, 40 9, 40 19 L38 22 L10 22 Z'
            : 'M7 22 C7 11, 41 11, 41 22 Z'
        }
        transform={opened ? 'translate(0, -5) rotate(-8 24 18)' : undefined}
        fill={p.lidTop}
        stroke="#091428"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Serrure / Gemme */}
      {!opened && (
        <g>
          <rect
            x="20"
            y="19"
            width="8"
            height="9"
            rx="2"
            fill={p.trim}
            stroke="#091428"
            strokeWidth="1.6"
          />
          <circle cx="24" cy="23.5" r="2.2" fill={p.lock} />
        </g>
      )}
    </svg>
  );
}
