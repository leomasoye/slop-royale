import {
  getAllCharacters,
  getSelectableVersusArenas,
  resolveCardPortraitArt,
} from '@slop-royale/shared';
import { resolvePreferredCardWebpUrl, supportsWebp } from './imageAssets';

const predecodedUrls = new Set<string>();
let warmStarted = false;

const WORLD_BANNER_URLS = [
  '/assets/worlds/world-goblin_glade.webp',
  '/assets/worlds/world-crystal_cavern.webp',
  '/assets/worlds/world-desert_ruins.webp',
  '/assets/worlds/world-abyss_archipelago.webp',
  '/assets/worlds/world-toxic_jungle.webp',
  '/assets/worlds/world-snowy_peaks.webp',
] as const;

async function predecodeUrl(url: string): Promise<void> {
  if (!url || predecodedUrls.has(url)) return;
  predecodedUrls.add(url);
  if (typeof Image === 'undefined') return;
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (typeof img.decode === 'function') {
      await img.decode();
    }
  } catch {
    // Allow retries if a transient network glitch interrupted decoding
    predecodedUrls.delete(url);
  }
}

async function runWithConcurrency(urls: readonly string[], limit: number): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, urls.length) }, async () => {
    while (cursor < urls.length) {
      const idx = cursor++;
      const url = urls[idx];
      if (url) {
        await predecodeUrl(url);
      }
    }
  });
  await Promise.all(workers);
}

/**
 * Gently preloads and pre-decodes critical lobby UI artwork during browser idle time
 * so switching tabs, opening champion sheets, or toggling Solo/Offline shows images with 0ms flash.
 */
export function scheduleLobbyImageWarmup(
  activeDeck: readonly string[],
  equippedSkins?: Readonly<Record<string, string>> | null
): void {
  if (typeof window === 'undefined' || warmStarted) return;
  warmStarted = true;

  const run = () => {
    const useWebp = supportsWebp();
    const deckSet = new Set(activeDeck);
    const orderedUrls: string[] = [];
    const seen = new Set<string>();
    const push = (url: string | undefined) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      orderedUrls.push(url);
    };

    // 1. High-priority visible/next-click UI banners
    push('/assets/ui/ranked-banner.webp');
    push('/assets/arenas/arena-banner-training_camp.webp');
    for (const arena of getSelectableVersusArenas()) {
      push(`/assets/arenas/arena-banner-${arena.id}.webp`);
    }

    // 2. Active deck portraits first (both compact ~88px and collection ~116px)
    for (const cardId of activeDeck) {
      const art = resolveCardPortraitArt(cardId, equippedSkins);
      if (art) {
        push(useWebp ? resolvePreferredCardWebpUrl(art, 116) : art);
      }
    }

    // 3. Remaining character portraits (collection & shop)
    for (const char of getAllCharacters()) {
      if (deckSet.has(char.id)) continue;
      const art = resolveCardPortraitArt(char.id, equippedSkins);
      if (art) {
        push(useWebp ? resolvePreferredCardWebpUrl(art, 116) : art);
      }
    }

    // 4. PvE world chapter backdrops & Tagi guide sprite
    for (const worldUrl of WORLD_BANNER_URLS) {
      push(worldUrl);
    }
    push(
      useWebp
        ? '/assets/units/thumbs/unit-tagi-front-384.webp'
        : '/assets/units/unit-tagi-front.png'
    );

    void runWithConcurrency(orderedUrls, 4);
  };

  const ric = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;

  if (typeof ric === 'function') {
    ric(run, { timeout: 900 });
  } else {
    window.setTimeout(run, 350);
  }
}
