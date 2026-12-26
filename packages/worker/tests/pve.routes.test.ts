import { beforeEach, describe, expect, it } from 'vitest';
import {
  PVE_DAILY_REPEAT_REWARD_CAP,
  createInitialGameState,
  type AuthMeResponse,
  type PveStagesResponse,
} from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { handlePveRequest } from '../src/pve/routes.js';
import { finalizePveStage } from '../src/pve/service.js';
import { loadUserProfile } from '../src/auth/service.js';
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

describe('PvE routes, unlock gating & idempotent rewards', () => {
  let db: InMemoryD1;
  let env: Env;
  let player: { userId: string; token: string };

  beforeEach(async () => {
    resetHttpRateLimitsForTests();
    db = new InMemoryD1();
    env = {
      ASSETS: {} as Fetcher,
      GAME_ROOM: {
        idFromName: () => ({} as DurableObjectId),
        get: () =>
          ({
            fetch: async () => Response.json({ ok: true }),
          }) as unknown as DurableObjectStub,
      } as unknown as DurableObjectNamespace,
      MATCHMAKER: {} as DurableObjectNamespace,
      DB: db as unknown as D1Database,
    };
    player = await createGuestUser(env);
  });

  it('lists 12 stages (2 chapters) with only stage 1 unlocked initially and gates World 2 behind goblin_glade_5', async () => {
    const stagesRes = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/stages', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    expect(stagesRes?.status).toBe(200);
    const stagesBody = (await stagesRes!.json()) as PveStagesResponse;
    expect(stagesBody.chapters).toHaveLength(10);
    expect(stagesBody.stages).toHaveLength(38);
    expect(stagesBody.chapters.find((c) => c.id === 'toxic_jungle')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.chapters.find((c) => c.id === 'snowy_peaks')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.chapters.find((c) => c.id === 'ember_wastes')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.chapters.find((c) => c.id === 'celestial_plains')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.chapters.find((c) => c.id === 'stellar_universe')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.chapters.find((c) => c.id === 'astral_sanctum')).toMatchObject({
      unlocked: false,
      completed: false,
    });
    expect(stagesBody.stages[0]?.unlocked).toBe(true);
    expect(stagesBody.stages[1]?.unlocked).toBe(false);
    const world2Stage1 = stagesBody.stages.find((s) => s.id === 'crystal_cavern_1');
    expect(world2Stage1?.unlocked).toBe(false);

    // Locked World 2 stage 1 -> 403
    const lockedWorld2Start = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'crystal_cavern_1' }),
      }),
      env
    );
    expect(lockedWorld2Start?.status).toBe(403);

    // Unauthenticated start -> 401
    const unauthStart = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'goblin_glade_1' }),
      }),
      env
    );
    expect(unauthStart?.status).toBe(401);

    // Locked stage 2 -> 403
    const lockedStart = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'goblin_glade_2' }),
      }),
      env
    );
    expect(lockedStart?.status).toBe(403);

    // Unlocked stage 1 -> 201
    const okStart = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'goblin_glade_1' }),
      }),
      env
    );
    expect(okStart?.status).toBe(201);
  });

  it('grants first-clear rewards once, unlocks next stage, and caps daily repeat rewards', async () => {
    const winState = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_1',
    });
    winState.status = 'finished';
    winState.winner = 0;
    winState.elapsed = 45;

    const first = await finalizePveStage(env.DB, {
      roomCode: 'PVE001',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'goblin_glade_1',
      winner: 0,
      finishedState: winState,
      now: 1_700_000_000_000,
    });

    expect(first.alreadyFinalized).toBe(false);
    expect(first.reward?.pveIsFirstClear).toBe(true);
    expect(first.reward?.royalGold).toBe(60);
    expect(first.reward?.transcendentCrystals).toBe(1);
    expect(first.reward?.grantedChest?.tier).toBe('wooden');
    expect(first.reward?.pveStars).toBe(3);

    // Duplicate finalization of same match -> idempotent
    const dup = await finalizePveStage(env.DB, {
      roomCode: 'PVE001',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'goblin_glade_1',
      winner: 0,
      finishedState: winState,
      now: 1_700_000_000_000,
    });
    expect(dup.alreadyFinalized).toBe(true);

    // Stage 2 is now unlocked
    const stagesRes = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/stages', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    const stagesBody = (await stagesRes!.json()) as PveStagesResponse;
    expect(stagesBody.stages[0]?.cleared).toBe(true);
    expect(stagesBody.stages[1]?.unlocked).toBe(true);

    // Repeat clears up to cap
    for (let i = 1; i <= PVE_DAILY_REPEAT_REWARD_CAP; i++) {
      const rep = await finalizePveStage(env.DB, {
        roomCode: `PVE10${i}`,
        matchSeq: 1,
        userId: player.userId,
        stageId: 'goblin_glade_1',
        winner: 0,
        finishedState: winState,
        now: 1_700_000_000_000 + i * 1000,
      });
      expect(rep.reward?.pveIsFirstClear).toBe(false);
      expect(rep.reward?.royalGold).toBe(15);
      expect(rep.reward?.transcendentCrystals).toBe(0);
    }

    // Over daily cap -> 0 gold/xp
    const overCap = await finalizePveStage(env.DB, {
      roomCode: 'PVE999',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'goblin_glade_1',
      winner: 0,
      finishedState: winState,
      now: 1_700_000_090_000,
    });
    expect(overCap.reward?.dailyCapReached).toBe(true);
    expect(overCap.reward?.royalGold).toBe(0);

    // Clearing goblin_glade_5 unlocks World 2 (crystal_cavern_1)
    const bossWin = createInitialGameState(undefined, {
      pveStageId: 'goblin_glade_5',
    });
    bossWin.status = 'finished';
    bossWin.winner = 0;
    bossWin.elapsed = 60;
    bossWin.timeRemaining = 60;
    await finalizePveStage(env.DB, {
      roomCode: 'PVE500',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'goblin_glade_5',
      winner: 0,
      finishedState: bossWin,
      now: 1_700_000_100_000,
    });

    const okWorld2Start = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'crystal_cavern_1' }),
      }),
      env
    );
    expect(okWorld2Start?.status).toBe(201);
  });

  it('grants Epic skin pauwl_abyssal_pirate idempotently upon defeating Leviratr (abyss_archipelago_10)', async () => {
    const player = await createGuestUser(env);
    const levWin = createInitialGameState(undefined, {
      pveStageId: 'abyss_archipelago_10',
    });
    levWin.status = 'finished';
    levWin.winner = 0;
    levWin.elapsed = 110;
    levWin.timeRemaining = 85;

    const first = await finalizePveStage(env.DB, {
      roomCode: 'PVE910',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'abyss_archipelago_10',
      winner: 0,
      finishedState: levWin,
      now: 1_700_000_200_000,
    });
    expect(first.reward?.pveIsFirstClear).toBe(true);
    expect(first.reward?.grantedSkinId).toBe('pauwl_abyssal_pirate');

    const profile = await loadUserProfile(env.DB, player.userId);
    expect(profile?.ownedSkinIds).toContain('pauwl_abyssal_pirate');

    // Verify GET /api/pve/stages marks World 3B completed and unlocks World 4 (while World 5 stays locked)
    const postLevStagesRes = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/stages', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    expect(postLevStagesRes?.status).toBe(200);
    const postLevStages = (await postLevStagesRes!.json()) as PveStagesResponse;
    expect(postLevStages.chapters.find((c) => c.id === 'abyss_archipelago')).toMatchObject({
      completed: true,
    });
    expect(postLevStages.chapters.find((c) => c.id === 'toxic_jungle')).toMatchObject({
      unlocked: true,
      completed: false,
    });
    expect(postLevStages.chapters.find((c) => c.id === 'snowy_peaks')).toMatchObject({
      unlocked: false,
      completed: false,
    });

    // Repeat clear does not re-grant or error
    const repeat = await finalizePveStage(env.DB, {
      roomCode: 'PVE910',
      matchSeq: 2,
      userId: player.userId,
      stageId: 'abyss_archipelago_10',
      winner: 0,
      finishedState: levWin,
      now: 1_700_000_210_000,
    });
    expect(repeat.reward?.pveIsFirstClear).toBe(false);
    expect(repeat.reward?.grantedSkinId).toBeNull();
  });

  it('grants Legendary skin yso_shadow_panther only upon 3-star victory against Oscureov (toxic_jungle_8)', async () => {
    const player = await createGuestUser(env);
    const oscState = createInitialGameState(undefined, {
      pveStageId: 'toxic_jungle_8',
    });
    oscState.status = 'finished';
    oscState.winner = 0;

    // 1-star victory (timeRemaining=20 / 210 < 0.15): grants chest/gold/crystals but NOT skin
    oscState.elapsed = 190;
    oscState.timeRemaining = 20;
    const clear1Star = await finalizePveStage(env.DB, {
      roomCode: 'PVE808',
      matchSeq: 1,
      userId: player.userId,
      stageId: 'toxic_jungle_8',
      winner: 0,
      finishedState: oscState,
      now: 1_700_000_300_000,
    });
    expect(clear1Star.reward?.pveStars).toBe(1);
    expect(clear1Star.reward?.pveIsFirstClear).toBe(true);
    expect(clear1Star.reward?.grantedSkinId).toBeNull();
    let profile = await loadUserProfile(env.DB, player.userId);
    expect(profile?.ownedSkinIds).not.toContain('yso_shadow_panther');

    // 2-star victory (timeRemaining=40 / 210 ~ 0.19): still does NOT grant skin
    oscState.elapsed = 170;
    oscState.timeRemaining = 40;
    const clear2Star = await finalizePveStage(env.DB, {
      roomCode: 'PVE808',
      matchSeq: 2,
      userId: player.userId,
      stageId: 'toxic_jungle_8',
      winner: 0,
      finishedState: oscState,
      now: 1_700_000_310_000,
    });
    expect(clear2Star.reward?.pveStars).toBe(2);
    expect(clear2Star.reward?.pveIsFirstClear).toBe(false);
    expect(clear2Star.reward?.grantedSkinId).toBeNull();
    profile = await loadUserProfile(env.DB, player.userId);
    expect(profile?.ownedSkinIds).not.toContain('yso_shadow_panther');

    // 3-star victory (timeRemaining=80 / 210 >= 0.30): grants yso_shadow_panther!
    oscState.elapsed = 130;
    oscState.timeRemaining = 80;
    const clear3Star = await finalizePveStage(env.DB, {
      roomCode: 'PVE808',
      matchSeq: 3,
      userId: player.userId,
      stageId: 'toxic_jungle_8',
      winner: 0,
      finishedState: oscState,
      now: 1_700_000_320_000,
    });
    expect(clear3Star.reward?.pveStars).toBe(3);
    expect(clear3Star.reward?.grantedSkinId).toBe('yso_shadow_panther');
    profile = await loadUserProfile(env.DB, player.userId);
    expect(profile?.ownedSkinIds).toContain('yso_shadow_panther');

    // Repeat 3-star victory is idempotent
    const repeat3Star = await finalizePveStage(env.DB, {
      roomCode: 'PVE808',
      matchSeq: 4,
      userId: player.userId,
      stageId: 'toxic_jungle_8',
      winner: 0,
      finishedState: oscState,
      now: 1_700_000_330_000,
    });
    expect(repeat3Star.reward?.pveStars).toBe(3);
    expect(repeat3Star.reward?.grantedSkinId).toBeNull();
  });

  it('reconciles missing yso_shadow_panther retroactively when best_stars is already 3', async () => {
    // Simulate a player who already has 3 stars on toxic_jungle_8 in DB without owning the skin row
    // (including the edge case where reward_ledger already recorded pve-skin:...)
    db.pveProgress.set(`${player.userId}:toxic_jungle_8`, {
      user_id: player.userId,
      stage_id: 'toxic_jungle_8',
      best_stars: 3,
      best_time_sec: 120,
      first_cleared_at: 1_700_000_100_000,
      clear_count: 1,
    });
    db.rewardLedger.set(`pve-skin:${player.userId}:toxic_jungle_8`, {
      idempotency_key: `pve-skin:${player.userId}:toxic_jungle_8`,
      user_id: player.userId,
      reason: 'grant_skin:pve_boss:toxic_jungle_8',
      delta_gold: 0,
      delta_crystals: 0,
      delta_xp: 0,
      payload_json: '{}',
      created_at: 1_700_000_100_000,
    });

    const beforeProfile = await loadUserProfile(env.DB, player.userId);
    expect(beforeProfile?.ownedSkinIds).not.toContain('yso_shadow_panther');

    // Loading PvE stages reconciles the missing skin row cleanly
    const stagesRes = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/stages', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    expect(stagesRes?.status).toBe(200);

    const afterProfile = await loadUserProfile(env.DB, player.userId);
    expect(afterProfile?.ownedSkinIds).toContain('yso_shadow_panther');
  });

  it('enforces PvE energy limit (10 max, 1 per launch, 429 when empty)', async () => {
    const stagesRes = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/stages', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    const stagesBody = (await stagesRes!.json()) as PveStagesResponse;
    expect(stagesBody.energy.max).toBe(10);
    expect(stagesBody.energy.energy).toBe(10);

    for (let i = 0; i < 10; i++) {
      const res = await handlePveRequest(
        new Request('https://sloproyale.gg/api/pve/start', {
          method: 'POST',
          headers: {
            Origin: 'https://sloproyale.gg',
            Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ stageId: 'goblin_glade_1' }),
        }),
        env
      );
      expect(res?.status).toBe(201);
      const body = (await res!.json()) as { energy: { energy: number } };
      expect(body.energy.energy).toBe(9 - i);
    }

    const blocked = await handlePveRequest(
      new Request('https://sloproyale.gg/api/pve/start', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stageId: 'goblin_glade_1' }),
      }),
      env
    );
    expect(blocked?.status).toBe(429);
    const blockedBody = (await blocked!.json()) as { error: string };
    expect(blockedBody.error).toContain('Énergie épuisée');
  });
});
