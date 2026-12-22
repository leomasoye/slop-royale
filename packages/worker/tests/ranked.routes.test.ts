import { beforeEach, describe, expect, it } from 'vitest';
import {
  QUICK_DAILY_REWARD_CAP,
  type AuthMeResponse,
  type LeaderboardResponse,
  type MatchHistoryResponse,
} from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { finalizeMatch } from '../src/progression/service.js';
import { handleRankedRequest } from '../src/ranked/routes.js';
import { getPlayerRankedQueueInfo } from '../src/ranked/service.js';
import { resetHttpRateLimitsForTests } from '../src/security.js';
import { InMemoryD1 } from './helpers/inMemoryD1.js';

function extractCookieToken(res: Response): string | null {
  const setCookie = res.headers.get('Set-Cookie');
  if (!setCookie) return null;
  const match = new RegExp(`${SESSION_COOKIE_NAME}=([a-f0-9]+)`).exec(setCookie);
  return match?.[1] ?? null;
}

async function createGuestUser(env: Env): Promise<{ userId: string; token: string }> {
  const res = await handleAuthOrProfileRequest(
    new Request('https://sloproyale.gg/api/auth/guest', {
      method: 'POST',
      headers: {
        Origin: 'https://sloproyale.gg',
        'Content-Type': 'application/json',
      },
      body: '{}',
    }),
    env
  );
  expect(res?.status).toBe(201);
  const token = extractCookieToken(res!)!;
  const body = (await res!.json()) as AuthMeResponse;
  return { userId: body.profile!.id, token };
}

