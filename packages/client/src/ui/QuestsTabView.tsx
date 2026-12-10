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
import { useRewardFeedback } from './RewardFeedbackProvider';

interface QuestsTabViewProps {
  onBack: () => void;
}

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
  const isFeatured = Boolean(quest.featured);
  const isClaiming = claimingId === quest.id;
  const readyToClaim = quest.completed && !quest.claimed;

  return (
    <div
      style={{ ['--stagger-delay' as string]: `${Math.min(index, 8) * 40}ms` }}
      className={[
        'rounded-2xl p-3.5 space-y-2.5 border transition-all ui-stagger-item',
        readyToClaim
          ? 'bg-[#0C1D2E]/95 border-[#FACC15] shadow-[0_0_16px_rgba(250,204,21,0.2)]'
          : isFeatured
            ? 'bg-[#0A1F1D]/90 border-[#4ADE80]/65'
            : 'royal-parchment border-[#785A28]/75',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="px-1.5 py-0.5 rounded font-royal font-black text-[9px] uppercase tracking-wider border"
              style={{
                color: quest.accentColor,
                borderColor: `${quest.accentColor}66`,
                backgroundColor: '#060D1A',
              }}
            >
              {quest.badgeLabel}
            </span>
            {quest.tier && quest.totalTiers && quest.totalTiers > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-[#091428] border border-[#C8AA6E]/55 font-royal font-black text-[9px] uppercase text-[#C8AA6E] tabular-nums">
                Palier {quest.tier}/{quest.totalTiers}
              </span>
            )}
            {isFeatured && (
              <span className="px-1.5 py-0.5 rounded bg-[#14532D]/90 border border-[#4ADE80]/70 font-royal font-black text-[9px] uppercase text-[#DCFCE7]">
                Grosse Récompense
              </span>
            )}
          </div>
          <h4 className="font-royal font-black text-sm text-[#FAF0D7] leading-snug">
            {quest.title}
          </h4>
          <p className="text-xs text-[#A09B8C] leading-snug">{quest.description}</p>
        </div>

        <span className="font-royal font-black text-xs text-[#C8AA6E] tabular-nums shrink-0">
          {quest.progress} / {quest.target}
        </span>
      </div>

      {/* Barre de progression */}
      <div className="h-2 w-full rounded-full bg-[#050B16] border border-[#785A28]/70 overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            background: quest.completed
              ? 'linear-gradient(90deg, #22C55E, #FACC15)'
              : `linear-gradient(90deg, #0AC8B9, ${quest.accentColor})`,
          }}
        />
      </div>

      {/* Récompenses + bouton action */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {quest.reward.royalGold > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#091428] border border-[#C8AA6E]/60 text-[11px] font-bold text-[#FACC15] tabular-nums">
              <RoyalGoldIcon className="w-3.5 h-3.5 shrink-0" />
              +{quest.reward.royalGold}
            </span>
          )}
          {quest.reward.transcendentCrystals > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#091428] border border-[#0AC8B9]/60 text-[11px] font-bold text-[#67E8F9] tabular-nums">
              <TranscendentCrystalIcon className="w-3.5 h-3.5 shrink-0" />
              +{quest.reward.transcendentCrystals}
            </span>
          )}
          {quest.reward.xp > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#091428] border border-[#785A28]/60 text-[11px] font-bold text-[#E2E8F0] tabular-nums">
              +{quest.reward.xp} XP
            </span>
          )}
          {quest.reward.chestTier && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#091428] border border-[#F59E0B]/60 text-[11px] font-bold text-[#FDE68A]">
              <ChestIcon tier={quest.reward.chestTier} className="w-4 h-4 shrink-0" />
              {CHEST_TIER_LABELS[quest.reward.chestTier]}
            </span>
          )}
        </div>

        {quest.claimed ? (
          <span className="px-3 py-1.5 rounded-xl royal-stone-bar font-royal font-black text-[10.5px] uppercase text-[#4ADE80] shrink-0">
            Réclamée ✓
          </span>
        ) : readyToClaim ? (
          <button
            type="button"
            disabled={isClaiming || claimingId !== null}
            onClick={() => onClaim(quest.id)}
            className="px-3.5 py-1.5 rounded-xl royal-gold-btn font-royal font-black text-[11px] uppercase cursor-pointer disabled:opacity-60 shrink-0"
          >
            {isClaiming ? 'Validation…' : 'Réclamer'}
          </button>
        ) : (
          <span className="px-2.5 py-1 rounded-xl royal-stone-bar font-royal font-bold text-[10px] uppercase text-[#64748B] shrink-0">
            En cours
          </span>
        )}
      </div>
    </div>
  );
}

