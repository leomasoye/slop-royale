import { useEffect, useRef, useState } from 'react';
import { Flourish } from './MobileMenuPrimitives';

const LOADING_TIPS = [
  'Glisse une carte de la collection directement sur ton deck pour la remplacer.',
  'Les cartes avec le badge doré ▲ peuvent être améliorées dès maintenant.',
  'Économise tes pièces de bronze pour lancer des combos décisifs.',
  'Pense à activer l’ultime de ton champion au bon moment pour renverser le duel.',
  'La Mort Subite accélère la génération de pièces de bronze ×2 puis ×3.',
];

interface LoadingScreenProps {
  /** Whether an async loading operation is currently active. */
  active: boolean;
  /** Optional contextual message describing what is loading. */
  message?: string;
  /** Optional 0..1 progress value (indeterminate shimmer if omitted). */
  progress?: number;
  /** Only show the screen if loading lasts longer than this delay (ms). */
  delayMs?: number;
  /** Once shown, keep visible for at least this duration (ms) to prevent flickering. */
  minVisibleMs?: number;
  /** Fade-out transition duration (ms). */
  fadeOutMs?: number;
}

export function LoadingScreen({
  active,
  message = 'Préparation de la cour royale…',
  progress,
  delayMs = 0,
  minVisibleMs = 180,
  fadeOutMs = 180,
}: LoadingScreenProps) {
  const [phase, setPhase] = useState<'hidden' | 'visible' | 'fading'>(() =>
    active && delayMs === 0 ? 'visible' : 'hidden'
  );
  const [tipIndex, setTipIndex] = useState(() =>
    Math.floor(Math.random() * LOADING_TIPS.length)
  );
  const shownAtRef = useRef<number>(active && delayMs === 0 ? performance.now() : 0);

  useEffect(() => {
    let delayTimer: number | undefined;
    let minTimer: number | undefined;
    let hideTimer: number | undefined;

    if (active) {
      if (phase === 'hidden') {
        if (delayMs <= 0) {
          shownAtRef.current = performance.now();
          setTipIndex(Math.floor(Math.random() * LOADING_TIPS.length));
          setPhase('visible');
        } else {
          delayTimer = window.setTimeout(() => {
            shownAtRef.current = performance.now();
            setTipIndex(Math.floor(Math.random() * LOADING_TIPS.length));
            setPhase('visible');
          }, delayMs);
        }
      } else if (phase === 'fading') {
        setPhase('visible');
      }
    } else if (phase === 'visible') {
      const elapsed = performance.now() - shownAtRef.current;
      const wait = Math.max(0, minVisibleMs - elapsed);
      minTimer = window.setTimeout(() => {
        setPhase('fading');
        hideTimer = window.setTimeout(() => {
          setPhase('hidden');
        }, fadeOutMs);
      }, wait);
    } else if (phase === 'fading') {
      hideTimer = window.setTimeout(() => {
        setPhase('hidden');
      }, fadeOutMs);
    }

    return () => {
      if (delayTimer !== undefined) window.clearTimeout(delayTimer);
      if (minTimer !== undefined) window.clearTimeout(minTimer);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, [active, phase, delayMs, minVisibleMs, fadeOutMs]);

  useEffect(() => {
    if (phase !== 'visible') return;
    const interval = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % LOADING_TIPS.length);
    }, 3600);
    return () => window.clearInterval(interval);
  }, [phase]);

  if (phase === 'hidden') return null;

  const isFading = phase === 'fading';
  const hasDeterminateProgress =
    typeof progress === 'number' && Number.isFinite(progress);
  const clampedPct = hasDeterminateProgress
    ? Math.max(4, Math.min(100, Math.round(progress * 100)))
    : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={active}
      style={{ transitionDuration: `${fadeOutMs}ms` }}
      className={[
        'fixed inset-0 z-[120] flex flex-col items-center justify-between px-6 py-10 overflow-hidden select-none transition-opacity ease-out',
        isFading ? 'opacity-0 pointer-events-none' : 'opacity-100',
      ].join(' ')}
    >
      {/* Background artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#050c17] bg-cover bg-center scale-[1.03]"
        style={{ backgroundImage: "url('/assets/ui/lobby-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(12,30,52,0.52)_0%,rgba(4,10,20,0.88)_65%,#030812_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 border-[3px] border-[#9b7635]/35 m-2 rounded-2xl"
      />

      {/* Top subtle emblem spacer */}
      <div className="relative z-10 flex items-center gap-2 text-[#f7d18a]/75">
        <span className="h-[1px] w-8 bg-gradient-to-r from-transparent to-[#c8aa6e]" />
        <span className="font-royal text-[10px] font-bold uppercase tracking-[0.28em]">
          Arène Royale
        </span>
        <span className="h-[1px] w-8 bg-gradient-to-l from-transparent to-[#c8aa6e]" />
      </div>

      {/* Center crest & progress */}
      <div className="relative z-10 flex w-full max-w-[320px] flex-col items-center text-center gap-5">
        {/* Royal medallion */}
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -inset-3 rounded-full border border-[#c8aa6e]/35 animate-ping [animation-duration:2.6s]"
          />
          <div
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full bg-gradient-to-br from-[#f5ead2]/40 via-[#c8aa6e]/20 to-[#0ac8b9]/25 blur-md"
          />
          <div className="relative size-24 sm:size-28 rounded-full p-1 bg-gradient-to-b from-[#f8e4bc] via-[#c89b3c] to-[#785a28] shadow-[0_12px_32px_rgba(0,0,0,0.8),inset_0_2px_4px_rgba(255,255,255,0.45)]">
            <div className="size-full rounded-full overflow-hidden bg-[#060d1a] border border-[#060d1a]">
              <img
                src="/assets/ui/game-icon.png"
                alt="Slop Royale"
                className="size-full object-cover"
                draggable={false}
              />
            </div>
          </div>
        </div>

        {/* Title */}
        <div className="space-y-1">
          <h1 className="font-royal text-3xl sm:text-4xl font-black uppercase tracking-[0.08em] text-[#fff5dd] drop-shadow-[0_3px_0_rgba(0,0,0,0.85)]">
            Slop Royale
          </h1>
          <Flourish className="mx-auto h-4 w-36 text-[#c8aa6e]" />
        </div>

        {/* Progress track */}
        <div className="w-full space-y-2.5">
          <div className="relative h-3.5 w-full rounded-full bg-[#060d1a] border border-[#9b7635] p-[2px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9),0_4px_14px_rgba(0,0,0,0.5)] overflow-hidden">
            {hasDeterminateProgress ? (
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0ac8b9] via-[#f7d18a] to-[#c89b3c] transition-all duration-200 ease-out shadow-[0_0_12px_rgba(247,209,138,0.55)]"
                style={{ width: `${clampedPct}%` }}
              />
            ) : (
              <div className="h-full w-full rounded-full overflow-hidden relative">
                <div className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#f7d18a] to-transparent slop-loading-sweep" />
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-royal font-bold uppercase tracking-wider text-[#abe0f7]">
            <span className="size-1.5 rounded-full bg-[#0ac8b9] animate-pulse" />
            <span>{message}</span>
          </div>
        </div>
      </div>

      {/* Bottom tip plaque */}
      <div className="relative z-10 w-full max-w-[360px] rounded-xl border border-[#785a28]/70 bg-[#060d1a]/82 px-4 py-2.5 text-center shadow-[0_6px_20px_rgba(0,0,0,0.55)]">
        <span className="block font-royal text-[9.5px] font-black uppercase tracking-[0.2em] text-[#f7d18a] mb-0.5">
          Astuce
        </span>
        <p className="text-[11.5px] leading-snug text-[#dce7ef]">
          {LOADING_TIPS[tipIndex]}
        </p>
      </div>
    </div>
  );
}
