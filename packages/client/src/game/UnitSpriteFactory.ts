import * as PIXI from 'pixi.js';
import {
  getCharacterDef,
  isStaticUnit,
  isUnitDrogonInferno,
  isUnitFlying,
  isUnitLeoyTimeStop,
  isUnitPoisoned,
  isUnitShielded,
  isUnitStealthed,
  resolveUnitSpriteUrls,
  resolveUnitSpritesheetUrl,
  type CharacterDef,
  type UnitState,
} from '@slop-royale/shared';
import { is3DModeEnabled } from '../storage/graphicsStorage';
import {
  getRuneRingTexture,
  getSoftGlowTexture,
  getSoftShadowTexture,
  getStarFlareTexture,
} from './GlowTextures';

const INK = 0x1a0f07;
const QUARTZ_PTS_SCRATCH: number[] = new Array(18);
const QUARTZ_JAG = [1.0, 0.86, 1.06, 0.82, 0.96, 0.8, 1.04, 0.84, 0.92] as const;

function drawFacetedQuartzStone(
  gfx: PIXI.Graphics,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  chargeRatio: number,
  elapsed: number
): void {
  const sides = 9;
  for (let i = 0; i < sides; i++) {
    const a = rot + (Math.PI * 2 * i) / sides;
    const jag = QUARTZ_JAG[i]!;
    QUARTZ_PTS_SCRATCH[i * 2] = cx + Math.cos(a) * r * jag;
    QUARTZ_PTS_SCRATCH[i * 2 + 1] = cy + Math.sin(a) * r * jag;
  }

  // Main chiseled granite silhouette + crisp ink outline
  gfx
    .poly(QUARTZ_PTS_SCRATCH)
    .fill({ color: 0xcbd5e1, alpha: 0.98 })
    .stroke({ color: INK, width: 1.8 + chargeRatio * 0.8 });

  // Bottom-right dark cel-shaded shadow facet
  const v = (idx: number): [number, number] => [
    QUARTZ_PTS_SCRATCH[(idx % sides) * 2]!,
    QUARTZ_PTS_SCRATCH[(idx % sides) * 2 + 1]!,
  ];
  const [p2x, p2y] = v(2);
  const [p3x, p3y] = v(3);
  const [p4x, p4y] = v(4);
  const [p5x, p5y] = v(5);
  const [p6x, p6y] = v(6);
  const [p7x, p7y] = v(7);
  const [p8x, p8y] = v(8);
  const [p0x, p0y] = v(0);
  const [p1x, p1y] = v(1);

  gfx
    .poly([cx, cy + r * 0.08, p2x, p2y, p3x, p3y, p4x, p4y, p5x, p5y])
    .fill({ color: 0x475569, alpha: 0.78 })
    .poly([cx, cy, p0x, p0y, p1x, p1y, p2x, p2y])
    .fill({ color: 0x94a3b8, alpha: 0.65 });

  // Top-left sunlit alabaster facet
  gfx
    .poly([cx - r * 0.06, cy - r * 0.08, p6x, p6y, p7x, p7y, p8x, p8y, p0x, p0y])
    .fill({ color: 0xf8fafc, alpha: 0.92 })
    .moveTo(p6x, p6y)
    .lineTo(cx, cy)
    .lineTo(p2x, p2y)
    .moveTo(cx, cy)
    .lineTo(p4x, p4y)
    .stroke({ color: 0x334155, width: 1.0, alpha: 0.52 });

  // Glowing cobalt/cyan arcane fissures pulsing with charge
  const pulse = 0.7 + 0.3 * Math.sin(elapsed * (6 + chargeRatio * 8));
  const f1x = cx - r * 0.42;
  const f1y = cy - r * 0.14;
  const f2x = cx - r * 0.04;
  const f2y = cy + r * 0.04;
  const f3x = cx + r * 0.46;
  const f3y = cy + r * 0.2;

  gfx
    .moveTo(f1x, f1y)
    .lineTo(f2x, f2y)
    .lineTo(f3x, f3y)
    .stroke({ color: 0x1d4ed8, width: 2.6 + chargeRatio * 1.1, alpha: 0.68 * pulse, cap: 'round' })
    .moveTo(f1x, f1y)
    .lineTo(f2x, f2y)
    .lineTo(f3x, f3y)
    .stroke({ color: 0x60a5fa, width: 1.5 + chargeRatio * 0.5, alpha: 0.9 * pulse, cap: 'round' })
    .moveTo(f1x, f1y)
    .lineTo(f2x, f2y)
    .lineTo(f3x, f3y)
    .stroke({ color: 0xe0f2fe, width: 0.85, alpha: 0.95 * pulse, cap: 'round' });

  if (chargeRatio >= 0.45) {
    gfx
      .moveTo(f2x, f2y)
      .lineTo(cx + r * 0.12, cy - r * 0.48)
      .moveTo(f2x, f2y)
      .lineTo(cx - r * 0.2, cy + r * 0.46)
      .stroke({ color: 0x60a5fa, width: 1.4, alpha: 0.85 * pulse, cap: 'round' })
      .moveTo(f2x, f2y)
      .lineTo(cx + r * 0.12, cy - r * 0.48)
      .stroke({ color: 0xe0f2fe, width: 0.7, alpha: 0.92 * pulse, cap: 'round' });
  }
}

function drawSamaelDarkWings(
  gfx: PIXI.Graphics,
  centerX: number,
  centerY: number,
  spread: number,
  flap: number,
  elapsed: number,
  r: number
): void {
  const s = Math.max(0, Math.min(1.05, spread));
  if (s <= 0.02) return;

  const wingSpan = r * (2.65 + flap * 0.22) * s;
  const wingLift = -r * (1.28 + flap * 0.42) * s;
  const shoulderY = centerY - r * 0.35;

  // Dark sovereign eclipse halo behind shoulders
  const haloR = r * 1.48 * s;
  const haloY = shoulderY - r * 0.42;
  gfx
    .circle(centerX, haloY, haloR * 1.18)
    .fill({ color: 0x312e81, alpha: 0.16 * s })
    .circle(centerX, haloY, haloR)
    .fill({ color: 0x090d1a, alpha: 0.32 * s })
    .stroke({ color: INK, width: 2.2, alpha: 0.72 * s })
    .arc(centerX, haloY, haloR * 0.94, elapsed * 1.1, elapsed * 1.1 + Math.PI * 0.85)
    .stroke({ color: 0x6366f1, width: 2.4, alpha: 0.78 * s, cap: 'round' })
    .arc(centerX, haloY, haloR * 0.94, elapsed * 1.1 + Math.PI, elapsed * 1.1 + Math.PI * 1.85)
    .stroke({ color: 0x38bdf8, width: 1.8, alpha: 0.82 * s, cap: 'round' });

  for (let t = 0; t < 8; t++) {
    const a = -elapsed * 0.65 + (Math.PI * 2 * t) / 8;
    const x0 = centerX + Math.cos(a) * (haloR * 0.86);
    const y0 = haloY + Math.sin(a) * (haloR * 0.86);
    const x1 = centerX + Math.cos(a) * (haloR * 1.14);
    const y1 = haloY + Math.sin(a) * (haloR * 1.14);
    gfx
      .moveTo(x0, y0)
      .lineTo(x1, y1)
      .stroke({ color: t % 2 === 0 ? 0xe0f2fe : 0x818cf8, width: 1.4, alpha: 0.72 * s, cap: 'round' });
  }

  // Left & Right sculpted dark obsidian wings (4 layered pinions per side)
  const featherConfigs = [
    { span: 1.0, tipY: 0.95, dropY: 0.34, width: 0.42, fill: 0x0f172a, bevel: 0x312e81, vein: 0x38bdf8 },
    { span: 0.86, tipY: 0.56, dropY: 0.54, width: 0.34, fill: 0x1e293b, bevel: 0x4338ca, vein: 0x60a5fa },
    { span: 0.68, tipY: 0.16, dropY: 0.74, width: 0.28, fill: 0x172033, bevel: 0x3730a3, vein: 0x818cf8 },
    { span: 0.48, tipY: -0.18, dropY: 0.92, width: 0.22, fill: 0x0f172a, bevel: 0x4f46e5, vein: 0x93c5fd },
  ];

  for (const side of [-1, 1] as const) {
    const rootX = centerX + side * r * 0.38;
    const rootY = shoulderY;

    // Soft dark-violet aura plume behind each wing
    gfx
      .poly([
        rootX,
        rootY,
        rootX + side * wingSpan * 0.58,
        rootY + wingLift * 0.95,
        rootX + side * wingSpan * 1.06,
        rootY + wingLift * 0.72,
        rootX + side * wingSpan * 0.72,
        rootY + r * 0.78 * s,
        rootX + side * r * 0.18,
        rootY + r * 0.65 * s,
      ])
      .fill({ color: 0x1e1b4b, alpha: 0.28 * s });

    for (let i = featherConfigs.length - 1; i >= 0; i--) {
      const fc = featherConfigs[i]!;
      const fFlutter = Math.sin(elapsed * 5.2 + i * 0.55) * 3.0 * s;
      const tipX = rootX + side * wingSpan * fc.span;
      const tipY = rootY + wingLift * fc.tipY + fFlutter;
      const midX = rootX + side * wingSpan * (fc.span * 0.55);
      const midY = rootY + wingLift * (fc.tipY * 0.85) - r * fc.width * s + fFlutter * 0.5;
      const trailX = rootX + side * wingSpan * (fc.span * 0.68);
      const trailY = rootY + r * (0.28 + fc.dropY * 0.72) * s + fFlutter * 0.65;
      const innerX = rootX + side * r * 0.16;
      const innerY = rootY + r * (0.2 + i * 0.12) * s;

      // Primary dark feather blade
      gfx
        .poly([rootX, rootY, midX, midY, tipX, tipY, trailX, trailY, innerX, innerY])
        .fill({ color: fc.fill, alpha: 0.95 * Math.min(1, s * 1.15) })
        .stroke({ color: INK, width: 1.8, alpha: 0.92 * s, join: 'round' });

      // Inner metallic indigo/violet bevel facet
      gfx
        .poly([
          rootX + side * r * 0.1,
          rootY,
          midX,
          midY + r * 0.08 * s,
          tipX - side * wingSpan * 0.16,
          tipY + (trailY - tipY) * 0.22,
          rootX + side * wingSpan * (fc.span * 0.42),
          rootY + r * 0.18 * s,
        ])
        .fill({ color: fc.bevel, alpha: 0.56 * s });

      // Glowing cyan/indigo energy vein & tip highlight
      gfx
        .moveTo(rootX + side * r * 0.12, rootY + r * 0.02 * s)
        .lineTo(midX, midY + r * 0.14 * s)
        .lineTo(tipX, tipY)
        .stroke({ color: fc.vein, width: i === 0 ? 2.1 : 1.4, alpha: 0.88 * s, cap: 'round' });

      if (i === 0) {
        gfx
          .moveTo(midX, midY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xe0f2fe, width: 1.2, alpha: 0.9 * s, cap: 'round' });
      }
    }

    // Drifting dark shadow-feather wisps from outer wingtips
    for (let w = 0; w < 3; w++) {
      const wp = (elapsed * 1.35 + w * 0.34 + (side > 0 ? 0.15 : 0)) % 1;
      const wx = rootX + side * wingSpan * (0.72 + w * 0.12) + Math.sin(elapsed * 4 + w) * 4;
      const wy = rootY + wingLift * (0.55 - w * 0.16) + wp * 26;
      const ws = (1 - wp) * 3.8 * s;
      gfx
        .poly([wx, wy - ws * 1.4, wx + ws * 0.65, wy, wx, wy + ws * 1.2, wx - ws * 0.65, wy])
        .fill({ color: w === 0 ? 0x60a5fa : 0x312e81, alpha: (1 - wp) * 0.8 * s });
    }
  }
}

export type SheetAngleKey = 'S' | 'SE' | 'E' | 'NE' | 'N';

const ANGLE_CENTERS_DEG: ReadonlyArray<{ key: SheetAngleKey; flipX: 1 | -1; center: number }> = [
  { key: 'S', flipX: 1, center: 90 },
  { key: 'SE', flipX: 1, center: 45 },
  { key: 'E', flipX: 1, center: 0 },
  { key: 'NE', flipX: 1, center: -45 },
  { key: 'N', flipX: 1, center: -90 },
  { key: 'NE', flipX: -1, center: -135 },
  { key: 'SE', flipX: -1, center: 135 },
  { key: 'E', flipX: -1, center: 180 },
];

function normalizeAngleRad(rad: number): number {
  let a = (((rad + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return normalizeAngleRad(a + diff * t);
}

function angularDistDeg(a: number, b: number): number {
  const d = ((((a - b) % 360) + 540) % 360) - 180;
  return Math.abs(d);
}

function quantizeDirection8(
  angleRad: number,
  prevKey?: SheetAngleKey,
  prevFlipX?: 1 | -1
): { angleKey: SheetAngleKey; flipX: 1 | -1 } {
  const deg = (normalizeAngleRad(angleRad) * 180) / Math.PI;
  if (prevKey && prevFlipX) {
    const prevEntry = ANGLE_CENTERS_DEG.find(
      (e) => e.key === prevKey && e.flipX === prevFlipX
    );
    // ±6° hysteresis band around 45° sector boundaries prevents diagonal flicker
    if (prevEntry && angularDistDeg(deg, prevEntry.center) <= 28.5) {
      return { angleKey: prevKey, flipX: prevFlipX };
    }
  }
  if (deg >= 67.5 && deg < 112.5) return { angleKey: 'S', flipX: 1 };
  if (deg >= 22.5 && deg < 67.5) return { angleKey: 'SE', flipX: 1 };
  if (deg >= -22.5 && deg < 22.5) return { angleKey: 'E', flipX: 1 };
  if (deg >= -67.5 && deg < -22.5) return { angleKey: 'NE', flipX: 1 };
  if (deg >= -112.5 && deg < -67.5) return { angleKey: 'N', flipX: 1 };
  if (deg >= -157.5 && deg < -112.5) return { angleKey: 'NE', flipX: -1 };
  if (deg >= 112.5 && deg < 157.5) return { angleKey: 'SE', flipX: -1 };
  return { angleKey: 'E', flipX: -1 };
}

function drawElectricArc(
  gfx: PIXI.Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  seed: number,
  color: number,
  width: number,
  alpha: number
): void {
  const segs = 4;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: number[] = [x1, y1];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const off = Math.sin(seed + i * 3.7) * jitter;
    pts.push(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
  }
  pts.push(x2, y2);
  gfx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) {
    gfx.lineTo(pts[i]!, pts[i + 1]!);
  }
  gfx.stroke({ color, width, alpha, cap: 'round', join: 'round' });
}

interface SheetMeta {
  contentHeightRatio?: number;
  footAnchorY?: number;
  frameSize?: number;
  attackReleaseRatio?: number;
  ultReleaseRatio?: number;
  animDurations?: {
    idle?: number;
    walk?: number;
    attack?: number;
    ult?: number;
    death?: number;
  };
}

export interface UnitVisualHandle {
  container: PIXI.Container;
  body: PIXI.Container;
  weaponPivot: PIXI.Container;
  castAura: PIXI.Graphics;
  ultOverlay: PIXI.Graphics;
  arcaneRings: PIXI.Graphics[];
  veinsOverlay: PIXI.Graphics | null;
  magicOrb: PIXI.Graphics | null;
  shadowSprite: PIXI.Sprite | null;
  contactAo: PIXI.Sprite | null;
  shadowBaseW: number;
  shadowBaseH: number;
  shadowBaseAlpha: number;
  shadowGfx: PIXI.Graphics | null;
  mainSprite: PIXI.Sprite | null;
  flashSprite: PIXI.Sprite | null;
  frontTex: PIXI.Texture | null;
  backTex: PIXI.Texture | null;
  frontWalkTex: PIXI.Texture | null;
  frontAttackTex: PIXI.Texture | null;
  backWalkTex: PIXI.Texture | null;
  backAttackTex: PIXI.Texture | null;
  frontScale: number;
  backScale: number;
  frontWalkScale: number;
  frontAttackScale: number;
  backWalkScale: number;
  backAttackScale: number;
  skinId?: string;
  textureKey: string;
  desiredFrontUrl: string | null;
  desiredBackUrl: string | null;
  desiredFrontWalkUrl: string | null;
  desiredFrontAttackUrl: string | null;
  desiredBackWalkUrl: string | null;
  desiredBackAttackUrl: string | null;
  desiredSheetUrl: string | null;
  skinApplied: boolean;
  targetVisualSize: number;
  fallbackFlash: PIXI.Graphics | null;
  hpGroup: PIXI.Container;
  hpTrailFill: PIXI.Graphics;
  hpFill: PIXI.Graphics;
  hpShieldFill: PIXI.Graphics;
  hpWidth: number;
  trailRatio: number;
  wasWindingUp: boolean;
  attackPulse: number;
  attackHoldTimer: number;
  attackHoldDuration: number;
  walkPhase: number;
  afterimageCooldown: number;
  stepDustCooldown: number;
  prevShieldHp: number;
  lastX: number;
  lastY: number;
  lastFacingLeft: boolean;
  isFadingOut: boolean;
  def: CharacterDef;
  spritesheet: PIXI.Spritesheet | null;
  sheetScale: number;
  sheetAnchorY: number;
  lastDirAngle: number;
  lastAngleKey: SheetAngleKey;
  lastFlipX: 1 | -1;
  attackAnimKind: 'attack' | 'ult';
  wasUltReady: boolean;
  wasAntonnUltReady: boolean;
  prevUltTimer: number;
  ultCastTimer: number;
  ultCastDuration: number;
  attackReleaseRatio: number;
  ultReleaseRatio: number;
  idleCycleDuration: number;
  smoothedMoveSpeed: number;
  prevWalkPhase: number;
  idlePhase: number;
  lastHpDrawW: number;
  lastTrailDrawW: number;
  lastShieldKey: string;
  castAuraDrawn: boolean;
  ultOverlayDrawn: boolean;
  backOverlay: PIXI.Graphics | null;
  backOverlayDrawn: boolean;
  groundGlow: PIXI.Sprite | null;
  auraGlow: PIXI.Sprite | null;
  frontAuraGlow: PIXI.Sprite | null;
  runeRingSprite: PIXI.Sprite | null;
  flareSprite: PIXI.Sprite | null;
}

function buildTagiRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  arcaneRings: PIXI.Graphics[],
  r: number,
  teamColor: number
): PIXI.Graphics {
  const ring1 = new PIXI.Graphics();
  ring1.circle(0, -r * 0.75, r * 1.15).stroke({ color: 0xfacc15, width: 2.2 });
  ring1.circle(r * 1.15, -r * 0.75, 2.5).fill({ color: 0xfef08a });
  body.addChild(ring1);
  arcaneRings.push(ring1);

  const dress = new PIXI.Graphics();
  dress
    .poly([-r * 0.85, r * 0.2, -r * 0.45, -r * 0.85, r * 0.45, -r * 0.85, r * 0.85, r * 0.2])
    .fill({ color: 0xfaf5eb })
    .stroke({ color: INK, width: 2.4 });
  dress
    .poly([-r * 0.46, -r * 0.82, r * 0.46, -r * 0.82, 0, -r * 0.2])
    .fill({ color: 0xeab308 })
    .stroke({ color: INK, width: 1.6 });
  dress.roundRect(-r * 0.5, -r * 0.3, r, 4, 2).fill({ color: teamColor });

  dress
    .circle(0, -r * 1.25, r * 0.54)
    .fill({ color: 0x3b2316 })
    .stroke({ color: INK, width: 2.2 });
  dress
    .circle(0, -r * 1.05, r * 0.46)
    .fill({ color: 0x6b3b24 })
    .stroke({ color: INK, width: 2 });
  dress.beginPath();
  dress.arc(0, -r * 1.15, r * 0.42, Math.PI * 1.15, Math.PI * 1.85).stroke({
    color: 0xfde047,
    width: 2.6,
  });
  dress.circle(-3, -r * 1.05, 1.8).fill({ color: 0xfef08a });
  dress.circle(3, -r * 1.05, 1.8).fill({ color: 0xfef08a });
  body.addChild(dress);

  const magicOrb = new PIXI.Graphics();
  magicOrb.position.set(r * 0.9, -r * 0.55);
  magicOrb
    .circle(0, 0, r * 0.4)
    .fill({ color: 0xfacc15 })
    .stroke({ color: 0xfef9c3, width: 2 });
  weaponPivot.addChild(magicOrb);

  return magicOrb;
}

function buildLeoyRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const hero = new PIXI.Graphics();
  hero
    .roundRect(-r * 0.78, -r * 0.95, r * 1.56, r * 1.15, 6)
    .fill({ color: 0xd6cfc2 })
    .stroke({ color: INK, width: 2.4 });
  hero
    .roundRect(-r * 0.78, -r * 0.95, r * 1.56, r * 0.48, 5)
    .fill({ color: teamColor })
    .stroke({ color: INK, width: 2 });
  hero
    .circle(-r * 0.68, -r * 0.78, r * 0.34)
    .fill({ color: 0x94a3b8 })
    .stroke({ color: INK, width: 2 });
  hero
    .circle(0, -r * 1.28, r * 0.52)
    .fill({ color: 0xf3c6a5 })
    .stroke({ color: INK, width: 2.2 });
  hero
    .poly([
      -r * 0.68, -r * 1.22,
      -r * 0.55, -r * 1.72,
      -r * 0.15, -r * 1.88,
      r * 0.25, -r * 1.78,
      r * 0.65, -r * 1.55,
      r * 0.72, -r * 1.15,
      r * 0.38, -r * 1.35,
      0, -r * 1.52,
      -r * 0.42, -r * 1.35,
    ])
    .fill({ color: 0x7c4a2d })
    .stroke({ color: INK, width: 2 });
  body.addChild(hero);

  const sword = new PIXI.Graphics();
  sword
    .roundRect(r * 0.35, -3.5, r * 0.38, 7, 2)
    .fill({ color: 0xeab308 })
    .stroke({ color: INK, width: 1.8 });
  sword
    .poly([r * 0.65, -4.5, r * 1.85, 0, r * 0.65, 4.5])
    .fill({ color: 0x38bdf8 })
    .stroke({ color: INK, width: 2 });
  sword
    .moveTo(r * 0.75, 0)
    .lineTo(r * 1.65, 0)
    .stroke({ color: 0xe0f2fe, width: 2 });
  weaponPivot.addChild(sword);
}

function buildAleixRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): PIXI.Graphics {
  const colossus = new PIXI.Graphics();
  colossus
    .ellipse(-r * 0.98, -r * 0.62, r * 0.42, r * 0.54)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.6 });
  colossus
    .ellipse(r * 0.98, -r * 0.62, r * 0.42, r * 0.54)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.6 });
  colossus
    .roundRect(-r * 0.86, -r * 1.05, r * 1.72, r * 1.25, 8)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.8 });
  colossus
    .roundRect(-r * 0.86, -r * 0.22, r * 1.72, r * 0.48, 5)
    .fill({ color: 0x64748b })
    .stroke({ color: INK, width: 2.5 });
  colossus
    .roundRect(-r * 0.88, -r * 0.28, r * 1.76, r * 0.22, 3)
    .fill({ color: teamColor })
    .stroke({ color: INK, width: 2 });
  colossus
    .roundRect(-r * 0.22, -r * 0.3, r * 0.44, r * 0.26, 3)
    .fill({ color: 0xfacc15 })
    .stroke({ color: INK, width: 1.8 });
  colossus
    .circle(0, -r * 1.32, r * 0.48)
    .fill({ color: 0xd99b72 })
    .stroke({ color: INK, width: 2.5 });
  colossus
    .poly([
      -r * 0.5, -r * 1.35,
      -r * 0.44, -r * 1.74,
      0, -r * 1.82,
      r * 0.44, -r * 1.74,
      r * 0.5, -r * 1.35,
      r * 0.22, -r * 1.48,
      0, -r * 1.42,
      -r * 0.22, -r * 1.48,
    ])
    .fill({ color: 0x4a2c18 })
    .stroke({ color: INK, width: 2.2 });
  colossus.circle(-r * 0.16, -r * 1.28, 2).fill({ color: INK });
  colossus.circle(r * 0.16, -r * 1.28, 2).fill({ color: INK });
  body.addChild(colossus);

  const veins = new PIXI.Graphics();
  veins
    .moveTo(-r * 1.08, -r * 0.84)
    .lineTo(-r * 0.92, -r * 0.58)
    .lineTo(-r * 1.04, -r * 0.34)
    .moveTo(r * 1.06, -r * 0.84)
    .lineTo(r * 0.9, -r * 0.54)
    .lineTo(r * 1.02, -r * 0.32)
    .moveTo(-r * 0.4, -r * 0.82)
    .lineTo(-r * 0.15, -r * 0.56)
    .moveTo(r * 0.4, -r * 0.82)
    .lineTo(r * 0.15, -r * 0.56)
    .stroke({ color: 0x4ade80, width: 2.8 });
  body.addChild(veins);

  const greatsword = new PIXI.Graphics();
  greatsword
    .roundRect(r * 0.38, -3, r * 0.34, 6, 2)
    .fill({ color: 0x5c3a21 })
    .stroke({ color: INK, width: 1.8 });
  greatsword
    .roundRect(r * 0.65, -r * 0.42, 7, r * 0.84, 2)
    .fill({ color: 0xfacc15 })
    .stroke({ color: INK, width: 2 });
  greatsword
    .poly([r * 0.86, -r * 0.3, r * 2.35, -r * 0.2, r * 2.65, 0, r * 2.35, r * 0.2, r * 0.86, r * 0.3])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 2.5 });
  greatsword
    .moveTo(r * 0.98, 0)
    .lineTo(r * 2.42, 0)
    .stroke({ color: 0x94a3b8, width: 2 });
  weaponPivot.addChild(greatsword);

  return veins;
}

function buildViktorRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const rogue = new PIXI.Graphics();
  rogue
    .poly([-r * 0.85, -r * 0.3, -r * 1.1, r * 0.22, -r * 0.2, r * 0.1])
    .fill({ color: 0x312e81 })
    .stroke({ color: INK, width: 2 });
  rogue
    .roundRect(-r * 0.72, -r * 0.92, r * 1.44, r * 1.08, 6)
    .fill({ color: 0x1e1b4b })
    .stroke({ color: INK, width: 2.4 });
  rogue
    .poly([-r * 0.68, -r * 0.88, r * 0.68, -r * 0.88, 0, -r * 0.25])
    .fill({ color: teamColor });
  rogue
    .poly([0, -r * 1.82, r * 0.62, -r * 0.95, -r * 0.62, -r * 0.95])
    .fill({ color: 0x312e81 })
    .stroke({ color: INK, width: 2.3 });
  rogue.circle(0, -r * 1.18, r * 0.36).fill({ color: 0x0f172a });
  rogue.circle(-3, -r * 1.2, 2).fill({ color: 0xc084fc });
  rogue.circle(3, -r * 1.2, 2).fill({ color: 0xc084fc });
  body.addChild(rogue);

  const daggers = new PIXI.Graphics();
  daggers
    .poly([r * 0.45, -r * 0.52, r * 1.45, -r * 0.36, r * 0.45, -r * 0.2])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.8 });
  daggers
    .poly([r * 0.45, r * 0.2, r * 1.45, r * 0.36, r * 0.45, r * 0.52])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.8 });
  weaponPivot.addChild(daggers);
}

function buildBatysRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const ninja = new PIXI.Graphics();
  ninja
    .roundRect(-r * 0.68, -r * 0.9, r * 1.36, r * 1.05, 5)
    .fill({ color: 0x475569 })
    .stroke({ color: INK, width: 2.2 });
  ninja
    .poly([-r * 0.6, -r * 0.86, r * 0.6, -r * 0.86, 0, -r * 0.25])
    .fill({ color: teamColor });
  ninja
    .circle(0, -r * 1.24, r * 0.44)
    .fill({ color: 0xf5d0b5 })
    .stroke({ color: INK, width: 2 });
  ninja
    .poly([
      -r * 0.5,
      -r * 1.2,
      -r * 0.44,
      -r * 1.72,
      0,
      -r * 1.82,
      r * 0.44,
      -r * 1.72,
      r * 0.5,
      -r * 1.2,
      r * 0.28,
      -r * 1.42,
      -r * 0.28,
      -r * 1.42,
    ])
    .fill({ color: 0xc29b6e })
    .stroke({ color: INK, width: 1.8 });
  ninja.circle(-3, -r * 1.24, 1.8).fill({ color: 0x38bdf8 });
  ninja.circle(3, -r * 1.24, 1.8).fill({ color: 0x38bdf8 });
  body.addChild(ninja);

  const kunai = new PIXI.Graphics();
  kunai
    .poly([r * 0.5, -r * 0.4, r * 1.25, -r * 0.28, r * 0.5, -r * 0.16])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.6 });
  kunai
    .poly([r * 0.5, r * 0.16, r * 1.25, r * 0.28, r * 0.5, r * 0.4])
    .fill({ color: 0xe2e8f0 })
    .stroke({ color: INK, width: 1.6 });
  weaponPivot.addChild(kunai);
}

function buildDrogonRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): PIXI.Graphics {
  const dragon = new PIXI.Graphics();
  // Ailes déployées
  dragon
    .poly([
      -r * 0.4, -r * 0.65,
      -r * 1.65, -r * 1.2,
      -r * 1.35, -r * 0.15,
      -r * 0.45, -r * 0.2,
    ])
    .fill({ color: 0x991b1b })
    .stroke({ color: INK, width: 2.3 });
  dragon
    .poly([
      r * 0.4, -r * 0.65,
      r * 1.65, -r * 1.2,
      r * 1.35, -r * 0.15,
      r * 0.45, -r * 0.2,
    ])
    .fill({ color: 0x991b1b })
    .stroke({ color: INK, width: 2.3 });
  // Corps écailleux sombre + plastron d'équipe
  dragon
    .ellipse(0, -r * 0.55, r * 0.68, r * 0.85)
    .fill({ color: 0x292524 })
    .stroke({ color: INK, width: 2.4 });
  dragon
    .ellipse(0, -r * 0.48, r * 0.4, r * 0.52)
    .fill({ color: teamColor })
    .stroke({ color: INK, width: 1.6 });
  // Tête et cornes dorées
  dragon
    .circle(0, -r * 1.32, r * 0.48)
    .fill({ color: 0x451a03 })
    .stroke({ color: INK, width: 2.2 });
  dragon
    .poly([-r * 0.28, -r * 1.6, -r * 0.58, -r * 2.05, -r * 0.1, -r * 1.72])
    .fill({ color: 0xfacc15 })
    .stroke({ color: INK, width: 1.6 });
  dragon
    .poly([r * 0.28, -r * 1.6, r * 0.58, -r * 2.05, r * 0.1, -r * 1.72])
    .fill({ color: 0xfacc15 })
    .stroke({ color: INK, width: 1.6 });
  dragon.circle(-3.5, -r * 1.32, 2.1).fill({ color: 0xf97316 });
  dragon.circle(3.5, -r * 1.32, 2.1).fill({ color: 0xf97316 });
  body.addChild(dragon);

  const flameOrb = new PIXI.Graphics();
  flameOrb.position.set(r * 0.72, -r * 0.8);
  flameOrb
    .circle(0, 0, r * 0.36)
    .fill({ color: 0xf97316 })
    .stroke({ color: 0xfef08a, width: 2 });
  weaponPivot.addChild(flameOrb);
  return flameOrb;
}

function buildSaashaRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const archer = new PIXI.Graphics();
  // Tunique sombre & émeraude
  archer
    .poly([-r * 0.78, r * 0.18, -r * 0.45, -r * 0.88, r * 0.45, -r * 0.88, r * 0.78, r * 0.18])
    .fill({ color: 0x1f2937 })
    .stroke({ color: INK, width: 2.2 });
  archer
    .poly([-r * 0.46, -r * 0.86, r * 0.46, -r * 0.86, 0, -r * 0.2])
    .fill({ color: 0x10b981 })
    .stroke({ color: INK, width: 1.5 });
  archer.roundRect(-r * 0.48, -r * 0.28, r * 0.96, 3.5, 1.5).fill({ color: teamColor });
  // Visage très pâle + cheveux noirs courts
  archer
    .circle(0, -r * 1.12, r * 0.48)
    .fill({ color: 0xfef2f2 })
    .stroke({ color: INK, width: 2 });
  archer
    .arc(0, -r * 1.18, r * 0.54, Math.PI * 0.95, Math.PI * 2.05)
    .fill({ color: 0x111827 })
    .stroke({ color: INK, width: 2 });
  archer.circle(-2.8, -r * 1.1, 1.6).fill({ color: 0x111827 });
  archer.circle(2.8, -r * 1.1, 1.6).fill({ color: 0x111827 });
  body.addChild(archer);

  // Arc recourbé + flèche émeraude
  const bow = new PIXI.Graphics();
  bow
    .arc(r * 0.55, 0, r * 0.85, -Math.PI * 0.44, Math.PI * 0.44)
    .stroke({ color: 0x785a28, width: 3 });
  bow
    .moveTo(r * 0.92, -r * 0.76)
    .lineTo(r * 0.92, r * 0.76)
    .stroke({ color: 0xe2e8f0, width: 1.2 });
  bow
    .moveTo(r * 0.7, 0)
    .lineTo(r * 1.65, 0)
    .stroke({ color: 0x34d399, width: 2 });
  weaponPivot.addChild(bow);
}

function buildAntonnRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const warrior = new PIXI.Graphics();
  // Toge grecque blanche drapée + bordure or & écharpe de camp
  warrior
    .roundRect(-r * 0.82, -r * 0.96, r * 1.64, r * 1.18, 6)
    .fill({ color: 0xfafaf9 })
    .stroke({ color: INK, width: 2.4 });
  warrior
    .poly([-r * 0.8, -r * 0.94, r * 0.45, -r * 0.94, -r * 0.2, r * 0.16, -r * 0.8, r * 0.16])
    .fill({ color: 0xf1f5f9 })
    .stroke({ color: 0xeab308, width: 1.8 });
  warrior.roundRect(-r * 0.78, -r * 0.34, r * 1.56, r * 0.22, 2).fill({ color: teamColor });
  // Tête + cheveux blonds mi-longs
  warrior
    .circle(0, -r * 1.24, r * 0.5)
    .fill({ color: 0xf3c6a5 })
    .stroke({ color: INK, width: 2.2 });
  warrior
    .poly([
      -r * 0.62, -r * 1.02,
      -r * 0.6, -r * 1.68,
      0, -r * 1.82,
      r * 0.6, -r * 1.68,
      r * 0.62, -r * 1.02,
      r * 0.36, -r * 1.32,
      0, -r * 1.44,
      -r * 0.36, -r * 1.32,
    ])
    .fill({ color: 0xfacc15 })
    .stroke({ color: INK, width: 2 });
  body.addChild(warrior);

  // Lance grecque dorée
  const spear = new PIXI.Graphics();
  spear
    .moveTo(-r * 0.3, 0)
    .lineTo(r * 1.9, 0)
    .stroke({ color: 0xd4af37, width: 3.5 });
  spear
    .poly([r * 1.7, -4.5, r * 2.4, 0, r * 1.7, 4.5])
    .fill({ color: 0x38bdf8 })
    .stroke({ color: INK, width: 1.8 });
  weaponPivot.addChild(spear);
}

function buildAlRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): void {
  const brawler = new PIXI.Graphics();
  // Torse massif + armure partielle en acier foncé sur tunique sombre
  brawler
    .roundRect(-r * 1.0, -r * 1.02, r * 2.0, r * 1.24, 10)
    .fill({ color: 0x1e293b })
    .stroke({ color: INK, width: 2.6 });
  // Plastron partiel foncé + épaulières cloutées
  brawler
    .roundRect(-r * 0.78, -r * 0.94, r * 1.56, r * 0.62, 6)
    .fill({ color: 0x334155 })
    .stroke({ color: INK, width: 2.2 });
  brawler
    .circle(-r * 0.88, -r * 0.82, r * 0.36)
    .fill({ color: 0x475569 })
    .stroke({ color: INK, width: 2.2 })
    .circle(r * 0.88, -r * 0.82, r * 0.36)
    .fill({ color: 0x475569 })
    .stroke({ color: INK, width: 2.2 });
  brawler.roundRect(-r * 0.72, -r * 0.25, r * 1.44, 5, 2).fill({ color: teamColor });
  // Tête & cheveux bruns
  brawler
    .circle(0, -r * 1.28, r * 0.46)
    .fill({ color: 0xedb996 })
    .stroke({ color: INK, width: 2.2 });
  brawler
    .arc(0, -r * 1.32, r * 0.47, Math.PI * 0.95, Math.PI * 2.05)
    .fill({ color: 0x5c3a21 })
    .stroke({ color: INK, width: 2 });
  body.addChild(brawler);

  // Gros gantelets de poing renforcés d'acier sombre
  const gauntlets = new PIXI.Graphics();
  gauntlets
    .roundRect(r * 0.6, -r * 0.48, r * 0.52, r * 0.46, 5)
    .fill({ color: 0x334155 })
    .stroke({ color: INK, width: 2.2 })
    .roundRect(r * 0.6, r * 0.04, r * 0.52, r * 0.46, 5)
    .fill({ color: 0x334155 })
    .stroke({ color: INK, width: 2.2 });
  weaponPivot.addChild(gauntlets);
}

function buildLantoinRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): PIXI.Graphics {
  const cleric = new PIXI.Graphics();
  cleric
    .poly([-r * 0.84, r * 0.2, -r * 0.48, -r * 0.9, r * 0.48, -r * 0.9, r * 0.84, r * 0.2])
    .fill({ color: 0xfaf5eb })
    .stroke({ color: INK, width: 2.4 });
  cleric
    .poly([-r * 0.44, -r * 0.88, r * 0.44, -r * 0.88, 0, -r * 0.1])
    .fill({ color: 0x10b981 })
    .stroke({ color: 0xeab308, width: 1.8 });
  cleric.roundRect(-r * 0.55, -r * 0.3, r * 1.1, 4, 2).fill({ color: teamColor });
  cleric
    .circle(0, -r * 1.24, r * 0.46)
    .fill({ color: 0xb87a4b })
    .stroke({ color: INK, width: 2.2 });
  cleric
    .arc(0, -r * 1.28, r * 0.48, Math.PI * 0.95, Math.PI * 2.05)
    .fill({ color: 0x171412 })
    .stroke({ color: INK, width: 1.8 });
  body.addChild(cleric);

  const staff = new PIXI.Graphics();
  staff.moveTo(r * 0.2, 0).lineTo(r * 1.45, 0).stroke({ color: 0xd97706, width: 3.5 });
  const orb = new PIXI.Graphics();
  orb.position.set(r * 1.55, 0);
  orb
    .circle(0, 0, r * 0.38)
    .fill({ color: 0x4ade80 })
    .stroke({ color: 0xfef08a, width: 2 });
  weaponPivot.addChild(staff, orb);
  return orb;
}

