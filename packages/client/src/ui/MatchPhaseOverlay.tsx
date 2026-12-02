import { useEffect, useRef, useState } from 'react';
import {
  DOUBLE_CASH_TIME_REMAINING,
  TRIPLE_CASH_TIME_REMAINING,
  getCharacterDef,
  type CalloutTone,
  type TeamId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { BronzeCoinIcon } from './BronzeCoinIcon';
import { CardPortrait } from './CardPortrait';

export interface UltimateCallout {
  id: number;
  defId: string;
  team: TeamId;
}

export interface MatchAnnouncement {
  id: number;
  title: string;
  subtitle: string;
  tone: 'cyan' | 'bronze' | 'gold' | 'crimson';
  badge?: string;
  showCoin?: boolean;
  durationMs: number;
}

interface UseMatchPhaseAlertsParams {
  active: boolean;
  matchKey: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
}

interface PrevSnapshot {
  matchKey: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
}

export function useMatchPhaseAlerts({
  active,
  matchKey,
  timeRemaining,
  isOvertime,
  overtimeRemaining,
}: UseMatchPhaseAlertsParams): {
  announcement: MatchAnnouncement | null;
  finalCountdown: number | null;
} {
  const [announcement, setAnnouncement] = useState<MatchAnnouncement | null>(null);
  const prevRef = useRef<PrevSnapshot | null>(null);
  const nextIdRef = useRef(1);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const clearPending = () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };

    if (!active) {
      clearPending();
      setAnnouncement(null);
      prevRef.current = null;
      return;
    }

    const prev = prevRef.current;
    if (!prev || prev.matchKey !== matchKey) {
      clearPending();
      setAnnouncement(null);
      prevRef.current = {
        matchKey,
        timeRemaining,
        isOvertime,
        overtimeRemaining,
      };
      return;
    }

    let nextBanner: Omit<MatchAnnouncement, 'id'> | null = null;

    if (!prev.isOvertime && isOvertime) {
      nextBanner = {
        title: 'MORT SUBITE',
        subtitle: '1:00 · Bronze ×3',
        tone: 'crimson',
        badge: '×3',
        showCoin: true,
        durationMs: 3000,
      };
    } else if (isOvertime && prev.overtimeRemaining > 30 && overtimeRemaining <= 30) {
      nextBanner = {
        title: '30 SECONDES',
        subtitle: 'Fin de la Mort Subite',
        tone: 'crimson',
        badge: '30s',
        durationMs: 2400,
      };
    } else if (!isOvertime && prev.timeRemaining > 30 && timeRemaining <= 30) {
      nextBanner = {
        title: '30 SECONDES',
        subtitle: 'Dernière ligne droite !',
        tone: 'crimson',
        badge: '30s',
        durationMs: 2400,
      };
    } else if (
      !isOvertime &&
      prev.timeRemaining > TRIPLE_CASH_TIME_REMAINING &&
      timeRemaining <= TRIPLE_CASH_TIME_REMAINING
    ) {
      nextBanner = {
        title: '1 MIN RESTANTE',
        subtitle: 'Passage en Bronze ×3 !',
        tone: 'gold',
        badge: '×3',
        showCoin: true,
        durationMs: 2900,
      };
    } else if (!isOvertime && prev.timeRemaining > 120 && timeRemaining <= 120) {
      nextBanner = {
        title: '2 MIN RESTANTES',
        subtitle: 'Bronze ×2 actif',
        tone: 'bronze',
        badge: '2:00',
        durationMs: 2400,
      };
    } else if (
      !isOvertime &&
      prev.timeRemaining > DOUBLE_CASH_TIME_REMAINING &&
      timeRemaining <= DOUBLE_CASH_TIME_REMAINING
    ) {
      nextBanner = {
        title: '3 MIN RESTANTES',
        subtitle: 'Passage en Bronze ×2 !',
        tone: 'cyan',
        badge: '×2',
        showCoin: true,
        durationMs: 2900,
      };
    }

    prevRef.current = {
      matchKey,
      timeRemaining,
      isOvertime,
      overtimeRemaining,
    };

    if (nextBanner) {
      clearPending();
      const id = nextIdRef.current++;
      setAnnouncement({ id, ...nextBanner });
      audioEngine.playPhaseBanner(nextBanner.tone);
      clearTimerRef.current = window.setTimeout(() => {
        clearTimerRef.current = null;
        setAnnouncement((curr) => (curr?.id === id ? null : curr));
      }, nextBanner.durationMs);
    }
  }, [active, matchKey, timeRemaining, isOvertime, overtimeRemaining]);

  const activeRemaining = isOvertime ? overtimeRemaining : timeRemaining;
  const ceilSec = Math.ceil(activeRemaining);
  const finalCountdown =
    active && activeRemaining > 0 && ceilSec >= 1 && ceilSec <= 10 ? ceilSec : null;

  const prevCountdownRef = useRef<number | null>(null);
  useEffect(() => {
    if (finalCountdown !== null && finalCountdown !== prevCountdownRef.current) {
      audioEngine.playCountdownTick(finalCountdown);
    }
    prevCountdownRef.current = finalCountdown;
  }, [finalCountdown]);

  return { announcement, finalCountdown };
}

