export function resolveApiBase(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) {
    try {
      const parsed = new URL(configured);
      const httpProto = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      return `${httpProto}//${parsed.host}`;
    } catch {
      // fall back to same-origin
    }
  }
  return '';
}

export function resolveWsBase(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured) {
    try {
      const parsed = new URL(configured);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // fall back to same-origin
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}