function buildEeveRig(
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  r: number,
  teamColor: number
): PIXI.Graphics {
  const wings = new PIXI.Graphics();
  wings
    .poly([-r * 0.35, -r * 0.65, -r * 1.45, -r * 1.25, -r * 1.15, -r * 0.15])
    .fill({ color: 0x38bdf8, alpha: 0.85 })
    .stroke({ color: 0xe0f2fe, width: 1.6 })
    .poly([r * 0.35, -r * 0.65, r * 1.45, -r * 1.25, r * 1.15, -r * 0.15])
    .fill({ color: 0x38bdf8, alpha: 0.85 })
    .stroke({ color: 0xe0f2fe, width: 1.6 });

  const angel = new PIXI.Graphics();
  angel
    .poly([-r * 0.72, r * 0.25, -r * 0.42, -r * 0.9, r * 0.42, -r * 0.9, r * 0.72, r * 0.25])
    .fill({ color: 0x1d4ed8 })
    .stroke({ color: INK, width: 2.3 });
  angel.roundRect(-r * 0.46, -r * 0.35, r * 0.92, 4, 2).fill({ color: teamColor });
  angel
    .circle(0, -r * 1.22, r * 0.44)
    .fill({ color: 0xe0f2fe })
    .stroke({ color: INK, width: 2.1 });
  angel
    .ellipse(0, -r * 1.82, r * 0.48, r * 0.16)
    .stroke({ color: 0x38bdf8, width: 2.4 });
  body.addChild(wings, angel);

  const orb = new PIXI.Graphics();
  orb.position.set(r * 1.1, -r * 0.2);
  orb
    .circle(0, 0, r * 0.34)
    .fill({ color: 0x38bdf8 })
    .stroke({ color: 0xfef08a, width: 1.8 });
  weaponPivot.addChild(orb);
  return orb;
}

function buildProceduralRig(
  defId: string,
  body: PIXI.Container,
  weaponPivot: PIXI.Container,
  arcaneRings: PIXI.Graphics[],
  radius: number,
  teamRingColor: number
): { veinsOverlay: PIXI.Graphics | null; magicOrb: PIXI.Graphics | null } {
  let veinsOverlay: PIXI.Graphics | null = null;
  let magicOrb: PIXI.Graphics | null = null;

  if (defId === 'tagi') {
    magicOrb = buildTagiRig(body, weaponPivot, arcaneRings, radius, teamRingColor);
  } else if (defId === 'leoy') {
    buildLeoyRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'aleix') {
    veinsOverlay = buildAleixRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'drogon') {
    magicOrb = buildDrogonRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'saasha') {
    buildSaashaRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'antonn') {
    buildAntonnRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'al') {
    buildAlRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'lantoin') {
    magicOrb = buildLantoinRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'eeve') {
    magicOrb = buildEeveRig(body, weaponPivot, radius, teamRingColor);
  } else if (defId === 'batys') {
    buildBatysRig(body, weaponPivot, radius, teamRingColor);
  } else {
    buildViktorRig(body, weaponPivot, radius, teamRingColor);
  }

  return { veinsOverlay, magicOrb };
}

export class UnitSpriteFactory {
  private readonly use3DMode: boolean;

  constructor(use3DMode: boolean = is3DModeEnabled()) {
    this.use3DMode = use3DMode;
  }

  private ensureGroundGlow(handle: UnitVisualHandle, isFlying: boolean): PIXI.Sprite {
    if (!handle.groundGlow) {
      const sp = new PIXI.Sprite(getSoftGlowTexture());
      sp.anchor.set(0.5);
      sp.position.set(0, isFlying ? 18 : 4);
      sp.blendMode = 'add';
      sp.visible = false;
      const bodyIdx = handle.container.getChildIndex(handle.body);
      handle.container.addChildAt(sp, bodyIdx);
      handle.groundGlow = sp;
    }
    return handle.groundGlow;
  }

  private ensureRuneRing(handle: UnitVisualHandle, isFlying: boolean): PIXI.Sprite {
    if (!handle.runeRingSprite) {
      const sp = new PIXI.Sprite(getRuneRingTexture());
      sp.anchor.set(0.5);
      sp.position.set(0, isFlying ? 18 : 4);
      sp.blendMode = 'add';
      sp.visible = false;
      const bodyIdx = handle.container.getChildIndex(handle.body);
      handle.container.addChildAt(sp, bodyIdx);
      handle.runeRingSprite = sp;
    }
    return handle.runeRingSprite;
  }

  private ensureAuraGlow(handle: UnitVisualHandle, radius: number): PIXI.Sprite {
    if (!handle.auraGlow) {
      const sp = new PIXI.Sprite(getSoftGlowTexture());
      sp.anchor.set(0.5);
      sp.position.set(0, -radius * 0.95);
      sp.blendMode = 'add';
      sp.visible = false;
      handle.body.addChildAt(sp, 0);
      handle.auraGlow = sp;
    }
    return handle.auraGlow;
  }

  private ensureFrontAuraGlow(handle: UnitVisualHandle): PIXI.Sprite {
    if (!handle.frontAuraGlow) {
      const sp = new PIXI.Sprite(getSoftGlowTexture());
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      const ultIdx = handle.container.getChildIndex(handle.ultOverlay);
      handle.container.addChildAt(sp, ultIdx);
      handle.frontAuraGlow = sp;
    }
    return handle.frontAuraGlow;
  }

  private ensureBackOverlay(handle: UnitVisualHandle): PIXI.Graphics {
    if (!handle.backOverlay) {
      const gfx = new PIXI.Graphics();
      gfx.visible = false;
      const bodyIdx = handle.container.getChildIndex(handle.body);
      handle.container.addChildAt(gfx, bodyIdx);
      handle.backOverlay = gfx;
    }
    return handle.backOverlay;
  }

  private ensureFlareSprite(handle: UnitVisualHandle): PIXI.Sprite {
    if (!handle.flareSprite) {
      const sp = new PIXI.Sprite(getStarFlareTexture());
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      const ultIdx = handle.container.getChildIndex(handle.ultOverlay);
      handle.container.addChildAt(sp, ultIdx + 1);
      handle.flareSprite = sp;
    }
    return handle.flareSprite;
  }

  createPreviewContainer(defId: string): PIXI.Container {
    const def = getCharacterDef(defId);
    const container = new PIXI.Container();
    const isFlying = def.targeting.layer === 'air';
    const radius = def.stats.hitRadius * def.visuals.scale;

    const shadow = new PIXI.Graphics();
    shadow.ellipse(0, isFlying ? 14 : 4, radius * 0.9, radius * 0.4).fill({
      color: 0x0f0905,
      alpha: 0.32,
    });
    container.addChild(shadow);

    const body = new PIXI.Container();
    body.y = isFlying ? -14 : 2;
    const weaponPivot = new PIXI.Container();
    weaponPivot.y = -radius * 0.45;
    const arcaneRings: PIXI.Graphics[] = [];
    buildProceduralRig(def.id, body, weaponPivot, arcaneRings, radius, 0x2563eb);
    body.addChild(weaponPivot);
    container.addChild(body);
    return container;
  }

  createUnitVisual(unit: UnitState): UnitVisualHandle {
    const def = getCharacterDef(unit.defId);
    const container = new PIXI.Container();
    const isFlying = def.targeting.layer === 'air';
    const radius = def.stats.hitRadius * def.visuals.scale;

    const teamRingColor = unit.team === 0 ? 0x2563eb : 0xdc2626;
    const teamTrimColor = unit.team === 0 ? 0xfacc15 : 0xfb923c;

    // Ombre au sol douce & naturelle (directionnelle pour spritesheet 3D, accordée au soleil heure dorée)
    const desiredSheetUrl = this.use3DMode
      ? (resolveUnitSpritesheetUrl(def.id, unit.skinId) ?? null)
      : null;
    const hasSheetConfig = Boolean(desiredSheetUrl);
    const targetVisualSize = def.visuals.visualHeightPx ?? radius * 3.15;
    const shadowRefR = hasSheetConfig ? Math.max(radius, targetVisualSize * 0.28) : radius;
    let shadowSprite: PIXI.Sprite | null = null;
    let contactAo: PIXI.Sprite | null = null;
    let shadowBaseW = 0;
    let shadowBaseH = 0;
    let shadowBaseAlpha = 0.5;
    let shadowGfx: PIXI.Graphics | null = null;
    if (hasSheetConfig) {
      const softShadow = new PIXI.Sprite(getSoftShadowTexture());
      softShadow.anchor.set(0.5);
      softShadow.position.set(isFlying ? 6.0 : 5.5, isFlying ? 19 : 4.5);
      shadowBaseW = shadowRefR * 2.5;
      shadowBaseH = shadowRefR * 1.05;
      shadowBaseAlpha = isFlying ? 0.42 : 0.50;
      softShadow.width = shadowBaseW;
      softShadow.height = shadowBaseH;
      softShadow.alpha = shadowBaseAlpha;
      container.addChild(softShadow);
      shadowSprite = softShadow;

      const aoSprite = new PIXI.Sprite(getSoftShadowTexture());
      aoSprite.anchor.set(0.5);
      aoSprite.position.set(0, isFlying ? 18 : 0.0);
      aoSprite.width = shadowRefR * 1.55;
      aoSprite.height = shadowRefR * 0.62;
      aoSprite.alpha = isFlying ? 0.28 : 0.68;
      container.addChild(aoSprite);
      contactAo = aoSprite;
    } else {
      const shadow = new PIXI.Graphics();
      shadow.ellipse(0, isFlying ? 18 : 5, radius * 0.95, radius * 0.42).fill({
        color: 0x0f0905,
        alpha: isFlying ? 0.34 : 0.44,
      });
      container.addChild(shadow);
      shadowGfx = shadow;
    }

    // Anneau héraldique de camp pour lisibilité instantanée (plus raffiné sous les unités 3D)
    const teamRing = new PIXI.Graphics();
    if (hasSheetConfig) {
      const ringY = isFlying ? 18 : 1;
      teamRing
        .ellipse(0, ringY, radius + 3.2, (radius + 3.2) * 0.5)
        .fill({ color: teamRingColor, alpha: 0.14 })
        .ellipse(0, ringY, radius + 3.2, (radius + 3.2) * 0.5)
        .stroke({ color: INK, width: 2.6, alpha: 0.45 })
        .ellipse(0, ringY, radius + 3.0, (radius + 3.0) * 0.5)
        .stroke({ color: teamRingColor, width: 1.8, alpha: 0.88 })
        .ellipse(0, ringY, radius + 1.1, (radius + 1.1) * 0.5)
        .stroke({ color: teamTrimColor, width: 1.0, alpha: 0.68 });
    } else {
      teamRing
        .ellipse(0, isFlying ? 18 : 4, radius + 3.5, (radius + 3.5) * 0.52)
        .stroke({ color: INK, width: 3.5, alpha: 0.78 })
        .ellipse(0, isFlying ? 18 : 4, radius + 3.5, (radius + 3.5) * 0.52)
        .stroke({ color: teamRingColor, width: 2.4, alpha: 0.98 })
        .ellipse(0, isFlying ? 18 : 4, radius + 1.2, (radius + 1.2) * 0.52)
        .stroke({ color: teamTrimColor, width: 1.2, alpha: 0.85 });
    }
    container.addChild(teamRing);

    const body = new PIXI.Container();
    body.y = isFlying ? -16 : hasSheetConfig ? 0 : 2;

    const castAura = new PIXI.Graphics();
    castAura.visible = false;
    body.addChild(castAura);

    const weaponPivot = new PIXI.Container();
    weaponPivot.y = -radius * 0.45;
    const arcaneRings: PIXI.Graphics[] = [];
    let veinsOverlay: PIXI.Graphics | null = null;
    let magicOrb: PIXI.Graphics | null = null;

    const defaultFrontPath = def.visuals.spriteFrontUrl ?? def.visuals.spriteUrl;
    const defaultBackPath = def.visuals.spriteBackUrl;
    const resolvedUrls = resolveUnitSpriteUrls(def.id, unit.skinId);
    const desiredFrontUrl = resolvedUrls.frontUrl ?? defaultFrontPath ?? null;
    const desiredBackUrl = resolvedUrls.backUrl ?? defaultBackPath ?? desiredFrontUrl;
    const desiredFrontWalkUrl =
      resolvedUrls.frontWalkUrl ?? (!unit.skinId ? def.visuals.spriteFrontWalkUrl ?? null : null);
    const desiredFrontAttackUrl =
      resolvedUrls.frontAttackUrl ?? (!unit.skinId ? def.visuals.spriteFrontAttackUrl ?? null : null);
    const desiredBackWalkUrl =
      resolvedUrls.backWalkUrl ?? (!unit.skinId ? def.visuals.spriteBackWalkUrl ?? null : null);
    const desiredBackAttackUrl =
      resolvedUrls.backAttackUrl ?? (!unit.skinId ? def.visuals.spriteBackAttackUrl ?? null : null);
    const textureKey = `${def.id}:${unit.skinId ?? 'default'}`;

    const getTex = (url: string | null): PIXI.Texture | null => {
      if (!url) return null;
      const t = PIXI.Assets.get<PIXI.Texture>(url) ?? null;
      return t && t.width > 0 ? t : null;
    };

    const desiredFrontTex = getTex(desiredFrontUrl);
    const desiredBackTex = getTex(desiredBackUrl) ?? desiredFrontTex;
    const desiredFrontWalkTex = getTex(desiredFrontWalkUrl);
    const desiredFrontAttackTex = getTex(desiredFrontAttackUrl);
    const desiredBackWalkTex = getTex(desiredBackWalkUrl);
    const desiredBackAttackTex = getTex(desiredBackAttackUrl);

    const skinApplied = Boolean(
      desiredFrontTex &&
        (!desiredBackUrl || desiredBackTex) &&
        (!desiredFrontWalkUrl || desiredFrontWalkTex) &&
        (!desiredFrontAttackUrl || desiredFrontAttackTex) &&
        (!desiredBackWalkUrl || desiredBackWalkTex) &&
        (!desiredBackAttackUrl || desiredBackAttackTex)
    );

    const fallbackFrontTex = getTex(defaultFrontPath ?? null);
    const fallbackBackTex = getTex(defaultBackPath ?? null) ?? fallbackFrontTex;

    const frontTex = desiredFrontTex ?? fallbackFrontTex;
    const backTex =
      desiredBackTex ??
      (frontTex && frontTex !== fallbackFrontTex ? frontTex : fallbackBackTex);
    const frontWalkTex = desiredFrontWalkTex;
    const frontAttackTex = desiredFrontAttackTex;
    const backWalkTex = desiredBackWalkTex;
    const backAttackTex = desiredBackAttackTex;

    let mainSprite: PIXI.Sprite | null = null;
    let flashSprite: PIXI.Sprite | null = null;
    let fallbackFlash: PIXI.Graphics | null = null;
    let frontScale = 1;
    let backScale = 1;
    let frontWalkScale = 1;
    let frontAttackScale = 1;
    let backWalkScale = 1;
    let backAttackScale = 1;

    const scaleForTex = (tex: PIXI.Texture | null, fallback: number): number =>
      tex && tex.width > 0 ? targetVisualSize / Math.max(tex.width, tex.height) : fallback;

    const loadedSheet = desiredSheetUrl
      ? PIXI.Assets.get<PIXI.Spritesheet>(desiredSheetUrl) ?? null
      : null;
    const activeSpritesheet =
      loadedSheet && loadedSheet.animations && Object.keys(loadedSheet.animations).length > 0
        ? loadedSheet
        : null;
    let sheetScale = 1;
    let sheetAnchorY = 0.88;
    let attackReleaseRatio = def.id === 'aleix' ? 0.44 : 0.5;
    let ultReleaseRatio = def.id === 'aleix' ? 0.4 : 0.52;
    let idleCycleDuration = 2.4;
    const initialDirAngle = unit.facingUp ? -Math.PI / 2 : Math.PI / 2;
    const initialQuant = quantizeDirection8(initialDirAngle);

    if (activeSpritesheet) {
      const meta = (activeSpritesheet.data as { meta?: SheetMeta })?.meta;
      const contentHeightRatio = meta?.contentHeightRatio ?? 0.76;
      sheetAnchorY = meta?.footAnchorY ?? 0.88;
      if (typeof meta?.attackReleaseRatio === 'number') {
        attackReleaseRatio = meta.attackReleaseRatio;
      }
      if (typeof meta?.ultReleaseRatio === 'number') {
        ultReleaseRatio = meta.ultReleaseRatio;
      }
      if (typeof meta?.animDurations?.idle === 'number' && meta.animDurations.idle > 0.4) {
        idleCycleDuration = meta.animDurations.idle;
      }
      const initialFrames =
        activeSpritesheet.animations[`idle_${initialQuant.angleKey}`] ??
        activeSpritesheet.animations['idle_S'] ??
        Object.values(activeSpritesheet.animations)[0];
      const sampleTex = initialFrames?.[0] ?? null;
      const frameH = sampleTex && sampleTex.height > 0 ? sampleTex.height : (meta?.frameSize ?? 256);
      sheetScale = targetVisualSize / Math.max(1, frameH * contentHeightRatio);

      if (sampleTex) {
        mainSprite = new PIXI.Sprite(sampleTex);
        mainSprite.anchor.set(0.5, sheetAnchorY);
        mainSprite.scale.set(sheetScale);
        body.addChild(mainSprite);

        flashSprite = new PIXI.Sprite(sampleTex);
        flashSprite.anchor.set(0.5, sheetAnchorY);
        flashSprite.scale.set(sheetScale);
        flashSprite.blendMode = 'add';
        flashSprite.alpha = 0.78;
        flashSprite.visible = false;
        body.addChild(flashSprite);
      }
    } else if (frontTex && frontTex.width > 0) {
      frontScale = scaleForTex(frontTex, 1);
      backScale = scaleForTex(backTex, frontScale);
      frontWalkScale = scaleForTex(frontWalkTex, frontScale);
      frontAttackScale = scaleForTex(frontAttackTex, frontScale);
      backWalkScale = scaleForTex(backWalkTex, backScale);
      backAttackScale = scaleForTex(backAttackTex, backScale);

      const initialTex = unit.facingUp && backTex ? backTex : frontTex;
      const initialScale = unit.facingUp && backTex ? backScale : frontScale;

      mainSprite = new PIXI.Sprite(initialTex);
      mainSprite.anchor.set(0.5, 0.84);
      mainSprite.scale.set(initialScale);
      body.addChild(mainSprite);

      flashSprite = new PIXI.Sprite(initialTex);
      flashSprite.anchor.set(0.5, 0.84);
      flashSprite.scale.set(initialScale);
      flashSprite.blendMode = 'add';
      flashSprite.alpha = 0.78;
      flashSprite.visible = false;
      body.addChild(flashSprite);
    } else {
      const rig = buildProceduralRig(def.id, body, weaponPivot, arcaneRings, radius, teamRingColor);
      veinsOverlay = rig.veinsOverlay;
      magicOrb = rig.magicOrb;
      body.addChild(weaponPivot);

      fallbackFlash = new PIXI.Graphics();
      fallbackFlash
        .circle(0, -radius * 0.75, radius * 1.15)
        .fill({ color: 0xffffff, alpha: 0.75 });
      fallbackFlash.visible = false;
      body.addChild(fallbackFlash);
    }

    container.addChild(body);

    const ultOverlay = new PIXI.Graphics();
    ultOverlay.visible = false;
    container.addChild(ultOverlay);

    // Barre de PV Hextech avec écusson de camp & traînée de dégâts différée
    const hpWidth = Math.max(34, hasSheetConfig ? Math.max(radius * 2.15, targetVisualSize * 0.72) : radius * 2.15);
    const hpY = hasSheetConfig
      ? -(targetVisualSize * 0.92 + (isFlying ? 24 : 10))
      : -radius * 2.4 - (isFlying ? 18 : 8);

    const hpGroup = new PIXI.Container();
    const hpFrame = new PIXI.Graphics();
    hpFrame
      .roundRect(-hpWidth / 2 - 2, hpY - 2, hpWidth + 4, 8, 3)
      .fill({ color: 0x091428 })
      .stroke({ color: 0xc8aa6e, width: 1.1 });
    hpFrame
      .circle(-hpWidth / 2 - 4, hpY + 2, 4.8)
      .fill({ color: unit.team === 0 ? 0x0ac8b9 : 0xe11d48 })
      .stroke({ color: 0x091428, width: 1.5 });
    hpGroup.addChild(hpFrame);

    const hpTrailFill = new PIXI.Graphics();
    hpTrailFill.position.set(-hpWidth / 2, hpY);
    hpGroup.addChild(hpTrailFill);

    const hpFill = new PIXI.Graphics();
    hpFill.position.set(-hpWidth / 2, hpY);
    hpGroup.addChild(hpFill);

    const hpShieldFill = new PIXI.Graphics();
    hpShieldFill.position.set(-hpWidth / 2, hpY);
    hpGroup.addChild(hpShieldFill);
    container.addChild(hpGroup);

    return {
      container,
      body,
      weaponPivot,
      castAura,
      ultOverlay,
      arcaneRings,
      veinsOverlay,
      magicOrb,
      shadowSprite,
      contactAo,
      shadowBaseW,
      shadowBaseH,
      shadowBaseAlpha,
      shadowGfx,
      mainSprite,
      flashSprite,
      frontTex,
      backTex,
      frontWalkTex,
      frontAttackTex,
      backWalkTex,
      backAttackTex,
      frontScale,
      backScale,
      frontWalkScale,
      frontAttackScale,
      backWalkScale,
      backAttackScale,
      skinId: unit.skinId,
      textureKey,
      desiredFrontUrl,
      desiredBackUrl,
      desiredFrontWalkUrl,
      desiredFrontAttackUrl,
      desiredBackWalkUrl,
      desiredBackAttackUrl,
      desiredSheetUrl,
      skinApplied,
      targetVisualSize,
      fallbackFlash,
      hpGroup,
      hpTrailFill,
      hpFill,
      hpShieldFill,
      hpWidth,
      trailRatio: 1,
      wasWindingUp: false,
      attackPulse: 0,
      attackHoldTimer: 0,
      attackHoldDuration: 0.22,
      walkPhase: ((Math.abs(unit.x) * 0.013 + Math.abs(unit.y) * 0.007) % 1 + 1) % 1,
      afterimageCooldown: 0,
      stepDustCooldown: 0,
      prevShieldHp: unit.shieldHp,
      lastX: unit.x,
      lastY: unit.y,
      lastFacingLeft: unit.facingLeft,
      isFadingOut: false,
      def,
      spritesheet: activeSpritesheet,
      sheetScale,
      sheetAnchorY,
      lastDirAngle: initialDirAngle,
      lastAngleKey: initialQuant.angleKey,
      lastFlipX: initialQuant.flipX,
      attackAnimKind: 'attack',
      wasUltReady: unit.ultTagiReady,
      wasAntonnUltReady: unit.ultAntonnReady,
      prevUltTimer: unit.ultTimer,
      ultCastTimer: 0,
      ultCastDuration: 0.85,
      attackReleaseRatio,
      ultReleaseRatio,
      idleCycleDuration,
      smoothedMoveSpeed: def.stats.moveSpeed,
      prevWalkPhase: ((Math.abs(unit.x) * 0.013 + Math.abs(unit.y) * 0.007) % 1 + 1) % 1,
      idlePhase: ((Math.abs(unit.x) * 0.017 + Math.abs(unit.y) * 0.011) % 1 + 1) % 1,
      lastHpDrawW: -1,
      lastTrailDrawW: -1,
      lastShieldKey: '',
      castAuraDrawn: false,
      ultOverlayDrawn: false,
      backOverlay: null,
      backOverlayDrawn: false,
      groundGlow: null,
      auraGlow: null,
      frontAuraGlow: null,
      runeRingSprite: null,
      flareSprite: null,
    };
  }

