import type { Env } from './env.js';

export const MAX_WS_MESSAGE_BYTES = 4096;
export const WS_RATE_LIMIT_MAX = 35;
export const WS_RATE_LIMIT_WINDOW_MS = 1000;

export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; " +
  "script-src 'self'; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com; " +
  "img-src 'self' data: blob:; " +
  "connect-src 'self' ws: wss: https://fonts.googleapis.com https://fonts.gstatic.com; " +
  "worker-src 'self' blob:; " +
  "manifest-src 'self'; " +
  "frame-ancestors 'none'; " +
  "base-uri 'self'; " +
  "form-action 'self'; " +
  "object-src 'none'";

const LOCAL_DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function parseAllowedOrigins(env: Env): string[] {
  if (!env.ALLOWED_ORIGINS) return [];
  return env.ALLOWED_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAllowedOrigin(
  request: Request,
  env: Env,
  requireOriginForWs = false
): boolean {
  const origin = request.headers.get('Origin');
  const url = new URL(request.url);

  if (!origin) {
    if (requireOriginForWs && url.protocol === 'https:') {
      return false;
    }
    return true;
  }

  if (origin === url.origin) return true;
  if (url.protocol !== 'https:' && LOCAL_DEV_ORIGIN_RE.test(origin)) return true;

  const extra = parseAllowedOrigins(env);
  return extra.includes(origin);
}

/**
 * Verifies that a mutating HTTP request (POST/PUT/PATCH/DELETE) carries an
 * explicit, allowed Origin header to block CSRF attacks.
 */
export function isValidMutationOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  return isAllowedOrigin(request, env, false);
}

export function isSecureRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (url.protocol === 'https:') return true;
  return request.headers.get('X-Forwarded-Proto')?.toLowerCase() === 'https';
}

export function withCorsHeaders(
  request: Request,
  env: Env,
  headers: HeadersInit = {}
): Headers {
  const out = new Headers(headers);
  const origin = request.headers.get('Origin');
  if (origin && isAllowedOrigin(request, env, false)) {
    out.set('Access-Control-Allow-Origin', origin);
    out.set('Access-Control-Allow-Credentials', 'true');
    out.set('Vary', 'Origin');
  }
  out.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  out.set('Access-Control-Allow-Headers', 'Content-Type');
  return out;
}

export function applySecurityHeaders(headers: Headers, isHttps: boolean): void {
  headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()'
  );
  if (isHttps) {
    headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }
}

export function getClientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
}

const httpRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetHttpRateLimitsForTests(): void {
  httpRateBuckets.clear();
}

export function checkHttpRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  if (httpRateBuckets.size > 2000) {
    for (const [k, v] of httpRateBuckets) {
      if (v.resetAt <= now) {
        httpRateBuckets.delete(k);
      }
    }
  }

  const existing = httpRateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    httpRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  existing.count += 1;
  return true;
}

export class SocketRateLimiter {
  private buckets = new WeakMap<WebSocket, { count: number; resetAt: number }>();

  allow(
    ws: WebSocket,
    maxMessages = WS_RATE_LIMIT_MAX,
    windowMs = WS_RATE_LIMIT_WINDOW_MS
  ): boolean {
    const now = Date.now();
    const existing = this.buckets.get(ws);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(ws, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (existing.count >= maxMessages) {
      return false;
    }
    existing.count += 1;
    return true;
  }
}

const textEncoder = new TextEncoder();

export function getMessageByteLength(message: string | ArrayBuffer): number {
  if (typeof message === 'string') {
    return textEncoder.encode(message).byteLength;
  }
  return message.byteLength;
}
