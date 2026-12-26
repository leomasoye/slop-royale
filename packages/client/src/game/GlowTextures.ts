import * as PIXI from 'pixi.js';

const ATLAS_W = 512;
const ATLAS_H = 640;
const TEX_SIZE = 128;
const LARGE_TEX_SIZE = 256;

let atlasSource: PIXI.TextureSource | null = null;
let softGlowTex: PIXI.Texture | null = null;
let starFlareTex: PIXI.Texture | null = null;
let runeRingTex: PIXI.Texture | null = null;
let softShadowTex: PIXI.Texture | null = null;
let firePlumeTex: PIXI.Texture | null = null;
let smokePuffTex: PIXI.Texture | null = null;
let shockwaveRingTex: PIXI.Texture | null = null;
let emberGlowTex: PIXI.Texture | null = null;
let vortexSwirlTex: PIXI.Texture | null = null;
let blizzardMistTex: PIXI.Texture | null = null;
let lightBeamTex: PIXI.Texture | null = null;
let solarCoreTex: PIXI.Texture | null = null;

function withTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.clip();
  draw(ctx, size);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

function drawSoftGlow(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(0.48, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.06)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

function drawStarFlare(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  // Soft core halo
  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.42);
  core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  core.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
  core.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // 4 major rays + 4 subtle diagonal rays
  const drawRay = (angle: number, length: number, width: number, alpha: number) => {
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.45, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.55, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.quadraticCurveTo(0, -width, length, 0);
    ctx.quadraticCurveTo(0, width, -length, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawRay(0, half * 0.96, 5.5, 0.72);
  drawRay(Math.PI / 2, half * 0.96, 5.5, 0.72);
  drawRay(Math.PI / 4, half * 0.56, 3.0, 0.35);
  drawRay(-Math.PI / 4, half * 0.56, 3.0, 0.35);
}

function drawRuneRing(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  // Soft outer ring bloom
  const ringGrad = ctx.createRadialGradient(half, half, half * 0.58, half, half, half * 0.95);
  ringGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  ringGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.22)');
  ringGrad.addColorStop(0.52, 'rgba(255, 255, 255, 0.92)');
  ringGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.32)');
  ringGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.95, 0, Math.PI * 2);
  ctx.fill();

  // Inner crisp halo
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.64, 0, Math.PI * 2);
  ctx.stroke();

  // Luminous radial rune notches
  ctx.save();
  ctx.translate(half, half);
  const count = 12;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    const isMajor = i % 3 === 0;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = isMajor ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.65)';
    if (isMajor) {
      ctx.beginPath();
      ctx.moveTo(half * 0.89, 0);
      ctx.lineTo(half * 0.78, -3.5);
      ctx.lineTo(half * 0.67, 0);
      ctx.lineTo(half * 0.78, 3.5);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(half * 0.71, -1.2, half * 0.12, 2.4);
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawSoftShadow(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.08, half, half, half);
  grad.addColorStop(0.0, 'rgba(15, 9, 5, 0.82)');
  grad.addColorStop(0.45, 'rgba(15, 9, 5, 0.48)');
  grad.addColorStop(0.75, 'rgba(15, 9, 5, 0.16)');
  grad.addColorStop(1.0, 'rgba(15, 9, 5, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

function drawFirePlume(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  const drawLobe = (cx: number, cy: number, r: number, alpha: number) => {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    grad.addColorStop(0.0, `rgba(255, 255, 240, ${alpha})`);
    grad.addColorStop(0.28, `rgba(255, 224, 120, ${alpha * 0.92})`);
    grad.addColorStop(0.58, `rgba(255, 132, 32, ${alpha * 0.62})`);
    grad.addColorStop(0.84, `rgba(200, 42, 12, ${alpha * 0.22})`);
    grad.addColorStop(1.0, 'rgba(120, 12, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.globalCompositeOperation = 'lighter';
  drawLobe(half, half, half * 0.72, 0.78);
  drawLobe(half - 14, half + 8, half * 0.52, 0.62);
  drawLobe(half + 15, half + 6, half * 0.50, 0.60);
  drawLobe(half - 6, half - 14, half * 0.44, 0.55);
  drawLobe(half + 10, half - 12, half * 0.42, 0.50);
  drawLobe(half, half + 2, half * 0.34, 0.85);
}

function drawSmokePuff(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  const drawCloud = (cx: number, cy: number, r: number, lightAlpha: number) => {
    const grad = ctx.createRadialGradient(
      cx - r * 0.22,
      cy - r * 0.26,
      r * 0.08,
      cx,
      cy,
      r
    );
    grad.addColorStop(0.0, `rgba(235, 228, 220, ${lightAlpha})`);
    grad.addColorStop(0.45, `rgba(170, 162, 154, ${lightAlpha * 0.82})`);
    grad.addColorStop(0.78, `rgba(98, 92, 88, ${lightAlpha * 0.42})`);
    grad.addColorStop(1.0, 'rgba(60, 56, 54, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };

  drawCloud(half - 16, half + 10, half * 0.52, 0.62);
  drawCloud(half + 18, half + 12, half * 0.50, 0.58);
  drawCloud(half + 2, half - 14, half * 0.54, 0.72);
  drawCloud(half - 14, half - 10, half * 0.44, 0.66);
  drawCloud(half, half + 4, half * 0.60, 0.70);
}

function drawShockwaveRing(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.56, half, half, half * 0.98);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(0.56, 'rgba(255, 255, 255, 0.96)');
  grad.addColorStop(0.74, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.98, 0, Math.PI * 2);
  ctx.fill();
}

function drawEmberGlow(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;
  ctx.save();
  ctx.translate(half, half);
  ctx.scale(1.0, 0.42);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, half * 0.92);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.25, 'rgba(255, 232, 150, 0.9)');
  grad.addColorStop(0.6, 'rgba(255, 130, 30, 0.35)');
  grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawVortexSwirl(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  // Soft base ambient pool
  const baseGrad = ctx.createRadialGradient(half, half, half * 0.05, half, half, half * 0.96);
  baseGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
  baseGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.28)');
  baseGrad.addColorStop(0.68, 'rgba(255, 255, 255, 0.10)');
  baseGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // 5 organic blurred spiral arms composed of overlapping soft radial puffs
  ctx.globalCompositeOperation = 'lighter';
  const arms = 5;
  const steps = 18;
  for (let arm = 0; arm < arms; arm++) {
    const startAngle = (Math.PI * 2 * arm) / arms;
    for (let s = 0; s < steps; s++) {
      const t = s / (steps - 1);
      const r = half * (0.14 + t * 0.76);
      const theta = startAngle + t * 2.15;
      const px = half + Math.cos(theta) * r;
      const py = half + Math.sin(theta) * r;
      const puffR = half * (0.075 + Math.sin(t * Math.PI) * 0.12);
      const alpha = (1.0 - t * 0.55) * Math.sin(t * Math.PI) * 0.28;
      if (alpha <= 0.005) continue;
      const g = ctx.createRadialGradient(px, py, 0, px, py, puffR);
      g.addColorStop(0.0, `rgba(255, 255, 255, ${alpha})`);
      g.addColorStop(0.5, `rgba(255, 255, 255, ${alpha * 0.45})`);
      g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, puffR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBlizzardMist(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;

  // Layered misty wisps along a soft ring
  for (let i = 0; i < 20; i++) {
    const a = (Math.PI * 2 * i) / 20;
    const dist = half * (0.42 + (((i * 37) % 100) / 100) * 0.36);
    const px = half + Math.cos(a) * dist;
    const py = half + Math.sin(a) * dist;
    const puffR = half * (0.18 + (i % 3) * 0.07);
    const g = ctx.createRadialGradient(px, py, 0, px, py, puffR);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.24)');
    g.addColorStop(0.55, 'rgba(230, 245, 255, 0.12)');
    g.addColorStop(1.0, 'rgba(200, 230, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, puffR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft sparkling snow motes
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const dist = half * (0.14 + Math.sqrt((i + 1) / 27) * 0.74);
    const px = half + Math.cos(a) * dist;
    const py = half + Math.sin(a) * dist;
    const sr = 2.6 + (i % 4) * 1.4;
    const g = ctx.createRadialGradient(px, py, 0, px, py, sr * 2.0);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.4, 'rgba(220, 245, 255, 0.45)');
    g.addColorStop(1.0, 'rgba(200, 230, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, sr * 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLightBeam(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cy = h * 0.5;
  const headX = w * 0.80;

  ctx.globalCompositeOperation = 'lighter';

  // Soft outer tapered comet tail + optical head bloom (oriented along +X)
  const drawLayer = (tailStart: number, headR: number, alpha: number) => {
    ctx.save();
    const grad = ctx.createLinearGradient(tailStart, cy, headX + headR, cy);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.32, `rgba(255, 255, 255, ${alpha * 0.16})`);
    grad.addColorStop(0.68, `rgba(255, 255, 255, ${alpha * 0.58})`);
    grad.addColorStop(0.86, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(tailStart, cy);
    ctx.quadraticCurveTo(headX - headR * 1.4, cy - headR * 0.92, headX, cy - headR * 0.72);
    ctx.quadraticCurveTo(headX + headR * 1.05, cy, headX, cy + headR * 0.72);
    ctx.quadraticCurveTo(headX - headR * 1.4, cy + headR * 0.92, tailStart, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawLayer(w * 0.02, h * 0.44, 0.62);
  drawLayer(w * 0.18, h * 0.24, 0.88);
  drawLayer(w * 0.36, h * 0.12, 1.0);

  // Soft optical flare centered at headX
  const headGlow = ctx.createRadialGradient(headX, cy, 0, headX, cy, h * 0.46);
  headGlow.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  headGlow.addColorStop(0.24, 'rgba(255, 255, 255, 0.82)');
  headGlow.addColorStop(0.55, 'rgba(255, 255, 255, 0.24)');
  headGlow.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = headGlow;
  ctx.beginPath();
  ctx.arc(headX, cy, h * 0.46, 0, Math.PI * 2);
  ctx.fill();
}

function drawSolarCore(ctx: CanvasRenderingContext2D, size: number): void {
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.86)');
  grad.addColorStop(0.58, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(0.80, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

/**
 * Generates all 12 procedural VFX textures inside a single 512x640 atlas
 * so PixiJS uses 1 TextureSource and batches additive/normal sprites efficiently.
 * Layout:
 *   Row 0 (y=0,   h=256): vortexSwirl (0,0), blizzardMist (256,0)
 *   Row 1 (y=256, h=128): softGlow (0), starFlare (128), runeRing (256), softShadow (384)
 *   Row 2 (y=384, h=128): firePlume (0), smokePuff (128), shockwaveRing (256), emberGlow (384)
 *   Row 3 (y=512, h=128): lightBeam (0,512, 256x128), solarCore (256,512, 128x128)
 */
function ensureAtlas(): PIXI.TextureSource {
  if (atlasSource) return atlasSource;

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for procedural glow texture atlas');
  }

  withTile(ctx, 0, 0, LARGE_TEX_SIZE, drawVortexSwirl);
  withTile(ctx, 256, 0, LARGE_TEX_SIZE, drawBlizzardMist);

  withTile(ctx, 0, 256, TEX_SIZE, drawSoftGlow);
  withTile(ctx, 128, 256, TEX_SIZE, drawStarFlare);
  withTile(ctx, 256, 256, TEX_SIZE, drawRuneRing);
  withTile(ctx, 384, 256, TEX_SIZE, drawSoftShadow);

  withTile(ctx, 0, 384, TEX_SIZE, drawFirePlume);
  withTile(ctx, 128, 384, TEX_SIZE, drawSmokePuff);
  withTile(ctx, 256, 384, TEX_SIZE, drawShockwaveRing);
  withTile(ctx, 384, 384, TEX_SIZE, drawEmberGlow);

  ctx.save();
  ctx.translate(0, 512);
  ctx.beginPath();
  ctx.rect(0, 0, LARGE_TEX_SIZE, TEX_SIZE);
  ctx.clip();
  drawLightBeam(ctx, LARGE_TEX_SIZE, TEX_SIZE);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
  withTile(ctx, 256, 512, TEX_SIZE, drawSolarCore);

  const source = new PIXI.ImageSource({ resource: canvas });
  source.scaleMode = 'linear';
  atlasSource = source;

  vortexSwirlTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(0, 0, LARGE_TEX_SIZE, LARGE_TEX_SIZE) });
  blizzardMistTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(256, 0, LARGE_TEX_SIZE, LARGE_TEX_SIZE) });

  softGlowTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(0, 256, TEX_SIZE, TEX_SIZE) });
  starFlareTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(128, 256, TEX_SIZE, TEX_SIZE) });
  runeRingTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(256, 256, TEX_SIZE, TEX_SIZE) });
  softShadowTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(384, 256, TEX_SIZE, TEX_SIZE) });

  firePlumeTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(0, 384, TEX_SIZE, TEX_SIZE) });
  smokePuffTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(128, 384, TEX_SIZE, TEX_SIZE) });
  shockwaveRingTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(256, 384, TEX_SIZE, TEX_SIZE) });
  emberGlowTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(384, 384, TEX_SIZE, TEX_SIZE) });

  lightBeamTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(0, 512, LARGE_TEX_SIZE, TEX_SIZE) });
  solarCoreTex = new PIXI.Texture({ source, frame: new PIXI.Rectangle(256, 512, TEX_SIZE, TEX_SIZE) });

  return source;
}