interface MatchPhaseOverlayProps {
  announcement: MatchAnnouncement | null;
  finalCountdown: number | null;
  ultimateCallout?: UltimateCallout | null;
  isOvertime: boolean;
  isFrozen?: boolean;
}

const TONE_CLASSES: Record<
  MatchAnnouncement['tone'],
  {
    plaque: string;
    title: string;
    subtitle: string;
    badge: string;
    diamond: string;
  }
> = {
  cyan: {
    plaque:
      'royal-blue-btn hex-shimmer border-[#0AC8B9] shadow-[inset_0_1.5px_0_rgba(205,250,250,0.55),inset_0_-3px_0_rgba(4,18,24,0.8),0_0_24px_rgba(10,200,185,0.45),0_10px_24px_rgba(0,0,0,0.75)]',
    title: 'text-[#CDFAFA]',
    subtitle: 'text-[#A5F3FC]',
    badge: 'bg-[#061D24]/90 border-[#0AC8B9]/80 text-[#CDFAFA]',
    diamond: 'bg-[#0AC8B9]',
  },
  gold: {
    plaque:
      'royal-god-btn hex-shimmer border-[#FACC15] shadow-[inset_0_1.5px_0_rgba(254,249,195,0.6),inset_0_-3px_0_rgba(30,7,36,0.85),0_0_26px_rgba(250,204,21,0.5),0_10px_24px_rgba(0,0,0,0.78)]',
    title: 'text-[#FEF9C3]',
    subtitle: 'text-[#FDE68A]',
    badge: 'bg-[#2A0A2E]/90 border-[#FACC15]/85 text-[#FEF08A]',
    diamond: 'bg-[#FACC15]',
  },
  crimson: {
    plaque:
      'royal-crimson-banner border-[#FB7185] shadow-[inset_0_1.5px_0_rgba(254,205,211,0.45),inset_0_-3px_0_rgba(69,5,25,0.85),0_0_24px_rgba(225,29,72,0.52),0_10px_24px_rgba(0,0,0,0.78)]',
    title: 'text-[#FFE4E6]',
    subtitle: 'text-[#FECDD3]',
    badge: 'bg-[#4C0519]/90 border-[#FB7185]/80 text-[#FFE4E6]',
    diamond: 'bg-[#FB7185]',
  },
  bronze: {
    plaque:
      'royal-wood-panel border-[#C8AA6E] shadow-[inset_0_1.5px_0_rgba(245,230,196,0.35),inset_0_-3px_0_rgba(0,0,0,0.75),0_0_20px_rgba(200,170,110,0.35),0_10px_24px_rgba(0,0,0,0.75)]',
    title: 'text-[#F5E6C4]',
    subtitle: 'text-[#C8AA6E]',
    badge: 'bg-[#091428]/90 border-[#C8AA6E]/75 text-[#F5E6C4]',
    diamond: 'bg-[#C8AA6E]',
  },
};

const CALLOUT_TONE_CLASSES: Record<
  CalloutTone,
  { border: string; bg: string; label: string }
