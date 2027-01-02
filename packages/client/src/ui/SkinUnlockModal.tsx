import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getCharacterDef,
  getSkinDef,
  type SkinRarity,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { resolveUnitPreviewWebpUrl } from '../utils/imageAssets';
import { CardPortrait } from './CardPortrait';
import { Flourish, MenuIcon } from './MobileMenuPrimitives';
import { RarityCrest } from './RarityCrest';

interface SkinCeremonyTheme {
  kicker: string;
  primary: string;
  secondary: string;
  highlight: string;
  backdropSpot: string;
  panelBorder: string;
  panelGlow: string;
  archBorder: string;
  flashColor: string;
  badgeColor: string;
  revealDelayMs: number;
  shockwaveCount: 1 | 2 | 3;
  shardCount: number;
  emberCount: number;
  hasSunburst: boolean;
  sunburstRays: number;
  astrolabeRings: 1 | 2 | 3;
  hasShake: boolean;
  hasCrown: boolean;
}

const SKIN_CEREMONY_THEMES: Record<SkinRarity, SkinCeremonyTheme> = {
  rare: {
    kicker: 'Nouvelle Apparence',
    primary: '#0AC8B9',
    secondary: '#38BDF8',
    highlight: '#ECFEFF',
    backdropSpot: 'radial-gradient(circle at 50% 42%, rgba(10,200,185,0.28) 0%, rgba(12,59,74,0.22) 32%, transparent 66%)',
    panelBorder: 'border-[#38BDF8]/85',
    panelGlow: 'shadow-[inset_0_1.5px_0_rgba(236,254,255,0.42),inset_0_-2px_0_rgba(4,24,32,0.85),0_0_28px_rgba(10,200,185,0.3),0_18px_42px_rgba(0,0,0,0.78)]',
    archBorder: 'border-[#2DD4BF]/85 shadow-[0_0_20px_rgba(56,189,248,0.38)]',
    flashColor: 'rgba(186,230,253,0.72)',
    badgeColor: 'text-[#67E8F9]',
    revealDelayMs: 320,
    shockwaveCount: 1,
    shardCount: 10,
    emberCount: 6,
    hasSunburst: false,
    sunburstRays: 0,
    astrolabeRings: 1,
    hasShake: false,
    hasCrown: false,
  },
  epic: {
    kicker: 'Apparence Épique Débloquée',
    primary: '#A855F7',
    secondary: '#C084FC',
    highlight: '#E879F9',
    backdropSpot: 'radial-gradient(circle at 50% 42%, rgba(168,85,247,0.36) 0%, rgba(76,29,149,0.26) 35%, transparent 68%)',
    panelBorder: 'border-[#C084FC]',
    panelGlow: 'shadow-[inset_0_1.5px_0_rgba(243,232,255,0.48),inset_0_-2px_0_rgba(30,9,63,0.9),0_0_36px_rgba(168,85,247,0.42),0_18px_46px_rgba(0,0,0,0.82)]',
    archBorder: 'border-[#C084FC] shadow-[0_0_24px_rgba(192,132,252,0.48)]',
    flashColor: 'rgba(233,213,255,0.8)',
    badgeColor: 'text-[#E9D5FF]',
    revealDelayMs: 460,
    shockwaveCount: 2,
    shardCount: 16,
    emberCount: 10,
    hasSunburst: true,
    sunburstRays: 8,
    astrolabeRings: 2,
    hasShake: true,
    hasCrown: false,
  },
  legendary: {
    kicker: 'Apparence Légendaire Débloquée',
    primary: '#FACC15',
    secondary: '#D97706',
    highlight: '#FEF08A',
    backdropSpot: 'radial-gradient(circle at 50% 42%, rgba(250,204,21,0.38) 0%, rgba(180,83,9,0.28) 36%, transparent 70%)',
    panelBorder: 'border-[#FACC15]',
    panelGlow: 'shadow-[inset_0_2px_0_rgba(254,249,195,0.68),inset_0_-2.5px_0_rgba(69,26,3,0.92),0_0_46px_rgba(250,204,21,0.48),0_20px_50px_rgba(0,0,0,0.85)]',
    archBorder: 'border-[#FACC15] shadow-[0_0_28px_rgba(250,204,21,0.55)]',
    flashColor: 'rgba(254,249,195,0.9)',
    badgeColor: 'text-[#FEF08A]',
    revealDelayMs: 620,
    shockwaveCount: 3,
    shardCount: 24,
    emberCount: 14,
    hasSunburst: true,
    sunburstRays: 12,
    astrolabeRings: 2,
    hasShake: true,
    hasCrown: true,
  },
  mythic: {
    kicker: 'Apparence Mythique Débloquée',
    primary: '#E11D48',
    secondary: '#FB7185',
    highlight: '#FACC15',
    backdropSpot: 'radial-gradient(circle at 50% 42%, rgba(225,29,72,0.42) 0%, rgba(250,204,21,0.2) 30%, rgba(76,5,25,0.3) 50%, transparent 74%)',
    panelBorder: 'border-[#FACC15]',
    panelGlow: 'shadow-[inset_0_2px_0_rgba(254,240,138,0.62),inset_0_-2.5px_0_rgba(53,4,18,0.94),0_0_52px_rgba(225,29,72,0.52),0_0_28px_rgba(250,204,21,0.35),0_22px_54px_rgba(0,0,0,0.88)]',
    archBorder: 'border-[#FACC15] shadow-[0_0_32px_rgba(251,113,133,0.6)]',
    flashColor: 'rgba(255,228,230,0.92)',
    badgeColor: 'text-[#FDE047]',
    revealDelayMs: 760,
    shockwaveCount: 3,
    shardCount: 30,
    emberCount: 18,
    hasSunburst: true,
    sunburstRays: 16,
    astrolabeRings: 3,
    hasShake: true,
    hasCrown: true,
  },
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface SkinUnlockModalProps {
  skinId: string;
  queueRemaining: number;
  alreadyEquipped: boolean;
  onEquip: (characterId: string, skinId: string) => Promise<unknown>;
  onClose: () => void;
}

export function SkinUnlockModal({
  skinId,
  queueRemaining,
  alreadyEquipped,
  onEquip,
  onClose,
}: SkinUnlockModalProps) {
  const skin = getSkinDef(skinId);
  const charDef = skin ? getCharacterDef(skin.characterId) : null;
  const theme = skin ? SKIN_CEREMONY_THEMES[skin.rarity] : SKIN_CEREMONY_THEMES.rare;

  const [phase, setPhase] = useState<'seal' | 'reveal'>(() =>
    prefersReducedMotion() ? 'reveal' : 'seal'
  );
  const [equipping, setEquipping] = useState(false);
  const [equippedDone, setEquippedDone] = useState(alreadyEquipped);
  const [equipError, setEquipError] = useState<string | null>(null);
  const revealedForIdRef = useRef<string | null>(null);
  const chargedForIdRef = useRef<string | null>(null);

  useEffect(() => {
    setEquippedDone(alreadyEquipped);
    setEquipError(null);
    setEquipping(false);
    const skipSeal = prefersReducedMotion();
    setPhase(skipSeal ? 'reveal' : 'seal');
    revealedForIdRef.current = null;
    chargedForIdRef.current = null;
  }, [skinId, alreadyEquipped]);

  useEffect(() => {
    if (!skin) return;
    if (phase === 'seal') {
      if (chargedForIdRef.current !== skin.id) {
        chargedForIdRef.current = skin.id;
        audioEngine.playSkinUnlockCharge(skin.rarity);
      }
      const timer = window.setTimeout(() => setPhase('reveal'), theme.revealDelayMs);
      return () => window.clearTimeout(timer);
    }
    if (revealedForIdRef.current !== skin.id) {
      revealedForIdRef.current = skin.id;
      audioEngine.playSkinUnlockReveal(skin.rarity);
    }
  }, [phase, skin, theme.revealDelayMs]);

  useEffect(() => {
    if (phase !== 'reveal') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        audioEngine.playUiClose();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, onClose]);

  const shards = useMemo(() => {
    const count = theme.shardCount;
    return Array.from({ length: count }).map((_, i) => {
      const angle = (Math.PI * 2 * i) / count + ((i * 19) % 10 - 5) * 0.04;
      const dist = 108 + ((i * 37) % 68);
      const size = i % 3 === 0 ? 11 : i % 2 === 0 ? 8 : 6;
      const rot0 = ((i * 47) % 90) - 45;
      const color =
        i % 3 === 0 ? theme.highlight : i % 2 === 0 ? theme.primary : theme.secondary;
      return {
        id: i,
        sx: Math.cos(angle) * dist,
        sy: Math.sin(angle) * dist,
        size,
        rot0,
        rot: rot0 + (i % 2 === 0 ? 190 : -190),
        delayMs: (i % 4) * 28,
        durMs: 620 + (i % 5) * 75,
        color,
      };
    });
  }, [theme.shardCount, theme.primary, theme.secondary, theme.highlight]);

  const embers = useMemo(() => {
    return Array.from({ length: theme.emberCount }).map((_, i) => ({
      id: i,
      leftPct: 12 + ((i * 29) % 76),
      driftX: ((i * 17) % 36) - 18,
      size: i % 3 === 0 ? 6 : 4,
      durSec: 2.3 + (i % 5) * 0.42,
      delaySec: (i % 6) * 0.35,
      color: i % 2 === 0 ? theme.highlight : theme.primary,
    }));
  }, [theme.emberCount, theme.primary, theme.highlight]);

  const sunburstStyle = useMemo(() => {
    if (!theme.hasSunburst || theme.sunburstRays <= 0) return undefined;
    const step = 360 / theme.sunburstRays;
    const half = step * 0.28;
    const bg = `repeating-conic-gradient(from 0deg, ${theme.primary}3d 0deg ${half}deg, transparent ${half}deg ${step}deg)`;
    return {
      background: bg,
      WebkitMaskImage:
        'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 48%, transparent 72%)',
      maskImage:
        'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 48%, transparent 72%)',
    } as const;
  }, [theme.hasSunburst, theme.sunburstRays, theme.primary]);

  if (!skin || !charDef || typeof document === 'undefined') return null;

  const handleEquip = async () => {
    if (equipping || equippedDone) return;
    setEquipError(null);
    setEquipping(true);
    try {
      await onEquip(skin.characterId, skin.id);
      setEquippedDone(true);
      audioEngine.playSkinEquip();
      window.setTimeout(() => onClose(), 260);
    } catch (err) {
      audioEngine.playUiError();
      setEquipError(
        err instanceof Error ? err.message : 'Impossible d’équiper cette apparence.'
      );
    } finally {
      setEquipping(false);
    }
  };

  const handleBackdropClick = () => {
    if (phase === 'seal') {
      setPhase('reveal');
    }
  };

  const previewWebp = resolveUnitPreviewWebpUrl(skin.spriteFrontUrl);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040914]/94 backdrop-blur-sm p-3 hex-backdrop-in select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Apparence débloquée : ${skin.name}`}
      onClick={handleBackdropClick}
    >
      {/* Rarity atmospheric spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: theme.backdropSpot }}
      />

      {/* Phase 1: Anticipation Arcane Seal */}
      {phase === 'seal' && (
        <div
          className="relative flex flex-col items-center justify-center gap-4 pointer-events-none"
          style={{ ['--seal-dur' as string]: `${theme.revealDelayMs}ms` }}
        >
          <div className={skin.rarity === 'legendary' || skin.rarity === 'mythic' ? 'skin-seal-tremble' : ''}>
            <div className="relative flex items-center justify-center w-44 h-44 skin-seal-charge">
              <div
                className="absolute inset-0 rounded-full border-2 opacity-65 hex-spin-slow"
                style={{
                  borderColor: theme.primary,
                  borderStyle: 'dashed',
                }}
              />
              <div
                className="w-24 h-24 rotate-45 rounded-xl border-2 flex items-center justify-center"
                style={{
                  borderColor: theme.highlight,
                  background: `radial-gradient(circle at 35% 30%, ${theme.highlight}55 0%, ${theme.primary}cc 55%, #091428 100%)`,
                  boxShadow: `0 0 36px ${theme.primary}, inset 0 2px 0 rgba(255,255,255,0.65)`,
                }}
              >
                <span className="-rotate-45 font-royal font-black text-2xl text-[#091428] drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]">
                  ✦
                </span>
              </div>
            </div>
          </div>
          <span
            className={`font-royal text-xs font-black uppercase tracking-[0.18em] ${theme.badgeColor}`}
          >
            {theme.kicker}…
          </span>
        </div>
      )}

      {/* Phase 2: Reveal Ceremony */}
      {phase === 'reveal' && (
        <>
          {/* Brief crisp flash veil */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 skin-flash-veil z-10"
            style={{ backgroundColor: theme.flashColor }}
          />

          {/* Sunburst rays behind showcase */}
          {theme.hasSunburst && sunburstStyle && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed w-[640px] h-[640px] max-w-[160vw] max-h-[160vw] rounded-full hex-spin-slow opacity-70"
              style={sunburstStyle}
            />
          )}

          {/* Counter-rotating sacred astrolabe rings */}
          <svg
            aria-hidden="true"
            viewBox="0 0 400 400"
            fill="none"
            className="pointer-events-none fixed w-[390px] h-[390px] max-w-[96vw] opacity-55"
          >
            <g className="hex-spin-slow" style={{ transformOrigin: '200px 200px' }}>
              <circle cx="200" cy="200" r="172" stroke={theme.primary} strokeWidth="1.2" strokeOpacity="0.65" />
              <circle cx="200" cy="200" r="160" stroke={theme.highlight} strokeWidth="1" strokeDasharray="4 10" strokeOpacity="0.7" />
              <path d="M200 22l5 10-5 10-5-10Zm0 336 5 10-5 10-5-10ZM22 200l10-5 10 5-10 5Zm336 0 10-5 10 5-10 5Z" fill={theme.highlight} opacity="0.85" />
            </g>
            {theme.astrolabeRings >= 2 && (
              <g className="hex-spin-reverse" style={{ transformOrigin: '200px 200px' }}>
                <circle cx="200" cy="200" r="138" stroke={theme.secondary} strokeWidth="1.4" strokeDasharray="18 8" strokeOpacity="0.6" />
              </g>
            )}
            {theme.astrolabeRings >= 3 && (
              <g className="hex-spin-slow" style={{ transformOrigin: '200px 200px' }}>
                <circle cx="200" cy="200" r="186" stroke={theme.highlight} strokeWidth="1.1" strokeDasharray="2 8" strokeOpacity="0.75" />
              </g>
            )}
          </svg>

          {/* Expanding shockwaves */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            {Array.from({ length: theme.shockwaveCount }).map((_, idx) => (
              <span
                key={idx}
                className="fixed left-1/2 top-1/2 w-40 h-40 rounded-full border-2 skin-shockwave"
                style={{
                  borderColor: idx === 0 ? theme.highlight : idx === 1 ? theme.primary : theme.secondary,
                  ['--wave-delay' as string]: `${idx * 105}ms`,
                  ['--wave-dur' as string]: `${640 + idx * 140}ms`,
                }}
              />
            ))}

            {/* Cel-shaded inked diamond shards */}
            {shards.map((sh) => (
              <span
                key={sh.id}
                className="fixed left-1/2 top-1/2 border border-[#1A0F07] skin-shard-burst"
                style={{
                  width: `${sh.size}px`,
                  height: `${sh.size}px`,
                  backgroundColor: sh.color,
                  boxShadow: `0 0 8px ${sh.color}`,
                  ['--sx' as string]: `${sh.sx}px`,
                  ['--sy' as string]: `${sh.sy}px`,
                  ['--srot0' as string]: `${sh.rot0}deg`,
                  ['--srot' as string]: `${sh.rot}deg`,
                  ['--sdelay' as string]: `${sh.delayMs}ms`,
                  ['--sdur' as string]: `${sh.durMs}ms`,
                }}
              />
            ))}

            {/* Rising ambient sparks/embers */}
            {embers.map((em) => (
              <span
                key={em.id}
                className="fixed bottom-[16%] skin-ember-rise"
                style={{
                  left: `${em.leftPct}%`,
                  width: `${em.size}px`,
                  height: `${em.size}px`,
                  backgroundColor: em.color,
                  boxShadow: `0 0 7px ${em.color}`,
                  ['--ember-x' as string]: `${em.driftX}px`,
                  ['--ember-dur' as string]: `${em.durSec}s`,
                  ['--ember-delay' as string]: `${em.delaySec}s`,
                }}
              />
            ))}
          </div>

          {/* Center ceremonial forged panel */}
          <div
            className={`relative z-20 w-full max-w-[360px] ${theme.hasShake ? 'skin-impact-shake' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`relative overflow-hidden rounded-2xl border-2 bg-[linear-gradient(180deg,#15263d_0%,#091428_58%,#060d1a_100%)] p-4 sm:p-5 text-center skin-card-reveal max-h-[calc(var(--app-height,100svh)-24px)] overflow-y-auto mobile-scroll ${theme.panelBorder} ${theme.panelGlow}`}
            >
              {/* Subtle organic grain overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 skin-grain-overlay"
              />

              {/* Kicker header */}
              <div className="relative space-y-1 mb-3">
                <div className="flex items-center justify-center gap-2">
                  <Flourish className={`w-10 ${theme.badgeColor} opacity-80`} />
                  <span
                    className={`font-royal text-[10px] sm:text-[10.5px] font-black uppercase tracking-[0.14em] ${theme.badgeColor} drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]`}
                  >
                    {theme.kicker}
                  </span>
                  <Flourish className={`w-10 ${theme.badgeColor} opacity-80`} />
                </div>
              </div>

              {/* Optional golden crown emblem for Legendary / Mythic */}
              <div className="relative flex flex-col items-center">
                {theme.hasCrown && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 48 26"
                    className="w-11 h-6 -mb-1.5 z-20 drop-shadow-[0_3px_6px_rgba(0,0,0,0.85)]"
                  >
                    <path
                      d="M4 22L8 8l10 8 6-13 6 13 10-8 4 14H4Z"
                      fill="url(#skinCrownGold)"
                      stroke="#1A0F07"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                    <circle cx="24" cy="14" r="2.2" fill={skin.rarity === 'mythic' ? '#FB7185' : '#0AC8B9'} stroke="#1A0F07" strokeWidth="1" />
                    <defs>
                      <linearGradient id="skinCrownGold" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FEF9C3" />
                        <stop offset="50%" stopColor="#FACC15" />
                        <stop offset="100%" stopColor="#B45309" />
                      </linearGradient>
                    </defs>
                  </svg>
                )}

                {/* Sculpted Portrait Arch + Diagonal Sheen + In-Game Sprite Medallion */}
                <div className="relative mb-5">
                  <div
                    className={`relative w-[148px] h-[176px] sm:w-[162px] sm:h-[192px] overflow-hidden rounded-t-[44%] rounded-b-xl border-2 bg-[#07121e] ${theme.archBorder}`}
                  >
                    <CardPortrait
                      cardArt={skin.portraitAsset}
                      alt={skin.name}
                      badge={charDef.visuals.placeholder.badge}
                      sizes="170px"
                      fetchPriority="high"
                    />
                    {/* Bottom vignette */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#050c17]/90 to-transparent"
                    />
                    {/* Diagonal metallic sheen sweep */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.45)_50%,transparent_100%)] skin-sheen-sweep"
                    />
                  </div>

                  {/* In-game battle unit sprite medallion */}
                  <div className="pointer-events-none absolute -right-4 bottom-2 z-20 size-14 rounded-xl bg-[linear-gradient(180deg,#182a45_0%,#07121e_100%)] border border-[#d3a459] shadow-[0_4px_12px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,240,186,0.35)] grid place-items-center skin-sprite-float">
                    <picture className="contents">
                      {previewWebp && (
                        <source type="image/webp" srcSet={previewWebp} />
                      )}
                      <img
                        src={skin.spriteFrontUrl}
                        alt={`${skin.shortLabel} en jeu`}
                        loading="eager"
                        decoding="sync"
                        className="w-11 h-11 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                        draggable={false}
                      />
                    </picture>
                  </div>

                  {/* Forged RarityCrest straddling bottom seam */}
                  <div className="pointer-events-none absolute -bottom-2.5 inset-x-0 flex justify-center z-20">
                    <RarityCrest rarity={skin.rarity} size="sm" />
                  </div>
                </div>
              </div>

              {/* Title & details */}
              <div className="relative space-y-1.5 mt-1">
                <h2 className="font-royal text-xl sm:text-2xl font-black uppercase tracking-wide text-[#fff5dd] drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)] leading-tight">
                  {skin.shortLabel}
                </h2>
                <p className="font-royal text-xs font-extrabold uppercase tracking-wider text-[#f7d18a]">
                  {charDef.name}
                </p>

                {skin.vfx?.vfxSummary && (
                  <div className="pt-1 flex justify-center">
                    <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#c8aa6e]/70 bg-[#07121e]/90 px-2.5 py-1 text-[11px] font-bold text-[#e2e8f0] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                      <span style={{ color: theme.highlight }}>✦</span>
                      <span>{skin.vfx.vfxSummary}</span>
                    </span>
                  </div>
                )}

                <p className="text-xs text-[#cbd5e1] leading-snug pt-1 px-1">
                  {skin.description}
                </p>
              </div>

              {equipError && (
                <div className="relative mt-2.5 royal-crimson-banner rounded-lg px-2.5 py-1.5 text-xs font-semibold">
                  {equipError}
                </div>
              )}

              {/* Tactile forged actions */}
              <div className="relative grid grid-cols-2 gap-2.5 mt-4">
                <button
                  type="button"
                  disabled={equipping || equippedDone}
                  onClick={() => void handleEquip()}
                  className="mobile-crown-btn min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 font-royal text-xs font-black uppercase cursor-pointer disabled:opacity-75 disabled:cursor-default"
                >
                  {equippedDone ? (
                    <>
                      <span>Équipée</span>
                      <MenuIcon name="check" size={14} />
                    </>
                  ) : equipping ? (
                    <span>Application…</span>
                  ) : (
                    <span>Équiper</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClose();
                    onClose();
                  }}
                  className="mobile-bevel-panel min-h-[44px] px-3 font-royal text-xs font-extrabold uppercase text-[#fff5dd] cursor-pointer"
                >
                  {queueRemaining > 0 ? `Suivant (+${queueRemaining})` : 'Continuer'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
