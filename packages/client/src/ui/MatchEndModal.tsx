import { useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  formatChestSourceLabel,
  getCharacterDef,
  getLeagueById,
  getSkinDef,
  resolveCardPortraitArt,
  type MatchRewardPayload,
  type PlayerChestState,
  type PlayerMatchStats,
  type PveState,
  type RoomMode,
  type TeamId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { CardPortrait } from './CardPortrait';
import {
  ChestIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { LeagueBadge } from './LeagueBadge';
import { MenuIcon } from './MobileMenuPrimitives';

function useCountUp(
  target: number,
  durationMs = 650,
  delayMs = 60,
  playTick = false
): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const cleanTarget = Math.max(0, Math.round(target));
    if (cleanTarget === 0) {
      setValue(0);
      return;
    }

    let rafId = 0;
    let lastTicked = -1;
    const startAt = performance.now() + delayMs;

    const step = (now: number) => {
      if (now < startAt) {
        rafId = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, (now - startAt) / Math.max(1, durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(cleanTarget * eased);
      if (playTick && next !== lastTicked && t < 1) {
        lastTicked = next;
        audioEngine.playStatTick();
      }
      setValue(next);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, delayMs, playTick]);

  return value;
}

function CountUpStat({
  value,
  delayMs = 120,
  playTick = false,
}: {
  value: number;
  delayMs?: number;
  playTick?: boolean;
}) {
  const animated = useCountUp(value, 650, delayMs, playTick);
  return <>{animated.toLocaleString('fr-FR')}</>;
}

interface MatchEndModalProps {
  winner: TeamId | 'draw';
  myHp: number;
  myMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  elapsedSec: number;
  isOvertime: boolean;
  myStats: PlayerMatchStats;
  enemyStats: PlayerMatchStats;
  equippedSkins?: Record<string, string>;
  isTraining?: boolean;
  isOnline?: boolean;
  roomMode?: RoomMode;
  matchReward?: MatchRewardPayload | null;
  openedChestIds?: readonly string[];
  openingChestId?: string | null;
  onOpenRewardChest?: (chest: PlayerChestState) => void;
  onQueueRankedAgain?: () => void;
  pveState?: PveState | null;
  nextPveStageId?: string | null;
  onRetryPveStage?: () => void;
  onNextPveStage?: (stageId: string) => void;
  myRematchVoted?: boolean;
  opponentRematchVoted?: boolean;
  opponentConnected?: boolean;
  onRematch: () => void;
  onMenu: () => void;
  returnLabel?: string;
}

const VICTORY_SPARKS = [
  { left: '12%', delay: '0s', dur: '2.2s' },
  { left: '22%', delay: '0.4s', dur: '2.6s' },
  { left: '34%', delay: '0.15s', dur: '2.0s' },
  { left: '46%', delay: '0.7s', dur: '2.5s' },
  { left: '58%', delay: '0.25s', dur: '2.1s' },
  { left: '68%', delay: '0.85s', dur: '2.7s' },
  { left: '78%', delay: '0.35s', dur: '2.3s' },
  { left: '88%', delay: '0.6s', dur: '2.4s' },
];

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function MatchEndModal({
  winner,
  myHp,
  myMaxHp,
  enemyHp,
  enemyMaxHp,
  elapsedSec,
  isOvertime,
  myStats,
  enemyStats,
  equippedSkins,
  isTraining = false,
  isOnline = false,
  roomMode = 'private',
  matchReward = null,
  openedChestIds = [],
  openingChestId = null,
  onOpenRewardChest,
  onQueueRankedAgain,
  pveState = null,
  nextPveStageId = null,
  onRetryPveStage,
  onNextPveStage,
  myRematchVoted = false,
  opponentRematchVoted = false,
  opponentConnected = true,
  onRematch,
  onMenu,
  returnLabel = '← Retour',
}: MatchEndModalProps) {
  const isVictory = winner === 0;
  const isDraw = winner === 'draw';
  const isRankedMatch = isOnline && roomMode === 'ranked';
  const isPveMatch = isOnline && (roomMode === 'pve' || Boolean(pveState));
  const isRewardEligibleOnline =
    isOnline && (roomMode === 'ranked' || roomMode === 'quick' || roomMode === 'pve');
  const [barsReady, setBarsReady] = useState(false);
  const [mvpRevealed, setMvpRevealed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [unitMetric, setUnitMetric] = useState<'damage' | 'tanked' | 'heal'>('damage');

  useEffect(() => {
    audioEngine.playMatchEnd(isVictory ? 'victory' : isDraw ? 'draw' : 'defeat');
    const id = window.requestAnimationFrame(() => setBarsReady(true));
    return () => window.cancelAnimationFrame(id);
  }, [isVictory, isDraw]);

  useEffect(() => {
    if (!matchReward) return;
    if (matchReward.promoted) {
      const t = window.setTimeout(() => audioEngine.playLeaguePromotion(), 240);
      return () => window.clearTimeout(t);
    }
    if (matchReward.trophyDelta !== 0) {
      const t = window.setTimeout(
        () => audioEngine.playTrophyDelta(matchReward.trophyDelta > 0),
        220
      );
      return () => window.clearTimeout(t);
    }
  }, [matchReward]);

  const endedByTimeout = !isTraining && myHp > 0 && enemyHp > 0;
  const title = isTraining
    ? 'CIBLE DÉTRUITE'
    : isVictory
      ? 'VICTOIRE'
      : isDraw
        ? 'ÉGALITÉ'
        : 'DÉFAITE';
  const subtitle = isTraining
    ? `La tour d'entraînement (${enemyMaxHp.toLocaleString('fr-FR')} PV) s'est effondrée !`
    : isPveMatch
      ? isVictory
        ? pveState?.kind === 'boss_raid'
          ? `${pveState.bossName ?? 'Le Grand Boss'} est vaincu !`
          : pveState?.kind === 'base_assault'
          ? `Le ${pveState.bossName ?? 'Bastion Nain'} s’effondre sous votre assaut !`
          : pveState?.kind === 'double_relic'
            ? `Les ${pveState.bossName ?? 'Obélisques Maudits'} ont été pulvérisés !`
            : pveState?.kind === 'plant_hunt'
              ? 'Toutes les plantes carnivores ont été éradiquées !'
              : pveState?.kind === 'survival'
                ? 'Vous avez survécu jusqu’à la fin de la tempête !'
                : 'Toutes les vagues ennemies ont été repoussées !'
        : myHp <= 0
          ? 'Ton donjon est tombé face à l’assaut ennemi !'
          : pveState?.kind === 'base_assault'
            ? `Temps écoulé avant la chute du ${pveState.bossName ?? 'Bastion Nain'} !`
            : pveState?.kind === 'double_relic'
              ? `Temps écoulé avant la destruction des ${pveState.bossName ?? 'Obélisques'} !`
              : pveState?.kind === 'plant_hunt'
                ? 'Temps écoulé avant l’éradication de toutes les plantes carnivores !'
                : 'Temps écoulé avant la défaite du Grand Boss !'
      : isVictory
        ? endedByTimeout
          ? 'Temps écoulé — ton donjon conserve plus de PV.'
          : 'Le donjon adverse s’effondre dans la lueur arcanique.'
        : isDraw
          ? 'Temps écoulé — égalité parfaite entre les deux bastions.'
          : endedByTimeout
            ? 'Temps écoulé — le donjon adverse conserve plus de PV.'
            : 'Ton donjon est tombé. Rassemble tes forces !';

  const rematchLabel = isTraining
    ? 'Recommencer'
    : isPveMatch
      ? isVictory && nextPveStageId && onNextPveStage
        ? 'Niveau Suivant'
        : 'Rejouer'
      : isRankedMatch
        ? 'Nouveau Classé'
        : !isOnline
          ? 'Revanche'
          : myRematchVoted
            ? 'En attente (1/2)…'
            : opponentRematchVoted
              ? 'Accepter (1/2)'
              : 'Revanche';

  const earnedChests: PlayerChestState[] = matchReward
    ? [
        ...(matchReward.grantedChest ? [matchReward.grantedChest] : []),
        ...matchReward.grantedMilestoneChests,
      ]
    : [];

  const myPct = Math.max(0, Math.min(100, (myHp / myMaxHp) * 100));
  const enemyPct = Math.max(0, Math.min(100, (enemyHp / enemyMaxHp) * 100));

  const unitEntries = Object.entries(myStats.byUnit)
    .map(([defId, stats]) => ({
      defId,
      def: getCharacterDef(defId),
      ...stats,
      damageTanked: stats.damageTanked ?? 0,
      healingDone: stats.healingDone ?? 0,
    }))
    .sort((a, b) => b.damageDealt - a.damageDealt || b.cardsPlayed - a.cardsPlayed);

  const getMvpScore = (entry: (typeof unitEntries)[number]) =>
    entry.damageDealt + entry.damageTanked * 0.8 + entry.healingDone * 0.6;

  const mvpEntry =
    [...unitEntries].sort(
      (a, b) =>
        getMvpScore(b) - getMvpScore(a) ||
        b.damageDealt - a.damageDealt ||
        b.cardsPlayed - a.cardsPlayed
    )[0] ?? null;

  const hasMvp = mvpEntry !== null;
  useEffect(() => {
    if (!hasMvp) return;
    const timer = window.setTimeout(() => {
      setMvpRevealed(true);
      audioEngine.playMvpReveal();
    }, 320);
    return () => window.clearTimeout(timer);
  }, [hasMvp]);

  const getMetricValue = (entry: (typeof unitEntries)[number]) => {
    if (unitMetric === 'tanked') return entry.damageTanked;
    if (unitMetric === 'heal') return entry.healingDone;
    return entry.damageDealt;
  };

  const sortedUnitEntries = [...unitEntries].sort(
    (a, b) =>
      getMetricValue(b) - getMetricValue(a) ||
      b.damageDealt - a.damageDealt ||
      b.cardsPlayed - a.cardsPlayed
  );
  const maxMetricValue = Math.max(
    1,
    sortedUnitEntries[0] ? getMetricValue(sortedUnitEntries[0]) : 1
  );

  const avgDps = Math.round(myStats.totalDamageDealt / Math.max(1, elapsedSec));

  const comparisonRows = [
    {
      label: 'Cartes jouées',
      mine: myStats.cardsPlayed,
      theirs: enemyStats.cardsPlayed,
    },
    {
      label: 'Dégâts infligés',
      mine: Math.round(myStats.totalDamageDealt),
      theirs: Math.round(enemyStats.totalDamageDealt),
    },
    {
      label: 'Dégâts encaissés',
      mine: Math.round(myStats.totalDamageTanked ?? 0),
      theirs: Math.round(enemyStats.totalDamageTanked ?? 0),
    },
    {
      label: 'Soins prodigués',
      mine: Math.round(myStats.totalHealingDone ?? 0),
      theirs: Math.round(enemyStats.totalHealingDone ?? 0),
    },
    {
      label: 'Éliminations',
      mine: myStats.unitsKilled,
      theirs: enemyStats.unitsKilled,
    },
    {
      label: 'Ultimes lancés',
      mine: myStats.ultimatesUsed,
      theirs: enemyStats.ultimatesUsed,
    },
    {
      label: 'Bronze dépensé',
      mine: myStats.bronzeSpent,
      theirs: enemyStats.bronzeSpent,
    },
  ];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#040914]/82 backdrop-blur-sm px-4 py-6 overflow-y-auto hex-backdrop-in">
      {/* Halo ambiant de fin de match */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background: isVictory
            ? 'radial-gradient(circle at 50% 42%, rgba(10, 200, 185, 0.24) 0%, rgba(200, 170, 110, 0.14) 35%, transparent 72%)'
            : isDraw
              ? 'radial-gradient(circle at 50% 42%, rgba(148, 163, 184, 0.2) 0%, transparent 65%)'
              : 'radial-gradient(circle at 50% 42%, rgba(225, 29, 72, 0.26) 0%, transparent 68%)',
        }}
      />

      {/* Étincelles ascendantes en cas de victoire */}
      {isVictory && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
          {VICTORY_SPARKS.map((sp, i) => (
            <span
              key={i}
              className={[
                'absolute bottom-24 w-1.5 h-1.5 rounded-full hex-spark-rise',
                i % 2 === 0
                  ? 'bg-[#0AC8B9] shadow-[0_0_8px_#0AC8B9]'
                  : 'bg-[#F5E6C4] shadow-[0_0_8px_#C8AA6E]',
              ].join(' ')}
              style={{
                left: sp.left,
                ['--spark-delay' as string]: sp.delay,
                ['--spark-dur' as string]: sp.dur,
              }}
            />
          ))}
        </div>
      )}

      <div
        className={[
          'relative w-full max-w-sm royal-wood-panel rounded-2xl p-4 pt-12 space-y-3 mt-6 hex-modal-in',
          !isVictory && !isDraw ? 'hex-defeat-shake' : '',
        ].join(' ')}
      >
        {/* Emblème animé Hextech (Victoire / Égalité / Défaite) */}
        <div className="absolute -top-11 left-1/2 -translate-x-1/2 w-24 h-24 flex items-center justify-center pointer-events-none">
          {isVictory && (
            <>
              <span className="absolute w-20 h-20 rounded-full border-2 border-[#0AC8B9]/75 hex-victory-ring" />
              <span
                className="absolute w-20 h-20 rounded-full border border-[#C8AA6E]/80 hex-victory-ring"
                style={{ animationDelay: '0.65s' }}
              />
            </>
          )}

          {/* Anneaux runiques rotatifs */}
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full hex-spin-slow"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="43"
              fill="none"
              stroke={isVictory ? '#0AC8B9' : isDraw ? '#94A3B8' : '#FB7185'}
              strokeWidth="1.5"
              strokeDasharray="10 7"
              opacity="0.7"
            />
          </svg>
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full hex-spin-reverse"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="34"
              fill="none"
              stroke="#C8AA6E"
              strokeWidth="1.2"
              strokeDasharray="4 6"
              opacity="0.85"
            />
          </svg>

          {/* Écusson central */}
          <svg
            viewBox="0 0 80 80"
            className="relative w-16 h-16 hex-crest-pop drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="crestGold" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={isVictory ? '#FAF0D7' : isDraw ? '#E2E8F0' : '#FECDD3'} />
                <stop offset="50%" stopColor={isVictory ? '#C8AA6E' : isDraw ? '#94A3B8' : '#E11D48'} />
                <stop offset="100%" stopColor={isVictory ? '#785A28' : isDraw ? '#475569' : '#881337'} />
              </linearGradient>
            </defs>
            <polygon
              points="10,40 24,28 24,52"
              fill="url(#crestGold)"
              stroke="#091428"
              strokeWidth="2"
            />
            <polygon
              points="70,40 56,28 56,52"
              fill="url(#crestGold)"
              stroke="#091428"
              strokeWidth="2"
            />
            <polygon
              points="40,10 62,40 40,70 18,40"
              fill="#091428"
              stroke="url(#crestGold)"
              strokeWidth="3"
            />
            {isVictory ? (
              <>
                <polygon
                  points="40,21 51,40 40,59 29,40"
                  fill="#0AC8B9"
                  stroke="#FAF0D7"
                  strokeWidth="1.2"
                />
                <polygon points="40,29 45,40 40,51 35,40" fill="#CDFAFA" />
              </>
            ) : isDraw ? (
              <rect x="30" y="37" width="20" height="6" rx="2" fill="#CBD5E1" />
            ) : (
              <path
                d="M35 23 L43 37 L36 44 L44 58"
                fill="none"
                stroke="#FB7185"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>

        {/* Bannière titre avec durée intégrée */}
        <div
          className={[
            'relative overflow-hidden rounded-xl py-2.5 px-4 text-center',
            isVictory
              ? 'royal-gold-btn'
              : isDraw
                ? 'royal-stone-bar'
                : 'royal-crimson-banner',
          ].join(' ')}
        >
          <h2 className="font-royal font-black text-xl uppercase tracking-[0.14em] leading-none">
            {title}
          </h2>
          <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] font-semibold opacity-95">
            <span className="truncate">{subtitle}</span>
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-black/25 font-royal font-bold text-[9.5px] uppercase tabular-nums">
              {formatDuration(elapsedSec)}
            </span>
            {isOvertime && (
              <span className="px-1.5 py-0.5 rounded bg-[#4C0519]/90 border border-[#FB7185]/60 font-royal font-bold text-[9px] uppercase text-[#FFE4E6]">
                Mort Subite
              </span>
            )}
          </div>
        </div>

        {/* Zone scrollable des statistiques pour mobile */}
        <div className="max-h-[48vh] overflow-y-auto pr-0.5 space-y-2.5">
          {/* Récompenses Classées / Partie Rapide */}
          {isRewardEligibleOnline && !matchReward && (
            <div className="royal-parchment rounded-xl p-2.5 text-center text-xs text-[#C8AA6E] animate-pulse">
              Calcul des récompenses du duel…
            </div>
          )}

          {matchReward && (
            <div className="royal-parchment rounded-xl p-2.5 space-y-2 border-[#C8AA6E]/70">
              <div className="flex items-center justify-between gap-2">
                <span className="font-royal font-black text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                  {matchReward.mode === 'ranked'
                    ? 'Récompenses Classées'
                    : matchReward.mode === 'pve'
                      ? 'Récompenses Solo PvE'
                      : 'Récompenses Partie Rapide'}
                </span>
                {matchReward.mode === 'pve' && matchReward.pveIsFirstClear && (
                  <span className="px-1.5 py-0.5 rounded bg-[#14532D] border border-[#4ADE80]/80 font-royal font-black text-[8.5px] uppercase text-[#DCFCE7]">
                    1re Victoire !
                  </span>
                )}
                {matchReward.levelCapApplied && (
                  <span className="px-1.5 py-0.5 rounded bg-[#050B16] border border-[#785A28]/60 font-royal font-bold text-[8.5px] text-[#A09B8C]">
                    Plafond Niv. {matchReward.levelCapApplied}
                  </span>
                )}
              </div>

              {matchReward.mode === 'pve' &&
                typeof matchReward.pveStars === 'number' &&
                matchReward.pveStars > 0 && (
                  <div className="flex items-center justify-center gap-2 py-1">
                    {[1, 2, 3].map((starIdx) => {
                      const filled = starIdx <= (matchReward.pveStars ?? 0);
                      return (
                        <svg
                          key={starIdx}
                          viewBox="0 0 24 24"
                          className={[
                            'w-7 h-7 transition-transform duration-300',
                            filled
                              ? 'text-[#FACC15] drop-shadow-[0_0_8px_rgba(250,204,21,0.7)] scale-110'
                              : 'text-[#1E293B]',
                          ].join(' ')}
                          fill="currentColor"
                        >
                          <path d="M12 2.5l2.9 6.02 6.64.96-4.8 4.68 1.13 6.6L12 17.65l-5.87 3.11 1.13-6.6-4.8-4.68 6.64-.96L12 2.5z" />
                        </svg>
                      );
                    })}
                  </div>
                )}

              {matchReward.promoted && (
                <div className="royal-gold-btn rounded-lg py-1.5 px-2.5 flex items-center justify-between gap-2">
                  <span className="font-royal font-black text-[10px] uppercase tracking-wider">
                    Promotion · {getLeagueById(matchReward.newLeagueId).name} !
                  </span>
                  {matchReward.promotionCrystals > 0 && (
                    <span className="inline-flex items-center gap-0.5 font-royal font-black text-[10px]">
                      +{matchReward.promotionCrystals}
                      <TranscendentCrystalIcon className="w-3 h-3" />
                    </span>
                  )}
                </div>
              )}

              {matchReward.mode === 'ranked' && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#050B16]/85 border border-[#785A28]/55 px-2.5 py-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <LeagueBadge leagueId={matchReward.newLeagueId} size="xs" />
                    <span className="font-royal font-black text-xs text-[#FAF0D7] tabular-nums">
                      🏆 <CountUpStat value={matchReward.newTrophies} delayMs={100} />
                    </span>
                  </div>
                  <span
                    className={[
                      'font-royal font-black text-sm tabular-nums',
                      matchReward.trophyDelta > 0
                        ? 'text-[#0AC8B9]'
                        : matchReward.trophyDelta < 0
                          ? 'text-[#FB7185]'
                          : 'text-[#A09B8C]',
                    ].join(' ')}
                  >
                    {matchReward.trophyDelta > 0 ? '+' : ''}
                    {matchReward.trophyDelta} 🏆
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {matchReward.royalGold > 0 && (
                  <span className="px-2 py-1 rounded-lg royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[11px] text-[#FACC15] tabular-nums">
                    <RoyalGoldIcon className="w-3.5 h-3.5" />
                    <span>
                      +<CountUpStat value={matchReward.royalGold} delayMs={140} />
                    </span>
                  </span>
                )}
                {(matchReward.transcendentCrystals ?? 0) > 0 && (
                  <span className="px-2 py-1 rounded-lg royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[11px] text-[#67E8F9] tabular-nums">
                    <TranscendentCrystalIcon className="w-3.5 h-3.5" />
                    <span>
                      +<CountUpStat value={matchReward.transcendentCrystals ?? 0} delayMs={150} />
                    </span>
                  </span>
                )}
                {matchReward.xp > 0 && (
                  <span className="px-2 py-1 rounded-lg royal-stone-bar inline-flex items-center gap-1 font-royal font-black text-[11px] text-[#0AC8B9] tabular-nums">
                    <span>
                      +<CountUpStat value={matchReward.xp} delayMs={160} /> XP
                    </span>
                  </span>
                )}
                {matchReward.leveledUpPlayer && (
                  <span className="px-2 py-1 rounded-lg bg-[#0A323C] border border-[#0AC8B9] font-royal font-black text-[10px] uppercase text-[#CDFAFA]">
                    Niveau {matchReward.newPlayerLevel} !
                  </span>
                )}
                {matchReward.dailyCapReached && (
                  <span className="text-[10px] text-[#A09B8C]">
                    Plafond quotidien Partie Rapide atteint.
                  </span>
                )}
              </div>

              {matchReward.grantedSkinId && (() => {
                const unlockedSkin = getSkinDef(matchReward.grantedSkinId);
                if (!unlockedSkin) return null;
                const isLegendaryOrMythic =
                  unlockedSkin.rarity === 'legendary' || unlockedSkin.rarity === 'mythic';
                const rarityLabel =
                  unlockedSkin.rarity === 'legendary'
                    ? 'Légendaire'
                    : unlockedSkin.rarity === 'mythic'
                      ? 'Mythique'
                      : unlockedSkin.rarity === 'epic'
                        ? 'Épique'
                        : 'Rare';
                return (
                  <div
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${
                      isLegendaryOrMythic
                        ? 'bg-[#1A1033]/95 border border-[#FACC15]/85 shadow-[0_0_16px_rgba(250,204,21,0.28)]'
                        : 'bg-[#1A1033]/90 border border-[#A855F7]/85 shadow-[0_0_14px_rgba(168,85,247,0.3)]'
                    }`}
                  >
                    <img
                      src={unlockedSkin.portraitAsset}
                      alt={unlockedSkin.name}
                      className="w-10 h-10 rounded-lg object-cover border border-[#C8AA6E] shrink-0"
                    />
                    <div className="min-w-0">
                      <div
                        className={`font-royal font-black text-[10px] uppercase tracking-wider ${
                          isLegendaryOrMythic ? 'text-[#FACC15]' : 'text-[#E9D5FF]'
                        }`}
                      >
                        Apparence {rarityLabel} débloquée !
                      </div>
                      <div className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                        {unlockedSkin.name}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {earnedChests.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  {earnedChests.map((chest) => {
                    const isOpened = openedChestIds.includes(chest.id);
                    const isOpening = openingChestId === chest.id;
                    return (
                      <div
                        key={chest.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#050B16]/90 border border-[#C8AA6E]/55 px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ChestIcon tier={chest.tier} opened={isOpened} className="w-6 h-6 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-royal font-black text-[10.5px] text-[#FAF0D7] truncate">
                              {CHEST_TIER_LABELS[chest.tier]}
                            </div>
                            <div className="text-[9.5px] text-[#0AC8B9]">
                              {formatChestSourceLabel(chest.source)}
                            </div>
                          </div>
                        </div>
                        {isOpened ? (
                          <span className="font-royal font-bold text-[10px] uppercase text-[#A09B8C]">
                            Ouvert ✓
                          </span>
                        ) : (
                          onOpenRewardChest && (
                            <button
                              type="button"
                              disabled={isOpening}
                              onClick={() => {
                                audioEngine.playUiClick();
                                onOpenRewardChest(chest);
                              }}
                              className="px-2.5 py-1 rounded-lg royal-gold-btn font-royal font-black text-[10px] uppercase cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {isOpening ? '…' : 'Ouvrir'}
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Troupe MVP — point focal épuré */}
          {mvpEntry && (() => {
            const thirdStat =
              mvpEntry.healingDone >= mvpEntry.damageTanked && mvpEntry.healingDone > 0
                ? { label: 'Soins', value: Math.round(mvpEntry.healingDone), color: 'text-[#6EE7B7]' }
                : mvpEntry.damageTanked > 0
                  ? { label: 'Tanké', value: Math.round(mvpEntry.damageTanked), color: 'text-[#7DD3FC]' }
                  : { label: 'Jouée', value: `${mvpEntry.cardsPlayed}×`, color: 'text-[#76e8c6]' };
            return (
              <div
                className={[
                  'mobile-bevel-panel relative overflow-hidden p-3 border border-[#d3a459]/80 transition-opacity',
                  mvpRevealed ? 'hex-mvp-pop opacity-100' : 'opacity-0',
                ].join(' ')}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 18% 50%, rgba(211, 164, 89, 0.18), transparent 62%)',
                  }}
                />
                <div className="relative flex items-center gap-3">
                  <div className="w-16 h-16 shrink-0 rounded-t-[26%] rounded-b-lg overflow-hidden border-2 border-[#d3a459] bg-[#060D1A] shadow-[0_6px_16px_rgba(0,0,0,0.55)]">
                    <CardPortrait
                      cardArt={resolveCardPortraitArt(mvpEntry.defId, equippedSkins)}
                      alt={mvpEntry.def.name}
                      badge={mvpEntry.def.visuals.placeholder.badge}
                      sizes="64px"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block font-royal font-black text-[9.5px] uppercase tracking-[0.18em] text-[#f7d18a]">
                          MVP
                        </span>
                        <span className="block font-royal font-black text-base leading-tight text-[#fff5dd] truncate">
                          {mvpEntry.def.name}
                        </span>
                      </div>
                      <span className="text-[10px] font-royal font-bold text-[#b8c6d0] tabular-nums shrink-0">
                        {mvpEntry.cardsPlayed}×
                      </span>
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-[#61543f]/45 pt-1 border-t border-[#61543f]/35">
                      <div className="pr-1.5 text-center">
                        <div className="font-royal font-black text-xs text-[#f7d18a] tabular-nums">
                          {Math.round(mvpEntry.damageDealt).toLocaleString('fr-FR')}
                        </div>
                        <div className="text-[9px] font-royal font-bold uppercase text-[#b8c6d0]">
                          Dégâts
                        </div>
                      </div>
                      <div className="px-1.5 text-center">
                        <div className={`font-royal font-black text-xs tabular-nums ${thirdStat.color}`}>
                          {typeof thirdStat.value === 'number'
                            ? thirdStat.value.toLocaleString('fr-FR')
                            : thirdStat.value}
                        </div>
                        <div className="text-[9px] font-royal font-bold uppercase text-[#b8c6d0]">
                          {thirdStat.label}
                        </div>
                      </div>
                      <div className="pl-1.5 text-center">
                        <div className="font-royal font-black text-xs text-[#fff5dd] tabular-nums">
                          {mvpEntry.kills}
                        </div>
                        <div className="text-[9px] font-royal font-bold uppercase text-[#b8c6d0]">
                          Élim.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* PV Donjons compacts */}
          <div className="mobile-bevel-panel p-2.5 space-y-2">
            {!isTraining && (
              <div className="space-y-1">
                <div className="flex justify-between text-[10.5px] font-royal font-bold uppercase text-[#0AC8B9]">
                  <span>Toi</span>
                  <span className="tabular-nums text-[#F0E6D2]">
                    <CountUpStat value={Math.ceil(myHp)} delayMs={80} /> / {myMaxHp}
                  </span>
                </div>
                <div className="h-2 bg-[#050B16] rounded border border-[#785A28]/70 overflow-hidden p-[1px]">
                  <div
                    className="h-full bg-gradient-to-r from-[#0891B2] via-[#0AC8B9] to-[#A5F3FC] rounded-sm transition-[width] duration-700 ease-out"
                    style={{ width: `${barsReady ? myPct : 0}%` }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex justify-between text-[10.5px] font-royal font-bold uppercase text-[#FB7185]">
                <span>
                  {isTraining ? "Tour d'entraînement" : 'Adversaire'}
                </span>
                <span className="tabular-nums text-[#F0E6D2]">
                  <CountUpStat value={Math.ceil(enemyHp)} delayMs={80} /> / {enemyMaxHp.toLocaleString('fr-FR')}
                </span>
              </div>
              <div className="h-2 bg-[#050B16] rounded border border-[#785A28]/70 overflow-hidden p-[1px]">
                <div
                  className="h-full bg-gradient-to-r from-[#9F1239] via-[#E11D48] to-[#FDA4AF] rounded-sm transition-[width] duration-700 ease-out"
                  style={{ width: `${barsReady ? enemyPct : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Accordéon pliable Détails du combat (fermé par défaut) */}
          <button
            type="button"
            aria-expanded={detailsOpen}
            onClick={() => {
              audioEngine.playUiClick();
              setDetailsOpen((v) => !v);
            }}
            className="w-full mobile-bevel-panel px-3 py-2 flex items-center justify-between gap-2 font-royal text-[11px] font-black uppercase tracking-wider text-[#f7d18a] cursor-pointer"
          >
            <span>Détails du combat</span>
            <MenuIcon
              name="right"
              size={14}
              className={`text-[#b8c6d0] transition-transform duration-200 ${detailsOpen ? 'rotate-90' : ''}`}
            />
          </button>

          {detailsOpen && (
            <div className="space-y-2.5">
              {/* Comparatif Toi vs Adversaire (ou résumé Toi en entraînement) */}
              <div className="royal-parchment rounded-xl p-2.5 space-y-1.5">
                {isTraining ? (
                  <>
                    <div className="grid grid-cols-[1fr_auto] gap-x-3 text-[9.5px] font-royal font-black uppercase tracking-wider text-[#C8AA6E] border-b border-[#785A28]/40 pb-1">
                      <span>Statistiques</span>
                      <span className="text-[#0AC8B9] text-right min-w-[54px]">Toi</span>
                    </div>
                    <div className="grid grid-cols-[1fr_auto] gap-x-3 items-center text-[11px]">
                      <span className="text-[#E2D9C5] font-medium truncate">DPS moyen</span>
                      <span className="font-royal font-black text-[#FACC15] text-right tabular-nums min-w-[54px]">
                        <CountUpStat value={avgDps} delayMs={60} playTick /> /s
                      </span>
                    </div>
                    {comparisonRows.map((row, idx) => (
                      <div
                        key={row.label}
                        className="grid grid-cols-[1fr_auto] gap-x-3 items-center text-[11px]"
                      >
                        <span className="text-[#E2D9C5] font-medium truncate">{row.label}</span>
                        <span className="font-royal font-black text-[#F0E6D2] text-right tabular-nums min-w-[54px]">
                          <CountUpStat value={row.mine} delayMs={80 + idx * 25} />
                        </span>
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 text-[9.5px] font-royal font-black uppercase tracking-wider text-[#C8AA6E] border-b border-[#785A28]/40 pb-1">
                      <span>Statistiques</span>
                      <span className="text-[#0AC8B9] text-right min-w-[44px]">Toi</span>
                      <span className="text-[#FB7185] text-right min-w-[44px]">Adv.</span>
                    </div>
                    {comparisonRows.map((row, idx) => (
                      <div
                        key={row.label}
                        className="grid grid-cols-[1fr_auto_auto] gap-x-3 items-center text-[11px]"
                      >
                        <span className="text-[#E2D9C5] font-medium truncate">{row.label}</span>
                        <span className="font-royal font-black text-[#F0E6D2] text-right tabular-nums min-w-[44px]">
                          <CountUpStat value={row.mine} delayMs={60 + idx * 25} playTick={idx === 1} />
                        </span>
                        <span className="font-royal font-bold text-[#A09B8C] text-right tabular-nums min-w-[44px]">
                          <CountUpStat value={row.theirs} delayMs={60 + idx * 25} />
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Détail des dégâts / tank / soins par troupe */}
              {sortedUnitEntries.length > 0 && (
                <div className="royal-parchment rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-royal font-black text-[9.5px] uppercase tracking-wider text-[#C8AA6E]">
                      Par troupe
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { key: 'damage', label: 'Dégâts', activeCls: 'border-[#C8AA6E] bg-[#163448] text-[#F5E6C4]' },
                          { key: 'tanked', label: 'Tanké', activeCls: 'border-[#38BDF8] bg-[#0C2B45] text-[#BAE6FD]' },
                          { key: 'heal', label: 'Soins', activeCls: 'border-[#34D399] bg-[#0B332A] text-[#A7F3D0]' },
                        ] as const
                      ).map((tab) => {
                        const active = unitMetric === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => {
                              audioEngine.playUiClick();
                              setUnitMetric(tab.key);
                            }}
                            className={[
                              'px-1.5 py-0.5 rounded font-royal font-bold text-[8.5px] uppercase border transition-colors cursor-pointer',
                              active
                                ? tab.activeCls
                                : 'border-[#785A28]/45 bg-[#071122]/85 text-[#A09B8C] hover:text-[#F0E6D2]',
                            ].join(' ')}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {sortedUnitEntries.map((entry) => {
                      const metricValue = getMetricValue(entry);
                      const widthPct =
                        metricValue > 0
                          ? Math.max(4, Math.min(100, (metricValue / maxMetricValue) * 100))
                          : 0;
                      const barGradient =
                        unitMetric === 'tanked'
                          ? 'from-[#2563EB] to-[#38BDF8]'
                          : unitMetric === 'heal'
                            ? 'from-[#059669] to-[#34D399]'
                            : 'from-[#0AC8B9] to-[#C8AA6E]';
                      const valueColor =
                        unitMetric === 'tanked'
                          ? 'text-[#38BDF8]'
                          : unitMetric === 'heal'
                            ? 'text-[#34D399]'
                            : 'text-[#C8AA6E]';

                      return (
                        <div key={entry.defId} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="font-royal font-bold text-[#F0E6D2] truncate">
                              {entry.def.name}{' '}
                              <span className="text-[#A09B8C] font-sans font-normal">
                                ({entry.cardsPlayed}× · {entry.kills} elim.)
                              </span>
                            </span>
                            <span className={['font-royal font-black tabular-nums shrink-0', valueColor].join(' ')}>
                              {Math.round(metricValue)}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-sm bg-[#050B16] overflow-hidden border border-[#785A28]/50">
                            <div
                              className={['h-full bg-gradient-to-r transition-[width] duration-700 ease-out', barGradient].join(' ')}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {isOnline && !isRankedMatch && !isPveMatch && (
            <div className="pt-0.5 text-center text-xs font-semibold text-[#C8AA6E]">
              {!opponentConnected
                ? 'Ton adversaire a quitté le salon.'
                : opponentRematchVoted && !myRematchVoted
                  ? 'Ton adversaire demande une revanche !'
                  : myRematchVoted
                    ? 'En attente de la confirmation adverse…'
                    : null}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClose();
              onMenu();
            }}
            className="mobile-bevel-panel py-2.5 px-3 font-royal font-bold text-xs uppercase text-[#fff5dd] cursor-pointer truncate"
          >
            {returnLabel}
          </button>
          <button
            type="button"
            disabled={
              isRankedMatch || isPveMatch
                ? false
                : isOnline && (myRematchVoted || !opponentConnected)
            }
            onClick={() => {
              audioEngine.playUiConfirm();
              if (isPveMatch) {
                if (isVictory && nextPveStageId && onNextPveStage) {
                  onNextPveStage(nextPveStageId);
                } else if (onRetryPveStage) {
                  onRetryPveStage();
                } else {
                  onMenu();
                }
              } else if (isRankedMatch && onQueueRankedAgain) {
                onQueueRankedAgain();
              } else {
                onRematch();
              }
            }}
            className="mobile-crown-btn py-2.5 px-3 font-royal font-black text-xs uppercase cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {rematchLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