> = {
  gold: {
    border: 'border-[#FACC15]/90 shadow-[0_0_20px_rgba(250,204,21,0.4)]',
    bg: 'bg-gradient-to-r from-[#2D1A06]/95 via-[#1A1308]/95 to-[#091428]/95',
    label: 'text-[#FEF08A]',
  },
  cyan: {
    border: 'border-[#0AC8B9]/90 shadow-[0_0_20px_rgba(10,200,185,0.4)]',
    bg: 'bg-gradient-to-r from-[#062C38]/95 via-[#091C2A]/95 to-[#091428]/95',
    label: 'text-[#A5F3FC]',
  },
  violet: {
    border: 'border-[#C084FC]/90 shadow-[0_0_20px_rgba(168,85,247,0.45)]',
    bg: 'bg-gradient-to-r from-[#2E1065]/95 via-[#1E1B4B]/95 to-[#091428]/95',
    label: 'text-[#E9D5FF]',
  },
  crimson: {
    border: 'border-[#FB7185]/90 shadow-[0_0_20px_rgba(225,29,72,0.45)]',
    bg: 'bg-gradient-to-r from-[#4C0519]/95 via-[#2B0816]/95 to-[#091428]/95',
    label: 'text-[#FECDD3]',
  },
  emerald: {
    border: 'border-[#34D399]/90 shadow-[0_0_20px_rgba(16,185,129,0.4)]',
    bg: 'bg-gradient-to-r from-[#064E3B]/95 via-[#0A2924]/95 to-[#091428]/95',
    label: 'text-[#A7F3D0]',
  },
  frost: {
    border: 'border-[#7DD3FC]/90 shadow-[0_0_20px_rgba(125,211,252,0.4)]',
    bg: 'bg-gradient-to-r from-[#0C4A6E]/95 via-[#0B253A]/95 to-[#091428]/95',
    label: 'text-[#E0F2FE]',
  },
  amber: {
    border: 'border-[#F59E0B]/90 shadow-[0_0_20px_rgba(245,158,11,0.4)]',
    bg: 'bg-gradient-to-r from-[#451A03]/95 via-[#241207]/95 to-[#091428]/95',
    label: 'text-[#FDE68A]',
  },
};

