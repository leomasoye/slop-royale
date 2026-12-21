import { useState } from 'react';
import { getLeagueById, type LeagueId } from '@slop-royale/shared';

interface LeagueBadgeProps {
  leagueId: LeagueId | string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-8 h-8',
  lg: 'w-12 h-12',
} as const;

export function LeagueCrestIcon({
  leagueId,
  size = 'sm',
  className = '',
}: {
  leagueId: LeagueId | string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const league = getLeagueById(leagueId);
  const src = `/assets/ui/leagues/league-${league.id}.webp`;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc !== src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => setFailedSrc(src)}
        className={[
          SIZE_MAP[size],
          'shrink-0 rounded-md object-contain drop-shadow-[0_2px_5px_rgba(0,0,0,0.65)]',
          className,
        ].join(' ')}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 36 40"
      className={[SIZE_MAP[size], 'shrink-0 drop-shadow-[0_2px_5px_rgba(0,0,0,0.65)]', className].join(' ')}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`lg-rim-${league.id}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FAF0D7" />
          <stop offset="48%" stopColor={league.accentHex} />
          <stop offset="100%" stopColor={league.secondaryHex} />
        </linearGradient>
        <linearGradient id={`lg-core-${league.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={league.bgHex} />
          <stop offset="100%" stopColor="#060D1A" />
        </linearGradient>
      </defs>

      {/* Bouclier héraldique biseauté */}
      <path
        d="M18 2.5L32 7.5V19.5C32 27.8 25.8 34.4 18 37.5C10.2 34.4 4 27.8 4 19.5V7.5L18 2.5Z"
        fill={`url(#lg-core-${league.id})`}
        stroke={`url(#lg-rim-${league.id})`}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M18 6.2L28.2 9.8V19.2C28.2 25.6 23.6 30.8 18 33.4C12.4 30.8 7.8 25.6 7.8 19.2V9.8L18 6.2Z"
        fill="none"
        stroke={league.accentHex}
        strokeWidth="0.9"
        opacity="0.55"
      />

      {/* Emblème spécifique par ligue */}
      {league.id === 'wooden' && (
        <path
          d="M18 11.5L23.5 19.5L18 27.5L12.5 19.5L18 11.5Z"
          fill={league.accentHex}
          stroke="#1A0F07"
          strokeWidth="1.2"
        />
      )}
      {league.id === 'bronze' && (
        <>
          <polygon
            points="18,10.5 24,18.5 18,28 12,18.5"
            fill={league.accentHex}
            stroke="#1A0F07"
            strokeWidth="1.2"
          />
          <circle cx="18" cy="19" r="2.6" fill="#FAF0D7" />
        </>
      )}
      {league.id === 'iron' && (
        <>
          <path
            d="M12.5 23.5L18 11L23.5 23.5H12.5Z"
            fill={league.accentHex}
            stroke="#091428"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="15.5" y="24" width="5" height="3" rx="0.8" fill="#FAF0D7" />
        </>
      )}
      {league.id === 'royal_gold' && (
        <path
          d="M11 23.5L12.6 14.5L18 18L23.4 14.5L25 23.5H11Z"
          fill="#FACC15"
          stroke="#451A03"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )}
      {league.id === 'obsidian' && (
        <>
          <polygon
            points="18,9.5 25,18 18,28.5 11,18"
            fill="#A855F7"
            stroke="#FAF0D7"
            strokeWidth="1.1"
          />
          <polygon points="18,13.5 21.5,18.5 18,24.5 14.5,18.5" fill="#F3E8FF" opacity="0.85" />
        </>
      )}
      {league.id === 'transcendent' && (
        <>
          <polygon
            points="18,8.5 26,18 18,29.5 10,18"
            fill="#0AC8B9"
            stroke="#FAF0D7"
            strokeWidth="1.2"
          />
          <polygon points="18,13 21.8,18 18,24.5 14.2,18" fill="#ECFEFF" />
          <circle cx="18" cy="9.5" r="1.6" fill="#FACC15" />
        </>
      )}
    </svg>
  );
}

export function LeagueBadge({
  leagueId,
  size = 'sm',
  showLabel = true,
  className = '',
}: LeagueBadgeProps) {
  const league = getLeagueById(leagueId);

  if (!showLabel) {
    return <LeagueCrestIcon leagueId={league.id} size={size} className={className} />;
  }

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border font-royal font-black uppercase tracking-wider leading-none',
        size === 'xs' ? 'text-[8.5px]' : 'text-[9.5px]',
        className,
      ].join(' ')}
      style={{
        backgroundColor: league.bgHex,
        borderColor: `${league.accentHex}99`,
        color: league.accentHex,
      }}
    >
      <LeagueCrestIcon leagueId={league.id} size={size === 'xs' ? 'xs' : 'sm'} />
      <span>{league.shortName}</span>
    </span>
  );
}