export function QuestsTabView({ onBack }: QuestsTabViewProps) {
  const { profile, refreshProfile } = useProfile();
  const { triggerRewardFly, triggerCelebrationBurst } = useRewardFeedback();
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
    <div className="space-y-3.5">
      {/* En-tête */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClose();
              onBack();
            }}
            className="px-2.5 py-1.5 rounded-xl royal-stone-bar font-royal font-black text-[11px] uppercase text-[#C8AA6E] hover:text-[#FAF0D7] cursor-pointer shrink-0"
          >
            ← Retour
          </button>
          <div className="min-w-0">
            <h2 className="font-royal font-black text-lg sm:text-xl tracking-wider text-[#FAF0D7] uppercase truncate">
              Quêtes Royales
            </h2>
            <p className="text-[11px] text-[#A09B8C] truncate">
              Missions journalières &amp; hauts faits
            </p>
          </div>
        </div>
        <AudioToggleButton />
      </div>

      {/* Feedback récompense réclamée */}
      {lastClaim && (
        <div className="royal-wood-panel rounded-2xl p-3 border-[#4ADE80]/70 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-black text-xs uppercase text-[#4ADE80]">
              Récompense récupérée !
            </span>
            <button
              type="button"
              onClick={() => setLastClaim(null)}
              className="text-xs text-[#A09B8C] hover:text-white px-1 cursor-pointer"
              aria-label="Fermer la notification"
            >
              ×
            </button>
          </div>
          <p className="text-xs text-[#E2E8F0]">
            +{lastClaim.reward.royalGold} Or Royal
            {lastClaim.reward.transcendentCrystals > 0
              ? `, +${lastClaim.reward.transcendentCrystals} Cristaux`
              : ''}
            {lastClaim.reward.xp > 0 ? `, +${lastClaim.reward.xp} XP` : ''}
            {lastClaim.grantedChest
              ? ` · ${CHEST_TIER_LABELS[lastClaim.grantedChest.tier]} ajouté à ta réserve !`
              : ''}
            {lastClaim.grantedDailyBonusChest
              ? ` · Bonus 3/3 : ${CHEST_TIER_LABELS[lastClaim.grantedDailyBonusChest.tier]} ajouté à ta réserve !`
              : ''}
          </p>
        </div>
      )}

      {error && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold text-[#FFE4E6]">
          {error}
        </div>
      )}

      {loading && (
        <div className="royal-wood-panel rounded-2xl p-5 text-center text-xs text-[#A09B8C]">
          Chargement des Quêtes Royales…
        </div>
      )}

      {!loading && data && (
        <>
          {/* Quêtes Journalières */}
          <section className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#0AC8B9]">
                Quêtes Journalières
              </span>
              <span className="px-2 py-0.5 rounded-full royal-stone-bar font-royal font-bold text-[10px] text-[#FACC15] tabular-nums">
                Reset dans {formatCountdown(data.dailyResetAt, nowMs)}
              </span>
            </div>

            {/* Barre Bonus 3/3 -> Coffre d'Argent */}
            <div
              className={[
                'rounded-xl px-3 py-2 border flex items-center justify-between gap-3',
                data.dailyBonus.granted
                  ? 'bg-[#0A1F1D]/90 border-[#4ADE80]/70'
                  : 'bg-[#091428]/90 border-[#C8AA6E]/55',
              ].join(' ')}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <ChestIcon
                  tier={data.dailyBonus.chestTier}
                  className="w-6 h-6 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-royal font-black uppercase">
                    <span
                      className={
                        data.dailyBonus.granted
                          ? 'text-[#4ADE80]'
                          : 'text-[#FAF0D7]'
                      }
                    >
                      {data.dailyBonus.granted
                        ? "Coffre d'Argent offert ✓"
                        : "Bonus 3/3 · Coffre d'Argent"}
                    </span>
                    <span className="text-[#FACC15] tabular-nums shrink-0">
                      {data.dailyBonus.claimedCount}/{data.dailyBonus.requiredCount}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {Array.from({ length: data.dailyBonus.requiredCount }).map(
                      (_, idx) => {
                        const filled = idx < data.dailyBonus.claimedCount;
                        return (
                          <div
                            key={idx}
                            className={[
                              'h-1.5 rounded-full transition-all',
                              filled
                                ? data.dailyBonus.granted
                                  ? 'bg-[#4ADE80]'
                                  : 'bg-[#FACC15]'
                                : 'bg-[#050B16] border border-[#785A28]/60',
                            ].join(' ')}
                          />
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>

            {activeDailyQuests.length === 0 ? (
              <div className="rounded-xl bg-[#091428]/70 border border-[#4ADE80]/40 px-3 py-3 text-center text-xs text-[#A09B8C]">
                Toutes tes quêtes du jour sont terminées ! Ton Coffre d&apos;Argent est
                dans ta réserve — reviens après le reset pour 3 nouvelles missions.
              </div>
            ) : (
              <div className="space-y-2.5">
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

          {/* Exploits Permanents */}
          <section className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-royal font-black text-xs uppercase tracking-wider text-[#FACC15]">
                Exploits Permanents
              </span>
              <span className="text-[10.5px] text-[#A09B8C] tabular-nums">
                {data.milestoneSummary
                  ? `${data.milestoneSummary.claimedTiers}/${data.milestoneSummary.totalTiers} paliers réclamés`
                  : `${milestoneQuests.filter((q) => q.claimed).length}/${milestoneQuests.length} réclamés`}
              </span>
            </div>

            {activeMilestoneQuests.length === 0 ? (
              <div className="rounded-xl bg-[#091428]/70 border border-[#FACC15]/40 px-3 py-3 text-center text-xs text-[#A09B8C]">
                Tous les exploits permanents sont terminés !
              </div>
            ) : (
              <div className="space-y-2.5">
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
        </>
      )}
    </div>
  );
}
