import type { PveChapterView, PveStageView } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';

interface PveUpcomingWorldPanelProps {
  chapter: PveChapterView;
  allChapters: readonly PveChapterView[];
  allStages: readonly PveStageView[];
  unlocked: boolean;
  onSelectChapter: (chapterId: string) => void;
}

interface BiomeMetadata {
  environment: string;
  threats: string;
  expedition: string;
  haloPrimary: string;
  haloSecondary: string;
  crestBg: string;
}

function getBiomeMetadata(chapter: PveChapterView): BiomeMetadata {
  if (chapter.id === 'toxic_jungle') {
    return {
      environment: 'Canopée & Marais Acides',
      threats: 'Spores & Venin Persistant',
      expedition: 'Niveaux & Boss en préparation',
      haloPrimary: 'rgba(163, 230, 53, 0.24)',
      haloSecondary: 'rgba(124, 58, 237, 0.18)',
      crestBg: 'linear-gradient(160deg, #14532D 0%, #091428 68%, #2E1065 100%)',
    };
  }
  if (chapter.id === 'snowy_peaks') {
    return {
      environment: 'Crêtes Glacées & Blizzard',
      threats: 'Givre Mordant & Avalanches',
      expedition: 'Niveaux & Boss en préparation',
      haloPrimary: 'rgba(147, 197, 253, 0.26)',
      haloSecondary: 'rgba(240, 249, 255, 0.14)',
      crestBg: 'linear-gradient(160deg, #1E3A5F 0%, #091428 68%, #0F172A 100%)',
    };
  }
  return {
    environment: 'Territoire Inexploré',
    threats: 'Gardiens Inconnus',
    expedition: 'Niveaux & Boss en préparation',
    haloPrimary: `${chapter.accentHex}38`,
    haloSecondary: 'rgba(200, 170, 110, 0.14)',
    crestBg: 'linear-gradient(160deg, #1B2A42 0%, #091428 100%)',
  };
}

function BiomeCrest({ chapter }: { chapter: PveChapterView }) {
  if (chapter.id === 'toxic_jungle') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#06121A"
          stroke="#C8AA6E"
          strokeWidth="2"
        />
        <path
          d="M20 12H28V17L33 26.5C34.2 28.8 32.5 31.5 29.9 31.5H18.1C15.5 31.5 13.8 28.8 15 26.5L20 17V12Z"
          fill="#14532D"
          stroke="#A3E635"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M17.5 25.5C20.5 24 22.8 26.5 25.5 25.5C27.8 24.6 29.3 25.2 30.8 26"
          stroke="#BEF264"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="22" cy="21" r="1.4" fill="#A3E635" />
        <circle cx="27" cy="19.5" r="1.1" fill="#C084FC" />
        <path
          d="M18.5 12H29.5"
          stroke="#F5EAD2"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (chapter.id === 'snowy_peaks') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#06121A"
          stroke="#C8AA6E"
          strokeWidth="2"
        />
        <path
          d="M12 32L21 17L26.5 25.5L30.5 20L36 32H12Z"
          fill="#1E3A5F"
          stroke="#93C5FD"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M18.2 21.7L21 17L23.8 21.7L22 22.6L21 21.4L19.9 22.6L18.2 21.7Z"
          fill="#F0F9FF"
        />
        <path
          d="M28.6 23.8L30.5 20L32.8 24.4L31.2 25L30.4 23.8L28.6 23.8Z"
          fill="#E0F2FE"
        />
        <path
          d="M24 10V14M22 12H26"
          stroke="#F5EAD2"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
      <path
        d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
        fill="#06121A"
        stroke="#C8AA6E"
        strokeWidth="2"
      />
      <circle cx="24" cy="23" r="6" stroke={chapter.accentHex} strokeWidth="2" />
    </svg>
  );
}

