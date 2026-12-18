import { useEffect, useState } from 'react';
import {
  CHEST_TIER_LABELS,
  getCharacterDef,
  getSkinDef,
  isPveChapterUnlocked,
  type PveChapterView,
  type PveStageView,
  type PveStagesResponse,
  type SkinRarity,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { fetchPveStagesApi } from '../net/pveApi';
import { AudioToggleButton } from './AudioToggleButton';
import { CardPortrait } from './CardPortrait';
import {
  ChestIcon,
  RoyalGoldIcon,
  TranscendentCrystalIcon,
} from './CurrencyIcons';
import { PveUpcomingWorldPanel } from './PveUpcomingWorldPanel';

interface PveTabViewProps {
  activeDeck: string[];
  serverStatus: 'checking' | 'online' | 'offline';
  isBusy: boolean;
  pveError: string | null;
  onStartPveStage: (stageId: string) => void;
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

function StarRow({ stars, max = 3, size = 'sm' }: { stars: number; max?: number; size?: 'sm' | 'md' }) {
  const px = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  return (
    <div className="flex items-center gap-0.5" aria-label={`${stars} sur ${max} étoiles`}>
      {Array.from({ length: max }).map((_, idx) => {
        const filled = idx < stars;
        return (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            className={`${px} ${filled ? 'text-[#FACC15] drop-shadow-[0_0_4px_rgba(250,204,21,0.55)]' : 'text-[#334155]'}`}
            fill="currentColor"
          >
            <path d="M12 2.5l2.9 6.02 6.64.96-4.8 4.68 1.13 6.6L12 17.65l-5.87 3.11 1.13-6.6-4.8-4.68 6.64-.96L12 2.5z" />
          </svg>
        );
      })}
    </div>
  );
}

export function PveTabView({
  activeDeck,
  serverStatus,
  isBusy,
  pveError,
  onStartPveStage,
}: PveTabViewProps) {
  const { profile } = useProfile();
  const playerLevel = profile?.level ?? 1;
  const [data, setData] = useState<PveStagesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string>('goblin_glade');
  const [selectedStageId, setSelectedStageId] = useState<string>('goblin_glade_1');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    void fetchPveStagesApi()
      .then((res) => {
        if (!active) return;
        setData(res);
        // Sélectionner automatiquement le dernier niveau débloqué non encore complété (ou le dernier débloqué)
        const nextTarget =
          res.stages.find((s) => s.unlocked && !s.cleared) ??
          [...res.stages].reverse().find((s) => s.unlocked) ??
          res.stages[0];
        if (nextTarget) {
          setSelectedChapterId(nextTarget.chapterId);
          setSelectedStageId(nextTarget.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger la campagne PvE.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile?.id, profile?.xp]);

  const chapters = data?.chapters ?? [];
  const allStages = data?.stages ?? [];
  const clearedStageIds = new Set(
    allStages.filter((s) => s.cleared).map((s) => s.id)
  );
  const resolveChapterUnlocked = (ch: PveChapterView): boolean =>
    typeof ch.unlocked === 'boolean'
      ? ch.unlocked
      : isPveChapterUnlocked(ch.id, clearedStageIds);

  const activeChapter =
    chapters.find((c) => c.id === selectedChapterId) ?? chapters[0];
  const chapterStages = allStages.filter(
    (s) => s.chapterId === (activeChapter?.id ?? selectedChapterId)
  );
  const selectedStage: PveStageView | undefined =
    chapterStages.find((s) => s.id === selectedStageId) ?? chapterStages[0];

  const chapterStars = chapterStages.reduce((acc, s) => acc + s.bestStars, 0);
  const chapterMaxStars = Math.max(3, chapterStages.length * 3);
  const progressPct = Math.round(
    (chapterStars / Math.max(1, chapterMaxStars)) * 100
  );
  const isChapterUnlocked = activeChapter
    ? resolveChapterUnlocked(activeChapter)
    : false;
  const activeAccent = activeChapter?.accentHex ?? '#22C55E';
  const shortChapterTitle = (title: string) =>
    title.includes('—') ? title.split('—')[1]!.trim() : title;

  const handleSelectChapter = (chapterId: string) => {
    audioEngine.playUiClick();
    setSelectedChapterId(chapterId);
    const stagesInChapter = allStages.filter((s) => s.chapterId === chapterId);
    const nextInChapter =
      stagesInChapter.find((s) => s.unlocked && !s.cleared) ??
      [...stagesInChapter].reverse().find((s) => s.unlocked) ??
      stagesInChapter[0];
    setSelectedStageId(nextInChapter?.id ?? '');
  };

  return (
    <div className="space-y-3">
      {/* En-tête Campagne */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-royal font-black text-xl tracking-wider text-[#FAF0D7] uppercase">
            Campagne Solo PvE
          </h2>
          <p className="text-xs text-[#A09B8C]">
            {activeChapter?.subtitle ??
              'Repoussez les tribus vertes et terrassez leur roi'}
          </p>
        </div>
        <AudioToggleButton />
      </div>

      {/* Sélecteur de Monde (Grille 2x2 avec embranchement Monde 3A / 3B) */}
      {chapters.length > 1 && (
        <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Sélection du monde PvE">
          {chapters.map((ch) => {
            const chStages = allStages.filter((s) => s.chapterId === ch.id);
            const chUnlocked = resolveChapterUnlocked(ch);
            const chStars = chStages.reduce((acc, s) => acc + s.bestStars, 0);
            const chMaxStars = Math.max(3, chStages.length * 3);
            const isSelected = ch.id === activeChapter?.id;

            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectChapter(ch.id)}
                style={
                  isSelected
                    ? {
                        borderColor: ch.accentHex,
                        boxShadow: `0 0 14px ${ch.accentHex}44`,
                        backgroundColor: `${ch.accentHex}1A`,
                      }
                    : undefined
                }
                className={[
                  'rounded-xl px-2.5 py-2 text-left transition-all cursor-pointer border relative overflow-hidden',
                  isSelected
                    ? ''
                    : chUnlocked
                      ? 'royal-stone-bar border-[#785A28]/70 hover:border-[#C8AA6E]'
                      : 'bg-[#070E1C]/85 border-[#1E293B] opacity-85 hover:opacity-100',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="font-royal font-black text-[9.5px] uppercase tracking-wider"
                    style={{ color: ch.accentHex }}
                  >
                    {ch.worldLabel ?? `Monde ${ch.order}`}
                  </span>
                  {!chUnlocked ? (
                    <span className="text-[9.5px] font-bold text-[#94A3B8]">
                      🔒 Verrouillé
                    </span>
                  ) : chStages.length === 0 ? (
                    <span
                      className="font-royal font-black text-[9.5px] uppercase tracking-wide"
                      style={{ color: ch.accentHex }}
                    >
                      ⏳ Bientôt
                    </span>
                  ) : (
                    <span className="font-royal font-black text-[10px] text-[#FACC15] tabular-nums">
                      ★ {chStars}/{chMaxStars}
                    </span>
                  )}
                </div>
                <div className="font-royal font-black text-xs text-[#FAF0D7] truncate mt-0.5">
                  {shortChapterTitle(ch.title)}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Bannière du Chapitre Actif */}
      <div className="royal-wood-panel rounded-2xl p-3.5 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 85% 20%, ${activeAccent}73, transparent 60%)`,
          }}
        />
        <div className="relative flex items-center justify-between gap-2 mb-2">
          <div>
            <span
              className="inline-block px-2 py-0.5 rounded font-royal font-bold text-[9.5px] uppercase tracking-wider mb-1 border"
              style={{
                backgroundColor: `${activeAccent}22`,
                borderColor: `${activeAccent}99`,
                color: '#FAF0D7',
              }}
            >
              {activeChapter?.worldLabel
                ? `${activeChapter.worldLabel}${activeChapter.branchLabel ? ` · ${activeChapter.branchLabel}` : ''} · Arène PvE`
                : 'Chapitre · Arène PvE'}
            </span>
            <h3 className="font-royal font-black text-sm text-[#FAF0D7] uppercase tracking-wide">
              {activeChapter ? shortChapterTitle(activeChapter.title) : 'Campagne'}
            </h3>
          </div>
          {chapterStages.length === 0 ? (
            <div className="royal-stone-bar rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 shrink-0">
              <span
                className="font-royal font-black text-xs uppercase tracking-wide"
                style={{ color: activeAccent }}
              >
                ⏳ À venir
              </span>
            </div>
          ) : (
            <div className="royal-stone-bar rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 shrink-0">
              <StarRow stars={1} max={1} size="md" />
              <span className="font-royal font-black text-xs text-[#FACC15] tabular-nums">
                {chapterStars} / {chapterMaxStars}
              </span>
            </div>
          )}
        </div>

        {chapterStages.length === 0 ? (
          <div className="h-1.5 rounded-full bg-[#060D1A] border border-[#785A28]/55 overflow-hidden">
            <div
              className="h-full w-full opacity-80"
              style={{
                background: `linear-gradient(90deg, ${activeAccent}33, ${activeAccent}, ${activeAccent}33)`,
              }}
            />
          </div>
        ) : (
          <div className="h-2 rounded-full bg-[#060D1A] border border-[#785A28]/70 overflow-hidden">
            <div
              className="h-full transition-all duration-250"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, ${activeAccent}, #FACC15)`,
              }}
            />
          </div>
        )}

        {data && (
          <div className="mt-2 flex items-center justify-between text-[10.5px] text-[#A09B8C]">
            <span>
              {chapterStages.length === 0
                ? 'Niveaux en préparation · Bientôt jouable'
                : `${chapterStages.length} niveaux · Niveaux de cartes actifs`}
            </span>
            <span className="tabular-nums text-[#C8AA6E] font-semibold">
              Bonus répétition : {data.repeatRewardsRemainingToday}/
              {data.dailyRepeatRewardCap} auj.
            </span>
          </div>
        )}
      </div>

      {!loading && activeChapter && !isChapterUnlocked && (
        <div className="royal-crimson-banner rounded-xl px-3.5 py-2.5 text-xs text-[#FFE4E6] font-semibold flex items-center gap-2">
          <span>🔒</span>
          <span>
            {activeChapter.unlockHint ??
              'Terminez les chapitres précédents pour débloquer ce monde.'}
          </span>
        </div>
      )}

      {loading && (
        <div className="royal-wood-panel rounded-2xl p-5 text-center text-xs text-[#A09B8C]">
          Chargement de la campagne PvE…
        </div>
      )}

      {!loading && loadError && (
        <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs text-[#FFE4E6] font-semibold">
          {loadError}
        </div>
      )}

      {!loading && activeChapter && chapterStages.length === 0 && (
        <PveUpcomingWorldPanel
          chapter={activeChapter}
          allChapters={chapters}
          allStages={allStages}
          unlocked={isChapterUnlocked}
          onSelectChapter={handleSelectChapter}
        />
      )}

      {!loading && chapterStages.length > 0 && (
        <>
          {/* Parcours des niveaux du monde sélectionné */}
          <div className="space-y-2.5 relative">
            {chapterStages.map((stage, idx) => {
              const isSelected = stage.id === selectedStage?.id;
              const isBoss = stage.kind === 'boss_raid';
              const isAssault = stage.kind === 'base_assault';
              const isSurvival = stage.kind === 'survival';
              const isDoubleRelic = stage.kind === 'double_relic';
              const isPlantHunt = stage.kind === 'plant_hunt';
              const locked = !stage.unlocked;
              const isToxicPart1Start = stage.chapterId === 'toxic_jungle' && stage.order === 1;
              const isToxicPart2Start = stage.chapterId === 'toxic_jungle' && stage.order === 6;

              return (
                <div key={stage.id} className="space-y-2">
                  {isToxicPart1Start && (
                    <div className="flex items-center gap-2 px-1 pt-0.5">
                      <span className="h-px flex-1 bg-[#A3E635]/35" />
                      <span className="font-royal font-black text-[10px] uppercase tracking-widest text-[#A3E635]">
                        Partie I · Jungle Toxique (Niv. 1–5)
                      </span>
                      <span className="h-px flex-1 bg-[#A3E635]/35" />
                    </div>
                  )}
                  {isToxicPart2Start && (
                    <div className="flex items-center gap-2 px-1 pt-2">
                      <span className="h-px flex-1 bg-[#A855F7]/45" />
                      <span className="font-royal font-black text-[10px] uppercase tracking-widest text-[#C084FC]">
                        Partie II · Forêt Sombre Obscure (Niv. 6–8)
                      </span>
                      <span className="h-px flex-1 bg-[#A855F7]/45" />
                    </div>
                  )}
                  <button
                    type="button"
                  style={{ ['--stagger-delay' as string]: `${Math.min(idx, 10) * 38}ms` }}
                  onClick={() => {
                    audioEngine.playUiClick();
                    setSelectedStageId(stage.id);
                  }}
                  className={[
                    'w-full text-left rounded-2xl p-3 transition-all cursor-pointer border relative overflow-hidden royal-card-press ui-stagger-item',
                    isSelected
                      ? isBoss
                        ? 'bg-[#2A0E16]/95 border-[#FB7185] shadow-[0_0_16px_rgba(244,63,94,0.28)]'
                        : isAssault
                          ? 'bg-[#10253B]/95 border-[#38BDF8] shadow-[0_0_16px_rgba(56,189,248,0.28)]'
                          : 'bg-[#0C1D2E]/95 border-[#FACC15] shadow-[0_0_14px_rgba(250,204,21,0.22)]'
                      : locked
                        ? 'bg-[#070E1C]/80 border-[#1E293B] opacity-70'
                        : 'royal-parchment border-[#785A28]/75 hover:border-[#C8AA6E]',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={[
                          'w-9 h-9 rounded-xl flex items-center justify-center font-royal font-black text-sm shrink-0 border',
                          locked
                            ? 'bg-[#0F172A] border-[#334155] text-[#64748B]'
                            : isBoss
                              ? 'bg-[#7F1D1D] border-[#FACC15] text-[#FEF08A]'
                              : isAssault
                                ? 'bg-[#0C4A6E] border-[#38BDF8] text-[#E0F2FE]'
                                : stage.cleared
                                  ? 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]'
                                  : 'bg-[#1E3A5F] border-[#C8AA6E] text-[#FAF0D7]',
                        ].join(' ')}
                      >
                        {locked
                          ? '🔒'
                          : isBoss
                            ? '👑'
                            : isDoubleRelic
                              ? '🏛️'
                              : isPlantHunt
                                ? '🌿'
                                : isAssault
                                  ? '⚔️'
                                  : isSurvival
                                    ? '⏳'
                                    : stage.order}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-royal font-black text-xs sm:text-[13px] text-[#FAF0D7] truncate">
                            {stage.title}
                          </span>
                          {isBoss && (
                            <span className="px-1.5 py-0.5 rounded bg-[#7F1D1D]/90 border border-[#FB7185]/70 font-royal font-black text-[8.5px] uppercase text-[#FFE4E6] shrink-0">
                              Boss · {formatStageDuration(stage.timeLimitSec)}
                            </span>
                          )}
                          {isDoubleRelic && (
                            <span className="px-1.5 py-0.5 rounded bg-[#78350F]/90 border border-[#FBBF24]/70 font-royal font-black text-[8.5px] uppercase text-[#FEF3C7] shrink-0">
                              Reliques · {formatStageDuration(stage.timeLimitSec)}
                            </span>
                          )}
                          {isAssault && (
                            <span className="px-1.5 py-0.5 rounded bg-[#0C4A6E]/90 border border-[#38BDF8]/70 font-royal font-black text-[8.5px] uppercase text-[#E0F2FE] shrink-0">
                              Siège · {formatStageDuration(stage.timeLimitSec)}
                            </span>
                          )}
                          {isSurvival && (
                            <span className="px-1.5 py-0.5 rounded bg-[#78350F]/90 border border-[#F59E0B]/70 font-royal font-black text-[8.5px] uppercase text-[#FEF3C7] shrink-0">
                              Survie · {formatStageDuration(stage.timeLimitSec)}
                            </span>
                          )}
                          {isPlantHunt && (
                            <span className="px-1.5 py-0.5 rounded bg-[#14532D]/90 border border-[#A3E635]/75 font-royal font-black text-[8.5px] uppercase text-[#ECFCCB] shrink-0">
                              Éradication · {formatStageDuration(stage.timeLimitSec)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10.5px] text-[#A09B8C]">
                          <span>
                            {isBoss
                              ? stage.boss?.bossBehavior === 'sandworm'
                                ? `Grand Boss · Arène libre (${formatStageDuration(stage.timeLimitSec)})`
                                : stage.boss?.bossBehavior === 'kraken'
                                  ? `Grand Boss · Krakosp (${formatStageDuration(stage.timeLimitSec)})`
                                  : stage.boss?.bossBehavior === 'leviathan'
                                    ? `Boss Final · Leviratr (${formatStageDuration(stage.timeLimitSec)})`
                                    : stage.boss?.bossBehavior === 'arebola'
                                      ? `Grand Boss · Arebola (${formatStageDuration(stage.timeLimitSec)})`
                                      : stage.boss?.bossBehavior === 'oscureov'
                                        ? `Boss Final · Oscureov (${formatStageDuration(stage.timeLimitSec)})`
                                        : 'Raid Boss multi-phases'
                              : isDoubleRelic
                                ? `Double Relique (${formatStageDuration(stage.timeLimitSec)})`
                                : isPlantHunt
                                  ? `Plantes Carnivores · ${stage.plantHunt?.plants.length ?? 0} à détruire`
                                  : isAssault
                                    ? `Attaque · Détruire la base (${formatStageDuration(stage.timeLimitSec)})`
                                  : isSurvival
                                    ? `Survie · Tenir ${formatStageDuration(stage.timeLimitSec)}`
                                    : `Défense · ${stage.waves?.length ?? 0} vagues`}
                          </span>
                          <span>•</span>
                          <span
                            className={`tabular-nums font-semibold ${
                              playerLevel >= stage.recommendedLevel
                                ? 'text-[#4ADE80]'
                                : playerLevel >= stage.recommendedLevel - 2
                                  ? 'text-[#FACC15]'
                                  : 'text-[#FB7185]'
                            }`}
                          >
                            Niv. joueur rec. {stage.recommendedLevel}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <StarRow stars={stage.bestStars} />
                      {!stage.cleared && stage.unlocked && (
                        <span className="text-[9.5px] font-bold text-[#4ADE80] uppercase tracking-wide">
                          1re Victoire +💎
                        </span>
                      )}
                      {stage.cleared && (
                        <span className="text-[9.5px] font-semibold text-[#94A3B8] tabular-nums">
                          Terminé ×{stage.clearCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                </div>
              );
            })}
          </div>

          {activeChapter?.upcomingSummary && (
            <div className="royal-stone-bar rounded-xl px-3 py-2 border border-[#38BDF8]/35 flex items-center justify-between gap-2 text-[11px] text-[#BAE6FD]">
              <span className="font-semibold">{activeChapter.upcomingSummary}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#091428] border border-[#785A28]/70 font-royal font-bold text-[9px] uppercase text-[#C8AA6E] shrink-0">
                {activeChapter.plannedStageCount ?? chapterStages.length} Niveaux
              </span>
            </div>
          )}

          {/* Fiche de briefing du niveau sélectionné */}
          {selectedStage && (
            <div className="royal-wood-panel rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-royal font-black text-sm uppercase tracking-wider text-[#FAF0D7]">
                      {selectedStage.title}
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded-md bg-[#091428]/90 border text-[10px] font-royal font-bold tabular-nums ${
                        playerLevel >= selectedStage.recommendedLevel
                          ? 'border-[#4ADE80]/60 text-[#4ADE80]'
                          : playerLevel >= selectedStage.recommendedLevel - 2
                            ? 'border-[#FACC15]/60 text-[#FACC15]'
                            : 'border-[#FB7185]/60 text-[#FB7185]'
                      }`}
                    >
                      Niv. joueur {playerLevel} / {selectedStage.recommendedLevel} rec.
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] mt-0.5 leading-relaxed">
                    {selectedStage.description}
                  </p>
                </div>
              </div>

              {/* Ennemis rencontrés */}
              <div className="royal-parchment rounded-xl p-2.5 space-y-1.5">
                <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                  Forces ennemies
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedStage.enemyPreviewIds.map((enemyId) => {
                    const enemy = getCharacterDef(enemyId);
                    return (
                      <div
                        key={enemyId}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#091428]/85 border border-[#785A28]/60"
                      >
                        {enemy.visuals.spriteFrontUrl && (
                          <img
                            src={enemy.visuals.spriteFrontUrl}
                            alt={enemy.name}
                            className="w-6 h-6 object-contain"
                          />
                        )}
                        <span className="text-[11px] font-semibold text-[#F0E6D2]">
                          {enemy.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Récompenses */}
              {(() => {
                const rewardSkin = selectedStage.firstClearRewards.skinId
                  ? getSkinDef(selectedStage.firstClearRewards.skinId)
                  : undefined;
                const rewardSkinMinStars =
                  selectedStage.firstClearRewards.skinMinStars ?? 1;
                const skinUnlocked = Boolean(
                  rewardSkin &&
                    (selectedStage.bestStars >= rewardSkinMinStars ||
                      profile?.ownedSkinIds?.includes(rewardSkin.id))
                );
                const rarityLabel = rewardSkin
                  ? SKIN_RARITY_LABELS[rewardSkin.rarity]
                  : '';

                return (
                  <div className="royal-parchment rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                        {selectedStage.cleared
                          ? 'Récompense de répétition'
                          : 'Récompense 1re Victoire'}
                      </span>
                      {selectedStage.cleared && (
                        <span className="text-[10px] text-[#94A3B8]">
                          1re victoire déjà obtenue
                        </span>
                      )}
                    </div>

                    {!selectedStage.cleared ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#C8AA6E]/60 text-xs font-bold text-[#FACC15] tabular-nums">
                          <RoyalGoldIcon className="w-3.5 h-3.5" />
                          +{selectedStage.firstClearRewards.royalGold} Or
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#0AC8B9]/60 text-xs font-bold text-[#67E8F9] tabular-nums">
                          <TranscendentCrystalIcon className="w-3.5 h-3.5" />
                          +{selectedStage.firstClearRewards.transcendentCrystals} Cristaux
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#785A28]/60 text-xs font-bold text-[#E2E8F0] tabular-nums">
                          +{selectedStage.firstClearRewards.xp} XP
                        </span>
                        {selectedStage.firstClearRewards.chestTier && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#F59E0B]/60 text-xs font-bold text-[#FDE68A]">
                            <ChestIcon
                              tier={selectedStage.firstClearRewards.chestTier}
                              className="w-4 h-4"
                            />
                            {CHEST_TIER_LABELS[selectedStage.firstClearRewards.chestTier]}
                          </span>
                        )}
                        {rewardSkin && rewardSkinMinStars <= 1 && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0C1F38] border border-[#A855F7]/75 text-xs font-bold text-[#E9D5FF]">
                            <img
                              src={rewardSkin.portraitAsset}
                              alt={rewardSkin.name}
                              className="w-4 h-4 rounded object-cover border border-[#C8AA6E]/70"
                            />
                            Skin {rarityLabel} · {rewardSkin.name}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#C8AA6E]/60 text-xs font-bold text-[#FACC15] tabular-nums">
                          <RoyalGoldIcon className="w-3.5 h-3.5" />
                          +{selectedStage.repeatRewards.royalGold} Or
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091428] border border-[#785A28]/60 text-xs font-bold text-[#E2E8F0] tabular-nums">
                          +{selectedStage.repeatRewards.xp} XP
                        </span>
                      </div>
                    )}

                    {rewardSkin && rewardSkinMinStars > 1 && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#1A1033]/85 border border-[#A855F7]/70 px-2 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={rewardSkin.portraitAsset}
                            alt={rewardSkin.name}
                            className="w-6 h-6 rounded object-cover border border-[#C8AA6E]/80 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-royal font-black text-[9.5px] uppercase tracking-wider text-[#FACC15]">
                              Défi {rewardSkinMinStars}★ · Skin {rarityLabel}
                            </div>
                            <div className="text-[11px] font-bold text-[#F3E8FF] truncate">
                              {rewardSkin.name}
                            </div>
                          </div>
                        </div>
                        {skinUnlocked ? (
                          <span className="px-1.5 py-0.5 rounded bg-[#052E16] border border-[#22C55E]/70 font-royal font-bold text-[9px] uppercase text-[#86EFAC] shrink-0">
                            Débloqué ✓
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-[#091428] border border-[#FACC15]/50 font-royal font-bold text-[9px] uppercase text-[#FACC15] shrink-0">
                            ★★★ Requis
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Aperçu du deck actif */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#A09B8C]">
                  Deck actif :
                </span>
                <div className="flex items-center gap-1.5">
                  {activeDeck.map((cardId) => {
                    const cardDef = getCharacterDef(cardId);
                    const cardLv =
                      profile?.cards.find((c) => c.cardId === cardId)?.level ?? 1;
                    return (
                      <div key={cardId} className="relative w-8.5 h-8.5">
                        <CardPortrait
                          cardArt={cardDef.visuals.cardArt}
                          alt={cardDef.name}
                          badge={cardDef.visuals.placeholder.badge}
                          sizes="36px"
                          className="w-8.5 h-8.5 rounded-lg border border-[#C8AA6E]/70 object-cover"
                        />
                        <span className="absolute -bottom-1 -right-1 px-1 rounded bg-[#091428] border border-[#C8AA6E]/80 text-[8.5px] font-royal font-black text-[#FACC15]">
                          {cardLv}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {pveError && (
                <div className="royal-crimson-banner rounded-lg px-3 py-1.5 text-xs text-[#FFE4E6] font-semibold">
                  {pveError}
                </div>
              )}

              <button
                type="button"
                disabled={!selectedStage.unlocked || serverStatus !== 'online' || isBusy}
                onClick={() => {
                  audioEngine.playUiConfirm();
                  onStartPveStage(selectedStage.id);
                }}
                className={[
                  'w-full py-3 px-4 rounded-xl font-royal font-black text-sm uppercase tracking-wider',
                  !selectedStage.unlocked || serverStatus !== 'online' || isBusy
                    ? 'royal-stone-bar text-[#64748B] cursor-not-allowed'
                    : selectedStage.kind === 'boss_raid'
                      ? 'royal-god-btn cursor-pointer'
                      : 'royal-gold-btn cursor-pointer',
                ].join(' ')}
              >
                {!selectedStage.unlocked
                  ? 'Niveau Verrouillé'
                  : serverStatus !== 'online'
                    ? 'Serveur requis pour PvE'
                    : isBusy
                      ? 'Connexion à l’arène…'
                      : selectedStage.kind === 'boss_raid'
                        ? 'Affronter le Boss'
                        : selectedStage.kind === 'double_relic'
                          ? selectedStage.doubleRelic?.relicDefId === 'abyss_lighthouse'
                            ? 'Briser les Phares'
                            : 'Briser les Obélisques'
                          : selectedStage.kind === 'plant_hunt'
                            ? 'Éradiquer les Plantes'
                            : selectedStage.kind === 'base_assault'
                              ? 'Lancer le Siège'
                            : selectedStage.kind === 'survival'
                              ? 'Survivre à la Tempête'
                              : 'Défendre le Donjon'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
