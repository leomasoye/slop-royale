import { describe, expect, it } from 'vitest';
import {
  CARD_MAX_LEVEL,
  DECK_SIZE,
  INVENTORY_ITEM_REGISTRY,
  KEY_ITEM_IDS,
  NORMALIZED_CARD_LEVEL,
  PLAYER_MAX_LEVEL,
  PLAYER_XP_THRESHOLDS,
  STARTER_CARD_IDS,
  canUpgradeCard,
  createInitialGameState,
  getAllKeyItemDefs,
  getCardStatMultiplier,
  getCardUpgradeCost,
  getCharacterDef,
  getExpectedCardLevelForPlayerLevel,
  getInventoryItemCount,
  getPlayerLevelFromXp,
  getPlayerXpProgress,
  getScaledCharacterStats,
  getTotalKeyCount,
  getTowerDamageForPlayerLevel,
  getTowerMaxHpForPlayerLevel,
  isValidDeck,
  isValidInventoryItemId,
  playCard,
  sanitizeDeck,
  stepSimulation,
  toKeyCounts,
} from '../src/index.js';

describe('progression & scaling', () => {
  it('computes player level 1..25 monotonically from XP thresholds', () => {
    expect(PLAYER_MAX_LEVEL).toBe(25);
    expect(PLAYER_XP_THRESHOLDS).toHaveLength(PLAYER_MAX_LEVEL);
    expect(getPlayerLevelFromXp(0)).toBe(1);
    expect(getPlayerLevelFromXp(49)).toBe(1);
    expect(getPlayerLevelFromXp(50)).toBe(2);
    expect(getPlayerLevelFromXp(12500)).toBe(15);
    expect(getPlayerLevelFromXp(83500)).toBe(25);
    expect(getPlayerLevelFromXp(999999)).toBe(25);

    const progress = getPlayerXpProgress(100);
    expect(progress.level).toBe(2);
    expect(progress.xpIntoLevel).toBe(50);
    expect(progress.xpForNextLevel).toBe(100);
    expect(progress.progressRatio).toBeCloseTo(0.5, 4);
    expect(progress.isMaxLevel).toBe(false);

    const lv15Progress = getPlayerXpProgress(15000);
    expect(lv15Progress.level).toBe(15);
    expect(lv15Progress.isMaxLevel).toBe(false);

    const maxProgress = getPlayerXpProgress(90000);
    expect(maxProgress.level).toBe(25);
    expect(maxProgress.isMaxLevel).toBe(true);
    expect(maxProgress.progressRatio).toBe(1);
  });

  it('scales tower HP/damage, card stats, and expected card level mapping accurately', () => {
    expect(getTowerMaxHpForPlayerLevel(1)).toBe(2500);
    expect(getTowerMaxHpForPlayerLevel(15)).toBe(4600);
    expect(getTowerMaxHpForPlayerLevel(25)).toBe(6100);
    expect(getTowerDamageForPlayerLevel(1)).toBe(90);
    expect(getTowerDamageForPlayerLevel(15)).toBe(153);
    expect(getTowerDamageForPlayerLevel(25)).toBe(198);

    expect(getExpectedCardLevelForPlayerLevel(1)).toBe(1);
    expect(getExpectedCardLevelForPlayerLevel(14)).toBe(6);
    expect(getExpectedCardLevelForPlayerLevel(15)).toBe(6);
    expect(getExpectedCardLevelForPlayerLevel(25)).toBe(10);

    expect(getCardStatMultiplier(1)).toBe(1);
    expect(getCardStatMultiplier(10)).toBeCloseTo(Math.pow(1.08, 9), 6);

    const tagi = getCharacterDef('tagi');
    const lv1 = getScaledCharacterStats(tagi, 1);
    const lv5 = getScaledCharacterStats(tagi, 5);
    expect(lv1.hp).toBe(tagi.stats.hp);
    expect(lv1.damage).toBe(tagi.stats.damage);
    expect(lv5.hp).toBe(Math.round(tagi.stats.hp * Math.pow(1.08, 4)));
    expect(lv5.damage).toBe(Math.round(tagi.stats.damage * Math.pow(1.08, 4)));
  });

  it('validates card upgrade costs and eligibility across levels', () => {
    const lv1Cost = getCardUpgradeCost(1);
    expect(lv1Cost).toEqual({ copies: 2, royalGold: 20, xpGain: 10 });
    expect(getCardUpgradeCost(CARD_MAX_LEVEL)).toBeNull();

    expect(canUpgradeCard({ level: 1, copies: 2 }, 20)).toBe(true);
    expect(canUpgradeCard({ level: 1, copies: 1 }, 20)).toBe(false);
    expect(canUpgradeCard({ level: 1, copies: 2 }, 19)).toBe(false);
    expect(canUpgradeCard({ level: 10, copies: 999 }, 99999)).toBe(false);
  });

  it('enforces card ownership in isValidDeck and sanitizeDeck', () => {
    const owned = new Set(STARTER_CARD_IDS);
    expect(isValidDeck(['tagi', 'leoy', 'aleix', 'viktor'], owned)).toBe(true);
    expect(isValidDeck(['tagi', 'leoy', 'aleix', 'drogon'], owned)).toBe(false);

    const sanitized = sanitizeDeck(['drogon', 'antonn', 'tagi', 'leoy'], owned);
    expect(sanitized).toHaveLength(DECK_SIZE);
    expect(sanitized.every((id) => owned.has(id))).toBe(true);
    expect(sanitized).toContain('tagi');
    expect(sanitized).toContain('leoy');
  });

  it('applies card/tower levels when normalizeLevels is false and forces level 1 when true', () => {
    const tagi = getCharacterDef('tagi');
    const scaledLv5 = getScaledCharacterStats(tagi, 5);

    const scaledState = createInitialGameState(
      [
        ['tagi', 'leoy', 'aleix', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      {
        shuffle: false,
        normalizeLevels: false,
        playerLevels: [10, 1],
        cardLevels: [{ tagi: 5 }, { tagi: 1 }],
      }
    );

    expect(scaledState.towers[0].maxHp).toBe(getTowerMaxHpForPlayerLevel(10));
    expect(scaledState.towers[1].maxHp).toBe(getTowerMaxHpForPlayerLevel(1));
    expect(playCard(scaledState, 0, 'tagi', 270, 600)).toBe(true);
    for (let i = 0; i < 20; i++) stepSimulation(scaledState, 0.05);
    expect(scaledState.units[0]?.level).toBe(5);
    expect(scaledState.units[0]?.maxHp).toBe(scaledLv5.hp);

    const normalizedState = createInitialGameState(
      [
        ['tagi', 'leoy', 'aleix', 'viktor'],
        ['tagi', 'leoy', 'aleix', 'viktor'],
      ],
      {
        shuffle: false,
        normalizeLevels: true,
        playerLevels: [15, 15],
        cardLevels: [{ tagi: 10 }, { tagi: 10 }],
      }
    );

    expect(normalizedState.towers[0].maxHp).toBe(getTowerMaxHpForPlayerLevel(1));
    expect(playCard(normalizedState, 0, 'tagi', 270, 600)).toBe(true);
    for (let i = 0; i < 20; i++) stepSimulation(normalizedState, 0.05);
    expect(normalizedState.units[0]?.level).toBe(NORMALIZED_CARD_LEVEL);
    expect(normalizedState.units[0]?.maxHp).toBe(tagi.stats.hp);
  });

  it('registers keys and computes inventory counts accurately', () => {
    expect(KEY_ITEM_IDS).toEqual(['upgrade_key', 'choice_key', 'crystal_key']);
    expect(getAllKeyItemDefs()).toHaveLength(3);
    expect(isValidInventoryItemId('upgrade_key')).toBe(true);
    expect(isValidInventoryItemId('choice_key')).toBe(true);
    expect(isValidInventoryItemId('crystal_key')).toBe(true);
    expect(isValidInventoryItemId('unknown_item')).toBe(false);
    expect(INVENTORY_ITEM_REGISTRY.crystal_key.mandatoryForCrystal).toBe(true);

    const inv = [
      { itemId: 'upgrade_key' as const, quantity: 2, updatedAt: 100 },
      { itemId: 'crystal_key' as const, quantity: 1, updatedAt: 200 },
    ];
    expect(getInventoryItemCount(inv, 'upgrade_key')).toBe(2);
    expect(getInventoryItemCount(inv, 'choice_key')).toBe(0);
    expect(getInventoryItemCount(inv, 'crystal_key')).toBe(1);
    expect(toKeyCounts(inv)).toEqual({
      upgrade_key: 2,
      choice_key: 0,
      crystal_key: 1,
    });
    expect(getTotalKeyCount(inv)).toBe(3);
    expect(getTotalKeyCount(null)).toBe(0);
  });
});
