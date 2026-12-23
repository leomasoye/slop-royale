const STORAGE_KEY = 'slop_royale_3d_mode_v1';

type Listener = (enabled: boolean) => void;
const listeners = new Set<Listener>();

function readStoredValue(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
    return true;
  } catch {
    return true;
  }
}

let cachedEnabled: boolean | null = null;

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
