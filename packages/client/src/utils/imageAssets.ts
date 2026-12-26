const CARD_ART_META: Record<string, { baseWidth: number; has512: boolean }> = {
  '/assets/cards/card-al-homeland-bastion.png': { baseWidth: 512, has512: true },
  '/assets/cards/card-batys.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-drogon.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-eeve.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-elza-silver-frost.png': { baseWidth: 512, has512: true },
  '/assets/cards/card-pauwl-abyssal-pirate.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-pauwl.png': { baseWidth: 512, has512: true },
  '/assets/cards/card-saasha-scarlet.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-samael.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-yso-shadow-panther.png': { baseWidth: 1024, has512: true },
  '/assets/cards/card-yso.png': { baseWidth: 1024, has512: true },
};

const UNIT_PREVIEW_THUMB_BASES = new Set([
  '/assets/units/unit-al-homeland-bastion-front.png',
  '/assets/units/unit-aleix-dark-arc-front.png',
  '/assets/units/unit-elza-silver-frost-front.png',
  '/assets/units/unit-pauwl-abyssal-pirate-front.png',
  '/assets/units/unit-saasha-scarlet-front.png',
  '/assets/units/unit-viktor-unhooded-front.png',
  '/assets/units/unit-yso-shadow-panther-front.png',
]);

export interface CardPortraitSources {
  webpSrcSet?: string;
  pngSrcSet?: string;
  fallbackSrc: string;
}

/**
 * Resolves crisp WebP and PNG srcset strings for a card portrait URL.
 * Never upscales beyond the source image's native width so portraits stay sharp on 2x/3x Retina displays.
 */
export function resolveCardPortraitSources(cardArt: string): CardPortraitSources {
  const match = cardArt.match(/^(\/assets\/cards\/card-[a-z0-9-]+)\.png(\?.*)?$/i);
  if (!match) {
    return { fallbackSrc: cardArt };
  }
  const base = match[1]!;
  const query = match[2] ?? '';
  const meta = CARD_ART_META[`${base}.png`];
  const baseWidth = meta?.baseWidth ?? 320;

  const webpWidths = meta?.has512 ? [96, 160, 240, 320, 512] : [96, 160, 240, 320];
  const webpSrcSet = webpWidths
    .map((w) => `${base}-${w}.webp${query} ${w}w`)
    .join(', ');

  const pngSrcSet = `${base}-96.png${query} 96w, ${base}-160.png${query} 160w, ${base}-240.png${query} 240w, ${cardArt} ${baseWidth}w`;

  return {
    webpSrcSet,
    pngSrcSet,
    fallbackSrc: `${base}-240.png${query}`,
  };
}

/**
 * Returns the optimal crisp WebP URL for preloading a card portrait at a target CSS width.
 */
export function resolvePreferredCardWebpUrl(cardArt: string, targetCssWidth: number): string {
  const match = cardArt.match(/^(\/assets\/cards\/card-[a-z0-9-]+)\.png(\?.*)?$/i);
  if (!match) return cardArt;
  const base = match[1]!;
  const query = match[2] ?? '';
  const meta = CARD_ART_META[`${base}.png`];
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 3) : 2;
  const neededPx = targetCssWidth * dpr;
  const widths = meta?.has512 ? [96, 160, 240, 320, 512] : [96, 160, 240, 320];
  const chosen = widths.find((w) => w >= neededPx) ?? widths[widths.length - 1]!;
  return `${base}-${chosen}.webp${query}`;
}

/**
 * Resolves a crisp 128px WebP preview thumbnail for small UI skin medallions (24-44px CSS -> >3x density).
 */
export function resolveUnitPreviewWebpUrl(spriteUrl: string): string | undefined {
  const clean = spriteUrl.split('?')[0] ?? spriteUrl;
  if (!UNIT_PREVIEW_THUMB_BASES.has(clean)) return undefined;
  const match = clean.match(/^\/assets\/units\/(unit-[a-z0-9_-]+)\.png$/i);
  if (!match) return undefined;
  return `/assets/units/thumbs/${match[1]}-128.webp`;
}

let cachedWebpSupport: boolean | null = null;

/**
 * Detects browser WebP support synchronously (true in all modern Chrome/Safari/Firefox/Edge browsers).
 */
export function supportsWebp(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') {
    cachedWebpSupport = true;
    return true;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedWebpSupport = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

/**
 * Maps a combat PNG asset under /assets/arena/ or /assets/units/ to its full-resolution WebP counterpart.
 */
export function toCombatWebpUrl(url: string): string {
  if (!supportsWebp()) return url;
  const match = url.match(/^(\/assets\/(?:arena|units)\/[^?]+)\.png(\?.*)?$/i);
  if (!match) return url;
  return `${match[1]}.webp${match[2] ?? ''}`;
}