/** Pre-generates the single VFX texture atlas during preload to prevent first-hit stutters. */
export function warmGlowTextures(): void {
  ensureAtlas();
}

/** Gaussian soft radial glow (white -> transparent). Do NOT destroy shared atlas textures. */
export function getSoftGlowTexture(): PIXI.Texture {
  if (!softGlowTex) ensureAtlas();
  return softGlowTex!;
}

/** 4-point tapered star flare with bright soft core. */
export function getStarFlareTexture(): PIXI.Texture {
  if (!starFlareTex) ensureAtlas();
  return starFlareTex!;
}

/** Painted rune ring with soft radial gradient and luminous ticks. */
export function getRuneRingTexture(): PIXI.Texture {
  if (!runeRingTex) ensureAtlas();
  return runeRingTex!;
}

/** Soft ground contact shadow (black -> transparent) for sprites and placement preview. */
export function getSoftShadowTexture(): PIXI.Texture {
  if (!softShadowTex) ensureAtlas();
  return softShadowTex!;
}

/** Organic multi-lobe volumetric fire plume. */
export function getFirePlumeTexture(): PIXI.Texture {
  if (!firePlumeTex) ensureAtlas();
  return firePlumeTex!;
}

/** Volumetric multi-lobe smoke puff. */
export function getSmokePuffTexture(): PIXI.Texture {
  if (!smokePuffTex) ensureAtlas();
  return smokePuffTex!;
}

