interface BronzeCoinIconProps {
  className?: string;
}

export function BronzeCoinIcon({ className = 'w-4 h-4' }: BronzeCoinIconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="bronzeGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#F8D2A6" />
          <stop offset="50%" stopColor="#CD7F32" />
          <stop offset="100%" stopColor="#7C3F12" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="10.5" fill="url(#bronzeGrad)" stroke="#3E1F09" strokeWidth="2" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="#F8D2A6" strokeWidth="1.2" opacity="0.7" />
      <polygon
        points="12,7 13.7,10.3 17.3,10.8 14.6,13.3 15.3,16.9 12,15.1 8.7,16.9 9.4,13.3 6.7,10.8 10.3,10.3"
        fill="#3E1F09"
        opacity="0.75"
      />
    </svg>
  );
}
