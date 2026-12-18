import { beforeEach, describe, expect, it } from 'vitest';
import {
  GameRoomCore,
  STARTER_CARD_IDS,
  getAllSkins,
  type AuthMeResponse,
  type CardUpgradeResponse,
  type ChestOpenResponse,
  type ProgressionSnapshotResponse,
} from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import type { Env } from '../src/env.js';
import { rollChestRewards } from '../src/progression/loot.js';
import { handleProgressionRequest } from '../src/progression/routes.js';
import {
  claimDailyWoodenChest,
  getPlayerMatchProgression,
  grantChest,
  openPlayerChest,
  previewPlayerChest,
  upgradePlayerCard,
} from '../src/progression/service.js';
import { resetHttpRateLimitsForTests } from '../src/security.js';
import { InMemoryD1 } from './helpers/inMemoryD1.js';

function extractCookieToken(res: Response): string | null {
  const setCookie = res.headers.get('Set-Cookie');
  if (!setCookie) return null;
  const match = new RegExp(`${SESSION_COOKIE_NAME}=([a-f0-9]+)`).exec(setCookie);
  return match?.[1] ?? null;
}

describe('progression & chest routes', () => {
  let db: InMemoryD1;
  let env: Env;
  let userToken: string;
  let userId: string;

  beforeEach(async () => {
    resetHttpRateLimitsForTests();
    db = new InMemoryD1();
    env = {
      ASSETS: {} as Fetcher,
      GAME_ROOM: {} as DurableObjectNamespace,
      MATCHMAKER: {} as DurableObjectNamespace,
      DB: db as unknown as D1Database,
    };

    const guestRes = await handleAuthOrProfileRequest(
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
    expect(guestRes?.status).toBe(201);
    userToken = extractCookieToken(guestRes!)!;
    const guestBody = (await guestRes!.json()) as AuthMeResponse;
    userId = guestBody.profile!.id;
  });

  it('requires authentication and valid Origin on progression endpoints', async () => {
    const unauth = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/progression'),
      env
    );
    expect(unauth?.status).toBe(401);

    const badOrigin = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.site',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(badOrigin?.status).toBe(403);
  });

  it('enforces idempotency on daily wooden chest claim (once per UTC day)', async () => {
    const first = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(first?.status).toBe(200);
    expect(first?.headers.get('Cache-Control')).toBe('no-store, private');
    const firstBody = (await first!.json()) as ChestOpenResponse;
    expect(firstBody.reward.tier).toBe('wooden');
    expect(firstBody.reward.royalGold).toBeGreaterThanOrEqual(35);
    expect(firstBody.reward.cards.length).toBe(2);
    expect(firstBody.profile.dailyChest.claimedToday).toBe(true);
    expect(firstBody.profile.royalGold).toBe(firstBody.reward.royalGold);

    const goldAfterFirst = firstBody.profile.royalGold;

    // Second claim same UTC day must be rejected with 409 without double-credit
    const second = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(second?.status).toBe(409);
    expect(db.users.get(userId)?.royal_gold).toBe(goldAfterFirst);

    // Next UTC day claim succeeds
    const tomorrowMs = Date.now() + 25 * 60 * 60 * 1000;
    const nextDayRes = await claimDailyWoodenChest(
      db as unknown as D1Database,
      userId,
      { now: tomorrowMs }
    );
    expect(nextDayRes.ok).toBe(true);
  });

  it('opens a chest once and rejects replay or cross-user access', async () => {
    const snapRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/progression', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${userToken}` },
      }),
      env
    );
    expect(snapRes?.status).toBe(200);
    const snap = (await snapRes!.json()) as ProgressionSnapshotResponse;
    expect(snap.profile.unopenedChests).toHaveLength(1);
    const welcomeChestId = snap.profile.unopenedChests[0]!.id;

    const open1 = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${welcomeChestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(open1?.status).toBe(200);
    const open1Body = (await open1!.json()) as ChestOpenResponse;
    expect(open1Body.profile.unopenedChests).toHaveLength(0);
    const goldAfterOpen = open1Body.profile.royalGold;

    // Replay must return 409 and zero double-credit
    const open2 = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${welcomeChestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(open2?.status).toBe(409);
    expect(db.users.get(userId)?.royal_gold).toBe(goldAfterOpen);

    // Another user cannot open someone else's chest
    const otherGuest = await handleAuthOrProfileRequest(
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
    const otherToken = extractCookieToken(otherGuest!)!;
    const crossOpen = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${welcomeChestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${otherToken}`,
        },
      }),
      env
    );
    expect(crossOpen?.status).toBe(404);
  });

  it('upgrades owned cards, awards XP, grants milestone chests, and blocks invalid upgrades', async () => {
    // Locked card cannot be upgraded
    const lockedRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/cards/drogon/upgrade', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(lockedRes?.status).toBe(403);

    // Owned card without copies fails
    const noCopiesRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/cards/tagi/upgrade', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(noCopiesRes?.status).toBe(400);

    // Seed copies & gold + 45 XP (level 2 threshold is 50 XP)
    const userRow = db.users.get(userId)!;
    userRow.royal_gold = 100;
    userRow.xp = 45;
    const tagiRow = db.playerCards.get(`${userId}:tagi`)!;
    tagiRow.copies = 3;

    const upgradeRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/cards/tagi/upgrade', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(upgradeRes?.status).toBe(200);
    const upgradeBody = (await upgradeRes!.json()) as CardUpgradeResponse;
    expect(upgradeBody.card.level).toBe(2);
    expect(upgradeBody.card.copies).toBe(1);
    expect(upgradeBody.profile.royalGold).toBe(80);
    expect(upgradeBody.profile.xp).toBe(55);
    expect(upgradeBody.profile.level).toBe(2);
    expect(upgradeBody.leveledUpPlayer).toBe(true);
    expect(upgradeBody.grantedMilestoneChests).toHaveLength(1);
    expect(upgradeBody.grantedMilestoneChests[0]?.tier).toBe('silver');

    // Duplicate upgrade key on reward_ledger is idempotently rejected
    tagiRow.level = 1;
    tagiRow.copies = 10;
    const dupUpgrade = await upgradePlayerCard(
      db as unknown as D1Database,
      userId,
      'tagi'
    );
    expect(dupUpgrade.ok).toBe(false);
    if (!dupUpgrade.ok) {
      expect(dupUpgrade.status).toBe(409);
    }
  });

  it('prevents playing unowned cards in GameRoomCore multiplayer seats', async () => {
    const progression = await getPlayerMatchProgression(
      db as unknown as D1Database,
      userId
    );
    expect(Array.from(progression.ownedCardIds).sort()).toEqual(
      [...STARTER_CARD_IDS].sort()
    );

    const sent: string[] = [];
    const mockSocket = {
      send: (d: string) => sent.push(d),
      close: () => {},
      isOpen: true,
    };

    const room = new GameRoomCore('ABCD', 'private');
    const seat = room.createHost(
      mockSocket,
      ['drogon', 'antonn', 'al', 'elza'],
      false,
      userId,
      progression
    );
    expect(seat.deck.every((id) => progression.ownedCardIds.has(id))).toBe(true);

    // Also test grantChest idempotency
    const g1 = await grantChest(
      db as unknown as D1Database,
      userId,
      'obsidian',
      'test_grant',
      `test:obsidian:${userId}`
    );
    const g2 = await grantChest(
      db as unknown as D1Database,
      userId,
      'obsidian',
      'test_grant',
      `test:obsidian:${userId}`
    );
    expect(g1.granted).toBe(true);
    expect(g2.granted).toBe(false);

    const openObsidian = await openPlayerChest(
      db as unknown as D1Database,
      userId,
      g1.chest!.id
    );
    expect(openObsidian.ok).toBe(true);
    if (openObsidian.ok) {
      expect(openObsidian.value.reward.transcendentCrystals).toBeGreaterThanOrEqual(10);
    }

    // Legendary chest grant, preview & idempotent open (grants skin + high crystals/gold)
    const legGrant = await grantChest(
      db as unknown as D1Database,
      userId,
      'legendary',
      'pve_clear',
      `test:legendary:${userId}`
    );
    expect(legGrant.granted).toBe(true);
    expect(legGrant.chest?.tier).toBe('legendary');

    const legPreview = await previewPlayerChest(
      db as unknown as D1Database,
      userId,
      legGrant.chest!.id
    );
    expect(legPreview.ok).toBe(true);

    const legOpen = await openPlayerChest(
      db as unknown as D1Database,
      userId,
      legGrant.chest!.id
    );
    expect(legOpen.ok).toBe(true);
    if (legOpen.ok && legPreview.ok) {
      expect(legOpen.value.reward.tier).toBe('legendary');
      expect(legOpen.value.reward.royalGold).toBe(legPreview.value.reward.royalGold);
      expect(legOpen.value.reward.transcendentCrystals).toBeGreaterThanOrEqual(28);
      expect(legOpen.value.reward.cards).toHaveLength(5);
      expect(legOpen.value.reward.skin).not.toBeNull();
    }
  });

  it('keeps chests reopenable with identical deterministic loot until explicitly claimed', async () => {
    const granted = await grantChest(
      db as unknown as D1Database,
      userId,
      'gold',
      'test_preview',
      `test:preview:${userId}`
    );
    expect(granted.granted).toBe(true);
    const chestId = granted.chest!.id;

    // 1. Preview twice (simulating disconnect before clicking "Récupérer")
    const preview1Res = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(preview1Res?.status).toBe(200);
    const preview1 = (await preview1Res!.json()) as { reward: ChestOpenResponse['reward'] };

    const preview2Res = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(preview2Res?.status).toBe(200);
    const preview2 = (await preview2Res!.json()) as { reward: ChestOpenResponse['reward'] };
    expect(preview2.reward).toEqual(preview1.reward);

    // Chest is still unopened in DB
    const progBeforeRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/progression', {
        method: 'GET',
        headers: {
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    const progBefore = (await progBeforeRes!.json()) as {
      profile: { unopenedChests: { id: string }[] };
    };
    expect(progBefore.profile.unopenedChests.some((c) => c.id === chestId)).toBe(true);

    // 2. Claim ("Récupérer") yields identical loot and marks chest opened
    const claimRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(claimRes?.status).toBe(200);
    const claimed = (await claimRes!.json()) as ChestOpenResponse;
    expect(claimed.reward).toEqual(preview1.reward);
    expect(claimed.profile.unopenedChests.some((c) => c.id === chestId)).toBe(false);

    // 3. Subsequent preview is rejected with 409
    const previewAfterRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(previewAfterRes?.status).toBe(409);

    // 4. Daily chest preview is also non-mutating and deterministic until claimed
    const dailyPreview1Res = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/preview', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(dailyPreview1Res?.status).toBe(200);
    const dailyPreview1 = (await dailyPreview1Res!.json()) as {
      reward: ChestOpenResponse['reward'];
    };

    const dailyClaimRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(dailyClaimRes?.status).toBe(200);
    const dailyClaimed = (await dailyClaimRes!.json()) as ChestOpenResponse;
    expect(dailyClaimed.reward.royalGold).toBe(dailyPreview1.reward.royalGold);
    expect(dailyClaimed.reward.transcendentCrystals).toBe(
      dailyPreview1.reward.transcendentCrystals
    );
    expect(dailyClaimed.reward.cards).toEqual(dailyPreview1.reward.cards);
  });

  it('rolls 0 crystals and a random non-boss skin for crystal chests (preferring unowned)', () => {
    const rollableSkins = getAllSkins().filter((s) => s.acquisition !== 'pve_boss');
    expect(rollableSkins.length).toBeGreaterThan(1);

    const ownedCards = new Set(STARTER_CARD_IDS);
    const mostlyOwned = new Set(rollableSkins.slice(0, -1).map((s) => s.id));
    const expectedRemaining = rollableSkins[rollableSkins.length - 1]!.id;

    let seed = 0.25;
    const detRng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const crystalLoot = rollChestRewards('crystal', ownedCards, detRng, mostlyOwned);
    expect(crystalLoot.transcendentCrystals).toBe(0);
    expect(crystalLoot.skinId).toBe(expectedRemaining);
    expect(crystalLoot.cards.length).toBe(3);

    const allOwned = new Set(rollableSkins.map((s) => s.id));
    const duplicateLoot = rollChestRewards('crystal', ownedCards, detRng, allOwned);
    expect(duplicateLoot.transcendentCrystals).toBe(0);
    expect(duplicateLoot.skinId).not.toBeNull();
    expect(allOwned.has(duplicateLoot.skinId!)).toBe(true);

    // Ensure crystal & legendary chests never roll pve_boss skins even when all other skins are owned
    for (let i = 0; i < 10; i++) {
      const legLoot = rollChestRewards('legendary', ownedCards, detRng, allOwned);
      expect(legLoot.skinId).not.toBe('pauwl_abyssal_pirate');
      expect(legLoot.skinId).not.toBe('yso_shadow_panther');
    }

    const goldLoot = rollChestRewards('gold', ownedCards, detRng, mostlyOwned);
    expect(goldLoot.skinId).toBeNull();
  });

  it('grants the rolled skin and 0 crystals when opening a crystal chest via route', async () => {
    const granted = await grantChest(
      db as unknown as D1Database,
      userId,
      'crystal',
      'test_crystal',
      `test:crystal:${userId}`
    );
    expect(granted.granted).toBe(true);
    const chestId = granted.chest!.id;

    const previewRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(previewRes?.status).toBe(200);
    const previewBody = (await previewRes!.json()) as {
      reward: ChestOpenResponse['reward'];
    };
    expect(previewBody.reward.tier).toBe('crystal');
    expect(previewBody.reward.transcendentCrystals).toBe(0);
    expect(previewBody.reward.skin).toBeTruthy();
    expect(previewBody.reward.skin?.isDuplicate).toBe(false);

    const openRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(openRes?.status).toBe(200);
    const openBody = (await openRes!.json()) as ChestOpenResponse;
    expect(openBody.reward.transcendentCrystals).toBe(0);
    expect(openBody.reward.skin?.skinId).toBe(previewBody.reward.skin?.skinId);
    expect(openBody.profile.ownedSkinIds).toContain(openBody.reward.skin!.skinId);
  });
});