export function MatchPhaseOverlay({
  announcement,
  finalCountdown,
  ultimateCallout = null,
  isOvertime,
  isFrozen = false,
}: MatchPhaseOverlayProps) {
  const ultDef = ultimateCallout ? getCharacterDef(ultimateCallout.defId) : null;
  const ultTone: CalloutTone =
    ultimateCallout?.team === 1
      ? 'crimson'
      : ultDef?.feedback?.ultimateCalloutTone ?? 'gold';
  const ultStyle = CALLOUT_TONE_CLASSES[ultTone];

  return (
    <>
      {/* Vignettage discret de tension (Mort Subite / Compte à rebours) */}
      {(isOvertime || finalCountdown !== null) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          style={{
            boxShadow:
              finalCountdown !== null && finalCountdown <= 3
                ? 'inset 0 0 64px rgba(225, 29, 72, 0.34)'
                : isOvertime
                  ? 'inset 0 0 48px rgba(225, 29, 72, 0.2)'
                  : 'inset 0 0 42px rgba(250, 204, 21, 0.16)',
          }}
        />
      )}

      {/* Bandeau-éclair d'activation Ultime */}
      {ultimateCallout && ultDef?.ultimate && (
        <div
          key={ultimateCallout.id}
          aria-live="polite"
          className="pointer-events-none select-none absolute inset-x-0 top-[7%] z-20 flex justify-center px-4"
        >
          <div
            className={[
              'royal-ult-callout flex items-center gap-2 rounded-xl border px-2.5 py-1.5 backdrop-blur-xs',
              ultStyle.bg,
              ultStyle.border,
            ].join(' ')}
          >
            <div className="w-8 h-8 rounded-md overflow-hidden border border-[#F0E6D2]/60 bg-[#060D1A] shrink-0">
              <CardPortrait
                cardArt={ultDef.visuals.cardArt}
                alt={ultDef.name}
                badge={ultDef.visuals.placeholder.badge}
                sizes="32px"
                fallbackClassName="text-[9px]"
              />
            </div>
            <div className="min-w-0 pr-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={[
                    'font-royal font-black text-[9px] uppercase tracking-wider leading-none',
                    ultimateCallout.team === 0 ? 'text-[#0AC8B9]' : 'text-[#FB7185]',
                  ].join(' ')}
                >
                  {ultDef.name}
                </span>
                <span className="text-[8px] font-bold uppercase text-[#C8AA6E] leading-none">
                  {ultimateCallout.team === 0 ? '· Allié' : '· Ennemi'}
                </span>
              </div>
              <div
                className={[
                  'font-royal font-black text-xs uppercase tracking-wide leading-tight truncate',
                  ultStyle.label,
                ].join(' ')}
              >
                {ultDef.ultimate.name}
              </div>
            </div>
          </div>
        </div>
      )}
      {announcement && finalCountdown === null && (
        <div
          key={announcement.id}
          aria-live="polite"
          className="pointer-events-none select-none absolute inset-x-0 top-[18%] z-20 flex justify-center px-4"
        >
          <div
            className={[
              'royal-phase-banner relative w-full max-w-[300px] rounded-xl px-4 py-2.5 text-center border-2',
              TONE_CLASSES[announcement.tone].plaque,
            ].join(' ')}
            style={{
              ['--banner-dur' as string]: `${announcement.durationMs}ms`,
            }}
          >
            {/* Filigranes latéraux */}
            <span
              aria-hidden="true"
              className={[
                'absolute left-2.5 top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-[#091428]',
                TONE_CLASSES[announcement.tone].diamond,
              ].join(' ')}
            />
            <span
              aria-hidden="true"
              className={[
                'absolute right-2.5 top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-[#091428]',
                TONE_CLASSES[announcement.tone].diamond,
              ].join(' ')}
            />

            <div className="flex items-center justify-center gap-2">
              <span
                className={[
                  'font-royal font-black text-sm uppercase tracking-[0.12em] leading-none',
                  TONE_CLASSES[announcement.tone].title,
                ].join(' ')}
              >
                {announcement.title}
              </span>
              {announcement.badge && (
                <span
                  className={[
                    'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-royal font-black text-[10px] leading-none',
                    TONE_CLASSES[announcement.tone].badge,
                  ].join(' ')}
                >
                  {announcement.showCoin && <BronzeCoinIcon className="w-3 h-3 shrink-0" />}
                  <span>{announcement.badge}</span>
                </span>
              )}
            </div>

            <div
              className={[
                'text-[11px] font-semibold mt-1 leading-tight',
                TONE_CLASSES[announcement.tone].subtitle,
              ].join(' ')}
            >
              {announcement.subtitle}
            </div>
          </div>
        </div>
      )}

      {finalCountdown !== null && (
        <div
          aria-live="assertive"
          className="pointer-events-none select-none absolute inset-x-0 top-[21%] z-20 flex flex-col items-center gap-1"
        >
          <span
            className={[
              'px-2.5 py-0.5 rounded-md border font-royal font-bold text-[10px] uppercase tracking-[0.2em]',
              isFrozen
                ? 'bg-[#1E1B4B]/90 border-[#818CF8]/80 text-[#E0E7FF]'
                : finalCountdown <= 3
                  ? 'royal-crimson-banner border-[#FB7185]/80 text-[#FFE4E6]'
                  : 'royal-stone-bar border-[#C8AA6E]/80 text-[#FEF08A]',
            ].join(' ')}
          >
            {isFrozen ? 'Temps Figé' : isOvertime ? 'Fin Mort Subite' : 'Fin du Combat'}
          </span>

          <div
            key={finalCountdown}
            className={[
              'royal-countdown-tick font-royal font-black tabular-nums leading-none',
              isFrozen
                ? 'text-6xl text-[#E0E7FF] opacity-85'
                : finalCountdown <= 3
                  ? 'text-7xl text-[#FFE4E6]'
                  : 'text-6xl text-[#FEF08A]',
            ].join(' ')}
            style={{
              textShadow: isFrozen
                ? '0 4px 0 #1E1B4B, 0 0 18px rgba(129, 140, 248, 0.65), 0 8px 18px rgba(0,0,0,0.85)'
                : finalCountdown <= 3
                  ? '0 4px 0 #4C0519, 0 0 24px rgba(251, 113, 133, 0.75), 0 8px 18px rgba(0,0,0,0.85)'
                  : '0 4px 0 #271306, 0 0 18px rgba(250, 204, 21, 0.55), 0 8px 18px rgba(0,0,0,0.85)',
            }}
          >
            {finalCountdown}
          </div>
        </div>
      )}
    </>
  );
}
