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
  /** Optional announcement forced to display (e.g. from Settings test button). */
  forcedAnnouncement?: TagiAnnouncement | null;
  /** Called once a forced announcement finishes closing. */
  onDismissForced?: () => void;
  /** Optional callback if an announcement deep-links to a specific lobby tab. */
  onNavigateTab?: (tab: LobbyTabId) => void;
  /** Optional callback if an announcement deep-links to the Settings sheet. */
  onOpenSettings?: () => void;
}

const CHAR_INTERVAL_MS = 20;

export function TagiGuideOverlay({
  suppressed = false,
  forcedAnnouncement = null,
  onDismissForced,
  onNavigateTab,
  onOpenSettings,
}: TagiGuideOverlayProps) {
  const [queue, setQueue] = useState<TagiAnnouncement[]>(() =>
    getPendingTagiAnnouncements()
  );
  const [lineIndex, setLineIndex] = useState(0);
  const [revealedChars, setRevealedChars] = useState(0);
  const [talkPulseKey, setTalkPulseKey] = useState(0);
  const [closing, setClosing] = useState(false);

  const current = forcedAnnouncement ?? queue[0] ?? null;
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

  const dismissCurrent = useCallback(
    (runAction = true) => {
      if (!current || closing) return;
      if (runAction) {
        audioEngine.playUiConfirm();
      } else {
        audioEngine.playUiClose();
      }
      if (!current.transient) {
        markTagiAnnouncementSeen(current.id);
      }
      const targetTab = runAction ? current.actionTab : undefined;
      const targetSheet = runAction ? current.actionSheet : undefined;

      const triggerAction = () => {
        if (targetSheet === 'settings' && onOpenSettings) {
          onOpenSettings();
        } else if (targetTab && onNavigateTab) {
          onNavigateTab(targetTab);
        }
      };

      if (forcedAnnouncement) {
        setClosing(true);
        window.setTimeout(() => {
          setLineIndex(0);
          setClosing(false);
          onDismissForced?.();
          triggerAction();
        }, 210);
      } else if (queue.length <= 1) {
        setClosing(true);
        window.setTimeout(() => {
          setQueue([]);
          setLineIndex(0);
          setClosing(false);
          triggerAction();
        }, 210);
      } else {
        setQueue((prev) => prev.slice(1));
        setLineIndex(0);
        if (targetSheet || targetTab) {
          triggerAction();
        }
      }
    },
    [current, closing, forcedAnnouncement, onDismissForced, queue.length, onNavigateTab, onOpenSettings]
  );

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

    dismissCurrent(true);
  }, [current, activeLine, closing, isTyping, fullText.length, isLastLine, dismissCurrent]);

  if (!current || !activeLine || suppressed) {
    return null;
  }

  const displayedText = fullText.slice(0, revealedChars);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Message de Tagi"
      className={[
        'tagi-overlay-backdrop fixed inset-0 z-[85] flex flex-col justify-end items-center px-3 sm:pb-7 backdrop-blur-[2px] transition-opacity duration-200 select-none',
        closing ? 'opacity-0 pointer-events-none' : 'opacity-100',
      ].join(' ')}
    >
      <div className="relative w-full max-w-[420px] flex flex-col items-stretch">
        {/* Speech bubble positioned dynamically above Tagi */}
        <div
          key={`${current.id}-${lineIndex}`}
          className="tagi-bubble-pop tagi-speech-bubble relative z-20 ml-4 sm:ml-8 mb-2 rounded-2xl px-4 pt-3.5 pb-3"
        >
          {/* Dialogue text with typewriter effect */}
          <p className="min-h-[44px] text-[14px] sm:text-[15px] font-semibold leading-snug text-[#1f160b]">
            {displayedText}
          </p>

          {/* Footer actions */}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {!isTyping && isLastLine && current.secondaryCtaLabel && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissCurrent(false);
                }}
                className="tagi-secondary-btn rounded-lg px-3 py-1.5 font-royal text-[11px] font-extrabold uppercase tracking-wide cursor-pointer shrink-0 transition"
              >
                {current.secondaryCtaLabel}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleAdvance();
              }}
              className="mobile-crown-btn px-4 py-1.5 font-royal text-[11.5px] font-black uppercase tracking-wide inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>
                {!isLastLine || isTyping
                  ? 'Suivant'
                  : current.finalCtaLabel ?? 'Compris'}
              </span>
              {(!isLastLine || isTyping) && <MenuIcon name="right" size={13} />}
            </button>
          </div>

          {/* Speech bubble tail pointing down-left toward Tagi */}
          <svg
            aria-hidden="true"
            viewBox="0 0 28 20"
            className="pointer-events-none absolute -bottom-[16px] left-10 w-7 h-5 drop-shadow-[0_4px_4px_rgba(0,0,0,0.45)]"
          >
            <path
              d="M2 0 L24 0 L8 18 Z"
              fill="#e9d2a2"
              stroke="#c8aa6e"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path d="M4 0 L22 0" stroke="#e9d2a2" strokeWidth="4" />
          </svg>
        </div>

        {/* Tagi foreground character */}
        <div className="relative z-10 flex items-end justify-start pl-1 -mt-1 pointer-events-none">
          <div className="tagi-enter relative">
            <div
              aria-hidden="true"
              className="tagi-halo-pulse absolute -inset-3 rounded-full bg-[radial-gradient(circle,rgba(247,209,138,0.42)_0%,transparent_70%)] blur-md"
            />

            <div key={talkPulseKey} className="tagi-talk-hop">
              <div className="tagi-idle relative">
                <picture className="block">
                  <source
                    type="image/webp"
                    srcSet="/assets/units/thumbs/unit-tagi-front-384.webp"
                  />
                  <img
                    src="/assets/units/unit-tagi-front.png"
                    alt="Tagi"
                    draggable={false}
                    loading="eager"
                    decoding="sync"
                    className="relative w-32 h-auto sm:w-36 object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)] no-touch-callout"
                  />
                </picture>
              </div>
            </div>

            <div className="tagi-name-badge relative -mt-3 mx-auto w-fit rounded-full px-3 py-0.5 font-royal text-[11px] font-black uppercase tracking-[0.14em]">
              Tagi
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
