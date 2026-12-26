import type { ChestTier, KeyItemId } from '@slop-royale/shared';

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
          {tier === 'crystal' ? (
            <polygon
              points="24,20.4 26.6,23.5 24,26.6 21.4,23.5"
              fill={p.lock}
              stroke="#ECFEFF"
              strokeWidth="0.7"
            />
          ) : (
            <circle cx="24" cy="23.5" r="2.2" fill={p.lock} />
          )}
        </g>
      )}
      {tier === 'crystal' && (
        <g pointerEvents="none">
          <polygon points="10,20 15,13 18,20" fill="#E0F2FE" opacity="0.28" />
          <polygon points="30,15 35,12 38,20 31,20" fill="#A5F3FC" opacity="0.24" />
          <circle cx="12" cy="14" r="1.4" fill="#ECFEFF" opacity="0.9" />
          <circle cx="37" cy="16" r="1.1" fill="#E9D5FF" opacity="0.85" />
        </g>
      )}
    </svg>
  );
}

interface KeyIconProps {
  itemId: KeyItemId;
  className?: string;
}

export function KeyIcon({ itemId, className = 'w-6 h-6' }: KeyIconProps) {
  if (itemId === 'upgrade_key') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="upgradeKeyGold" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="42%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <g transform="rotate(-38 18 18)">
          {/* Anneau couronné */}
          <circle
            cx="11"
            cy="18"
            r="6.6"
            fill="url(#upgradeKeyGold)"
            stroke="#3B1D04"
            strokeWidth="1.9"
          />
          <circle cx="11" cy="18" r="3" fill="#091428" stroke="#FEF08A" strokeWidth="1" />
          {/* Petite couronne sur l'anneau */}
          <path
            d="M7.5 11.8 L9 8.8 L11 10.6 L13 8.8 L14.5 11.8 Z"
            fill="#FACC15"
            stroke="#3B1D04"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {/* Tige & panneton */}
          <rect
            x="17.2"
            y="16.2"
            width="13.8"
            height="3.6"
            rx="1.2"
            fill="url(#upgradeKeyGold)"
            stroke="#3B1D04"
            strokeWidth="1.5"
          />
          <path
            d="M23.5 19.8 L23.5 24.4 L26 24.4 L26 22.1 L27.6 22.1 L27.6 25.1 L30 25.1 L30 19.8 Z"
            fill="url(#upgradeKeyGold)"
            stroke="#3B1D04"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line x1="18.2" y1="17.2" x2="29.8" y2="17.2" stroke="#FFFBEB" strokeWidth="0.9" opacity="0.7" />
        </g>
        {/* Étincelle d'amélioration */}
        <path
          d="M26.5 6 L27.8 9 L30.8 10.3 L27.8 11.6 L26.5 14.6 L25.2 11.6 L22.2 10.3 L25.2 9 Z"
          fill="#FEF08A"
          stroke="#78350F"
          strokeWidth="0.8"
        />
      </svg>
    );
  }

  if (itemId === 'choice_key') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="choiceKeyTeal" x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#ECFDF5" />
            <stop offset="45%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#0E7490" />
          </linearGradient>
        </defs>
        <g transform="rotate(-38 18 18)">
          {/* Anneau octogonal boussole */}
          <polygon
            points="11,10.5 16.3,12.7 18.5,18 16.3,23.3 11,25.5 5.7,23.3 3.5,18 5.7,12.7"
            fill="url(#choiceKeyTeal)"
            stroke="#06282A"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <polygon
            points="11,13.6 14.2,18 11,22.4 7.8,18"
            fill="#091428"
            stroke="#A7F3D0"
            strokeWidth="1"
          />
          <circle cx="11" cy="18" r="1.8" fill="#FACC15" />
          {/* Tige & double dent */}
          <rect
            x="17.8"
            y="16.2"
            width="13.2"
            height="3.6"
            rx="1.2"
            fill="url(#choiceKeyTeal)"
            stroke="#06282A"
            strokeWidth="1.5"
          />
          <path
            d="M24 19.8 L24 24.4 L26.2 24.4 L26.2 22 L28 22 L28 24.8 L30.2 24.8 L30.2 19.8 Z"
            fill="url(#choiceKeyTeal)"
            stroke="#06282A"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line x1="18.6" y1="17.2" x2="29.8" y2="17.2" stroke="#ECFDF5" strokeWidth="0.9" opacity="0.7" />
        </g>
        {/* Étoile cardinale */}
        <path
          d="M26.5 6.5 L27.6 9.3 L30.4 10.4 L27.6 11.5 L26.5 14.3 L25.4 11.5 L22.6 10.4 L25.4 9.3 Z"
          fill="#6EE7B7"
          stroke="#064E3B"
          strokeWidth="0.8"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="crystalKeyBody" x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#ECFEFF" />
          <stop offset="40%" stopColor="#22D3EE" />
          <stop offset="76%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#7E22CE" />
        </linearGradient>
      </defs>
      <g transform="rotate(-38 18 18)">
        {/* Anneau prismatique de cristal */}
        <polygon
          points="11,9.5 17.5,18 11,26.5 4.5,18"
          fill="url(#crystalKeyBody)"
          stroke="#0F172A"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <polygon
          points="11,13.5 14.2,18 11,22.5 7.8,18"
          fill="#E0F2FE"
          stroke="#581C87"
          strokeWidth="1"
          opacity="0.9"
        />
        <circle cx="11" cy="18" r="1.7" fill="#FFFFFF" />
        {/* Tige cristalline facettée */}
        <polygon
          points="17.2,16 30.8,16 32.8,18 30.8,20 17.2,20"
          fill="url(#crystalKeyBody)"
          stroke="#0F172A"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M24 20 L25 25 L27 23.2 L28.8 25.5 L30.6 20 Z"
          fill="url(#crystalKeyBody)"
          stroke="#0F172A"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <line x1="18.2" y1="17.3" x2="30.2" y2="17.3" stroke="#ECFEFF" strokeWidth="1" opacity="0.82" />
      </g>
      <path
        d="M26.5 5.8 L27.7 8.8 L30.7 10 L27.7 11.2 L26.5 14.2 L25.3 11.2 L22.3 10 L25.3 8.8 Z"
        fill="#E0F2FE"
        stroke="#4C1D95"
        strokeWidth="0.7"
      />
    </svg>
  );
}
