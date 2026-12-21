import { useEffect, useState } from 'react';
import { DAILY_QUEST_COUNT, type QuestsResponse } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { fetchQuestsApi } from '../net/questsApi';
import { RoyalNotifSeal } from './MobileMenuPrimitives';

interface QuestsBannerWidgetProps {
  onOpenQuests: () => void;
}

export function QuestsBannerWidget({ onOpenQuests }: QuestsBannerWidgetProps) {
  const { profile } = useProfile();
  const [questsData, setQuestsData] = useState<QuestsResponse | null>(null);

  useEffect(() => {
    let active = true;
    void fetchQuestsApi()
      .then((res) => {
        if (active) setQuestsData(res);
      })
      .catch(() => {
        // Silent fallback if server is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, [profile?.id, profile?.xp, profile?.trophies, profile?.royalGold]);

  const claimableCount = questsData?.claimableCount ?? 0;
  const dailyDone = questsData
    ? questsData.quests.filter((q) => q.category === 'daily' && q.completed).length
    : 0;
  const dailyTotal = questsData
    ? questsData.quests.filter((q) => q.category === 'daily').length
    : DAILY_QUEST_COUNT;
  const milestoneDone =
    questsData?.milestoneSummary?.claimedTiers ??
    (questsData
      ? questsData.quests.filter((q) => q.category === 'milestone' && q.completed).length
      : 0);
  const milestoneTotal =
    questsData?.milestoneSummary?.totalTiers ??
    (questsData
      ? questsData.quests.filter((q) => q.category === 'milestone').length
      : 6);

  return (
    <button
      type="button"
      onClick={() => {
        audioEngine.playUiClick();
        onOpenQuests();
      }}
      className={[
        'w-full royal-wood-panel rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition cursor-pointer group',
        claimableCount > 0
          ? 'border-[#FACC15] shadow-[0_0_16px_rgba(250,204,21,0.22)]'
          : 'hover:border-[#C8AA6E]',
      ].join(' ')}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-xl royal-stone-bar border border-[#C8AA6E]/70 flex items-center justify-center shrink-0 relative">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
            <path
              d="M6 4.5H16.5C17.6 4.5 18.5 5.4 18.5 6.5V17.5C18.5 18.6 17.6 19.5 16.5 19.5H6C4.9 19.5 4 18.6 4 17.5V6.5C4 5.4 4.9 4.5 6 4.5Z"
              stroke="#C8AA6E"
              strokeWidth="1.8"
            />
            <path
              d="M8 9H14.5M8 12.5H14.5M8 16H12"
              stroke="#0AC8B9"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          {claimableCount > 0 && (
            <RoyalNotifSeal
              count={claimableCount}
              variant="ruby"
              className="absolute -top-2 -right-2 z-10"
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="font-royal font-black text-xs uppercase tracking-wider text-[#FAF0D7] truncate">
            Quêtes Royales
          </div>
          <div className="text-[10.5px] text-[#A09B8C] truncate tabular-nums">
            Journalières {dailyDone}/{dailyTotal} · Exploits {milestoneDone}/{milestoneTotal}
          </div>
        </div>
      </div>

      {claimableCount > 0 ? (
        <span className="px-2.5 py-1.5 rounded-xl royal-gold-btn font-royal font-black text-[10.5px] uppercase shrink-0">
          Réclamer ({claimableCount})
        </span>
      ) : (
        <span className="px-2.5 py-1.5 rounded-xl royal-stone-bar font-royal font-black text-[10.5px] uppercase text-[#C8AA6E] group-hover:text-[#FAF0D7] shrink-0">
          Voir →
        </span>
      )}
    </button>
  );
}
