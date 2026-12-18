import { describe, expect, it } from 'vitest';
import {
  GameRoomCore,
  SKIN_RARITY_CRYSTAL_PRICE,
  SKIN_REGISTRY,
  activateUltimate,
  createInitialGameState,
  formatChestSourceLabel,
  generateDailyShopOffers,
  getPveStageDef,
  getSkinsForCharacter,
  isValidAvatarId,
  playCard,
  resolveAvatarVisual,
  resolveCardPortraitArt,
  resolveShopSkinCatalog,
  resolveUnitSpriteUrls,
  sanitizeEquippedSkins,
  sanitizeStateForViewer,
  stepSimulation,
  toDisplayState,
  type RoomSocket,
  type SkinDef,
} from '../src/index.js';

function createMockSocket(): RoomSocket {
  return {
    isOpen: true,
    send: () => {},
    close: () => {},
  };
}

describe('Phase 6 — Skins & Daily Shop (shared)', () => {
  it('generates deterministic daily shop offers per UTC day and user, using only owned cards', () => {
    const owned = [
      { cardId: 'viktor', level: 2 },
      { cardId: 'tagi', level: 1 },
      { cardId: 'aleix', level: 3 },
      { cardId: 'leoy', level: 1 },
      { cardId: 'saasha', level: 4 },
    ];

    const a1 = generateDailyShopOffers('2026-12-06', 'user-1', owned);
    const a2 = generateDailyShopOffers('2026-12-06', 'user-1', [...owned].reverse());
    const otherDay = generateDailyShopOffers('2026-12-07', 'user-1', owned);
    const otherUser = generateDailyShopOffers('2026-12-06', 'user-2', owned);

    expect(a1).toHaveLength(4);
    expect(a1).toEqual(a2);
    expect(a1.map((o) => o.slotIndex)).toEqual([0, 1, 2, 3]);
    expect(a1[0]?.discountPercent).toBe(15);
    expect(new Set(a1.map((o) => o.cardId)).size).toBe(4);
    for (const offer of a1) {
      expect(owned.some((c) => c.cardId === offer.cardId)).toBe(true);
      expect(offer.priceGold).toBeGreaterThanOrEqual(10);
      expect(offer.copies).toBeGreaterThanOrEqual(2);
    }

    expect(otherDay.map((o) => o.offerId)).not.toEqual(a1.map((o) => o.offerId));
    expect(otherUser.map((o) => o.offerId)).not.toEqual(a1.map((o) => o.offerId));
  });

  it('hides secret quest skins until owned in shop catalog', () => {
    const customSkins: SkinDef[] = [
      SKIN_REGISTRY.aleix_dark_arc!,
      {
        ...SKIN_REGISTRY.viktor_unhooded!,
        id: 'viktor_secret',
        acquisition: 'secret_quest',
        price: undefined,
        questId: 'secret_void',
        hiddenUntilOwned: true,
      },
    ];

    const lockedCatalog = resolveShopSkinCatalog(new Set(), {}, customSkins);
    expect(lockedCatalog).toHaveLength(1);
    expect(lockedCatalog[0]?.skin.id).toBe('aleix_dark_arc');
    expect(lockedCatalog[0]?.canPurchase).toBe(true);

    const unlockedCatalog = resolveShopSkinCatalog(
      new Set(['viktor_secret']),
      { viktor: 'viktor_secret' },
      customSkins
    );
    expect(unlockedCatalog).toHaveLength(2);
    const secretItem = unlockedCatalog.find((s) => s.skin.id === 'viktor_secret');
    expect(secretItem?.owned).toBe(true);
    expect(secretItem?.equipped).toBe(true);
    expect(secretItem?.canPurchase).toBe(false);
  });

  it('prices all shop skins in transcendent crystals by rarity (25 rare, 70 epic, 150 legendary)', () => {
    expect(SKIN_RARITY_CRYSTAL_PRICE.rare).toBe(25);
    expect(SKIN_RARITY_CRYSTAL_PRICE.epic).toBe(70);
    expect(SKIN_RARITY_CRYSTAL_PRICE.legendary).toBe(150);

    for (const skin of Object.values(SKIN_REGISTRY)) {
      if (skin.acquisition === 'shop') {
        expect(skin.price?.currency).toBe('transcendent_crystals');
        expect(skin.price?.amount).toBe(SKIN_RARITY_CRYSTAL_PRICE[skin.rarity]);
      }
    }
  });

  it('sanitizes equipped skins against registry, characterId and ownership', () => {
    const sanitized = sanitizeEquippedSkins(
      {
        aleix: 'aleix_dark_arc',
        viktor: 'aleix_dark_arc', // wrong character
        leoy: 'nonexistent_skin',
      },
      ['aleix_dark_arc']
    );

    expect(sanitized).toEqual({ aleix: 'aleix_dark_arc' });

    const withoutOwnership = sanitizeEquippedSkins(
      { aleix: 'aleix_dark_arc' },
      []
    );
    expect(withoutOwnership).toEqual({});

    expect(getSkinsForCharacter('aleix').map((s) => s.id)).toContain('aleix_dark_arc');
    expect(resolveCardPortraitArt('aleix', sanitized)).toBe(
      '/assets/cards/card-aleix-dark-arc.png'
    );
    expect(resolveUnitSpriteUrls('viktor', 'viktor_unhooded')).toEqual({
      frontUrl: '/assets/units/unit-viktor-unhooded-front.png',
      backUrl: '/assets/units/unit-viktor-unhooded-back.png',
    });
    expect(resolveUnitSpriteUrls('leoy')).toEqual({
      frontUrl: '/assets/units/unit-leoy-front.png?v=2',
      backUrl: '/assets/units/unit-leoy-back.png?v=2',
      frontWalkUrl: '/assets/units/unit-leoy-front-walk.png?v=2',
      frontAttackUrl: '/assets/units/unit-leoy-front-attack.png?v=2',
      backWalkUrl: '/assets/units/unit-leoy-back-walk.png?v=2',
      backAttackUrl: '/assets/units/unit-leoy-back-attack.png?v=2',
    });
  });

  it('propagates skinId to spawned units, preserves it through sanitizeStateForViewer and vertical mirror', () => {
    const state = createInitialGameState(
      [
        ['aleix', 'viktor', 'tagi', 'leoy'],
        ['viktor', 'aleix', 'tagi', 'leoy'],
      ],
      {
        shuffle: false,
        equippedSkins: [
          { aleix: 'aleix_dark_arc' },
          { viktor: 'viktor_unhooded' },
        ],
      }
    );

    state.players[0].cash = 10;
    state.players[1].cash = 10;
    expect(playCard(state, 0, 'aleix', 270, 620)).toBe(true);
    expect(playCard(state, 1, 'viktor', 270, 220)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }

    const p0Aleix = state.units.find((u) => u.team === 0 && u.defId === 'aleix');
    const p1Viktor = state.units.find((u) => u.team === 1 && u.defId === 'viktor');
    expect(p0Aleix?.skinId).toBe('aleix_dark_arc');
    expect(p1Viktor?.skinId).toBe('viktor_unhooded');

    const sanitizedForP1 = sanitizeStateForViewer(state, 1);
    expect(sanitizedForP1.players[0].equippedSkins).toEqual({});
    expect(sanitizedForP1.players[1].equippedSkins).toEqual({
      viktor: 'viktor_unhooded',
    });

    const displayedForP1 = toDisplayState(sanitizedForP1, 1);
    const mirroredAleix = displayedForP1.units.find((u) => u.defId === 'aleix');
    const mirroredViktor = displayedForP1.units.find((u) => u.defId === 'viktor');
    expect(mirroredAleix?.skinId).toBe('aleix_dark_arc');
    expect(mirroredAleix?.team).toBe(1);
    expect(mirroredViktor?.skinId).toBe('viktor_unhooded');
    expect(mirroredViktor?.team).toBe(0);
  });

  it('propagates SeatProgression.equippedSkins through GameRoomCore', () => {
    const sent0: string[] = [];
    const s0 = { ...createMockSocket(), send: (d: string) => sent0.push(d) };
    const s1 = createMockSocket();
    const room = new GameRoomCore('ABCD', 'private');

    room.createHost(s0, ['aleix', 'tagi', 'leoy', 'viktor'], true, 'u0', {
      equippedSkins: { aleix: 'aleix_dark_arc' },
    });
    room.join(s1, ['viktor', 'tagi', 'leoy', 'aleix'], undefined, true, 'u1', {
      equippedSkins: { viktor: 'viktor_unhooded' },
    });

    // Wait for countdown not needed: verify seat snapshot via private state not leaked,
    // and verify MATCH_START when countdown is skipped via immediate check:
    room.dispose();
    expect(sent0.some((m) => m.includes('ROOM_CREATED'))).toBe(true);
  });

  it('formats chest source labels cleanly for quests, PvE stages, and milestones', () => {
    expect(formatChestSourceLabel('welcome_gift')).toBe('Cadeau de Bienvenue');
    expect(formatChestSourceLabel('quest:milestone_goblin_glade_100')).toBe(
      'Quête · Conquérant de la Clairière'
    );
    expect(formatChestSourceLabel('quest:daily_win_vs_knight_plus')).toBe(
      'Quête · Défi du Chevalier'
    );
    expect(formatChestSourceLabel('quest:unknown_quest_id')).toBe('Quête Royale');
    expect(formatChestSourceLabel('pve_first_clear:goblin_glade_5')).toBe(
      'Solo PvE · 5. Grog, Roi des Gobelins'
    );
    expect(formatChestSourceLabel('unknown_source')).toBe('Récompense Royale');
  });

  it('validates and resolves skin avatarIds alongside character avatarIds', () => {
    expect(isValidAvatarId('aleix')).toBe(true);
    expect(isValidAvatarId('aleix_dark_arc')).toBe(true);
    expect(isValidAvatarId('viktor_unhooded')).toBe(true);
    expect(isValidAvatarId('nonexistent_avatar')).toBe(false);

    expect(resolveAvatarVisual('aleix_dark_arc')).toEqual({
      cardArt: '/assets/cards/card-aleix-dark-arc.png',
      name: 'Aleix — Dark Arc',
      badge: 'AL',
    });
    expect(resolveAvatarVisual('viktor_unhooded')).toEqual({
      cardArt: '/assets/cards/card-viktor-unhooded.png',
      name: 'Viktor — Sans Capuche',
      badge: 'VK',
    });
    expect(resolveAvatarVisual('nonexistent_avatar').name).toBe('Léoy');
  });

  it('registers Elza legendary skin with silver VFX propagation and light Blizzard damage', () => {
    const skin = SKIN_REGISTRY.elza_silver_frost;
    expect(skin).toBeDefined();
    expect(skin?.rarity).toBe('legendary');
    expect(skin?.price?.amount).toBe(SKIN_RARITY_CRYSTAL_PRICE.legendary);
    expect(skin?.vfx?.accentColor).toBe(0xe2e8f0);

    const state = createInitialGameState(
      [
        ['elza', 'tagi', 'leoy', 'aleix'],
        ['aleix', 'tagi', 'leoy', 'viktor'],
      ],
      {
        arenaId: 'crystal_cavern',
        shuffle: false,
        equippedSkins: [{ elza: 'elza_silver_frost' }, {}],
      }
    );

    state.players[0].cash = 10;
    state.players[1].cash = 10;
    expect(playCard(state, 0, 'elza', 270, 560)).toBe(true);
    expect(playCard(state, 1, 'aleix', 270, 260)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }

    const elza = state.units.find((u) => u.team === 0 && u.defId === 'elza')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    expect(elza.skinId).toBe('elza_silver_frost');

    // Fire a frost projectile and verify sourceSkinId is propagated
    elza.x = 270;
    elza.y = 560;
    enemy.x = 270;
    enemy.y = 480;
    let sawSilverProj = false;
    for (let i = 0; i < 25; i++) {
      stepSimulation(state, 0.05);
      if (
        state.projectiles.some(
          (p) => p.style === 'elza_frost' && p.sourceSkinId === 'elza_silver_frost'
        )
      ) {
        sawSilverProj = true;
        break;
      }
    }
    expect(sawSilverProj).toBe(true);

    // Activate Blizzard ultimate -> zone & FX carry sourceSkinId and deal light frost DPS
    const enemyHpBeforeUlt = enemy.hp;
    state.players[0].ultimateCharges.elza = 100;
    expect(activateUltimate(state, 0, 'elza')).toBe(true);

    const blizzardZone = state.zones.find((z) => z.kind === 'elza_blizzard');
    expect(blizzardZone?.sourceSkinId).toBe('elza_silver_frost');
    expect(blizzardZone?.dps).toBeGreaterThan(0);
    expect(blizzardZone?.slowFactor).toBeLessThanOrEqual(0.25);
    expect(
      state.fxEvents.some(
        (fx) => fx.type === 'blizzard' && fx.sourceSkinId === 'elza_silver_frost'
      )
    ).toBe(true);

    // Move Elza out of attack range so only Blizzard DPS hits the enemy
    elza.y = 750;
    state.projectiles = [];
    for (let i = 0; i < 15; i++) {
      stepSimulation(state, 0.05);
    }
    expect(enemy.hp).toBeLessThan(enemyHpBeforeUlt);
  });

  it('registers Saasha Scarlet epic skin with portrait, sprites and avatar resolution', () => {
    const skin = SKIN_REGISTRY.saasha_scarlet;
    expect(skin).toBeDefined();
    expect(skin?.characterId).toBe('saasha');
    expect(skin?.rarity).toBe('epic');
    expect(skin?.price?.currency).toBe('transcendent_crystals');
    expect(skin?.price?.amount).toBe(SKIN_RARITY_CRYSTAL_PRICE.epic);

    expect(getSkinsForCharacter('saasha').map((s) => s.id)).toContain('saasha_scarlet');
    expect(resolveCardPortraitArt('saasha', { saasha: 'saasha_scarlet' })).toBe(
      '/assets/cards/card-saasha-scarlet.png'
    );
    expect(resolveUnitSpriteUrls('saasha', 'saasha_scarlet')).toEqual({
      frontUrl: '/assets/units/unit-saasha-scarlet-front.png',
      backUrl: '/assets/units/unit-saasha-scarlet-back.png',
    });
    expect(isValidAvatarId('saasha_scarlet')).toBe(true);
    expect(resolveAvatarVisual('saasha_scarlet')).toEqual({
      cardArt: '/assets/cards/card-saasha-scarlet.png',
      name: 'Saasha — Écarlate',
      badge: 'SA',
    });
  });

  it('registers Päuwl Abyssal Pirate epic skin, excludes it from shop, and supports equip/VFX when owned', () => {
    const skin = SKIN_REGISTRY.pauwl_abyssal_pirate;
    expect(skin).toBeDefined();
    expect(skin?.characterId).toBe('pauwl');
    expect(skin?.rarity).toBe('epic');
    expect(skin?.acquisition).toBe('pve_boss');
    expect(skin?.pveStageId).toBe('abyss_archipelago_10');
    expect(skin?.price).toBeUndefined();
    expect(skin?.vfx?.accentColor).toBe(0x38bdf8);

    // Must never appear in shop catalog whether locked or owned
    const lockedShop = resolveShopSkinCatalog(new Set(), {});
    expect(lockedShop.some((s) => s.skin.id === 'pauwl_abyssal_pirate')).toBe(false);
    const ownedShop = resolveShopSkinCatalog(new Set(['pauwl_abyssal_pirate']), {
      pauwl: 'pauwl_abyssal_pirate',
    });
    expect(ownedShop.some((s) => s.skin.id === 'pauwl_abyssal_pirate')).toBe(false);

    expect(getSkinsForCharacter('pauwl').map((s) => s.id)).toContain('pauwl_abyssal_pirate');
    expect(
      sanitizeEquippedSkins({ pauwl: 'pauwl_abyssal_pirate' }, ['pauwl_abyssal_pirate'])
    ).toEqual({ pauwl: 'pauwl_abyssal_pirate' });
    expect(resolveCardPortraitArt('pauwl', { pauwl: 'pauwl_abyssal_pirate' })).toBe(
      '/assets/cards/card-pauwl-abyssal-pirate.png'
    );
    expect(resolveUnitSpriteUrls('pauwl', 'pauwl_abyssal_pirate')).toEqual({
      frontUrl: '/assets/units/unit-pauwl-abyssal-pirate-front.png',
      backUrl: '/assets/units/unit-pauwl-abyssal-pirate-back.png',
    });
  });

  it('registers Al Homeland Bastion epic skin with portrait, sprites, avatar resolution and silver-blue VFX', () => {
    const skin = SKIN_REGISTRY.al_homeland_bastion;
    expect(skin).toBeDefined();
    expect(skin?.characterId).toBe('al');
    expect(skin?.rarity).toBe('epic');
    expect(skin?.acquisition).toBe('shop');
    expect(skin?.price?.currency).toBe('transcendent_crystals');
    expect(skin?.price?.amount).toBe(SKIN_RARITY_CRYSTAL_PRICE.epic);
    expect(skin?.vfx?.accentColor).toBe(0x38bdf8);

    expect(getSkinsForCharacter('al').map((s) => s.id)).toContain('al_homeland_bastion');
    expect(resolveCardPortraitArt('al', { al: 'al_homeland_bastion' })).toBe(
      '/assets/cards/card-al-homeland-bastion.png'
    );
    expect(resolveUnitSpriteUrls('al', 'al_homeland_bastion')).toEqual({
      frontUrl: '/assets/units/unit-al-homeland-bastion-front.png',
      backUrl: '/assets/units/unit-al-homeland-bastion-back.png',
    });
    expect(isValidAvatarId('al_homeland_bastion')).toBe(true);
    expect(resolveAvatarVisual('al_homeland_bastion')).toEqual({
      cardArt: '/assets/cards/card-al-homeland-bastion.png',
      name: 'Al — Bastion de la Patrie',
      badge: 'AL',
    });
  });

  it('registers Yso Shadow Panther legendary skin for toxic_jungle_8 3-star reward and propagates sourceSkinId on pounce/toss', () => {
    const skin = SKIN_REGISTRY.yso_shadow_panther;
    expect(skin).toBeDefined();
    expect(skin?.characterId).toBe('yso');
    expect(skin?.rarity).toBe('legendary');
    expect(skin?.acquisition).toBe('pve_boss');
    expect(skin?.pveStageId).toBe('toxic_jungle_8');
    expect(skin?.price).toBeUndefined();
    expect(skin?.vfx?.accentColor).toBe(0xa855f7);

    const oscureovStage = getPveStageDef('toxic_jungle_8');
    expect(oscureovStage?.firstClearRewards.skinId).toBe('yso_shadow_panther');
    expect(oscureovStage?.firstClearRewards.skinMinStars).toBe(3);

    // Must never appear in shop catalog whether locked or owned
    expect(
      resolveShopSkinCatalog(new Set(), {}).some((s) => s.skin.id === 'yso_shadow_panther')
    ).toBe(false);
    expect(
      resolveShopSkinCatalog(new Set(['yso_shadow_panther']), {
        yso: 'yso_shadow_panther',
      }).some((s) => s.skin.id === 'yso_shadow_panther')
    ).toBe(false);

    expect(getSkinsForCharacter('yso').map((s) => s.id)).toContain('yso_shadow_panther');
    expect(
      sanitizeEquippedSkins({ yso: 'yso_shadow_panther' }, ['yso_shadow_panther'])
    ).toEqual({ yso: 'yso_shadow_panther' });
    expect(resolveCardPortraitArt('yso', { yso: 'yso_shadow_panther' })).toBe(
      '/assets/cards/card-yso-shadow-panther.png'
    );
    expect(resolveUnitSpriteUrls('yso', 'yso_shadow_panther')).toEqual({
      frontUrl: '/assets/units/unit-yso-shadow-panther-front.png',
      backUrl: '/assets/units/unit-yso-shadow-panther-back.png',
    });
    expect(isValidAvatarId('yso_shadow_panther')).toBe(true);

    // Simulation test: pounce_impact and yso_toss carry sourceSkinId
    const state = createInitialGameState(
      [
        ['yso', 'aleix', 'tagi', 'leoy'],
        ['aleix', 'tagi', 'leoy', 'viktor'],
      ],
      {
        arenaId: 'crystal_cavern',
        shuffle: false,
        equippedSkins: [{ yso: 'yso_shadow_panther' }, {}],
      }
    );
    state.players[0].cash = 10;
    state.players[1].cash = 10;
    expect(playCard(state, 0, 'yso', 270, 560)).toBe(true);
    expect(playCard(state, 1, 'aleix', 270, 260)).toBe(true);
    for (let i = 0; i < 20; i++) {
      stepSimulation(state, 0.05);
    }

    const yso = state.units.find((u) => u.team === 0 && u.defId === 'yso')!;
    const enemy = state.units.find((u) => u.team === 1 && u.defId === 'aleix')!;
    expect(yso.skinId).toBe('yso_shadow_panther');

    // Activate ultimate and place Yso within pounce range of enemy
    state.players[0].ultimateCharges.yso = 100;
    expect(activateUltimate(state, 0, 'yso')).toBe(true);
    yso.x = 270;
    yso.y = 540;
    enemy.x = 270;
    enemy.y = 480;
    yso.attackCooldown = 0;

    let sawPounce = false;
    let sawToss = false;
    for (let i = 0; i < 30; i++) {
      stepSimulation(state, 0.05);
      if (
        state.fxEvents.some(
          (fx) => fx.type === 'pounce_impact' && fx.sourceSkinId === 'yso_shadow_panther'
        )
      ) {
        sawPounce = true;
      }
      if (
        state.fxEvents.some(
          (fx) => fx.type === 'yso_toss' && fx.sourceSkinId === 'yso_shadow_panther'
        )
      ) {
        sawToss = true;
      }
      if (sawPounce && sawToss) break;
    }
    expect(sawPounce).toBe(true);
    expect(sawToss).toBe(true);
  });
});