  triggerUltCast(handle: UnitVisualHandle, durationSec = 0.85): void {
    handle.ultCastDuration = Math.max(0.25, durationSec);
    handle.ultCastTimer = handle.ultCastDuration;
  }

  refreshUnitTexturesIfReady(handle: UnitVisualHandle): void {
    // Hot-swap transparent vers la spritesheet 3D une fois chargée en arrière-plan
    if (!handle.spritesheet && handle.desiredSheetUrl && handle.mainSprite) {
      const loadedSheet = PIXI.Assets.get<PIXI.Spritesheet>(handle.desiredSheetUrl) ?? null;
      if (loadedSheet && loadedSheet.animations && Object.keys(loadedSheet.animations).length > 0) {
        const meta = (loadedSheet.data as { meta?: SheetMeta })?.meta;
        const contentHeightRatio = meta?.contentHeightRatio ?? 0.76;
        const sheetAnchorY = meta?.footAnchorY ?? 0.88;
        if (typeof meta?.attackReleaseRatio === 'number') {
          handle.attackReleaseRatio = meta.attackReleaseRatio;
        }
        if (typeof meta?.ultReleaseRatio === 'number') {
          handle.ultReleaseRatio = meta.ultReleaseRatio;
        }
        if (typeof meta?.animDurations?.idle === 'number' && meta.animDurations.idle > 0.4) {
          handle.idleCycleDuration = meta.animDurations.idle;
        }
        const initialFrames =
          loadedSheet.animations[`idle_${handle.lastAngleKey}`] ??
          loadedSheet.animations['idle_S'] ??
          Object.values(loadedSheet.animations)[0];
        const sampleTex = initialFrames?.[0] ?? null;
        if (sampleTex) {
          const frameH = sampleTex.height > 0 ? sampleTex.height : (meta?.frameSize ?? 256);
          handle.spritesheet = loadedSheet;
          handle.sheetAnchorY = sheetAnchorY;
          handle.sheetScale = handle.targetVisualSize / Math.max(1, frameH * contentHeightRatio);
          handle.mainSprite.anchor.set(0.5, sheetAnchorY);
          handle.mainSprite.texture = sampleTex;
          handle.mainSprite.scale.set(handle.sheetScale);
          if (handle.flashSprite) {
            handle.flashSprite.anchor.set(0.5, sheetAnchorY);
            handle.flashSprite.texture = sampleTex;
            handle.flashSprite.scale.set(handle.sheetScale);
          }
          handle.skinApplied = true;
        }
        return;
      }
    }

    if (handle.skinApplied || !handle.mainSprite || !handle.desiredFrontUrl) return;
    const getTex = (url: string | null): PIXI.Texture | null => {
      if (!url) return null;
      const t = PIXI.Assets.get<PIXI.Texture>(url);
      return t && t.width > 0 ? t : null;
    };

    const nextFront = getTex(handle.desiredFrontUrl);
    if (!nextFront) return;
    const nextBack = handle.desiredBackUrl ? getTex(handle.desiredBackUrl) : nextFront;
    if (handle.desiredBackUrl && !nextBack) return;

    const nextFrontWalk = getTex(handle.desiredFrontWalkUrl);
    if (handle.desiredFrontWalkUrl && !nextFrontWalk) return;
    const nextFrontAttack = getTex(handle.desiredFrontAttackUrl);
    if (handle.desiredFrontAttackUrl && !nextFrontAttack) return;
    const nextBackWalk = getTex(handle.desiredBackWalkUrl);
    if (handle.desiredBackWalkUrl && !nextBackWalk) return;
    const nextBackAttack = getTex(handle.desiredBackAttackUrl);
    if (handle.desiredBackAttackUrl && !nextBackAttack) return;

    const scaleForTex = (tex: PIXI.Texture | null, fallback: number): number =>
      tex && tex.width > 0 ? handle.targetVisualSize / Math.max(tex.width, tex.height) : fallback;

    handle.frontTex = nextFront;
    handle.backTex = nextBack ?? nextFront;
    handle.frontWalkTex = nextFrontWalk;
    handle.frontAttackTex = nextFrontAttack;
    handle.backWalkTex = nextBackWalk;
    handle.backAttackTex = nextBackAttack;
    handle.frontScale = scaleForTex(nextFront, 1);
    handle.backScale = scaleForTex(handle.backTex, handle.frontScale);
    handle.frontWalkScale = scaleForTex(nextFrontWalk, handle.frontScale);
    handle.frontAttackScale = scaleForTex(nextFrontAttack, handle.frontScale);
    handle.backWalkScale = scaleForTex(nextBackWalk, handle.backScale);
    handle.backAttackScale = scaleForTex(nextBackAttack, handle.backScale);
    handle.skinApplied = true;
  }

