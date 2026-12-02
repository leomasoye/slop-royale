import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine';

interface AudioToggleButtonProps {
  className?: string;
  compact?: boolean;
}

export function AudioToggleButton({ className = '', compact = false }: AudioToggleButtonProps) {
  const [muted, setMuted] = useState(() => audioEngine.isMuted());

  useEffect(() => {
    return audioEngine.subscribe(() => {
      setMuted(audioEngine.isMuted());
    });
  }, []);

  return (
    <button
      type="button"
      onClick={() => audioEngine.toggleMute()}
      aria-label={muted ? 'Réactiver le son et les vibrations' : 'Couper le son et les vibrations'}
      title={muted ? 'Son coupé (cliquer pour réactiver)' : 'Son actif (cliquer pour couper)'}
      className={[
        'royal-stone-bar inline-flex items-center justify-center rounded-lg cursor-pointer shrink-0',
        compact ? 'w-7 h-7' : 'w-8 h-8',
        muted ? 'text-[#A09B8C] opacity-85' : 'text-[#0AC8B9]',
        className,
      ].join(' ')}
    >
      {muted ? (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path
            d="M11 5L6 9H3V15H6L11 19V5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21 9L15 15M15 9L21 15"
            stroke="#FB7185"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path
            d="M11 5L6 9H3V15H6L11 19V5Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 8.5C16.6 9.6 17.2 10.8 17.2 12C17.2 13.2 16.6 14.4 15.5 15.5"
            stroke="#FACC15"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M18.4 5.8C20.2 7.6 21 9.7 21 12C21 14.3 20.2 16.4 18.4 18.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  );
}
