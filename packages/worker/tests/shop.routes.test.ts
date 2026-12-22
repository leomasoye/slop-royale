import { beforeEach, describe, expect, it } from 'vitest';
import {
  QUEST_REGISTRY,
  type AuthMeResponse,
  type BuyDailyOfferResponse,
  type BuyShopChestResponse,
  type BuySkinResponse,
  type EquipSkinResponse,
  type ShopSnapshotResponse,
} from '@slop-royale/shared';
import { SESSION_COOKIE_NAME } from '../src/auth/cookies.js';
import { handleAuthOrProfileRequest } from '../src/auth/routes.js';
import { loadUserProfile } from '../src/auth/service.js';
import type { Env } from '../src/env.js';
import { getPlayerMatchProgression } from '../src/progression/service.js';
import { claimQuestReward } from '../src/quests/service.js';
import { resetHttpRateLimitsForTests } from '../src/security.js';
import { handleShopRequest } from '../src/shop/routes.js';
import { InMemoryD1 } from './helpers/inMemoryD1.js';

function extractCookieToken(res: Response): string | null {
  const setCookie = res.headers.get('Set-Cookie');
  if (!setCookie) return null;
  const match = new RegExp(`${SESSION_COOKIE_NAME}=([a-f0-9]+)`).exec(setCookie);
  return match?.[1] ?? null;
}