/** Luminous shockwave ring. */
export function getShockwaveRingTexture(): PIXI.Texture {
  if (!shockwaveRingTex) ensureAtlas();
  return shockwaveRingTex!;
}

/** Elongated glowing spark/ember streak. */
export function getEmberGlowTexture(): PIXI.Texture {
  if (!emberGlowTex) ensureAtlas();
  return emberGlowTex!;
}

/** Soft magical spiral nebula (256x256). */
export function getVortexSwirlTexture(): PIXI.Texture {
  if (!vortexSwirlTex) ensureAtlas();
  return vortexSwirlTex!;
}

/** Swirling frost mist & soft snowflake ring (256x256). */
export function getBlizzardMistTexture(): PIXI.Texture {
  if (!blizzardMistTex) ensureAtlas();
  return blizzardMistTex!;
}

/** Tapered optical light comet beam oriented along +X (256x128, head around x=0.80). */
export function getLightBeamTexture(): PIXI.Texture {
  if (!lightBeamTex) ensureAtlas();
  return lightBeamTex!;
}

/** Saturated incandescent solar core with smooth exponential halo falloff (128x128). */
export function getSolarCoreTexture(): PIXI.Texture {
  if (!solarCoreTex) ensureAtlas();
  return solarCoreTex!;
}
