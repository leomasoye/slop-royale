import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthMeResponse } from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { sha256Hex } from '../src/auth/crypto.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { resetHttpRateLimitsForTests } from '../src/security.js';

interface UserRow {
  id: string;
  display_name: string;
  avatar_id: string;
  is_guest: number;
  trophies: number;
  best_trophies: number;
  league_id: string;
  xp: number;
  level: number;
  royal_gold: number;
  transcendent_crystals: number;
  created_at: number;
  updated_at: number;
}

interface CredRow {
  user_id: string;
  username_lower: string;
  username_raw: string | null;
  email_lower: string | null;
  email_raw: string | null;
  password_hash: string;
  password_salt: string;
  updated_at: number;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  created_at: number;
  last_seen_at: number;
}

interface DeckRow {
  user_id: string;
  slot_index: number;
  cards_json: string;
  is_active: number;
  updated_at: number;
}

class InMemoryD1 {
  users = new Map<string, UserRow>();
  credentials = new Map<string, CredRow>();
  sessions = new Map<string, SessionRow>();
  decks = new Map<string, DeckRow>();

  prepare(sql: string): D1PreparedStatement {
    const db = this;
    let params: unknown[] = [];

    const stmt = {
      bind(...args: unknown[]) {
        params = args;
        return stmt;
      },
      async first<T = unknown>(): Promise<T | null> {
        const res = await db.execute(sql, params);
        return (res.results[0] as T | undefined) ?? null;
      },
      async all<T = unknown>(): Promise<D1Result<T>> {
        const res = await db.execute(sql, params);
        return {
          results: res.results as T[],
          success: true,
          meta: {} as D1Result['meta'],
        };
      },
      async run(): Promise<D1Result> {
        await db.execute(sql, params);
        return {
          results: [],
          success: true,
          meta: {} as D1Result['meta'],
        };
      },
      async raw<T = unknown[]>(): Promise<T[]> {
        return [];
      },
      __sql: sql,
      __getParams: () => params,
    };

    return stmt as unknown as D1PreparedStatement;
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    const out: D1Result<T>[] = [];
    for (const st of statements) {
      const internal = st as unknown as {
        __sql: string;
        __getParams: () => unknown[];
      };
      const res = await this.execute(internal.__sql, internal.__getParams());
      out.push({
        results: res.results as T[],
        success: true,
        meta: {} as D1Result['meta'],
      });
    }
    return out;
  }

  private async execute(
    rawSql: string,
    params: unknown[]
  ): Promise<{ results: unknown[] }> {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql.startsWith('SELECT u.id, u.display_name')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      if (!u) return { results: [] };
      const c = this.credentials.get(userId);
      return {
        results: [
          {
            ...u,
            username_raw: c?.username_raw ?? null,
            username_lower: c?.username_lower ?? null,
            email_raw: c?.email_raw ?? null,
            email_lower: c?.email_lower ?? null,
          },
        ],
      };
    }

    if (sql.startsWith('SELECT slot_index, cards_json, is_active FROM player_decks')) {
      const userId = params[0] as string;
      const rows = Array.from(this.decks.values())
        .filter((d) => d.user_id === userId)
        .sort((a, b) => a.slot_index - b.slot_index);
      return { results: rows };
    }

    if (sql.startsWith('SELECT token_hash, user_id, expires_at, last_seen_at FROM sessions')) {
      const tokenHash = params[0] as string;
      const s = this.sessions.get(tokenHash);
      return { results: s ? [s] : [] };
    }

    if (sql.startsWith('UPDATE sessions SET last_seen_at = ?')) {
      const [lastSeenAt, tokenHash] = params as [number, string];
      const s = this.sessions.get(tokenHash);
      if (s) s.last_seen_at = lastSeenAt;
      return { results: [] };
    }

    if (sql.startsWith('DELETE FROM sessions WHERE token_hash = ?')) {
      const tokenHash = params[0] as string;
      this.sessions.delete(tokenHash);
      return { results: [] };
    }