describe('ranked finalization, leaderboard & match history', () => {
  let db: InMemoryD1;
  let env: Env;
  let p0: { userId: string; token: string };
  let p1: { userId: string; token: string };

  beforeEach(async () => {
    resetHttpRateLimitsForTests();
    db = new InMemoryD1();
    env = {
      ASSETS: {} as Fetcher,
      GAME_ROOM: {} as DurableObjectNamespace,
      MATCHMAKER: {} as DurableObjectNamespace,
      DB: db as unknown as D1Database,
    };
    p0 = await createGuestUser(env);
    p1 = await createGuestUser(env);
  });

  it('finalizes ranked matches idempotently, grants chests & promotion crystals', async () => {
    // Put p0 at 290 trophies so a win promotes to Bronze (300+) and grants 2 crystals
    db.users.get(p0.userId)!.trophies = 290;
    db.users.get(p0.userId)!.best_trophies = 290;
    db.users.get(p1.userId)!.trophies = 310;
    db.users.get(p1.userId)!.best_trophies = 310;

    const first = await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'RNK101',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'volcano_caldera',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 112,
      levelCapApplied: 4,
      now: 1_700_000_000_000,
    });

    expect(first.alreadyFinalized).toBe(false);
    expect(first.rewards[0]).not.toBeNull();
    expect(first.rewards[1]).not.toBeNull();

    const r0 = first.rewards[0]!;
    const r1 = first.rewards[1]!;

    expect(r0.outcome).toBe('victory');
    expect(r0.trophyDelta).toBeGreaterThanOrEqual(12);
    expect(r0.newTrophies).toBe(290 + r0.trophyDelta);
    expect(r0.promoted).toBe(true);
    expect(r0.newLeagueId).toBe('bronze');
    expect(r0.promotionCrystals).toBe(2);
    expect(r0.grantedChest?.source).toBe('ranked_victory');
    expect(r0.royalGold).toBe(35);
    expect(r0.xp).toBe(25);
    expect(r0.levelCapApplied).toBe(4);

    expect(r1.outcome).toBe('defeat');
    expect(r1.trophyDelta).toBeGreaterThanOrEqual(4);
    expect(r1.trophyDelta).toBeLessThanOrEqual(8);
    expect(r1.newTrophies).toBe(310 + r1.trophyDelta);
    expect(r1.grantedChest).toBeNull();
    expect(r1.royalGold).toBe(12);
    expect(r1.xp).toBe(10);

    expect(db.users.get(p0.userId)?.trophies).toBe(r0.newTrophies);
    expect(db.users.get(p0.userId)?.league_id).toBe('bronze');
    expect(db.users.get(p0.userId)?.transcendent_crystals).toBe(2);
    expect(db.matches.get('match:RNK101:1')).toBeDefined();

    // Replay with same roomCode + matchSeq must be a no-op
    const goldBefore = db.users.get(p0.userId)!.royal_gold;
    const trophiesBefore = db.users.get(p0.userId)!.trophies;
    const second = await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'RNK101',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'volcano_caldera',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 112,
      levelCapApplied: 4,
      now: 1_700_000_005_000,
    });
    expect(second.alreadyFinalized).toBe(true);
    expect(db.users.get(p0.userId)!.royal_gold).toBe(goldBefore);
    expect(db.users.get(p0.userId)!.trophies).toBe(trophiesBefore);
  });

  it('finalizes quick matches with daily cap and 0 trophy changes', async () => {
    db.users.get(p0.userId)!.trophies = 450;
    db.users.get(p0.userId)!.league_id = 'bronze';

    for (let i = 1; i <= QUICK_DAILY_REWARD_CAP + 1; i++) {
      const res = await finalizeMatch(db as unknown as D1Database, {
        roomCode: `QCK${i.toString().padStart(3, '0')}`,
        matchSeq: 1,
        mode: 'quick',
        arenaId: 'royal_courtyard',
        p0UserId: p0.userId,
        p1UserId: p1.userId,
        winner: 0,
        durationSec: 90,
        now: 1_700_000_000_000 + i * 1000,
      });
      const r0 = res.rewards[0]!;
      expect(r0.trophyDelta).toBe(0);
      expect(r0.newTrophies).toBe(450);
      expect(r0.grantedChest).toBeNull();
      if (i <= QUICK_DAILY_REWARD_CAP) {
        expect(r0.dailyCapReached).toBe(false);
        expect(r0.royalGold).toBe(15);
      } else {
        expect(r0.dailyCapReached).toBe(true);
        expect(r0.royalGold).toBe(0);
        expect(r0.xp).toBe(0);
      }
    }

    expect(db.users.get(p0.userId)!.trophies).toBe(450);
    expect(db.users.get(p0.userId)!.league_id).toBe('bronze');
  });

  it('does not record rewards or matches for private rooms', async () => {
    const res = await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'PRIV01',
      matchSeq: 1,
      mode: 'private',
      arenaId: 'royal_courtyard',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 60,
    });
    expect(res.rewards).toEqual([null, null]);
    expect(db.matches.size).toBe(0);
  });

  it('serves leaderboard ordered by trophies with exact viewer rank and excludes unsecured guest accounts', async () => {
    const guestOnly = await createGuestUser(env);
    db.users.get(guestOnly.userId)!.trophies = 2500;
    db.users.get(guestOnly.userId)!.league_id = 'obsidian';

    db.users.get(p0.userId)!.is_guest = 0;
    db.users.get(p0.userId)!.trophies = 650;
    db.users.get(p0.userId)!.league_id = 'iron';
    db.users.get(p1.userId)!.is_guest = 0;
    db.users.get(p1.userId)!.trophies = 1200;
    db.users.get(p1.userId)!.league_id = 'royal_gold';

    const res = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/leaderboard', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${p0.token}` },
      }),
      env
    );
    expect(res?.status).toBe(200);
    expect(res?.headers.get('Cache-Control')).toBe('no-store, private');
    const body = (await res!.json()) as LeaderboardResponse;
    expect(body.season.id).toBe('season-1');
    expect(body.totalPlayers).toBe(2);
    expect(body.entries).toHaveLength(2);
    expect(body.entries[0]?.userId).toBe(p1.userId);
    expect(body.entries[0]?.rank).toBe(1);
    expect(body.entries[1]?.userId).toBe(p0.userId);
    expect(body.entries[1]?.rank).toBe(2);
    expect(body.myRank).toBe(2);
    expect(body.myEntry?.userId).toBe(p0.userId);

    // Guest viewer is not ranked on the leaderboard
    const guestRes = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/leaderboard', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${guestOnly.token}` },
      }),
      env
    );
    expect(guestRes?.status).toBe(200);
    const guestBody = (await guestRes!.json()) as LeaderboardResponse;
    expect(guestBody.myRank).toBeNull();
    expect(guestBody.myEntry).toBeNull();
    expect(guestBody.entries.some((e) => e.userId === guestOnly.userId)).toBe(false);

    // Works unauthenticated too (myRank: null)
    const anonRes = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/leaderboard'),
      env
    );
    expect(anonRes?.status).toBe(200);
    const anonBody = (await anonRes!.json()) as LeaderboardResponse;
    expect(anonBody.myRank).toBeNull();
    expect(anonBody.entries.length).toBe(2);
  });

  it('requires auth for match history and returns relative outcomes', async () => {
    const unauth = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/matches/history'),
      env
    );
    expect(unauth?.status).toBe(401);

    db.users.get(p0.userId)!.trophies = 400;
    db.users.get(p1.userId)!.trophies = 400;

    await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'HIST01',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'frost_citadel',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 135,
      now: 1_700_000_000_000,
    });

    const histRes = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/matches/history', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${p1.token}` },
      }),
      env
    );
    expect(histRes?.status).toBe(200);
    const histBody = (await histRes!.json()) as MatchHistoryResponse;
    expect(histBody.matches).toHaveLength(1);
    expect(histBody.matches[0]?.outcome).toBe('defeat');
    expect(histBody.matches[0]?.arenaId).toBe('frost_citadel');
    expect(histBody.matches[0]?.opponent.userId).toBe(p0.userId);
    expect(histBody.matches[0]?.trophyDelta).toBeGreaterThanOrEqual(4);
  });

  it('auto-heals missing ranked tables and seeds season-1 on finalizeMatch & history', async () => {
    db.rankedTablesReady = false;
    db.seasons.clear();

    const finalized = await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'HEAL01',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'royal_courtyard',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 95,
      levelCapApplied: 3,
      now: 1_700_000_000_000,
    });

    expect(db.rankedTablesReady).toBe(true);
    expect(db.seasons.has('season-1')).toBe(true);
    expect(finalized.alreadyFinalized).toBe(false);
    expect(finalized.rewards[0]?.trophyDelta).toBeGreaterThanOrEqual(12);
    expect(finalized.rewards[1]?.trophyDelta).toBeGreaterThanOrEqual(4);
    expect(db.matches.get('match:HEAL01:1')).toBeDefined();

    // Also verify getMatchHistory auto-heals if matches table was missing
    db.rankedTablesReady = false;
    const histRes = await handleRankedRequest(
      new Request('https://sloproyale.gg/api/matches/history', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${p0.token}` },
      }),
      env
    );
    expect(histRes?.status).toBe(200);
    const histBody = (await histRes!.json()) as MatchHistoryResponse;
    expect(db.rankedTablesReady).toBe(true);
    expect(histBody.matches).toHaveLength(1);
    expect(histBody.matches[0]?.outcome).toBe('victory');
  });

  it('seeds active season before inserting match when seasons table is empty', async () => {
    db.rankedTablesReady = true;
    db.seasons.clear();

    const finalized = await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'SEED01',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'royal_courtyard',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 1,
      durationSec: 110,
      levelCapApplied: 3,
      now: 1_700_000_000_000,
    });

    expect(db.seasons.has('season-1')).toBe(true);
    expect(finalized.alreadyFinalized).toBe(false);
    expect(finalized.rewards[1]?.outcome).toBe('victory');
    expect(db.matches.get('match:SEED01:1')?.season_id).toBe('season-1');
  });

  it('returns lastOpponentId only when the previous ranked match is recent', async () => {
    const matchFinishedAt = 1_700_000_000_000;
    await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'TTL001',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'royal_courtyard',
      p0UserId: p0.userId,
      p1UserId: p1.userId,
      winner: 0,
      durationSec: 80,
      levelCapApplied: 3,
      now: matchFinishedAt,
    });

    const recent = await getPlayerRankedQueueInfo(
      db as unknown as D1Database,
      p0.userId,
      matchFinishedAt + 5 * 60 * 1000
    );
    expect(recent.lastOpponentId).toBe(p1.userId);

    const stale = await getPlayerRankedQueueInfo(
      db as unknown as D1Database,
      p0.userId,
      matchFinishedAt + 11 * 60 * 1000
    );
    expect(stale.lastOpponentId).toBeNull();
  });
});