export function PveUpcomingWorldPanel({
  chapter,
  allChapters,
  allStages,
  unlocked,
  onSelectChapter,
}: PveUpcomingWorldPanelProps) {
  const biome = getBiomeMetadata(chapter);
  const shortTitle = chapter.title.includes('—')
    ? chapter.title.split('—')[1]!.trim()
    : chapter.title;
  const reqIds = chapter.unlockRequiresAnyChapterIds ?? [];
  const prerequisiteChapters = reqIds
    .map((id) => allChapters.find((c) => c.id === id))
    .filter((c): c is PveChapterView => Boolean(c));

  return (
    <div className="space-y-3">
      {/* Carte vitrine thématique du monde à venir */}
      <div
        className="royal-wood-panel rounded-2xl p-4 relative overflow-hidden"
        style={{ background: biome.crestBg }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 85% 18%, ${biome.haloPrimary}, transparent 58%), radial-gradient(circle at 12% 88%, ${biome.haloSecondary}, transparent 52%)`,
          }}
        />
        <div className="relative flex items-start gap-3">
          <div className="rounded-xl p-1.5 bg-[#060D1A]/85 border border-[#C8AA6E]/60 shadow-[inset_0_1px_0_rgba(245,234,210,0.2)]">
            <BiomeCrest chapter={chapter} />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span
                className="font-royal font-black text-[10px] uppercase tracking-wider"
                style={{ color: chapter.accentHex }}
              >
                {chapter.worldLabel ?? `Monde ${chapter.order}`} · Chapitre à venir
              </span>
              <span
                className="px-2 py-0.5 rounded-md font-royal font-bold text-[9.5px] uppercase tracking-wider border"
                style={
                  unlocked
                    ? {
                        backgroundColor: `${chapter.accentHex}22`,
                        borderColor: `${chapter.accentHex}99`,
                        color: '#FAF0D7',
                      }
                    : {
                        backgroundColor: 'rgba(6, 13, 26, 0.9)',
                        borderColor: 'rgba(148, 163, 184, 0.45)',
                        color: '#CBD5E1',
                      }
                }
              >
                {unlocked ? '✓ Monde Débloqué · Niveaux à venir' : '🔒 Accès Verrouillé'}
              </span>
            </div>

            <h4 className="font-royal font-black text-base text-[#FAF0D7] uppercase tracking-wide">
              {shortTitle}
            </h4>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              {chapter.subtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Suivi interactif des conditions d'accès */}
      {prerequisiteChapters.length > 0 && (
        <div className="royal-parchment rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
              {prerequisiteChapters.length > 1
                ? 'Condition d’accès · 1 voie sur 2 requise'
                : 'Condition d’accès'}
            </span>
            <span
              className="text-[10px] font-bold uppercase tracking-wide"
              style={{ color: unlocked ? '#4ADE80' : '#94A3B8' }}
            >
              {unlocked ? 'Condition remplie' : 'En attente'}
            </span>
          </div>

          <div className="space-y-2">
            {prerequisiteChapters.map((req) => {
              const reqStages = allStages.filter((s) => s.chapterId === req.id);
              const reqClearedCount = reqStages.filter((s) => s.cleared).length;
              const reqTotalCount = reqStages.length;
              const reqTitle = req.title.includes('—')
                ? req.title.split('—')[1]!.trim()
                : req.title;
              const isUnfinishedBranch = !req.finalStageId && !req.comingSoon;

              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onSelectChapter(req.id);
                  }}
                  className="w-full royal-stone-bar royal-card-press rounded-xl px-3 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="font-royal font-black text-[9.5px] uppercase tracking-wider shrink-0"
                        style={{ color: req.accentHex }}
                      >
                        {req.worldLabel ?? `Monde ${req.order}`}
                      </span>
                      <span className="text-[#64748B] text-[10px]">·</span>
                      <span className="font-royal font-bold text-xs text-[#FAF0D7] truncate">
                        {reqTitle}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[#A09B8C] mt-0.5 tabular-nums">
                      {reqTotalCount > 0
                        ? `${reqClearedCount}/${reqTotalCount} niveaux terminés`
                        : 'Niveaux en préparation'}
                    </div>
                  </div>

                  <span
                    className={[
                      'px-2 py-0.5 rounded-md border font-royal font-bold text-[9px] uppercase tracking-wide shrink-0',
                      req.completed
                        ? 'bg-[#14532D]/85 border-[#4ADE80]/70 text-[#DCFCE7]'
                        : isUnfinishedBranch
                          ? 'bg-[#78350F]/75 border-[#F59E0B]/60 text-[#FEF3C7]'
                          : req.comingSoon
                            ? 'bg-[#091428] border-[#64748B]/60 text-[#CBD5E1]'
                            : 'bg-[#091428] border-[#C8AA6E]/60 text-[#F5EAD2]',
                    ].join(' ')}
                  >
                    {req.completed
                      ? '✓ Terminé'
                      : isUnfinishedBranch
                        ? 'En cours de finalisation'
                        : req.comingSoon
                          ? 'Bientôt'
                          : `Boss Niv. ${reqTotalCount}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dossier du Biome */}
      <div className="royal-parchment rounded-2xl p-3.5 space-y-2">
        <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
          Dossier du Biome
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#060D1A]/85 border border-[#785A28]/50 px-2.5 py-2">
            <div className="font-royal font-bold text-[9.5px] uppercase tracking-wider text-[#A09B8C]">
              Environnement
            </div>
            <div className="text-xs font-semibold text-[#FAF0D7] mt-0.5">
              {biome.environment}
            </div>
          </div>
          <div className="rounded-xl bg-[#060D1A]/85 border border-[#785A28]/50 px-2.5 py-2">
            <div className="font-royal font-bold text-[9.5px] uppercase tracking-wider text-[#A09B8C]">
              Menaces pressenties
            </div>
            <div className="text-xs font-semibold text-[#FAF0D7] mt-0.5">
              {biome.threats}
            </div>
          </div>
          <div className="rounded-xl bg-[#060D1A]/85 border border-[#785A28]/50 px-2.5 py-2">
            <div className="font-royal font-bold text-[9.5px] uppercase tracking-wider text-[#A09B8C]">
              Expédition
            </div>
            <div className="text-xs font-semibold text-[#FAF0D7] mt-0.5">
              {biome.expedition}
            </div>
          </div>
        </div>
      </div>

      {/* Pied d'action */}
      <div className="royal-wood-panel rounded-2xl p-3.5 space-y-2.5">
        <p className="text-[11px] text-[#A09B8C] leading-relaxed">
          Les niveaux, créatures et boss de ce chapitre sont en cours de forge et seront déployés prochainement.
        </p>
        <button
          type="button"
          disabled
          className="w-full py-3 px-4 rounded-xl royal-stone-bar font-royal font-black text-sm uppercase tracking-wider"
        >
          Niveaux bientôt disponibles
        </button>
      </div>
    </div>
  );
}