    if (sql.startsWith('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')) {
      const [userId, now] = params as [string, number];
      for (const [k, s] of this.sessions) {
        if (s.user_id === userId && s.expires_at <= now) {
          this.sessions.delete(k);
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO sessions')) {
      const [token_hash, user_id, expires_at, created_at, last_seen_at] = params as [
        string,
        string,
        number,
        number,
        number,
      ];
      this.sessions.set(token_hash, {
        token_hash,
        user_id,
        expires_at,
        created_at,
        last_seen_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO users')) {
      const [id, display_name, avatar_id, created_at, updated_at] = params as [
        string,
        string,
        string,
        number,
        number,
      ];
      const is_guest = sql.includes(', 0, 0, 0,') ? 0 : 1;
      this.users.set(id, {
        id,
        display_name,
        avatar_id,
        is_guest,
        trophies: 0,
        best_trophies: 0,
        league_id: 'wooden',
        xp: 0,
        level: 1,
        royal_gold: 0,
        transcendent_crystals: 0,
        created_at,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_decks') && sql.includes('ON CONFLICT')) {
      const [user_id, slot_index, cards_json, is_active, updated_at] = params as [
        string,
        number,
        string,
        number,
        number,
      ];
      this.decks.set(`${user_id}:${slot_index}`, {
        user_id,
        slot_index,
        cards_json,
        is_active,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_decks')) {
      const [user_id, slot_index, cards_json, is_active, updated_at] = params as [
        string,
        number,
        string,
        number,
        number,
      ];
      this.decks.set(`${user_id}:${slot_index}`, {
        user_id,
        slot_index,
        cards_json,
        is_active,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id FROM auth_credentials WHERE username_lower = ?')) {
      const usernameLower = params[0] as string;
      for (const c of this.credentials.values()) {
        if (c.username_lower === usernameLower) {
          return { results: [{ user_id: c.user_id }] };
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id FROM auth_credentials WHERE email_lower = ?')) {
      const emailLower = params[0] as string;
      for (const c of this.credentials.values()) {
        if (c.email_lower === emailLower) {
          return { results: [{ user_id: c.user_id }] };
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO auth_credentials')) {
      const [
        user_id,
        username_lower,
        username_raw,
        email_lower,
        email_raw,
        password_hash,
        password_salt,
        updated_at,
      ] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        string,
        string,
        number,
      ];
      for (const c of this.credentials.values()) {
        if (c.username_lower === username_lower) {
          throw new Error('UNIQUE constraint failed: auth_credentials.username_lower');
        }
        if (email_lower && c.email_lower === email_lower) {
          throw new Error('UNIQUE constraint failed: auth_credentials.email_lower');
        }
      }
      this.credentials.set(user_id, {
        user_id,
        username_lower,
        username_raw,
        email_lower,
        email_raw,
        password_hash,
        password_salt,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET is_guest = 0, display_name = ?, updated_at = ?')) {
      const [display_name, updated_at, id] = params as [string, number, string];
      const u = this.users.get(id);
      if (u) {
        u.is_guest = 0;
        u.display_name = display_name;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET display_name = ?, avatar_id = ?, updated_at = ?')) {
      const [display_name, avatar_id, updated_at, id] = params as [
        string,
        string,
        number,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.display_name = display_name;
        u.avatar_id = avatar_id;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET updated_at = ?')) {
      const [updated_at, id] = params as [number, string];
      const u = this.users.get(id);
      if (u) u.updated_at = updated_at;
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, password_hash, password_salt FROM auth_credentials')) {
      const [usernameLower, emailLower] = params as [string, string];
      for (const c of this.credentials.values()) {
        if (c.username_lower === usernameLower || c.email_lower === emailLower) {
          return { results: [c] };
        }
      }
      return { results: [] };
    }

    throw new Error(`Unhandled SQL in test mock: ${sql}`);
  }
}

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
    expect(guestBody.profile?.decks).toEqual(importedDecks);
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

    // 5. Update decks & active slot
    const updatedDecks = [
      ['tagi', 'drogon', 'saasha', 'elza'],
      ['leoy', 'aleix', 'viktor', 'al'],
      ['antonn', 'lantoin', 'yso', 'tagi'],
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

    // 6. Bind guest account (preserves userId & rotates session)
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
