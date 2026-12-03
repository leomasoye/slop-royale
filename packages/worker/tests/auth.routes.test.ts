import { beforeEach, describe, expect, it } from 'vitest';
import { STARTER_CARD_IDS, type AuthMeResponse } from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { sha256Hex } from '../src/auth/crypto.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { resetHttpRateLimitsForTests } from '../src/security.js';
import { InMemoryD1 } from './helpers/inMemoryD1.js';

function extractCookieToken(res: Response): string | null {
  const setCookie = res.headers.get('Set-Cookie');
  if (!setCookie) return null;
  const match = new RegExp(`${SESSION_COOKIE_NAME}=([a-f0-9]+)`).exec(setCookie);
  return match?.[1] ?? null;
}

describe('auth & profile routes', () => {
  let db: InMemoryD1;
  let env: Env;

  beforeEach(() => {
    resetHttpRateLimitsForTests();
    db = new InMemoryD1();
    env = {
      ASSETS: {} as Fetcher,
      GAME_ROOM: {} as DurableObjectNamespace,
      MATCHMAKER: {} as DurableObjectNamespace,
      DB: db as unknown as D1Database,
    };
  });

  it('supports guest creation, SHA-256 session storage, profile & deck sync, bind, logout, and login restore', async () => {
    // 1. Unauthenticated /api/auth/me
    const me0 = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/me'),
      env
    );
    expect(me0?.status).toBe(200);
    expect((await me0!.json()) as AuthMeResponse).toEqual({ authenticated: false });

    // 2. Rejects mutating request without valid Origin
    const badOrigin = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/guest', {
        method: 'POST',
        headers: { Origin: 'https://evil.site' },
        body: '{}',
      }),
      env
    );
    expect(badOrigin?.status).toBe(403);

    // 3. Create guest & import localStorage decks
    const importedDecks = [
      ['drogon', 'saasha', 'antonn', 'elza'],
      ['tagi', 'leoy', 'aleix', 'viktor'],
      ['al', 'lantoin', 'yso', 'tagi'],
    ];
    const guestRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/guest', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decks: importedDecks, activeDeckIndex: 1 }),
      }),
      env
    );
    expect(guestRes?.status).toBe(201);
    expect(guestRes?.headers.get('Cache-Control')).toBe('no-store, private');
    const guestCookieHeader = guestRes?.headers.get('Set-Cookie') ?? '';
    expect(guestCookieHeader).toContain('HttpOnly');
    expect(guestCookieHeader).toContain('Secure');
    expect(guestCookieHeader).toContain('SameSite=Lax');

    const guestToken = extractCookieToken(guestRes!);
    expect(guestToken).toBeTruthy();

    // Verify raw token is NOT in DB, only SHA-256 hash
    expect(db.sessions.has(guestToken!)).toBe(false);
    const guestHash = await sha256Hex(guestToken!);
    expect(db.sessions.has(guestHash)).toBe(true);

    const guestBody = (await guestRes!.json()) as AuthMeResponse;
    expect(guestBody.authenticated).toBe(true);
    expect(guestBody.profile?.isGuest).toBe(true);
    // Unowned cards in imported decks are sanitized to owned starter cards
    expect(guestBody.profile?.cards.map((c) => c.cardId).sort()).toEqual(
      [...STARTER_CARD_IDS].sort()
    );
    expect(guestBody.profile?.unopenedChests).toHaveLength(1);
    expect(guestBody.profile?.unopenedChests[0]?.source).toBe('welcome_gift');
    expect(guestBody.profile?.decks[1]).toEqual(['tagi', 'leoy', 'aleix', 'viktor']);
    expect(guestBody.profile?.activeDeckIndex).toBe(1);
    const originalUserId = guestBody.profile!.id;

    // 4. Update display name & avatar
    const patchRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/profile', {
        method: 'PATCH',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${guestToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ displayName: 'Sire Léoy', avatarId: 'saasha' }),
      }),
      env
    );
    expect(patchRes?.status).toBe(200);
    const patchBody = (await patchRes!.json()) as AuthMeResponse;
    expect(patchBody.profile?.displayName).toBe('Sire Léoy');
    expect(patchBody.profile?.avatarId).toBe('saasha');

    // 5a. Rejects saving unowned cards in PUT /api/profile/decks
    const rejectedDecksRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/profile/decks', {
        method: 'PUT',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${guestToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          decks: [
            ['tagi', 'drogon', 'saasha', 'elza'],
            ['leoy', 'aleix', 'viktor', 'tagi'],
            ['tagi', 'leoy', 'aleix', 'viktor'],
          ],
          activeIndex: 0,
        }),
      }),
      env
    );
    expect(rejectedDecksRes?.status).toBe(400);

    // 5b. Update decks & active slot with owned cards
    const updatedDecks = [
      ['leoy', 'tagi', 'viktor', 'aleix'],
      ['viktor', 'aleix', 'leoy', 'tagi'],
      ['aleix', 'viktor', 'tagi', 'leoy'],
    ];
    const decksRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/profile/decks', {
        method: 'PUT',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${guestToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decks: updatedDecks, activeIndex: 2 }),
      }),
      env
    );
    expect(decksRes?.status).toBe(200);

    // 6. Bind guest account (preserves userId, rotates session, grants Silver Chest)
    const bindRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/bind', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${guestToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: 'SireLeoy',
          email: 'Leoy@SlopRoyale.GG',
          password: 'RoyalPassword123',
        }),
      }),
      env
    );
    expect(bindRes?.status).toBe(200);
    const bindBody = (await bindRes!.json()) as AuthMeResponse;
    expect(bindBody.profile?.id).toBe(originalUserId);
    expect(bindBody.profile?.isGuest).toBe(false);
    expect(bindBody.profile?.username).toBe('SireLeoy');
    expect(bindBody.profile?.unopenedChests.some((c) => c.tier === 'silver')).toBe(true);
    expect(db.sessions.has(guestHash)).toBe(false);

    const boundToken = extractCookieToken(bindRes!);
    expect(boundToken).toBeTruthy();

    // 7. Logout revokes session
    const logoutRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/logout', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${boundToken}`,
        },
      }),
      env
    );
    expect(logoutRes?.status).toBe(200);
    expect(db.sessions.size).toBe(0);

    // 8. Wrong password fails with 401
    const badLogin = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/login', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: 'sireleoy', password: 'wrong' }),
      }),
      env
    );
    expect(badLogin?.status).toBe(401);

    // 9. Login by email restores exact profile & decks
    const loginRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/login', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: 'leoy@sloproyale.gg',
          password: 'RoyalPassword123',
        }),
      }),
      env
    );
    expect(loginRes?.status).toBe(200);
    const loginBody = (await loginRes!.json()) as AuthMeResponse;
    expect(loginBody.profile?.id).toBe(originalUserId);
    expect(loginBody.profile?.displayName).toBe('Sire Léoy');
    expect(loginBody.profile?.avatarId).toBe('saasha');
    expect(loginBody.profile?.decks).toEqual(updatedDecks);
    expect(loginBody.profile?.activeDeckIndex).toBe(2);
  });

  it('enforces IP rate limit on /api/auth/login', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await handleAuthOrProfileRequest(
        new Request('https://sloproyale.gg/api/auth/login', {
          method: 'POST',
          headers: {
            Origin: 'https://sloproyale.gg',
            'CF-Connecting-IP': '203.0.113.42',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ identifier: 'nobody', password: 'badpassword' }),
        }),
        env
      );
      expect(res?.status).toBe(401);
    }

    const throttled = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/auth/login', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'CF-Connecting-IP': '203.0.113.42',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: 'nobody', password: 'badpassword' }),
      }),
      env
    );
    expect(throttled?.status).toBe(429);
  });
});
