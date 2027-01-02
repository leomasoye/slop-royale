import * as PIXI from 'pixi.js';
import {
  getCharacterDef,
  getSkinDef,
  type FxEvent,
  type GameState,
  type GroundDecalKind,
  type ParticleMotif,
  type TeamId,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import {
  getEmberGlowTexture,
  getFirePlumeTexture,
  getLightBeamTexture,
  getRuneRingTexture,
  getShockwaveRingTexture,
  getSmokePuffTexture,
  getSoftGlowTexture,
  getSolarCoreTexture,
  getStarFlareTexture,
} from './GlowTextures';

const INK = 0x1a0f07;
const BOULDER_PTS_SCRATCH: number[] = new Array(18);
const BOULDER_JAG = [1.0, 0.86, 1.06, 0.82, 0.96, 0.8, 1.04, 0.84, 0.92] as const;
const STAR_PTS_SCRATCH: number[] = new Array(16);
const MAX_METEOR_SEQUENCES = 6;
const MAX_TECTONIC_CRACKS = 12;
const BASE_MAX_DECALS = 16;
const BASE_MAX_GLOW_FLASHES = 36;
const BASE_MAX_BURSTS = 64;
const BASE_MAX_SMOKES = 48;
const BASE_MAX_PARTICLES = 140;
const BASE_MAX_SHOCKWAVES = 28;
const BASE_MAX_FLOATING_NUMBERS = 18;
const MAX_NON_HEAVY_NUMBERS_PER_TICK = 4;
const MAX_SPRITE_POOL = 96;
const MAX_TEXT_POOL = 24;
const DAMAGE_BITMAP_FONT = 'SlopCombatDigits';

let damageFontInstalled = false;

function ensureDamageBitmapFont(): void {
  if (damageFontInstalled) return;
  damageFontInstalled = true;
  try {
    PIXI.BitmapFont.install({
      name: DAMAGE_BITMAP_FONT,
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: 26,
        fontWeight: '900',
        fill: 0xffffff,
        stroke: { color: 0x091428, width: 5.5 },
      },
      chars: '0123456789+- !•',
      resolution: 2,
      padding: 6,
      textureStyle: {
        scaleMode: 'linear',
      },
    });
  } catch {
    damageFontInstalled = false;
  }
}