  updateUnitVisual(
    handle: UnitVisualHandle,
    unit: UnitState,
    elapsed: number,
    dt = 0.016,
    isFrozen = false
  ): void {
    if (
      unit.defId === 'shailud' ||
      unit.defId === 'shailud_segment' ||
      unit.defId === 'kraken' ||
      unit.defId === 'leviathan'
    ) {
      handle.container.visible = false;
      return;
    }
    handle.container.visible = true;
    handle.container.position.set(unit.x, unit.y);

    const isStatic = isStaticUnit(handle.def);
    const weight = handle.def.feedback?.weight ?? 'medium';
    const dropHeight =
      weight === 'colossus' ? 28 : weight === 'heavy' ? 22 : weight === 'medium' ? 16 : 12;
    const squashAmp =
      weight === 'colossus' ? 0.22 : weight === 'heavy' ? 0.17 : weight === 'medium' ? 0.12 : 0.08;

    let dropOffsetY = 0;
    let spawnScaleX = 1;
    let spawnScaleY = 1;
    if (!isStatic && unit.spawnAge < 0.28) {
      if (unit.spawnAge < 0.12) {
        const t = unit.spawnAge / 0.12;
        dropOffsetY = -dropHeight * (1 - t * t);
        spawnScaleX = 0.86 + 0.06 * t;
        spawnScaleY = 1.18 - 0.08 * t;
      } else {
        const landT = (unit.spawnAge - 0.12) / 0.16;
        const bounce = Math.sin(landT * Math.PI) * (1 - landT * 0.35);
        spawnScaleX = 1 + squashAmp * bounce;
        spawnScaleY = 1 - squashAmp * 0.85 * bounce;
      }
    }

    const isFlying = isUnitFlying(unit);
    const nextZ = (isFlying ? 10000 : 0) + Math.round(unit.y);
    if (handle.container.zIndex !== nextZ) {
      handle.container.zIndex = nextZ;
    }
    const wingBeat = !isFrozen && isFlying ? Math.sin(elapsed * 8.5 + unit.x * 0.04) : 0;
    const hasSpritesheet = Boolean(handle.spritesheet && handle.mainSprite);
    const dynamicFlyBoost =
      isFlying && handle.def.targeting.layer === 'ground' ? -8 : 0;
    let samaelElevFactor = 0;
    let baseY: number;
    if (handle.def.id === 'samael' && isFlying) {
      const fTimer = unit.flyingTimer ?? 0;
      const ultDur = handle.def.ultimate?.durationSec ?? 8.0;
      const liftRaw = Math.max(0, Math.min(1, (ultDur - fTimer) / 0.42));
      const invLift = 1 - liftRaw;
      const liftIn = fTimer > ultDur ? 1 : 1 - invLift * invLift * invLift;
      const landOut = Math.max(0, Math.min(1, fTimer / 0.45));
      samaelElevFactor = Math.min(liftIn, landOut);
      baseY =
        -48 * samaelElevFactor +
        (isFrozen ? 0 : Math.sin(elapsed * 4.2 + unit.x * 0.04) * 5.2 * samaelElevFactor);
    } else {
      baseY = isFlying
        ? -16 + dynamicFlyBoost + (isFrozen ? 0 : Math.sin(elapsed * 5.2 + unit.x * 0.04) * 3.8)
        : hasSpritesheet
          ? 0
          : 2;
    }

    // Détection exacte du déclenchement d'attaque / ultime one-shot + cycle de marche couplé à la vitesse
    let windupRatioForLight = 0;
    if (!isFrozen) {
      handle.afterimageCooldown = Math.max(0, handle.afterimageCooldown - dt);
      handle.stepDustCooldown = Math.max(0, handle.stepDustCooldown - dt);

      // Déclenchement one-shot de l'animation 3D d'ultime pour tous les héros
      if (handle.def.id === 'aleix') {
        const shieldJustActivated = handle.prevShieldHp <= 0 && unit.shieldHp > 0;
        const ultJustActivated = handle.prevUltTimer <= 0 && unit.ultTimer > 0;
        if (shieldJustActivated || ultJustActivated) {
          this.triggerUltCast(handle, 0.78);
        }
      } else if (handle.def.id === 'antonn') {
        if (handle.wasAntonnUltReady && !unit.ultAntonnReady) {
          this.triggerUltCast(handle, 0.85);
        }
      } else if (hasSpritesheet && handle.prevUltTimer <= 0 && unit.ultTimer > 0) {
        if (
          handle.def.id === 'al' ||
          handle.def.id === 'leoy' ||
          handle.def.id === 'drogon' ||
          handle.def.id === 'elza' ||
          handle.def.id === 'lantoin' ||
          handle.def.id === 'eeve' ||
          handle.def.id === 'batys' ||
          handle.def.id === 'samael' ||
          handle.def.id === 'viktor'
        ) {
          this.triggerUltCast(
            handle,
            handle.def.id === 'samael' ? 1.05 : handle.def.id === 'al' ? 0.88 : 0.78
          );
        }
      }
      handle.wasAntonnUltReady = unit.ultAntonnReady;
      handle.prevUltTimer = unit.ultTimer;

      if (handle.ultCastTimer > 0) {
        handle.ultCastTimer = Math.max(0, handle.ultCastTimer - dt);
      }

      if (unit.isWindingUp && !handle.wasWindingUp) {
        // Tagi (Méga-Orbe) et Saasha (Flèche Venimeuse) jouent l'animation 'ult' sur leur tir renforcé
        handle.attackAnimKind =
          (handle.def.id === 'tagi' && (unit.ultTagiReady || handle.wasUltReady)) ||
          (handle.def.id === 'saasha' && unit.ultSaashaReady)
            ? 'ult'
            : 'attack';
      }
      handle.wasUltReady = unit.ultTagiReady;

      if (handle.wasWindingUp && !unit.isWindingUp && unit.attackCooldown > 0.04) {
        handle.attackPulse = 1;
        const holdDur = hasSpritesheet
          ? Math.min(0.46, Math.max(0.28, unit.attackCooldown * 0.55))
          : Math.min(0.28, Math.max(0.15, unit.attackCooldown * 0.62));
        handle.attackHoldDuration = holdDur;
        handle.attackHoldTimer = holdDur;
      } else if (unit.isWindingUp) {
        handle.attackHoldTimer = 0;
      } else if (handle.attackHoldTimer > 0) {
        handle.attackHoldTimer = Math.max(0, handle.attackHoldTimer - dt);
      }
      handle.wasWindingUp = unit.isWindingUp;
      if (handle.attackPulse > 0) {
        handle.attackPulse = Math.max(0, handle.attackPulse - dt * 4.2);
      }

      handle.prevWalkPhase = handle.walkPhase;
      if (unit.animState === 'walk' && !isStatic) {
        const velSpeed = Math.hypot(unit.vx, unit.vy);
        const dispSpeed =
          dt > 0.001 ? Math.hypot(unit.x - handle.lastX, unit.y - handle.lastY) / dt : 0;
        const rawSpeed =
          velSpeed > 1 ? velSpeed : Math.min(dispSpeed, handle.def.stats.moveSpeed * 2.2);
        const targetSpeed = rawSpeed > 1 ? rawSpeed : handle.def.stats.moveSpeed;
        handle.smoothedMoveSpeed +=
          (targetSpeed - handle.smoothedMoveSpeed) * Math.min(1, dt * 12);

        const baseStride =
          weight === 'colossus' ? 46 : weight === 'heavy' ? 42 : weight === 'medium' ? 38 : 35;
        const stridePx = baseStride * Math.pow(Math.max(0.6, handle.def.visuals.scale), 0.35);
        const cyclesPerSec = Math.max(0.35, Math.min(2.15, handle.smoothedMoveSpeed / stridePx));
        handle.walkPhase = (handle.walkPhase + dt * cyclesPerSec) % 1;
      }
      handle.idlePhase = (handle.idlePhase + dt / Math.max(0.6, handle.idleCycleDuration)) % 1;
    }

    if (unit.isWindingUp && handle.def.stats.attackWindup > 0) {
      windupRatioForLight =
        1 - Math.max(0, Math.min(1, unit.windupTimer / handle.def.stats.attackWindup));
    }

    let sheetFlipX: 1 | -1 = 1;
    if (hasSpritesheet && handle.spritesheet && handle.mainSprite) {
      if (!isFrozen) {
        const dxMove = unit.x - handle.lastX;
        const dyMove = unit.y - handle.lastY;
        const moveDist = Math.hypot(dxMove, dyMove);
        let desiredAngle: number | null = null;
        let turnSpeed = 16;
        if (
          unit.animState === 'attack' ||
          unit.isWindingUp ||
          handle.attackHoldTimer > 0 ||
          handle.ultCastTimer > 0
        ) {
          desiredAngle = unit.attackAngle;
          turnSpeed = 28;
        } else if (Math.hypot(unit.vx, unit.vy) > 1) {
          desiredAngle = Math.atan2(unit.vy, unit.vx);
          turnSpeed = 16;
        } else if (unit.knockbackTimer <= 0 && moveDist > 0.5 && moveDist < 60) {
          desiredAngle = Math.atan2(dyMove, dxMove);
          turnSpeed = 16;
        }
        if (desiredAngle !== null) {
          handle.lastDirAngle = lerpAngle(
            handle.lastDirAngle,
            desiredAngle,
            Math.min(1, dt * turnSpeed)
          );
        }
      }
      const quant = quantizeDirection8(
        handle.lastDirAngle,
        handle.lastAngleKey,
        handle.lastFlipX
      );
      handle.lastAngleKey = quant.angleKey;
      handle.lastFlipX = quant.flipX;
      sheetFlipX = quant.flipX;

      const pickAnimFrames = (kind: 'idle' | 'walk' | 'attack' | 'ult'): PIXI.Texture[] | null => {
        const anims = handle.spritesheet!.animations;
        return (
          anims[`${kind}_${quant.angleKey}`] ??
          anims[`${kind}_S`] ??
          (kind === 'ult' ? anims[`attack_${quant.angleKey}`] ?? anims['attack_S'] : null) ??
          anims[`idle_${quant.angleKey}`] ??
          anims['idle_S'] ??
          null
        );
      };

      let targetFrames: PIXI.Texture[] | null = null;
      let frameIdx = 0;

      if (handle.ultCastTimer > 0 && handle.ultCastDuration > 0) {
        const castT = 1 - Math.max(0, Math.min(1, handle.ultCastTimer / handle.ultCastDuration));
        targetFrames = pickAnimFrames('ult');
        if (targetFrames && targetFrames.length > 0) {
          frameIdx = Math.min(targetFrames.length - 1, Math.floor(castT * targetFrames.length));
        }
      } else if (unit.defId === 'pauwl' && unit.dashTimer > 0 && unit.dashDuration > 0) {
        const dashT = 1 - Math.max(0, Math.min(1, unit.dashTimer / unit.dashDuration));
        targetFrames = pickAnimFrames('ult');
        if (targetFrames && targetFrames.length > 0) {
          frameIdx = Math.min(targetFrames.length - 1, Math.floor(dashT * targetFrames.length));
        }
      } else if (unit.defId === 'yso' && unit.pounceTimer > 0 && unit.pounceDuration > 0) {
        const pounceT = 1 - Math.max(0, Math.min(1, unit.pounceTimer / unit.pounceDuration));
        targetFrames = pickAnimFrames('ult');
        if (targetFrames && targetFrames.length > 0) {
          frameIdx = Math.min(targetFrames.length - 1, Math.floor(pounceT * targetFrames.length));
        }
      } else if (unit.isWindingUp && handle.def.stats.attackWindup > 0) {
        const releaseRatio =
          handle.attackAnimKind === 'ult' ? handle.ultReleaseRatio : handle.attackReleaseRatio;
        targetFrames = pickAnimFrames(handle.attackAnimKind);
        if (targetFrames && targetFrames.length > 0) {
          const animT = windupRatioForLight * releaseRatio;
          frameIdx = Math.min(targetFrames.length - 1, Math.floor(animT * targetFrames.length));
        }
      } else if (handle.attackHoldTimer > 0 && handle.attackHoldDuration > 0) {
        const releaseRatio =
          handle.attackAnimKind === 'ult' ? handle.ultReleaseRatio : handle.attackReleaseRatio;
        const releaseT =
          1 - Math.max(0, Math.min(1, handle.attackHoldTimer / handle.attackHoldDuration));
        targetFrames = pickAnimFrames(handle.attackAnimKind);
        if (targetFrames && targetFrames.length > 0) {
          const animT = releaseRatio + releaseT * (1 - releaseRatio);
          frameIdx = Math.min(targetFrames.length - 1, Math.floor(animT * targetFrames.length));
        }
      } else if (unit.animState === 'walk' && !isStatic) {
        targetFrames = pickAnimFrames('walk');
        if (targetFrames && targetFrames.length > 0) {
          frameIdx = Math.floor(handle.walkPhase * targetFrames.length) % targetFrames.length;
        }
      } else {
        targetFrames = pickAnimFrames('idle');
        if (targetFrames && targetFrames.length > 0) {
          frameIdx = Math.floor(handle.idlePhase * targetFrames.length) % targetFrames.length;
        }
      }

      const targetTex = targetFrames?.[frameIdx] ?? null;
      if (targetTex && handle.mainSprite.texture !== targetTex) {
        handle.mainSprite.texture = targetTex;
        handle.mainSprite.scale.set(handle.sheetScale);
      }
      if (targetTex && handle.flashSprite && handle.flashSprite.texture !== targetTex) {
        handle.flashSprite.texture = targetTex;
        handle.flashSprite.scale.set(handle.sheetScale);
      }
    }

    const flipX = isStatic ? 1 : hasSpritesheet ? sheetFlipX : unit.facingLeft ? -1 : 1;

    // Sélection dynamique Face (!facingUp) vs Dos (facingUp) et Pose (Idle / Walk / Attack)
    const useBack = unit.facingUp && handle.backTex !== null;
    const idleTex = useBack ? handle.backTex : handle.frontTex;
    const idleScale = useBack ? handle.backScale : handle.frontScale;
    const walkTex = useBack ? handle.backWalkTex : handle.frontWalkTex;
    const walkScale = useBack ? handle.backWalkScale : handle.frontWalkScale;
    const attackTex = useBack ? handle.backAttackTex : handle.frontAttackTex;
    const attackScale = useBack ? handle.backAttackScale : handle.frontAttackScale;

    const showingAttackFrame =
      !hasSpritesheet &&
      Boolean(attackTex) &&
      !unit.isWindingUp &&
      handle.attackHoldTimer > 0 &&
      (unit.animState !== 'walk' ||
        handle.attackHoldTimer > handle.attackHoldDuration * 0.38);
    const showingWalkFrame =
      !hasSpritesheet &&
      !showingAttackFrame &&
      Boolean(walkTex) &&
      unit.animState === 'walk' &&
      !isStatic &&
      handle.walkPhase < 0.52;
    const hasDirectionalFrames = Boolean(walkTex || attackTex);

    if (handle.mainSprite && (hasSpritesheet || handle.frontTex)) {
      if (!hasSpritesheet && !isFrozen && idleTex) {
        const targetTex = showingAttackFrame
          ? attackTex!
          : showingWalkFrame
            ? walkTex!
            : idleTex;
        const texScale = showingAttackFrame
          ? attackScale
          : showingWalkFrame
            ? walkScale
            : idleScale;

        if (handle.mainSprite.texture !== targetTex) {
          handle.mainSprite.texture = targetTex;
          handle.mainSprite.scale.set(texScale);
        }
        if (handle.flashSprite && handle.flashSprite.texture !== targetTex) {
          handle.flashSprite.texture = targetTex;
          handle.flashSprite.scale.set(texScale);
        }
      }
      handle.mainSprite.tint = isFrozen
        ? 0x94a3b8
        : isUnitPoisoned(unit)
          ? 0x86efac
          : unit.slowTimer > 0
            ? 0x93c5fd
            : 0xffffff;
    }

    if (!isFrozen) {
      for (const ring of handle.arcaneRings) {
        ring.rotation = elapsed * 2.2;
      }
      if (handle.veinsOverlay) {
        handle.veinsOverlay.alpha = 0.6 + 0.4 * Math.sin(elapsed * 5.5);
      }
      if (handle.magicOrb) {
        const orbR = handle.def.stats.hitRadius * handle.def.visuals.scale;
        if (hasSpritesheet && handle.def.id === 'tagi') {
          const ultBoost = unit.ultTagiReady ? 1.28 : 1;
          const orbPulse = (unit.isWindingUp ? 1.42 : 0.92 + 0.1 * Math.sin(elapsed * 6.5)) * ultBoost;
          handle.magicOrb.scale.set(orbPulse);
          handle.magicOrb.position.set(
            orbR * 0.96,
            -orbR * 1.12 + Math.sin(elapsed * 4.5 + unit.x * 0.05) * 2.8
          );
          handle.magicOrb.alpha = unit.ultTagiReady ? 1 : 0.94;
        } else {
          const orbPulse = unit.isWindingUp ? 1.38 : 0.85 + 0.15 * Math.sin(elapsed * 6);
          handle.magicOrb.scale.set(orbPulse);
        }
      }
    } else if (handle.magicOrb) {
      handle.magicOrb.scale.set(1);
    }

    handle.weaponPivot.rotation = unit.attackAngle;

    let offsetX = 0;
    let offsetY = baseY + dropOffsetY;
    let rot = 0;
    let scaleX = flipX * spawnScaleX * (isFlying ? 1 + wingBeat * 0.04 : 1);
    let scaleY = spawnScaleY * (isFlying ? 1 - wingBeat * 0.03 : 1);

    if (handle.def.id === 'samael' && isFlying) {
      const sScale = 1 - samaelElevFactor * 0.38;
      scaleX *= 1 + 0.08 * samaelElevFactor;
      scaleY *= 1 + 0.08 * samaelElevFactor;
      rot += Math.max(-0.11, Math.min(0.11, unit.vx * 0.0022)) * samaelElevFactor;
      handle.hpGroup.y = baseY * 0.88;
      if (handle.shadowSprite) {
        handle.shadowSprite.position.set(5.5 + 9 * samaelElevFactor, 4.5 + 11 * samaelElevFactor);
        handle.shadowSprite.width = handle.shadowBaseW * sScale;
        handle.shadowSprite.height = handle.shadowBaseH * sScale * (1 - samaelElevFactor * 0.14);
        handle.shadowSprite.alpha = handle.shadowBaseAlpha * (1 - samaelElevFactor * 0.48);
      } else if (handle.shadowGfx) {
        handle.shadowGfx.scale.set(sScale, sScale * (1 - samaelElevFactor * 0.14));
        handle.shadowGfx.alpha = 1 - samaelElevFactor * 0.48;
      }
      if (handle.contactAo) {
        handle.contactAo.alpha = 0.68 * (1 - samaelElevFactor * 0.92);
      }
    } else if (handle.def.id === 'samael') {
      handle.hpGroup.y = 0;
      if (handle.shadowSprite) {
        handle.shadowSprite.position.set(5.5, 4.5);
        handle.shadowSprite.width = handle.shadowBaseW;
        handle.shadowSprite.height = handle.shadowBaseH;
        handle.shadowSprite.alpha = handle.shadowBaseAlpha;
      } else if (handle.shadowGfx) {
        handle.shadowGfx.scale.set(1, 1);
        handle.shadowGfx.alpha = 1;
      }
      if (handle.contactAo) {
        handle.contactAo.alpha = 0.68;
      }
    }

    // Aura arcanique de préparation d'attaque
    if (handle.castAuraDrawn) {
      handle.castAura.clear();
      handle.castAuraDrawn = false;
    }
    handle.castAura.visible = false;

    const r = handle.def.stats.hitRadius * handle.def.visuals.scale;
    const cosA = Math.cos(unit.attackAngle);
    const sinA = Math.sin(unit.attackAngle);
    const pulse = handle.attackPulse;

    if (isFrozen) {
      handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
    } else if (showingAttackFrame) {
      const slashT = Math.max(
        0,
        Math.min(1, 1 - handle.attackHoldTimer / Math.max(0.01, handle.attackHoldDuration))
      );
      const snap =
        slashT < 0.28
          ? Math.sin((slashT / 0.28) * (Math.PI * 0.5))
          : Math.cos(((slashT - 0.28) / 0.72) * (Math.PI * 0.5));
      offsetX = cosA * 6.5 * snap;
      offsetY = baseY + dropOffsetY + sinA * 4.5 * snap;
      rot = cosA * 0.065 * snap;
      scaleX *= 1 + 0.055 * snap;
      scaleY *= 1 - 0.03 * snap;
      handle.weaponPivot.position.set(
        cosA * 9 * snap,
        -handle.def.stats.hitRadius * 0.45 + sinA * 9 * snap
      );
    } else if (unit.animState === 'walk' && !isStatic) {
      if (hasSpritesheet) {
        offsetY = baseY + dropOffsetY;
      } else if (hasDirectionalFrames) {
        const sway = Math.sin(handle.walkPhase * Math.PI * 2);
        const lift =
          handle.walkPhase < 0.5 ? Math.sin((handle.walkPhase / 0.5) * Math.PI) * 2.2 : 0;
        offsetY = baseY + dropOffsetY - lift;
        rot = sway * 0.032;
        scaleX *= 1 + Math.abs(sway) * 0.02;
        scaleY *= 1 - Math.abs(sway) * 0.02;
      } else {
        const stride = Math.sin(handle.walkPhase * Math.PI * 2);
        const hop = Math.abs(stride) * (isFlying ? 1.6 : 4.2);
        offsetY = baseY - hop;
        rot = stride * (isFlying ? 0.045 : 0.08);
        scaleX *= 1 + Math.abs(stride) * 0.045;
        scaleY *= 1 - Math.abs(stride) * 0.045;
      }
      handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);

      // Télégraphe de bond prêt sur Yso (accroupissement & anneau ambré ou violet)
      if (unit.defId === 'yso' && unit.pounceReady && unit.pounceTimer <= 0 && unit.targetId !== null) {
        const coilPulse = 0.85 + 0.15 * Math.sin(elapsed * 14);
        const isPanther = unit.skinId === 'yso_shadow_panther';
        scaleX *= 1.07;
        scaleY *= 0.92;
        offsetY += 2;
        handle.castAura.visible = true;
        handle.castAura
          .ellipse(0, 3, r * 1.1 * coilPulse, r * 0.52 * coilPulse)
          .stroke({ color: isPanther ? 0xa855f7 : 0xf59e0b, width: 2.2, alpha: 0.78 });
      }

      // Télégraphe de charge des Bouquetins (montée d'élan 0->3 s puis sprint givré)
      const chargeDef = handle.def.behaviors?.charge;
      if (chargeDef) {
        if (unit.chargeReady) {
          const rushPulse = 0.88 + 0.12 * Math.sin(elapsed * 20);
          scaleX *= 1.08;
          scaleY *= 0.93;
          offsetY -= 1.5;
          handle.castAura.visible = true;
          handle.castAura
            .ellipse(0, 3, r * 1.28 * rushPulse, r * 0.6 * rushPulse)
            .fill({ color: 0x38bdf8, alpha: 0.16 })
            .stroke({ color: 0xe0f2fe, width: 2.6, alpha: 0.92 });
        } else if ((unit.chargeWalkTimer ?? 0) > 0.4) {
          const prog = Math.min(1, (unit.chargeWalkTimer ?? 0) / Math.max(0.1, chargeDef.walkSec));
          handle.castAura.visible = true;
          handle.castAura
            .ellipse(0, 3, r * (0.75 + prog * 0.42), r * (0.36 + prog * 0.2))
            .stroke({ color: 0x93c5fd, width: 1.4 + prog * 1.1, alpha: 0.35 + prog * 0.45 });
        }
      }
    } else if (unit.animState === 'attack') {
      const windupRatio =
        unit.isWindingUp && handle.def.stats.attackWindup > 0
          ? 1 - Math.max(0, Math.min(1, unit.windupTimer / handle.def.stats.attackWindup))
          : 0;

      if (unit.isWindingUp) {
        if (isStatic) {
          handle.castAura.visible = true;
          handle.castAura
            .ellipse(0, 4, r * (1.05 + windupRatio * 0.28), r * 0.54 * (1.05 + windupRatio * 0.28))
            .stroke({ color: 0xf59e0b, width: 2.6, alpha: 0.4 + windupRatio * 0.5 })
            .ellipse(0, 4, r * 0.85, r * 0.42)
            .stroke({ color: 0xfef08a, width: 1.4, alpha: 0.35 + windupRatio * 0.45 });
        } else {
        const auraColor =
          handle.def.id === 'tagi'
            ? 0x0ac8b9
            : handle.def.id === 'drogon'
              ? 0xf97316
              : handle.def.id === 'aleix'
                ? 0x4ade80
                : handle.def.id === 'viktor'
                  ? 0xc084fc
                  : handle.def.id === 'saasha'
                    ? 0x22c55e
                    : handle.def.id === 'antonn'
                      ? 0x38bdf8
                      : handle.def.id === 'al'
                        ? 0xf59e0b
                        : handle.def.id === 'lantoin'
                          ? 0x10b981
                          : handle.def.id === 'elza'
                            ? 0x7dd3fc
                            : handle.def.id === 'yso'
                              ? (unit.skinId === 'yso_shadow_panther' ? 0xa855f7 : 0xf59e0b)
                              : 0xfacc15;
        if (!(hasSpritesheet && handle.def.id === 'tagi')) {
          handle.castAura.visible = true;
          handle.castAura
            .circle(0, -r * 0.55, r * (0.9 + windupRatio * 0.45))
            .stroke({ color: auraColor, width: 2.2, alpha: 0.35 + windupRatio * 0.5 });
        }

        // Télégraphe de tir ultime chargé : halo doux + étoile lumineuse (zéro trait droit)
        if (unit.ultTagiReady || unit.ultAntonnReady || unit.ultSaashaReady) {
          const chargeCol = unit.ultAntonnReady
            ? 0x38bdf8
            : unit.ultSaashaReady
              ? 0x4ade80
              : 0xfacc15;
          const ag = this.ensureAuraGlow(handle, r);
          ag.visible = true;
          ag.tint = chargeCol;
          const gSz = r * (2.2 + windupRatio * 1.4);
          ag.width = gSz;
          ag.height = gSz;
          ag.alpha = 0.24 + windupRatio * 0.28;
        }

        if (hasSpritesheet) {
          // L'animation 3D gère déjà l'armement de l'attaque/ultime
        } else if (attackTex) {
          offsetX = -cosA * 4 * windupRatio;
          offsetY = baseY + dropOffsetY - sinA * 2 * windupRatio;
          rot = -cosA * 0.11 * windupRatio;
          scaleX *= 1 + 0.04 * windupRatio;
          scaleY *= 1 - 0.06 * windupRatio;
        } else if (handle.def.id === 'aleix' || handle.def.id === 'al') {
          offsetY = baseY - windupRatio * (handle.def.id === 'al' ? 8 : 10);
          rot = -cosA * 0.16 * windupRatio;
          scaleX *= 1 + windupRatio * 0.08;
          scaleY *= 1 + windupRatio * 0.12;
        } else if (handle.def.id === 'drogon') {
          offsetX = -cosA * 4 * windupRatio;
          offsetY = baseY - windupRatio * 7;
          rot = -cosA * 0.12 * windupRatio;
          scaleY *= 1 + windupRatio * 0.1;
        } else if (
          handle.def.id === 'tagi' ||
          handle.def.id === 'saasha' ||
          handle.def.id === 'lantoin' ||
          handle.def.id === 'elza'
        ) {
          offsetY = baseY - 2 - windupRatio * 4;
          scaleX *= 1 - windupRatio * 0.04;
          scaleY *= 1 + windupRatio * 0.05;
        } else if (handle.def.id === 'antonn') {
          // Armement en arrière de la lance
          offsetX = -cosA * 6 * windupRatio;
          offsetY = baseY - windupRatio * 6;
          rot = -cosA * 0.18 * windupRatio;
          scaleX *= 1 + windupRatio * 0.05;
          scaleY *= 1 + windupRatio * 0.06;
        } else {
          // Léoy / Viktor : flexion avant l'estoc
          offsetX = -cosA * 4.5 * windupRatio;
          offsetY = baseY - sinA * 2.5 * windupRatio;
          rot = -cosA * 0.16 * windupRatio;
          scaleX *= 1 + windupRatio * 0.05;
          scaleY *= 1 - windupRatio * 0.08;
        }

        handle.weaponPivot.position.set(
          -cosA * 4.5 * windupRatio,
          -handle.def.stats.hitRadius * 0.45 - sinA * 4.5 * windupRatio
        );
        }
      } else if (pulse > 0) {
        if (isStatic) {
          const snap = Math.sin(pulse * Math.PI);
          scaleX *= 1 + 0.024 * snap;
          scaleY *= 1 - 0.015 * snap;
          handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
        } else {
        const snap = Math.sin(pulse * Math.PI);
        if (hasSpritesheet) {
          // L'animation 3D gère déjà la fin du coup sans recul 2D exagéré
        } else if (attackTex) {
          offsetX = -cosA * 4 * windupRatio;
          offsetY = baseY + dropOffsetY - sinA * 2 * windupRatio;
          rot = -cosA * 0.11 * windupRatio;
          scaleX *= 1 + 0.04 * windupRatio;
          scaleY *= 1 - 0.06 * windupRatio;
        } else if (handle.def.id === 'aleix' || handle.def.id === 'al') {
          // Écrasement lourd au sol / coup de poing blindé
          offsetX = cosA * (handle.def.id === 'al' ? 9 : 7) * snap;
          offsetY = baseY + 4 * snap;
          rot = cosA * 0.2 * snap;
          scaleX *= 1 + 0.16 * snap;
          scaleY *= 1 - 0.16 * snap;
        } else if (
          handle.def.id === 'tagi' ||
          handle.def.id === 'drogon' ||
          handle.def.id === 'saasha' ||
          handle.def.id === 'lantoin' ||
          handle.def.id === 'elza'
        ) {
          // Recul du souffle / sort / tir à l'arc
          offsetX = -cosA * 7 * snap;
          offsetY = baseY - sinA * 4 * snap;
          rot = -cosA * 0.14 * snap;
          scaleX *= 1 + 0.08 * snap;
          scaleY *= 0.94;
        } else if (handle.def.id === 'antonn') {
          // Projection vigoureuse de la lance
          offsetX = cosA * 10 * snap;
          offsetY = baseY + sinA * 5 * snap;
          rot = cosA * 0.2 * snap;
          scaleX *= 1 + 0.1 * snap;
          scaleY *= 0.93;
        } else {
          // Coup d'épée / dagues rapide vers l'avant
          const lungeDist = handle.def.id === 'viktor' ? 14 : 11.5;
          offsetX = cosA * lungeDist * snap;
          offsetY = baseY + sinA * lungeDist * snap;
          rot = cosA * 0.22 * snap;
          scaleX *= 1 + 0.1 * snap;
          scaleY *= 0.92;
        }

        handle.weaponPivot.position.set(
          cosA * 9 * snap,
          -handle.def.stats.hitRadius * 0.45 + sinA * 9 * snap
        );
        }
      } else {
        if (!isStatic && hasDirectionalFrames) {
          const breath = Math.sin(elapsed * 3.2 + unit.x * 0.03);
          scaleX *= 1 - breath * 0.008;
          scaleY *= 1 + breath * 0.014;
        }
        handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
      }
    } else {
      if (!isStatic && hasDirectionalFrames) {
        const breath = Math.sin(elapsed * 3.2 + unit.x * 0.03);
        scaleX *= 1 - breath * 0.008;
        scaleY *= 1 + breath * 0.014;
      }
      handle.weaponPivot.position.set(0, -handle.def.stats.hitRadius * 0.45);
    }

