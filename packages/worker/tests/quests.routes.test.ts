import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHARACTER_REGISTRY,
  DAILY_QUEST_COUNT,
  PVE_STAGES,
  createInitialGameState,
  type AuthMeResponse,
  type PlayerMatchStats,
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

function buildMaxMatchStats(): PlayerMatchStats {
  const byUnit: PlayerMatchStats['byUnit'] = {};
  for (const charId of Object.keys(CHARACTER_REGISTRY)) {
    byUnit[charId] = {
      cardsPlayed: 50,
      damageDealt: 10000,
      damageTanked: 10000,
      healingDone: 5000,
      towerDamage: 5000,
      kills: 30,
      ultimatesUsed: 10,
    };
  }
  return {
    cardsPlayed: 80,
    bronzeSpent: 300,
    totalDamageDealt: 40000,
    totalDamageTanked: 40000,
    totalHealingDone: 10000,
    towerDamageDealt: 10000,
    unitsKilled: 80,
    ultimatesUsed: 20,
    byUnit,
  };
}

describe('Quests routes, rotating 3 daily quests, 3/3 silver bonus & idempotent claims', () => {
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

  it('lists 3 daily & 6 milestone quests with dailyBonus and blocks claiming incomplete quests', async () => {
    const res = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as QuestsResponse;
    const daily = body.quests.filter((q) => q.category === 'daily');
    const milestones = body.quests.filter((q) => q.category === 'milestone');

    expect(daily).toHaveLength(DAILY_QUEST_COUNT);
    expect(milestones).toHaveLength(6);
    expect(body.quests).toHaveLength(9);
    expect(body.claimableCount).toBe(0);
    expect(body.dailyBonus).toEqual({
      claimedCount: 0,
      requiredCount: 3,
      chestTier: 'silver',
      granted: false,
    });

    const claimIncomplete = await handleQuestsRequest(
      new Request(`https://sloproyale.gg/api/quests/${daily[0]!.id}/claim`, {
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

  it('progresses rotating daily quests from solo-report stats, grants Silver Chest at 3/3, and prevents double-claim', async () => {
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

    // Report 3 solo victories vs normal with rich stats, plus 1 ranked match to cover any match-objective quest
    const stats = buildMaxMatchStats();
    for (let i = 0; i < 3; i++) {
      const reportRes = await handleQuestsRequest(
        new Request('https://sloproyale.gg/api/quests/solo-report', {
          method: 'POST',
          headers: {
            Origin: 'https://sloproyale.gg',
            Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            difficulty: 'normal',
            outcome: 'victory',
            durationSec: 75,
            stats,
          }),
        }),
        env
      );
      expect(reportRes?.status).toBe(200);
    }

    const opponent = await createGuestUser(env);
    await finalizeMatch(db as unknown as D1Database, {
      roomCode: 'QST100',
      matchSeq: 1,
      mode: 'ranked',
      arenaId: 'royal_courtyard',
      p0UserId: player.userId,
      p1UserId: opponent.userId,
      winner: 0,
      durationSec: 95,
      p0Stats: stats,
    });

    const listRes = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests', {
        method: 'GET',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${player.token}` },
      }),
      env
    );
    const listBody = (await listRes!.json()) as QuestsResponse;
    const dailyQuests = listBody.quests.filter((q) => q.category === 'daily');
    expect(dailyQuests).toHaveLength(3);
    for (const dq of dailyQuests) {
      expect(dq.completed).toBe(true);
    }
    expect(listBody.claimableCount).toBe(3);

    // Claim quest 1 & 2 -> no silver bonus chest yet
    for (let i = 0; i < 2; i++) {
      const claimRes = await handleQuestsRequest(
        new Request(`https://sloproyale.gg/api/quests/${dailyQuests[i]!.id}/claim`, {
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
      expect(claimBody.grantedDailyBonusChest).toBeNull();
      expect(claimBody.quests.dailyBonus.claimedCount).toBe(i + 1);
      expect(claimBody.quests.dailyBonus.granted).toBe(false);
    }

    // Claim quest 3 -> grants Silver Chest!
    const thirdClaimRes = await handleQuestsRequest(
      new Request(`https://sloproyale.gg/api/quests/${dailyQuests[2]!.id}/claim`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(thirdClaimRes?.status).toBe(200);
    const thirdClaimBody = (await thirdClaimRes!.json()) as QuestClaimResponse;
    expect(thirdClaimBody.grantedDailyBonusChest?.tier).toBe('silver');
    expect(thirdClaimBody.grantedDailyBonusChest?.source).toBe('daily_quests_bonus');
    expect(thirdClaimBody.quests.dailyBonus).toEqual({
      claimedCount: 3,
      requiredCount: 3,
      chestTier: 'silver',
      granted: true,
    });
    expect(thirdClaimBody.quests.claimableCount).toBe(0);

    // Double claim -> 409
    const dupClaim = await handleQuestsRequest(
      new Request(`https://sloproyale.gg/api/quests/${dailyQuests[2]!.id}/claim`, {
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

  it('completes milestone_goblin_glade_100 at 15/15 PvE stars and passes PvE stats to daily quests', async () => {
    const pveStats = buildMaxMatchStats();
    for (let i = 0; i < PVE_STAGES.length; i++) {
      const stage = PVE_STAGES[i]!;
      const state = createInitialGameState(undefined, { arenaId: 'goblin_glade' });
      state.winner = 0;
      state.towers[0]!.hp = state.towers[0]!.maxHp;
      state.timeRemaining = stage.timeLimitSec;
      state.elapsed = 40;
      state.players[0].stats = pveStats;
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

    // At least the character & combat action daily quests should have progressed from PvE stats
    const dailyQuests = listBody.quests.filter((q) => q.category === 'daily');
    expect(dailyQuests.some((q) => q.progress > 0)).toBe(true);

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

    // Adaptive progression: claiming Goblin Glade 100% immediately promotes the slot to Crystal Cavern 100%
    expect(claimBody.quests.milestoneSummary?.claimedTiers).toBe(1);
    const cavernQuest = claimBody.quests.quests.find(
      (q) => q.id === 'milestone_crystal_cavern_100'
    );
    expect(cavernQuest).toBeDefined();
    expect(cavernQuest?.progress).toBe(21);
    expect(cavernQuest?.completed).toBe(true);
    expect(cavernQuest?.claimed).toBe(false);

    // Double-claiming the previous tier returns 409 even after the slot adapted
    const dupGladeClaim = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/milestone_goblin_glade_100/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(dupGladeClaim?.status).toBe(409);

    // Ranked league chain adapts from Bronze (300) -> Fer (600, already completed) -> Or Royal (1000)
    db.users.get(player.userId)!.best_trophies = 700;
    const bronzeClaim = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/milestone_reach_bronze_league/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(bronzeClaim?.status).toBe(200);
    const bronzeBody = (await bronzeClaim!.json()) as QuestClaimResponse;
    const ironQuest = bronzeBody.quests.quests.find(
      (q) => q.id === 'milestone_reach_iron_league'
    );
    expect(ironQuest?.progress).toBe(600);
    expect(ironQuest?.completed).toBe(true);

    const ironClaim = await handleQuestsRequest(
      new Request('https://sloproyale.gg/api/quests/milestone_reach_iron_league/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${player.token}`,
        },
      }),
      env
    );
    expect(ironClaim?.status).toBe(200);
    const ironBody = (await ironClaim!.json()) as QuestClaimResponse;
    const goldLeagueQuest = ironBody.quests.quests.find(
      (q) => q.id === 'milestone_reach_royal_gold_league'
    );
    expect(goldLeagueQuest?.progress).toBe(700);
    expect(goldLeagueQuest?.completed).toBe(false);
  });
});
