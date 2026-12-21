import * as PIXI from 'pixi.js';

const TEX_SIZE = 128;

let softGlowTex: PIXI.Texture | null = null;
let starFlareTex: PIXI.Texture | null = null;
let runeRingTex: PIXI.Texture | null = null;
let softShadowTex: PIXI.Texture | null = null;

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
