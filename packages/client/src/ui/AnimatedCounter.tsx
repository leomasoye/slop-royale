import { useEffect, useRef, useState } from 'react';

interface AnimatedCounterProps {
  value: number;
  className?: string;
  durationMs?: number;
}

export function AnimatedCounter({
  value,
  className = '',
  durationMs = 260,
}: AnimatedCounterProps) {
  const cleanTarget = Math.max(0, Math.round(value));
  const [displayed, setDisplayed] = useState(cleanTarget);
  const [punchKey, setPunchKey] = useState(0);
  const prevTargetRef = useRef(cleanTarget);
  const displayedRef = useRef(cleanTarget);

  useEffect(() => {
    if (cleanTarget === prevTargetRef.current) return;
    const from = displayedRef.current;
    prevTargetRef.current = cleanTarget;
    setPunchKey((k) => k + 1);

    let rafId = 0;
    const startAt = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startAt) / Math.max(1, durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (cleanTarget - from) * eased);
      displayedRef.current = next;
      setDisplayed(next);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [cleanTarget, durationMs]);

  return (
    <span
      key={punchKey}
      className={[
        'inline-block tabular-nums',
        punchKey > 0 ? 'ui-counter-punch' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {displayed.toLocaleString('fr-FR')}
    </span>
  );
}
