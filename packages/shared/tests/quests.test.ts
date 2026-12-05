import { describe, expect, it } from 'vitest';
import {
  QUEST_REGISTRY,
  getDailyQuests,
  getMilestoneQuests,
  getQuestDef,
  isDifficultyAtLeast,
} from '../src/index.js';

describe('Quests registry & difficulty helpers', () => {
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

  it('separates daily quests from permanent milestone quests including 100% Goblin Glade', () => {
    const daily = getDailyQuests();
    const milestones = getMilestoneQuests();
    expect(daily.length).toBe(4);
    expect(milestones.length).toBe(6);

    const glade100 = getQuestDef('milestone_goblin_glade_100');
    expect(glade100?.category).toBe('milestone');
    expect(glade100?.target).toBe(15);
    expect(glade100?.reward.chestTier).toBe('obsidian');
    expect(glade100?.reward.transcendentCrystals).toBe(20);
    expect(glade100?.reward.royalGold).toBe(600);
  });

  it('evaluates bot difficulty ordering accurately', () => {
    expect(isDifficultyAtLeast('chill', 'normal')).toBe(false);
    expect(isDifficultyAtLeast('normal', 'normal')).toBe(true);
    expect(isDifficultyAtLeast('hard', 'normal')).toBe(true);
    expect(isDifficultyAtLeast('god', 'normal')).toBe(true);
  });
});
