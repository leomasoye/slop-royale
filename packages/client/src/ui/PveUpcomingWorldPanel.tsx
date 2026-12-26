import type { PveChapterView, PveStageView } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';

interface PveUpcomingWorldPanelProps {
  chapter: PveChapterView;
  allChapters: readonly PveChapterView[];
  allStages: readonly PveStageView[];
  totalStars: number;
  maxStars: number;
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
      environment: 'Montagnes Enneigées & Crêtes Glacées',
      threats: 'Chèvres Chargeuses & Bonhommes de Neige',
      expedition: `${chapter.plannedStageCount ?? 7} niveaux & Boss en préparation`,
      haloPrimary: 'rgba(147, 197, 253, 0.26)',
      haloSecondary: 'rgba(240, 249, 255, 0.14)',
      crestBg: 'linear-gradient(160deg, #1E3A5F 0%, #091428 68%, #0F172A 100%)',
    };
  }
  if (chapter.id === 'ember_wastes') {
    return {
      environment: 'Volcan Infernal & Failles de Lave',
      threats: 'Braises Ardentes & Légions de la Mort',
      expedition: 'Voie 6A · Niveaux & Boss en préparation',
      haloPrimary: 'rgba(249, 115, 22, 0.28)',
      haloSecondary: 'rgba(220, 38, 38, 0.2)',
      crestBg: 'linear-gradient(160deg, #431407 0%, #1C0A09 64%, #091428 100%)',
    };
  }
  if (chapter.id === 'celestial_plains') {
    return {
      environment: 'Mer de Nuages & Plaines Célestes',
      threats: 'Sentinelles Solaires & Tempêtes d’Or',
      expedition: 'Voie 6B · Niveaux & Boss en préparation',
      haloPrimary: 'rgba(253, 224, 71, 0.28)',
      haloSecondary: 'rgba(56, 189, 248, 0.2)',
      crestBg: 'linear-gradient(160deg, #1E3A5F 0%, #172554 58%, #422006 100%)',
    };
  }
  if (chapter.id === 'stellar_universe') {
    return {
      environment: 'Constellations & Vide Cosmique',
      threats: 'Anomalies Astrales & Gardien Ultime',
      expedition: 'Monde Final · Débloqué après 6A et 6B',
      haloPrimary: 'rgba(192, 132, 252, 0.3)',
      haloSecondary: 'rgba(56, 189, 248, 0.22)',
      crestBg: 'linear-gradient(160deg, #2E1065 0%, #0F0728 64%, #091428 100%)',
    };
  }
  if (chapter.id === 'astral_sanctum') {
    return {
      environment: 'Sanctuaire Doré des Étoiles',
      threats: 'Épreuves Secrètes de Maîtrise',
      expedition: 'Monde Bonus · Déblocage par étoiles',
      haloPrimary: 'rgba(250, 204, 21, 0.3)',
      haloSecondary: 'rgba(168, 85, 247, 0.2)',
      crestBg: 'linear-gradient(160deg, #422006 0%, #1E1338 62%, #091428 100%)',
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
        <path d="M18.5 12H29.5" stroke="#F5EAD2" strokeWidth="2" strokeLinecap="round" />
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
        <path d="M24 10V14M22 12H26" stroke="#F5EAD2" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }

  if (chapter.id === 'ember_wastes') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#140709"
          stroke="#F97316"
          strokeWidth="2"
        />
        <path
          d="M24 12C27.5 16.5 32 19.5 32 25.5C32 30.2 28.4 34 24 34C19.6 34 16 30.2 16 25.5C16 21.5 18.6 18.8 20.5 16.5C20.5 18.8 21.8 20 22.8 20.5C22.2 17.5 23 14.5 24 12Z"
          fill="#DC2626"
          stroke="#FDBA74"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M24 22.5C25.8 24.8 27 26.2 27 28.5C27 30.4 25.7 31.8 24 31.8C22.3 31.8 21 30.4 21 28.5C21 26.8 22.2 24.8 24 22.5Z"
          fill="#FEF08A"
        />
      </svg>
    );
  }

  if (chapter.id === 'celestial_plains') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#0B1B36"
          stroke="#FDE047"
          strokeWidth="2"
        />
        <circle cx="24" cy="20" r="5" fill="#FEF08A" stroke="#F59E0B" strokeWidth="1.5" />
        <path
          d="M24 10V13M17 13L19 15M31 13L29 15"
          stroke="#FEF9C3"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M15 31H33C35.2 31 36.5 29.4 36.5 27.5C36.5 25.6 34.9 24.2 33 24.4C32.2 22 29.9 20.5 27.3 21C25.9 19.6 23.6 19.6 22.2 21.1C19.8 20.9 17.8 22.4 17.2 24.6C15.2 24.6 13.8 26 13.8 27.8C13.8 29.6 15 31 15 31Z"
          fill="#E0F2FE"
          stroke="#FDE047"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (chapter.id === 'stellar_universe') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#0C0620"
          stroke="#C084FC"
          strokeWidth="2"
        />
        <circle cx="24" cy="24" r="7" fill="#581C87" stroke="#E9D5FF" strokeWidth="1.6" />
        <ellipse
          cx="24"
          cy="24"
          rx="14"
          ry="4.5"
          transform="rotate(-22 24 24)"
          stroke="#F0ABFC"
          strokeWidth="1.8"
        />
        <circle cx="15" cy="14" r="1.4" fill="#FEF08A" />
        <circle cx="33" cy="16" r="1.2" fill="#7DD3FC" />
        <circle cx="31" cy="33" r="1.4" fill="#FEF08A" />
      </svg>
    );
  }

  if (chapter.id === 'astral_sanctum') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M24 4L40 11V24C40 33.5 33 41 24 44C15 41 8 33.5 8 24V11L24 4Z"
          fill="#171026"
          stroke="#FACC15"
          strokeWidth="2"
        />
        <path
          d="M24 12L27.2 19.2L35 20.1L29.1 25.3L30.8 33L24 29L17.2 33L18.9 25.3L13 20.1L20.8 19.2L24 12Z"
          fill="#FACC15"
          stroke="#FEF9C3"
          strokeWidth="1.5"
          strokeLinejoin="round"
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
  totalStars,
  maxStars,
  unlocked,
  onSelectChapter,
}: PveUpcomingWorldPanelProps) {
  const biome = getBiomeMetadata(chapter);
  const shortTitle = chapter.title.includes('—')
    ? chapter.title.split('—')[1]!.trim()
    : chapter.title;
  const requiresAll = Boolean(chapter.unlockRequiresAllChapterIds?.length);
  const reqIds = requiresAll
    ? chapter.unlockRequiresAllChapterIds ?? []
    : chapter.unlockRequiresAnyChapterIds ?? [];
  const prerequisiteChapters = reqIds
    .map((id) => allChapters.find((c) => c.id === id))
    .filter((c): c is PveChapterView => Boolean(c));

  const starThreshold =
    typeof chapter.unlockRequiresStars === 'number'
      ? chapter.unlockRequiresStars
      : null;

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
                {chapter.worldLabel ?? `Monde ${chapter.order}`}
                {chapter.isBonus
                  ? ' · Secret des Étoiles'
                  : chapter.isFinalWorld
                    ? ' · Épreuve Finale'
                    : ' · Chapitre à venir'}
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
            <p className="text-xs text-[#CBD5E1] leading-snug">{chapter.subtitle}</p>
          </div>
        </div>
      </div>

      {/* Suivi d'accès par étoiles pour le Monde Bonus */}
      {chapter.isBonus && (
        <div className="royal-parchment rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#FACC15]">
              Condition d’accès · Étoiles de campagne
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#F7D18A]">
              {starThreshold !== null
                ? `${totalStars}/${starThreshold} ★`
                : 'Seuil à définir'}
            </span>
          </div>

          <div className="rounded-xl bg-[#060D1A]/85 border border-[#C8AA6E]/45 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#FAF0D7]">
              <span>Étoiles collectées dans la campagne</span>
              <span className="font-royal font-black text-[#FACC15] tabular-nums">
                ★ {totalStars} / {starThreshold ?? maxStars}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#091428] overflow-hidden border border-[#785A28]/50">
              <div
                className="h-full bg-gradient-to-r from-[#F59E0B] via-[#FACC15] to-[#FEF08A] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((totalStars / Math.max(1, starThreshold ?? maxStars)) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-[#A09B8C] leading-snug">
              {starThreshold !== null
                ? `Rassemblez ${starThreshold} étoiles au total dans les mondes de campagne pour ouvrir ce monde bonus.`
                : 'Le nombre exact d’étoiles requis sera fixé prochainement. Chaque étoile obtenue compte déjà pour le déblocage.'}
            </p>
          </div>
        </div>
      )}

      {/* Suivi interactif des conditions d'accès par chapitres */}
      {prerequisiteChapters.length > 0 && (
        <div className="royal-parchment rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
              {requiresAll && prerequisiteChapters.length > 1
                ? 'Condition d’accès · Toutes les voies requises'
                : prerequisiteChapters.length > 1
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
                        : req.plannedStageCount
                          ? `${req.plannedStageCount} niveaux en préparation`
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
