import { useEffect, useRef, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  PVE_CHAPTERS,
  PVE_DAILY_REPEAT_REWARD_CAP,
  PVE_ENERGY_COST,
  PVE_ENERGY_GOLD_COST,
  PVE_ENERGY_MAX,
  PVE_ENERGY_REGEN_MS,
  PVE_STAGES,
  getCharacterDef,
  getSkinDef,
  isPveChapterUnlocked,
  resolveCardPortraitArt,
  toPveEnergyState,
  type PveChapterView,
  type PveEnergyState,
  type PveStageView,
  type PveStagesResponse,
  type SkinRarity,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { buyPveEnergyApi, fetchPveStagesApi } from '../net/pveApi';
import { CardPortrait } from './CardPortrait';
import {
  ChestIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { CurrencyInfoModal } from './CurrencyInfoModal';
import {
  Flourish,
  MenuIcon,
  RoyalSheetModal,
  ScreenHeading,
} from './MobileMenuPrimitives';
import { PveUpcomingWorldPanel } from './PveUpcomingWorldPanel';
import { WorldArt } from './WorldArt';

interface PveTabViewProps {
  isActive?: boolean;
  activeDeck: string[];
  serverStatus: 'checking' | 'online' | 'offline';
  isBusy: boolean;
  pveError: string | null;
  initialChapterId?: string | null;
  focusStageId?: string | null;
  onSelectChapterId?: (chapterId: string) => void;
  onStartPveStage: (stageId: string, options?: { offlinePractice?: boolean }) => void;
  onRetryServerCheck?: () => void;
}

const SKIN_RARITY_LABELS: Record<SkinRarity, string> = {
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
  mythic: 'Mythique',
};

function formatStageDuration(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = Math.max(0, sec % 60);
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function getStageKindLabel(stage: PveStageView): string {
  if (stage.kind === 'boss_raid') {
    switch (stage.boss?.bossBehavior) {
      case 'sandworm':
        return `Boss : Shailud (${formatStageDuration(stage.timeLimitSec)})`;
      case 'kraken':
        return `Boss : Krakosp (${formatStageDuration(stage.timeLimitSec)})`;
      case 'leviathan':
        return `Boss final : Leviratr (${formatStageDuration(stage.timeLimitSec)})`;
      case 'arebola':
        return `Boss : Arebola (${formatStageDuration(stage.timeLimitSec)})`;
      case 'oscureov':
        return `Boss final : Oscureov (${formatStageDuration(stage.timeLimitSec)})`;
      default:
        return 'Raid Boss';
    }
  }
  if (stage.kind === 'double_relic') {
    return `Double Relique (${formatStageDuration(stage.timeLimitSec)})`;
  }
  if (stage.kind === 'plant_hunt') {
    return `Éradication (${stage.plantHunt?.plants.length ?? 0} plantes)`;
  }
  if (stage.kind === 'base_assault') {
    return `Siège (${formatStageDuration(stage.timeLimitSec)})`;
  }
  if (stage.kind === 'survival') {
    return `Survie (${formatStageDuration(stage.timeLimitSec)})`;
  }
  return `Défense (${stage.waves?.length ?? 0} vagues)`;
}

function getLaunchCtaLabel(stage: PveStageView, serverOnline: boolean, isBusy: boolean): string {
  if (!stage.unlocked) return 'Niveau verrouillé';
  if (!serverOnline) return 'Serveur requis pour PvE';
  if (isBusy) return 'Connexion à l’arène…';
  switch (stage.kind) {
    case 'boss_raid':
      return 'Affronter le Boss';
    case 'double_relic':
      return stage.doubleRelic?.relicDefId === 'abyss_lighthouse'
        ? 'Briser les Phares'
        : stage.doubleRelic?.relicDefId === 'frost_obelisk'
          ? 'Briser les Totems'
          : 'Briser les Obélisques';
    case 'plant_hunt':
      return 'Éradiquer les Plantes';
    case 'base_assault':
      return 'Lancer le Siège';
    case 'survival':
      return 'Survivre à la Tempête';
    default:
      return 'Défendre le Donjon';
  }
}

function StarRow({
  stars,
  max = 3,
  size = 'sm',
}: {
  stars: number;
  max?: number;
  size?: 'sm' | 'md';
}) {
  const px = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  return (
    <div className="flex items-center gap-0.5" aria-label={`${stars} sur ${max} étoiles`}>
      {Array.from({ length: max }).map((_, idx) => {
        const filled = idx < stars;
        return (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            className={`${px} ${
              filled
                ? 'text-[#f7d18a] drop-shadow-[0_0_4px_rgba(247,209,138,0.5)]'
                : 'text-[#334155]'
            }`}
            fill="currentColor"
          >
            <path d="M12 2.5l2.9 6.02 6.64.96-4.8 4.68 1.13 6.6L12 17.65l-5.87 3.11 1.13-6.6-4.8-4.68 6.64-.96L12 2.5z" />
          </svg>
        );
      })}
    </div>
  );
}

function shortChapterTitle(title: string): string {
  return title.includes('—') ? title.split('—')[1]!.trim() : title;
}

function shortWorldKey(ch: PveChapterView): string {
  if (ch.id === 'desert_ruins') return '3A';
  if (ch.id === 'abyss_archipelago') return '3B';
  if (ch.id === 'toxic_jungle') return '4';
  if (ch.id === 'snowy_peaks') return '5';
  if (ch.id === 'ember_wastes') return '6A';
  if (ch.id === 'celestial_plains') return '6B';
  if (ch.id === 'stellar_universe') return '7';
  if (ch.isBonus || ch.id === 'astral_sanctum') return '★';
  return String(ch.order);
}

function formatRegenCountdown(nextRegenAt: number | null, nowMs: number): string {
  if (nextRegenAt === null) return '';
  const remSec = Math.max(0, Math.ceil((nextRegenAt - nowMs) / 1000));
  const m = Math.floor(remSec / 60);
  const s = remSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function PveEnergyGauge({
  energyState,
  nowMs,
  onClick,
}: {
  energyState: PveEnergyState;
  nowMs: number;
  onClick: () => void;
}) {
  const isFull = energyState.energy >= energyState.max;
  const isEmpty = energyState.energy < PVE_ENERGY_COST;
  const countdown = formatRegenCountdown(energyState.nextRegenAt, nowMs);

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'inline-flex items-center gap-1 rounded-md border px-2 py-1 font-royal text-[11px] font-black tabular-nums transition active:scale-95 cursor-pointer',
        isEmpty
          ? 'border-[#FB7185]/70 bg-[#4C0519]/75 text-[#FFE4E6] hover:border-[#FFE4E6]'
          : 'border-[#0AC8B9]/65 bg-[#0A2536]/85 text-[#76E8C6] hover:border-[#f7d18a]',
      ].join(' ')}
      title={`Énergie solo (${energyState.energy}/${energyState.max}) — cliquer pour plus d'infos`}
    >
      <svg
        viewBox="0 0 24 24"
        className={isEmpty ? 'w-3 h-3 text-[#FB7185]' : 'w-3 h-3 text-[#FACC15]'}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M13 2L4.5 13H11l-1 9 9.5-12H13l0-8z" />
      </svg>
      <span>
        {energyState.energy}/{energyState.max}
      </span>
      {!isFull && countdown && (
        <span className="text-[9.5px] font-bold text-[#F7D18A] opacity-90">
          {countdown}
        </span>
      )}
      {!isFull && (
        <span
          aria-hidden="true"
          className="ml-0.5 inline-flex size-3.5 items-center justify-center rounded-sm bg-[#f7d18a]/25 text-[10px] font-black leading-none text-[#f7d18a]"
        >
          +
        </span>
      )}
    </button>
  );
}

const PVE_CACHE_STORAGE_KEY = 'slop-royale:pve-cache:v1';

function buildOfflinePveData(): PveStagesResponse {
  try {
    const raw = window.localStorage.getItem(PVE_CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PveStagesResponse> | null;
      if (parsed && Array.isArray(parsed.chapters) && Array.isArray(parsed.stages)) {
        return {
          ...(parsed as PveStagesResponse),
          energy: {
            energy: PVE_ENERGY_MAX,
            max: PVE_ENERGY_MAX,
            nextRegenAt: null,
            regenIntervalMs: PVE_ENERGY_REGEN_MS,
          },
        };
      }
    }
  } catch {
    // Ignore storage/parse errors and build from static definitions
  }

  const chapters: PveChapterView[] = PVE_CHAPTERS.map((ch) => ({
    ...ch,
    unlocked: !ch.comingSoon,
    completed: false,
  }));
  const stages: PveStageView[] = PVE_STAGES.map((st) => ({
    ...st,
    unlocked: true,
    cleared: false,
    bestStars: 0,
    bestTimeSec: 0,
    clearCount: 0,
  }));
  return {
    chapters,
    stages,
    totalStars: 0,
    maxStars: PVE_STAGES.length * 3,
    repeatRewardsRemainingToday: PVE_DAILY_REPEAT_REWARD_CAP,
    dailyRepeatRewardCap: PVE_DAILY_REPEAT_REWARD_CAP,
    energy: {
      energy: PVE_ENERGY_MAX,
      max: PVE_ENERGY_MAX,
      nextRegenAt: null,
      regenIntervalMs: PVE_ENERGY_REGEN_MS,
    },
  };
}

function readCachedPveData(): PveStagesResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PVE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PveStagesResponse> | null;
    if (parsed && Array.isArray(parsed.chapters) && Array.isArray(parsed.stages)) {
      return parsed as PveStagesResponse;
    }
  } catch {
    // Ignore storage/parse errors
  }
  return null;
}

