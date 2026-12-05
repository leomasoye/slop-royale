import { beforeEach, describe, expect, it } from 'vitest';
import {
  PVE_STAGES,
  createInitialGameState,
  type AuthMeResponse,
  type QuestClaimResponse,
  type QuestsResponse,
} from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { finalizeMatch } from '../src/progression/service.js';
import { finalizePveStage } from '../src/pve/service.js';
import { handleQuestsRequest } from '../src/quests/routes.js';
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

describe('Quests routes, solo-report, PvE 100% milestone & idempotent claims', () => {
  let db: InMemoryD1;
  let env: Env;
  let player: { userId: string; token: string };

  beforeEach(async () => {
    resetHttpRateLimitsForTests();
    db = new InMemoryD1();
    env = {
      ASSETS: {} as Fetcher,
      GAME_ROOM: {} as DurableObjectNamespace,
      MATCHMAKER: {} as DurableObjectNamespace,
      DB: db as unknown as D1Database,
    };
    player = await createGuestUser(env);
  });

  it('lists daily & milestone quests and blocks claiming incomplete quests', async () => {
    const res = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as QuestsResponse;
    expect(body.quests).toHaveLength(10);
    expect(body.claimableCount).toBe(0);

    const claimIncomplete = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/daily_play_3_matches/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(claimIncomplete?.status).toBe(400);
  });

  it('tracks solo-report difficulty gating (Écuyer vs Chevalier) and prevents double-claim', async () => {
    // Unauthenticated -> 401
    const unauth = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/solo-report', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ difficulty: 'normal', outcome: 'victory', durationSec: 45 }),
      }),
      env
    );
    expect(unauth?.status).toBe(401);

    // Too short duration -> 400
    const tooShort = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/solo-report', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ difficulty: 'normal', outcome: 'victory', durationSec: 3 }),
      }),
      env
    );
    expect(tooShort?.status).toBe(400);

    // Win vs chill (Écuyer) should NOT complete daily_win_vs_knight_plus, but increments daily_play_3_matches & daily_win_2_matches
    const chillWin = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/solo-report', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ difficulty: 'chill', outcome: 'victory', durationSec: 60 }),
      }),
      env
    );
    expect(chillWin?.status).toBe(200);
    const chillBody = (await chillWin!.json()) as QuestsResponse;
    expect(
      chillBody.quests.find((q) => q.id === 'daily_win_vs_knight_plus')?.completed
    ).toBe(false);
    expect(
      chillBody.quests.find((q) => q.id === 'daily_play_3_matches')?.progress
    ).toBe(1);

    // Win vs normal (Chevalier) completes daily_win_vs_knight_plus and daily_win_2_matches
    const knightWin = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/solo-report', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ difficulty: 'normal', outcome: 'victory', durationSec: 75 }),
      }),
      env
    );
    expect(knightWin?.status).toBe(200);
    const knightBody = (await knightWin!.json()) as QuestsResponse;
    expect(
      knightBody.quests.find((q) => q.id === 'daily_win_vs_knight_plus')?.completed
    ).toBe(true);
    expect(
      knightBody.quests.find((q) => q.id === 'daily_win_2_matches')?.completed
    ).toBe(true);
    expect(knightBody.claimableCount).toBe(2);

    // Claim daily_win_vs_knight_plus -> grants 120 gold, 30 xp, wooden chest
    const claimRes = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/daily_win_vs_knight_plus/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(claimRes?.status).toBe(200);
    const claimBody = (await claimRes!.json()) as QuestClaimResponse;
    expect(claimBody.reward.royalGold).toBe(120);
    expect(claimBody.grantedChest?.tier).toBe('wooden');
    expect(claimBody.quests.claimableCount).toBe(1);

    // Double claim -> 409
    const dupClaim = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/daily_win_vs_knight_plus/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(dupClaim?.status).toBe(409);
  });

  it('completes milestone_goblin_glade_100 at 15/15 PvE stars and grants obsidian chest + 20 crystals + 600 gold', async () => {
    for (let i = 0; i < PVE_STAGES.length; i++) {
      const stage = PVE_STAGES[i]!;
      const state = createInitialGameState(undefined, { arenaId: 'goblin_glade' });
      state.winner = 0;
      state.towers[0]!.hp = state.towers[0]!.maxHp;
      state.timeRemaining = stage.timeLimitSec;
      state.elapsed = 40;
      await finalizePveStage(db as unknown as D1Database, {
        roomCode: `PVE00${i + 1}`,
        matchSeq: 1,
        userId: player.userId,
        stageId: stage.id,
        winner: 0,
        finishedState: state,
      });
    }

    const listRes = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    const listBody = (await listRes!.json()) as QuestsResponse;
    const gladeQuest = listBody.quests.find(
      (q) => q.id === 'milestone_goblin_glade_100'
    );
    expect(gladeQuest?.progress).toBe(15);
    expect(gladeQuest?.completed).toBe(true);
    expect(
      listBody.quests.find((q) => q.id === 'milestone_defeat_goblin_king')?.completed
    ).toBe(true);
    expect(
      listBody.quests.find((q) => q.id === 'daily_pve_or_online')?.completed
    ).toBe(true);

    const goldBefore = db.users.get(player.userId)!.royal_gold;
    const crystalsBefore = db.users.get(player.userId)!.transcendent_crystals;

    const claimRes = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/milestone_goblin_glade_100/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(claimRes?.status).toBe(200);
    const claimBody = (await claimRes!.json()) as QuestClaimResponse;
    expect(claimBody.grantedChest?.tier).toBe('obsidian');
    expect(db.users.get(player.userId)!.royal_gold).toBe(goldBefore + 600);
    expect(db.users.get(player.userId)!.transcendent_crystals).toBe(
      crystalsBefore + 20
    );
  });

  it('auto-increments daily quests from finalizeMatch in quick/ranked modes', async () => {
    const opponent = await createGuestUser(env);
    await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'QST999',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'royal_courtyard',
      p0UserId: player.userId,
      p1UserId: opponent.userId,
      winner: 0,
      durationSec: 95,
    });

    const res = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    const body = (await res!.json()) as QuestsResponse;
    expect(
      body.quests.find((q) => q.id === 'daily_play_3_matches')?.progress
    ).toBe(1);
    expect(
      body.quests.find((q) => q.id === 'daily_win_2_matches')?.progress
    ).toBe(1);
    expect(
      body.quests.find((q) => q.id === 'daily_pve_or_online')?.completed
    ).toBe(true);
  });
});
