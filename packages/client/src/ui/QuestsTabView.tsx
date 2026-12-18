import { useCallback, useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  type QuestClaimResponse,
  type QuestView,
  type QuestsResponse,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { claimQuestApi, fetchQuestsApi } from '../net/questsApi';
import { AudioToggleButton } from './AudioToggleButton';
import {
  ChestIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { SegmentedControl } from './MobileMenuPrimitives';
import { useRewardFeedback } from './RewardFeedbackProvider';

interface QuestsTabViewProps {
  onBack: () => void;
  embedded?: boolean;
  onQuestClaimed?: () => void;
}

type QuestsSubTab = 'daily' | 'milestone';

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s
    .toString()
    .padStart(2, '0')}`;
}

function QuestCard({
  quest,
  index = 0,
  claimingId,
  onClaim,
}: {
  quest: QuestView;
  index?: number;
  claimingId: string | null;
  onClaim: (questId: string) => void;
}) {
  const pct = Math.min(
    100,
    Math.round((quest.progress / Math.max(1, quest.target)) * 100)
  );
  const isClaiming = claimingId === quest.id;
  const readyToClaim = quest.completed && !quest.claimed;

  return (
    <div
      style={{ ['--stagger-delay' as string]: `${Math.min(index, 8) * 32}ms` }}
      className={[
        'mobile-bevel-panel p-3 space-y-2 ui-stagger-item',
        readyToClaim ? 'border-[#f7d18a]' : '',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h4 className="font-royal font-black text-sm text-[#fff5dd] leading-snug">
            {quest.title}
          </h4>
          <p className="text-xs text-[#b8c6d0] leading-snug">{quest.description}</p>
        </div>

        <span className="font-royal font-black text-xs text-[#f7d18a] tabular-nums shrink-0">
          {quest.progress}/{quest.target}
        </span>
      </div>

      {/* Barre de progression */}
      <div className="h-1.5 w-full rounded-full bg-[#091522] border border-[#61543f] overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            background: quest.completed
              ? 'linear-gradient(90deg, #22C55E, #f7d18a)'
              : `linear-gradient(90deg, #0AC8B9, ${quest.accentColor})`,
          }}
        />
      </div>

      {/* Récompenses + action */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
        <div className="flex items-center gap-3 flex-wrap text-xs font-bold">
          {quest.reward.royalGold > 0 && (
            <span className="inline-flex items-center gap-1 text-[#f7d18a] tabular-nums">
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              +{quest.reward.royalGold}
            </span>
          )}
          {quest.reward.transcendentCrystals > 0 && (
            <span className="inline-flex items-center gap-1 text-[#76e8c6] tabular-nums">
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              +{quest.reward.transcendentCrystals}
            </span>
          )}
          {quest.reward.xp > 0 && (
            <span className="text-[#fff5dd] tabular-nums">
              +{quest.reward.xp} XP
            </span>
          )}
          {quest.reward.chestTier && (
            <span className="inline-flex items-center gap-1 text-[#FDE68A]">
              <ChestIcon tier={quest.reward.chestTier} className="w-4 h-4 shrink-0" />
              {CHEST_TIER_LABELS[quest.reward.chestTier]}
            </span>
          )}
        </div>

        {quest.claimed ? (
          <span className="font-royal font-black text-[10.5px] uppercase text-[#4ADE80] shrink-0">
            Réclamée ✓
          </span>
        ) : readyToClaim ? (
          <button
            type="button"
            disabled={isClaiming || claimingId !== null}
            onClick={() => onClaim(quest.id)}
            className="mobile-crown-btn px-3.5 py-1.5 font-royal font-black text-[11px] uppercase cursor-pointer disabled:opacity-60 shrink-0"
          >
            {isClaiming ? '…' : 'Réclamer'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function QuestsTabView({
  onBack,
  embedded = false,
  onQuestClaimed,
}: QuestsTabViewProps) {
  const { profile, refreshProfile } = useProfile();
  const { triggerRewardFly, triggerCelebrationBurst } = useRewardFeedback();
  const [subTab, setSubTab] = useState<QuestsSubTab>('daily');
  const [data, setData] = useState<QuestsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [lastClaim, setLastClaim] = useState<QuestClaimResponse | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadQuests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchQuestsApi();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger les quêtes.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuests();
  }, [loadQuests, profile?.id]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleClaim = async (questId: string) => {
    if (claimingId) return;
    setClaimingId(questId);
    setError(null);
    try {
      const res = await claimQuestApi(questId);
      audioEngine.playChestOpen(
        res.grantedDailyBonusChest?.tier ?? res.grantedChest?.tier ?? 'gold'
      );
      setData(res.quests);
      setLastClaim(res);
      triggerCelebrationBurst(undefined, undefined, 'gold');
      if (res.reward.royalGold > 0) {
        triggerRewardFly({ currency: 'gold', count: 5 });
      }
      if (res.reward.transcendentCrystals > 0) {
        triggerRewardFly({ currency: 'crystals', count: 4 });
      }
      await refreshProfile();
      onQuestClaimed?.();
    } catch (err) {
      audioEngine.playUiError();
      setError(
        err instanceof Error ? err.message : 'Impossible de réclamer la quête.'
      );
    } finally {
      setClaimingId(null);
    }
  };

  const dailyQuests = (data?.quests ?? []).filter((q) => q.category === 'daily');
  const activeDailyQuests = dailyQuests.filter((q) => !q.claimed);
  const milestoneQuests = (data?.quests ?? []).filter(
    (q) => q.category === 'milestone'
  );
  const activeMilestoneQuests = milestoneQuests.filter((q) => !q.claimed);

  return (
    <div className="space-y-3">
      {!embedded && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClose();
                onBack();
              }}
              className="mobile-bevel-panel px-2.5 py-1.5 font-royal font-black text-[11px] uppercase text-[#f7d18a] cursor-pointer shrink-0"
            >
              ← Retour
            </button>
            <h2 className="font-royal font-black text-lg sm:text-xl tracking-wider text-[#fff5dd] uppercase truncate">
              Quêtes
            </h2>
          </div>
          <AudioToggleButton />
        </div>
      )}

      <SegmentedControl
        label="Catégorie de quêtes"
        options={[
          { id: 'daily', label: 'Journalières' },
          { id: 'milestone', label: 'Exploits' },
        ]}
        value={subTab}
        onChange={setSubTab}
        size="sm"
      />

      {lastClaim && (
        <div className="rounded-xl bg-[#102c30] border border-[#486e65] p-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-black text-xs uppercase text-[#76e8c6]">
              Récompense récupérée !
            </span>
            <button
              type="button"
              onClick={() => setLastClaim(null)}
              className="text-xs text-[#b8c6d0] hover:text-white px-1 cursor-pointer"
              aria-label="Fermer"
            >
              ×
            </button>
          </div>
          <p className="text-xs text-[#fff5dd]">
            +{lastClaim.reward.royalGold} Or Royal
            {lastClaim.reward.transcendentCrystals > 0
              ? `, +${lastClaim.reward.transcendentCrystals} Cristaux`
              : ''}
            {lastClaim.reward.xp > 0 ? `, +${lastClaim.reward.xp} XP` : ''}
            {lastClaim.grantedChest
              ? ` · ${CHEST_TIER_LABELS[lastClaim.grantedChest.tier]}`
              : ''}
            {lastClaim.grantedDailyBonusChest
              ? ` · Bonus 3/3 : ${CHEST_TIER_LABELS[lastClaim.grantedDailyBonusChest.tier]}`
              : ''}
          </p>
        </div>
      )}

      {error && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold">
          {error}
        </div>
      )}

      {loading && (
        <div className="mobile-bevel-panel p-5 text-center text-xs text-[#b8c6d0]">
          Chargement…
        </div>
      )}

      {!loading && data && subTab === 'daily' && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#76e8c6]">
              Bonus du jour
            </span>
            <span className="font-royal font-bold text-[10.5px] text-[#b8c6d0] tabular-nums">
              {formatCountdown(data.dailyResetAt, nowMs)}
            </span>
          </div>

          {/* Barre Bonus 3/3 -> Coffre d'Argent */}
          <div
            className={[
              'rounded-xl px-3 py-2.5 border flex items-center gap-2.5',
              data.dailyBonus.granted
                ? 'bg-[#102c30] border-[#4ADE80]/70'
                : 'bg-[#091522] border-[#806444]',
            ].join(' ')}
          >
            <ChestIcon tier={data.dailyBonus.chestTier} className="w-6 h-6 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-royal font-black uppercase">
                <span className={data.dailyBonus.granted ? 'text-[#4ADE80]' : 'text-[#fff5dd]'}>
                  {data.dailyBonus.granted
                    ? "Coffre d'Argent offert ✓"
                    : "Bonus 3/3 · Coffre d'Argent"}
                </span>
                <span className="text-[#f7d18a] tabular-nums shrink-0">
                  {data.dailyBonus.claimedCount}/{data.dailyBonus.requiredCount}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {Array.from({ length: data.dailyBonus.requiredCount }).map((_, idx) => {
                  const filled = idx < data.dailyBonus.claimedCount;
                  return (
                    <div
                      key={idx}
                      className={[
                        'h-1.5 rounded-full transition-all',
                        filled
                          ? data.dailyBonus.granted
                            ? 'bg-[#4ADE80]'
                            : 'bg-[#f7d18a]'
                          : 'bg-[#040b12] border border-[#61543f]',
                      ].join(' ')}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {activeDailyQuests.length === 0 ? (
            <div className="mobile-bevel-panel p-4 text-center text-xs text-[#b8c6d0]">
              Toutes les quêtes du jour sont terminées.
            </div>
          ) : (
            <div className="space-y-2">
              {activeDailyQuests.map((q, idx) => (
                <QuestCard
                  key={q.id}
                  quest={q}
                  index={idx}
                  claimingId={claimingId}
                  onClaim={(id) => void handleClaim(id)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && data && subTab === 'milestone' && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-royal font-black text-xs uppercase tracking-wider text-[#f7d18a]">
              Exploits Permanents
            </span>
            <span className="text-[11px] text-[#b8c6d0] tabular-nums">
              {data.milestoneSummary
                ? `${data.milestoneSummary.claimedTiers}/${data.milestoneSummary.totalTiers}`
                : `${milestoneQuests.filter((q) => q.claimed).length}/${milestoneQuests.length}`}
            </span>
          </div>

          {activeMilestoneQuests.length === 0 ? (
            <div className="mobile-bevel-panel p-4 text-center text-xs text-[#b8c6d0]">
              Tous les exploits sont terminés !
            </div>
          ) : (
            <div className="space-y-2">
              {activeMilestoneQuests.map((q, idx) => (
                <QuestCard
                  key={q.id}
                  quest={q}
                  index={idx}
                  claimingId={claimingId}
                  onClaim={(id) => void handleClaim(id)}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
