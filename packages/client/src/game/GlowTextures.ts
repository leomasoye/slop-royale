import * as PIXI from 'pixi.js';

const TEX_SIZE = 128;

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

function createCanvas(size = TEX_SIZE): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for procedural glow texture');
  }
  return { canvas, ctx };
}

function finalizeTexture(canvas: HTMLCanvasElement): PIXI.Texture {
  const tex = PIXI.Texture.from(canvas);
  tex.source.scaleMode = 'linear';
  return tex;
}

/**
 * Gaussian soft radial glow (white -> transparent).
 * Tint and render with `blendMode = 'add'` for bloom, aura pools, and cast lights.
 * Do NOT call `destroy({ texture: true })` on sprites sharing this texture.
 */
export function getSoftGlowTexture(): PIXI.Texture {
  if (softGlowTex) return softGlowTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(0.48, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.06)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  softGlowTex = finalizeTexture(canvas);
  return softGlowTex;
}

/**
 * 4-point tapered star flare with bright soft core.
 * Ideal for impact peaks, lightning strikes, spell releases, and ultimate activations.
 */
export function getStarFlareTexture(): PIXI.Texture {
  if (starFlareTex) return starFlareTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;

  // Soft core halo
  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.42);
  core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  core.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
  core.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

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

  starFlareTex = finalizeTexture(canvas);
  return starFlareTex;
}

/**
 * Painted rune ring with soft radial gradient and luminous ticks.
 * Replaces flat vector circles in 3D character ultimate auras.
 */
export function getRuneRingTexture(): PIXI.Texture {
  if (runeRingTex) return runeRingTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;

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

  runeRingTex = finalizeTexture(canvas);
  return runeRingTex;
}

/**
 * Soft ground contact shadow (black -> transparent) for 3D sprites and placement preview.
 */
export function getSoftShadowTexture(): PIXI.Texture {
  if (softShadowTex) return softShadowTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.08, half, half, half);
  grad.addColorStop(0.0, 'rgba(15, 9, 5, 0.82)');
  grad.addColorStop(0.45, 'rgba(15, 9, 5, 0.48)');
  grad.addColorStop(0.75, 'rgba(15, 9, 5, 0.16)');
  grad.addColorStop(1.0, 'rgba(15, 9, 5, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  softShadowTex = finalizeTexture(canvas);
  return softShadowTex;
}

/**
 * Organic multi-lobe volumetric fire plume (white-yellow hot core -> vivid orange -> deep red edge).
 * Tint dynamically over lifetime and render with `blendMode = 'add'` for realistic flames & explosions.
 */
export function getFirePlumeTexture(): PIXI.Texture {
  if (firePlumeTex) return firePlumeTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;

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
  ctx.globalCompositeOperation = 'source-over';

  firePlumeTex = finalizeTexture(canvas);
  return firePlumeTex;
}

/**
 * Volumetric multi-lobe smoke puff with warm top-left lighting and cool bottom-right shading.
 */
export function getSmokePuffTexture(): PIXI.Texture {
  if (smokePuffTex) return smokePuffTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;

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

  smokePuffTex = finalizeTexture(canvas);
  return smokePuffTex;
}

/**
 * Luminous shockwave ring with crisp inner edge and soft outer bloom.
 */
export function getShockwaveRingTexture(): PIXI.Texture {
  if (shockwaveRingTex) return shockwaveRingTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;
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

  shockwaveRingTex = finalizeTexture(canvas);
  return shockwaveRingTex;
}

/**
 * Elongated glowing spark/ember streak with soft hot halo.
 */
export function getEmberGlowTexture(): PIXI.Texture {
  if (emberGlowTex) return emberGlowTex;
  const { canvas, ctx } = createCanvas();
  const half = TEX_SIZE / 2;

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

  emberGlowTex = finalizeTexture(canvas);
  return emberGlowTex;
}

/**
 * Soft magical spiral nebula (256x256) with layered curved gradient arms and NO hard vector strokes.
 */
export function getVortexSwirlTexture(): PIXI.Texture {
  if (vortexSwirlTex) return vortexSwirlTex;
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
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
  ctx.globalCompositeOperation = 'source-over';

  vortexSwirlTex = finalizeTexture(canvas);
  return vortexSwirlTex;
}

/**
 * Swirling frost mist & soft snowflake ring (256x256) with NO dashed vector lines.
 */
export function getBlizzardMistTexture(): PIXI.Texture {
  if (blizzardMistTex) return blizzardMistTex;
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const half = size / 2;

  // Layered misty wisps along a soft ring
  for (let i = 0; i < 20; i++) {
    const a = (Math.PI * 2 * i) / 20;
    const dist = half * (0.42 + ((i * 37) % 100) / 100 * 0.36);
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
  ctx.globalCompositeOperation = 'source-over';

  blizzardMistTex = finalizeTexture(canvas);
  return blizzardMistTex;
}