export function PveTabView({
  isActive = true,
  activeDeck,
  serverStatus,
  isBusy,
  pveError,
  initialChapterId = null,
  focusStageId = null,
  onSelectChapterId,
  onStartPveStage,
  onRetryServerCheck,
}: PveTabViewProps) {
  const { profile, equippedSkins, refreshProfile } = useProfile();
  const playerLevel = profile?.level ?? 1;
  const [data, setData] = useState<PveStagesResponse | null>(() => readCachedPveData());
  const [energyState, setEnergyState] = useState<PveEnergyState | null>(
    () => readCachedPveData()?.energy ?? null
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [usingOfflineFallback, setUsingOfflineFallback] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [loading, setLoading] = useState(() => readCachedPveData() === null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hasAutoSelectedChapterRef = useRef(Boolean(initialChapterId));
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    initialChapterId ?? 'goblin_glade'
  );
  const [briefingStageId, setBriefingStageId] = useState<string | null>(null);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [energyInfoOpen, setEnergyInfoOpen] = useState(false);
  const [buyingEnergy, setBuyingEnergy] = useState(false);
  const [buyEnergyError, setBuyEnergyError] = useState<string | null>(null);
  const [buyEnergySuccess, setBuyEnergySuccess] = useState<string | null>(null);

  const isOfflineMode = usingOfflineFallback;
  const isConnectionUnavailable = serverStatus === 'offline' || Boolean(loadError);

  useEffect(() => {
    if (!isActive) return;
    if (usingOfflineFallback) {
      const offlineData = buildOfflinePveData();
      setData(offlineData);
      setEnergyState(offlineData.energy);
      setLoadError(null);
      setLoading(false);
      if (
        initialChapterId &&
        offlineData.chapters.some((c) => c.id === initialChapterId)
      ) {
        setSelectedChapterId(initialChapterId);
      }
      return;
    }

    let active = true;
    setLoading((prev) => (data ? false : prev));
    setLoadError(null);

    if (serverStatus === 'offline') {
      setLoadError(
        'Serveur injoignable : la campagne PvE ne peut pas être synchronisée pour le moment.'
      );
      setLoading(false);
      return;
    }

    void fetchPveStagesApi()
      .then((res) => {
        if (!active) return;
        setUsingOfflineFallback(false);
        setLoadError(null);
        setData(res);
        try {
          window.localStorage.setItem(PVE_CACHE_STORAGE_KEY, JSON.stringify(res));
        } catch {
          // Ignore quota errors
        }
        if (res.energy) {
          setEnergyState(res.energy);
          setNowMs(Date.now());
        }
        const ownedIds = profile?.ownedSkinIds ?? [];
        const hasUnreconciledSkin = res.stages.some((s) => {
          const skinId = s.firstClearRewards.skinId;
          if (!skinId) return false;
          const minStars = s.firstClearRewards.skinMinStars ?? 1;
          return s.bestStars >= minStars && !ownedIds.includes(skinId);
        });
        if (hasUnreconciledSkin) {
          void refreshProfile();
        }
        const hasPreferredChapter =
          initialChapterId &&
          res.chapters.some((c) => c.id === initialChapterId);
        if (hasPreferredChapter && initialChapterId) {
          hasAutoSelectedChapterRef.current = true;
          setSelectedChapterId(initialChapterId);
        } else if (!hasAutoSelectedChapterRef.current) {
          hasAutoSelectedChapterRef.current = true;
          const nextTarget =
            res.stages.find((s) => s.unlocked && !s.cleared) ??
            [...res.stages].reverse().find((s) => s.unlocked) ??
            res.stages[0];
          if (nextTarget) {
            setSelectedChapterId(nextTarget.chapterId);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setLoadError(
          'Impossible de synchroniser la campagne PvE avec le serveur. Vérifie ta connexion.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    isActive,
    initialChapterId,
    profile?.id,
    profile?.xp,
    refreshProfile,
    serverStatus,
    usingOfflineFallback,
    retryNonce,
  ]);

  const liveEnergy: PveEnergyState | null = (() => {
    if (!energyState) return null;
    if (energyState.energy >= energyState.max || energyState.nextRegenAt === null) {
      return energyState;
    }
    const baseUpdatedAt = energyState.nextRegenAt - energyState.regenIntervalMs;
    return toPveEnergyState(energyState.energy, baseUpdatedAt, nowMs);
  })();

  const isEnergyFull = liveEnergy ? liveEnergy.energy >= liveEnergy.max : true;
  const hasEnoughEnergy = liveEnergy ? liveEnergy.energy >= PVE_ENERGY_COST : true;

  useEffect(() => {
    if (!isActive || !energyState || isEnergyFull) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isActive, energyState, isEnergyFull]);

  const chapters = data?.chapters ?? [];
  const allStages = data?.stages ?? [];
  const totalStars = data?.totalStars ?? 0;
  const maxStars = data?.maxStars ?? PVE_STAGES.length * 3;
  const clearedStageIds = new Set(
    allStages.filter((s) => s.cleared).map((s) => s.id)
  );
  const resolveChapterUnlocked = (ch: PveChapterView): boolean =>
    typeof ch.unlocked === 'boolean'
      ? ch.unlocked
      : isPveChapterUnlocked(ch.id, clearedStageIds, totalStars);

  const activeChapter =
    chapters.find((c) => c.id === selectedChapterId) ?? chapters[0];
  const chapterStages = allStages.filter(
    (s) => s.chapterId === (activeChapter?.id ?? selectedChapterId)
  );
  const briefingStage = briefingStageId
    ? allStages.find((s) => s.id === briefingStageId) ?? null
    : null;

  const chapterStars = chapterStages.reduce((acc, s) => acc + s.bestStars, 0);
  const chapterMaxStars = Math.max(3, chapterStages.length * 3);
  const isChapterUnlocked = activeChapter
    ? resolveChapterUnlocked(activeChapter)
    : false;
  const activeAccent = activeChapter?.accentHex ?? '#22C55E';

  useEffect(() => {
    if (!focusStageId || loading) return;
    const id = window.requestAnimationFrame(() => {
      const el = document.querySelector(`[data-stage-id="${focusStageId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [focusStageId, loading, selectedChapterId]);

  const handleBuyEnergy = async (amount: number) => {
    if (buyingEnergy || isOfflineMode) return;
    setBuyingEnergy(true);
    setBuyEnergyError(null);
    setBuyEnergySuccess(null);
    try {
      const res = await buyPveEnergyApi(amount);
      setEnergyState(res.energy);
      setNowMs(Date.now());
      setBuyEnergySuccess(
        `+${res.amountBought} énergie rechargée (-${res.goldSpent} Or).`
      );
      await refreshProfile();
    } catch (err) {
      setBuyEnergyError(
        err instanceof Error
          ? err.message
          : 'Impossible de recharger l’énergie pour le moment.'
      );
    } finally {
      setBuyingEnergy(false);
    }
  };

  const handleSelectChapter = (chapterId: string) => {
    audioEngine.playUiClick();
    setSelectedChapterId(chapterId);
    onSelectChapterId?.(chapterId);
    setAtlasOpen(false);
  };

  return (
    <>
      <ScreenHeading
        title="Campagne"
        rightSlot={
          data && (
            isOfflineMode ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#0AC8B9]/55 bg-[#0A2536]/85 px-2 py-0.5 font-royal text-[10px] font-black uppercase text-[#76E8C6]">
                Hors ligne
              </span>
            ) : (
              liveEnergy && (
                <PveEnergyGauge
                  energyState={liveEnergy}
                  nowMs={nowMs}
                  onClick={() => {
                    audioEngine.playUiClick();
                    setEnergyInfoOpen(true);
                  }}
                />
              )
            )
          )
        }
      />

      {/* Bannière illustrée du Monde Actif (cliquable pour voir tous les mondes) */}
      <button
        type="button"
        onClick={() => {
          audioEngine.playUiClick();
          setAtlasOpen(true);
        }}
        aria-label="Choisir un monde"
        className="group relative flex min-h-[120px] sm:min-h-[132px] w-full shrink-0 flex-col justify-between overflow-hidden rounded-tl-[26px] rounded-tr-[48px] rounded-br-[28px] rounded-bl-md border bg-[#193029] px-3.5 pt-2.5 pb-2.5 text-left shadow-[0_6px_18px_rgba(0,0,0,0.55)] cursor-pointer transition hover:brightness-110 active:scale-[0.99]"
        style={{ borderColor: `${activeAccent}aa` }}
      >
        <WorldArt
          chapterId={activeChapter?.id ?? selectedChapterId}
          className="pointer-events-none absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#09171afc,transparent_82%),linear-gradient(90deg,#0c1a1bbc,transparent)]"
        />

        <div className="relative flex items-center justify-between gap-2">
          <span className="font-royal text-xs font-black uppercase tracking-[0.12em] text-[#f7d18a] drop-shadow-[0_1px_2px_#000]">
            {activeChapter?.worldLabel ?? 'Monde 1'}
            {activeChapter?.branchLabel ? ` — ${activeChapter.branchLabel}` : ''}
          </span>
        </div>

        <div className="relative mt-2">
          <div className="flex items-end justify-between gap-2">
            <h2 className="font-royal text-xl sm:text-[24px] leading-tight font-black text-[#fff5dd] truncate">
              {activeChapter ? shortChapterTitle(activeChapter.title) : 'Campagne'}
            </h2>
            {chapterStages.length === 0 ? (
              <span
                className="shrink-0 font-royal text-xs font-black uppercase"
                style={{ color: activeAccent }}
              >
                Bientôt
              </span>
            ) : (
              <span className="shrink-0 font-royal text-xs sm:text-sm font-extrabold text-[#f7d18a] tabular-nums">
                ★ {chapterStars}/{chapterMaxStars}
              </span>
            )}
          </div>
          {chapterStages.length > 0 && (
            <progress
              aria-label="Étoiles collectées"
              className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full accent-[#d7b96e]"
              value={chapterStars}
              max={chapterMaxStars}
            />
          )}
        </div>
      </button>

      {/* Corps défilant : étapes du voyage ou panneau Monde à venir */}
      <div className="flex-1 min-h-0 overflow-y-auto mobile-scroll pr-1 space-y-2.5 pb-1">
        {isOfflineMode && (
          <div
            role="status"
            className="rounded-xl border border-[#F59E0B]/65 bg-[#2A1B08]/90 px-3 py-2 flex flex-col gap-1.5"
          >
            <p className="text-[11px] text-[#FEF3C7] leading-snug">
              Mode hors ligne actif : pratique libre sans énergie. Les récompenses, étoiles et quêtes ne sont pas enregistrées.
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setUsingOfflineFallback(false);
                  setRetryNonce((n) => n + 1);
                  onRetryServerCheck?.();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/75 bg-[#091522] px-2.5 py-1 font-royal text-[10px] font-black uppercase text-[#FDE68A] hover:border-[#FEF3C7] cursor-pointer"
              >
                <MenuIcon name="refresh" size={12} />
                <span>Reconnecter</span>
              </button>
            </div>
          </div>
        )}
        {!loading && !isOfflineMode && isConnectionUnavailable && (
          <div
            role="alert"
            className="rounded-xl border border-[#F59E0B]/70 bg-[#2A1B08]/95 px-3 py-2.5 flex flex-col gap-2"
          >
            <p className="text-[11px] text-[#FEF3C7] leading-snug">
              {loadError ??
                'Serveur injoignable : la campagne PvE ne peut pas être synchronisée pour le moment.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  setRetryNonce((n) => n + 1);
                  onRetryServerCheck?.();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/75 bg-[#091522] px-2.5 py-1 font-royal text-[10px] font-black uppercase text-[#FDE68A] hover:border-[#FEF3C7] cursor-pointer"
              >
                <MenuIcon name="refresh" size={12} />
                <span>Réessayer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  const offlineData = buildOfflinePveData();
                  setData(offlineData);
                  setEnergyState(offlineData.energy);
                  setLoadError(null);
                  setUsingOfflineFallback(true);
                }}
                className="rounded-md border border-[#0AC8B9]/65 bg-[#0A2536] px-2.5 py-1 font-royal text-[10px] font-black uppercase text-[#76E8C6] hover:border-[#76E8C6] cursor-pointer"
              >
                Mode hors ligne (Pratique)
              </button>
            </div>
          </div>
        )}
        {!loading && activeChapter && !isChapterUnlocked && (
          <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2">
            <MenuIcon name="lock" size={15} />
            <span>
              {activeChapter.unlockHint ??
                'Terminez les chapitres précédents pour débloquer ce monde.'}
            </span>
          </div>
        )}

        {loading && (
          <div className="mobile-bevel-panel p-5 text-center text-xs text-[#b8c6d0]">
            Chargement de la campagne PvE…
          </div>
        )}

        {!loading && activeChapter && chapterStages.length === 0 && (
          <PveUpcomingWorldPanel
            chapter={activeChapter}
            allChapters={chapters}
            allStages={allStages}
            totalStars={totalStars}
            maxStars={maxStars}
            unlocked={isChapterUnlocked}
            onSelectChapter={handleSelectChapter}
          />
        )}

        {!loading && chapterStages.length > 0 && (
          <section className="space-y-1.5">
            <div className="flex items-center gap-2 px-0.5">
              <h3 className="flex items-center gap-2 font-royal text-xs sm:text-sm font-bold text-[#f7d18a]">
                <span>Étapes du voyage</span>
                <Flourish className="w-16 opacity-85" />
              </h3>
            </div>

            <ol className="relative space-y-1 pl-0.5">
              {/* Ligne sinueuse pointillée */}
              <svg
                aria-hidden="true"
                viewBox="0 0 48 160"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-y-2 left-0 h-[calc(100%-16px)] w-10 opacity-75"
              >
                <path
                  d="M20 0q0 23 10 45t-8 38q-12 13 4 35t-6 42"
                  fill="none"
                  stroke="#b3a176"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray="2 5"
                />
              </svg>

              {chapterStages.map((stage, idx) => {
                const isBoss = stage.kind === 'boss_raid';
                const locked = !stage.unlocked;
                const isToxicPart1Start =
                  stage.chapterId === 'toxic_jungle' && stage.order === 1;
                const isToxicPart2Start =
                  stage.chapterId === 'toxic_jungle' && stage.order === 6;

                return (
                  <li key={stage.id} className="space-y-1.5">
                    {isToxicPart1Start && (
                      <div className="flex items-center gap-2 px-1 pt-1">
                        <span className="h-px flex-1 bg-[#A3E635]/35" />
                        <span className="font-royal font-black text-[9.5px] uppercase tracking-widest text-[#A3E635]">
                          Partie I — Jungle Toxique (Niv. 1–5)
                        </span>
                        <span className="h-px flex-1 bg-[#A3E635]/35" />
                      </div>
                    )}
                    {isToxicPart2Start && (
                      <div className="flex items-center gap-2 px-1 pt-2">
                        <span className="h-px flex-1 bg-[#A855F7]/45" />
                        <span className="font-royal font-black text-[9.5px] uppercase tracking-widest text-[#C084FC]">
                          Partie II — Forêt Sombre Obscure (Niv. 6–8)
                        </span>
                        <span className="h-px flex-1 bg-[#A855F7]/45" />
                      </div>
                    )}

                    <button
                      type="button"
                      data-stage-id={stage.id}
                      style={{
                        ['--stagger-delay' as string]: `${Math.min(idx, 10) * 32}ms`,
                      }}
                      onClick={() => {
                        audioEngine.playUiClick();
                        setBriefingStageId(stage.id);
                      }}
                      className={[
                        'relative flex min-h-[52px] w-full min-w-0 items-center gap-2.5 rounded-full px-1.5 py-1.5 text-left transition cursor-pointer hover:bg-[#102437]/85 ui-stagger-item',
                        locked ? 'opacity-65' : '',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'grid size-9 shrink-0 place-items-center rounded-full border font-royal text-xs font-black shadow-[0_0_0_2px_#0a1925]',
                          idx % 2 === 1 ? 'ml-1.5' : 'mr-1.5',
                          locked
                            ? 'border-[#334155] bg-[#0F172A] text-[#64748B]'
                            : isBoss
                              ? 'border-[#ce956a] bg-[#572e28] text-[#ffe0b4]'
                              : stage.cleared
                                ? 'border-[#849b72] bg-[#223a33] text-[#dcf2b4]'
                                : 'border-[#d3a459] bg-[#17334c] text-[#fff5dd]',
                        ].join(' ')}
                      >
                        {locked ? (
                          <MenuIcon name="lock" size={14} />
                        ) : isBoss ? (
                          <MenuIcon name="swords" size={14} />
                        ) : (
                          stage.order
                        )}
                      </span>

                      <span className="flex-1 min-w-0 border-b border-[#7d7852]/30 pb-1">
                        <span className="block font-royal text-xs sm:text-[13px] font-extrabold text-[#fff5dd] truncate">
                          {stage.title}
                        </span>
                        <span className="flex items-center gap-2 text-[10.5px] text-[#b8c6d0] truncate">
                          <span>{getStageKindLabel(stage)}</span>
                          <span
                            className={
                              playerLevel >= stage.recommendedLevel
                                ? 'text-[#4ADE80] font-bold'
                                : playerLevel >= stage.recommendedLevel - 2
                                  ? 'text-[#FACC15] font-bold'
                                  : 'text-[#FB7185] font-bold'
                            }
                          >
                            Niv. {stage.recommendedLevel}
                          </span>
                        </span>
                      </span>

                      <span className="flex flex-col items-end gap-0.5 shrink-0">
                        <StarRow stars={stage.bestStars} />
                      </span>

                      <MenuIcon name="right" size={15} className="text-[#b8c6d0]" />
                    </button>
                  </li>
                );
              })}
            </ol>

            {activeChapter &&
              !activeChapter.finalStageId &&
              activeChapter.plannedStageCount &&
              chapterStages.length < activeChapter.plannedStageCount && (
                <div className="mt-2 rounded-xl border border-[#93C5FD]/40 bg-[#0A1E33]/85 px-3 py-2 text-[11px] text-[#BAE6FD] leading-snug">
                  Niveaux {chapterStages.length + 1} à {activeChapter.plannedStageCount} (dont le Boss des Cimes) en cours de forge.
                </div>
              )}
          </section>
        )}
      </div>

      {/* Modale Atlas des Mondes */}
      <RoyalSheetModal
        open={atlasOpen}
        onClose={() => setAtlasOpen(false)}
        title="Atlas des mondes"
        kicker="Campagne PvE"
        headerRight={
          <span className="inline-flex items-center gap-1 rounded-md border border-[#c8aa6e]/70 bg-[#091522] px-2 py-1 font-royal text-[11px] font-black text-[#f7d18a] tabular-nums">
            ★ {totalStars}/{maxStars}
          </span>
        }
      >
        <div className="grid grid-cols-2 gap-2.5">
          {chapters.map((ch) => {
            const chStages = allStages.filter((s) => s.chapterId === ch.id);
            const chUnlocked = resolveChapterUnlocked(ch);
            const chStars = chStages.reduce((acc, s) => acc + s.bestStars, 0);
            const chMaxStars = Math.max(3, chStages.length * 3);
            const isSelected = ch.id === activeChapter?.id;
            const spanFull = Boolean(ch.isFinalWorld || ch.isBonus);

            return (
              <button
                key={ch.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectChapter(ch.id)}
                className={[
                  'relative flex flex-col justify-end overflow-hidden rounded-tl-2xl rounded-tr-[28px] rounded-br-xl rounded-bl-md border bg-[#102437] p-2.5 text-left transition cursor-pointer',
                  spanFull ? 'col-span-2 min-h-[104px]' : 'min-h-[108px]',
                  isSelected
                    ? 'border-[#76e8c6] ring-1 ring-[#76e8c6]'
                    : ch.isBonus
                      ? 'border-[#facc15]/80 hover:border-[#fef08a]'
                      : ch.isFinalWorld
                        ? 'border-[#c084fc]/80 hover:border-[#e9d5ff]'
                        : 'border-[#836a48] hover:border-[#f7d18a]',
                ].join(' ')}
              >
                <WorldArt
                  chapterId={ch.id}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-[linear-gradient(0deg,#081520_0%,#081520d9_48%,transparent_90%)]"
                />
                <div className="absolute top-2 inset-x-2 flex items-center justify-between gap-1.5">
                  <span
                    className="grid size-6 place-items-center rounded-full border bg-[#091522] font-royal text-[10px] font-black shrink-0"
                    style={{
                      borderColor: ch.isBonus || ch.isFinalWorld ? ch.accentHex : '#cba672',
                      color: ch.isBonus || ch.isFinalWorld ? ch.accentHex : '#f7d18a',
                    }}
                  >
                    {shortWorldKey(ch)}
                  </span>
                  {(ch.branchLabel || ch.isFinalWorld || ch.isBonus) && (
                    <span
                      className="rounded px-1.5 py-0.5 bg-[#091522]/90 border font-royal text-[8.5px] font-black uppercase tracking-wider"
                      style={{
                        borderColor: `${ch.accentHex}88`,
                        color: ch.accentHex,
                      }}
                    >
                      {ch.isBonus
                        ? 'Bonus Étoiles'
                        : ch.isFinalWorld
                          ? 'Monde Final'
                          : ch.branchLabel}
                    </span>
                  )}
                </div>
                <span className="relative font-royal text-xs sm:text-[13px] leading-tight font-black text-[#fff5dd]">
                  {shortChapterTitle(ch.title)}
                </span>
                <span className="relative mt-0.5 flex items-center gap-1 text-[11px] font-bold text-[#f7d18a] tabular-nums">
                  {ch.isBonus ? (
                    <>
                      <MenuIcon name={chUnlocked ? 'sparkles' : 'lock'} size={12} />
                      <span>
                        {typeof ch.unlockRequiresStars === 'number'
                          ? `★ ${totalStars}/${ch.unlockRequiresStars}`
                          : 'Seuil ★ à définir'}
                      </span>
                    </>
                  ) : !chUnlocked ? (
                    <>
                      <MenuIcon name="lock" size={12} />
                      <span>Verrouillé</span>
                    </>
                  ) : chStages.length === 0 ? (
                    <span>
                      {ch.plannedStageCount
                        ? `${ch.plannedStageCount} niv. · Bientôt`
                        : 'Bientôt'}
                    </span>
                  ) : (
                    <span>
                      ★ {chStars}/{chMaxStars}
                    </span>
                  )}
                  {isSelected && (
                    <MenuIcon name="check" size={14} className="text-[#76e8c6] ml-auto" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </RoyalSheetModal>

      {/* Modale Briefing de Mission */}
      <RoyalSheetModal
        open={Boolean(briefingStage)}
        onClose={() => setBriefingStageId(null)}
        title={briefingStage?.title ?? 'Mission'}
        kicker={briefingStage ? getStageKindLabel(briefingStage) : undefined}
      >
        {briefingStage && (() => {
          const rewardSkin = briefingStage.firstClearRewards.skinId
            ? getSkinDef(briefingStage.firstClearRewards.skinId)
            : undefined;
          const rewardSkinMinStars =
            briefingStage.firstClearRewards.skinMinStars ?? 1;
          const skinUnlocked = Boolean(
            rewardSkin && profile?.ownedSkinIds?.includes(rewardSkin.id)
          );
          const rarityLabel = rewardSkin
            ? SKIN_RARITY_LABELS[rewardSkin.rarity]
            : '';

          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <StarRow stars={briefingStage.bestStars} size="md" />
                <span
                  className={[
                    'text-[11px] font-royal font-bold tabular-nums',
                    playerLevel >= briefingStage.recommendedLevel
                      ? 'text-[#4ADE80]'
                      : playerLevel >= briefingStage.recommendedLevel - 2
                        ? 'text-[#FACC15]'
                        : 'text-[#FB7185]',
                  ].join(' ')}
                >
                  Niv. {playerLevel} / {briefingStage.recommendedLevel} rec.
                </span>
              </div>

              <p className="text-xs text-[#b8c6d0] leading-relaxed">
                {briefingStage.description}
              </p>

              {/* Forces ennemies */}
              <div className="mobile-bevel-panel p-2.5 space-y-1.5">
                <span className="font-royal text-[10px] font-bold uppercase tracking-wider text-[#f7d18a]">
                  Forces ennemies
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {briefingStage.enemyPreviewIds.map((enemyId) => {
                    const enemy = getCharacterDef(enemyId);
                    return (
                      <div
                        key={enemyId}
                        className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#091522] border border-[#61543f]"
                      >
                        {enemy.visuals.spriteFrontUrl && (
                          <img
                            src={enemy.visuals.spriteFrontUrl}
                            alt={enemy.name}
                            className="w-5 h-5 object-contain"
                          />
                        )}
                        <span className="text-[11px] font-semibold text-[#fff5dd]">
                          {enemy.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Récompenses */}
              <div className="mobile-bevel-panel p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-royal text-[10px] font-bold uppercase tracking-wider text-[#f7d18a]">
                    {briefingStage.cleared
                      ? 'Récompense de répétition'
                      : 'Récompense 1re Victoire'}
                  </span>
                  {briefingStage.cleared && (
                    <span className="text-[10px] text-[#b8c6d0]">
                      Terminé ×{briefingStage.clearCount}
                    </span>
                  )}
                </div>

                {!briefingStage.cleared ? (
                  <div className="flex items-center gap-3 flex-wrap text-xs font-bold">
                    <span className="inline-flex items-center gap-1 text-[#f7d18a] tabular-nums">
                      <RoyalGoldIcon className="w-3.5 h-3.5" />+
                      {briefingStage.firstClearRewards.royalGold}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#76e8c6] tabular-nums">
                      <TranscendentCrystalIcon className="w-3.5 h-3.5" />+
                      {briefingStage.firstClearRewards.transcendentCrystals}
                    </span>
                    <span className="text-[#fff5dd] tabular-nums">
                      +{briefingStage.firstClearRewards.xp} XP
                    </span>
                    {briefingStage.firstClearRewards.chestTier && (
                      <span className="inline-flex items-center gap-1 text-[#FDE68A]">
                        <ChestIcon
                          tier={briefingStage.firstClearRewards.chestTier}
                          className="w-4 h-4"
                        />
                        {CHEST_TIER_LABELS[briefingStage.firstClearRewards.chestTier]}
                      </span>
                    )}
                    {rewardSkin && rewardSkinMinStars <= 1 && (
                      <span className="inline-flex items-center gap-1.5 text-[#E9D5FF]">
                        <img
                          src={rewardSkin.portraitAsset}
                          alt={rewardSkin.name}
                          className="w-4 h-4 rounded object-cover"
                        />
                        {rewardSkin.name}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-3 flex-wrap text-xs font-bold">
                    <span className="inline-flex items-center gap-1 text-[#f7d18a] tabular-nums">
                      <RoyalGoldIcon className="w-3.5 h-3.5" />+
                      {briefingStage.repeatRewards.royalGold} Or
                    </span>
                    <span className="text-[#fff5dd] tabular-nums">
                      +{briefingStage.repeatRewards.xp} XP
                    </span>
                  </div>
                )}

                {rewardSkin && rewardSkinMinStars > 1 && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#61543f]/50">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={rewardSkin.portraitAsset}
                        alt={rewardSkin.name}
                        className="w-6 h-6 rounded object-cover border border-[#C8AA6E]/80 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-royal font-black text-[9.5px] uppercase text-[#FACC15]">
                          Défi {rewardSkinMinStars}★ — Skin {rarityLabel}
                        </div>
                        <div className="text-[11px] font-bold text-[#F3E8FF] truncate">
                          {rewardSkin.name}
                        </div>
                      </div>
                    </div>
                    <span
                      className={
                        skinUnlocked
                          ? 'font-royal font-bold text-[10px] uppercase text-[#86EFAC] shrink-0'
                          : 'font-royal font-bold text-[10px] uppercase text-[#FACC15] shrink-0'
                      }
                    >
                      {skinUnlocked ? 'Débloqué' : '3★ requis'}
                    </span>
                  </div>
                )}
              </div>

              {/* Aperçu du deck actif */}
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-bold text-[#b8c6d0]">Deck actif :</span>
                <div className="flex items-center gap-1.5">
                  {activeDeck.map((cardId) => {
                    const cardDef = getCharacterDef(cardId);
                    const cardLv =
                      profile?.cards.find((c) => c.cardId === cardId)?.level ?? 1;
                    return (
                      <div key={cardId} className="relative size-9">
                        <CardPortrait
                          cardArt={resolveCardPortraitArt(cardDef.id, equippedSkins)}
                          alt={cardDef.name}
                          badge={cardDef.visuals.placeholder.badge}
                          sizes="36px"
                          className="size-9 rounded-lg border border-[#a88652] object-cover"
                        />
                        <span className="absolute -bottom-1 -right-1 px-1 rounded bg-[#091522] border border-[#d3a459] text-[8.5px] font-royal font-black text-[#f7d18a]">
                          {cardLv}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {pveError && (
                <div className="royal-crimson-banner rounded-lg px-3 py-1.5 text-xs font-semibold">
                  {pveError}
                </div>
              )}

              <button
                type="button"
                disabled={
                  !briefingStage.unlocked ||
                  isBusy ||
                  (!isOfflineMode && !hasEnoughEnergy)
                }
                onClick={() => {
                  audioEngine.playUiConfirm();
                  const id = briefingStage.id;
                  setBriefingStageId(null);
                  onStartPveStage(id, { offlinePractice: isOfflineMode });
                }}
                className={[
                  'w-full min-h-[44px] px-4 inline-flex items-center justify-center gap-2 font-royal font-black text-sm uppercase tracking-wider',
                  !briefingStage.unlocked ||
                  isBusy ||
                  (!isOfflineMode && !hasEnoughEnergy)
                    ? 'mobile-bevel-panel text-[#64748B] cursor-not-allowed'
                    : briefingStage.kind === 'boss_raid'
                      ? 'royal-god-btn rounded-md cursor-pointer'
                      : 'mobile-crown-btn cursor-pointer',
                ].join(' ')}
              >
                {isOfflineMode ? (
                  <span>
                    {briefingStage.unlocked
                      ? 'Jouer hors ligne (Pratique)'
                      : 'Niveau verrouillé'}
                  </span>
                ) : !hasEnoughEnergy && briefingStage.unlocked ? (
                  <span>
                    Énergie épuisée
                    {liveEnergy?.nextRegenAt
                      ? ` (${formatRegenCountdown(liveEnergy.nextRegenAt, nowMs)})`
                      : ''}
                  </span>
                ) : (
                  <>
                    <span>
                      {getLaunchCtaLabel(briefingStage, true, isBusy)}
                    </span>
                    {briefingStage.unlocked && !isBusy && (
                      <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-black/35 text-[11px] text-[#FEF08A] tabular-nums">
                        ⚡{PVE_ENERGY_COST}
                      </span>
                    )}
                  </>
                )}
              </button>

              {!isOfflineMode && !hasEnoughEnergy && briefingStage.unlocked && (
                <button
                  type="button"
                  disabled={
                    buyingEnergy || (profile?.royalGold ?? 0) < PVE_ENERGY_GOLD_COST
                  }
                  onClick={() => {
                    audioEngine.playUiConfirm();
                    void handleBuyEnergy(1);
                  }}
                  className={[
                    'w-full min-h-[40px] px-4 inline-flex items-center justify-center gap-2 rounded-lg font-royal text-xs font-black uppercase tracking-wider transition',
                    !buyingEnergy && (profile?.royalGold ?? 0) >= PVE_ENERGY_GOLD_COST
                      ? 'royal-gold-btn cursor-pointer'
                      : 'bg-[#0f172a] border border-[#334155] text-[#64748b] cursor-not-allowed',
                  ].join(' ')}
                >
                  <span>
                    {buyingEnergy
                      ? 'Recharge en cours…'
                      : 'Recharger (+1 énergie)'}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <RoyalGoldIcon className="w-3.5 h-3.5" />
                    {PVE_ENERGY_GOLD_COST}
                  </span>
                </button>
              )}
              {buyEnergyError && !energyInfoOpen && (
                <div className="text-center text-[11px] font-semibold text-[#fb7185]">
                  {buyEnergyError}
                </div>
              )}
            </div>
          );
        })()}
      </RoyalSheetModal>

      <CurrencyInfoModal
        kind={energyInfoOpen ? 'energy' : null}
        onClose={() => {
          setEnergyInfoOpen(false);
          setBuyEnergyError(null);
          setBuyEnergySuccess(null);
        }}
        royalGold={profile?.royalGold ?? 0}
        energyState={liveEnergy}
        nowMs={nowMs}
        onBuyEnergy={isOfflineMode ? undefined : handleBuyEnergy}
        buyingEnergy={buyingEnergy}
        buyEnergyError={buyEnergyError}
        buyEnergySuccess={buyEnergySuccess}
      />
    </>
  );
}
