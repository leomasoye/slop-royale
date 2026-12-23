interface CardPortraitProps {
  cardArt?: string;
  alt: string;
  badge: string;
  sizes: string;
  className?: string;
  fallbackClassName?: string;
}

const CARD_ART_BASE_WIDTH: Record<string, number> = {
  '/assets/cards/card-drogon.png': 512,
};

function buildCardSrcSet(cardArt: string): string | undefined {
  const match = cardArt.match(/^(\/assets\/cards\/card-[a-z0-9-]+)\.png(\?.*)?$/i);
  if (!match) return undefined;
  const base = match[1];
  const query = match[2] ?? '';
  const baseWidth = CARD_ART_BASE_WIDTH[`${base}.png`] ?? 320;
  return `${base}-96.png${query} 96w, ${base}-160.png${query} 160w, ${base}-240.png${query} 240w, ${cardArt} ${baseWidth}w`;
}

export function CardPortrait({
  cardArt,
  alt,
  badge,
  sizes,
  className = '',
  fallbackClassName = 'text-xs',
}: CardPortraitProps) {
  if (!cardArt) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center font-royal text-[#F0E6D2] ${fallbackClassName}`}
      >
        {badge}
      </div>
    );
  }

  const srcSet = buildCardSrcSet(cardArt);

  return (
    <img
      src={cardArt}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      draggable={false}
      decoding="async"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        imageRendering: 'auto',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className={`pointer-events-none select-none w-full h-full object-cover object-[50%_18%] ${className}`.trim()}
    />
  );
}
