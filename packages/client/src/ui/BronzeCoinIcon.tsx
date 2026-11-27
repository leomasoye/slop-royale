interface BronzeCoinIconProps {
  className?: string;
}

export function BronzeCoinIcon({ className = 'w-4 h-4' }: BronzeCoinIconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="bronzeGrad" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FAF0D7" />
          <stop offset="48%" stopColor="#C89B3C" />
          <stop offset="100%" stopColor="#785A28" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="10.2" fill="url(#bronzeGrad)" stroke="#091428" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="#FAF0D7" strokeWidth="1" opacity="0.65" />
      <polygon
        points="12,6.4 14.2,10.2 17.6,12 14.2,13.8 12,17.6 9.8,13.8 6.4,12 9.8,10.2"
        fill="#091428"
        opacity="0.85"
      />
    </svg>
  );
}