    // Secousse et compression à l'impact subi
    if (unit.hitFlash > 0) {
      const hitNorm = Math.min(1, unit.hitFlash / 0.14);
      if (isStatic) {
        offsetX += Math.sin(elapsed * 90 + unit.y) * 1.8 * hitNorm;
      } else {
        offsetX += Math.sin(elapsed * 95 + unit.y) * 2.4 * hitNorm;
        offsetY += Math.cos(elapsed * 85 + unit.x) * 1.4 * hitNorm;
        scaleX *= 1 + 0.07 * hitNorm;
        scaleY *= 1 - 0.07 * hitNorm;
      }
    }

    const leoyPowered = !isFrozen && isUnitLeoyTimeStop(unit);
    if (leoyPowered) {
      scaleX *= 1.12;
      scaleY *= 1.12;
    }

    // Animation de bond + écrasement sismique juste après l'ultime d'AL
    if (!isFrozen && unit.defId === 'al' && unit.ultTimer > 4.55) {
      const slamT = Math.max(0, Math.min(1, (5 - unit.ultTimer) / 0.45));
      const arc = Math.sin(slamT * Math.PI);
      offsetY -= arc * 18;
      scaleX *= 1 + (slamT > 0.7 ? 0.18 * (1 - slamT) * 3 : 0.08 * arc);
      scaleY *= 1 - (slamT > 0.7 ? 0.16 * (1 - slamT) * 3 : 0);
    }

    if (!isFrozen && unit.pounceTimer > 0 && unit.pounceDuration > 0) {
      const t = 1 - unit.pounceTimer / unit.pounceDuration;
      const arc = Math.sin(t * Math.PI);
      offsetY -= arc * 22;
      scaleX *= 1 + 0.12 * arc;
      scaleY *= 1 - 0.06 * arc;
    }

    if (!isFrozen && unit.knockbackTimer > 0) {
      const kbNorm = Math.min(1, unit.knockbackTimer / 0.36);
      const hop = Math.sin(kbNorm * Math.PI);
      offsetY -= hop * 16;
      const lateralRatio = Math.max(-1, Math.min(1, unit.knockbackVx / 160));
      const maxTilt = hasSpritesheet ? 0.12 : 0.2;
      rot += lateralRatio * maxTilt * hop;
    }

    handle.body.x = offsetX;
    handle.body.y = offsetY;
    handle.body.rotation = rot;
    handle.body.scale.set(scaleX, scaleY);

    if (handle.flashSprite) {
      if (unit.hitFlash > 0) {
        handle.flashSprite.visible = true;
        handle.flashSprite.tint = 0xffffff;
        handle.flashSprite.alpha = 0.78;
      } else if (hasSpritesheet && !isFrozen) {
        const isHeroCastingUlt = handle.ultCastTimer > 0;
        const isLeoyUltActive = isUnitLeoyTimeStop(unit);
        const isHeroUltReady =
          (unit.defId === 'tagi' && unit.ultTagiReady) ||
          (unit.defId === 'antonn' && unit.ultAntonnReady) ||
          (unit.defId === 'saasha' && unit.ultSaashaReady);
        const isHighWindup = unit.isWindingUp && windupRatioForLight > 0.45;
        if (isLeoyUltActive || isHeroCastingUlt || isHeroUltReady || isHighWindup) {
          const rimColor =
            isLeoyUltActive
              ? 0x38bdf8
              : handle.def.id === 'antonn'
                ? 0x38bdf8
                : handle.def.id === 'aleix'
                  ? 0x4ade80
                  : handle.def.feedback?.accentColor ?? 0xfacc15;
          const pulseAmt = 0.5 + 0.5 * Math.sin(elapsed * (isLeoyUltActive || isHeroCastingUlt ? 18 : 7));
          handle.flashSprite.visible = true;
          handle.flashSprite.tint = rimColor;
          handle.flashSprite.alpha = isLeoyUltActive
            ? 0.22 + 0.16 * pulseAmt
            : isHeroCastingUlt
              ? 0.24 + 0.16 * pulseAmt
              : isHeroUltReady
                ? 0.14 + 0.12 * pulseAmt
                : 0.12 + (windupRatioForLight - 0.45) * 0.34;
        } else {
          handle.flashSprite.visible = false;
        }
      } else {
        handle.flashSprite.visible = false;
      }
    }
    if (handle.fallbackFlash) {
      handle.fallbackFlash.visible = unit.hitFlash > 0;
    }

    const totalPool = Math.max(unit.maxHp, unit.hp + unit.shieldHp);
    const hpRatio = Math.max(0, Math.min(1, unit.hp / totalPool));
    const shieldRatio =
      unit.shieldHp > 0
        ? Math.max(0, Math.min(1 - hpRatio, unit.shieldHp / totalPool))
        : 0;
    const totalRatio = Math.min(1, hpRatio + shieldRatio);

    if (handle.trailRatio > totalRatio) {
      handle.trailRatio = Math.max(totalRatio, handle.trailRatio - dt * 1.45);
    } else {
      handle.trailRatio = totalRatio;
    }

    const trailDrawW =
      handle.trailRatio > totalRatio
        ? Math.round(handle.hpWidth * handle.trailRatio * 2) * 0.5
        : 0;
    if (trailDrawW !== handle.lastTrailDrawW) {
      handle.lastTrailDrawW = trailDrawW;
      handle.hpTrailFill.clear();
      if (trailDrawW > 0) {
        handle.hpTrailFill
          .roundRect(0, 0, trailDrawW, 4, 1.5)
          .fill({ color: 0xfef08a, alpha: 0.9 });
      }
    }

    const color = unit.team === 0 ? 0x0ac8b9 : 0xf43f5e;
    const hpDrawW =
      hpRatio > 0 ? Math.round(handle.hpWidth * hpRatio * 2) * 0.5 : 0;
    if (hpDrawW !== handle.lastHpDrawW) {
      handle.lastHpDrawW = hpDrawW;
      handle.hpFill.clear();
      if (hpDrawW > 0) {
        handle.hpFill.roundRect(0, 0, hpDrawW, 4, 1.5).fill({ color });
      }
    }

    const shieldKey =
      shieldRatio > 0
        ? `${Math.round(handle.hpWidth * hpRatio * 2)}:${Math.round(handle.hpWidth * shieldRatio * 2)}`
        : '';
    if (shieldKey !== handle.lastShieldKey) {
      handle.lastShieldKey = shieldKey;
      handle.hpShieldFill.clear();
      if (shieldRatio > 0) {
        const sx = handle.hpWidth * hpRatio;
        const sw = handle.hpWidth * shieldRatio;
        handle.hpShieldFill
          .roundRect(sx, 0, sw, 4, 1.5)
          .fill({ color: 0x94a3b8 })
          .rect(sx, 0, sw, 1.5)
          .fill({ color: 0xe2e8f0, alpha: 0.9 });
      }
    }

    if (handle.castAura.visible) {
      handle.castAuraDrawn = true;
    }

    // Rendu des états Ultimes (Tagi, Viktor, Aleix, Drogon, Léoy) et stase temporelle
    if (handle.ultOverlayDrawn) {
      handle.ultOverlay.clear();
      handle.ultOverlayDrawn = false;
    }
    handle.ultOverlay.visible = false;
    if (handle.backOverlayDrawn && handle.backOverlay) {
      handle.backOverlay.clear();
      handle.backOverlay.visible = false;
      handle.backOverlayDrawn = false;
    }
    if (handle.groundGlow) handle.groundGlow.visible = false;
    if (handle.auraGlow) handle.auraGlow.visible = false;
    if (handle.frontAuraGlow) handle.frontAuraGlow.visible = false;
    if (handle.runeRingSprite) handle.runeRingSprite.visible = false;
    if (handle.flareSprite) handle.flareSprite.visible = false;

    const visualH = hasSpritesheet ? handle.targetVisualSize : r * 2.4;
    const bodyCenterY = (isFlying ? -16 : 0) - visualH * 0.45;
    const auraR = hasSpritesheet ? visualH * 0.34 : r;

    if (
      unit.fadeOutDuration !== undefined &&
      unit.fadeOutDuration > 0 &&
      unit.fadeOutTimer !== undefined
    ) {
      const fadeAlpha = Math.max(
        0,
        Math.min(1, unit.fadeOutTimer / unit.fadeOutDuration)
      );
      handle.container.alpha = fadeAlpha;
      handle.isFadingOut = true;
      handle.hpFill.visible = false;
      handle.hpTrailFill.visible = false;
      handle.hpShieldFill.visible = false;
    } else {
      handle.container.alpha = 1;
      handle.isFadingOut = false;
      handle.hpFill.visible = true;
      handle.hpTrailFill.visible = true;
      handle.hpShieldFill.visible = true;
    }

