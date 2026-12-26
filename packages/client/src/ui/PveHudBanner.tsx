import { getPveStageDef, type PveState } from '@slop-royale/shared';

interface PveHudBannerProps {
  pveState: PveState;
}

export function PveHudBanner({ pveState }: PveHudBannerProps) {
  const stageDef = getPveStageDef(pveState.stageId);
  if (pveState.kind === 'base_assault') {
    const hasGuardRelics = (pveState.guardRelicsTotal ?? 0) > 0;
    const guardRemaining = pveState.guardRelicsRemaining ?? 0;
    const isShielded = hasGuardRelics && guardRemaining > 0;
    const pct = Math.max(
      0,
      Math.min(100, (pveState.bossHp / Math.max(1, pveState.bossMaxHp)) * 100)
    );
    const barColor = isShielded
      ? 'from-[#B45309] via-[#FACC15] to-[#FEF08A]'
      : pct <= 30
        ? 'from-[#991B1B] via-[#EF4444] to-[#FCA5A5]'
        : pct <= 65
          ? 'from-[#B45309] via-[#F59E0B] to-[#FDE047]'
          : 'from-[#0369A1] via-[#38BDF8] to-[#BAE6FD]';

    return (
      <>
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-2 sm:px-3 pb-1 shrink-0">
          <div
            className={`royal-wood-panel rounded-xl px-2.5 sm:px-3 py-1 sm:py-1.5 border ${
              hasGuardRelics ? 'border-[#F59E0B]/85' : 'border-[#38BDF8]/80'
            } shadow-[0_4px_16px_rgba(0,0,0,0.55)]`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs">{hasGuardRelics ? '🏛️' : '🏰'}</span>
                <span className="font-royal font-black text-[10.5px] sm:text-[11px] uppercase tracking-wider text-[#FAF0D7] truncate">
                  {pveState.bossName ?? 'Bastion Nain'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {isShielded ? (
                  <span className="px-1.5 py-0.5 rounded bg-[#451A03] border border-[#FACC15]/85 font-royal font-black text-[8.5px] sm:text-[9px] uppercase text-[#FEF08A] animate-pulse">
                    🛡 Sceau · {guardRemaining}/{pveState.guardRelicsTotal} Obélisques
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-[#0C2438] border border-[#38BDF8]/70 font-royal font-black text-[8.5px] sm:text-[9px] uppercase text-[#BAE6FD]">
                    {hasGuardRelics ? '⚔ Sceau Brisé · Siège' : 'Siège'}
                  </span>
                )}
                <span className="font-royal font-black text-[10.5px] sm:text-[11px] text-[#F0E6D2] tabular-nums">
                  {Math.ceil(pveState.bossHp).toLocaleString('fr-FR')} /{' '}
                  {pveState.bossMaxHp.toLocaleString('fr-FR')}
                </span>
              </div>
            </div>

            <div className="relative h-3 rounded-full bg-[#060D1A] border border-[#785A28] overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r ${barColor} transition-all duration-150`}
                style={{ width: `${pct}%` }}
              />
              {/* Marqueurs de renforts */}
              {(stageDef?.baseAssault?.defenseWaves ?? []).map((dw, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#060D1A]/90"
                  style={{ left: `${Math.round(dw.hpThresholdRatio * 100)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {pveState.waveBannerTimer > 0 && pveState.waveBannerTitle && (
          <div className="pointer-events-none fixed inset-x-0 top-28 z-20 flex justify-center px-4">
            <div className="royal-crimson-banner rounded-xl px-4 py-1.5 border border-[#FACC15]/80 shadow-[0_0_20px_rgba(239,68,68,0.55)] animate-pulse">
              <span className="font-royal font-black text-xs uppercase tracking-widest text-[#FEF9C3]">
                {pveState.waveBannerTitle}
              </span>
            </div>
          </div>
        )}
      </>
    );
  }

  if (pveState.kind === 'boss_raid' || pveState.kind === 'double_relic') {
    const isRelic = pveState.kind === 'double_relic';
    const sw = pveState.sandworm;
    const kr = pveState.kraken;
    const lv = pveState.leviathan;
    const ar = pveState.arebola;
    const os = pveState.oscureov;
    const totalPhases = pveState.bossTotalPhases ?? 3;
    const isFinalPhase = sw
      ? sw.enraged
      : lv
        ? lv.enraged
        : ar
          ? ar.enraged
          : os
            ? os.enraged
            : pveState.bossPhase >= totalPhases;
    const pct = Math.max(
      0,
      Math.min(100, (pveState.bossHp / Math.max(1, pveState.bossMaxHp)) * 100)
    );
    const barColor = isFinalPhase
      ? 'from-[#991B1B] via-[#EF4444] to-[#FCA5A5]'
      : sw
        ? 'from-[#B45309] via-[#F59E0B] to-[#FDE047]'
        : pveState.bossPhase === 2
          ? 'from-[#B45309] via-[#F59E0B] to-[#FDE047]'
          : isRelic
            ? 'from-[#B45309] via-[#F59E0B] to-[#FDE68A]'
            : 'from-[#15803D] via-[#22C55E] to-[#86EFAC]';

    const swBadge = sw
      ? sw.phase === 'telegraph'
        ? { label: '⚠ Embuscade !', cls: 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6] animate-pulse' }
        : sw.phase === 'erupting' || sw.phase === 'vulnerable'
          ? { label: '⚔ Vulnérable !', cls: 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]' }
          : sw.phase === 'submerging'
            ? { label: 'Plonge…', cls: 'bg-[#1E293B] border-[#94A3B8] text-[#E2E8F0]' }
            : sw.exposedSegments.length > 0
              ? { label: 'Dos exposé !', cls: 'bg-[#78350F] border-[#FACC15] text-[#FEF3C7]' }
              : { label: sw.enraged ? 'Souterrain · FRÉNÉSIE' : 'Souterrain', cls: sw.enraged ? 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6]' : 'bg-[#451A03] border-[#F59E0B] text-[#FDE68A]' }
      : kr
        ? kr.shellActive
          ? { label: `🛡 Carapace (-25%) · ${kr.tentacles.length} Tent.`, cls: 'bg-[#0C4A6E] border-[#22D3EE] text-[#E0F2FE]' }
          : kr.tentacles.length > 0
            ? { label: `Phase ${pveState.bossPhase}/${totalPhases} · ${kr.tentacles.length} Tent.`, cls: isFinalPhase ? 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6] animate-pulse' : 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]' }
            : null
        : lv
          ? lv.phase === 'staggered'
            ? { label: '⚡ ÉTOURDI (+25% DMG)', cls: 'bg-[#14532D] border-[#FACC15] text-[#FEF9C3] animate-pulse' }
            : lv.phase === 'diving_telegraph' || lv.phase === 'surging'
              ? { label: '⚠ Raz-de-Marée !', cls: 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6] animate-pulse' }
              : lv.phase === 'emerged'
                ? { label: '⚔ ÉMERGÉ · FRAPPEZ !', cls: 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]' }
                : (lv.sweepTimer ?? 0) > 0 || (lv.sweepTelegraph ?? 0) > 0
                  ? { label: '⚡ Souffle Abyssal !', cls: 'bg-[#0C4A6E] border-[#22D3EE] text-[#E0F2FE] animate-pulse' }
                  : lv.shieldActive && (lv.shieldChannelRemaining ?? 0) > 0
                    ? { label: `🛡 Brisez le Bouclier ! (${Math.ceil(lv.shieldChannelRemaining ?? 0)}s)`, cls: 'bg-[#0C4A6E] border-[#FACC15] text-[#FEF9C3] animate-pulse' }
                    : lv.shieldActive
                      ? { label: `🛡 Bouclier · Phase ${pveState.bossPhase}/${totalPhases}`, cls: 'bg-[#0C4A6E] border-[#FACC15] text-[#FEF9C3]' }
                      : (lv.currentDir ?? 0) !== 0
                        ? { label: '🌊 Courant Abyssal', cls: 'bg-[#0C4A6E] border-[#38BDF8] text-[#E0F2FE]' }
                        : null
          : ar
            ? ar.pods.length > 0
              ? { label: `🌿 Soin · ${ar.pods.length} Bulbe${ar.pods.length > 1 ? 's' : ''}`, cls: 'bg-[#14532D] border-[#A3E635] text-[#ECFCCB] animate-pulse' }
              : { label: `⚔ Tronc Exposé · Ph.${pveState.bossPhase}`, cls: isFinalPhase ? 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6]' : 'bg-[#365314] border-[#A3E635] text-[#ECFCCB]' }
            : os
              ? os.phase === 'ambush_telegraph'
                ? { label: '⚠ Embuscade !', cls: 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6] animate-pulse' }
                : os.phase === 'stealthed' || os.phase === 'vanishing'
                  ? { label: '👁 Voile d’Ombre !', cls: 'bg-[#3B0764] border-[#C084FC] text-[#F3E8FF] animate-pulse' }
                  : os.phase === 'dashing'
                    ? { label: '⚡ Ruée d’Ombre !', cls: 'bg-[#701A75] border-[#F43F5E] text-[#FFE4E6]' }
                    : os.phase === 'recovering'
                      ? { label: '⚔ Vulnérable !', cls: 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]' }
                      : null
              : null;

    const bossIcon = isRelic
      ? stageDef?.doubleRelic?.relicDefId === 'abyss_lighthouse'
        ? '🗼'
        : '🏛️'
      : sw
        ? '🪱'
        : kr
          ? '🐙'
          : lv
            ? '🐉'
            : ar
              ? '🌳'
              : os
                ? '😈'
                : '👑';

    return (
      <>
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-2 sm:px-3 pb-1 shrink-0">
          <div className="royal-wood-panel rounded-xl px-2.5 sm:px-3 py-1 sm:py-1.5 border border-[#C8AA6E]/80 shadow-[0_4px_16px_rgba(0,0,0,0.55)]">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs">{bossIcon}</span>
                <span className="font-royal font-black text-[10.5px] sm:text-[11px] uppercase tracking-wider text-[#FAF0D7] truncate">
                  {pveState.bossName ?? 'Grand Boss'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {swBadge ? (
                  <span className={`px-1.5 py-0.5 rounded font-royal font-black text-[8.5px] sm:text-[9px] uppercase border ${swBadge.cls}`}>
                    {swBadge.label}
                  </span>
                ) : (
                  <span
                    className={[
                      'px-1.5 py-0.5 rounded font-royal font-black text-[8.5px] sm:text-[9px] uppercase border',
                      isFinalPhase
                        ? 'bg-[#7F1D1D] border-[#FB7185] text-[#FFE4E6] animate-pulse'
                        : pveState.bossPhase === 2
                          ? 'bg-[#78350F] border-[#FBBF24] text-[#FEF3C7]'
                          : 'bg-[#14532D] border-[#4ADE80] text-[#DCFCE7]',
                    ].join(' ')}
                  >
                    {isRelic
                      ? isFinalPhase
                        ? '1/2 · ENRAGÉ'
                        : '2/2 Reliques'
                      : `Phase ${pveState.bossPhase}/${totalPhases}${totalPhases === 2 && isFinalPhase ? ' · ENRAGÉ' : ''}`}
                  </span>
                )}
                <span className="font-royal font-black text-[11px] text-[#F0E6D2] tabular-nums">
                  {Math.ceil(pveState.bossHp).toLocaleString('fr-FR')} /{' '}
                  {pveState.bossMaxHp.toLocaleString('fr-FR')}
                </span>
              </div>
            </div>

            <div className="relative h-3 rounded-full bg-[#060D1A] border border-[#785A28] overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r ${barColor} transition-all duration-150`}
                style={{ width: `${pct}%` }}
              />
              {sw && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#060D1A]/90"
                  style={{ left: '40%' }}
                />
              )}
              {(stageDef?.boss?.phases ?? []).map((ph) => (
                <div
                  key={ph.phase}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#060D1A]/90"
                  style={{ left: `${Math.round(ph.hpThresholdRatio * 100)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {pveState.waveBannerTimer > 0 && pveState.waveBannerTitle && (
          <div className="pointer-events-none fixed inset-x-0 top-28 z-20 flex justify-center px-4">
            <div className="royal-crimson-banner rounded-xl px-4 py-1.5 border border-[#FACC15]/80 shadow-[0_0_20px_rgba(239,68,68,0.55)] animate-pulse">
              <span className="font-royal font-black text-xs uppercase tracking-widest text-[#FEF9C3]">
                {pveState.waveBannerTitle}
              </span>
            </div>
          </div>
        )}
      </>
    );
  }

  if (pveState.kind === 'plant_hunt') {
    const total = Math.max(1, pveState.plantsTotal ?? 5);
    const destroyed = Math.min(total, pveState.plantsDestroyed ?? 0);
    const alive = pveState.plantsAlive ?? 0;
    const spawned = pveState.plantsSpawned ?? 0;
    const nextCd = pveState.nextPlantCountdown ?? 0;
    const pct = Math.max(0, Math.min(100, (destroyed / total) * 100));

    return (
      <>
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-wood-panel rounded-xl px-3 py-1.5 border border-[#A3E635]/80 shadow-[0_4px_16px_rgba(0,0,0,0.55)]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs">🌿</span>
                <span className="font-royal font-black text-[11px] uppercase tracking-wider text-[#FAF0D7] truncate">
                  {pveState.bossName ?? 'Plantes Carnivores'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded bg-[#14532D] border border-[#A3E635]/75 font-royal font-black text-[9px] uppercase text-[#ECFCCB]">
                  {alive} active{alive > 1 ? 's' : ''}
                </span>
                {spawned < total && nextCd > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#091428] border border-[#C084FC]/70 font-royal font-black text-[9px] text-[#E9D5FF] tabular-nums">
                    Éclosion : {Math.ceil(nextCd)}s
                  </span>
                )}
                <span className="font-royal font-black text-[11px] text-[#D9F99D] tabular-nums">
                  {destroyed} / {total}
                </span>
              </div>
            </div>

            <div className="relative h-3 rounded-full bg-[#060D1A] border border-[#785A28] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#4D7C0F] via-[#A3E635] to-[#BEF264] transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
              {Array.from({ length: Math.max(0, total - 1) }).map((_, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#060D1A]/90"
                  style={{ left: `${Math.round(((idx + 1) / total) * 100)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {pveState.waveBannerTimer > 0 && pveState.waveBannerTitle && (
          <div className="pointer-events-none fixed inset-x-0 top-28 z-20 flex justify-center px-4">
            <div className="royal-wood-panel rounded-xl px-4 py-1.5 border border-[#A3E635]/85 shadow-[0_0_20px_rgba(163,230,53,0.45)] animate-pulse">
              <span className="font-royal font-black text-xs uppercase tracking-widest text-[#ECFCCB]">
                {pveState.waveBannerTitle}
              </span>
            </div>
          </div>
        )}
      </>
    );
  }

  if (pveState.kind === 'survival') {
    return (
      <>
        <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
          <div className="royal-wood-panel rounded-xl px-3 py-1 flex items-center justify-between gap-2 border border-[#F59E0B]/80">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-[#78350F] border border-[#FBBF24]/75 font-royal font-black text-[9.5px] uppercase text-[#FEF3C7] shrink-0">
                ⏳ Survie · Phase {Math.max(1, pveState.currentWave)}/{Math.max(1, pveState.totalWaves)}
              </span>
              <span className="text-[11px] font-semibold text-[#F0E6D2] truncate">
                {pveState.title}
              </span>
            </div>
            <span className="font-royal font-bold text-[10.5px] text-[#FACC15] tabular-nums shrink-0">
              Ennemis : {pveState.enemiesRemaining}
            </span>
          </div>
        </div>

        {pveState.waveBannerTimer > 0 && pveState.waveBannerTitle && (
          <div className="pointer-events-none fixed inset-x-0 top-28 z-20 flex justify-center px-4">
            <div className="royal-wood-panel rounded-xl px-4 py-1.5 border border-[#F59E0B]/85 shadow-[0_0_18px_rgba(245,158,11,0.4)]">
              <span className="font-royal font-black text-xs uppercase tracking-widest text-[#FEF3C7]">
                {pveState.waveBannerTitle}
              </span>
            </div>
          </div>
        )}
      </>
    );
  }

  // Défense par vagues
  const showWaveCountdown =
    !pveState.allWavesSpawned && pveState.nextWaveCountdown > 0;

  return (
    <>
      <div className="w-full max-w-[440px] portrait:md:max-w-[600px] mx-auto px-3 pb-1 shrink-0">
        <div className="royal-wood-panel rounded-xl px-3 py-1 flex items-center justify-between gap-2 border border-[#785A28]/80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-[#14532D] border border-[#4ADE80]/70 font-royal font-black text-[9.5px] uppercase text-[#DCFCE7] shrink-0">
              Vague {Math.max(1, pveState.currentWave)} / {Math.max(1, pveState.totalWaves)}
            </span>
            <span className="text-[11px] font-semibold text-[#F0E6D2] truncate">
              {pveState.title}
            </span>
          </div>
          {showWaveCountdown ? (
            <span className="px-2 py-0.5 rounded bg-[#0A323C] border border-[#0AC8B9]/75 font-royal font-black text-[10px] text-[#67E8F9] tabular-nums shrink-0 animate-pulse">
              {pveState.currentWave === 0
                ? `Vague 1 dans ${Math.ceil(pveState.nextWaveCountdown)}s`
                : `Prochaine vague : ${Math.ceil(pveState.nextWaveCountdown)}s`}
            </span>
          ) : (
            <span className="font-royal font-bold text-[10.5px] text-[#FACC15] tabular-nums shrink-0">
              Ennemis : {pveState.enemiesRemaining}
            </span>
          )}
        </div>
      </div>

      {pveState.waveBannerTimer > 0 && pveState.waveBannerTitle && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-20 flex justify-center px-4">
          <div className="royal-wood-panel rounded-xl px-4 py-1.5 border border-[#FACC15]/85 shadow-[0_0_18px_rgba(250,204,21,0.35)]">
            <span className="font-royal font-black text-xs uppercase tracking-widest text-[#FAF0D7]">
              {pveState.waveBannerTitle}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
