import { useCallback, useEffect, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import type { LobbyTabId } from './LobbyShell';
import { MenuIcon } from './MobileMenuPrimitives';
import {
  getPendingTagiAnnouncements,
  markTagiAnnouncementSeen,
  type TagiAnnouncement,
} from './tagiAnnouncements';

interface TagiGuideOverlayProps {
  /** Suppresses showing Tagi while another blocking modal is open. */
  suppressed?: boolean;
  /** Optional callback if an announcement deep-links to a specific lobby tab. */
  onNavigateTab?: (tab: LobbyTabId) => void;
}

const CHAR_INTERVAL_MS = 20;

export function TagiGuideOverlay({
  suppressed = false,
  onNavigateTab,
}: TagiGuideOverlayProps) {
  const [queue, setQueue] = useState<TagiAnnouncement[]>(() =>
    getPendingTagiAnnouncements()
  );
  const [lineIndex, setLineIndex] = useState(0);
  const [revealedChars, setRevealedChars] = useState(0);
  const [talkPulseKey, setTalkPulseKey] = useState(0);
  const [closing, setClosing] = useState(false);

  const current = queue[0] ?? null;
  const activeLine = current?.lines[lineIndex] ?? null;
  const fullText = activeLine?.text ?? '';
  const isTyping = Boolean(activeLine && revealedChars < fullText.length);
  const isLastLine = Boolean(current && lineIndex >= current.lines.length - 1);

  // Typewriter reveal for the active dialogue line
  useEffect(() => {
    if (!current || !activeLine || suppressed || closing) return;
    if (revealedChars >= fullText.length) return;

    const timer = window.setTimeout(() => {
      setRevealedChars((n) => Math.min(fullText.length, n + 1));
    }, CHAR_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [current, activeLine, fullText.length, revealedChars, suppressed, closing]);

  // Reset typing state & bounce Tagi whenever the announcement or line changes
  useEffect(() => {
    if (!current || suppressed) return;
    setRevealedChars(0);
    setTalkPulseKey((k) => k + 1);
  }, [current?.id, lineIndex, suppressed]);

  const dismissCurrent = useCallback(() => {
    if (!current || closing) return;
    audioEngine.playUiConfirm();
    markTagiAnnouncementSeen(current.id);
    const targetTab = current.actionTab;

    if (queue.length <= 1) {
      setClosing(true);
      window.setTimeout(() => {
        setQueue([]);
        setLineIndex(0);
        setClosing(false);
        if (targetTab && onNavigateTab) {
          onNavigateTab(targetTab);
        }
      }, 210);
    } else {
      setQueue((prev) => prev.slice(1));
      setLineIndex(0);
    }
  }, [current, closing, queue.length, onNavigateTab]);

  const handleAdvance = useCallback(() => {
    if (!current || !activeLine || closing) return;

    if (isTyping) {
      audioEngine.playUiClick();
      setRevealedChars(fullText.length);
      return;
    }

    if (!isLastLine) {
      audioEngine.playUiClick();
      setLineIndex((i) => i + 1);
      return;
    }

    dismissCurrent();
  }, [current, activeLine, closing, isTyping, fullText.length, isLastLine, dismissCurrent]);

  // Keyboard accessibility (Space / Enter advances, Escape skips)
  useEffect(() => {
    if (!current || suppressed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleAdvance();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        dismissCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, suppressed, handleAdvance, dismissCurrent]);

  if (!current || !activeLine || suppressed) {
    return null;
  }

  const displayedText = fullText.slice(0, revealedChars);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Annonce de Tagi : ${current.badge}`}
      onClick={handleAdvance}
      className={[
        'fixed inset-0 z-[85] flex flex-col justify-end items-center px-3 pb-5 sm:pb-7 bg-[#030914]/65 backdrop-blur-[2px] transition-opacity duration-200 select-none cursor-pointer',
        closing ? 'opacity-0 pointer-events-none' : 'opacity-100',
      ].join(' ')}
    >
      <div className="relative w-full max-w-[430px] flex flex-col items-stretch">
        {/* Speech bubble positioned dynamically above Tagi */}
        <div
          key={`${current.id}-${lineIndex}`}
          onClick={(e) => {
            e.stopPropagation();
            handleAdvance();
          }}
          className="tagi-bubble-pop relative z-20 ml-6 sm:ml-8 mb-2 rounded-2xl border-2 border-[#c8aa6e] bg-gradient-to-b from-[#fffaf0] via-[#f8ebd0] to-[#ecd6a8] p-3.5 sm:p-4 text-[#1d140a] shadow-[0_14px_34px_rgba(0,0,0,0.75),inset_0_2px_0_rgba(255,255,255,0.85),0_0_0_2px_#140c05]"
        >
          {/* Header row: badge + line progress */}
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-[#9b7635] bg-gradient-to-b from-[#1a334a] to-[#091522] px-2.5 py-0.5 font-royal text-[10px] font-black uppercase tracking-wider text-[#f7d18a] shadow-sm">
              <MenuIcon name="sparkles" size={11} className="text-[#0ac8b9]" />
              <span>{current.badge}</span>
            </span>

            {current.lines.length > 1 && (
              <div className="flex items-center gap-1" aria-hidden="true">
                {current.lines.map((_, idx) => (
                  <span
                    key={idx}
                    className={[
                      'h-1.5 rounded-full transition-all duration-200',
                      idx === lineIndex
                        ? 'w-4 bg-[#9b7635]'
                        : idx < lineIndex
                          ? 'w-1.5 bg-[#c8aa6e]'
                          : 'w-1.5 bg-[#9b7635]/30',
                    ].join(' ')}
                  />
                ))}
              </div>
            )}
          </div>

          {activeLine.highlight && (
            <div className="mb-1 font-royal text-xs font-black uppercase tracking-wide text-[#0f5e66]">
              {activeLine.highlight}
            </div>
          )}

          {/* Dialogue text with typewriter effect */}
          <p className="min-h-[54px] text-[13.5px] sm:text-[14.5px] font-semibold leading-snug text-[#1f160b]">
            {displayedText}
            {isTyping && (
              <span
                aria-hidden="true"
                className="inline-block w-1.5 h-3.5 ml-0.5 align-middle rounded-sm bg-[#b87b24] animate-pulse"
              />
            )}
          </p>

          {/* Footer CTA */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-[#6e532b]">
              {isTyping
                ? 'Touche pour accélérer'
                : isLastLine
                  ? 'Touche pour fermer'
                  : 'Touche pour continuer'}
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleAdvance();
              }}
              className="mobile-crown-btn px-3.5 py-1.5 font-royal text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>
                {isTyping
                  ? 'Suite'
                  : isLastLine
                    ? current.finalCtaLabel ?? 'C’est compris !'
                    : 'Suivant'}
              </span>
              {!isLastLine && !isTyping && <MenuIcon name="right" size={13} />}
            </button>
          </div>

          {/* Speech bubble tail pointing down-left toward Tagi */}
          <svg
            aria-hidden="true"
            viewBox="0 0 28 20"
            className="pointer-events-none absolute -bottom-[17px] left-10 w-7 h-5 drop-shadow-[0_4px_4px_rgba(0,0,0,0.45)]"
          >
            <path
              d="M2 0 L24 0 L8 18 Z"
              fill="#ecd6a8"
              stroke="#c8aa6e"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M4 0 L22 0" stroke="#ecd6a8" strokeWidth="4" />
          </svg>
        </div>

        {/* Tagi foreground character (Clash of Clans Villager style) */}
        <div className="relative z-10 flex items-end justify-start pl-1 -mt-1 pointer-events-none">
          <div className="tagi-enter relative">
            {/* Warm golden arcane aura behind Tagi */}
            <div
              aria-hidden="true"
              className="tagi-halo-pulse absolute -inset-3 rounded-full bg-[radial-gradient(circle,rgba(247,209,138,0.45)_0%,rgba(10,200,185,0.18)_48%,transparent_72%)] blur-md"
            />

            <div key={talkPulseKey} className="tagi-talk-hop">
              <div className="tagi-idle relative">
                <img
                  src="/assets/units/unit-tagi-front.png"
                  alt="Tagi"
                  draggable={false}
                  className="relative w-32 h-auto sm:w-36 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)] no-touch-callout"
                />
              </div>
            </div>

            {/* Forged gold nameplate */}
            <div className="relative -mt-3 mx-auto w-fit rounded-full border border-[#f7d18a] bg-gradient-to-b from-[#1b334b] to-[#081320] px-3 py-0.5 font-royal text-[11px] font-black uppercase tracking-[0.14em] text-[#fff5dd] shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
              Tagi
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