function lerpRgb(c1: number, c2: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  return (
    (Math.round(r1 + (r2 - r1) * k) << 16) |
    (Math.round(g1 + (g2 - g1) * k) << 8) |
    Math.round(b1 + (b2 - b1) * k)
  );
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

interface Particle {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  age: number;
  ttl: number;
  spin: number;
}

interface Shockwave {
  gfx: PIXI.Graphics | null;
  sprite: PIXI.Sprite | null;
  x: number;
  y: number;
  maxRadius: number;
  color: number;
  age: number;
  ttl: number;
}

interface SlashEffect {
  gfx: PIXI.Graphics;
  age: number;
  ttl: number;
}

interface FloatingNumber {
  text: PIXI.BitmapText;
  baseScale: number;
  vx: number;
  vy: number;
  age: number;
  ttl: number;
}

interface DebrisPiece {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  gravity: number;
  groundY: number;
  bounced: boolean;
  age: number;
  ttl: number;
  spin: number;
}

interface FireBurst {
  sprite: PIXI.Sprite | null;
  gfx: PIXI.Graphics | null;
  vx: number;
  vy: number;
  baseSize: number;
  startScale: number;
  endScale: number;
  spin: number;
  hotColor: number;
  midColor: number;
  coolColor: number;
  age: number;
  ttl: number;
}

interface SmokePuff {
  sprite: PIXI.Sprite;
  vx: number;
  vy: number;
  baseSize: number;
  startScale: number;
  endScale: number;
  spin: number;
  maxAlpha: number;
  age: number;
  ttl: number;
}

interface LightningBolt {
  gfx: PIXI.Graphics;
  age: number;
  ttl: number;
}

interface GroundDecal {
  gfx: PIXI.Graphics;
  age: number;
  ttl: number;
  maxAlpha: number;
}

interface ImpactLines {
  gfx: PIXI.Graphics;
  age: number;
  ttl: number;
}

interface DefensiveBeam {
  gfx: PIXI.Graphics;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  accent: number;
  secondary: number;
  seed: number;
  age: number;
  ttl: number;
}

interface GlowFlash {
  sprite: PIXI.Sprite;
  startSize: number;
  endSize: number;
  maxAlpha: number;
  spin: number;
  age: number;
  ttl: number;
}

interface MeteorSequence {
  gfx: PIXI.Graphics;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  team: TeamId;
  age: number;
  plungeDuration: number;
  ttl: number;
  impactTriggered: boolean;
  seed: number;
  spikes: Array<{ angle: number; dist: number; h: number; w: number; shade: number }>;
}

interface TectonicCrack {
  gfx: PIXI.Graphics;
  age: number;
  ttl: number;
  branches: number[][];
}

interface LightProjectileVisual {
  isUlt: boolean;
  halo: PIXI.Sprite;
  secondaryHalo: PIXI.Sprite | null;
  beamOuter: PIXI.Sprite;
  beamCore: PIXI.Sprite;
  corona: PIXI.Sprite | null;
  core: PIXI.Sprite;
  flare: PIXI.Sprite;
}

export interface VfxUpdateResult {
  shakeX: number;
  shakeY: number;
  zoomPunch: number;
  hitstopSec: number;
  skyFlashAlpha: number;
}

export class VfxLayer {
  readonly container = new PIXI.Container();
  readonly decalsContainer = new PIXI.Container();

  private tauntTethersGfx = new PIXI.Graphics();
  private projectilesGfx = new PIXI.Graphics();
  private readonly groundTelegraphGfx = new PIXI.Graphics();
  private normalEffectsLayer = new PIXI.Container();
  private additiveEffectsLayer = new PIXI.Container();
  private floatingTextLayer = new PIXI.Container();

  private normalSpritePool: PIXI.Sprite[] = [];
  private additiveSpritePool: PIXI.Sprite[] = [];
  private floatingTextPool: PIXI.BitmapText[] = [];
  private nonHeavyNumbersThisTick = 0;
  private tauntTethersDrawn = false;
  private projectilesDrawn = false;
  private groundTelegraphsDrawn = false;

  private readonly maxDecals: number;
  private readonly maxGlowFlashes: number;
  private readonly maxBursts: number;
  private readonly maxSmokes: number;
  private readonly maxParticles: number;
  private readonly maxShockwaves: number;
  private readonly maxFloatingNumbers: number;

  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private slashes: SlashEffect[] = [];
  private floatingNumbers: FloatingNumber[] = [];
  private debris: DebrisPiece[] = [];
  private bursts: FireBurst[] = [];
  private smokes: SmokePuff[] = [];
  private lightningBolts: LightningBolt[] = [];
  private decals: GroundDecal[] = [];
  private impactLines: ImpactLines[] = [];
  private beams: DefensiveBeam[] = [];
  private glowFlashes: GlowFlash[] = [];
  private meteorSequences: MeteorSequence[] = [];
  private tectonicCracks: TectonicCrack[] = [];
  private boulderOrigins = new Map<string, { startX: number; startY: number; totalDist: number }>();
  private lightProjectiles = new Map<string, LightProjectileVisual>();

  private lastFxId = 0;
  private shakeIntensity = 0;
  private kickX = 0;
  private kickY = 0;
  private zoomPunch = 0;
  private pendingHitstop = 0;
  private skyFlashAlpha = 0;
  private trailCooldown = 0;

  constructor(budgetScale = 1) {
    const s = Math.max(0.4, Math.min(1, budgetScale));
    this.maxDecals = Math.max(6, Math.round(BASE_MAX_DECALS * s));
    this.maxGlowFlashes = Math.max(14, Math.round(BASE_MAX_GLOW_FLASHES * s));
    this.maxBursts = Math.max(24, Math.round(BASE_MAX_BURSTS * s));
    this.maxSmokes = Math.max(18, Math.round(BASE_MAX_SMOKES * s));
    this.maxParticles = Math.max(52, Math.round(BASE_MAX_PARTICLES * s));
    this.maxShockwaves = Math.max(12, Math.round(BASE_MAX_SHOCKWAVES * s));
    this.maxFloatingNumbers = Math.max(10, Math.round(BASE_MAX_FLOATING_NUMBERS * s));
    this.decalsContainer.addChild(this.groundTelegraphGfx);
    this.container.addChild(
      this.tauntTethersGfx,
      this.projectilesGfx,
      this.normalEffectsLayer,
      this.additiveEffectsLayer,
      this.floatingTextLayer
    );
  }

  private acquireFloatingText(content: string, fontSize: number, tint: number): PIXI.BitmapText {
    ensureDamageBitmapFont();
    let bt = this.floatingTextPool.pop();
    if (!bt) {
      bt = new PIXI.BitmapText({
        text: content,
        style: {
          fontFamily: DAMAGE_BITMAP_FONT,
          fontSize,
        },
      });
    } else {
      bt.text = content;
      bt.style.fontSize = fontSize;
    }
    bt.anchor.set(0.5);
    bt.tint = tint;
    bt.alpha = 1;
    bt.visible = true;
    this.floatingTextLayer.addChild(bt);
    return bt;
  }

  private releaseFloatingText(bt: PIXI.BitmapText): void {
    bt.removeFromParent();
    bt.visible = false;
    if (this.floatingTextPool.length < MAX_TEXT_POOL) {
      this.floatingTextPool.push(bt);
    } else {
      bt.destroy();
    }
  }

  private acquireSprite(texture: PIXI.Texture, additive: boolean): PIXI.Sprite {
    const pool = additive ? this.additiveSpritePool : this.normalSpritePool;
    const sp = pool.pop() ?? new PIXI.Sprite(texture);
    sp.texture = texture;
    sp.anchor.set(0.5);
    sp.scale.set(1);
    sp.rotation = 0;
    sp.alpha = 1;
    sp.tint = 0xffffff;
    sp.visible = true;
    sp.blendMode = additive ? 'add' : 'normal';
    (additive ? this.additiveEffectsLayer : this.normalEffectsLayer).addChild(sp);
    return sp;
  }

  private releaseSprite(sprite: PIXI.Sprite, additive: boolean): void {
    sprite.removeFromParent();
    sprite.visible = false;
    const pool = additive ? this.additiveSpritePool : this.normalSpritePool;
    if (pool.length < MAX_SPRITE_POOL) {
      pool.push(sprite);
    } else {
      sprite.destroy();
    }
  }

  reset(): void {
    this.lastFxId = 0;
    this.shakeIntensity = 0;
    this.kickX = 0;
    this.kickY = 0;
    this.zoomPunch = 0;
    this.pendingHitstop = 0;
    this.skyFlashAlpha = 0;
    this.trailCooldown = 0;
    this.tauntTethersGfx.clear();
    this.projectilesGfx.clear();
    this.groundTelegraphGfx.clear();
    this.tauntTethersDrawn = false;
    this.projectilesDrawn = false;
    this.groundTelegraphsDrawn = false;

    for (const p of this.particles) p.gfx.destroy();
    for (const s of this.shockwaves) {
      s.gfx?.destroy();
      if (s.sprite) this.releaseSprite(s.sprite, true);
    }
    for (const sl of this.slashes) sl.gfx.destroy();
    for (const f of this.floatingNumbers) this.releaseFloatingText(f.text);
    for (const d of this.debris) d.gfx.destroy();
    for (const b of this.bursts) {
      if (b.sprite) this.releaseSprite(b.sprite, true);
      b.gfx?.destroy();
    }
    for (const sm of this.smokes) this.releaseSprite(sm.sprite, false);
    for (const lb of this.lightningBolts) lb.gfx.destroy();
    for (const dc of this.decals) dc.gfx.destroy();
    for (const il of this.impactLines) il.gfx.destroy();
    for (const b of this.beams) b.gfx.destroy();
    for (const gf of this.glowFlashes) this.releaseSprite(gf.sprite, true);
    for (const ms of this.meteorSequences) ms.gfx.destroy();
    for (const tc of this.tectonicCracks) tc.gfx.destroy();
    for (const lp of this.lightProjectiles.values()) this.releaseLightProjectile(lp);

    this.particles = [];
    this.shockwaves = [];
    this.slashes = [];
    this.floatingNumbers = [];
    this.debris = [];
    this.bursts = [];
    this.smokes = [];
    this.lightningBolts = [];
    this.decals = [];
    this.impactLines = [];
    this.beams = [];
    this.glowFlashes = [];
    this.meteorSequences = [];
    this.tectonicCracks = [];
    this.boulderOrigins.clear();
    this.lightProjectiles.clear();
  }

  private acquireLightProjectile(isUlt: boolean): LightProjectileVisual {
    const halo = this.acquireSprite(getSoftGlowTexture(), true);
    const secondaryHalo = isUlt ? this.acquireSprite(getSoftGlowTexture(), true) : null;
    const beamOuter = this.acquireSprite(getLightBeamTexture(), true);
    const beamCore = this.acquireSprite(getLightBeamTexture(), true);
    beamOuter.anchor.set(0.80, 0.5);
    beamCore.anchor.set(0.80, 0.5);
    const corona = isUlt ? this.acquireSprite(getRuneRingTexture(), true) : null;
    const core = this.acquireSprite(getSolarCoreTexture(), true);
    const flare = this.acquireSprite(getStarFlareTexture(), true);
    return {
      isUlt,
      halo,
      secondaryHalo,
      beamOuter,
      beamCore,
      corona,
      core,
      flare,
    };
  }

  private releaseLightProjectile(vis: LightProjectileVisual): void {
    this.releaseSprite(vis.halo, true);
    if (vis.secondaryHalo) this.releaseSprite(vis.secondaryHalo, true);
    this.releaseSprite(vis.beamOuter, true);
    this.releaseSprite(vis.beamCore, true);
    if (vis.corona) this.releaseSprite(vis.corona, true);
    this.releaseSprite(vis.core, true);
    this.releaseSprite(vis.flare, true);
  }

  private updateLightProjectile(
    projId: string,
    x: number,
    y: number,
    angle: number,
    elapsed: number,
    isUlt: boolean
  ): void {
    let vis = this.lightProjectiles.get(projId);
    if (vis && vis.isUlt !== isUlt) {
      this.releaseLightProjectile(vis);
      vis = undefined;
    }
    if (!vis) {
      vis = this.acquireLightProjectile(isUlt);
      this.lightProjectiles.set(projId, vis);
    }

    const pulse = 1 + (isUlt ? 0.08 : 0.1) * Math.sin(elapsed * (isUlt ? 22 : 26));

    if (isUlt) {
      vis.halo.position.set(x, y);
      vis.halo.tint = 0xf59e0b;
      vis.halo.width = 112 * pulse;
      vis.halo.height = 112 * pulse;
      vis.halo.alpha = 0.62;

      if (vis.secondaryHalo) {
        vis.secondaryHalo.position.set(x, y);
        vis.secondaryHalo.tint = 0x38bdf8;
        vis.secondaryHalo.width = 82 * pulse;
        vis.secondaryHalo.height = 82 * pulse;
        vis.secondaryHalo.alpha = 0.28;
      }

      vis.beamOuter.position.set(x, y);
      vis.beamOuter.rotation = angle;
      vis.beamOuter.tint = 0xfacc15;
      vis.beamOuter.width = 116;
      vis.beamOuter.height = 46;
      vis.beamOuter.alpha = 0.78;

      vis.beamCore.position.set(x, y);
      vis.beamCore.rotation = angle;
      vis.beamCore.tint = 0xfffbeb;
      vis.beamCore.width = 84;
      vis.beamCore.height = 20;
      vis.beamCore.alpha = 0.95;

      if (vis.corona) {
        vis.corona.position.set(x, y);
        vis.corona.tint = 0xfef08a;
        vis.corona.width = 54 * pulse;
        vis.corona.height = 54 * pulse;
        vis.corona.rotation = elapsed * 4.5;
        vis.corona.alpha = 0.68;
      }

      vis.core.position.set(x, y);
      vis.core.tint = 0xffffff;
      vis.core.width = 44 * pulse;
      vis.core.height = 44 * pulse;
      vis.core.alpha = 1.0;

      vis.flare.position.set(x, y);
      vis.flare.tint = 0xfef9c3;
      vis.flare.width = 76 * pulse;
      vis.flare.height = 76 * pulse;
      vis.flare.rotation = -elapsed * 3.4;
      vis.flare.alpha = 0.96;
    } else {
      vis.halo.position.set(x, y);
      vis.halo.tint = 0xf59e0b;
      vis.halo.width = 36 * pulse;
      vis.halo.height = 36 * pulse;
      vis.halo.alpha = 0.48;

      vis.beamOuter.position.set(x, y);
      vis.beamOuter.rotation = angle;
      vis.beamOuter.tint = 0xfacc15;
      vis.beamOuter.width = 48;
      vis.beamOuter.height = 18;
      vis.beamOuter.alpha = 0.72;

      vis.beamCore.position.set(x, y);
      vis.beamCore.rotation = angle;
      vis.beamCore.tint = 0xffffff;
      vis.beamCore.width = 32;
      vis.beamCore.height = 8;
      vis.beamCore.alpha = 0.92;

      vis.core.position.set(x, y);
      vis.core.tint = 0xfffbeb;
      vis.core.width = 18 * pulse;
      vis.core.height = 18 * pulse;
      vis.core.alpha = 0.98;

      vis.flare.position.set(x, y);
      vis.flare.tint = 0xfef08a;
      vis.flare.width = 28 * pulse;
      vis.flare.height = 28 * pulse;
      vis.flare.rotation = elapsed * 5.2;
      vis.flare.alpha = 0.82;
    }
  }

  destroy(): void {
    this.reset();
    for (const sp of this.normalSpritePool) sp.destroy();
    for (const sp of this.additiveSpritePool) sp.destroy();
    for (const bt of this.floatingTextPool) bt.destroy();
    this.normalSpritePool = [];
    this.additiveSpritePool = [];
    this.floatingTextPool = [];
  }

  addDirectionalKick(dx: number, dy: number, mag: number): void {
    const len = Math.hypot(dx, dy) || 1;
    this.kickX += (dx / len) * mag;
    this.kickY += (dy / len) * mag;
  }

  triggerZoomPunch(amount: number): void {
    this.zoomPunch = Math.min(0.036, Math.max(this.zoomPunch, amount));
  }

  triggerHitstop(sec: number): void {
    this.pendingHitstop = Math.max(this.pendingHitstop, sec);
  }

  triggerSkyFlash(alpha: number): void {
    this.skyFlashAlpha = Math.max(this.skyFlashAlpha, alpha);
  }

  spawnInvalidDrop(x: number, y: number): void {
    this.spawnShockwave(x, y, 30, 0xef4444, 0.28);
    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    gfx
      .moveTo(-10, -10)
      .lineTo(10, 10)
      .moveTo(10, -10)
      .lineTo(-10, 10)
      .stroke({ color: INK, width: 6, cap: 'round' })
      .moveTo(-10, -10)
      .lineTo(10, 10)
      .moveTo(10, -10)
      .lineTo(-10, 10)
      .stroke({ color: 0xf87171, width: 3.2, cap: 'round' });
    this.normalEffectsLayer.addChild(gfx);
    this.slashes.push({ gfx, age: 0, ttl: 0.34 });
  }

  private drawFacetedRockGfx(
    gfx: PIXI.Graphics,
    cx: number,
    cy: number,
    br: number,
    rot: number,
    accentIntensity = 1.0
  ): void {
    const sides = 9;
    for (let i = 0; i < sides; i++) {
      const a = rot + (Math.PI * 2 * i) / sides;
      const jag = BOULDER_JAG[i]!;
      BOULDER_PTS_SCRATCH[i * 2] = cx + Math.cos(a) * br * jag;
      BOULDER_PTS_SCRATCH[i * 2 + 1] = cy + Math.sin(a) * br * jag;
    }

    const v = (idx: number): [number, number] => [
      BOULDER_PTS_SCRATCH[(idx % sides) * 2]!,
      BOULDER_PTS_SCRATCH[(idx % sides) * 2 + 1]!,
    ];
    const [p0x, p0y] = v(0);
    const [p1x, p1y] = v(1);
    const [p2x, p2y] = v(2);
    const [p3x, p3y] = v(3);
    const [p4x, p4y] = v(4);
    const [p5x, p5y] = v(5);
    const [p6x, p6y] = v(6);
    const [p7x, p7y] = v(7);
    const [p8x, p8y] = v(8);

    gfx
      .poly(BOULDER_PTS_SCRATCH)
      .fill({ color: 0xcbd5e1 })
      .stroke({ color: INK, width: Math.max(2.0, br * 0.16) });
    gfx
      .poly([cx, cy + br * 0.08, p2x, p2y, p3x, p3y, p4x, p4y, p5x, p5y])
      .fill({ color: 0x475569, alpha: 0.82 })
      .poly([cx, cy, p0x, p0y, p1x, p1y, p2x, p2y])
      .fill({ color: 0x94a3b8, alpha: 0.68 })
      .poly([cx - br * 0.06, cy - br * 0.08, p6x, p6y, p7x, p7y, p8x, p8y, p0x, p0y])
      .fill({ color: 0xf8fafc, alpha: 0.94 });

    const fAlpha = Math.max(0.4, Math.min(1, accentIntensity));
    gfx
      .moveTo(cx - br * 0.45, cy - br * 0.12)
      .lineTo(cx - br * 0.04, cy + br * 0.06)
      .lineTo(cx + br * 0.48, cy + br * 0.22)
      .moveTo(cx - br * 0.04, cy + br * 0.06)
      .lineTo(cx + br * 0.16, cy - br * 0.46)
      .stroke({ color: 0x1d4ed8, width: Math.max(2.6, br * 0.22), alpha: 0.72 * fAlpha, cap: 'round' })
      .moveTo(cx - br * 0.45, cy - br * 0.12)
      .lineTo(cx - br * 0.04, cy + br * 0.06)
      .lineTo(cx + br * 0.48, cy + br * 0.22)
      .moveTo(cx - br * 0.04, cy + br * 0.06)
      .lineTo(cx + br * 0.16, cy - br * 0.46)
      .stroke({ color: 0x60a5fa, width: Math.max(1.4, br * 0.11), alpha: 0.94 * fAlpha, cap: 'round' })
      .moveTo(cx - br * 0.36, cy - br * 0.09)
      .lineTo(cx - br * 0.04, cy + br * 0.06)
      .lineTo(cx + br * 0.32, cy + br * 0.16)
      .stroke({ color: 0xe0f2fe, width: Math.max(0.8, br * 0.05), alpha: 0.96 * fAlpha, cap: 'round' });
  }

  private spawnTectonicCrack(x: number, y: number, radius: number, ttl = 0.65): void {
    while (this.tectonicCracks.length >= MAX_TECTONIC_CRACKS) {
      const oldest = this.tectonicCracks.shift();
      oldest?.gfx.destroy();
    }
    const count = 7;
    const branches: number[][] = [];
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.32;
      const pts: number[] = [x, y];
      const segs = 3;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const jit = (s < segs ? (Math.random() - 0.5) * 0.32 : 0);
        const rad = radius * t * (0.85 + Math.random() * 0.28);
        pts.push(x + Math.cos(a + jit) * rad, y + Math.sin(a + jit) * rad * 0.64);
      }
      branches.push(pts);
    }
    const gfx = new PIXI.Graphics();
    this.normalEffectsLayer.addChild(gfx);
    this.tectonicCracks.push({ gfx, age: 0, ttl, branches });
  }

  private spawnSamaelMeteorSequence(ev: FxEvent): void {
    while (this.meteorSequences.length >= MAX_METEOR_SEQUENCES) {
      const oldest = this.meteorSequences.shift();
      oldest?.gfx.destroy();
    }
    const r = ev.radius ?? 88;
    const spikes: MeteorSequence['spikes'] = [];
    for (let i = 0; i < 9; i++) {
      spikes.push({
        angle: (Math.PI * 2 * i) / 9 + (Math.random() - 0.5) * 0.22,
        dist: r * (0.48 + Math.random() * 0.24),
        h: 22 + Math.random() * 20,
        w: 11 + Math.random() * 6,
        shade: i % 2 === 0 ? 0xcbd5e1 : 0x94a3b8,
      });
    }

    // Immediate cast cues: subtle sky flash, gravity seal wave, optional cast flare
    this.triggerSkyFlash(0.24);
    this.spawnShockwave(ev.x, ev.y, r, 0x3b82f6, 0.24);
    if (ev.fromX !== undefined && ev.fromY !== undefined) {
      this.spawnGlowFlash(ev.fromX, ev.fromY - 26, 0x60a5fa, 24, 96, 0.28, 0.78, 'flare', 2.6);
    }

    const gfx = new PIXI.Graphics();
    this.normalEffectsLayer.addChild(gfx);
    this.meteorSequences.push({
      gfx,
      startX: ev.x - 105,
      startY: ev.y - 350,
      targetX: ev.x,
      targetY: ev.y,
      radius: r,
      team: ev.team,
      age: 0,
      plungeDuration: 0.13,
      ttl: 0.76,
      impactTriggered: false,
      seed: Math.random() * Math.PI * 2,
      spikes,
    });
  }

  private spawnComicImpactLines(x: number, y: number, radius = 44, accent = 0xfef08a): void {
    // Replace hard black comic spikes with a soft volumetric star-flare + luminous shockwave + embers
    this.spawnGlowFlash(x, y, accent, radius * 0.6, radius * 2.1, 0.24, 0.72, 'glow');
    this.spawnGlowFlash(x, y, 0xffffff, radius * 0.45, radius * 1.55, 0.18, 0.95, 'flare', 2.4);
    this.spawnShockwave(x, y, radius * 1.12, accent, 0.26);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
      const spd = radius * (1.8 + Math.random() * 1.4);
      const sp = this.acquireSprite(getEmberGlowTexture(), true);
      sp.position.set(x, y);
      sp.rotation = a;
      sp.tint = i % 2 === 0 ? 0xffffff : accent;
      const sz = 9 + Math.random() * 6;
      sp.width = sz;
      sp.height = sz * 0.42;
      sp.alpha = 0.92;
      this.bursts.push({
        sprite: sp,
        gfx: null,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        baseSize: sz,
        startScale: 1.0,
        endScale: 0.2,
        spin: 0,
        hotColor: 0xffffff,
        midColor: accent,
        coolColor: accent,
        age: 0,
        ttl: 0.22 + Math.random() * 0.1,
      });
    }
  }

  spawnShieldShatter(x: number, y: number, radius = 28): void {
    audioEngine.playShieldShatter(x);
    this.spawnShockwave(x, y, radius * 1.7, 0x38bdf8, 0.32);
    this.spawnShockwave(x, y, radius * 1.25, 0xe2e8f0, 0.24);
    this.spawnShapedParticles(x, y, 8, 'spark_diamond', 0xe2e8f0, 0x38bdf8, [70, 165], 5.2, 0.34);

    const shardColors = [0xcbd5e1, 0x94a3b8, 0xe2e8f0, 0x38bdf8];
    for (let i = 0; i < 8; i++) {
      const s = 5.5 + Math.random() * 3.5;
      const gfx = new PIXI.Graphics();
      gfx
        .poly([-s * 0.9, -s * 0.45, s * 0.8, -s * 0.7, s, s * 0.3, -s * 0.3, s * 0.85])
        .fill({ color: shardColors[i % shardColors.length]! })
        .stroke({ color: INK, width: 1.5 });
      gfx.position.set(x + (Math.random() - 0.5) * 16, y + (Math.random() - 0.5) * 12);
      gfx.rotation = Math.random() * Math.PI * 2;
      this.normalEffectsLayer.addChild(gfx);

      const angle = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.35;
      const speed = 115 + Math.random() * 130;
      this.debris.push({
        gfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 65,
        gravity: 420,
        groundY: y + 24 + Math.random() * 14,
        bounced: false,
        age: 0,
        ttl: 0.55 + Math.random() * 0.2,
        spin: (Math.random() - 0.5) * 16,
      });
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 3.8);
  }

  private drawMotifParticle(
    gfx: PIXI.Graphics,
    motif: ParticleMotif,
    size: number,
    color: number,
    secondary: number
  ): void {
    const s = size * 0.65;
    switch (motif) {
      case 'spark_diamond': {
        gfx
          .poly([s * 1.45, 0, 0, s * 0.52, -s * 1.45, 0, 0, -s * 0.52])
          .fill({ color })
          .stroke({ color: INK, width: 1.1 });
        break;
      }
      case 'slash_shard': {
        gfx
          .poly([s * 1.65, 0, -s * 0.85, s * 0.58, -s * 0.35, 0, -s * 0.85, -s * 0.58])
          .fill({ color })
          .stroke({ color: INK, width: 1.1 });
        break;
      }
      case 'stone_chunk': {
        gfx
          .poly([-s * 0.9, -s * 0.6, s * 0.7, -s * 0.8, s * 1.0, s * 0.35, -s * 0.3, s * 0.9])
          .fill({ color })
          .stroke({ color: INK, width: 1.3 });
        break;
      }
      case 'ember_tongue': {
        gfx
          .poly([s * 1.35, 0, -s * 0.25, s * 0.7, -s * 1.15, 0, -s * 0.25, -s * 0.7])
          .fill({ color })
          .stroke({ color: INK, width: 1.1 })
          .circle(s * 0.2, 0, s * 0.32)
          .fill({ color: secondary });
        break;
      }
      case 'frost_crystal': {
        const pts: number[] = [];
        for (let i = 0; i < 12; i++) {
          const a = (Math.PI * i) / 6;
          const r = i % 2 === 0 ? s * 1.15 : s * 0.42;
          pts.push(Math.cos(a) * r, Math.sin(a) * r);
        }
        gfx.poly(pts).fill({ color }).stroke({ color: INK, width: 1 });
        break;
      }
      case 'venom_drop': {
        gfx
          .poly([s * 1.25, 0, -s * 0.35, s * 0.72, -s * 0.95, 0, -s * 0.35, -s * 0.72])
          .fill({ color })
          .stroke({ color: 0x052e16, width: 1.2 });
        break;
      }
      case 'lightning_arc': {
        gfx
          .moveTo(-s * 1.3, -s * 0.35)
          .lineTo(-s * 0.15, s * 0.45)
          .lineTo(s * 0.4, -s * 0.35)
          .lineTo(s * 1.35, s * 0.2)
          .stroke({ color, width: 3.2, cap: 'round', join: 'round' })
          .moveTo(-s * 1.3, -s * 0.35)
          .lineTo(-s * 0.15, s * 0.45)
          .lineTo(s * 0.4, -s * 0.35)
          .lineTo(s * 1.35, s * 0.2)
          .stroke({ color: 0xffffff, width: 1.3, cap: 'round', join: 'round' });
        break;
      }
      case 'sanctuary_petal': {
        gfx
          .poly([s * 1.1, 0, 0, s * 0.68, -s * 0.95, 0, 0, -s * 0.68])
          .fill({ color })
          .stroke({ color: secondary, width: 1.1 });
        break;
      }
      case 'shadow_wisp': {
        gfx
          .poly([s * 1.3, 0, 0, s * 0.56, -s * 1.2, 0, 0, -s * 0.56])
          .fill({ color: secondary })
          .stroke({ color, width: 1.3 });
        break;
      }
    }
  }

  private spawnShapedParticles(
    x: number,
    y: number,
    count: number,
    motif: ParticleMotif,
    color: number,
    secondary: number,
    speedRange: [number, number],
    size: number,
    ttl: number
  ): void {
    for (let i = 0; i < count; i++) {
      while (this.particles.length >= this.maxParticles) {
        const oldest = this.particles.shift();
        oldest?.gfx.destroy();
      }
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const speed = speedRange[0] + Math.random() * (speedRange[1] - speedRange[0]);
      const gfx = new PIXI.Graphics();
      const useAlt = i % 3 === 1;
      this.drawMotifParticle(gfx, motif, size, useAlt ? secondary : color, color);
      gfx.position.set(x, y);
      gfx.rotation = angle;
      this.normalEffectsLayer.addChild(gfx);
      this.particles.push({
        gfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        ttl,
        spin:
          motif === 'stone_chunk' || motif === 'frost_crystal'
            ? (Math.random() - 0.5) * 10
            : (Math.random() - 0.5) * 3.5,
      });
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: number,
    speedRange: [number, number],
    size: number,
    ttl: number
  ): void {
    this.spawnShapedParticles(x, y, count, 'spark_diamond', color, 0xfef9c3, speedRange, size, ttl);
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: number,
    ttl: number
  ): void {
    while (this.shockwaves.length >= this.maxShockwaves) {
      const oldest = this.shockwaves.shift();
      oldest?.gfx?.destroy();
      if (oldest?.sprite) this.releaseSprite(oldest.sprite, true);
    }
    if (maxRadius >= 48) {
      const sprite = this.acquireSprite(getShockwaveRingTexture(), true);
      sprite.position.set(x, y);
      sprite.tint = color;
      sprite.width = 12;
      sprite.height = 12;
      sprite.alpha = 0.92;
      this.shockwaves.push({ gfx: null, sprite, x, y, maxRadius, color, age: 0, ttl });
    } else {
      const gfx = new PIXI.Graphics();
      this.normalEffectsLayer.addChild(gfx);
      this.shockwaves.push({ gfx, sprite: null, x, y, maxRadius, color, age: 0, ttl });
    }
  }

  private spawnDecal(
    x: number,
    y: number,
    kind: GroundDecalKind,
    radius: number,
    team: TeamId = 0
  ): void {
    if (kind === 'none') return;
    while (this.decals.length >= this.maxDecals) {
      const oldest = this.decals.shift();
      oldest?.gfx.destroy();
    }

    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    const r = Math.max(14, radius);

    if (kind === 'scorch') {
      gfx
        .ellipse(0, 0, r * 1.05, r * 0.62)
        .fill({ color: 0x1c1917, alpha: 0.52 })
        .stroke({ color: INK, width: 1.5, alpha: 0.55 })
        .ellipse(0, 0, r * 0.56, r * 0.32)
        .fill({ color: 0x451a03, alpha: 0.48 });
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + 0.3;
        gfx
          .moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.24)
          .lineTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.68)
          .stroke({ color: 0x1c1917, width: 2.2, alpha: 0.45 });
      }
    } else if (kind === 'crater') {
      gfx
        .ellipse(0, 0, r * 1.08, r * 0.64)
        .fill({ color: 0x292524, alpha: 0.45 })
        .stroke({ color: INK, width: 2, alpha: 0.6 });
      for (let i = 0; i < 7; i++) {
        const a = (Math.PI * 2 * i) / 7 + (i % 2) * 0.25;
        gfx
          .moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.14)
          .lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.44)
          .lineTo(Math.cos(a + 0.14) * r * 1.18, Math.sin(a + 0.14) * r * 0.7)
          .stroke({ color: INK, width: 1.8, alpha: 0.65 });
      }
    } else if (kind === 'frost') {
      const pts: number[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * i) / 6;
        const rad = i % 2 === 0 ? r * 1.0 : r * 0.68;
        pts.push(Math.cos(a) * rad, Math.sin(a) * rad * 0.65);
      }
      gfx
        .poly(pts)
        .fill({ color: 0xbae6fd, alpha: 0.26 })
        .stroke({ color: 0x7dd3fc, width: 1.6, alpha: 0.55 });
    } else if (kind === 'venom') {
      gfx
        .ellipse(0, 0, r * 0.95, r * 0.56)
        .fill({ color: 0x15803d, alpha: 0.34 })
        .stroke({ color: 0x4ade80, width: 1.5, alpha: 0.5 })
        .circle(-r * 0.3, -r * 0.08, 3.2)
        .fill({ color: 0x86efac, alpha: 0.6 })
        .circle(r * 0.28, r * 0.1, 2.4)
        .fill({ color: 0x86efac, alpha: 0.55 });
    } else if (kind === 'claw') {
      const clawColor = team === 0 ? 0xfacc15 : 0xfb7185;
      for (let k = -1; k <= 1; k++) {
        const off = k * 5.5;
        gfx
          .moveTo(-r * 0.65, -r * 0.28 + off)
          .lineTo(r * 0.65, r * 0.24 + off)
          .stroke({ color: INK, width: 3.4, alpha: 0.65, cap: 'round' })
          .moveTo(-r * 0.65, -r * 0.28 + off)
          .lineTo(r * 0.65, r * 0.24 + off)
          .stroke({ color: clawColor, width: 1.5, alpha: 0.55, cap: 'round' });
      }
    }

    const maxAlpha = 0.72;
    gfx.alpha = maxAlpha;
    this.decalsContainer.addChild(gfx);
    this.decals.push({ gfx, age: 0, ttl: 6.2, maxAlpha });
  }

  private spawnGlowFlash(
    x: number,
    y: number,
    color: number,
    startSize: number,
    endSize: number,
    ttl: number,
    maxAlpha = 0.85,
    kind: 'glow' | 'flare' = 'glow',
    spin = 0
  ): void {
    while (this.glowFlashes.length >= this.maxGlowFlashes) {
      const oldest = this.glowFlashes.shift();
      if (oldest) this.releaseSprite(oldest.sprite, true);
    }
    const sprite = this.acquireSprite(
      kind === 'flare' ? getStarFlareTexture() : getSoftGlowTexture(),
      true
    );
    sprite.position.set(x, y);
    sprite.width = startSize;
    sprite.height = startSize;
    sprite.tint = color;
    sprite.alpha = maxAlpha;
    this.glowFlashes.push({
      sprite,
      startSize,
      endSize,
      maxAlpha,
      spin,
      age: 0,
      ttl,
    });
  }

  private spawnSlash(
    x: number,
    y: number,
    kind: 'leoy' | 'leoy_ult' | 'viktor' | 'yso' | 'aleix',
    primaryColor?: number,
    secondaryColor?: number
  ): void {
    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    if (kind === 'aleix') {
      const main = primaryColor ?? 0x4ade80;
      const hi = secondaryColor ?? 0xfef08a;
      gfx
        .arc(0, 0, 32, -Math.PI * 0.82, Math.PI * 0.28)
        .stroke({ color: INK, width: 10.5, cap: 'round' })
        .arc(0, 0, 32, -Math.PI * 0.78, Math.PI * 0.24)
        .stroke({ color: 0x94a3b8, width: 7, cap: 'round' })
        .arc(0, 0, 32, -Math.PI * 0.72, Math.PI * 0.18)
        .stroke({ color: main, width: 3.6, cap: 'round' })
        .arc(0, 0, 30, -Math.PI * 0.65, Math.PI * 0.08)
        .stroke({ color: hi, width: 1.8, cap: 'round' });
      gfx.rotation = (Math.random() - 0.5) * 1.2;
    } else if (kind === 'leoy_ult') {
      // Lame plasma bleu électrique surchargée (Vide Statique) : double croissant azur/cyan + cœur blanc éblouissant + éclairs
      gfx
        .arc(0, 0, 34, -Math.PI * 0.92, Math.PI * 0.42)
        .stroke({ color: 0x0284c7, width: 11.5, cap: 'round', alpha: 0.72 })
        .arc(0, 0, 32, -Math.PI * 0.85, Math.PI * 0.36)
        .stroke({ color: 0x38bdf8, width: 7.5, cap: 'round' })
        .arc(0, 0, 31, -Math.PI * 0.78, Math.PI * 0.28)
        .stroke({ color: 0xf0f9ff, width: 3.4, cap: 'round' })
        .arc(0, 0, 23, Math.PI * 0.12, Math.PI * 1.18)
        .stroke({ color: 0x7dd3fc, width: 4.0, cap: 'round', alpha: 0.92 })
        .arc(0, 0, 23, Math.PI * 0.22, Math.PI * 1.05)
        .stroke({ color: 0xa855f7, width: 1.8, cap: 'round', alpha: 0.78 });
      gfx.rotation = (Math.random() - 0.5) * 1.6;
    } else if (kind === 'leoy') {
      // Éclat d'épée bleue lumineuse
      gfx
        .arc(0, 0, 25, -Math.PI * 0.80, Math.PI * 0.30)
        .stroke({ color: 0x0284c7, width: 8.5, cap: 'round', alpha: 0.55 })
        .arc(0, 0, 24, -Math.PI * 0.75, Math.PI * 0.25)
        .stroke({ color: 0x38bdf8, width: 5.5, cap: 'round' })
        .arc(0, 0, 23, -Math.PI * 0.65, Math.PI * 0.15)
        .stroke({ color: 0xf0f9ff, width: 2.5, cap: 'round' });
      gfx.rotation = (Math.random() - 0.5) * 1.4;
    } else if (kind === 'yso') {
      const ysoMain = primaryColor ?? 0xf59e0b;
      const ysoHighlight = secondaryColor ?? 0xfef9c3;
      for (let k = -1; k <= 1; k++) {
        const off = k * 5;
        gfx
          .moveTo(-14, -8 + off)
          .lineTo(14, 6 + off)
          .stroke({ color: ysoMain, width: 3.8, cap: 'round' })
          .moveTo(-12, -7 + off)
          .lineTo(12, 5 + off)
          .stroke({ color: ysoHighlight, width: 1.6, cap: 'round' });
      }
      gfx.rotation = (Math.random() - 0.5) * 1.1;
    } else {
      gfx
        .moveTo(-14, -14)
        .lineTo(14, 14)
        .moveTo(14, -14)
        .lineTo(-14, 14)
        .stroke({ color: 0xc084fc, width: 4.5 })
        .moveTo(-11, -11)
        .lineTo(11, 11)
        .moveTo(11, -11)
        .lineTo(-11, 11)
        .stroke({ color: 0xf8fafc, width: 2 });
    }
    this.normalEffectsLayer.addChild(gfx);
    this.slashes.push({ gfx, age: 0, ttl: kind === 'leoy_ult' ? 0.26 : 0.2 });
  }

  private spawnLightningBolt(x: number, y: number, radius: number, team: TeamId): void {
    const gfx = new PIXI.Graphics();
    const topY = y - 380;
    const segments = 9;
    const pts: number[] = [x + (Math.random() - 0.5) * 18, topY];

    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = (1 - t * 0.4) * 26;
      pts.push(x + (Math.random() - 0.5) * 2 * jitter, topY + (y - topY) * t);
    }
    pts.push(x, y);

    const drawPolyline = (coords: number[], color: number, width: number, alpha: number) => {
      gfx.moveTo(coords[0]!, coords[1]!);
      for (let i = 2; i < coords.length; i += 2) {
        gfx.lineTo(coords[i]!, coords[i + 1]!);
      }
      gfx.stroke({ color, width, alpha, cap: 'round', join: 'round' });
    };

    drawPolyline(pts, 0x38bdf8, 18, 0.45);
    drawPolyline(pts, 0xfef08a, 9, 0.85);
    drawPolyline(pts, 0xffffff, 4, 1);

    const fork1Idx = 4;
    const fork1 = [
      pts[fork1Idx]!,
      pts[fork1Idx + 1]!,
      pts[fork1Idx]! - 26,
      pts[fork1Idx + 1]! + 42,
      pts[fork1Idx]! - 44,
      pts[fork1Idx + 1]! + 92,
    ];
    const fork2Idx = 8;
    const fork2 = [
      pts[fork2Idx]!,
      pts[fork2Idx + 1]!,
      pts[fork2Idx]! + 28,
      pts[fork2Idx + 1]! + 38,
      pts[fork2Idx]! + 46,
      pts[fork2Idx + 1]! + 84,
    ];
    drawPolyline(fork1, 0x38bdf8, 6, 0.6);
    drawPolyline(fork1, 0xffffff, 2.2, 0.9);
    drawPolyline(fork2, 0x38bdf8, 5.5, 0.6);
    drawPolyline(fork2, 0xffffff, 2, 0.9);

    const starPts: number[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 === 0 ? 34 : 13;
      starPts.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    gfx
      .poly(starPts)
      .fill({ color: 0xffffff, alpha: 0.92 })
      .stroke({ color: 0x38bdf8, width: 3 });

    this.normalEffectsLayer.addChild(gfx);
    this.lightningBolts.push({ gfx, age: 0, ttl: 0.42 });

    this.spawnShockwave(x, y, radius, 0x38bdf8, 0.42);
    this.spawnShockwave(x, y, radius * 0.72, 0xfef08a, 0.34);
    this.spawnShockwave(x, y, radius * 1.18, 0xffffff, 0.28);
    this.spawnGlowFlash(x, y, 0x38bdf8, radius * 0.9, radius * 2.5, 0.38, 0.72, 'glow');
    this.spawnGlowFlash(x, y, 0xfef08a, 44, 132, 0.28, 0.95, 'flare', 2.4);
    this.spawnShapedParticles(x, y, 10, 'lightning_arc', 0x38bdf8, 0xfef08a, [90, 225], 6.4, 0.4);
    this.spawnShapedParticles(x, y, 8, 'spark_diamond', 0xfef08a, 0xffffff, [75, 190], 5.2, 0.36);
    this.spawnComicImpactLines(x, y, 62, 0x38bdf8);
    this.spawnDecal(x, y, 'scorch', 42, team);

    this.shakeIntensity = Math.max(this.shakeIntensity, 10);
    this.addDirectionalKick(0, 1, 8);
    this.triggerZoomPunch(0.024);
    this.triggerHitstop(0.055);
    this.triggerSkyFlash(0.42);
    audioEngine.playLightningStrike(x);
  }

  private drawDefensiveBeam(beam: DefensiveBeam): void {
    const life = Math.max(0, 1 - beam.age / beam.ttl);
    const widthScale = Math.pow(life, 0.65);
    const { gfx, startX, startY, endX, endY, accent, secondary, seed } = beam;
    gfx.clear();

    const dx = endX - startX;
    const dy = endY - startY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // 1. Contour sombre encré
    gfx
      .moveTo(startX, startY)
      .lineTo(endX, endY)
      .stroke({ color: INK, width: 10 * widthScale, alpha: 0.55 * life, cap: 'round' });

    // 2. Halo solaire externe
    gfx
      .moveTo(startX, startY)
      .lineTo(endX, endY)
      .stroke({ color: accent, width: 14 * widthScale, alpha: 0.42 * life, cap: 'round' });

    // 3. Cœur doré
    gfx
      .moveTo(startX, startY)
      .lineTo(endX, endY)
      .stroke({ color: secondary, width: 7.2 * widthScale, alpha: 0.92 * life, cap: 'round' });

    // 4. Filament interne blanc incandescent
    gfx
      .moveTo(startX, startY)
      .lineTo(endX, endY)
      .stroke({ color: 0xffffff, width: 3.0 * widthScale, alpha: life, cap: 'round' });

    // 5. Deux fins arcs runiques crépitants le long du rayon
    const segments = 6;
    for (let strand = 0; strand < 2; strand++) {
      const phase = seed + strand * 2.1 + beam.age * 28;
      const amp = (strand === 0 ? 5.5 : 4.2) * widthScale;
      gfx.moveTo(startX, startY);
      for (let i = 1; i < segments; i++) {
        const t = i / segments;
        const env = Math.sin(t * Math.PI);
        const offset = Math.sin(t * 9.5 + phase) * amp * env;
        gfx.lineTo(startX + dx * t + nx * offset, startY + dy * t + ny * offset);
      }
      gfx.lineTo(endX, endY);
      gfx.stroke({
        color: strand === 0 ? secondary : 0xffffff,
        width: (strand === 0 ? 2.0 : 1.3) * widthScale,
        alpha: 0.78 * life,
        cap: 'round',
        join: 'round',
      });
    }

    // 6. Étoile losange à 8 branches au cristal et impact stellaire à l'arrivée
    const drawStar = (cx: number, cy: number, outerR: number, innerR: number, fillCol: number) => {
      const pts: number[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const r = (i % 2 === 0 ? outerR : innerR) * widthScale;
        pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      gfx
        .poly(pts)
        .fill({ color: fillCol, alpha: 0.92 * life })
        .stroke({ color: accent, width: 2 * widthScale, alpha: 0.85 * life });
    };

    drawStar(startX, startY, 15, 5.5, 0xffffff);
    drawStar(endX, endY, 20, 7.5, secondary);
  }

  private spawnDefensiveBeam(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    accent: number,
    secondary: number
  ): void {
    const gfx = new PIXI.Graphics();
    this.normalEffectsLayer.addChild(gfx);
    const beam: DefensiveBeam = {
      gfx,
      startX,
      startY,
      endX,
      endY,
      accent,
      secondary,
      seed: Math.random() * Math.PI * 2,
      age: 0,
      ttl: 0.34,
    };
    this.drawDefensiveBeam(beam);
    this.beams.push(beam);

    this.spawnShapedParticles(endX, endY, 6, 'spark_diamond', accent, secondary, [55, 130], 4.6, 0.25);
    this.addDirectionalKick(endX - startX, endY - startY, 1.3);
  }

  private spawnDamageNumber(
    x: number,
    y: number,
    value: number,
    isTower: boolean,
    shielded = false,
    isUltimate = false,
    isPoison = false,
    isHeal = false
  ): void {
    const heavy = !isPoison && !isHeal && (isUltimate || isTower || value >= 150);
    if (!heavy && !isPoison && !isHeal) {
      if (this.nonHeavyNumbersThisTick >= MAX_NON_HEAVY_NUMBERS_PER_TICK) {
        return;
      }
      this.nonHeavyNumbersThisTick += 1;
    }
    while (this.floatingNumbers.length >= this.maxFloatingNumbers) {
      const oldest = this.floatingNumbers.shift();
      if (oldest) this.releaseFloatingText(oldest.text);
    }
    const label = isHeal
      ? `+${Math.round(value)}`
      : isPoison
        ? `-${Math.round(value)}`
        : shielded
          ? `-${Math.round(value)}`
          : `-${Math.round(value)}`;
    const fontSize = isHeal
      ? 14
      : isPoison
        ? 13
        : isUltimate
          ? 17
          : isTower
            ? 16
            : heavy
              ? 14.5
              : 12.5;
    const tint = isHeal
      ? 0x4ade80
      : isPoison
        ? 0x86efac
        : shielded
          ? 0x94a3b8
          : isUltimate
            ? 0xfef08a
            : isTower
              ? 0xfaf0d7
              : heavy
                ? 0xfef08a
                : 0xf0e6d2;
    const text = this.acquireFloatingText(label, fontSize, tint);
    text.scale.set(1.55);
    text.position.set(x + (Math.random() - 0.5) * 14, y - 16);
    this.floatingNumbers.push({
      text,
      baseScale: 1,
      vx: (Math.random() - 0.5) * 22,
      vy: isHeal ? -42 : isTower ? -48 : -36,
      age: 0,
      ttl: 0.62,
    });
  }

  private spawnDebris(
    x: number,
    y: number,
    count: number,
    team: TeamId,
    speedScale = 1,
    sizeScale = 1
  ): void {
    const teamColor = team === 0 ? 0x0ac8b9 : 0xf43f5e;
    const palette = [0x8c8273, 0x57534e, 0xa89f91, 0x5c3a21, 0xeab308, teamColor];

    for (let i = 0; i < count; i++) {
      const color = palette[i % palette.length]!;
      const s = (4.5 + Math.random() * 4.5) * sizeScale;
      const gfx = new PIXI.Graphics();
      const pts =
        i % 3 === 0
          ? [-s, -s * 0.55, s * 0.9, -s * 0.4, s * 0.75, s * 0.6, -s * 0.85, s * 0.5]
          : [-s * 0.85, -s * 0.7, s * 0.65, -s * 0.8, s, s * 0.3, -s * 0.2, s * 0.85];
      gfx.poly(pts).fill({ color }).stroke({ color: INK, width: 1.5 });
      gfx.position.set(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 20);
      gfx.rotation = Math.random() * Math.PI * 2;
      this.normalEffectsLayer.addChild(gfx);

      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
      const speed = (120 + Math.random() * 170) * speedScale;
      this.debris.push({
        gfx,
        vx: Math.cos(angle) * speed * 1.15,
        vy: Math.sin(angle) * speed - 45 * speedScale,
        gravity: 440,
        groundY: y + 18 + Math.random() * 28,
        bounced: false,
        age: 0,
        ttl: 0.75 + Math.random() * 0.35,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnFireBurst(
    x: number,
    y: number,
    radius: number,
    color: number,
    vx: number,
    vy: number,
    startScale: number,
    endScale: number,
    ttl: number,
    _strokeColor = INK,
    hotColor = 0xfffbeb,
    coolColor = 0x991b1b
  ): void {
    while (this.bursts.length >= this.maxBursts) {
      const oldest = this.bursts.shift();
      if (oldest?.sprite) this.releaseSprite(oldest.sprite, true);
      oldest?.gfx?.destroy();
    }
    const baseSize = radius * 2.6;
    const sprite = this.acquireSprite(getFirePlumeTexture(), true);
    sprite.position.set(x, y);
    sprite.rotation = Math.random() * Math.PI * 2;
    sprite.width = baseSize * startScale;
    sprite.height = baseSize * startScale;
    sprite.tint = hotColor;
    sprite.alpha = 0.96;
    this.bursts.push({
      sprite,
      gfx: null,
      vx,
      vy,
      baseSize,
      startScale,
      endScale,
      spin: (Math.random() - 0.5) * 3.8,
      hotColor,
      midColor: color,
      coolColor,
      age: 0,
      ttl,
    });
  }

  private spawnSmoke(
    x: number,
    y: number,
    radius: number,
    color: number,
    vx: number,
    vy: number,
    startScale: number,
    endScale: number,
    maxAlpha: number,
    ttl: number
  ): void {
    while (this.smokes.length >= this.maxSmokes) {
      const oldest = this.smokes.shift();
      if (oldest) this.releaseSprite(oldest.sprite, false);
    }
    const baseSize = radius * 2.55;
    const sprite = this.acquireSprite(getSmokePuffTexture(), false);
    sprite.position.set(x, y);
    sprite.rotation = Math.random() * Math.PI * 2;
    sprite.width = baseSize * startScale;
    sprite.height = baseSize * startScale;
    sprite.tint = color;
    sprite.alpha = maxAlpha;
    this.smokes.push({
      sprite,
      vx,
      vy,
      baseSize,
      startScale,
      endScale,
      spin: (Math.random() - 0.5) * 1.4,
      maxAlpha,
      age: 0,
      ttl,
    });
  }

  private spawnVolumetricExplosion(
    x: number,
    y: number,
    radius: number,
    opts?: {
      fireCount?: number;
      smokeCount?: number;
      emberCount?: number;
      hotColor?: number;
      midColor?: number;
      coolColor?: number;
      smokeColor?: number;
      decal?: GroundDecalKind;
      team?: TeamId;
      flare?: boolean;
    }
  ): void {
    const fireCount = opts?.fireCount ?? 6;
    const smokeCount = opts?.smokeCount ?? 4;
    const emberCount = opts?.emberCount ?? 8;
    const hotColor = opts?.hotColor ?? 0xfffbeb;
    const midColor = opts?.midColor ?? 0xf97316;
    const coolColor = opts?.coolColor ?? 0x991b1b;
    const smokeColor = opts?.smokeColor ?? 0x6b655f;

    this.spawnGlowFlash(x, y, midColor, radius * 0.7, radius * 2.7, 0.36, 0.85, 'glow');
    if (opts?.flare !== false) {
      this.spawnGlowFlash(x, y, hotColor, radius * 0.55, radius * 1.9, 0.24, 0.98, 'flare', 2.2);
    }
    this.spawnShockwave(x, y, radius * 1.32, hotColor, 0.34);
    this.spawnShockwave(x, y, radius * 1.0, midColor, 0.28);

    // Expanding smoke shell behind/around the fireball
    for (let i = 0; i < smokeCount; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, smokeCount) + Math.random() * 0.5;
      const spd = radius * (0.28 + Math.random() * 0.45);
      this.spawnSmoke(
        x + Math.cos(a) * radius * 0.22,
        y - 4 + Math.sin(a) * radius * 0.16,
        Math.max(10, radius * (0.28 + Math.random() * 0.14)),
        smokeColor,
        Math.cos(a) * spd,
        Math.sin(a) * spd * 0.6 - 24 - Math.random() * 18,
        0.55,
        1.75,
        0.68,
        0.65 + Math.random() * 0.35
      );
    }

    // Core volumetric fire plumes cooling white -> gold -> orange -> deep red
    for (let i = 0; i < fireCount; i++) {
      const a = (Math.PI * 2 * i) / Math.max(1, fireCount) + (Math.random() - 0.5) * 0.4;
      const spd = radius * (0.35 + Math.random() * 0.72);
      this.spawnFireBurst(
        x + Math.cos(a) * radius * 0.18,
        y - 2 + Math.sin(a) * radius * 0.14,
        Math.max(9, radius * (0.26 + Math.random() * 0.18)),
        i % 2 === 0 ? midColor : 0xfacc15,
        Math.cos(a) * spd,
        Math.sin(a) * spd * 0.75 - 18 - Math.random() * 16,
        0.42,
        1.55 + Math.random() * 0.35,
        0.32 + Math.random() * 0.16,
        INK,
        hotColor,
        coolColor
      );
    }

    // Luminous ember streaks bursting outward
    for (let i = 0; i < emberCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = radius * (1.2 + Math.random() * 1.4);
      const sp = this.acquireSprite(getEmberGlowTexture(), true);
      sp.position.set(x, y);
      sp.rotation = a;
      sp.tint = i % 3 === 0 ? hotColor : midColor;
      const sz = 10 + Math.random() * 9;
      sp.width = sz;
      sp.height = sz * 0.42;
      sp.alpha = 0.96;
      this.bursts.push({
        sprite: sp,
        gfx: null,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        baseSize: sz,
        startScale: 1.0,
        endScale: 0.25,
        spin: 0,
        hotColor,
        midColor,
        coolColor,
        age: 0,
        ttl: 0.28 + Math.random() * 0.22,
      });
    }

    if (opts?.decal && opts.decal !== 'none') {
      this.spawnDecal(x, y + 4, opts.decal, Math.min(64, radius * 0.8), opts.team ?? 0);
    }
  }

  spawnTowerPreBlast(x: number, y: number, team: TeamId, step = 1): void {
    this.spawnVolumetricExplosion(x, y - 4, 34, {
      fireCount: 4,
      smokeCount: 2,
      emberCount: 5,
      team,
    });
    this.spawnDebris(x, y, 3, team, 0.65, 0.72);
    this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
    audioEngine.playTowerPreBlast(x, step);
  }

  spawnTowerMainExplosion(x: number, y: number, team: TeamId): void {
    const teamColor = team === 0 ? 0x0ac8b9 : 0xf43f5e;

    this.spawnVolumetricExplosion(x, y - 6, 98, {
      fireCount: 11,
      smokeCount: 7,
      emberCount: 14,
      decal: 'crater',
      team,
      flare: true,
    });
    this.spawnShockwave(x, y, 148, teamColor, 0.64);
    this.spawnDebris(x, y, 16, team, 1.0, 1.0);
    this.spawnShapedParticles(x, y, 10, 'ember_tongue', 0xfef08a, 0xf97316, [95, 250], 7.4, 0.56);
    this.spawnShapedParticles(x, y, 6, 'spark_diamond', teamColor, 0xfef08a, [75, 210], 6.8, 0.5);
    this.spawnDecal(x, y + 6, 'scorch', 54, team);
    this.spawnComicImpactLines(x, y - 6, 86, 0xfef08a);
    this.shakeIntensity = Math.max(this.shakeIntensity, 13);
    this.addDirectionalKick(0, team === 0 ? 1 : -1, 10);
    this.triggerZoomPunch(0.032);
    this.triggerHitstop(0.065);
    audioEngine.playTowerMainExplosion(x);
  }

  spawnTowerAfterPop(x: number, y: number, team: TeamId): void {
    this.spawnVolumetricExplosion(x, y - 4, 42, {
      fireCount: 4,
      smokeCount: 3,
      emberCount: 5,
      team,
      flare: false,
    });
    this.spawnDebris(x, y, 3, team, 0.65, 0.7);
    this.shakeIntensity = Math.max(this.shakeIntensity, 4);
    audioEngine.playTowerAfterPop(x);
  }

  spawnTowerSmokePuff(x: number, y: number): void {
    const smokePalette = [0x44403c, 0x57534e, 0x78716c];
    const color = smokePalette[Math.floor(Math.random() * smokePalette.length)]!;
    this.spawnSmoke(
      x + (Math.random() - 0.5) * 26,
      y - 2 + (Math.random() - 0.5) * 10,
      11 + Math.random() * 5,
      color,
      (Math.random() - 0.5) * 14,
      -24 - Math.random() * 18,
      0.55,
      1.55,
      0.68,
      0.9 + Math.random() * 0.3
    );
    if (Math.random() < 0.35) {
      this.spawnShapedParticles(
        x + (Math.random() - 0.5) * 16,
        y,
        1,
        'ember_tongue',
        0xfacc15,
        0xf97316,
        [18, 38],
        3.8,
        0.45
      );
    }
  }

  private consumeFxEvent(ev: FxEvent): void {
    const teamColor = ev.team === 0 ? 0x0ac8b9 : 0xf43f5e;
    const def = ev.sourceDefId ? getCharacterDef(ev.sourceDefId) : null;
    const skinVfx = ev.sourceSkinId ? getSkinDef(ev.sourceSkinId)?.vfx : undefined;
    const fb = def?.feedback;
    const motif: ParticleMotif = fb?.particleMotif ?? 'spark_diamond';
    const accent = skinVfx?.accentColor ?? fb?.accentColor ?? 0xfacc15;
    const secondary = skinVfx?.secondaryColor ?? fb?.secondaryColor ?? 0xfef08a;

    if (ev.type === 'ultimate_activate') {
      if (fb?.ultimateSound) {
        audioEngine.playUltimate(ev.x, fb.ultimateSound);
      }

      if (ev.sourceDefId === 'tagi') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.65, 0xfacc15, 0.38);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.2, 0xfffbeb, 0.3);
        this.spawnGlowFlash(ev.x, ev.y - 16, 0xf59e0b, 48, 162, 0.42, 0.68, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 16, 0xfffbeb, 38, 118, 0.32, 0.94, 'flare', 2.8);
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 * k) / 6 + Math.random() * 0.35;
          const dist = 16 + Math.random() * 14;
          this.spawnGlowFlash(
            ev.x + Math.cos(a) * dist,
            ev.y - 16 + Math.sin(a) * dist * 0.65,
            k % 2 === 0 ? 0xfef08a : 0xfffbeb,
            10,
            24,
            0.24 + Math.random() * 0.1,
            0.78,
            'flare',
            (Math.random() - 0.5) * 4
          );
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 4);
        this.triggerZoomPunch(0.014);
      } else if (ev.sourceDefId === 'viktor') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 26) * 1.3, 0xc084fc, 0.32);
        this.spawnSmoke(ev.x, ev.y, 14, 0x312e81, 0, -18, 0.65, 1.4, 0.72, 0.42);
        this.spawnShapedParticles(ev.x, ev.y, 9, motif, accent, secondary, [45, 110], 4.8, 0.32);
      } else if (ev.sourceDefId === 'aleix') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 36) * 1.4, 0x4ade80, 0.36);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 36) * 1.05, 0xc8aa6e, 0.28);
        this.spawnGlowFlash(ev.x, ev.y - 18, 0x4ade80, 56, 175, 0.42, 0.72, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 18, 0xfef08a, 42, 118, 0.32, 0.9, 'flare', 1.6);
        this.spawnShapedParticles(ev.x, ev.y, 12, motif, accent, secondary, [55, 130], 5.4, 0.34);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.8);
        this.triggerZoomPunch(0.016);
      } else if (ev.sourceDefId === 'drogon') {
        // Center volumetric fire directly on Drogon's airborne body (y - 34) + subtle heat glow on ground
        this.spawnGlowFlash(ev.x, ev.y + 4, 0xf97316, 36, 118, 0.42, 0.42, 'glow');
        this.spawnVolumetricExplosion(ev.x, ev.y - 34, (ev.radius ?? 38) * 1.4, {
          fireCount: 7,
          smokeCount: 4,
          emberCount: 10,
          team: ev.team,
        });
        this.spawnShapedParticles(ev.x, ev.y - 34, 12, motif, accent, secondary, [70, 165], 5.8, 0.38);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.triggerZoomPunch(0.018);
        if (fb?.hitstopSec) this.triggerHitstop(fb.hitstopSec);
      } else if (ev.sourceDefId === 'leoy') {
        this.spawnGlowFlash(ev.x, ev.y - 18, 0x0284c7, 68, 255, 0.48, 0.82, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 18, 0x7dd3fc, 48, 175, 0.36, 0.96, 'flare', 2.6);
        this.spawnShockwave(ev.x, ev.y, 420, 0x38bdf8, 0.58);
        this.spawnShockwave(ev.x, ev.y, 320, 0xe0f2fe, 0.46);
        this.spawnShockwave(ev.x, ev.y, 210, 0xa855f7, 0.36);
        this.spawnShapedParticles(ev.x, ev.y, 18, motif, 0x38bdf8, 0xe0f2fe, [95, 220], 6.2, 0.46);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'lightning_arc', 0x7dd3fc, 0xffffff, [75, 185], 5.4, 0.38);
        this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0xc084fc, 0x38bdf8, [65, 160], 4.8, 0.36);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        this.triggerZoomPunch(0.026);
        this.triggerHitstop(fb?.hitstopSec ?? 0.04);
      } else if (ev.sourceDefId === 'saasha') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 24) * 1.6, 0x22c55e, 0.36);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 24) * 1.15, 0x84cc16, 0.28);
        this.spawnShapedParticles(ev.x, ev.y, 10, motif, accent, secondary, [55, 130], 5.0, 0.34);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3);
      } else if (ev.sourceDefId === 'antonn') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.7, 0x38bdf8, 0.38);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.2, 0xfacc15, 0.3);
        this.spawnGlowFlash(ev.x, ev.y - 16, 0x38bdf8, 46, 152, 0.38, 0.75, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 16, 0xfef08a, 34, 102, 0.3, 0.92, 'flare', 3.4);
        this.spawnShapedParticles(ev.x, ev.y, 10, motif, accent, secondary, [60, 145], 5.2, 0.35);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      } else if (ev.sourceDefId === 'lantoin') {
        this.spawnShockwave(ev.x, ev.y, 44, 0x10b981, 0.34);
        this.spawnShockwave(ev.x, ev.y, 30, 0xfef08a, 0.26);
        this.spawnShapedParticles(ev.x, ev.y, 10, motif, accent, secondary, [45, 115], 4.8, 0.32);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'eeve') {
        // Angelic golden-cyan burst centered on Eeve's airborne body (y - 32)
        this.spawnGlowFlash(ev.x, ev.y - 32, 0x38bdf8, 44, 155, 0.45, 0.72, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 32, 0xfef08a, 34, 120, 0.38, 0.94, 'flare', 2.2);
        this.spawnShockwave(ev.x, ev.y - 32, 56, 0x38bdf8, 0.38);
        this.spawnShockwave(ev.x, ev.y - 32, 38, 0xfef08a, 0.3);
        this.spawnShapedParticles(ev.x, ev.y - 32, 12, 'sanctuary_petal', 0xe0f2fe, 0xfef08a, [50, 125], 5.0, 0.4);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'elza') {
        const isSilver = ev.sourceSkinId === 'elza_silver_frost';
        this.spawnShockwave(ev.x, ev.y, 44, accent, 0.34);
        this.spawnShockwave(ev.x, ev.y, 30, secondary, 0.26);
        this.spawnShapedParticles(ev.x, ev.y, 10, motif, accent, secondary, [45, 115], 5.0, 0.32);
        if (isSilver) {
          this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0xffffff, 0xcbd5e1, [55, 140], 4.6, 0.36);
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'yso') {
        const isPanther = ev.sourceSkinId === 'yso_shadow_panther';
        this.spawnShockwave(ev.x, ev.y, 52, skinVfx?.accentColor ?? 0xf59e0b, 0.38);
        this.spawnShockwave(ev.x, ev.y, 36, skinVfx?.secondaryColor ?? 0x38bdf8, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 14, motif, accent, secondary, [65, 165], 5.5, 0.36);
        if (isPanther) {
          this.spawnShapedParticles(ev.x, ev.y, 10, 'shadow_wisp', 0x581c87, 0xe879f9, [55, 145], 5.0, 0.38);
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
        this.triggerZoomPunch(0.016);
      } else if (ev.sourceDefId === 'batys') {
        this.spawnShockwave(ev.x, ev.y, 38, 0x38bdf8, 0.32);
        this.spawnShockwave(ev.x, ev.y, 26, 0xe2e8f0, 0.24);
        this.spawnShapedParticles(ev.x, ev.y, 10, 'slash_shard', 0x38bdf8, 0x94a3b8, [55, 140], 4.8, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'samael') {
        // Dark-indigo & ice-cyan sovereign ascension light pillar + dark wing-burst shockwaves + heal ring
        const pillar = new PIXI.Graphics();
        pillar.position.set(ev.x, ev.y);
        pillar
          .rect(-36, -210, 72, 216)
          .fill({ color: 0x312e81, alpha: 0.28 })
          .rect(-22, -210, 44, 214)
          .fill({ color: 0x4338ca, alpha: 0.34 })
          .rect(-9, -210, 18, 212)
          .fill({ color: 0xe0f2fe, alpha: 0.58 });
        pillar.blendMode = 'add';
        this.additiveEffectsLayer.addChild(pillar);
        this.slashes.push({ gfx: pillar, age: 0, ttl: 0.52 });

        this.spawnGlowFlash(ev.x, ev.y - 30, 0x312e81, 58, 195, 0.48, 0.78, 'glow');
        this.spawnGlowFlash(ev.x, ev.y - 44, 0x60a5fa, 38, 145, 0.38, 0.94, 'flare', 2.6);
        this.spawnShockwave(ev.x, ev.y, 72, 0x312e81, 0.48);
        this.spawnShockwave(ev.x, ev.y, 58, 0x38bdf8, 0.4);
        this.spawnShockwave(ev.x, ev.y, 46, 0x34d399, 0.38);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
          this.spawnSmoke(
            ev.x + Math.cos(a) * 16,
            ev.y + 4 + Math.sin(a) * 8,
            12 + Math.random() * 4,
            i % 2 === 0 ? 0x1e1b4b : 0x475569,
            Math.cos(a) * 56,
            Math.sin(a) * 22 - 20,
            0.52,
            1.5,
            0.66,
            0.5
          );
        }
        this.spawnShapedParticles(ev.x, ev.y - 20, 12, 'shadow_wisp', 0x1e1b4b, 0x6366f1, [55, 160], 6.0, 0.52);
        this.spawnShapedParticles(ev.x, ev.y - 14, 12, 'stone_chunk', 0xe2e8f0, 0x1e3a8a, [65, 175], 5.6, 0.46);
        this.spawnShapedParticles(ev.x, ev.y - 24, 8, 'spark_diamond', 0x34d399, 0xe0f2fe, [45, 120], 4.8, 0.42);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.addDirectionalKick(0, -1, 4.4);
        this.triggerZoomPunch(0.02);
      } else {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 32) * 1.5, accent, 0.36);
        this.spawnShapedParticles(ev.x, ev.y, 12, motif, accent, secondary, [55, 140], 5.0, 0.34);
      }
      return;
    }

    if (ev.type === 'ground_slam') {
      const slamR = ev.radius ?? 82;
      const tauntR = ev.tauntRadius ?? 195;
      const mainColor = skinVfx?.accentColor ?? 0xf59e0b;
      const innerColor = skinVfx?.secondaryColor ?? 0xfef08a;
      const outerColor = skinVfx?.accentColor ?? 0xf97316;
      this.spawnShockwave(ev.x, ev.y, slamR, mainColor, 0.38);
      this.spawnShockwave(ev.x, ev.y, slamR * 0.7, innerColor, 0.28);
      this.spawnShockwave(ev.x, ev.y, tauntR, outerColor, 0.52);
      this.spawnGlowFlash(ev.x, ev.y, mainColor, 48, slamR * 2.1, 0.38, 0.65, 'glow');
      this.spawnDebris(ev.x, ev.y, 12, ev.team, 0.85, 0.85);
      this.spawnShapedParticles(ev.x, ev.y, 14, 'stone_chunk', mainColor, innerColor, [80, 195], 6.0, 0.38);
      this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0x94a3b8, innerColor, [60, 145], 5.2, 0.32);
      this.spawnDecal(ev.x, ev.y + 4, 'crater', 56, ev.team);
      this.spawnComicImpactLines(ev.x, ev.y, 64, mainColor);
      this.shakeIntensity = Math.max(this.shakeIntensity, 9.5);
      this.addDirectionalKick(0, 1, 7.5);
      this.triggerZoomPunch(0.026);
      this.triggerHitstop(0.05);
      audioEngine.playGroundSlam(ev.x);
      return;
    }

    if (ev.type === 'blizzard') {
      const r = ev.radius ?? 125;
      const isSilver = ev.sourceSkinId === 'elza_silver_frost';
      const primaryColor = skinVfx?.accentColor ?? 0x7dd3fc;
      const innerColor = skinVfx?.secondaryColor ?? 0xe0f2fe;
      this.spawnShockwave(ev.x, ev.y, r, primaryColor, 0.44);
      this.spawnShockwave(ev.x, ev.y, r * 0.68, innerColor, 0.34);
      this.spawnShapedParticles(ev.x, ev.y, 16, 'frost_crystal', innerColor, primaryColor, [60, 165], 5.2, 0.42);
      if (isSilver) {
        this.spawnShapedParticles(ev.x, ev.y, 12, 'spark_diamond', 0xffffff, 0xcbd5e1, [70, 180], 4.8, 0.46);
      }
      this.spawnDecal(ev.x, ev.y, 'frost', Math.min(78, r * 0.6), ev.team);
      this.shakeIntensity = Math.max(this.shakeIntensity, 3);
      return;
    }

    if (ev.type === 'pounce_impact') {
      const r = ev.radius ?? 34;
      const isPanther = ev.sourceSkinId === 'yso_shadow_panther';
      const pouncePrimary = skinVfx?.accentColor ?? (ev.isUltimate ? 0xfacc15 : 0xf59e0b);
      const pounceSecondary = skinVfx?.secondaryColor ?? (isPanther ? 0xe879f9 : 0x38bdf8);
      this.spawnShockwave(ev.x, ev.y, r, pouncePrimary, 0.32);
      if (ev.isUltimate) {
        this.spawnShockwave(ev.x, ev.y, r * 0.72, pounceSecondary, 0.24);
        this.spawnComicImpactLines(ev.x, ev.y, 44, pouncePrimary);
        this.triggerHitstop(0.025);
        this.triggerZoomPunch(0.014);
      }
      this.spawnDebris(ev.x, ev.y, 6, ev.team, 0.6, 0.6);
      this.spawnShapedParticles(
        ev.x,
        ev.y,
        10,
        'slash_shard',
        pouncePrimary,
        skinVfx?.secondaryColor ?? 0xf59e0b,
        [60, 145],
        5.2,
        0.32
      );
      if (isPanther) {
        this.spawnShapedParticles(ev.x, ev.y, 7, 'shadow_wisp', 0x3b0764, 0xc084fc, [45, 115], 4.6, 0.34);
      }
      this.spawnDecal(ev.x, ev.y + 3, 'claw', 28, ev.team);
      this.shakeIntensity = Math.max(this.shakeIntensity, ev.isUltimate ? 4.5 : 3);
      audioEngine.playPounceImpact(ev.x, Boolean(ev.isUltimate));
      return;
    }

    if (ev.type === 'yso_toss') {
      const r = ev.radius ?? 28;
      const tossPrimary = skinVfx?.accentColor ?? 0xfacc15;
      const tossSecondary = skinVfx?.secondaryColor ?? 0x38bdf8;
      this.spawnShockwave(ev.x, ev.y, r, tossPrimary, 0.26);
      this.spawnShapedParticles(ev.x, ev.y, 8, 'slash_shard', tossPrimary, tossSecondary, [55, 135], 4.6, 0.28);
      return;
    }

    if (ev.type === 'pauwl_dash') {
      const dashPrimary = skinVfx?.accentColor ?? 0xef4444;
      const dashSecondary = skinVfx?.secondaryColor ?? 0xfbbf24;
      this.spawnShockwave(ev.x, ev.y, 44, dashPrimary, 0.28);
      this.spawnShockwave(ev.x, ev.y, 28, dashSecondary, 0.22);
      this.spawnShapedParticles(ev.x, ev.y, 12, 'slash_shard', dashPrimary, dashSecondary, [80, 190], 5.2, 0.3);
      this.spawnComicImpactLines(ev.x, ev.y, 40, dashSecondary);
      this.triggerZoomPunch(0.012);
      return;
    }

    if (ev.type === 'boss_roar') {
      const r = ev.radius ?? 120;
      this.spawnShockwave(ev.x, ev.y, r, 0xef4444, 0.48);
      this.spawnShockwave(ev.x, ev.y, r * 0.65, 0xfacc15, 0.36);
      this.spawnShapedParticles(ev.x, ev.y, 14, 'stone_chunk', 0xf59e0b, 0xef4444, [75, 190], 6.0, 0.45);
      this.spawnComicImpactLines(ev.x, ev.y, 70, 0xef4444);
      this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
      this.triggerZoomPunch(0.024);
      audioEngine.playHazardImpact(ev.x, 'boss_slam');
      return;
    }

    if (ev.type === 'worm_erupt') {
      const r = ev.radius ?? 76;
      this.spawnShockwave(ev.x, ev.y, r * 1.45, 0xf59e0b, 0.48);
      this.spawnShockwave(ev.x, ev.y, r * 1.05, 0xfef08a, 0.36);
      this.spawnShockwave(ev.x, ev.y, r * 0.72, 0xef4444, 0.28);
      this.spawnShapedParticles(ev.x, ev.y, 18, 'stone_chunk', 0xd97706, 0xfde68a, [95, 240], 6.4, 0.48);
      this.spawnShapedParticles(ev.x, ev.y, 12, 'spark_diamond', 0xfef08a, 0xef4444, [80, 210], 5.6, 0.4);
      this.spawnDebris(ev.x, ev.y, 10, ev.team, 0.95, 0.9);
      this.spawnComicImpactLines(ev.x, ev.y, 78, 0xfacc15);
      this.spawnDecal(ev.x, ev.y + 6, 'crater', Math.min(68, r * 0.85), ev.team);
      this.addDirectionalKick(0, -1, 8.5);
      this.shakeIntensity = Math.max(this.shakeIntensity, 12);
      this.triggerZoomPunch(0.03);
      this.triggerHitstop(0.055);
      audioEngine.playWormErupt(ev.x);
      return;
    }

    if (ev.type === 'worm_submerge') {
      const r = ev.radius ?? 64;
      this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xd97706, 0.4);
      this.spawnShockwave(ev.x, ev.y, r * 0.75, 0xfde68a, 0.3);
      this.spawnShapedParticles(ev.x, ev.y, 12, 'stone_chunk', 0xc28b4e, 0xfde68a, [60, 155], 5.4, 0.42);
      this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      audioEngine.playWormSubmerge(ev.x);
      return;
    }

    if (ev.type === 'worm_segment_breach') {
      const r = ev.radius ?? 42;
      this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xf59e0b, 0.34);
      this.spawnShapedParticles(ev.x, ev.y, 8, 'stone_chunk', 0xd97706, 0xfde68a, [50, 130], 4.8, 0.34);
      this.shakeIntensity = Math.max(this.shakeIntensity, 3.2);
      audioEngine.playWormSegmentBreach(ev.x);
      return;
    }

    if (ev.type === 'kraken_sever') {
      const r = ev.radius ?? 56;
      const sx = ev.fromX ?? ev.x;
      const sy = ev.fromY ?? ev.y;
      this.spawnShockwave(sx, sy, r * 1.1, 0xfb7185, 0.38);
      this.spawnShapedParticles(sx, sy, 10, 'slash_shard', 0xfb7185, 0x22d3ee, [70, 180], 5.6, 0.38);
      this.spawnDefensiveBeam(sx, sy, ev.x, ev.y, 0x22d3ee, 0xfef08a);
      this.spawnShockwave(ev.x, ev.y, r * 1.4, 0x22d3ee, 0.42);
      this.spawnComicImpactLines(ev.x, ev.y, 68, 0x22d3ee);
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y - 24, ev.value, false, false, true);
      }
      this.shakeIntensity = Math.max(this.shakeIntensity, 8.0);
      this.triggerZoomPunch(0.022);
      this.triggerHitstop(0.04);
      audioEngine.playKrakenSever(ev.x);
      return;
    }

    if (ev.type === 'leviathan_dive') {
      const r = ev.radius ?? 68;
      this.spawnShockwave(ev.x, ev.y, r * 1.2, 0x22d3ee, 0.42);
      this.spawnShapedParticles(ev.x, ev.y, 12, 'frost_crystal', 0x67e8f9, 0x0284c7, [70, 175], 5.4, 0.4);
      this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      audioEngine.playLeviathanDive(ev.x);
      return;
    }

    if (ev.type === 'leviathan_surge') {
      const r = ev.radius ?? 72;
      this.spawnGlowFlash(ev.x, ev.y, 0x0ea5e9, 46, r * 2.4, 0.42, 0.72, 'glow');
      this.spawnGlowFlash(ev.x, ev.y, 0xe0f2fe, 30, r * 1.4, 0.28, 0.88, 'flare', 2.0);
      this.spawnShockwave(ev.x, ev.y, r * 1.5, 0x22d3ee, 0.46);
      this.spawnShockwave(ev.x, ev.y, r * 0.95, 0xfef08a, 0.34);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
        this.spawnSmoke(
          ev.x + Math.cos(a) * 18,
          ev.y + Math.sin(a) * 10,
          14 + Math.random() * 6,
          i % 2 === 0 ? 0xe0f2fe : 0xbae6fd,
          Math.cos(a) * 58,
          Math.sin(a) * 28 + 18,
          0.55,
          1.65,
          0.62,
          0.5
        );
      }
      this.spawnShapedParticles(ev.x, ev.y, 18, 'frost_crystal', 0xe0f2fe, 0x0ea5e9, [95, 240], 6.0, 0.46);
      this.spawnShapedParticles(ev.x, ev.y, 10, 'slash_shard', 0x67e8f9, 0xe0f2fe, [80, 200], 5.4, 0.38);
      this.spawnComicImpactLines(ev.x, ev.y, 82, 0x67e8f9);
      this.addDirectionalKick(0, 1, 9.0);
      this.shakeIntensity = Math.max(this.shakeIntensity, 11.0);
      this.triggerZoomPunch(0.028);
      this.triggerHitstop(0.05);
      audioEngine.playLeviathanSurge(ev.x);
      return;
    }

    if (ev.type === 'leviathan_stagger') {
      const r = ev.radius ?? 95;
      this.spawnShockwave(ev.x, ev.y, r * 1.45, 0xfacc15, 0.5);
      this.spawnShockwave(ev.x, ev.y, r * 1.05, 0x22d3ee, 0.42);
      this.spawnShapedParticles(ev.x, ev.y, 18, 'spark_diamond', 0xfef08a, 0x22d3ee, [90, 235], 6.2, 0.48);
      this.spawnShapedParticles(ev.x, ev.y, 12, 'frost_crystal', 0xe0f2fe, 0x38bdf8, [70, 185], 5.4, 0.42);
      this.spawnComicImpactLines(ev.x, ev.y, 88, 0xfacc15);
      this.shakeIntensity = Math.max(this.shakeIntensity, 10.5);
      this.triggerZoomPunch(0.028);
      this.triggerHitstop(0.055);
      audioEngine.playLeviathanStagger(ev.x);
      return;
    }

    if (ev.type === 'leviathan_tail_whip') {
      const r = ev.radius ?? 118;
      this.spawnShockwave(ev.x, ev.y, r, 0x22d3ee, 0.36);
      this.spawnShockwave(ev.x, ev.y, r * 0.68, 0xfacc15, 0.28);
      this.spawnShapedParticles(ev.x, ev.y, 14, 'slash_shard', 0x67e8f9, 0xfacc15, [85, 210], 5.6, 0.36);
      this.spawnShapedParticles(ev.x, ev.y, 10, 'frost_crystal', 0xe0f2fe, 0x0ea5e9, [65, 165], 4.8, 0.32);
      this.addDirectionalKick(0, 1, 6.5);
      this.shakeIntensity = Math.max(this.shakeIntensity, 6.5);
      this.triggerZoomPunch(0.016);
      audioEngine.playLeviathanTailWhip(ev.x);
      return;
    }

    if (ev.type === 'eeve_blessing') {
      const r = ev.radius ?? 44;
      // Celestial beam linking airborne Eeve to the blessed ally
      if (ev.fromX !== undefined && ev.fromY !== undefined) {
        this.spawnDefensiveBeam(ev.fromX, ev.fromY - 32, ev.x, ev.y - 22, 0x38bdf8, 0xfef08a);
      }
      // Ascending heavenly light pillar on the blessed ally
      const pillar = new PIXI.Graphics();
      pillar.position.set(ev.x, ev.y);
      pillar
        .rect(-r * 0.42, -260, r * 0.84, 268)
        .fill({ color: 0x38bdf8, alpha: 0.22 })
        .rect(-r * 0.22, -260, r * 0.44, 266)
        .fill({ color: 0xfef08a, alpha: 0.34 })
        .rect(-r * 0.08, -260, r * 0.16, 264)
        .fill({ color: 0xffffff, alpha: 0.58 });
      pillar.blendMode = 'add';
      this.additiveEffectsLayer.addChild(pillar);
      this.slashes.push({ gfx: pillar, age: 0, ttl: 0.58 });

      this.spawnGlowFlash(ev.x, ev.y - 16, 0x38bdf8, r * 0.9, r * 2.6, 0.48, 0.72, 'glow');
      this.spawnGlowFlash(ev.x, ev.y - 52, 0xfef08a, 34, 118, 0.44, 0.96, 'flare', 2.0);
      this.spawnShockwave(ev.x, ev.y, r * 1.45, 0xfef08a, 0.48);
      this.spawnShockwave(ev.x, ev.y, r * 1.05, 0x38bdf8, 0.38);
      this.spawnShapedParticles(ev.x, ev.y - 14, 14, 'sanctuary_petal', 0xfef08a, 0xe0f2fe, [55, 145], 5.4, 0.48);
      this.spawnShapedParticles(ev.x, ev.y - 14, 10, 'spark_diamond', 0x38bdf8, 0xfef08a, [65, 165], 5.0, 0.42);
      this.spawnComicImpactLines(ev.x, ev.y - 18, 52, 0xfef08a);
      this.triggerZoomPunch(0.016);
      this.triggerHitstop(0.035);
      return;
    }

    if (ev.type === 'batys_clone') {
      const ox = ev.fromX ?? ev.x;
      const oy = ev.fromY ?? ev.y;
      const r = ev.radius ?? 34;
      this.spawnShockwave(ox, oy, r, 0x38bdf8, 0.32);
      this.spawnShockwave(ox, oy, r * 0.68, 0xe2e8f0, 0.24);
      this.spawnShockwave(ev.x, ev.y, r, 0x38bdf8, 0.34);
      this.spawnShockwave(ev.x, ev.y, r * 0.68, 0xe2e8f0, 0.24);
      this.spawnShapedParticles(ox, oy, 8, 'shadow_wisp', 0x94a3b8, 0x38bdf8, [45, 115], 4.8, 0.32);
      this.spawnShapedParticles(ev.x, ev.y, 10, 'slash_shard', 0x38bdf8, 0xe2e8f0, [55, 145], 5.0, 0.34);
      this.spawnShapedParticles(ev.x, ev.y, 8, 'shadow_wisp', 0x94a3b8, 0xe2e8f0, [45, 115], 4.8, 0.32);
      this.triggerZoomPunch(0.012);
      this.triggerHitstop(0.025);
      return;
    }

    if (ev.type === 'samael_meteor') {
      this.spawnSamaelMeteorSequence(ev);
      return;
    }

    if (ev.type === 'heal') {
      if (ev.isPassive) {
        this.spawnShockwave(ev.x, ev.y, ev.radius ?? 20, 0x38bdf8, 0.24);
        this.spawnShapedParticles(ev.x, ev.y, 4, 'spark_diamond', 0x38bdf8, 0xe0f2fe, [25, 65], 3.8, 0.26);
        if (ev.value) {
          this.spawnDamageNumber(ev.x, ev.y, ev.value, false, false, false, false, true);
        }
        return;
      }
      if (ev.sourceDefId === 'eeve') {
        const healR = ev.radius ?? 48;
        this.spawnShockwave(ev.x, ev.y, healR, 0x38bdf8, 0.32);
        this.spawnShockwave(ev.x, ev.y, healR * 0.58, 0xe0f2fe, 0.24);
        this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0x38bdf8, 0xe0f2fe, [40, 100], 4.4, 0.32);
      } else {
        this.spawnShockwave(ev.x, ev.y, 24, 0x10b981, 0.28);
        this.spawnShapedParticles(ev.x, ev.y, 6, 'sanctuary_petal', 0x4ade80, 0xfef08a, [35, 90], 4.6, 0.3);
      }
      audioEngine.playHeal(ev.x);
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, false, false, false, false, true);
      }
      return;
    }

    if (ev.type === 'lightning_strike') {
      this.spawnLightningBolt(ev.x, ev.y, ev.radius ?? 72, ev.team);
      return;
    }

    if (ev.type === 'portal_teleport') {
      this.spawnShockwave(ev.x, ev.y, 46, 0xa855f7, 0.3);
      this.spawnShockwave(ev.x, ev.y, 28, 0x0ac8b9, 0.24);
      this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0xc084fc, 0x0ac8b9, [50, 130], 4.8, 0.3);
      audioEngine.playPortalWhoosh(ev.x);
      return;
    }

    if (ev.type === 'hazard_impact') {
      const kind = ev.hazardKind ?? 'meteor_strike';
      const r = ev.radius ?? 68;
      audioEngine.playHazardImpact(ev.x, kind);

      if (kind === 'meteor_strike') {
        this.spawnVolumetricExplosion(ev.x, ev.y, r * 0.96, {
          fireCount: 7,
          smokeCount: 5,
          emberCount: 10,
          decal: 'crater',
          team: ev.team,
        });
        this.spawnShapedParticles(ev.x, ev.y, 8, 'stone_chunk', 0x78716c, 0x44403c, [65, 170], 5.6, 0.38);
        this.spawnDecal(ev.x, ev.y + 4, 'scorch', Math.min(44, r * 0.65), ev.team);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(64, r * 0.9), 0xf97316);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
        this.addDirectionalKick(0, 1, 6.5);
        this.triggerZoomPunch(0.022);
        this.triggerHitstop(0.035);
      } else if (kind === 'lava_surge') {
        this.spawnShockwave(ev.x, ev.y, 64, 0xf97316, 0.42);
        for (let dy = -120; dy <= 120; dy += 60) {
          this.spawnFireBurst(
            ev.x + (Math.random() - 0.5) * 24,
            ev.y + dy,
            12,
            0xf97316,
            (Math.random() - 0.5) * 26,
            -26,
            0.42,
            1.3,
            0.34
          );
          this.spawnShapedParticles(
            ev.x,
            ev.y + dy,
            4,
            'ember_tongue',
            0xfef08a,
            0xea580c,
            [40, 110],
            5.0,
            0.36
          );
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
      } else if (kind === 'frost_storm') {
        this.spawnShockwave(ev.x, ev.y, r, 0x7dd3fc, 0.44);
        this.spawnShockwave(ev.x, ev.y, r * 0.68, 0xe0f2fe, 0.34);
        this.spawnShapedParticles(ev.x, ev.y, 16, 'frost_crystal', 0xe0f2fe, 0x38bdf8, [60, 165], 5.2, 0.42);
        this.spawnDecal(ev.x, ev.y, 'frost', Math.min(72, r * 0.62), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.2);
      } else if (kind === 'boss_slam') {
        this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xef4444, 0.42);
        this.spawnShockwave(ev.x, ev.y, r * 0.75, 0xfacc15, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'stone_chunk', 0x78716c, 0xef4444, [70, 185], 5.8, 0.4);
        this.spawnDecal(ev.x, ev.y + 4, 'crater', Math.min(56, r * 0.75), ev.team);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(62, r * 0.85), 0xfacc15);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8.0);
        this.addDirectionalKick(0, 1, 6.0);
        this.triggerZoomPunch(0.02);
        this.triggerHitstop(0.03);
      } else if (kind === 'rock_rain') {
        this.spawnShockwave(ev.x, ev.y, r * 1.05, 0x78716c, 0.36);
        this.spawnShockwave(ev.x, ev.y, r * 0.65, 0x38bdf8, 0.26);
        this.spawnShapedParticles(ev.x, ev.y, 10, 'stone_chunk', 0x78716c, 0x44403c, [65, 175], 5.6, 0.38);
        this.spawnShapedParticles(ev.x, ev.y, 5, 'frost_crystal', 0x38bdf8, 0xf59e0b, [50, 130], 4.6, 0.32);
        this.spawnDebris(ev.x, ev.y, 7, ev.team, 0.72, 0.72);
        this.spawnDecal(ev.x, ev.y + 4, 'crater', Math.min(44, r * 0.72), ev.team);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(50, r * 0.82), 0xf59e0b);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.addDirectionalKick(0, 1, 4.2);
        this.triggerZoomPunch(0.012);
      } else if (kind === 'arcane_lightning') {
        this.spawnLightningBolt(ev.x, ev.y, r, ev.team);
        this.triggerSkyFlash(0.45);
        this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xa855f7, 0.4);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'lightning_arc', 0xc084fc, 0x0ac8b9, [80, 190], 5.8, 0.38);
        this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0xfef08a, 0xc084fc, [60, 150], 5.0, 0.32);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(60, r * 0.85), 0xc084fc);
        this.spawnDecal(ev.x, ev.y + 4, 'scorch', Math.min(44, r * 0.6), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.5);
        this.triggerZoomPunch(0.02);
        this.triggerHitstop(0.035);
      } else if (kind === 'sandstorm') {
        this.spawnShockwave(ev.x, ev.y, r, 0xf59e0b, 0.42);
        this.spawnShockwave(ev.x, ev.y, r * 0.65, 0xfde68a, 0.32);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'stone_chunk', 0xd97706, 0xfde68a, [55, 145], 4.8, 0.4);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (kind === 'cannon_barrage') {
        this.spawnVolumetricExplosion(ev.x, ev.y, r * 0.85, {
          fireCount: 6,
          smokeCount: 4,
          emberCount: 8,
          decal: 'crater',
          team: ev.team,
        });
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(58, r * 0.85), 0xfacc15);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.2);
        this.addDirectionalKick(0, 1, 5.0);
        this.triggerZoomPunch(0.018);
        this.triggerHitstop(0.028);
      } else if (kind === 'tidal_wave') {
        for (const ox of [-150, 0, 150]) {
          this.spawnGlowFlash(ev.x + ox, ev.y, 0x0ea5e9, 42, 135, 0.38, 0.6, 'glow');
          this.spawnShockwave(ev.x + ox, ev.y, r * 0.56, 0x22d3ee, 0.44);
          this.spawnShockwave(ev.x + ox, ev.y, r * 0.36, 0xe0f2fe, 0.32);
        }
        for (let i = 0; i < 6; i++) {
          const sx = ev.x + ((i / 5) * 2 - 1) * 180;
          this.spawnSmoke(
            sx,
            ev.y + (Math.random() - 0.5) * 18,
            15 + Math.random() * 6,
            i % 2 === 0 ? 0xe0f2fe : 0xbae6fd,
            (Math.random() - 0.5) * 44,
            34 + Math.random() * 38,
            0.55,
            1.7,
            0.6,
            0.52
          );
        }
        this.spawnShapedParticles(ev.x, ev.y, 20, 'frost_crystal', 0x67e8f9, 0x0284c7, [75, 195], 5.4, 0.46);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'slash_shard', 0xe0f2fe, 0x22d3ee, [85, 210], 5.2, 0.4);
        this.spawnComicImpactLines(ev.x, ev.y, 70, 0x67e8f9);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.2);
        this.addDirectionalKick(0, 1, 8.5);
        this.triggerZoomPunch(0.02);
      } else if (kind === 'whirlpool') {
        this.spawnShockwave(ev.x, ev.y, r, 0x22d3ee, 0.46);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'frost_crystal', 0x67e8f9, 0x0e7490, [55, 145], 5.0, 0.42);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.6);
      } else if (kind === 'abyss_geyser') {
        this.spawnShockwave(ev.x, ev.y, r * 1.25, 0x22d3ee, 0.42);
        this.spawnShockwave(ev.x, ev.y, r * 0.8, 0xe0f2fe, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'frost_crystal', 0xe0f2fe, 0x0284c7, [80, 210], 5.8, 0.42);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(62, r * 0.9), 0x67e8f9);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.2);
        this.addDirectionalKick(0, -1, 5.5);
        this.triggerZoomPunch(0.018);
      } else if (kind === 'ink_cloud') {
        this.spawnShockwave(ev.x, ev.y, r, 0xa855f7, 0.44);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'shadow_wisp', 0x7e22ce, 0x0f172a, [55, 145], 5.4, 0.44);
        this.spawnDecal(ev.x, ev.y, 'venom', Math.min(64, r * 0.72), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.4);
      } else if (kind === 'tentacle_whip') {
        this.spawnShockwave(ev.x, ev.y, r * 0.85, 0xfb7185, 0.4);
        this.spawnShapedParticles(ev.x, ev.y, 16, 'slash_shard', 0xfb7185, 0x22d3ee, [85, 215], 5.8, 0.4);
        this.spawnComicImpactLines(ev.x, ev.y, 64, 0xfb7185);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8.2);
        this.addDirectionalKick(0, 1, 6.0);
        this.triggerZoomPunch(0.02);
        this.triggerHitstop(0.03);
      } else if (kind === 'sand_tornado') {
        this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xe9c27b, 0.44);
        this.spawnShockwave(ev.x, ev.y, r * 0.72, 0xf6dfa8, 0.32);
        this.spawnShapedParticles(ev.x, ev.y, 16, 'stone_chunk', 0xd69f52, 0xf6dfa8, [70, 180], 5.4, 0.42);
        this.spawnShapedParticles(ev.x, ev.y, 8, 'slash_shard', 0xf6dfa8, 0xa66e30, [65, 165], 4.8, 0.35);
        for (let i = 0; i < 5; i++) {
          const a = (Math.PI * 2 * i) / 5 + Math.random() * 0.5;
          this.spawnSmoke(
            ev.x + Math.cos(a) * 16,
            ev.y + Math.sin(a) * 10,
            12 + Math.random() * 5,
            i % 2 === 0 ? 0xe9c27b : 0xd69f52,
            Math.cos(a) * 42,
            Math.sin(a) * 24 - 16,
            0.65,
            1.65,
            0.55,
            0.48
          );
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
        this.triggerZoomPunch(0.012);
      } else if (kind === 'sand_gust') {
        this.spawnShockwave(ev.x, ev.y, r * 0.85, 0xf59e0b, 0.46);
        this.spawnShapedParticles(ev.x, ev.y, 16, 'slash_shard', 0xfde68a, 0xd97706, [85, 210], 5.4, 0.42);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.0);
        this.addDirectionalKick(0, 1, 5.2);
      } else if (kind === 'blizzard_gust') {
        this.spawnShockwave(ev.x, ev.y, r * 0.85, 0x38bdf8, 0.46);
        this.spawnShapedParticles(ev.x, ev.y, 18, 'frost_crystal', 0xf0f9ff, 0x38bdf8, [90, 215], 5.2, 0.44);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.6);
        this.addDirectionalKick(0, 1, 4.8);
      } else if (kind === 'toxic_spore_cloud') {
        this.spawnShockwave(ev.x, ev.y, r, 0xa3e635, 0.44);
        this.spawnShockwave(ev.x, ev.y, r * 0.65, 0xc084fc, 0.32);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'venom_drop', 0xa3e635, 0xc084fc, [55, 145], 5.2, 0.42);
        this.spawnDecal(ev.x, ev.y, 'venom', Math.min(62, r * 0.7), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.2);
      } else if (kind === 'root_eruption') {
        this.spawnShockwave(ev.x, ev.y, r, 0x84cc16, 0.42);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'stone_chunk', 0x65a30d, 0xa3e635, [65, 165], 5.4, 0.4);
        this.spawnDecal(ev.x, ev.y, 'crater', Math.min(58, r * 0.65), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
      } else if (kind === 'eclipse_mist') {
        this.spawnShockwave(ev.x, ev.y, r, 0xa855f7, 0.44);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'shadow_wisp', 0xa855f7, 0x6366f1, [50, 140], 5.0, 0.44);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.0);
      } else if (kind === 'shadow_rift') {
        this.spawnShockwave(ev.x, ev.y, r, 0xf43f5e, 0.42);
        this.spawnShockwave(ev.x, ev.y, r * 0.6, 0xc084fc, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'slash_shard', 0xf43f5e, 0xc084fc, [80, 190], 5.5, 0.38);
        this.spawnDecal(ev.x, ev.y, 'claw', Math.min(56, r * 0.65), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.2);
        this.triggerZoomPunch(0.014);
      }
      return;
    }

    if (ev.type === 'flame_geyser') {
      const r = ev.radius ?? 68;
      if (ev.sourceDefId === 'electric_jellyfish') {
        this.spawnShockwave(ev.x, ev.y, r * 1.15, 0x38bdf8, 0.4);
        this.spawnShockwave(ev.x, ev.y, r * 0.78, 0xa855f7, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 14, 'lightning_arc', 0x67e8f9, 0xa855f7, [70, 185], 5.4, 0.36);
        this.spawnShapedParticles(ev.x, ev.y, 8, 'spark_diamond', 0xfef08a, 0x38bdf8, [55, 145], 4.8, 0.32);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(60, r * 0.85), 0x38bdf8);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.triggerZoomPunch(0.015);
        audioEngine.playImpact(ev.x, 'lightning_spear', { heavy: true });
        return;
      }
      if (ev.sourceDefId === 'magma_golem') {
        this.spawnVolumetricExplosion(ev.x, ev.y, r * 0.9, {
          fireCount: 7,
          smokeCount: 4,
          emberCount: 9,
          midColor: 0xef4444,
          decal: 'scorch',
          team: ev.team,
        });
        this.spawnShapedParticles(ev.x, ev.y, 8, 'stone_chunk', 0x7f1d1d, 0x44403c, [55, 155], 5.2, 0.36);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(64, r * 0.85), 0xef4444);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.5);
        this.triggerZoomPunch(0.018);
        this.triggerHitstop(0.03);
        audioEngine.playImpact(ev.x, 'flame_burst', { heavy: true });
        return;
      }
      if (ev.sourceDefId === 'plague_beetle') {
        this.spawnShockwave(ev.x, ev.y, r * 1.15, 0xa3e635, 0.42);
        this.spawnShockwave(ev.x, ev.y, r * 0.78, 0x4ade80, 0.32);
        this.spawnShapedParticles(ev.x, ev.y, 16, 'venom_drop', 0xa3e635, 0x4ade80, [75, 190], 6.0, 0.4);
        this.spawnShapedParticles(ev.x, ev.y, 6, 'stone_chunk', 0x365314, 0xa3e635, [55, 145], 4.8, 0.34);
        this.spawnComicImpactLines(ev.x, ev.y, Math.min(62, r * 0.85), 0xa3e635);
        this.spawnDecal(ev.x, ev.y + 4, 'venom', Math.min(54, r * 0.74), ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 6.8);
        this.triggerZoomPunch(0.016);
        this.triggerHitstop(0.025);
        audioEngine.playImpact(ev.x, 'heavy_crush', { heavy: true });
        return;
      }
      const fireY = ev.sourceDefId === 'drogon' ? ev.y - 34 : ev.y;
      if (ev.sourceDefId === 'drogon') {
        this.spawnGlowFlash(ev.x, ev.y + 4, 0xf97316, 26, 86, 0.34, 0.32, 'glow');
      }
      this.spawnVolumetricExplosion(ev.x, fireY, r * 0.78, {
        fireCount: 5,
        smokeCount: 3,
        emberCount: 6,
        decal: Math.random() < 0.45 ? 'scorch' : 'none',
        team: ev.team,
        flare: false,
      });
      return;
    }

    if (ev.type === 'deploy') {
      const weight = fb?.weight ?? 'medium';
      const weightScale =
        weight === 'colossus' ? 1.45 : weight === 'heavy' ? 1.25 : weight === 'light' ? 0.8 : 1.0;
      const baseR = (ev.radius ?? 26) * weightScale;
      this.spawnShockwave(ev.x, ev.y, baseR * 1.3, teamColor, 0.34);
      this.spawnShockwave(ev.x, ev.y, baseR * 0.9, 0xc8aa6e, 0.26);
      this.spawnShapedParticles(ev.x, ev.y, 8, motif, teamColor, 0xfef08a, [45, 110], 4.8, 0.3);

      const dustCount = weight === 'colossus' ? 5 : weight === 'heavy' ? 4 : weight === 'medium' ? 2 : 1;
      for (let i = 0; i < dustCount; i++) {
        const a = (Math.PI * 2 * i) / Math.max(1, dustCount) + Math.random() * 0.4;
        this.spawnSmoke(
          ev.x + Math.cos(a) * 8,
          ev.y + 4 + Math.sin(a) * 4,
          (weight === 'colossus' ? 9 : 6.5) * weightScale,
          weight === 'light' && ev.sourceDefId === 'elza' ? 0xe0f2fe : 0xa89f91,
          Math.cos(a) * 28 * weightScale,
          Math.sin(a) * 14 - 8,
          0.45,
          1.25,
          0.55,
          0.32
        );
      }
      if (weight === 'colossus' || weight === 'heavy') {
        this.shakeIntensity = Math.max(this.shakeIntensity, weight === 'colossus' ? 3.5 : 2.0);
        this.addDirectionalKick(0, 1, weight === 'colossus' ? 3.2 : 1.6);
      }
      audioEngine.playDeployLand(ev.x, weight);
      return;
    }

    if (ev.type === 'hit') {
      if (ev.isPoison) {
        this.spawnShapedParticles(ev.x, ev.y, 5, 'venom_drop', 0x22c55e, 0x86efac, [35, 85], 4.6, 0.34);
        audioEngine.playPoisonTick(ev.x);
        if (ev.value) {
          this.spawnDamageNumber(ev.x, ev.y, ev.value, false, false, false, true);
        }
        return;
      }

      const heavyHit = (ev.value ?? 0) >= 150;
      audioEngine.playImpact(ev.x, fb?.impactSound ?? 'steel_slash', {
        heavy: heavyHit,
        shielded: ev.shielded,
        isUltimate: ev.isUltimate,
      });

      if (ev.sourceDefId === 'leoy') {
        this.spawnSlash(ev.x, ev.y, ev.isUltimate ? 'leoy_ult' : 'leoy');
        if (ev.isUltimate) {
          this.spawnGlowFlash(ev.x, ev.y, 0x38bdf8, 28, 96, 0.24, 0.76, 'glow');
          this.spawnGlowFlash(ev.x, ev.y, 0xe0f2fe, 18, 62, 0.18, 0.92, 'flare', 2.8);
          this.spawnShapedParticles(ev.x, ev.y, 7, 'lightning_arc', 0x38bdf8, 0xf0f9ff, [75, 175], 5.4, 0.28);
        } else {
          this.spawnGlowFlash(ev.x, ev.y, 0x38bdf8, 16, 48, 0.16, 0.48, 'glow');
        }
        this.spawnShapedParticles(
          ev.x,
          ev.y,
          ev.isUltimate ? 10 : 6,
          motif,
          ev.isUltimate ? 0x38bdf8 : 0x38bdf8,
          ev.isUltimate ? 0xe0f2fe : 0x7dd3fc,
          [60, 155],
          ev.isUltimate ? 5.6 : 4.6,
          0.26
        );
      } else if (ev.sourceDefId === 'lantoin') {
        this.spawnGlowFlash(ev.x, ev.y, 0x10b981, 20, 62, 0.22, 0.58, 'glow');
        this.spawnGlowFlash(ev.x, ev.y, 0xfef08a, 14, 42, 0.18, 0.78, 'flare', 2.4);
        this.spawnShockwave(ev.x, ev.y, 24, 0x34d399, 0.22);
        this.spawnShapedParticles(ev.x, ev.y, 6, 'sanctuary_petal', 0x34d399, 0xfef08a, [45, 115], 4.8, 0.28);
        this.spawnShapedParticles(ev.x, ev.y, 4, 'spark_diamond', 0xfef08a, 0xffffff, [40, 100], 3.8, 0.24);
      } else if (ev.sourceDefId === 'viktor') {
        this.spawnSlash(ev.x, ev.y, 'viktor');
        this.spawnShapedParticles(ev.x, ev.y, 5, motif, accent, secondary, [65, 130], 4.2, 0.22);
      } else if (ev.sourceDefId === 'yso') {
        this.spawnSlash(ev.x, ev.y, 'yso', accent, secondary);
        this.spawnShapedParticles(ev.x, ev.y, 7, motif, accent, secondary, [60, 135], 4.8, 0.26);
      } else if (ev.sourceDefId === 'aleix') {
        this.spawnSlash(ev.x, ev.y, 'aleix', accent, secondary);
        this.spawnShockwave(ev.x, ev.y, 32, accent, 0.26);
        this.spawnGlowFlash(ev.x, ev.y, accent, 24, 78, 0.22, 0.56, 'glow');
        this.spawnGlowFlash(ev.x, ev.y, 0xfef08a, 18, 52, 0.16, 0.8, 'flare', 2.0);
        this.spawnShapedParticles(ev.x, ev.y, 8, motif, accent, secondary, [70, 155], 5.6, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.2);
      } else if (ev.sourceDefId === 'al') {
        this.spawnShockwave(ev.x, ev.y, 26, accent, 0.24);
        this.spawnShapedParticles(ev.x, ev.y, 8, motif, accent, secondary, [70, 150], 5.5, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.4);
      } else if (ev.sourceDefId === 'tagi') {
        this.spawnShockwave(ev.x, ev.y, ev.isUltimate ? 46 : 24, ev.isUltimate ? 0xfacc15 : 0xfef08a, ev.isUltimate ? 0.32 : 0.22);
        this.spawnGlowFlash(ev.x, ev.y, 0xf59e0b, ev.isUltimate ? 32 : 20, ev.isUltimate ? 128 : 68, ev.isUltimate ? 0.34 : 0.22, ev.isUltimate ? 0.85 : 0.58, 'glow');
        this.spawnGlowFlash(ev.x, ev.y, 0xfffbeb, ev.isUltimate ? 34 : 18, ev.isUltimate ? 92 : 46, ev.isUltimate ? 0.26 : 0.16, ev.isUltimate ? 0.98 : 0.86, 'flare', ev.isUltimate ? 2.4 : 3.0);
        if (ev.isUltimate) {
          this.spawnShockwave(ev.x, ev.y, 64, 0xfffbeb, 0.28);
          this.spawnGlowFlash(ev.x, ev.y, 0x38bdf8, 28, 96, 0.28, 0.34, 'glow');
        }
      } else if (ev.sourceDefId === 'antonn') {
        this.spawnGlowFlash(ev.x, ev.y, 0x38bdf8, 22, 72, 0.22, 0.58, 'glow');
        this.spawnGlowFlash(ev.x, ev.y, 0xfef08a, 18, 56, 0.16, 0.82, 'flare', 3.0);
        this.spawnShapedParticles(ev.x, ev.y, 7, motif, accent, secondary, [55, 135], 4.8, 0.26);
      } else if (ev.sourceDefId === 'samael') {
        this.spawnGlowFlash(ev.x, ev.y, 0x3b82f6, 14, 44, 0.16, 0.52, 'glow');
        this.spawnShapedParticles(ev.x, ev.y, 6, 'stone_chunk', 0xe2e8f0, 0x1e3a8a, [60, 145], 5.0, 0.3);
        this.spawnShapedParticles(ev.x, ev.y, 4, 'spark_diamond', 0x93c5fd, 0xf8fafc, [55, 125], 4.2, 0.24);
      } else {
        this.spawnShapedParticles(ev.x, ev.y, 7, motif, accent, secondary, [55, 135], 4.8, 0.26);
      }

      if (ev.sourceDefId !== 'tagi' && (ev.isUltimate || (ev.value ?? 0) >= 220)) {
        const ultRing =
          skinVfx?.accentColor ??
          (ev.sourceDefId === 'saasha'
            ? 0x22c55e
            : ev.sourceDefId === 'antonn'
              ? 0x38bdf8
              : 0xfacc15);
        this.spawnComicImpactLines(ev.x, ev.y, ev.isUltimate ? 48 : 38, ultRing);
      }

      if (ev.isUltimate) {
        if (ev.sourceDefId !== 'tagi') {
          const ultRing =
            ev.sourceDefId === 'saasha'
              ? 0x22c55e
              : ev.sourceDefId === 'antonn'
                ? 0x38bdf8
                : 0xfacc15;
          this.spawnShockwave(ev.x, ev.y, 44, ultRing, 0.3);
          this.spawnShapedParticles(ev.x, ev.y, 10, motif, ultRing, 0xfef9c3, [80, 175], 6.0, 0.32);
        }
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.triggerZoomPunch(0.016);
        this.triggerHitstop(0.03);
      }
      if (ev.shielded) {
        this.spawnShockwave(ev.x, ev.y, 26, 0xcbd5e1, 0.22);
        this.spawnShapedParticles(ev.x, ev.y, 5, 'spark_diamond', 0xe2e8f0, 0x94a3b8, [50, 105], 4.0, 0.22);
      }
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, false, ev.shielded, ev.isUltimate);
      }
      return;
    }

    if (ev.type === 'tower_hit') {
      if (ev.isPoison) {
        this.spawnShapedParticles(ev.x, ev.y, 5, 'venom_drop', 0x22c55e, 0x86efac, [35, 90], 4.8, 0.34);
        audioEngine.playPoisonTick(ev.x);
        if (ev.value) {
          this.spawnDamageNumber(ev.x, ev.y, ev.value, true, false, false, true);
        }
        return;
      }

      audioEngine.playImpact(ev.x, fb?.impactSound ?? 'heavy_crush', {
        heavy: true,
        isUltimate: ev.isUltimate,
        isTower: true,
      });

      this.spawnShapedParticles(ev.x, ev.y, 8, motif, accent, secondary, [65, 135], 5.5, 0.3);
      this.addDirectionalKick(0, ev.team === 0 ? -1 : 1, ev.isUltimate ? 4.5 : 2.2);

      if (ev.isUltimate) {
        const ringCol = ev.sourceDefId === 'antonn' ? 0x38bdf8 : 0xfacc15;
        this.spawnShockwave(ev.x, ev.y, 52, ringCol, 0.34);
        this.spawnComicImpactLines(ev.x, ev.y, 50, ringCol);
        this.triggerZoomPunch(0.015);
      } else if ((ev.value ?? 0) >= 220) {
        this.spawnComicImpactLines(ev.x, ev.y, 40, accent);
      }
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, true, false, ev.isUltimate);
      }
      this.shakeIntensity = Math.max(
        this.shakeIntensity,
        ev.isUltimate
          ? 6.2
          : ev.sourceDefId === 'aleix'
            ? 4.2
            : ev.sourceDefId === 'drogon'
              ? 3.2
              : ev.sourceDefId === 'antonn'
                ? 2.8
                : 2.6
      );
      return;
    }

    if (ev.type === 'splash') {
      this.spawnShockwave(ev.x, ev.y, ev.radius ?? 36, accent, ev.sourceDefId === 'lantoin' ? 0.48 : 0.34);
      if (fb) {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 36) * 0.65, secondary, 0.28);
      }
      this.spawnShapedParticles(
        ev.x,
        ev.y,
        ev.sourceDefId === 'lantoin' ? 14 : 9,
        motif,
        accent,
        secondary,
        ev.sourceDefId === 'lantoin' ? [75, 195] : [55, 135],
        ev.sourceDefId === 'lantoin' ? 5.8 : 4.8,
        ev.sourceDefId === 'lantoin' ? 0.38 : 0.28
      );
      if (ev.sourceDefId === 'lantoin') {
        this.spawnGlowFlash(ev.x, ev.y, 0x10b981, 44, (ev.radius ?? 36) * 2.2, 0.4, 0.65, 'glow');
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
        this.triggerZoomPunch(0.015);
      } else if (ev.sourceDefId === 'samael') {
        const r = ev.radius ?? 56;
        const chargeFactor = Math.max(0, Math.min(1, (r - 42) / 66));
        const teamEdgeColor = ev.team === 0 ? 0x38bdf8 : 0xf43f5e;
        this.spawnGlowFlash(ev.x, ev.y, 0x2563eb, 38, r * 2.35, 0.36, 0.74, 'glow');
        if (chargeFactor >= 0.7) {
          this.spawnGlowFlash(ev.x, ev.y, 0x4f46e5, 48, r * 2.65, 0.44, 0.68, 'glow');
        }
        this.spawnGlowFlash(ev.x, ev.y, 0xe0f2fe, 28, 96 + chargeFactor * 64, 0.26, 0.95, 'flare', 2.4);
        // Exact-radius ground impact perimeter flash so the true damage zone is unmistakably visible
        this.spawnShockwave(ev.x, ev.y, r, teamEdgeColor, 0.36);
        this.spawnShockwave(ev.x, ev.y, r * 0.96, 0xe0f2fe, 0.26);
        this.spawnShockwave(ev.x, ev.y, r * 1.18, 0x1d4ed8, 0.44);
        this.spawnShockwave(ev.x, ev.y, r * 0.56, 0xf8fafc, 0.22);
        this.spawnTectonicCrack(ev.x, ev.y, r * (chargeFactor >= 0.7 ? 0.96 : 0.92), 0.62);
        if (chargeFactor >= 0.7) {
          this.spawnTectonicCrack(ev.x, ev.y, r * 0.84, 0.52);
        }
        this.spawnDebris(
          ev.x,
          ev.y,
          Math.min(18, Math.round(7 + chargeFactor * 11)),
          ev.team,
          0.8 + chargeFactor * 0.35,
          0.78 + chargeFactor * 0.34
        );
        const smokeCnt = 4 + Math.round(chargeFactor * 3);
        for (let i = 0; i < smokeCnt; i++) {
          const a = (Math.PI * 2 * i) / smokeCnt + Math.random() * 0.4;
          this.spawnSmoke(
            ev.x + Math.cos(a) * r * 0.25,
            ev.y + Math.sin(a) * r * 0.14,
            12 + Math.random() * 6 + chargeFactor * 4,
            i % 2 === 0 ? 0x94a3b8 : 0xcbd5e1,
            Math.cos(a) * (48 + chargeFactor * 48),
            Math.sin(a) * 26 - 14,
            0.55,
            1.7,
            0.62,
            0.5 + Math.random() * 0.2
          );
        }
        this.spawnShapedParticles(ev.x, ev.y, 10 + Math.round(chargeFactor * 10), 'stone_chunk', 0xe2e8f0, 0x1e3a8a, [75, 210], 6.0, 0.44);
        this.spawnShapedParticles(ev.x, ev.y, 4 + Math.round(chargeFactor * 5), 'lightning_arc', chargeFactor >= 0.7 ? 0x818cf8 : 0x60a5fa, 0xe0f2fe, [70, 185], 5.2, 0.36);
        this.spawnShapedParticles(ev.x, ev.y, 6 + Math.round(chargeFactor * 4), 'spark_diamond', 0x93c5fd, 0xf8fafc, [60, 160], 4.8, 0.3);
        this.spawnDecal(ev.x, ev.y + 4, 'crater', Math.round(r * 0.8), ev.team);
        this.spawnComicImpactLines(ev.x, ev.y, Math.round(44 + chargeFactor * 36), chargeFactor >= 0.7 ? 0x818cf8 : 0x93c5fd);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5 + chargeFactor * 6.0);
        this.addDirectionalKick(0, 1, 4.5 + chargeFactor * 4.5);
        this.triggerZoomPunch(0.015 + chargeFactor * 0.015);
        this.triggerHitstop(0.025 + chargeFactor * 0.03);
      } else if (ev.sourceDefId === 'drogon') {
        this.spawnVolumetricExplosion(ev.x, ev.y, Math.max(26, ev.radius ?? 30), {
          fireCount: 4,
          smokeCount: 2,
          emberCount: 5,
          decal: Math.random() < 0.35 ? 'scorch' : 'none',
          team: ev.team,
          flare: false,
        });
      }
      return;
    }

    if (ev.type === 'defensive_beam') {
      const startX = ev.fromX ?? ev.x;
      const originOffsetY = def?.behaviors?.beamAttack?.originOffsetY ?? -56;
      const startY = (ev.fromY ?? ev.y) + originOffsetY;
      this.spawnDefensiveBeam(startX, startY, ev.x, ev.y - 10, accent, secondary);
      audioEngine.playDefensiveBeam(startX);
      return;
    }

    if (ev.type === 'death') {
      audioEngine.playDeath(ev.x, fb?.weight ?? 'medium');
      this.spawnShapedParticles(ev.x, ev.y, 11, motif, teamColor, accent, [50, 140], 6.0, 0.42);
      this.spawnShapedParticles(ev.x, ev.y, 5, 'spark_diamond', 0xc8aa6e, 0xfef08a, [30, 85], 4.5, 0.34);
      this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 14) * 1.8, teamColor, 0.28);
      if (ev.sourceDefId === 'desert_obelisk') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 28) * 2.5, 0xf59e0b, 0.42);
        this.spawnDebris(ev.x, ev.y, 12, ev.team, 0.85, 0.9);
        this.spawnShapedParticles(ev.x, ev.y, 12, 'stone_chunk', 0xd97706, 0x78716c, [65, 175], 6.0, 0.45);
        this.spawnDecal(ev.x, ev.y + 4, 'crater', 46, ev.team);
        this.shakeIntensity = Math.max(this.shakeIntensity, 6.5);
      } else if (fb?.groundDecal === 'venom') {
        this.spawnDecal(ev.x, ev.y, 'venom', 22, ev.team);
      }
      return;
    }

    if (ev.type === 'tower_destroy') {
      return;
    }
  }

  private drawTauntTethers(state: GameState): void {
    let anyTaunt = false;
    for (const unit of state.units) {
      if (unit.tauntTimer > 0 && unit.tauntTargetId) {
        anyTaunt = true;
        break;
      }
    }
    if (!anyTaunt) {
      if (this.tauntTethersDrawn) {
        this.tauntTethersGfx.clear();
        this.tauntTethersDrawn = false;
      }
      return;
    }

    this.tauntTethersGfx.clear();
    this.tauntTethersDrawn = true;
    let unitMap: Map<string, (typeof state.units)[number]> | null = null;

    for (const unit of state.units) {
      if (unit.tauntTimer <= 0 || !unit.tauntTargetId) continue;
      if (!unitMap) {
        unitMap = new Map();
        for (const u of state.units) unitMap.set(u.id, u);
      }
      const target = unitMap.get(unit.tauntTargetId);
      if (!target || target.hp <= 0) continue;

      const x1 = unit.x;
      const y1 = unit.y - 12;
      const x2 = target.x;
      const y2 = target.y - 16;
      const pulse = 0.45 + 0.35 * Math.sin(state.elapsed * 14);
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - 10;

      // Soft pulsing energy beads flowing toward the taunting target (no harsh solid line)
      const beads = 5;
      for (let i = 1; i <= beads; i++) {
        const rawT = (i / (beads + 1) + state.elapsed * 0.9) % 1;
        const inv = 1 - rawT;
        const bx = inv * inv * x1 + 2 * inv * rawT * mx + rawT * rawT * x2;
        const by = inv * inv * y1 + 2 * inv * rawT * my + rawT * rawT * y2;
        this.tauntTethersGfx
          .circle(bx, by, 3.4)
          .fill({ color: 0xf97316, alpha: pulse * 0.55 })
          .circle(bx, by, 1.8)
          .fill({ color: 0xfef08a, alpha: pulse * 0.9 });
      }
    }
  }

  update(state: GameState, dt: number, frozenByHitstop = false): VfxUpdateResult {
    if (state.projectiles.length > 0 || this.projectilesDrawn) {
      this.projectilesGfx.clear();
      this.projectilesDrawn = state.projectiles.length > 0;
    }
    if (this.groundTelegraphsDrawn) {
      this.groundTelegraphGfx.clear();
      this.groundTelegraphsDrawn = false;
    }
    const emitTrail = !frozenByHitstop && this.trailCooldown <= 0;
    if (!frozenByHitstop) {
      if (this.trailCooldown <= 0) {
        this.trailCooldown = 0.045;
      } else {
        this.trailCooldown -= dt;
      }
    }
    const activeLightIds = new Set<string>();
    const activeBoulderIds = new Set<string>();
    for (const proj of state.projectiles) {
      const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);

      if (emitTrail) {
        if (proj.style === 'drogon_fireball') {
          this.spawnFireBurst(
            proj.x - dx * 6,
            proj.y - dy * 6,
            6.5,
            0xf97316,
            -dx * 22 + (Math.random() - 0.5) * 18,
            -dy * 22 - 14 + (Math.random() - 0.5) * 12,
            0.55,
            1.25,
            0.22
          );
          if (Math.random() < 0.55) {
            this.spawnSmoke(
              proj.x - dx * 12,
              proj.y - dy * 12,
              5.5,
              0x78716c,
              -dx * 10,
              -dy * 10 - 16,
              0.45,
              1.35,
              0.38,
              0.36
            );
          }
        } else if (proj.style === 'drogon_flame_jet') {
          this.spawnFireBurst(
            proj.x - dx * 10,
            proj.y - dy * 10,
            9.5,
            0xf97316,
            -dx * 48 + (Math.random() - 0.5) * 32,
            -dy * 48 + (Math.random() - 0.5) * 32,
            0.52,
            1.4,
            0.24
          );
        } else if (proj.style === 'tagi_orb') {
          this.spawnGlowFlash(proj.x - dx * 6, proj.y - dy * 6, 0xfacc15, 14, 24, 0.16, 0.36, 'glow');
          if (Math.random() < 0.35) {
            this.spawnGlowFlash(
              proj.x - dx * 8 + (Math.random() - 0.5) * 6,
              proj.y - dy * 8 + (Math.random() - 0.5) * 6,
              0xfffbeb,
              8,
              14,
              0.14,
              0.62,
              'flare',
              (Math.random() - 0.5) * 6
            );
          }
        } else if (proj.style === 'tagi_ult_orb') {
          this.spawnGlowFlash(proj.x - dx * 10, proj.y - dy * 10, 0xfacc15, 28, 54, 0.22, 0.52, 'glow');
          if (Math.random() < 0.55) {
            this.spawnGlowFlash(
              proj.x - dx * 12 + (Math.random() - 0.5) * 14,
              proj.y - dy * 12 + (Math.random() - 0.5) * 14,
              0xfffbeb,
              14,
              26,
              0.18,
              0.78,
              'flare',
              (Math.random() - 0.5) * 5
            );
          }
        } else if (proj.style === 'antonn_spear') {
          this.spawnShapedParticles(proj.x - dx * 10, proj.y - dy * 10, 1, 'lightning_arc', 0x38bdf8, 0xfef08a, [16, 42], 4.0, 0.18);
        } else if (proj.style === 'samael_boulder') {
          const bScale = proj.boulderScale ?? 1.0;
          const origin = this.boulderOrigins.get(proj.id);
          let arcH = 14 * bScale;
          if (origin) {
            const remDist = Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y);
            const prog = Math.max(0, Math.min(1, 1 - remDist / origin.totalDist));
            arcH = Math.sin(prog * Math.PI) * (20 + 16 * bScale);
          }
          const by = proj.y - arcH;
          this.spawnGlowFlash(proj.x - dx * 8, by - dy * 8, 0x3b82f6, 16, 34, 0.18, 0.42, 'glow');
          if (Math.random() < 0.75) {
            this.spawnSmoke(
              proj.x - dx * 12,
              by - dy * 12,
              6.5 * bScale,
              Math.random() < 0.5 ? 0x94a3b8 : 0xcbd5e1,
              -dx * 16 + (Math.random() - 0.5) * 14,
              -dy * 16 - 10,
              0.45,
              1.35,
              0.42,
              0.32
            );
          }
          if (Math.random() < 0.45) {
            this.spawnShapedParticles(
              proj.x - dx * 10,
              by - dy * 10,
              1,
              Math.random() < 0.5 ? 'stone_chunk' : 'lightning_arc',
              0x93c5fd,
              0xe0f2fe,
              [18, 48],
              3.8,
              0.2
            );
          }
        } else if (proj.style === 'samael_shard' && Math.random() < 0.35) {
          this.spawnShapedParticles(
            proj.x - dx * 6,
            proj.y - dy * 6,
            1,
            'spark_diamond',
            0x93c5fd,
            0xf8fafc,
            [12, 32],
            3.2,
            0.16
          );
        } else if (proj.style === 'elza_frost' && Math.random() < 0.45) {
          this.spawnShapedParticles(proj.x - dx * 6, proj.y - dy * 6, 1, 'frost_crystal', 0xe0f2fe, 0x7dd3fc, [12, 34], 3.4, 0.22);
        } else if (proj.style === 'lantoin_vortex_orb') {
          this.spawnGlowFlash(proj.x - dx * 6, proj.y - dy * 6, 0x10b981, 16, 32, 0.22, 0.42, 'glow');
        } else if ((proj.style === 'tower_shell' || proj.style === 'pirate_cannonball') && Math.random() < 0.65) {
          this.spawnSmoke(
            proj.x - dx * 10,
            proj.y - dy * 10,
            4.5,
            0x78716c,
            (Math.random() - 0.5) * 10,
            -12,
            0.4,
            1.15,
            0.34,
            0.28
          );
        }
      }

      if (proj.style === 'tower_shell') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 5, alpha: 0.55 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6.5)
          .fill({ color: proj.team === 0 ? 0xfacc15 : 0xf87171 })
          .stroke({ color: INK, width: 2 });
        this.projectilesGfx.circle(proj.x - 1, proj.y - 1, 2.6).fill({ color: 0xfef9c3 });
      } else if (proj.style === 'drogon_flame_jet') {
        const nx = -dy;
        const ny = dx;
        const flicker = 1 + 0.16 * Math.sin(state.elapsed * 32 + proj.x * 0.2);

        const outerTail = 64;
        const outerW = 14 * flicker;
        this.projectilesGfx
          .poly([
            proj.x + dx * 12,
            proj.y + dy * 12,
            proj.x - dx * outerTail * 0.35 + nx * outerW,
            proj.y - dy * outerTail * 0.35 + ny * outerW,
            proj.x - dx * outerTail,
            proj.y - dy * outerTail,
            proj.x - dx * outerTail * 0.35 - nx * outerW,
            proj.y - dy * outerTail * 0.35 - ny * outerW,
          ])
          .fill({ color: 0xdc2626, alpha: 0.78 })
          .stroke({ color: 0xf97316, width: 2.2, alpha: 0.9 });

        const midTail = 46;
        const midW = 9.5 * flicker;
        this.projectilesGfx
          .poly([
            proj.x + dx * 9,
            proj.y + dy * 9,
            proj.x - dx * midTail * 0.32 + nx * midW,
            proj.y - dy * midTail * 0.32 + ny * midW,
            proj.x - dx * midTail,
            proj.y - dy * midTail,
            proj.x - dx * midTail * 0.32 - nx * midW,
            proj.y - dy * midTail * 0.32 - ny * midW,
          ])
          .fill({ color: 0xf97316, alpha: 0.92 });

        const coreTail = 28;
        const coreW = 5 * flicker;
        this.projectilesGfx
          .poly([
            proj.x + dx * 6,
            proj.y + dy * 6,
            proj.x - dx * coreTail * 0.3 + nx * coreW,
            proj.y - dy * coreTail * 0.3 + ny * coreW,
            proj.x - dx * coreTail,
            proj.y - dy * coreTail,
            proj.x - dx * coreTail * 0.3 - nx * coreW,
            proj.y - dy * coreTail * 0.3 - ny * coreW,
          ])
          .fill({ color: 0xfef9c3 });
      } else if (proj.style === 'drogon_fireball') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xef4444, width: 7, alpha: 0.65 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 12, proj.y - dy * 12)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 4, alpha: 0.85 });
        this.projectilesGfx.circle(proj.x, proj.y, 9.5).stroke({ color: 0xf97316, width: 2.2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6.2)
          .fill({ color: 0xdc2626 })
          .stroke({ color: INK, width: 1.6 });
        this.projectilesGfx.circle(proj.x, proj.y, 3.0).fill({ color: 0xfef9c3 });
      } else if (proj.style === 'tagi_orb') {
        activeLightIds.add(proj.id);
        this.updateLightProjectile(proj.id, proj.x, proj.y, angle, state.elapsed, false);
      } else if (proj.style === 'tagi_ult_orb') {
        activeLightIds.add(proj.id);
        this.updateLightProjectile(proj.id, proj.x, proj.y, angle, state.elapsed, true);
      } else if (proj.style === 'batys_kunai') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 15, proj.y - dy * 15)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.55 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 6.5,
            proj.y + dy * 6.5,
            proj.x - dx * 1.5 + nx * 3.2,
            proj.y - dy * 1.5 + ny * 3.2,
            proj.x - dx * 4.5,
            proj.y - dy * 4.5,
            proj.x - dx * 1.5 - nx * 3.2,
            proj.y - dy * 1.5 - ny * 3.2,
          ])
          .fill({ color: 0xe2e8f0 })
          .stroke({ color: INK, width: 1.4 });
        this.projectilesGfx
          .circle(proj.x - dx * 6.2, proj.y - dy * 6.2, 2.0)
          .stroke({ color: 0x93c5fd, width: 1.4 });
      } else if (proj.style === 'samael_shard') {
        const nx = -dy;
        const ny = dx;
        // Layered indigo/sky comet trail
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x1e3a8a, width: 5.5, alpha: 0.42, cap: 'round' })
          .moveTo(proj.x - dx * 14, proj.y - dy * 14)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x60a5fa, width: 2.6, alpha: 0.8, cap: 'round' });
        // Dual-tone faceted quartz lance
        this.projectilesGfx
          .poly([
            proj.x + dx * 10.5,
            proj.y + dy * 10.5,
            proj.x + nx * 4.8,
            proj.y + ny * 4.8,
            proj.x - dx * 6.5,
            proj.y - dy * 6.5,
            proj.x - nx * 4.8,
            proj.y - ny * 4.8,
          ])
          .fill({ color: 0x94a3b8 })
          .stroke({ color: INK, width: 1.6 })
          .poly([
            proj.x + dx * 10.5,
            proj.y + dy * 10.5,
            proj.x - dx * 6.5,
            proj.y - dy * 6.5,
            proj.x - nx * 4.8,
            proj.y - ny * 4.8,
          ])
          .fill({ color: 0xf8fafc })
          .moveTo(proj.x + dx * 7.5, proj.y + dy * 7.5)
          .lineTo(proj.x - dx * 4.5, proj.y - dy * 4.5)
          .stroke({ color: 0x38bdf8, width: 1.6, alpha: 0.92, cap: 'round' });
      } else if (proj.style === 'samael_boulder') {
        activeBoulderIds.add(proj.id);
        let origin = this.boulderOrigins.get(proj.id);
        if (!origin) {
          origin = {
            startX: proj.x,
            startY: proj.y,
            totalDist: Math.max(40, Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y)),
          };
          this.boulderOrigins.set(proj.id, origin);
        }
        const remDist = Math.hypot(proj.targetX - proj.x, proj.targetY - proj.y);
        const prog = Math.max(0, Math.min(1, 1 - remDist / origin.totalDist));
        const sinArc = Math.sin(prog * Math.PI);
        const bScale = proj.boulderScale ?? 1.0;
        const br = 12 * bScale;
        const arcH = sinArc * (20 + 16 * bScale);
        const bx = proj.x;
        const by = proj.y - arcH;
        const nx = -dy;
        const ny = dx;
        const rot = state.elapsed * 5.6;

        // 0. Ground Arcane Gravity Impact Zone telegraph at exact splashRadius (renders under units)
        if (proj.splashRadius > 0) {
          this.groundTelegraphsDrawn = true;
          const R = proj.splashRadius;
          const tx = proj.targetX;
          const ty = proj.targetY;
          const chargeIntensity =
            proj.chargeRatio ?? Math.max(0, Math.min(1, (R - 42) / 66));
          const isAlly = proj.team === 0;
          const fillCol = isAlly
            ? chargeIntensity >= 0.7
              ? 0x312e81
              : 0x1e3a8a
            : 0x881337;
          const edgeCol = isAlly
            ? chargeIntensity >= 0.7
              ? 0x818cf8
              : 0x38bdf8
            : 0xf43f5e;
          const pulseCol = isAlly ? 0xe0f2fe : 0xfda4af;

          // Translucent area fill matching exact damage radius
          this.groundTelegraphGfx
            .circle(tx, ty, R)
            .fill({
              color: fillCol,
              alpha: 0.11 + prog * 0.15 + chargeIntensity * 0.06,
            });

          // Crisp dark-inked outer contrast ring + luminous perimeter boundary at exact radius R
          this.groundTelegraphGfx
            .circle(tx, ty, R)
            .stroke({ color: INK, width: 3.4, alpha: 0.45 })
            .circle(tx, ty, R)
            .stroke({
              color: edgeCol,
              width: 2.0 + chargeIntensity * 0.9,
              alpha: 0.72 + prog * 0.24,
            });

          // 4 slowly rotating arcane rune arcs just inside R
          for (let seg = 0; seg < 4; seg++) {
            const sa = state.elapsed * 1.6 + (Math.PI * 0.5) * seg;
            this.groundTelegraphGfx
              .arc(tx, ty, R * 0.92, sa, sa + 0.65)
              .stroke({
                color: pulseCol,
                width: 1.5,
                alpha: 0.55 + prog * 0.3,
                cap: 'round',
              });
          }

          // 4 cardinal inward-pointing diamond markers at N/S/E/W
          const mLen = 6 + chargeIntensity * 3;
          const mHalf = 3.2;
          for (let c = 0; c < 4; c++) {
            const ca = (Math.PI * 0.5) * c;
            const cosC = Math.cos(ca);
            const sinC = Math.sin(ca);
            const pxC = -sinC;
            const pyC = cosC;
            const ox = tx + cosC * R;
            const oy = ty + sinC * R;
            this.groundTelegraphGfx
              .poly([
                ox + cosC * 2,
                oy + sinC * 2,
                ox - cosC * (mLen * 0.45) + pxC * mHalf,
                oy - sinC * (mLen * 0.45) + pyC * mHalf,
                ox - cosC * mLen,
                oy - sinC * mLen,
                ox - cosC * (mLen * 0.45) - pxC * mHalf,
                oy - sinC * (mLen * 0.45) - pyC * mHalf,
              ])
              .fill({ color: pulseCol, alpha: 0.88 })
              .stroke({ color: INK, width: 1.1, alpha: 0.7 });
          }

          // Expanding timing pulse ring converging onto the exact perimeter at impact
          const rInner = R * (0.16 + prog * 0.84);
          this.groundTelegraphGfx
            .circle(tx, ty, rInner)
            .stroke({
              color: pulseCol,
              width: 1.8 + prog * 1.0,
              alpha: 0.45 + prog * 0.45,
            });

          // Subtle epicenter crossed diamond reticle
          const retR = 5.5;
          this.groundTelegraphGfx
            .poly([tx, ty - retR, tx + retR, ty, tx, ty + retR, tx - retR, ty])
            .stroke({ color: pulseCol, width: 1.3, alpha: 0.65 })
            .moveTo(tx - retR * 1.5, ty)
            .lineTo(tx + retR * 1.5, ty)
            .moveTo(tx, ty - retR * 1.5)
            .lineTo(tx, ty + retR * 1.5)
            .stroke({ color: edgeCol, width: 1.1, alpha: 0.55 });
        }

        // 1. Grounded dark shadow shrinking & softening near apex
        const shRx = br * (1.05 - 0.22 * sinArc);
        this.projectilesGfx
          .ellipse(proj.x, proj.y + 6, shRx, shRx * 0.48)
          .fill({ color: 0x0f172a, alpha: 0.36 - 0.1 * sinArc });

        // 2. Multi-layer swirling comet wake & crackling lightning ribbon
        this.projectilesGfx
          .moveTo(bx - dx * (28 * bScale), by - dy * (28 * bScale))
          .lineTo(bx, by)
          .stroke({ color: 0x1e3a8a, width: Math.max(6, br * 1.25), alpha: 0.38, cap: 'round' })
          .moveTo(bx - dx * (18 * bScale), by - dy * (18 * bScale))
          .lineTo(bx, by)
          .stroke({ color: 0x38bdf8, width: Math.max(3, br * 0.56), alpha: 0.65, cap: 'round' });
        const wave = Math.sin(state.elapsed * 28 + proj.x * 0.2) * (4.5 * bScale);
        this.projectilesGfx
          .moveTo(bx - dx * (24 * bScale), by - dy * (24 * bScale))
          .lineTo(bx - dx * (14 * bScale) + nx * wave, by - dy * (14 * bScale) + ny * wave)
          .lineTo(bx - dx * (6 * bScale) - nx * wave * 0.7, by - dy * (6 * bScale) - ny * wave * 0.7)
          .lineTo(bx, by)
          .stroke({ color: 0xe0f2fe, width: Math.max(1.4, br * 0.14), alpha: 0.88, cap: 'round', join: 'round' });

        // 3. Leading kinetic Mach shock-crescent
        const noseX = bx + dx * br * 0.92;
        const noseY = by + dy * br * 0.92;
        this.projectilesGfx
          .arc(noseX - dx * br * 0.45, noseY - dy * br * 0.45, br * 1.12, angle - 0.95, angle + 0.95)
          .stroke({ color: bScale >= 1.45 ? 0x818cf8 : 0x93c5fd, width: Math.max(2.6, br * 0.24), alpha: 0.72, cap: 'round' })
          .arc(noseX - dx * br * 0.35, noseY - dy * br * 0.35, br * 1.02, angle - 0.72, angle + 0.72)
          .stroke({ color: 0xf8fafc, width: Math.max(1.4, br * 0.12), alpha: 0.92, cap: 'round' });

        // 3b. Indigo-violet corona aura behind high-charge boulders
        if (bScale >= 1.45) {
          this.projectilesGfx
            .circle(bx, by, br * 1.45)
            .fill({ color: 0x312e81, alpha: 0.26 })
            .circle(bx, by, br * 1.18)
            .fill({ color: 0x6366f1, alpha: 0.24 });
        }

        // 4. Spinning sculpted multi-faceted quartz boulder
        this.drawFacetedRockGfx(this.projectilesGfx, bx, by, br, rot, 1.0);

        // 5. Orbiting mini-rock fragments (5 for cataclysmic high-charge boulders, 3 otherwise)
        const fragCount = bScale >= 1.45 ? 5 : 3;
        for (let k = 0; k < fragCount; k++) {
          const oa = state.elapsed * 7.2 + (Math.PI * 2 * k) / fragCount;
          const ox = bx + Math.cos(oa) * (br * 1.38);
          const oy = by + Math.sin(oa) * (br * 0.95);
          const fs = Math.max(2.4, 3.2 * bScale);
          this.projectilesGfx
            .poly([ox, oy - fs, ox + fs * 0.85, oy, ox, oy + fs, ox - fs * 0.85, oy])
            .fill({ color: k === 0 ? 0xf8fafc : 0xcbd5e1 })
            .stroke({ color: INK, width: 1.1 });
        }
      } else if (proj.style === 'saasha_arrow' || proj.style === 'saasha_poison_arrow') {
        const isPoisonArrow = proj.style === 'saasha_poison_arrow';
        const nx = -dy;
        const ny = dx;

        if (isPoisonArrow) {
          this.projectilesGfx
            .moveTo(proj.x - dx * 28, proj.y - dy * 28)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0x22c55e, width: 7.5, alpha: 0.45 });
          this.projectilesGfx
            .moveTo(proj.x - dx * 18, proj.y - dy * 18)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0x86efac, width: 3.5, alpha: 0.85 });
        } else {
          this.projectilesGfx
            .moveTo(proj.x - dx * 16, proj.y - dy * 16)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0xa7f3d0, width: 2.5, alpha: 0.45 });
        }

        this.projectilesGfx
          .moveTo(proj.x - dx * 14, proj.y - dy * 14)
          .lineTo(proj.x, proj.y)
          .stroke({ color: isPoisonArrow ? 0x166534 : 0x785a28, width: 2.8 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 14 + nx * 3.5, proj.y - dy * 14 + ny * 3.5)
          .lineTo(proj.x - dx * 10, proj.y - dy * 10)
          .lineTo(proj.x - dx * 14 - nx * 3.5, proj.y - dy * 14 - ny * 3.5)
          .stroke({ color: isPoisonArrow ? 0x4ade80 : 0x34d399, width: 2 });

        this.projectilesGfx
          .poly([
            proj.x + dx * 6,
            proj.y + dy * 6,
            proj.x - dx * 2 + nx * 4,
            proj.y - dy * 2 + ny * 4,
            proj.x - dx * 2 - nx * 4,
            proj.y - dy * 2 - ny * 4,
          ])
          .fill({ color: isPoisonArrow ? 0xd9f99d : 0xe2e8f0 })
          .stroke({ color: isPoisonArrow ? 0x15803d : INK, width: 1.5 });
      } else if (proj.style === 'boss_spike') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 34, proj.y - dy * 34)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xdc2626, width: 10, alpha: 0.48 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 24, proj.y - dy * 24)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfacc15, width: 4.5, alpha: 0.8 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 16,
            proj.y + dy * 16,
            proj.x - dx * 10 + nx * 8.5,
            proj.y - dy * 10 + ny * 8.5,
            proj.x - dx * 4,
            proj.y - dy * 4,
            proj.x - dx * 10 - nx * 8.5,
            proj.y - dy * 10 - ny * 8.5,
          ])
          .fill({ color: 0xcbd5e1 })
          .stroke({ color: INK, width: 2.6 });
        this.projectilesGfx
          .circle(proj.x + dx * 5, proj.y + dy * 5, 3.8)
          .fill({ color: 0xfef08a });
      } else if (proj.style === 'boss_ballista') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 44, proj.y - dy * 44)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 12, alpha: 0.48 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 30, proj.y - dy * 30)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfacc15, width: 5, alpha: 0.85 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x78350f, width: 4.8 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 18,
            proj.y + dy * 18,
            proj.x - dx * 8 + nx * 9.5,
            proj.y - dy * 8 + ny * 9.5,
            proj.x - dx * 3,
            proj.y - dy * 3,
            proj.x - dx * 8 - nx * 9.5,
            proj.y - dy * 8 - ny * 9.5,
          ])
          .fill({ color: 0x38bdf8 })
          .stroke({ color: INK, width: 2.8 });
        this.projectilesGfx
          .circle(proj.x + dx * 6, proj.y + dy * 6, 4.2)
          .fill({ color: 0xfef08a });
      } else if (proj.style === 'goblin_spear') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 15, proj.y - dy * 15)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x78350f, width: 3.2 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 7,
            proj.y + dy * 7,
            proj.x - dx * 2 + nx * 4,
            proj.y - dy * 2 + ny * 4,
            proj.x - dx * 2 - nx * 4,
            proj.y - dy * 2 - ny * 4,
          ])
          .fill({ color: 0xfef3c7 })
          .stroke({ color: INK, width: 1.5 });
      } else if (proj.style === 'dwarf_bolt') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x38bdf8, width: 4.5, alpha: 0.45 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 13, proj.y - dy * 13)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x475569, width: 3.2 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 8,
            proj.y + dy * 8,
            proj.x - dx * 2 + nx * 4.5,
            proj.y - dy * 2 + ny * 4.5,
            proj.x - dx * 2 - nx * 4.5,
            proj.y - dy * 2 - ny * 4.5,
          ])
          .fill({ color: 0x67e8f9 })
          .stroke({ color: INK, width: 1.6 });
      } else if (proj.style === 'desert_curse') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 18, proj.y - dy * 18)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf59e0b, width: 6, alpha: 0.45 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 7)
          .fill({ color: 0xd97706 })
          .stroke({ color: INK, width: 2 })
          .circle(proj.x, proj.y, 3.5)
          .fill({ color: 0xfef08a });
      } else if (proj.style === 'pirate_cannonball') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 5, alpha: 0.5 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6.8)
          .fill({ color: 0x1e293b })
          .stroke({ color: INK, width: 2.2 })
          .circle(proj.x - 1.8, proj.y - 1.8, 2.2)
          .fill({ color: 0xfb923c });
      } else if (proj.style === 'abyss_ray_bolt') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x06b6d4, width: 5, alpha: 0.55 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.5)
          .fill({ color: 0x22d3ee })
          .stroke({ color: INK, width: 1.8 })
          .circle(proj.x, proj.y, 2.5)
          .fill({ color: 0xe0f2fe });
      } else if (proj.style === 'sand_quill') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf59e0b, width: 4.5, alpha: 0.55 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 8,
            proj.y + dy * 8,
            proj.x - dx * 7 + nx * 4,
            proj.y - dy * 7 + ny * 4,
            proj.x - dx * 4,
            proj.y - dy * 4,
            proj.x - dx * 7 - nx * 4,
            proj.y - dy * 7 - ny * 4,
          ])
          .fill({ color: 0xfef08a })
          .stroke({ color: INK, width: 1.8 });
      } else if (proj.style === 'antonn_spear') {
        const nx = -dy;
        const ny = dx;

        this.projectilesGfx
          .moveTo(proj.x - dx * 34, proj.y - dy * 34)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x38bdf8, width: 5, alpha: 0.48 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 24, proj.y - dy * 24)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xe0f2fe, width: 2.2, alpha: 0.8 });

        this.projectilesGfx
          .moveTo(proj.x - dx * 32, proj.y - dy * 32)
          .lineTo(proj.x - dx * 2, proj.y - dy * 2)
          .stroke({ color: INK, width: 5.5 })
          .moveTo(proj.x - dx * 32, proj.y - dy * 32)
          .lineTo(proj.x - dx * 2, proj.y - dy * 2)
          .stroke({ color: 0xd4af37, width: 3.4 });

        this.projectilesGfx
          .poly([
            proj.x + dx * 10,
            proj.y + dy * 10,
            proj.x - dx * 4 + nx * 5.2,
            proj.y - dy * 4 + ny * 5.2,
            proj.x - dx * 1.5,
            proj.y - dy * 1.5,
            proj.x - dx * 4 - nx * 5.2,
            proj.y - dy * 4 - ny * 5.2,
          ])
          .fill({ color: 0xfef08a })
          .stroke({ color: INK, width: 1.8 });
      } else if (proj.style === 'lantoin_vortex_orb') {
        const nx = -dy;
        const ny = dx;
        const pulse = 1 + 0.12 * Math.sin(state.elapsed * 22);
        const rot = state.elapsed * 5.6;
        // Double sillage émeraude & or en spirale
        this.projectilesGfx
          .moveTo(proj.x - dx * 42, proj.y - dy * 42)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x059669, width: 20, alpha: 0.36, cap: 'round' })
          .moveTo(proj.x - dx * 30, proj.y - dy * 30)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x34d399, width: 10, alpha: 0.72, cap: 'round' })
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfef08a, width: 3.6, alpha: 0.92, cap: 'round' });
        // Halo lumineux + étoile sacrée dorée en rotation
        this.projectilesGfx
          .circle(proj.x, proj.y, 21 * pulse)
          .fill({ color: 0x10b981, alpha: 0.2 })
          .stroke({ color: 0xfef08a, width: 2.4, alpha: 0.92 });
        for (let i = 0; i < 8; i++) {
          const a = rot + (Math.PI * i) / 4;
          const sr = i % 2 === 0 ? 18 * pulse : 7.5 * pulse;
          STAR_PTS_SCRATCH[i * 2] = proj.x + Math.cos(a) * sr;
          STAR_PTS_SCRATCH[i * 2 + 1] = proj.y + Math.sin(a) * sr;
        }
        this.projectilesGfx
          .poly(STAR_PTS_SCRATCH)
          .fill({ color: 0xfef08a, alpha: 0.75 })
          .circle(proj.x, proj.y, 11.5 * pulse)
          .fill({ color: 0x10b981 })
          .stroke({ color: INK, width: 2.0 })
          .circle(proj.x, proj.y, 5.5 * pulse)
          .fill({ color: 0xfef9c3 });
        // 2 pétales runiques orbitaux
        for (let k = 0; k < 2; k++) {
          const wa = state.elapsed * 9 + k * Math.PI;
          const ox = proj.x - dx * 12 + nx * Math.sin(wa) * 14;
          const oy = proj.y - dy * 12 + ny * Math.sin(wa) * 14;
          this.projectilesGfx
            .circle(ox, oy, 3.0)
            .fill({ color: k === 0 ? 0xfef08a : 0x6ee7b7, alpha: 0.95 });
        }
      } else if (proj.style === 'lantoin_heal') {
        const nx = -dy;
        const ny = dx;
        const wave = Math.sin(state.elapsed * 18 + proj.x * 0.08) * 5.5;
        const pulse = 1 + 0.1 * Math.sin(state.elapsed * 16);
        // Double ruban soyeux émeraude et or
        this.projectilesGfx
          .moveTo(proj.x - dx * 26, proj.y - dy * 26)
          .quadraticCurveTo(
            proj.x - dx * 13 + nx * wave,
            proj.y - dy * 13 + ny * wave,
            proj.x,
            proj.y
          )
          .stroke({ color: 0x34d399, width: 7.5, alpha: 0.45, cap: 'round' })
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .quadraticCurveTo(
            proj.x - dx * 11 - nx * wave,
            proj.y - dy * 11 - ny * wave,
            proj.x,
            proj.y
          )
          .stroke({ color: 0xfef08a, width: 3.0, alpha: 0.85, cap: 'round' });
        // Orbe de lanterne de soin dorée + halo rayonnant
        this.projectilesGfx
          .circle(proj.x, proj.y, 11.5 * pulse)
          .fill({ color: 0x10b981, alpha: 0.22 })
          .stroke({ color: 0xfef08a, width: 1.8, alpha: 0.9 })
          .poly([
            proj.x + dx * 7.5,
            proj.y + dy * 7.5,
            proj.x + nx * 4.5,
            proj.y + ny * 4.5,
            proj.x - dx * 6.5,
            proj.y - dy * 6.5,
            proj.x - nx * 4.5,
            proj.y - ny * 4.5,
          ])
          .fill({ color: 0x4ade80 })
          .stroke({ color: INK, width: 1.4 })
          .circle(proj.x, proj.y, 2.8)
          .fill({ color: 0xffffff });
      } else if (proj.style === 'lantoin_bolt') {
        const nx = -dy;
        const ny = dx;
        const wave = Math.sin(state.elapsed * 22 + proj.y * 0.1) * 4.8;
        const rot = state.elapsed * 8.5;
        // Sillage comète magique émeraude + filament doré ondulant
        this.projectilesGfx
          .moveTo(proj.x - dx * 28, proj.y - dy * 28)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x059669, width: 9.5, alpha: 0.34, cap: 'round' })
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .quadraticCurveTo(
            proj.x - dx * 11 + nx * wave,
            proj.y - dy * 11 + ny * wave,
            proj.x,
            proj.y
          )
          .stroke({ color: 0x34d399, width: 4.8, alpha: 0.78, cap: 'round' })
          .moveTo(proj.x - dx * 18, proj.y - dy * 18)
          .quadraticCurveTo(
            proj.x - dx * 9 - nx * wave,
            proj.y - dy * 9 - ny * wave,
            proj.x,
            proj.y
          )
          .stroke({ color: 0xfef08a, width: 2.2, alpha: 0.92, cap: 'round' });
        // Couronne runique dorée + cristal émeraude élancé encré + cœur incandescent
        this.projectilesGfx
          .circle(proj.x, proj.y, 10.5)
          .fill({ color: 0x10b981, alpha: 0.2 })
          .stroke({ color: 0xfef08a, width: 1.6, alpha: 0.85 })
          .poly([
            proj.x + dx * 10.5,
            proj.y + dy * 10.5,
            proj.x + nx * 5.0,
            proj.y + ny * 5.0,
            proj.x - dx * 7.5,
            proj.y - dy * 7.5,
            proj.x - nx * 5.0,
            proj.y - ny * 5.0,
          ])
          .fill({ color: 0x10b981 })
          .stroke({ color: INK, width: 1.6 })
          .poly([
            proj.x + dx * 6.2,
            proj.y + dy * 6.2,
            proj.x + nx * 2.4,
            proj.y + ny * 2.4,
            proj.x - dx * 4.2,
            proj.y - dy * 4.2,
            proj.x - nx * 2.4,
            proj.y - ny * 2.4,
          ])
          .fill({ color: 0xfef9c3 });
        // Étincelles satellites en rotation
        for (let k = 0; k < 2; k++) {
          const sa = rot + k * Math.PI;
          const sx = proj.x + Math.cos(sa) * 9.5;
          const sy = proj.y + Math.sin(sa) * 9.5;
          this.projectilesGfx
            .circle(sx, sy, 2.0)
            .fill({ color: k === 0 ? 0xfef08a : 0x6ee7b7, alpha: 0.92 });
        }
      } else if (proj.style === 'snowball') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 13, proj.y - dy * 13)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xbae6fd, width: 4.2, alpha: 0.65, cap: 'round' });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.4)
          .fill({ color: 0xf8fafc })
          .stroke({ color: INK, width: 1.6 });
        this.projectilesGfx
          .circle(proj.x - 1.4, proj.y - 1.4, 2.0)
          .fill({ color: 0xbae6fd, alpha: 0.9 });
      } else if (proj.style === 'elza_frost') {
        const nx = -dy;
        const ny = dx;
        const isSilver = proj.sourceSkinId === 'elza_silver_frost';
        if (isSilver) {
          // Éclat de givre argenté légendaire : traînée platine + étoile cristalline blanche et argent
          this.projectilesGfx
            .moveTo(proj.x - dx * 20, proj.y - dy * 20)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0xcbd5e1, width: 5.5, alpha: 0.72 });
          this.projectilesGfx
            .moveTo(proj.x - dx * 12, proj.y - dy * 12)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0xffffff, width: 2.4, alpha: 0.9 });
          this.projectilesGfx
            .circle(proj.x, proj.y, 7.2)
            .stroke({ color: 0xe2e8f0, width: 1.4, alpha: 0.75 });
          this.projectilesGfx
            .poly([
              proj.x + dx * 9.5,
              proj.y + dy * 9.5,
              proj.x + nx * 5.2,
              proj.y + ny * 5.2,
              proj.x - dx * 7,
              proj.y - dy * 7,
              proj.x - nx * 5.2,
              proj.y - ny * 5.2,
            ])
            .fill({ color: 0xffffff })
            .stroke({ color: INK, width: 1.5 });
          this.projectilesGfx.circle(proj.x, proj.y, 2.6).fill({ color: 0x94a3b8 });
        } else {
          this.projectilesGfx
            .moveTo(proj.x - dx * 16, proj.y - dy * 16)
            .lineTo(proj.x, proj.y)
            .stroke({ color: 0x7dd3fc, width: 5, alpha: 0.62 });
          this.projectilesGfx
            .poly([
              proj.x + dx * 8,
              proj.y + dy * 8,
              proj.x + nx * 4.5,
              proj.y + ny * 4.5,
              proj.x - dx * 6,
              proj.y - dy * 6,
              proj.x - nx * 4.5,
              proj.y - ny * 4.5,
            ])
            .fill({ color: 0xe0f2fe })
            .stroke({ color: INK, width: 1.5 });
          this.projectilesGfx.circle(proj.x, proj.y, 2.5).fill({ color: 0x7dd3fc });
        }
      } else if (proj.style === 'siren_song') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x2dd4bf, width: 5, alpha: 0.6 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 8)
          .fill({ color: 0x2dd4bf, alpha: 0.32 })
          .stroke({ color: 0xf472b6, width: 2 });
        this.projectilesGfx.circle(proj.x, proj.y, 3.6).fill({ color: 0xecfeff });
      } else if (proj.style === 'jelly_zap') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xa855f7, width: 5, alpha: 0.65 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6)
          .fill({ color: 0x38bdf8 })
          .stroke({ color: INK, width: 1.5 });
        this.projectilesGfx.circle(proj.x, proj.y, 2.5).fill({ color: 0xfef08a });
      } else if (proj.style === 'harpoon_bolt') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .lineTo(proj.x + dx * 6, proj.y + dy * 6)
          .stroke({ color: INK, width: 5 })
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .lineTo(proj.x + dx * 6, proj.y + dy * 6)
          .stroke({ color: 0x10b981, width: 2.8 });
        this.projectilesGfx.circle(proj.x + dx * 6, proj.y + dy * 6, 3.2).fill({ color: 0x86efac });
      } else if (proj.style === 'kraken_ink_bolt') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x7e22ce, width: 8, alpha: 0.65 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 8.5)
          .fill({ color: 0x1e1b4b })
          .stroke({ color: 0x22d3ee, width: 2.2 });
      } else if (proj.style === 'leviathan_plasma') {
        const nx = -dy;
        const ny = dx;
        this.projectilesGfx
          .moveTo(proj.x - dx * 30, proj.y - dy * 30)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x0284c7, width: 14, alpha: 0.48 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 22, proj.y - dy * 22)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x67e8f9, width: 7, alpha: 0.85 });
        this.projectilesGfx
          .poly([
            proj.x + dx * 12,
            proj.y + dy * 12,
            proj.x - dx * 3 + nx * 11,
            proj.y - dy * 3 + ny * 11,
            proj.x - dx * 8,
            proj.y - dy * 8,
            proj.x - dx * 3 - nx * 11,
            proj.y - dy * 3 - ny * 11,
          ])
          .fill({ color: 0x22d3ee, alpha: 0.9 })
          .stroke({ color: INK, width: 2.2 });
        this.projectilesGfx
          .circle(proj.x + dx * 2, proj.y + dy * 2, 5.2)
          .fill({ color: 0xfef9c3 });
      } else if (proj.style === 'venom_stinger') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x + dx * 6, proj.y + dy * 6)
          .stroke({ color: INK, width: 4.5 })
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x + dx * 6, proj.y + dy * 6)
          .stroke({ color: 0xa3e635, width: 2.4 });
        this.projectilesGfx
          .circle(proj.x + dx * 6, proj.y + dy * 6, 3.2)
          .fill({ color: 0xc084fc });
      } else if (proj.style === 'acid_spit' || proj.style === 'thorn_volley') {
        const isThorn = proj.style === 'thorn_volley';
        this.projectilesGfx
          .moveTo(proj.x - dx * 18, proj.y - dy * 18)
          .lineTo(proj.x, proj.y)
          .stroke({ color: isThorn ? 0x84cc16 : 0x4ade80, width: isThorn ? 5 : 7, alpha: 0.65 });
        this.projectilesGfx
          .circle(proj.x, proj.y, isThorn ? 6.5 : 7.5)
          .fill({ color: isThorn ? 0xd9f99d : 0xa3e635 })
          .stroke({ color: INK, width: 2 });
        this.projectilesGfx.circle(proj.x - 1.5, proj.y - 1.5, 2.8).fill({ color: 0xecfccb });
      } else if (proj.style === 'dusk_orb' || proj.style === 'eclipse_bolt') {
        const isBolt = proj.style === 'eclipse_bolt';
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: isBolt ? 0xf43f5e : 0x818cf8, width: isBolt ? 7 : 6, alpha: 0.6 });
        this.projectilesGfx
          .circle(proj.x, proj.y, isBolt ? 8.5 : 7)
          .fill({ color: isBolt ? 0xc084fc : 0xa855f7 })
          .stroke({ color: INK, width: 2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 3.2)
          .fill({ color: isBolt ? 0xfda4af : 0xe0e7ff });
      } else {
        this.projectilesGfx
          .moveTo(proj.x - dx * 15, proj.y - dy * 15)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfacc15, width: 5, alpha: 0.6 });
        this.projectilesGfx.circle(proj.x, proj.y, 8.5).stroke({ color: 0xfef08a, width: 2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.2)
          .fill({ color: 0xf59e0b })
          .stroke({ color: INK, width: 1.5 });
        this.projectilesGfx.circle(proj.x, proj.y, 2.4).fill({ color: 0xffffff });
      }
    }

    for (const [id, vis] of this.lightProjectiles) {
      if (!activeLightIds.has(id)) {
        this.releaseLightProjectile(vis);
        this.lightProjectiles.delete(id);
      }
    }
    for (const id of this.boulderOrigins.keys()) {
      if (!activeBoulderIds.has(id)) {
        this.boulderOrigins.delete(id);
      }
    }

    this.drawTauntTethers(state);

    this.nonHeavyNumbersThisTick = 0;
    for (const ev of state.fxEvents) {
      if (ev.id > this.lastFxId) {
        this.lastFxId = ev.id;
        this.consumeFxEvent(ev);
      }
    }

    if (!frozenByHitstop) {
      const nextParticles: Particle[] = [];
      for (const p of this.particles) {
        p.age += dt;
        if (p.age >= p.ttl) {
          p.gfx.destroy();
          continue;
        }
        const life = 1 - p.age / p.ttl;
        p.gfx.x += p.vx * dt;
        p.gfx.y += p.vy * dt;
        p.vx *= 0.91;
        p.vy *= 0.91;
        p.gfx.rotation += p.spin * dt;
        p.gfx.scale.set(0.35 + life * 0.65);
        p.gfx.alpha = life;
        nextParticles.push(p);
      }
      this.particles = nextParticles;

      const nextShockwaves: Shockwave[] = [];
      for (const s of this.shockwaves) {
        s.age += dt;
        if (s.age >= s.ttl) {
          s.gfx?.destroy();
          if (s.sprite) this.releaseSprite(s.sprite, true);
          continue;
        }
        const t = s.age / s.ttl;
        const eased = easeOutCubic(t);
        const r = 6 + (s.maxRadius - 6) * eased;
        if (s.sprite) {
          s.sprite.width = r * 2.15;
          s.sprite.height = r * 2.15;
          s.sprite.alpha = (1 - t) * 0.9;
        } else if (s.gfx) {
          s.gfx.clear();
          s.gfx
            .circle(s.x, s.y, r)
            .stroke({ color: s.color, width: Math.max(1.4, 4.2 * (1 - t)), alpha: 1 - t });
        }
        nextShockwaves.push(s);
      }
      this.shockwaves = nextShockwaves;

      const nextSlashes: SlashEffect[] = [];
      for (const sl of this.slashes) {
        sl.age += dt;
        if (sl.age >= sl.ttl) {
          sl.gfx.destroy();
          continue;
        }
        const life = 1 - sl.age / sl.ttl;
        sl.gfx.alpha = life;
        sl.gfx.scale.set(0.9 + (1 - life) * 0.35);
        nextSlashes.push(sl);
      }
      this.slashes = nextSlashes;

      const nextNumbers: FloatingNumber[] = [];
      for (const f of this.floatingNumbers) {
        f.age += dt;
        if (f.age >= f.ttl) {
          this.releaseFloatingText(f.text);
          continue;
        }
        const t = f.age / f.ttl;
        f.text.x += f.vx * dt;
        f.text.y += f.vy * dt;
        f.vy *= 0.94;
        const pop =
          f.age < 0.08
            ? 1.55 - 0.35 * (f.age / 0.08)
            : f.age < 0.16
              ? 1.2 - 0.2 * ((f.age - 0.08) / 0.08)
              : 1.0;
        f.text.scale.set(pop * f.baseScale);
        f.text.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
        nextNumbers.push(f);
      }
      this.floatingNumbers = nextNumbers;

      const nextDebris: DebrisPiece[] = [];
      for (const d of this.debris) {
        d.age += dt;
        if (d.age >= d.ttl) {
          d.gfx.destroy();
          continue;
        }
        d.vy += d.gravity * dt;
        d.gfx.x += d.vx * dt;
        d.gfx.y += d.vy * dt;
        if (!d.bounced && d.gfx.y >= d.groundY && d.vy > 0) {
          d.gfx.y = d.groundY;
          d.vy = -d.vy * 0.42;
          d.vx *= 0.65;
          d.spin *= 0.6;
          d.bounced = true;
        }
        d.gfx.rotation += d.spin * dt;
        const t = d.age / d.ttl;
        d.gfx.alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
        nextDebris.push(d);
      }
      this.debris = nextDebris;

      const nextBursts: FireBurst[] = [];
      for (const b of this.bursts) {
        b.age += dt;
        if (b.age >= b.ttl) {
          if (b.sprite) this.releaseSprite(b.sprite, true);
          b.gfx?.destroy();
          continue;
        }
        const t = b.age / b.ttl;
        const easeOut = 1 - (1 - t) * (1 - t);
        const sc = b.startScale + (b.endScale - b.startScale) * easeOut;
        const alpha = t < 0.28 ? 0.96 : Math.max(0, (1 - (t - 0.28) / 0.72) * 0.96);
        b.vx *= Math.max(0, 1 - dt * 2.2);
        b.vy *= Math.max(0, 1 - dt * 2.2);
        if (b.sprite) {
          b.sprite.x += b.vx * dt;
          b.sprite.y += b.vy * dt;
          b.sprite.rotation += b.spin * dt;
          if (b.spin === 0) {
            // Elongated ember streak
            b.sprite.width = b.baseSize * sc;
            b.sprite.height = b.baseSize * 0.42 * sc;
          } else {
            b.sprite.width = b.baseSize * sc;
            b.sprite.height = b.baseSize * sc;
          }
          // Thermal cooling curve: hot white/gold -> mid orange -> deep red
          b.sprite.tint =
            t < 0.42
              ? lerpRgb(b.hotColor, b.midColor, t / 0.42)
              : lerpRgb(b.midColor, b.coolColor, (t - 0.42) / 0.58);
          b.sprite.alpha = alpha;
        } else if (b.gfx) {
          b.gfx.x += b.vx * dt;
          b.gfx.y += b.vy * dt;
          b.gfx.scale.set(sc);
          b.gfx.alpha = alpha;
        }
        nextBursts.push(b);
      }
      this.bursts = nextBursts;

      const nextSmokes: SmokePuff[] = [];
      for (const sm of this.smokes) {
        sm.age += dt;
        if (sm.age >= sm.ttl) {
          this.releaseSprite(sm.sprite, false);
          continue;
        }
        const t = sm.age / sm.ttl;
        const easeOut = 1 - (1 - t) * (1 - t);
        sm.vx *= Math.max(0, 1 - dt * 1.8);
        sm.vy *= Math.max(0, 1 - dt * 1.2);
        sm.sprite.x += sm.vx * dt;
        sm.sprite.y += sm.vy * dt;
        sm.sprite.rotation += sm.spin * dt;
        const sz = sm.baseSize * (sm.startScale + (sm.endScale - sm.startScale) * easeOut);
        sm.sprite.width = sz;
        sm.sprite.height = sz;
        sm.sprite.alpha = sm.maxAlpha * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
        nextSmokes.push(sm);
      }
      this.smokes = nextSmokes;

      const nextBolts: LightningBolt[] = [];
      for (const lb of this.lightningBolts) {
        lb.age += dt;
        if (lb.age >= lb.ttl) {
          lb.gfx.destroy();
          continue;
        }
        const life = 1 - lb.age / lb.ttl;
        lb.gfx.alpha = life * (lb.age < 0.08 ? 1 : 0.8 + 0.2 * Math.sin(lb.age * 90));
        nextBolts.push(lb);
      }
      this.lightningBolts = nextBolts;

      const nextDecals: GroundDecal[] = [];
      for (const dc of this.decals) {
        dc.age += dt;
        if (dc.age >= dc.ttl) {
          dc.gfx.destroy();
          continue;
        }
        const rem = dc.ttl - dc.age;
        dc.gfx.alpha = rem < 2 ? dc.maxAlpha * (rem / 2) : dc.maxAlpha;
        nextDecals.push(dc);
      }
      this.decals = nextDecals;

      const nextImpactLines: ImpactLines[] = [];
      for (const il of this.impactLines) {
        il.age += dt;
        if (il.age >= il.ttl) {
          il.gfx.destroy();
          continue;
        }
        const t = il.age / il.ttl;
        const eased = easeOutCubic(t);
        il.gfx.scale.set(0.45 + 0.85 * eased);
        il.gfx.alpha = 1 - t * t;
        nextImpactLines.push(il);
      }
      this.impactLines = nextImpactLines;

      const nextBeams: DefensiveBeam[] = [];
      for (const b of this.beams) {
        b.age += dt;
        if (b.age >= b.ttl) {
          b.gfx.destroy();
          continue;
        }
        this.drawDefensiveBeam(b);
        nextBeams.push(b);
      }
      this.beams = nextBeams;

      const nextGlowFlashes: GlowFlash[] = [];
      for (const gf of this.glowFlashes) {
        gf.age += dt;
        if (gf.age >= gf.ttl) {
          this.releaseSprite(gf.sprite, true);
          continue;
        }
        const t = gf.age / gf.ttl;
        const eased = easeOutCubic(t);
        const size = gf.startSize + (gf.endSize - gf.startSize) * eased;
        gf.sprite.width = size;
        gf.sprite.height = size;
        gf.sprite.rotation += gf.spin * dt;
        gf.sprite.alpha = gf.maxAlpha * (1 - t * t);
        nextGlowFlashes.push(gf);
      }
      this.glowFlashes = nextGlowFlashes;

      const nextCracks: TectonicCrack[] = [];
      for (const tc of this.tectonicCracks) {
        tc.age += dt;
        if (tc.age >= tc.ttl) {
          tc.gfx.destroy();
          continue;
        }
        const t = tc.age / tc.ttl;
        const alpha = t < 0.5 ? 0.95 : (1 - (t - 0.5) / 0.5) * 0.95;
        const col =
          t < 0.22
            ? 0xe0f2fe
            : t < 0.55
              ? lerpRgb(0xe0f2fe, 0x3b82f6, (t - 0.22) / 0.33)
              : lerpRgb(0x3b82f6, INK, (t - 0.55) / 0.45);
        tc.gfx.clear();
        for (const pts of tc.branches) {
          tc.gfx.moveTo(pts[0]!, pts[1]!);
          for (let i = 2; i < pts.length; i += 2) {
            tc.gfx.lineTo(pts[i]!, pts[i + 1]!);
          }
          tc.gfx.stroke({ color: INK, width: 4.5, alpha: alpha * 0.68, cap: 'round', join: 'round' });
          tc.gfx.moveTo(pts[0]!, pts[1]!);
          for (let i = 2; i < pts.length; i += 2) {
            tc.gfx.lineTo(pts[i]!, pts[i + 1]!);
          }
          tc.gfx.stroke({ color: col, width: t < 0.35 ? 2.6 : 1.8, alpha, cap: 'round', join: 'round' });
        }
        nextCracks.push(tc);
      }
      this.tectonicCracks = nextCracks;

      const nextMeteors: MeteorSequence[] = [];
      for (const ms of this.meteorSequences) {
        ms.age += dt;
        if (ms.age >= ms.ttl) {
          ms.gfx.destroy();
          continue;
        }
        ms.gfx.clear();
        const r = ms.radius;

        if (ms.age < ms.plungeDuration) {
          const p = ms.age / ms.plungeDuration;
          const pEase = p * p;
          const mx = ms.startX + (ms.targetX - ms.startX) * pEase;
          const my = ms.startY + (ms.targetY - ms.startY) * pEase;

          // Converging ground targeting seal & darkening impact shadow
          const shR = r * (0.35 + p * 0.52);
          ms.gfx
            .ellipse(ms.targetX, ms.targetY + 4, shR, shR * 0.56)
            .fill({ color: 0x0f172a, alpha: 0.25 + p * 0.38 })
            .ellipse(ms.targetX, ms.targetY + 4, r * (1.0 - p * 0.45), r * 0.56 * (1.0 - p * 0.45))
            .stroke({ color: 0x60a5fa, width: 2.6, alpha: 0.85 })
            .ellipse(ms.targetX, ms.targetY + 4, r * (0.72 - p * 0.38), r * 0.4 * (0.72 - p * 0.38))
            .stroke({ color: 0xf8fafc, width: 1.5, alpha: 0.9 });

          // Multi-layered atmospheric reentry plasma cone
          ms.gfx
            .moveTo(ms.startX, ms.startY)
            .lineTo(mx, my)
            .stroke({ color: 0x1e3a8a, width: 54, alpha: 0.42, cap: 'round' })
            .moveTo(ms.startX, ms.startY)
            .lineTo(mx, my)
            .stroke({ color: 0x38bdf8, width: 26, alpha: 0.68, cap: 'round' })
            .moveTo(ms.startX, ms.startY)
            .lineTo(mx, my)
            .stroke({ color: 0xf8fafc, width: 10, alpha: 0.94, cap: 'round' });

          // Two crackling lightning strands flanking the cone
          for (const side of [-1, 1] as const) {
            const ox = side * 20;
            ms.gfx
              .moveTo(ms.startX + ox, ms.startY)
              .lineTo(
                (ms.startX + mx) * 0.5 + ox * 1.4 + Math.sin(ms.age * 90 + side) * 10,
                (ms.startY + my) * 0.5
              )
              .lineTo(mx + side * 12, my)
              .stroke({ color: side === -1 ? 0x60a5fa : 0xe0f2fe, width: 2.4, alpha: 0.88, cap: 'round' });
          }

          // Massive spinning celestial asteroid + leading shock-dome
          const mRad = 24 + p * 6;
          ms.gfx
            .circle(mx, my, mRad * 1.42)
            .fill({ color: 0x38bdf8, alpha: 0.34 })
            .circle(mx, my, mRad * 1.2)
            .stroke({ color: 0xe0f2fe, width: 3.0, alpha: 0.88 });
          this.drawFacetedRockGfx(ms.gfx, mx, my, mRad, ms.seed + ms.age * 11, 1.0);

          if (Math.random() < 0.75) {
            this.spawnShapedParticles(mx, my, 1, 'stone_chunk', 0xe2e8f0, 0x1e3a8a, [25, 70], 4.8, 0.24);
          }
        } else {
          if (!ms.impactTriggered) {
            ms.impactTriggered = true;
            this.spawnGlowFlash(ms.targetX, ms.targetY, 0x1d4ed8, 62, r * 2.8, 0.48, 0.85, 'glow');
            this.spawnGlowFlash(ms.targetX, ms.targetY - 10, 0xf8fafc, 48, 165, 0.36, 0.98, 'flare', 2.8);
            this.spawnShockwave(ms.targetX, ms.targetY, r * 0.72, 0xf8fafc, 0.26);
            this.spawnShockwave(ms.targetX, ms.targetY, r * 1.18, 0x2563eb, 0.48);
            this.spawnShockwave(ms.targetX, ms.targetY, r * 1.55, 0x93c5fd, 0.58);
            this.spawnTectonicCrack(ms.targetX, ms.targetY, r * 1.12, 0.82);
            this.spawnDebris(ms.targetX, ms.targetY, 18, ms.team, 1.05, 1.05);
            for (let i = 0; i < 8; i++) {
              const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.35;
              this.spawnSmoke(
                ms.targetX + Math.cos(a) * r * 0.28,
                ms.targetY + Math.sin(a) * r * 0.16,
                16 + Math.random() * 7,
                i % 2 === 0 ? 0xcbd5e1 : 0x64748b,
                Math.cos(a) * 85,
                Math.sin(a) * 44 - 22,
                0.55,
                1.85,
                0.7,
                0.62 + Math.random() * 0.22
              );
            }
            this.spawnShapedParticles(ms.targetX, ms.targetY, 22, 'stone_chunk', 0xe2e8f0, 0x1e3a8a, [90, 235], 7.0, 0.5);
            this.spawnShapedParticles(ms.targetX, ms.targetY, 12, 'lightning_arc', 0x60a5fa, 0xf8fafc, [85, 220], 5.6, 0.4);
            this.spawnShapedParticles(ms.targetX, ms.targetY, 12, 'spark_diamond', 0x93c5fd, 0xf8fafc, [75, 195], 5.4, 0.38);
            this.spawnDecal(ms.targetX, ms.targetY + 4, 'crater', Math.round(r * 0.88), ms.team);
            this.spawnComicImpactLines(ms.targetX, ms.targetY, Math.round(r * 0.95), 0xe2e8f0);
            this.shakeIntensity = Math.max(this.shakeIntensity, 12.5);
            this.addDirectionalKick(0, 1, 10);
            this.triggerZoomPunch(0.032);
            this.triggerHitstop(0.055);
            this.triggerSkyFlash(0.38);
          }

          const postDur = Math.max(0.1, ms.ttl - ms.plungeDuration);
          const postT = (ms.age - ms.plungeDuration) / postDur;

          // Lingering reentry smoke trail
          if (postT < 0.55) {
            const trAlpha = (1 - postT / 0.55) * 0.34;
            ms.gfx
              .moveTo(ms.startX, ms.startY)
              .lineTo(ms.targetX, ms.targetY)
              .stroke({ color: 0x93c5fd, width: 22 * (1 - postT * 0.6), alpha: trAlpha, cap: 'round' });
          }

          // Expanding & collapsing cosmic-blue dome + vertical light shock-column
          if (ms.age - ms.plungeDuration < 0.28) {
            const dT = (ms.age - ms.plungeDuration) / 0.28;
            const dFade = 1 - dT;
            ms.gfx
              .rect(ms.targetX - 36 * dFade, ms.targetY - 290, 72 * dFade, 294)
              .fill({ color: 0x60a5fa, alpha: 0.32 * dFade })
              .rect(ms.targetX - 16 * dFade, ms.targetY - 290, 32 * dFade, 292)
              .fill({ color: 0xf8fafc, alpha: 0.52 * dFade })
              .circle(ms.targetX, ms.targetY, r * (0.35 + easeOutCubic(dT) * 0.85))
              .fill({ color: 0x3b82f6, alpha: 0.26 * dFade })
              .stroke({ color: 0xe0f2fe, width: 3.5, alpha: 0.8 * dFade });
          }

          // 9 jagged upturned stone-slab spikes erupting around the crater rim
          const popUp = easeOutCubic(Math.min(1, postT / 0.18));
          const sink = postT > 0.6 ? 1 - (postT - 0.6) / 0.4 : 1;
          const hScale = popUp * sink;
          const sAlpha = sink;
          for (const sp of ms.spikes) {
            const sx = ms.targetX + Math.cos(sp.angle) * sp.dist;
            const sy = ms.targetY + Math.sin(sp.angle) * sp.dist * 0.62;
            const sh = sp.h * hScale;
            const sw = sp.w * 0.5;
            ms.gfx
              .poly([sx - sw, sy + 4, sx - sw * 0.2, sy - sh, sx + sw * 0.55, sy - sh * 0.72, sx + sw, sy + 4])
              .fill({ color: sp.shade, alpha: sAlpha })
              .stroke({ color: INK, width: 2.0, alpha: sAlpha })
              .poly([sx - sw, sy + 4, sx - sw * 0.2, sy - sh, sx, sy + 4])
              .fill({ color: 0xf8fafc, alpha: 0.88 * sAlpha })
              .moveTo(sx - sw * 0.5, sy + 2)
              .lineTo(sx + sw * 0.4, sy + 2)
              .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.85 * sAlpha, cap: 'round' });
          }
        }
        nextMeteors.push(ms);
      }
      this.meteorSequences = nextMeteors;
    }

    let shakeX = this.kickX;
    let shakeY = this.kickY;
    this.kickX *= Math.max(0, 1 - dt * 16);
    this.kickY *= Math.max(0, 1 - dt * 16);

    if (this.shakeIntensity > 0.1) {
      shakeX += (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY += (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.max(0, 1 - dt * 7.5);
    } else {
      this.shakeIntensity = 0;
    }

    const currentZoom = this.zoomPunch;
    this.zoomPunch *= Math.max(0, 1 - dt * 11);
    if (this.zoomPunch < 0.0005) this.zoomPunch = 0;

    const currentSkyFlash = this.skyFlashAlpha;
    this.skyFlashAlpha *= Math.max(0, 1 - dt * 9.5);
    if (this.skyFlashAlpha < 0.01) this.skyFlashAlpha = 0;

    const hitstopSec = this.pendingHitstop;
    this.pendingHitstop = 0;

    return {
      shakeX,
      shakeY,
      zoomPunch: currentZoom,
      hitstopSec,
      skyFlashAlpha: currentSkyFlash,
    };
  }
}
