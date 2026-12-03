import { describe, expect, it } from 'vitest';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  getSessionTokenFromRequest,
  parseCookies,
  SESSION_COOKIE_NAME,
} from '../src/auth/cookies.js';
import type { Env } from '../src/env.js';
import { isAllowedOrigin, isValidMutationOrigin } from '../src/security.js';

function makeEnv(allowedOrigins?: string): Env {
  return {
    ASSETS: {} as Fetcher,
    GAME_ROOM: {} as DurableObjectNamespace,
    MATCHMAKER: {} as DurableObjectNamespace,
    DB: {} as D1Database,
    ALLOWED_ORIGINS: allowedOrigins,
  };
}

describe('auth cookies and origin security', () => {
  it('builds HttpOnly Secure SameSite=Lax cookies on HTTPS and omits Secure on HTTP', () => {
    const token = 'a'.repeat(64);
    const httpsCookie = buildSessionCookie(token, true);
    expect(httpsCookie).toContain(`${SESSION_COOKIE_NAME}=${token}`);
    expect(httpsCookie).toContain('HttpOnly');
    expect(httpsCookie).toContain('Secure');
    expect(httpsCookie).toContain('SameSite=Lax');
    expect(httpsCookie).toContain('Path=/');

    const httpCookie = buildSessionCookie(token, false);
    expect(httpCookie).toContain('HttpOnly');
    expect(httpCookie).not.toContain('Secure');

    const cleared = buildClearSessionCookie(true);
    expect(cleared).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cleared).toContain('Max-Age=0');
  });

  it('parses cookies and rejects non-hex session tokens', () => {
    const validToken = '0123456789abcdef'.repeat(4);
    const reqValid = new Request('https://sloproyale.gg/api/auth/me', {
      headers: { Cookie: `foo=bar; ${SESSION_COOKIE_NAME}=${validToken}` },
    });
    expect(getSessionTokenFromRequest(reqValid)).toBe(validToken);

    const reqInvalid = new Request('https://sloproyale.gg/api/auth/me', {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=not-a-valid-hex-token!` },
    });
    expect(getSessionTokenFromRequest(reqInvalid)).toBeNull();
    expect(parseCookies('a=1; b=hello%20world')).toEqual({
      a: '1',
      b: 'hello world',
    });
  });

  it('rejects missing or cross-site Origin on mutating requests', () => {
    const env = makeEnv('https://play.sloproyale.gg');

    const noOrigin = new Request('https://sloproyale.gg/api/auth/login', {
      method: 'POST',
    });
    expect(isValidMutationOrigin(noOrigin, env)).toBe(false);

    const evilOrigin = new Request('https://sloproyale.gg/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    });
    expect(isValidMutationOrigin(evilOrigin, env)).toBe(false);

    const localhostToProd = new Request('https://sloproyale.gg/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(isValidMutationOrigin(localhostToProd, env)).toBe(false);

    const sameOrigin = new Request('https://sloproyale.gg/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://sloproyale.gg' },
    });
    expect(isValidMutationOrigin(sameOrigin, env)).toBe(true);

    const allowedExtra = new Request('https://sloproyale.gg/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://play.sloproyale.gg' },
    });
    expect(isValidMutationOrigin(allowedExtra, env)).toBe(true);

    const localDev = new Request('http://127.0.0.1:3001/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(isAllowedOrigin(localDev, env, false)).toBe(true);
    expect(isValidMutationOrigin(localDev, env)).toBe(true);
  });
});
