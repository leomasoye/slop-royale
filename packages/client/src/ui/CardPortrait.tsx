import { resolveCardPortraitSources } from '../utils/imageAssets';

interface CardPortraitProps {
  cardArt?: string;
  alt: string;
  badge: string;
  sizes: string;
  className?: string;
  fallbackClassName?: string;
  fetchPriority?: 'high' | 'low' | 'auto';
}

export function CardPortrait({
  cardArt,
  alt,
  badge,
  sizes,
  className = '',
  fallbackClassName = 'text-xs',
  fetchPriority,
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

  const { webpSrcSet, pngSrcSet, fallbackSrc } = resolveCardPortraitSources(cardArt);

  return (
    <picture className="block w-full h-full pointer-events-none select-none">
      {webpSrcSet && <source type="image/webp" srcSet={webpSrcSet} sizes={sizes} />}
      <img
        src={fallbackSrc}
        srcSet={pngSrcSet}
        sizes={pngSrcSet ? sizes : undefined}
        alt={alt}
        draggable={false}
        loading="eager"
        decoding="async"
        fetchPriority={fetchPriority}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          imageRendering: 'auto',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        }}
        className={`pointer-events-none select-none w-full h-full object-cover object-[50%_18%] ${className}`.trim()}
      />
    </picture>
  );
}
