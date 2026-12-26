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
import {
  CHEST_CRYSTAL_KEY_DROP_CHANCE,
  CHEST_KEY_DROP_CHANCE,
  rollChestRewards,
} from '../src/progression/loot.js';
import { handleProgressionRequest } from '../src/progression/routes.js';
import {
  claimDailyWoodenChest,
  getPlayerMatchProgression,
  grantChest,
  grantPlayerItem,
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

  it('requires a crystal key to open a crystal chest, blocks modifier keys, and consumes the key', async () => {
    const granted = await grantChest(
      db as unknown as D1Database,
      userId,
      'crystal',
      'test_crystal',
      `test:crystal:${userId}`
    );
    expect(granted.granted).toBe(true);
    const chestId = granted.chest!.id;

    // Without crystal_key: preview and open fail with 400
    const noKeyPreview = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: '{}',
      }),
      env
    );
    expect(noKeyPreview?.status).toBe(400);

    const noKeyOpen = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: '{}',
      }),
      env
    );
    expect(noKeyOpen?.status).toBe(400);

    // Grant 1 crystal_key + 1 upgrade_key
    await grantPlayerItem(
      db as unknown as D1Database,
      userId,
      'crystal_key',
      1,
      'test',
      `test:crystal_key:${userId}`
    );
    await grantPlayerItem(
      db as unknown as D1Database,
      userId,
      'upgrade_key',
      1,
      'test',
      `test:upgrade_key_on_crystal:${userId}`
    );

    // Modifier keys are forbidden on crystal chests
    const badModifier = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ useUpgradeKey: true }),
      }),
      env
    );
    expect(badModifier?.status).toBe(400);

    const previewRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/preview`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: '{}',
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
    expect(previewBody.reward.appliedKeys?.crystalKey).toBe(true);
    expect(previewBody.reward.bonusKey).toBeNull();

    const openRes = await handleProgressionRequest(
      new Request(`https://sloproyale.gg/api/chests/${chestId}/open`, {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: '{}',
      }),
      env
    );
    expect(openRes?.status).toBe(200);
    const openBody = (await openRes!.json()) as ChestOpenResponse;
    expect(openBody.reward.transcendentCrystals).toBe(0);
    expect(openBody.reward.skin?.skinId).toBe(previewBody.reward.skin?.skinId);
    expect(openBody.profile.ownedSkinIds).toContain(openBody.reward.skin!.skinId);
    expect(
      openBody.profile.inventory.find((i) => i.itemId === 'crystal_key')
    ).toBeUndefined();
    expect(
      openBody.profile.inventory.find((i) => i.itemId === 'upgrade_key')?.quantity
    ).toBe(1);
  });

  it('rolls bonus keys independently from base chest loot and never on crystal chests', () => {
    expect(CHEST_KEY_DROP_CHANCE).toEqual({
      wooden: 0.02,
      silver: 0.04,
      gold: 0.08,
      obsidian: 0.16,
      legendary: 0.32,
      crystal: 0,
    });
    expect(CHEST_CRYSTAL_KEY_DROP_CHANCE).toEqual({
      wooden: 0.002,
      silver: 0.004,
      gold: 0.008,
      obsidian: 0.016,
      legendary: 0.032,
      crystal: 0,
    });

    const ownedCards = new Set(STARTER_CARD_IDS);
    const fixedBase = () => 0.4;

    const makeSeqRng = (vals: number[]) => {
      let idx = 0;
      return () => vals[idx++ % vals.length]!;
    };

    // Obsidian: crystalChance = 0.016, stdChance = 0.16 (crystal + std = 0.176)
    const crystalKeyLoot = rollChestRewards('obsidian', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.01]),
    });
    expect(crystalKeyLoot.bonusKey).toBe('crystal_key');

    const upLoot = rollChestRewards('obsidian', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.02, 0.2]),
    });
    expect(upLoot.bonusKey).toBe('upgrade_key');

    const choiceLoot = rollChestRewards('obsidian', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.02, 0.7]),
    });
    expect(choiceLoot.bonusKey).toBe('choice_key');

    const obsNoDrop = rollChestRewards('obsidian', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.2]),
    });
    expect(obsNoDrop.bonusKey).toBeNull();

    // Wooden: crystalChance = 0.002, stdChance = 0.02 (crystal + std = 0.022)
    const woodCrystal = rollChestRewards('wooden', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.001]),
    });
    expect(woodCrystal.bonusKey).toBe('crystal_key');

    const woodStd = rollChestRewards('wooden', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.01, 0.2]),
    });
    expect(woodStd.bonusKey).toBe('upgrade_key');

    const woodNoDrop = rollChestRewards('wooden', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.03]),
    });
    expect(woodNoDrop.bonusKey).toBeNull();

    const crystalChestLoot = rollChestRewards('crystal', ownedCards, fixedBase, new Set(), {
      keyDropRng: makeSeqRng([0.0, 0.0]),
    });
    expect(crystalChestLoot.bonusKey).toBeNull();
  });

  it('applies upgrade_key and choice_key individually and combined, and allows self-drop', async () => {
    const granted = await grantChest(
      db as unknown as D1Database,
      userId,
      'gold',
      'test_keys',
      `test:gold-keys:${userId}`
    );
    const chestId = granted.chest!.id;

    // Without keys: using upgrade_key or choice_key fails with 400
    const noUpKey = await previewPlayerChest(
      db as unknown as D1Database,
      userId,
      chestId,
      { chestOptions: { useUpgradeKey: true } }
    );
    expect(noUpKey.ok).toBe(false);
    if (!noUpKey.ok) expect(noUpKey.status).toBe(400);

    // Grant 1 upgrade_key + 1 choice_key
    await grantPlayerItem(
      db as unknown as D1Database,
      userId,
      'upgrade_key',
      1,
      'test',
      `test:up:${userId}`
    );
    await grantPlayerItem(
      db as unknown as D1Database,
      userId,
      'choice_key',
      1,
      'test',
      `test:ch:${userId}`
    );

    // Choice key on an unowned card is rejected with 403
    const lockedChoice = await previewPlayerChest(
      db as unknown as D1Database,
      userId,
      chestId,
      { chestOptions: { chosenCardId: 'drogon' } }
    );
    expect(lockedChoice.ok).toBe(false);
    if (!lockedChoice.ok) expect(lockedChoice.status).toBe(403);

    // Baseline preview without keys
    const basePreview = await previewPlayerChest(
      db as unknown as D1Database,
      userId,
      chestId
    );
    expect(basePreview.ok).toBe(true);
    if (!basePreview.ok) return;
    const baseTotalCopies = basePreview.value.reward.cards.reduce(
      (s, c) => s + c.copies,
      0
    );

    // Combined preview: upgrade_key + choice_key on owned 'tagi'
    const comboPreview = await previewPlayerChest(
      db as unknown as D1Database,
      userId,
      chestId,
      { chestOptions: { useUpgradeKey: true, chosenCardId: 'tagi' } }
    );
    expect(comboPreview.ok).toBe(true);
    if (!comboPreview.ok) return;

    expect(comboPreview.value.reward.royalGold).toBe(
      Math.round(basePreview.value.reward.royalGold * 1.5)
    );
    expect(comboPreview.value.reward.xp).toBe(
      Math.round(basePreview.value.reward.xp * 1.5)
    );
    expect(comboPreview.value.reward.cards.length).toBe(
      basePreview.value.reward.cards.length + 1
    );
    const comboTotalCopies = comboPreview.value.reward.cards.reduce(
      (s, c) => s + c.copies,
      0
    );
    expect(comboTotalCopies).toBe(Math.round(baseTotalCopies * 1.5));

    const chosenEntry = comboPreview.value.reward.cards.find((c) => c.cardId === 'tagi');
    expect(chosenEntry?.isChosen).toBe(true);
    const maxCopies = Math.max(...comboPreview.value.reward.cards.map((c) => c.copies));
    expect(chosenEntry?.copies).toBe(maxCopies);

    // Bonus key roll stays identical regardless of modifiers
    expect(comboPreview.value.reward.bonusKey).toEqual(basePreview.value.reward.bonusKey);

    // Open with same options while forcing a self-drop of upgrade_key (1 - 1 + 1 = 1)
    const opened = await openPlayerChest(
      db as unknown as D1Database,
      userId,
      chestId,
      {
        chestOptions: { useUpgradeKey: true, chosenCardId: 'tagi' },
        keyDropRng: (() => {
          let i = 0;
          const seq = [0.02, 0.1];
          return () => seq[i++ % seq.length]!;
        })(),
      }
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.value.reward.bonusKey).toEqual({ itemId: 'upgrade_key', quantity: 1 });
    expect(db.playerItems.get(`${userId}:upgrade_key`)?.quantity).toBe(1);
    expect(db.playerItems.get(`${userId}:choice_key`)?.quantity).toBe(0);
  });

  it('exposes player inventory in /api/progression and supports keys on daily chest', async () => {
    await grantPlayerItem(
      db as unknown as D1Database,
      userId,
      'upgrade_key',
      2,
      'test',
      `test:daily-up:${userId}`
    );

    const progRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/progression', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${userToken}` },
      }),
      env
    );
    expect(progRes?.status).toBe(200);
    const prog = (await progRes!.json()) as ProgressionSnapshotResponse;
    expect(prog.profile.inventory).toHaveLength(1);
    expect(prog.profile.inventory[0]).toMatchObject({
      itemId: 'upgrade_key',
      quantity: 2,
    });

    const dailyRes = await handleProgressionRequest(
      new Request('https://sloproyale.gg/api/chests/daily/claim', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ useUpgradeKey: true }),
      }),
      env
    );
    expect(dailyRes?.status).toBe(200);
    const dailyBody = (await dailyRes!.json()) as ChestOpenResponse;
    expect(dailyBody.reward.appliedKeys?.upgradeKey).toBe(true);
    const remainingUpKeys =
      dailyBody.profile.inventory.find((i) => i.itemId === 'upgrade_key')?.quantity ?? 0;
    const droppedUp = dailyBody.reward.bonusKey?.itemId === 'upgrade_key' ? 1 : 0;
    expect(remainingUpKeys).toBe(1 + droppedUp);
  });
});
