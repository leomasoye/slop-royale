import { describe, expect, it } from 'vitest';
import {
  DAILY_ACTION_QUESTS,
  DAILY_MATCH_QUESTS,
  DAILY_QUEST_COUNT,
  MILESTONE_CHAINS,
  PLAYER_MAX_LEVEL,
  QUEST_REGISTRY,
  computeDailyQuestDelta,
  generateDailyQuests,
  getDailyQuests,
  getMilestoneQuests,
  getQuestDef,
  isDifficultyAtLeast,
  resolveActiveMilestoneQuests,
  type PlayerMatchStats,
} from '../src/index.js';

function makeStats(overrides: Partial<PlayerMatchStats> = {}): PlayerMatchStats {
  return {
    cardsPlayed: 0,
    bronzeSpent: 0,
    totalDamageDealt: 0,
    totalDamageTanked: 0,
    totalHealingDone: 0,
    towerDamageDealt: 0,
    unitsKilled: 0,
    ultimatesUsed: 0,
    byUnit: {},
    ...overrides,
  };
}

describe('Quests registry, daily rotation & delta helpers', () => {
  it('defines unique quest IDs with valid targets and non-negative rewards', () => {
    const ids = new Set(QUEST_REGISTRY.map((q) => q.id));
    expect(ids.size).toBe(QUEST_REGISTRY.length);
    for (const q of QUEST_REGISTRY) {
      expect(q.target).toBeGreaterThan(0);
      expect(q.reward.royalGold).toBeGreaterThanOrEqual(0);
      expect(q.reward.transcendentCrystals).toBeGreaterThanOrEqual(0);
      expect(q.reward.xp).toBeGreaterThanOrEqual(0);
      expect(getQuestDef(q.id)?.id).toBe(q.id);
    }
  });

  it('separates daily static quests from adaptive permanent milestone chains (6 chains, 25 tiers)', () => {
    const daily = getDailyQuests();
    const milestones = getMilestoneQuests();
    expect(daily.length).toBe(
      DAILY_ACTION_QUESTS.length + DAILY_MATCH_QUESTS.length
    );
    expect(MILESTONE_CHAINS).toHaveLength(6);
    expect(milestones.length).toBe(25);

    const maxLevelQuest = getQuestDef('milestone_reach_level_25');
    expect(maxLevelQuest?.target).toBe(PLAYER_MAX_LEVEL);
    expect(maxLevelQuest?.description).toContain('(25)');
    expect(maxLevelQuest?.tier).toBe(6);
    expect(maxLevelQuest?.totalTiers).toBe(6);

    const glade100 = getQuestDef('milestone_goblin_glade_100');
    expect(glade100?.category).toBe('milestone');
    expect(glade100?.target).toBe(15);
    expect(glade100?.reward.chestTier).toBe('obsidian');
    expect(glade100?.reward.transcendentCrystals).toBe(20);
    expect(glade100?.reward.royalGold).toBe(600);

    const cavern100 = getQuestDef('milestone_crystal_cavern_100');
    expect(cavern100?.target).toBe(21);
    expect(cavern100?.tier).toBe(2);
    expect(cavern100?.totalTiers).toBe(2);
  });

  it('resolves active milestone tiers adaptively as previous tiers are claimed', () => {
    const initial = resolveActiveMilestoneQuests(new Set());
    expect(initial).toHaveLength(6);
    expect(initial.map((q) => q.id)).toEqual([
      'milestone_goblin_glade_100',
      'milestone_defeat_goblin_king',
      'milestone_reach_bronze_league',
      'milestone_unlock_6_cards',
      'milestone_upgrade_card_lv3',
      'milestone_reach_level_5',
    ]);

    const afterWorld1AndBronze = resolveActiveMilestoneQuests(
      new Set(['milestone_goblin_glade_100', 'milestone_reach_bronze_league'])
    );
    expect(afterWorld1AndBronze.map((q) => q.id)).toEqual([
      'milestone_crystal_cavern_100',
      'milestone_defeat_goblin_king',
      'milestone_reach_iron_league',
      'milestone_unlock_6_cards',
      'milestone_upgrade_card_lv3',
      'milestone_reach_level_5',
    ]);

    // When all tiers in a chain are claimed, it keeps the final tier
    const allLeagueClaimed = resolveActiveMilestoneQuests(
      new Set([
        'milestone_reach_bronze_league',
        'milestone_reach_iron_league',
        'milestone_reach_royal_gold_league',
        'milestone_reach_obsidian_league',
        'milestone_reach_transcendent_league',
      ])
    );
    expect(allLeagueClaimed.find((q) => q.chainId === 'ranked_league')?.id).toBe(
      'milestone_reach_transcendent_league'
    );
  });

  it('generates exactly 3 deterministic daily quests that rotate across days and respect eligible cards', () => {
    const day1 = generateDailyQuests('2026-12-06', 'user-1', ['tagi', 'leoy']);
    const day1Again = generateDailyQuests('2026-12-06', 'user-1', [
      'leoy',
      'tagi',
    ]);
    expect(day1).toHaveLength(DAILY_QUEST_COUNT);
    expect(day1.map((q) => q.id)).toEqual(day1Again.map((q) => q.id));
    expect(day1[0]!.id).toMatch(/^daily_char_(damage|deploy|kills|ult)_(tagi|leoy)$/);
    expect(day1[1]!.condition).toBeDefined();
    expect(day1[2]!.condition).toBeDefined();

    // Across a 14-day window, daily quests vary
    const uniqueSets = new Set<string>();
    for (let d = 1; d <= 14; d++) {
      const dateStr = `2026-12-${String(d).padStart(2, '0')}`;
      const qs = generateDailyQuests(dateStr, 'user-1', [
        'tagi',
        'leoy',
        'aleix',
        'viktor',
      ]);
      uniqueSets.add(qs.map((q) => q.id).join(','));
    }
    expect(uniqueSets.size).toBeGreaterThan(5);
  });

  it('resolves dynamic character daily quest IDs via getQuestDef', () => {
    const q = getQuestDef('daily_char_ult_tagi');
    expect(q).toBeDefined();
    expect(q?.category).toBe('daily');
    expect(q?.target).toBe(3);
    expect(q?.condition).toEqual({ kind: 'char_ult', characterId: 'tagi' });
    expect(getQuestDef('daily_char_ult_unknown')).toBeUndefined();
  });

  it('computes deltas for character, combat action, and match objective quests', () => {
    const stats = makeStats({
      cardsPlayed: 14,
      bronzeSpent: 48,
      totalDamageDealt: 4500,
      towerDamageDealt: 1200,
      unitsKilled: 9,
      ultimatesUsed: 4,
      totalDamageTanked: 3800,
      byUnit: {
        tagi: {
          cardsPlayed: 4,
          damageDealt: 1850,
          damageTanked: 300,
          healingDone: 0,
          towerDamage: 400,
          kills: 3,
          ultimatesUsed: 2,
        },
      },
    });

    expect(
      computeDailyQuestDelta(getQuestDef('daily_char_damage_tagi')!, {
        mode: 'solo',
        outcome: 'victory',
        stats,
      })
    ).toBe(1850);
    expect(
      computeDailyQuestDelta(getQuestDef('daily_char_ult_tagi')!, {
        mode: 'solo',
        outcome: 'victory',
        stats,
      })
    ).toBe(2);
    expect(
      computeDailyQuestDelta(getQuestDef('daily_cast_ultimates')!, {
        mode: 'ranked',
        outcome: 'defeat',
        stats,
      })
    ).toBe(4);
    expect(
      computeDailyQuestDelta(getQuestDef('daily_deploy_troops')!, {
        mode: 'quick',
        outcome: 'victory',
        stats,
      })
    ).toBe(14);
    expect(
      computeDailyQuestDelta(getQuestDef('daily_win_vs_knight_plus')!, {
        mode: 'solo',
        outcome: 'victory',
        botDifficulty: 'chill',
        stats,
      })
    ).toBe(0);
    expect(
      computeDailyQuestDelta(getQuestDef('daily_win_vs_knight_plus')!, {
        mode: 'solo',
        outcome: 'victory',
        botDifficulty: 'normal',
        stats,
      })
    ).toBe(1);
  });

  it('evaluates bot difficulty ordering accurately', () => {
    expect(isDifficultyAtLeast('chill', 'normal')).toBe(false);
    expect(isDifficultyAtLeast('normal', 'normal')).toBe(true);
    expect(isDifficultyAtLeast('hard', 'normal')).toBe(true);
    expect(isDifficultyAtLeast('god', 'normal')).toBe(true);
  });
});