describe('shop & skins routes', () => {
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

  it('enforces auth, origin checks, and Cache-Control on shop endpoints', async () => {
    const unauth = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop'),
      env
    );
    expect(unauth?.status).toBe(401);

    const badOrigin = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/daily/0/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.site',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(badOrigin?.status).toBe(403);

    const okGet = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${userToken}` },
      }),
      env
    );
    expect(okGet?.status).toBe(200);
    expect(okGet?.headers.get('Cache-Control')).toBe('no-store, private');
    const shop = (await okGet!.json()) as ShopSnapshotResponse;
    expect(shop.dailyOffers).toHaveLength(4);
    expect(shop.skins.length).toBeGreaterThanOrEqual(2);
  });

  it('buys a daily offer idempotently and rejects insufficient royal gold', async () => {
    // Insufficient gold initially (starts at 0)
    const failBuy = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/daily/0/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(failBuy?.status).toBe(400);

    // Grant sufficient gold
    const u = db.users.get(userId)!;
    u.royal_gold = 1000;

    const okBuy = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/daily/0/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(okBuy?.status).toBe(200);
    const body = (await okBuy!.json()) as BuyDailyOfferResponse;
    expect(body.offer.purchased).toBe(true);
    expect(body.profile.royalGold).toBe(1000 - body.offer.priceGold);
    const updatedCard = body.profile.cards.find((c) => c.cardId === body.offer.cardId);
    expect(updatedCard?.copies).toBe(body.offer.copies);

    // Replay same slot same UTC day must fail with 409 without double-spend
    const replay = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/daily/0/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(replay?.status).toBe(409);
    expect(db.users.get(userId)?.royal_gold).toBe(1000 - body.offer.priceGold);
  });

  it('buys skins in transcendent crystals idempotently (25 rare, 70 epic), and equips/unequips safely', async () => {
    // Cannot equip unowned skin
    const unownedEquip = await handleShopRequest(
      new Request('https://sloproyale.gg/api/skins/aleix/equip', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ skinId: 'aleix_dark_arc' }),
      }),
      env
    );
    expect(unownedEquip?.status).toBe(403);

    // Cannot buy with 0 balance
    const poorBuy = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/skins/viktor_unhooded/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(poorBuy?.status).toBe(400);

    // Grant crystals for both skins (25 rare + 70 epic = 95, keep 100 -> 5 remaining)
    const u = db.users.get(userId)!;
    u.transcendent_crystals = 100;

    // Buy Viktor Unhooded (Rare -> 25 Transcendent Crystals)
    const buyViktor = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/skins/viktor_unhooded/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(buyViktor?.status).toBe(200);
    const viktorBody = (await buyViktor!.json()) as BuySkinResponse;
    expect(viktorBody.profile.transcendentCrystals).toBe(75);
    expect(viktorBody.profile.ownedSkinIds).toContain('viktor_unhooded');

    // Buy Aleix Dark Arc (Epic -> 70 Transcendent Crystals)
    const buyAleix = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/skins/aleix_dark_arc/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(buyAleix?.status).toBe(200);
    const aleixBody = (await buyAleix!.json()) as BuySkinResponse;
    expect(aleixBody.profile.transcendentCrystals).toBe(5);
    expect(aleixBody.profile.ownedSkinIds).toContain('aleix_dark_arc');

    // Replay buy rejected with 409
    const replaySkin = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/skins/aleix_dark_arc/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(replaySkin?.status).toBe(409);

    // Wrong character equip rejected with 400
    const wrongChar = await handleShopRequest(
      new Request('https://sloproyale.gg/api/skins/viktor/equip', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ skinId: 'aleix_dark_arc' }),
      }),
      env
    );
    expect(wrongChar?.status).toBe(400);

    // Valid equip propagates to profile and GameRoomDO progression loader
    const equipRes = await handleShopRequest(
      new Request('https://sloproyale.gg/api/skins/aleix/equip', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ skinId: 'aleix_dark_arc' }),
      }),
      env
    );
    expect(equipRes?.status).toBe(200);
    const equipBody = (await equipRes!.json()) as EquipSkinResponse;
    expect(equipBody.profile.equippedSkins.aleix).toBe('aleix_dark_arc');

    const matchProg = await getPlayerMatchProgression(
      db as unknown as D1Database,
      userId
    );
    expect(matchProg.equippedSkins.aleix).toBe('aleix_dark_arc');

    // Unequip (skinId: null)
    const unequipRes = await handleShopRequest(
      new Request('https://sloproyale.gg/api/skins/aleix/equip', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ skinId: null }),
      }),
      env
    );
    expect(unequipRes?.status).toBe(200);
    const unequipBody = (await unequipRes!.json()) as EquipSkinResponse;
    expect(unequipBody.profile.equippedSkins.aleix).toBeUndefined();
  });

  it('grants a skin reward idempotently when claiming a quest with reward.skinId', async () => {
    const targetQuest = QUEST_REGISTRY.find(
      (q) => q.id === 'milestone_reach_level_5'
    )!;
    const prevSkinId = targetQuest.reward.skinId;
    targetQuest.reward.skinId = 'viktor_unhooded';

    try {
      const u = db.users.get(userId)!;
      u.level = 5;

      const claimRes = await claimQuestReward(
        db as unknown as D1Database,
        userId,
        targetQuest.id
      );
      expect(claimRes.ok).toBe(true);
      if (claimRes.ok) {
        expect(claimRes.value.grantedSkinId).toBe('viktor_unhooded');
        expect(claimRes.value.profile.ownedSkinIds).toContain('viktor_unhooded');
      }

      const loaded = await loadUserProfile(db as unknown as D1Database, userId);
      expect(loaded?.ownedSkinIds).toContain('viktor_unhooded');
    } finally {
      targetQuest.reward.skinId = prevSkinId;
    }
  });

  it('allows setting an owned skin as profile avatarId and rejects unowned skins', async () => {
    const unownedRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/profile', {
        method: 'PATCH',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ avatarId: 'aleix_dark_arc' }),
      }),
      env
    );
    expect(unownedRes?.status).toBe(403);

    const u = db.users.get(userId)!;
    u.transcendent_crystals = 75;
    const buyRes = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/skins/aleix_dark_arc/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(buyRes?.status).toBe(200);

    const ownedRes = await handleAuthOrProfileRequest(
      new Request('https://sloproyale.gg/api/profile', {
        method: 'PATCH',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ avatarId: 'aleix_dark_arc' }),
      }),
      env
    );
    expect(ownedRes?.status).toBe(200);
    const updated = (await ownedRes!.json()) as AuthMeResponse;
    expect(updated.profile?.avatarId).toBe('aleix_dark_arc');

    const loaded = await loadUserProfile(db as unknown as D1Database, userId);
    expect(loaded?.avatarId).toBe('aleix_dark_arc');
  });

  it('rejects buying PvE boss-exclusive skins in shop', async () => {
    const u = db.users.get(userId)!;
    u.transcendent_crystals = 500;
    for (const skinId of ['pauwl_abyssal_pirate', 'yso_shadow_panther']) {
      const buyRes = await handleShopRequest(
        new Request(`https://sloproyale.gg/api/shop/skins/${skinId}/buy`, {
          method: 'POST',
          headers: {
            Origin: 'https://sloproyale.gg',
            Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
          },
        }),
        env
      );
      expect(buyRes?.status).toBe(400);
    }
  });

  it('lists classic shop chests and buys one idempotently without reimbursing its cost', async () => {
    const getRes = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${userToken}` },
      }),
      env
    );
    expect(getRes?.status).toBe(200);
    const shop = (await getRes!.json()) as ShopSnapshotResponse;
    expect(shop.chestOffers.map((c) => c.tier)).toEqual([
      'wooden',
      'silver',
      'gold',
      'obsidian',
    ]);

    // Priced above maximum possible gold roll per tier
    const maxGoldByTier = { wooden: 65, silver: 150, gold: 340, obsidian: 720 };
    for (const offer of shop.chestOffers) {
      expect(offer.priceGold).toBeGreaterThan(maxGoldByTier[offer.tier]);
    }

    // Invalid tier rejected
    const badTier = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/crystal/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
      }),
      env
    );
    expect(badTier?.status).toBe(400);

    // Insufficient gold rejected
    const u = db.users.get(userId)!;
    u.royal_gold = 100;
    const failBuy = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/silver/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'chest_test_0001' }),
      }),
      env
    );
    expect(failBuy?.status).toBe(400);

    // Sufficient gold succeeds and grants unopened chest
    u.royal_gold = 1000;
    const okBuy = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/silver/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'chest_test_0001' }),
      }),
      env
    );
    expect(okBuy?.status).toBe(200);
    const bought = (await okBuy!.json()) as BuyShopChestResponse;
    expect(bought.priceGold).toBe(400);
    expect(bought.chest.tier).toBe('silver');
    expect(bought.chest.source).toBe('shop_purchase');
    expect(bought.profile.royalGold).toBe(600);
    expect(bought.profile.unopenedChests.some((c) => c.id === bought.chest.id)).toBe(true);

    // Replay with same purchaseId rejected (idempotent)
    const replay = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/silver/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'chest_test_0001' }),
      }),
      env
    );
    expect(replay?.status).toBe(409);
  });

  it('enforces daily chest limits: 3 per wooden/silver/gold and 1 obsidian', async () => {
    const u = db.users.get(userId)!;
    u.royal_gold = 50_000;

    // Initial snapshot shows 3/3 for wooden, silver, gold and 1/1 for obsidian
    const initialRes = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${userToken}` },
      }),
      env
    );
    expect(initialRes?.status).toBe(200);
    const initialShop = (await initialRes!.json()) as ShopSnapshotResponse;
    expect(
      Object.fromEntries(
        initialShop.chestOffers.map((o) => [o.tier, { limit: o.dailyLimit, rem: o.remainingToday }])
      )
    ).toEqual({
      wooden: { limit: 3, rem: 3 },
      silver: { limit: 3, rem: 3 },
      gold: { limit: 3, rem: 3 },
      obsidian: { limit: 1, rem: 1 },
    });

    // Buy 3 silver chests -> allowed; 4th -> 409
    for (let i = 1; i <= 3; i++) {
      const res = await handleShopRequest(
        new Request('https://sloproyale.gg/api/shop/chests/silver/buy', {
          method: 'POST',
          headers: {
            Origin: 'https://sloproyale.gg',
            'Content-Type': 'application/json',
            Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
          },
          body: JSON.stringify({ purchaseId: `silver_limit_000${i}` }),
        }),
        env
      );
      expect(res?.status).toBe(200);
      const body = (await res!.json()) as BuyShopChestResponse;
      const silverOffer = body.shop.chestOffers.find((o) => o.tier === 'silver')!;
      expect(silverOffer.purchasedToday).toBe(i);
      expect(silverOffer.remainingToday).toBe(3 - i);
    }

    const silver4th = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/silver/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'silver_limit_0004' }),
      }),
      env
    );
    expect(silver4th?.status).toBe(409);

    // Buy 1 obsidian chest -> allowed; 2nd -> 409
    const obsidian1st = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/obsidian/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'obsidian_limit_0001' }),
      }),
      env
    );
    expect(obsidian1st?.status).toBe(200);
    const obsidianBody = (await obsidian1st!.json()) as BuyShopChestResponse;
    const obsidianOffer = obsidianBody.shop.chestOffers.find((o) => o.tier === 'obsidian')!;
    expect(obsidianOffer.purchasedToday).toBe(1);
    expect(obsidianOffer.remainingToday).toBe(0);

    const obsidian2nd = await handleShopRequest(
      new Request('https://sloproyale.gg/api/shop/chests/obsidian/buy', {
        method: 'POST',
        headers: {
          Origin: 'https://sloproyale.gg',
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${userToken}`,
        },
        body: JSON.stringify({ purchaseId: 'obsidian_limit_0002' }),
      }),
      env
    );
    expect(obsidian2nd?.status).toBe(409);

    // Wooden and gold are unaffected (still 3 remaining)
    const woodenOffer = obsidianBody.shop.chestOffers.find((o) => o.tier === 'wooden')!;
    const goldOffer = obsidianBody.shop.chestOffers.find((o) => o.tier === 'gold')!;
    expect(woodenOffer.remainingToday).toBe(3);
    expect(goldOffer.remainingToday).toBe(3);
  });
});