    if (unit.isBoss) {
      if (unit.defId === 'carnivorous_plant') {
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 6.5);
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 6, r * 1.55, r * 0.78)
          .stroke({
            color: 0xa3e635,
            width: 3.4,
            alpha: 0.85 * pulse,
          })
          .ellipse(0, 6, r * 1.32, r * 0.65)
          .stroke({
            color: 0xf43f5e,
            width: 2.2,
            alpha: 0.75 * pulse,
          });
      } else if (unit.defId === 'dwarf_king') {
        const enraged = (unit.bossPhase ?? 1) >= 2;
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * (enraged ? 9.5 : 5.2));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 5, r * (enraged ? 1.62 : 1.45), r * (enraged ? 0.82 : 0.72))
          .stroke({
            color: enraged ? 0xef4444 : 0xf59e0b,
            width: enraged ? 4.0 : 3.2,
            alpha: 0.82 * pulse,
          })
          .circle(0, -r * 0.85, r * (enraged ? 1.4 : 1.28))
          .stroke({
            color: enraged ? 0xf97316 : 0x38bdf8,
            width: enraged ? 2.8 : 2.0,
            alpha: (enraged ? 0.7 : 0.5) * pulse,
          });
        if (enraged) {
          handle.ultOverlay
            .circle(0, -r * 0.85, r * 1.56)
            .stroke({ color: 0xfacc15, width: 1.8, alpha: 0.55 * pulse });
        }
      } else if (unit.defId === 'rockaror') {
        const enraged = (unit.bossPhase ?? 1) >= 2;
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * (enraged ? 9.5 : 4.8));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 6, r * (enraged ? 1.65 : 1.48), r * (enraged ? 0.84 : 0.74))
          .stroke({
            color: enraged ? 0xef4444 : 0x38bdf8,
            width: enraged ? 4.2 : 3.4,
            alpha: 0.85 * pulse,
          })
          .circle(0, -r * 0.85, r * (enraged ? 1.42 : 1.3))
          .stroke({
            color: enraged ? 0xf59e0b : 0xf59e0b,
            width: enraged ? 3.0 : 2.2,
            alpha: (enraged ? 0.75 : 0.52) * pulse,
          });
        if (enraged) {
          handle.ultOverlay
            .circle(0, -r * 0.85, r * 1.58)
            .stroke({ color: 0x38bdf8, width: 2.0, alpha: 0.58 * pulse });
        }
      } else if (unit.defId === 'desert_obelisk') {
        const pulseAmt = 0.75 + 0.25 * Math.sin(elapsed * 4.8);
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 5, r * 1.32, r * 0.66)
          .stroke({ color: 0xf59e0b, width: 3.0, alpha: 0.78 * pulseAmt })
          .ellipse(0, 5, r * 1.12, r * 0.54)
          .stroke({ color: 0xfef08a, width: 1.6, alpha: 0.55 * pulseAmt });
      } else {
        const phaseColor =
          unit.bossPhase === 3
            ? 0xef4444
            : unit.bossPhase === 2
              ? 0xf59e0b
              : 0x22c55e;
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 5.2);
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 5, r * 1.45, r * 0.72)
          .stroke({ color: phaseColor, width: 3.2, alpha: 0.75 * pulse })
          .circle(0, -r * 0.85, r * 1.28)
          .stroke({ color: 0xfacc15, width: 2.0, alpha: 0.45 * pulse });
      }
    }

    if (isStatic && handle.def.behaviors?.beamAttack && !isFrozen) {
      const crystalY = handle.def.behaviors.beamAttack.originOffsetY ?? -r * 2.28;
      if (unit.isWindingUp && handle.def.stats.attackWindup > 0) {
        const windupRatio = 1 - Math.max(0, Math.min(1, unit.windupTimer / handle.def.stats.attackWindup));
        const outerR = 24 - windupRatio * 14;
        const innerR = 6 - windupRatio * 3;
        handle.ultOverlay.visible = true;
        for (let k = 0; k < 6; k++) {
          const a = elapsed * 2.8 + (Math.PI * 2 * k) / 6;
          handle.ultOverlay
            .moveTo(Math.cos(a) * outerR, crystalY + Math.sin(a) * outerR)
            .lineTo(Math.cos(a) * innerR, crystalY + Math.sin(a) * innerR)
            .stroke({
              color: 0xfef08a,
              width: 2.2,
              alpha: 0.45 + windupRatio * 0.5,
              cap: 'round',
            });
        }
        const coreR = 5 + windupRatio * 7;
        handle.ultOverlay
          .poly([0, crystalY - coreR * 1.35, coreR * 0.85, crystalY, 0, crystalY + coreR * 1.35, -coreR * 0.85, crystalY])
          .fill({ color: 0xf59e0b, alpha: 0.45 + windupRatio * 0.45 })
          .stroke({ color: 0xfef08a, width: 2, alpha: 0.85 })
          .circle(0, crystalY, 2.5 + windupRatio * 2.5)
          .fill({ color: 0xffffff, alpha: 0.92 });
      } else if (pulse > 0) {
        const flareR = 12 * pulse;
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .poly([
            0, crystalY - flareR * 1.4,
            flareR * 0.32, crystalY - flareR * 0.32,
            flareR * 1.4, crystalY,
            flareR * 0.32, crystalY + flareR * 0.32,
            0, crystalY + flareR * 1.4,
            -flareR * 0.32, crystalY + flareR * 0.32,
            -flareR * 1.4, crystalY,
            -flareR * 0.32, crystalY - flareR * 0.32,
          ])
          .fill({ color: 0xfef08a, alpha: 0.9 * pulse })
          .circle(0, crystalY, 4 * pulse)
          .fill({ color: 0xffffff, alpha: pulse });
      }
    }

    if (unit.defId === 'oscureov_clone') {
      handle.container.alpha = 0.68;
      if (handle.mainSprite) {
        handle.mainSprite.tint = 0xc084fc;
      }
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, 4, r * 1.05, r * 0.5)
        .stroke({ color: 0xa855f7, width: 1.8, alpha: 0.65 });
    }

    if ((unit.defId === 'viktor' && unit.ultTimer > 0) || (unit.stealthTimer ?? 0) > 0) {
      const stealthed = isUnitStealthed(unit);
      if (stealthed) {
        if (unit.team === 1) {
          handle.container.alpha = 0;
        } else {
          handle.container.alpha = 0.42;
          handle.ultOverlay.visible = true;
          handle.ultOverlay
            .ellipse(0, 4, r * 1.15, r * 0.58)
            .stroke({ color: 0xc084fc, width: 2, alpha: 0.85 });
        }
      } else if (unit.defId === 'viktor' && unit.ultTimer > 0) {
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, -r * 0.85, r * 1.15)
          .stroke({ color: 0xc084fc, width: 2, alpha: 0.65 });
      }
    }

    if (isFrozen) {
      if (handle.container.alpha > 0) {
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, isFlying ? 18 : 4, r * 1.18, r * 0.62)
          .fill({ color: 0x312e81, alpha: 0.16 })
          .stroke({ color: 0x818cf8, width: 1.8, alpha: 0.85 })
          .ellipse(0, isFlying ? 18 : 4, r * 0.92, r * 0.46)
          .stroke({ color: 0xe0e7ff, width: 1, alpha: 0.55 });
      }
      return;
    }

    if (unit.defId === 'tagi' && (unit.ultTagiReady || handle.ultCastTimer > 0)) {
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 8);
      const centerY = -r * 0.95;
      const gg = this.ensureGroundGlow(handle, isFlying);
      gg.visible = true;
      gg.tint = 0xfacc15;
      gg.width = r * 4.4 * pulse;
      gg.height = r * 2.2 * pulse;
      gg.alpha = 0.42;

      const rr = this.ensureRuneRing(handle, isFlying);
      rr.visible = true;
      rr.tint = 0x0ac8b9;
      rr.width = r * 3.1 * pulse;
      rr.height = r * 1.62 * pulse;
      rr.rotation = elapsed * 1.4;
      rr.alpha = 0.72;

      const ag = this.ensureAuraGlow(handle, r);
      ag.visible = true;
      ag.tint = 0xfde047;
      ag.position.set(0, centerY);
      ag.width = r * 3.3 * pulse;
      ag.height = r * 3.3 * pulse;
      ag.alpha = 0.28 + 0.1 * Math.sin(elapsed * 10);

      const flareDist = r * 0.85;
      const fl = this.ensureFlareSprite(handle);
      fl.visible = true;
      fl.tint = 0xfef08a;
      fl.position.set(
        Math.cos(unit.attackAngle) * flareDist,
        centerY + Math.sin(unit.attackAngle) * flareDist * 0.55
      );
      const flareSz = r * (unit.isWindingUp ? 2.1 + windupRatioForLight * 0.9 : 1.75) * pulse;
      fl.width = flareSz;
      fl.height = flareSz;
      fl.rotation = elapsed * 2.6;
      fl.alpha = 0.88;
    } else if (hasSpritesheet && unit.defId === 'tagi' && unit.isWindingUp) {
      const centerY = -r * 0.95;
      const ag = this.ensureAuraGlow(handle, r);
      ag.visible = true;
      ag.tint = 0xfacc15;
      ag.position.set(0, centerY);
      const gSz = r * (1.8 + windupRatioForLight * 1.2);
      ag.width = gSz;
      ag.height = gSz;
      ag.alpha = 0.18 + windupRatioForLight * 0.26;

      const fl = this.ensureFlareSprite(handle);
      fl.visible = true;
      fl.tint = 0xfef08a;
      fl.position.set(
        Math.cos(unit.attackAngle) * r * 0.8,
        centerY + Math.sin(unit.attackAngle) * r * 0.48
      );
      const fSz = r * (0.9 + windupRatioForLight * 1.0);
      fl.width = fSz;
      fl.height = fSz;
      fl.rotation = elapsed * 3.0;
      fl.alpha = 0.45 + windupRatioForLight * 0.45;
    } else if (isUnitShielded(unit) || (hasSpritesheet && unit.defId === 'aleix' && handle.ultCastTimer > 0)) {
      const shielded = isUnitShielded(unit);
      const flicker =
        shielded && unit.ultTimer < 1.5 ? 0.55 + 0.45 * Math.sin(elapsed * 18) : 1;
      const pulse = 0.94 + 0.06 * Math.sin(elapsed * 6);
      const domeR = r * 1.42;
      const domeY = -r * 0.92;

      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = handle.ultCastTimer > 0 ? 0xfacc15 : 0x4ade80;
        gg.width = r * 4.1 * pulse;
        gg.height = r * 2.05 * pulse;
        gg.alpha = (handle.ultCastTimer > 0 ? 0.48 : 0.28) * flicker;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x4ade80;
        ag.position.set(0, domeY);
        ag.width = r * 3.1 * pulse;
        ag.height = r * 3.1 * pulse;
        ag.alpha = (handle.ultCastTimer > 0 ? 0.36 : 0.16) * flicker;

        if (handle.ultCastTimer > 0) {
          const ct = 1 - handle.ultCastTimer / Math.max(0.01, handle.ultCastDuration);
          const flashA = Math.sin(ct * Math.PI);
          const fl = this.ensureFlareSprite(handle);
          fl.visible = true;
          fl.tint = 0xfef08a;
          fl.position.set(0, domeY);
          fl.width = r * (1.8 + 1.8 * flashA);
          fl.height = r * (1.8 + 1.8 * flashA);
          fl.rotation = elapsed * 1.8;
          fl.alpha = 0.8 * flashA;
        }
      }

      if (shielded) {
        const hexPts: number[] = [];
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          hexPts.push(Math.cos(a) * domeR, domeY + Math.sin(a) * domeR);
        }
        handle.ultOverlay.visible = true;
        if (hasSpritesheet) {
          // Dôme hexagonal facetté translucide à reflets or/émeraude (plus organique avec la 3D)
          handle.ultOverlay
            .poly(hexPts)
            .fill({ color: 0x34d399, alpha: 0.11 * flicker })
            .stroke({ color: 0xc8aa6e, width: 2.0, alpha: 0.72 * flicker });
          for (let i = 0; i < 6; i++) {
            const a1 = (Math.PI / 3) * i - Math.PI / 6 + 0.12;
            const a2 = a1 + 0.56;
            handle.ultOverlay
              .arc(0, domeY, domeR * 0.88, a1, a2)
              .stroke({
                color: i % 2 === 0 ? 0xfef08a : 0x6ee7b7,
                width: 1.8,
                alpha: 0.72 * flicker,
                cap: 'round',
              });
          }
        } else {
          handle.ultOverlay
            .poly(hexPts)
            .fill({ color: 0x94a3b8, alpha: 0.2 * flicker })
            .stroke({ color: 0xe2e8f0, width: 2.6, alpha: 0.9 * flicker })
            .circle(0, domeY, domeR * 0.86)
            .stroke({ color: 0xcbd5e1, width: 1.4, alpha: 0.78 * flicker });
        }
      }
    } else if (isUnitDrogonInferno(unit)) {
      const flicker =
        unit.ultTimer < 1.5 ? 0.6 + 0.4 * Math.sin(elapsed * 18) : 1;
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 11);
      if (hasSpritesheet) {
        // Subtle heat reflection anchored on the ground below Drogon
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0xf97316;
        gg.width = auraR * 3.8 * pulse;
        gg.height = auraR * 1.9 * pulse;
        gg.alpha = 0.28 * flicker;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0xef4444;
        rr.width = auraR * 2.8 * pulse;
        rr.height = auraR * 1.4 * pulse;
        rr.rotation = elapsed * 2.4;
        rr.alpha = 0.56 * flicker;

        // Back inferno halo wrapped around Drogon's airborne wings
        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0xef4444;
        ag.position.set(0, -visualH * 0.45);
        ag.width = auraR * 4.2 * pulse;
        ag.height = auraR * 3.8 * pulse;
        ag.alpha = 0.42 * flicker;

        // Front inferno glow directly over Drogon's torso & wings so fire wraps HIM
        const fag = this.ensureFrontAuraGlow(handle);
        fag.visible = true;
        fag.tint = 0xf97316;
        fag.position.set(0, bodyCenterY);
        fag.width = auraR * 3.2 * pulse;
        fag.height = auraR * 2.9 * pulse;
        fag.alpha = 0.30 * flicker;

        // Chest fire flare star centered right on Drogon
        const fl = this.ensureFlareSprite(handle);
        fl.visible = true;
        fl.tint = 0xfef08a;
        fl.position.set(0, bodyCenterY - auraR * 0.08);
        fl.width = auraR * 1.95 * pulse;
        fl.height = auraR * 1.95 * pulse;
        fl.rotation = elapsed * 2.8;
        fl.alpha = 0.72 * flicker;
      } else {
        const ringR = r * (1.55 + 0.14 * Math.sin(elapsed * 11));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, bodyCenterY, ringR)
          .fill({ color: 0xef4444, alpha: 0.14 * flicker })
          .stroke({ color: 0xf97316, width: 2.6, alpha: 0.88 * flicker })
          .circle(0, bodyCenterY, ringR * 0.74)
          .stroke({ color: 0xfef08a, width: 1.6, alpha: 0.8 * flicker });
      }
      // 6 tongues of flame orbiting directly around Drogon's airborne body
      handle.ultOverlay.visible = true;
      const flameR = auraR * (1.28 + 0.14 * Math.sin(elapsed * 11));
      for (let i = 0; i < 6; i++) {
        const a = elapsed * 4.2 + (Math.PI * 2 * i) / 6;
        const fx = Math.cos(a) * flameR;
        const fy = bodyCenterY + Math.sin(a) * (flameR * 0.58);
        handle.ultOverlay
          .poly([fx, fy - 11, fx + 5.5, fy + 2, fx - 5.5, fy + 2])
          .fill({ color: i % 2 === 0 ? 0xf97316 : 0xfacc15, alpha: 0.9 * flicker });
      }
    } else if (isUnitLeoyTimeStop(unit)) {
      const centerY = -r * 0.92;
      const pulse = 0.94 + 0.12 * Math.sin(elapsed * 12);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x0284c7;
        gg.width = r * 4.8 * pulse;
        gg.height = r * 2.4 * pulse;
        gg.alpha = 0.52;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0x7dd3fc;
        rr.width = r * 3.35 * pulse;
        rr.height = r * 1.72 * pulse;
        rr.rotation = elapsed * 2.6;
        rr.alpha = 0.88;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x38bdf8;
        ag.position.set(0, centerY);
        ag.width = r * 3.8 * pulse;
        ag.height = r * 3.8 * pulse;
        ag.alpha = 0.44;

        const fag = this.ensureFrontAuraGlow(handle);
        fag.visible = true;
        fag.tint = 0x7dd3fc;
        fag.position.set(
          Math.cos(unit.attackAngle) * r * 0.55,
          centerY + Math.sin(unit.attackAngle) * r * 0.25
        );
        fag.width = r * 2.5 * pulse;
        fag.height = r * 2.5 * pulse;
        fag.alpha = 0.34;

        const fl = this.ensureFlareSprite(handle);
        fl.visible = true;
        fl.tint = 0xe0f2fe;
        fl.position.set(
          Math.cos(unit.attackAngle) * r * 0.95,
          centerY - r * 0.25 + Math.sin(unit.attackAngle) * r * 0.35
        );
        fl.width = r * 2.45 * pulse;
        fl.height = r * 2.45 * pulse;
        fl.rotation = -elapsed * 4.2;
        fl.alpha = 0.96;
      } else {
        const auraR = r * (1.56 + 0.1 * Math.sin(elapsed * 12));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, auraR)
          .fill({ color: 0x0284c7, alpha: 0.2 })
          .stroke({ color: 0x38bdf8, width: 2.6, alpha: 0.95 })
          .circle(0, centerY, auraR * 0.78)
          .stroke({ color: 0xe0f2fe, width: 1.8, alpha: 0.9 });
      }
      // 3 arcs électriques bleu plasma + 4 éclats orbitaux autour de l'épée surchargée de Léoy
      handle.ultOverlay.visible = true;
      for (let k = 0; k < 3; k++) {
        const baseA = elapsed * 4.8 + (Math.PI * 2 * k) / 3;
        const a2 = baseA + 1.15;
        const rx = r * 1.38;
        const ry = r * 1.02;
        drawElectricArc(
          handle.ultOverlay,
          Math.cos(baseA) * rx,
          centerY + Math.sin(baseA) * ry,
          Math.cos(a2) * rx,
          centerY + Math.sin(a2) * ry,
          5.8,
          elapsed * 22 + k * 5.3,
          k % 2 === 0 ? 0x38bdf8 : 0xe0f2fe,
          2.4,
          0.92
        );
      }
      const orbR = r * (1.46 + 0.1 * Math.sin(elapsed * 12));
      for (let i = 0; i < 4; i++) {
        const a = elapsed * 4.4 + (Math.PI / 2) * i;
        const rx = Math.cos(a) * orbR;
        const ry = centerY + Math.sin(a) * orbR * 0.78;
        handle.ultOverlay
          .poly([rx, ry - 5, rx + 4.2, ry, rx, ry + 5, rx - 4.2, ry])
          .fill({ color: i % 2 === 0 ? 0x38bdf8 : 0xe0f2fe })
          .stroke({ color: 0x0284c7, width: 1 });
      }
    } else if (unit.defId === 'saasha' && unit.ultSaashaReady) {
      const centerY = -r * 0.9;
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 9);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x22c55e;
        gg.width = r * 3.8 * pulse;
        gg.height = r * 1.9 * pulse;
        gg.alpha = 0.36;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x4ade80;
        ag.position.set(0, centerY);
        ag.width = r * 2.8 * pulse;
        ag.height = r * 2.8 * pulse;
        ag.alpha = 0.24;

        const fl = this.ensureFlareSprite(handle);
        fl.visible = true;
        fl.tint = 0xd9f99d;
        fl.position.set(Math.cos(unit.attackAngle) * r * 0.85, centerY);
        fl.width = r * 1.55 * pulse;
        fl.height = r * 1.55 * pulse;
        fl.rotation = elapsed * 3.2;
        fl.alpha = 0.85;
      } else {
        const pulseR = r * (1.35 + 0.14 * Math.sin(elapsed * 9));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: 0x22c55e, alpha: 0.15 })
          .stroke({ color: 0x4ade80, width: 2.3, alpha: 0.92 })
          .circle(0, centerY, pulseR * 0.72)
          .stroke({ color: 0xd9f99d, width: 1.4, alpha: 0.82 });
      }
    } else if (unit.defId === 'antonn' && (unit.ultAntonnReady || handle.ultCastTimer > 0)) {
      const centerY = -r * 0.95;
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 11);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x38bdf8;
        gg.width = r * 4.3 * pulse;
        gg.height = r * 2.15 * pulse;
        gg.alpha = handle.ultCastTimer > 0 ? 0.52 : 0.36;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0x38bdf8;
        rr.width = r * 3.0 * pulse;
        rr.height = r * 1.56 * pulse;
        rr.rotation = -elapsed * 2.2;
        rr.alpha = 0.76;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x38bdf8;
        ag.position.set(0, centerY);
        ag.width = r * 3.2 * pulse;
        ag.height = r * 3.2 * pulse;
        ag.alpha = handle.ultCastTimer > 0 ? 0.38 : 0.24;

        const fl = this.ensureFlareSprite(handle);
        fl.visible = true;
        fl.tint = 0xfef08a;
        fl.position.set(0, centerY - r * 0.55);
        const fSz = r * (handle.ultCastTimer > 0 ? 2.5 : 1.65) * pulse;
        fl.width = fSz;
        fl.height = fSz;
        fl.rotation = elapsed * 3.6;
        fl.alpha = handle.ultCastTimer > 0 ? 0.95 : 0.75;

        // 3 arcs électriques brisés animés autour d'Antonn (remplace le cercle bleu plat)
        handle.ultOverlay.visible = true;
        for (let k = 0; k < 3; k++) {
          const baseA = elapsed * 3.2 + (Math.PI * 2 * k) / 3;
          const a2 = baseA + 1.05;
          const rx = r * 1.26;
          const ry = r * 0.95;
          drawElectricArc(
            handle.ultOverlay,
            Math.cos(baseA) * rx,
            centerY + Math.sin(baseA) * ry,
            Math.cos(a2) * rx,
            centerY + Math.sin(a2) * ry,
            6.5,
            elapsed * 24 + k * 5.3,
            k === 2 ? 0xfacc15 : 0x38bdf8,
            2.6,
            0.9
          );
          drawElectricArc(
            handle.ultOverlay,
            Math.cos(baseA) * rx,
            centerY + Math.sin(baseA) * ry,
            Math.cos(a2) * rx,
            centerY + Math.sin(a2) * ry,
            4.5,
            elapsed * 24 + k * 5.3,
            0xffffff,
            1.1,
            0.95
          );
        }
      } else {
        const pulseR = r * (1.42 + 0.16 * Math.sin(elapsed * 12));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: 0x38bdf8, alpha: 0.16 })
          .stroke({ color: 0x38bdf8, width: 2.4, alpha: 0.92 })
          .circle(0, centerY, pulseR * 0.75)
          .stroke({ color: 0xfacc15, width: 1.6, alpha: 0.85 });
      }
    } else if (hasSpritesheet && unit.defId === 'antonn' && unit.isWindingUp) {
      const centerY = -r * 0.95;
      const ag = this.ensureAuraGlow(handle, r);
      ag.visible = true;
      ag.tint = 0x38bdf8;
      ag.position.set(0, centerY);
      const gSz = r * (1.7 + windupRatioForLight * 1.15);
      ag.width = gSz;
      ag.height = gSz;
      ag.alpha = 0.16 + windupRatioForLight * 0.24;

      const fl = this.ensureFlareSprite(handle);
      fl.visible = true;
      fl.tint = 0xfef08a;
      fl.position.set(
        Math.cos(unit.attackAngle) * r * 0.9,
        centerY + Math.sin(unit.attackAngle) * r * 0.5
      );
      const fSz = r * (0.85 + windupRatioForLight * 1.0);
      fl.width = fSz;
      fl.height = fSz;
      fl.rotation = elapsed * 4.0;
      fl.alpha = 0.4 + windupRatioForLight * 0.5;
    } else if (unit.defId === 'al' && unit.ultTimer > 0) {
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 9);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0xf59e0b;
        gg.width = r * 4.4 * pulse;
        gg.height = r * 2.2 * pulse;
        gg.alpha = 0.4;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0xfacc15;
        rr.width = r * 3.1 * pulse;
        rr.height = r * 1.62 * pulse;
        rr.rotation = elapsed * 1.4;
        rr.alpha = 0.76;
      } else {
        const pulseR = r * (1.35 + 0.12 * Math.sin(elapsed * 9));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .ellipse(0, 4, pulseR, pulseR * 0.56)
          .fill({ color: 0xf59e0b, alpha: 0.16 })
          .stroke({ color: 0xf59e0b, width: 2.5, alpha: 0.92 })
          .ellipse(0, 4, pulseR * 0.78, pulseR * 0.42)
          .stroke({ color: 0xe2e8f0, width: 1.6, alpha: 0.82 });
      }
    } else if (unit.defId === 'lantoin' && unit.ultTimer > 0) {
      const centerY = -r * 0.9;
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 8);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x10b981;
        gg.width = r * 4.1 * pulse;
        gg.height = r * 2.05 * pulse;
        gg.alpha = 0.36;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0x34d399;
        rr.width = r * 2.9 * pulse;
        rr.height = r * 1.5 * pulse;
        rr.rotation = elapsed * 1.8;
        rr.alpha = 0.76;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x34d399;
        ag.position.set(0, centerY);
        ag.width = r * 3.0 * pulse;
        ag.height = r * 3.0 * pulse;
        ag.alpha = 0.24;
      } else {
        const pulseR = r * (1.36 + 0.12 * Math.sin(elapsed * 8));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: 0x10b981, alpha: 0.15 })
          .stroke({ color: 0x34d399, width: 2.3, alpha: 0.9 })
          .circle(0, centerY, pulseR * 0.74)
          .stroke({ color: 0xfef08a, width: 1.5, alpha: 0.82 });
      }
    } else if (unit.defId === 'elza' && unit.ultTimer > 0) {
      const centerY = -r * 0.9;
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 8);
      const isSilver = unit.skinId === 'elza_silver_frost';
      const tint = isSilver ? 0xe2e8f0 : 0x7dd3fc;
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = tint;
        gg.width = r * 4.1 * pulse;
        gg.height = r * 2.05 * pulse;
        gg.alpha = 0.36;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = isSilver ? 0xffffff : 0xbae6fd;
        rr.width = r * 2.9 * pulse;
        rr.height = r * 1.5 * pulse;
        rr.rotation = -elapsed * 1.6;
        rr.alpha = 0.78;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = tint;
        ag.position.set(0, centerY);
        ag.width = r * 3.0 * pulse;
        ag.height = r * 3.0 * pulse;
        ag.alpha = 0.24;
      } else {
        const pulseR = r * (1.36 + 0.12 * Math.sin(elapsed * 8));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: isSilver ? 0xf1f5f9 : 0x7dd3fc, alpha: isSilver ? 0.2 : 0.16 })
          .stroke({ color: isSilver ? 0xe2e8f0 : 0x7dd3fc, width: 2.3, alpha: 0.92 })
          .circle(0, centerY, pulseR * 0.74)
          .stroke({ color: isSilver ? 0xffffff : 0xe0f2fe, width: 1.6, alpha: 0.88 });
      }
    } else if (unit.defId === 'eeve' && unit.ultTimer > 0) {
      const pulse = 0.92 + 0.12 * Math.sin(elapsed * 8);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x38bdf8;
        gg.width = auraR * 3.8 * pulse;
        gg.height = auraR * 1.9 * pulse;
        gg.alpha = 0.28;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x38bdf8;
        ag.position.set(0, -visualH * 0.45);
        ag.width = auraR * 4.1 * pulse;
        ag.height = auraR * 4.1 * pulse;
        ag.alpha = 0.34;

        const fag = this.ensureFrontAuraGlow(handle);
        fag.visible = true;
        fag.tint = 0xe0f2fe;
        fag.position.set(0, bodyCenterY);
        fag.width = auraR * 2.9 * pulse;
        fag.height = auraR * 2.9 * pulse;
        fag.alpha = 0.22;

        const fl = this.ensureFlareSprite(handle);
        fl.visible = true;
        fl.tint = 0xfef08a;
        fl.position.set(0, bodyCenterY - visualH * 0.44);
        fl.width = auraR * 1.85 * pulse;
        fl.height = auraR * 1.85 * pulse;
        fl.rotation = elapsed * 2.2;
        fl.alpha = 0.9;
      } else {
        const pulseR = r * (1.36 + 0.12 * Math.sin(elapsed * 8));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, bodyCenterY, pulseR)
          .fill({ color: 0x38bdf8, alpha: 0.16 })
          .stroke({ color: 0x38bdf8, width: 2.3, alpha: 0.92 })
          .circle(0, bodyCenterY, pulseR * 0.74)
          .stroke({ color: 0xe0f2fe, width: 1.6, alpha: 0.88 });
      }
    } else if (unit.defId === 'yso' && unit.ultYsoActive) {
      const centerY = -r * 0.85;
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 10);
      const isPanther = unit.skinId === 'yso_shadow_panther';
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = isPanther ? 0xa855f7 : 0xf59e0b;
        gg.width = r * 4.0 * pulse;
        gg.height = r * 2.0 * pulse;
        gg.alpha = 0.36;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = isPanther ? 0xe879f9 : 0xfacc15;
        rr.width = r * 2.85 * pulse;
        rr.height = r * 1.48 * pulse;
        rr.rotation = elapsed * 2.4;
        rr.alpha = 0.74;
      } else {
        const pulseR = r * (1.34 + 0.14 * Math.sin(elapsed * 10));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: isPanther ? 0x6b21a8 : 0xf59e0b, alpha: isPanther ? 0.18 : 0.14 })
          .stroke({ color: isPanther ? 0xa855f7 : 0xfacc15, width: 2.4, alpha: 0.9 })
          .circle(0, centerY, pulseR * 0.76)
          .stroke({ color: isPanther ? 0xe879f9 : 0x38bdf8, width: 1.5, alpha: 0.78 });
      }
    } else if (unit.defId === 'batys' && unit.ultTimer > 0) {
      const centerY = -r * 0.85;
      const pulse = 0.92 + 0.14 * Math.sin(elapsed * 14);
      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x38bdf8;
        gg.width = r * 3.8 * pulse;
        gg.height = r * 1.9 * pulse;
        gg.alpha = 0.34;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x38bdf8;
        ag.position.set(0, centerY);
        ag.width = r * 2.8 * pulse;
        ag.height = r * 2.8 * pulse;
        ag.alpha = 0.24;
      } else {
        const pulseR = r * (1.35 + 0.14 * Math.sin(elapsed * 14));
        handle.ultOverlay.visible = true;
        handle.ultOverlay
          .circle(0, centerY, pulseR)
          .fill({ color: 0x38bdf8, alpha: 0.16 })
          .stroke({ color: 0xe2e8f0, width: 2.2, alpha: 0.92 })
          .circle(0, centerY, pulseR * 0.74)
          .stroke({ color: 0x38bdf8, width: 1.5, alpha: 0.85 });
      }
    } else if (unit.defId === 'samael' && (isFlying || unit.ultTimer > 0)) {
      const pulse = 0.94 + 0.08 * Math.sin(elapsed * 8.5);
      const wingSpread = isFlying ? Math.max(0.25, samaelElevFactor) : 0.72;
      const wingFlap = isFrozen ? 0 : Math.sin(elapsed * 5.2 + unit.x * 0.03);
      const elevY = isFlying ? baseY : -14;
      const vortexR = r * 2.0 * pulse;

      // Sculpted dark obsidian wings + sovereign eclipse halo behind Samaël's body
      const backGfx = this.ensureBackOverlay(handle);
      backGfx.visible = true;
      backGfx.position.set(0, elevY);
      drawSamaelDarkWings(backGfx, 0, -visualH * 0.36, wingSpread, wingFlap, elapsed, r);
      handle.backOverlayDrawn = true;

      if (hasSpritesheet) {
        const gg = this.ensureGroundGlow(handle, isFlying);
        gg.visible = true;
        gg.tint = 0x312e81;
        gg.width = r * 5.2 * pulse;
        gg.height = r * 2.5 * pulse;
        gg.alpha = 0.48;

        const rr = this.ensureRuneRing(handle, isFlying);
        rr.visible = true;
        rr.tint = 0x7dd3fc;
        rr.width = r * 3.8 * pulse;
        rr.height = r * 1.9 * pulse;
        rr.rotation = elapsed * 2.1;
        rr.alpha = 0.88;

        const ag = this.ensureAuraGlow(handle, r);
        ag.visible = true;
        ag.tint = 0x4338ca;
        ag.position.set(0, -visualH * 0.48);
        ag.width = r * 4.8 * pulse;
        ag.height = r * 4.8 * pulse;
        ag.alpha = 0.46;

        const fag = this.ensureFrontAuraGlow(handle);
        fag.visible = true;
        fag.tint = 0x60a5fa;
        fag.position.set(0, elevY - visualH * 0.45);
        fag.width = r * 3.2 * pulse;
        fag.height = r * 3.2 * pulse;
        fag.alpha = 0.2;

        if (handle.ultCastTimer > 0) {
          const fl = this.ensureFlareSprite(handle);
          fl.visible = true;
          fl.tint = 0xe0f2fe;
          fl.position.set(0, elevY - visualH * 0.65);
          fl.width = r * 3.4 * pulse;
          fl.height = r * 3.4 * pulse;
          fl.rotation = elapsed * 2.8;
          fl.alpha = 0.92;
        }
      }
      handle.ultOverlay.visible = true;
      if (!hasSpritesheet) {
        handle.ultOverlay
          .ellipse(0, 12, vortexR, vortexR * 0.48)
          .fill({ color: 0x0f172a, alpha: 0.28 })
          .stroke({ color: 0x4338ca, width: 2.4, alpha: 0.9 })
          .ellipse(0, 12, vortexR * 0.68, vortexR * 0.32)
          .stroke({ color: 0xe0f2fe, width: 1.7, alpha: 0.9 });
      }

      // Vertical gravity-tether filaments & rising chevrons bridging ground up to Samaël's elevated feet
      const tetherSpan = Math.max(24, Math.abs(elevY) + 12);
      for (let c = 0; c < 4; c++) {
        const phase = (elapsed * 1.8 + c / 4) % 1;
        const cy = 8 - phase * tetherSpan;
        const cw = 13.5 - phase * 4.5;
        const ca = (1 - phase) * 0.88;
        handle.ultOverlay
          .moveTo(-cw, cy + 4)
          .lineTo(0, cy - 3.5)
          .lineTo(cw, cy + 4)
          .stroke({ color: c === 0 ? 0xe0f2fe : c % 2 === 0 ? 0x60a5fa : 0x818cf8, width: 2.2, alpha: ca, cap: 'round' });
      }
      for (let s = 0; s < 4; s++) {
        const sx = -15 + s * 10;
        const sp = (elapsed * 2.4 + s * 0.27) % 1;
        const syBot = 10 - sp * (tetherSpan * 0.72);
        handle.ultOverlay
          .moveTo(sx, syBot)
          .lineTo(sx, syBot - 14)
          .stroke({ color: s % 2 === 0 ? 0x93c5fd : 0x818cf8, width: 1.6, alpha: (1 - sp) * 0.72, cap: 'round' });
      }

      // 6-stone tilted 3D orbiting asteroid ring & crackling gravity arcs anchored to Samaël's elevated body
      const stoneCount = 6;
      const rx = r * 1.98;
      const ry = r * 0.72;
      const tilt = 0.22;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const stonePts: Array<{ x: number; y: number; depth: number }> = [];
      for (let i = 0; i < stoneCount; i++) {
        const a = elapsed * 2.8 + (Math.PI * 2 * i) / stoneCount;
        const lx = Math.cos(a) * rx;
        const ly = Math.sin(a) * ry;
        const ox = lx * cosT - ly * sinT;
        const oy = elevY - visualH * 0.44 + lx * sinT + ly * cosT;
        const depth = Math.sin(a);
        stonePts.push({ x: ox, y: oy, depth });
        const ss = 4.4 + (depth + 1) * 1.75;
        handle.ultOverlay
          .poly([
            ox,
            oy - ss * 1.1,
            ox + ss * 0.9,
            oy - ss * 0.15,
            ox + ss * 0.45,
            oy + ss * 0.95,
            ox - ss * 0.85,
            oy + ss * 0.4,
          ])
          .fill({ color: depth >= 0 ? 0xf8fafc : 0x475569, alpha: 0.96 })
          .stroke({ color: INK, width: 1.25 })
          .circle(ox - ss * 0.12, oy - ss * 0.1, 1.35)
          .fill({ color: depth >= 0 ? 0x38bdf8 : 0x818cf8, alpha: 0.95 });
      }

      for (let k = 0; k < 3; k++) {
        const aIdx = (k * 2) % stoneCount;
        const bIdx = (aIdx + 1) % stoneCount;
        const pA = stonePts[aIdx]!;
        const pB = stonePts[bIdx]!;
        drawElectricArc(
          handle.ultOverlay,
          pA.x,
          pA.y,
          pB.x,
          pB.y,
          4.4,
          elapsed * 22 + k * 4.1,
          0x6366f1,
          2.1,
          0.78
        );
        drawElectricArc(
          handle.ultOverlay,
          pA.x,
          pA.y,
          pB.x,
          pB.y,
          3.2,
          elapsed * 22 + k * 4.1,
          0xe0f2fe,
          1.0,
          0.94
        );
      }
    }

    // Pierre en formation (passif de Samaël hors combat)
    if (
      unit.defId === 'samael' &&
      (unit.stoneChargeRatio ?? 0) > 0 &&
      handle.container.alpha > 0
    ) {
      const ratio = Math.max(0, Math.min(1, unit.stoneChargeRatio ?? 0));
      const hoverBaseY = isFlying ? baseY : 0;
      const boulderR = 8.5 + ratio * 19.5;
      const tremor = ratio >= 0.82 ? Math.sin(elapsed * 46) * (1.0 + (ratio - 0.82) * 5) : 0;
      const hoverX = tremor;
      const hoverY =
        hoverBaseY - visualH - 16 - ratio * 14 + Math.sin(elapsed * 4.5 + unit.x * 0.05) * 3.2;
      const rot = elapsed * (1.2 + ratio * 1.65);
      handle.ultOverlay.visible = true;

      // Multi-ring indigo-violet + cyan telekinetic gravity corona
      handle.ultOverlay
        .circle(hoverX, hoverY, boulderR * 1.72)
        .fill({ color: 0x312e81, alpha: 0.16 + ratio * 0.2 })
        .circle(hoverX, hoverY, boulderR * 1.38)
        .fill({ color: ratio >= 0.72 ? 0x6366f1 : 0x1e3a8a, alpha: 0.14 + ratio * 0.18 })
        .circle(hoverX, hoverY, boulderR * 1.18)
        .fill({ color: 0x38bdf8, alpha: 0.12 + ratio * 0.16 });

      if (ratio >= 0.35) {
        const ringR = boulderR * 1.5;
        for (let seg = 0; seg < 6; seg++) {
          const sa = elapsed * 2.4 + (Math.PI * 2 * seg) / 6;
          handle.ultOverlay
            .arc(hoverX, hoverY, ringR, sa, sa + 0.62)
            .stroke({ color: ratio >= 0.72 ? 0x818cf8 : 0x60a5fa, width: 1.6 + ratio * 1.1, alpha: 0.72 });
        }
      }
      if (ratio >= 0.72) {
        const outerR = boulderR * 1.74;
        for (let seg = 0; seg < 4; seg++) {
          const sa = -elapsed * 3.1 + (Math.PI * 2 * seg) / 4;
          handle.ultOverlay
            .arc(hoverX, hoverY, outerR, sa, sa + 0.8)
            .stroke({ color: 0xe0f2fe, width: 1.4, alpha: 0.78 });
        }
      }

      // Orbiting satellite shards (back half behind boulder, front half in front)
      const shardCount = ratio >= 0.72 ? 6 : ratio >= 0.45 ? 5 : 3;
      const orbRx = boulderR * 1.56;
      const orbRy = boulderR * 0.58;
      const shardList: Array<{ x: number; y: number; front: boolean; s: number }> = [];
      for (let i = 0; i < shardCount; i++) {
        const a = elapsed * (2.6 + ratio * 1.35) + (Math.PI * 2 * i) / shardCount;
        const depth = Math.sin(a);
        shardList.push({
          x: hoverX + Math.cos(a) * orbRx,
          y: hoverY + depth * orbRy,
          front: depth >= 0,
          s: 3.4 + ratio * 1.8 + (depth + 1) * 0.95,
        });
      }
      const drawShard = (sh: { x: number; y: number; front: boolean; s: number }) => {
        handle.ultOverlay
          .poly([
            sh.x,
            sh.y - sh.s * 1.2,
            sh.x + sh.s * 0.72,
            sh.y,
            sh.x,
            sh.y + sh.s * 1.1,
            sh.x - sh.s * 0.72,
            sh.y,
          ])
          .fill({ color: sh.front ? 0xf8fafc : 0x475569, alpha: sh.front ? 0.98 : 0.85 })
          .stroke({ color: INK, width: 1.15 });
      };

      for (const sh of shardList) {
        if (!sh.front) drawShard(sh);
      }

      // Main sculpted faceted quartz boulder
      drawFacetedQuartzStone(handle.ultOverlay, hoverX, hoverY, boulderR, rot, ratio, elapsed);

      for (const sh of shardList) {
        if (sh.front) drawShard(sh);
      }

      // Crackling electric arcs from orbiting shards & down to Samaël's elevated shoulders
      if (ratio > 0.25) {
        const arcCount = ratio > 0.72 ? 3 : ratio > 0.55 ? 2 : 1;
        for (let k = 0; k < arcCount; k++) {
          const sh = shardList[k % shardList.length]!;
          drawElectricArc(
            handle.ultOverlay,
            sh.x,
            sh.y,
            hoverX,
            hoverY,
            3.8,
            elapsed * 24 + k * 3.7,
            ratio >= 0.72 ? 0x818cf8 : 0x38bdf8,
            1.9,
            0.86
          );
          drawElectricArc(
            handle.ultOverlay,
            sh.x,
            sh.y,
            hoverX,
            hoverY,
            2.5,
            elapsed * 24 + k * 3.7,
            0xe0f2fe,
            0.9,
            0.96
          );
        }
      }
      if (ratio > 0.58) {
        drawElectricArc(
          handle.ultOverlay,
          hoverX - boulderR * 0.35,
          hoverY + boulderR * 0.6,
          -10,
          hoverBaseY - visualH * 0.72,
          4.4,
          elapsed * 26,
          ratio >= 0.72 ? 0x818cf8 : 0x38bdf8,
          2.0,
          0.8
        );
        drawElectricArc(
          handle.ultOverlay,
          hoverX + boulderR * 0.35,
          hoverY + boulderR * 0.6,
          10,
          hoverBaseY - visualH * 0.72,
          4.4,
          elapsed * 26 + 2.4,
          0xe0f2fe,
          1.25,
          0.84
        );
      }

      // Max-charge rotating 4-point molten-cyan/white star glint
      if (ratio >= 0.88) {
        const gx = hoverX - boulderR * 0.4;
        const gy = hoverY - boulderR * 0.4;
        const gr = 9 + Math.sin(elapsed * 18) * 2.8;
        const sRot = elapsed * 3.2;
        const cosG = Math.cos(sRot);
        const sinG = Math.sin(sRot);
        const sp = (lx: number, ly: number): [number, number] => [
          gx + lx * cosG - ly * sinG,
          gy + lx * sinG + ly * cosG,
        ];
        const [a0x, a0y] = sp(0, -gr);
        const [a1x, a1y] = sp(gr * 0.28, -gr * 0.28);
        const [a2x, a2y] = sp(gr, 0);
        const [a3x, a3y] = sp(gr * 0.28, gr * 0.28);
        const [a4x, a4y] = sp(0, gr);
        const [a5x, a5y] = sp(-gr * 0.28, gr * 0.28);
        const [a6x, a6y] = sp(-gr, 0);
        const [a7x, a7y] = sp(-gr * 0.28, -gr * 0.28);
        handle.ultOverlay
          .poly([a0x, a0y, a1x, a1y, a2x, a2y, a3x, a3y, a4x, a4y, a5x, a5y, a6x, a6y, a7x, a7y])
          .fill({ color: 0xe0f2fe, alpha: 0.96 })
          .circle(gx, gy, 2.8)
          .fill({ color: 0xffffff });
      }
    }

    if (
      unit.defId === 'batys' &&
      (unit.nearbyAlliesCount ?? 0) > 0 &&
      handle.container.alpha > 0
    ) {
      const allies = unit.nearbyAlliesCount ?? 0;
      const pulse = 0.94 + 0.06 * Math.sin(elapsed * (6 + Math.min(8, allies * 2)));
      const auraR = r * (1.32 + Math.min(0.28, allies * 0.05)) * pulse;
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, 4, auraR, auraR * 0.56)
        .stroke({
          color: 0x38bdf8,
          width: Math.min(3.0, 1.6 + allies * 0.25),
          alpha: Math.min(0.92, 0.52 + allies * 0.08),
        });
      const pipCount = Math.min(6, allies);
      for (let i = 0; i < pipCount; i++) {
        const a = elapsed * (2.6 + allies * 0.4) + (Math.PI * 2 * i) / pipCount;
        const px = Math.cos(a) * auraR;
        const py = 4 + Math.sin(a) * auraR * 0.56;
        handle.ultOverlay
          .poly([px, py - 3, px + 2.5, py, px, py + 3, px - 2.5, py])
          .fill({ color: 0xe0f2fe, alpha: 0.92 })
          .stroke({ color: 0x0284c7, width: 0.8 });
      }
    }

    // Marque de provocation (ciblant AL de force)
    if (unit.tauntTimer > 0 && handle.container.alpha > 0) {
      const tPulse = 0.9 + 0.1 * Math.sin(elapsed * 14);
      const badgeY = -r * 2.4 - (isFlying ? 28 : 18);
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, isFlying ? 18 : 4, r * 1.18 * tPulse, r * 0.58 * tPulse)
        .stroke({ color: 0xf97316, width: 2.4, alpha: 0.92 });
      // Icône d'alerte (!) au-dessus de la barre de PV
      handle.ultOverlay
        .roundRect(-2.5, badgeY - 11, 5, 8, 1.5)
        .fill({ color: 0xfacc15 })
        .stroke({ color: INK, width: 1.2 })
        .circle(0, badgeY, 2.2)
        .fill({ color: 0xf97316 })
        .stroke({ color: INK, width: 1.1 });
    }

    // Grâce Séraphique (immortalité à 1 PV) & Boost de dégâts d'Eeve
    if (unit.undyingTimer > 0 && handle.container.alpha > 0) {
      const uPulse = 0.94 + 0.08 * Math.sin(elapsed * 12);
      const haloY = bodyCenterY - visualH * 0.5;
      const gg = this.ensureGroundGlow(handle, isFlying);
      gg.visible = true;
      gg.tint = 0x38bdf8;
      gg.width = auraR * 3.9 * uPulse;
      gg.height = auraR * 2.0 * uPulse;
      gg.alpha = 0.36;

      const rr = this.ensureRuneRing(handle, isFlying);
      rr.visible = true;
      rr.tint = 0xfef08a;
      rr.width = auraR * 2.9 * uPulse;
      rr.height = auraR * 1.52 * uPulse;
      rr.rotation = elapsed * 2.1;
      rr.alpha = 0.82;

      const fag = this.ensureFrontAuraGlow(handle);
      fag.visible = true;
      fag.tint = 0x38bdf8;
      fag.position.set(0, bodyCenterY);
      fag.width = auraR * 3.0 * uPulse;
      fag.height = auraR * 3.2 * uPulse;
      fag.alpha = 0.24;

      const fl = this.ensureFlareSprite(handle);
      fl.visible = true;
      fl.tint = 0xfef08a;
      fl.position.set(0, haloY);
      fl.width = auraR * 1.75 * uPulse;
      fl.height = auraR * 1.75 * uPulse;
      fl.rotation = elapsed * 2.4;
      fl.alpha = 0.88;

      // Delicate seraphic halo & luminous wing arcs above the blessed ally
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, haloY, auraR * 0.62, auraR * 0.2)
        .stroke({ color: 0xfef08a, width: 2.2, alpha: 0.96 })
        .arc(0, bodyCenterY, auraR * 1.18, Math.PI * 0.72, Math.PI * 1.28)
        .stroke({ color: 0xe0f2fe, width: 2.4, alpha: 0.85, cap: 'round' })
        .arc(0, bodyCenterY, auraR * 1.18, -Math.PI * 0.28, Math.PI * 0.28)
        .stroke({ color: 0xe0f2fe, width: 2.4, alpha: 0.85, cap: 'round' });
    } else if (unit.damageBuffTimer > 0 && handle.container.alpha > 0) {
      const bPulse = 0.92 + 0.08 * Math.sin(elapsed * 9);
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, isFlying ? 18 : 3, r * 1.24 * bPulse, r * 0.62 * bPulse)
        .stroke({ color: 0x38bdf8, width: 2.0, alpha: 0.86 });
    }

    // Aura de poison continu sur toute unité empoisonnée (visible tant qu'elle n'est pas invisible)
    if (isUnitPoisoned(unit) && handle.container.alpha > 0) {
      const pPulse = 0.88 + 0.12 * Math.sin(elapsed * 8);
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, isFlying ? 18 : 3, r * 1.25 * pPulse, r * 0.65 * pPulse)
        .fill({ color: 0x16a34a, alpha: 0.16 })
        .stroke({ color: 0x4ade80, width: 2, alpha: 0.85 });
      for (let i = 0; i < 3; i++) {
        const bx = Math.sin(elapsed * 4.5 + i * 2.1) * r * 0.7;
        const by = -r * 0.4 - ((elapsed * 18 + i * 7) % (r * 1.4));
        handle.ultOverlay
          .circle(bx, by, 2.4)
          .fill({ color: 0x86efac, alpha: 0.9 })
          .stroke({ color: 0x14532d, width: 0.9 });
      }
    }

    if (unit.slowTimer > 0 && handle.container.alpha > 0) {
      handle.ultOverlay.visible = true;
      handle.ultOverlay
        .ellipse(0, isFlying ? 18 : 4, r * 1.15, r * 0.58)
        .stroke({ color: 0x93c5fd, width: 2, alpha: 0.8 });
    }

    if (handle.ultOverlay.visible) {
      handle.ultOverlayDrawn = true;
    }
  }
}
