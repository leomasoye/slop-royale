const STORAGE_KEY = 'slop_royale_3d_mode_v2';
const QUALITY_STORAGE_KEY = 'slop_royale_graphics_quality_v1';

export type GraphicsQualityMode = 'auto' | 'high' | 'low';
export type EffectiveGraphicsQuality = 'high' | 'low';

export interface GraphicsProfile {
  mode: GraphicsQualityMode;
  effective: EffectiveGraphicsQuality;
  isMobile: boolean;
  isFirefox: boolean;
  maxResolution: number;
  antialias: boolean;
  maxAnisotropy: number;
  particleBudgetScale: number;
  ambientMoteScale: number;
  reduceBlur: boolean;
}

type Listener = (enabled: boolean) => void;
const listeners = new Set<Listener>();

type QualityListener = (mode: GraphicsQualityMode) => void;
const qualityListeners = new Set<QualityListener>();

function readStoredValue(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === '1' || raw === 'true') return true;
    return false;
  } catch {
    return false;
  }
}

function readStoredQuality(): GraphicsQualityMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'high' || raw === 'low' || raw === 'auto') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

let cachedEnabled: boolean | null = null;
let cachedQuality: GraphicsQualityMode | null = null;

export function is3DModeEnabled(): boolean {
  if (cachedEnabled === null) {
    cachedEnabled = readStoredValue();
  }
  return cachedEnabled;
}

export function set3DModeEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  cachedEnabled = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore storage quota/privacy failures
    }
  }
  for (const listener of listeners) {
    listener(next);
  }
}

export function toggle3DMode(): boolean {
  const next = !is3DModeEnabled();
  set3DModeEnabled(next);
  return next;
}

export function subscribe3DMode(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGraphicsQuality(): GraphicsQualityMode {
  if (cachedQuality === null) {
    cachedQuality = readStoredQuality();
  }
  return cachedQuality;
}

export function setGraphicsQuality(mode: GraphicsQualityMode): void {
  cachedQuality = mode;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUALITY_STORAGE_KEY, mode);
    } catch {
      // ignore storage quota/privacy failures
    }
  }
  applyGraphicsQualityAttribute();
  for (const listener of qualityListeners) {
    listener(mode);
  }
}

export function subscribeGraphicsQuality(listener: QualityListener): () => void {
  qualityListeners.add(listener);
  return () => {
    qualityListeners.delete(listener);
  };
}

export function resolveGraphicsProfile(
  mode: GraphicsQualityMode = getGraphicsQuality()
): GraphicsProfile {
  const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  const ua = isBrowser ? navigator.userAgent : '';
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMobile =
    isBrowser &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false));
  const dpr = isBrowser ? window.devicePixelRatio || 1 : 1;
  const cores = isBrowser ? navigator.hardwareConcurrency ?? 8 : 8;
  const mem = isBrowser
    ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8)
    : 8;

  // Détection conservatrice des appareils plus anciens / WebGL Firefox Android
  const autoLow =
    isMobile &&
    ((isAndroid && isFirefox) ||
      mem <= 4 ||
      cores <= 4 ||
      (isAndroid && dpr >= 2.75 && Math.min(window.screen?.width ?? 400, window.screen?.height ?? 800) <= 380));

  const effective: EffectiveGraphicsQuality =
    mode === 'low' ? 'low' : mode === 'high' ? 'high' : autoLow ? 'low' : 'high';

  if (effective === 'low') {
    return {
      mode,
      effective,
      isMobile,
      isFirefox,
      maxResolution: isMobile ? 1.5 : 1.75,
      antialias: false,
      maxAnisotropy: 1,
      particleBudgetScale: 0.55,
      ambientMoteScale: 0.45,
      reduceBlur: true,
    };
  }

  // En qualité Haute : on plafonne quand même à 2x sur mobile (imperceptible vs 3x mais 2.25x moins de pixels GPU)
  const maxResolution = isMobile ? 2 : 2;
  const effectiveRes = Math.min(dpr, maxResolution);
  return {
    mode,
    effective,
    isMobile,
    isFirefox,
    maxResolution,
    antialias: !isMobile && effectiveRes < 2,
    maxAnisotropy: isMobile ? 2 : 4,
    particleBudgetScale: 1,
    ambientMoteScale: 1,
    reduceBlur: false,
  };
}

export function applyGraphicsQualityAttribute(): void {
  if (typeof document === 'undefined') return;
  const profile = resolveGraphicsProfile();
  document.documentElement.dataset.perf = profile.effective;
}
