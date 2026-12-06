import { sanitizeEquippedSkins } from '@slop-royale/shared';

const STORAGE_KEY = 'slop_royale_skins_v1';

export interface SkinStore {
  ownedSkinIds: string[];
  equippedSkins: Record<string, string>;
}

export function createDefaultSkinStore(): SkinStore {
  return {
    ownedSkinIds: [],
    equippedSkins: {},
  };
}

export function loadSkinStore(): SkinStore {
  if (typeof window === 'undefined') {
    return createDefaultSkinStore();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSkinStore();
    const parsed = JSON.parse(raw) as Partial<SkinStore>;
    const ownedSkinIds = Array.isArray(parsed.ownedSkinIds)
      ? parsed.ownedSkinIds.filter((id): id is string => typeof id === 'string')
      : [];
    const equippedSkins = sanitizeEquippedSkins(
      parsed.equippedSkins,
      ownedSkinIds
    );
    return { ownedSkinIds, equippedSkins };
  } catch {
    return createDefaultSkinStore();
  }
}

export function saveSkinStore(store: SkinStore): void {
  if (typeof window === 'undefined') return;
  try {
    const ownedSkinIds = Array.isArray(store.ownedSkinIds)
      ? store.ownedSkinIds.filter((id): id is string => typeof id === 'string')
      : [];
    const equippedSkins = sanitizeEquippedSkins(store.equippedSkins, ownedSkinIds);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ownedSkinIds, equippedSkins })
    );
  } catch {
    // ignore storage quota/privacy failures
  }
}
