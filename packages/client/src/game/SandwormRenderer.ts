import * as PIXI from 'pixi.js';
import type { GameState, SandwormBossState } from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';

const INK = 0x1a0f07;
const SHAILUD_SPRITE_URL = '/assets/units/unit-shailud-front.png';
const SHAILUD_SEGMENT_SPRITE_URL = '/assets/units/unit-shailud-segment-front.png';
const MAX_DUST_PUFFS = 76;

interface SandDustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startR: number;
  endR: number;
  age: number;
  ttl: number;
  maxAlpha: number;
  seed: number;
}

interface SegmentVisualHandle {
  clipContainer: PIXI.Container;
  maskGfx: PIXI.Graphics;
  sprite: PIXI.Sprite;
  flashSprite: PIXI.Sprite;
  baseScale: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const x = 1 - Math.max(0, Math.min(1, t));
  return 1 - x * x * x;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t)) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

function easeInCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x;
}

function easeInQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x;
}

export class SandwormRenderer {
  readonly trailsContainer = new PIXI.Container();
  readonly subsurfaceContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private trailsGfx = new PIXI.Graphics();
  private subsurfaceGfx = new PIXI.Graphics();
  private dustGfx = new PIXI.Graphics();
  private bodyGfx = new PIXI.Graphics();
  private segmentsContainer = new PIXI.Container();
  private headClipContainer = new PIXI.Container();
  private headMask = new PIXI.Graphics();
  private frontCraterLipGfx = new PIXI.Graphics();

  private headSprite: PIXI.Sprite | null = null;
  private headFlashSprite: PIXI.Sprite | null = null;
  private headBaseScale = 1;

  private segmentHandles = new Map<string, SegmentVisualHandle>();
  private dustPuffs: SandDustPuff[] = [];
  private dustSpawnTimer = 0;
  private spineDustTimer = 0;
  private burstDustTimer = 0;

  private lastPhase: string | null = null;
  private telegraphedStrikeKey = '';

  constructor() {
    this.trailsContainer.addChild(this.trailsGfx);
    this.subsurfaceContainer.addChild(this.subsurfaceGfx, this.dustGfx);

    this.headClipContainer.mask = this.headMask;
    this.headClipContainer.visible = false;
    this.bodyContainer.addChild(
      this.bodyGfx,
      this.segmentsContainer,
      this.headMask,
      this.headClipContainer,
      this.frontCraterLipGfx
    );
  }

  reset(): void {
    this.trailsGfx.clear();
    this.subsurfaceGfx.clear();
    this.dustGfx.clear();
    this.bodyGfx.clear();
    this.headMask.clear();
    this.frontCraterLipGfx.clear();
    this.headClipContainer.visible = false;
    this.dustPuffs = [];
    this.dustSpawnTimer = 0;
    this.spineDustTimer = 0;
    this.burstDustTimer = 0;
    this.lastPhase = null;
    this.telegraphedStrikeKey = '';

    for (const h of this.segmentHandles.values()) {
      this.destroySegmentHandle(h);
    }
    this.segmentHandles.clear();
  }

  destroy(): void {
    this.reset();
    this.trailsGfx.destroy();
    this.subsurfaceGfx.destroy();
    this.dustGfx.destroy();
    this.bodyGfx.destroy();
    this.headMask.destroy();
    this.frontCraterLipGfx.destroy();
    if (this.headSprite) {
      this.headSprite.destroy();
      this.headSprite = null;
    }
    if (this.headFlashSprite) {
      this.headFlashSprite.destroy();
      this.headFlashSprite = null;
    }
    this.headClipContainer.destroy({ children: true });
    this.segmentsContainer.destroy({ children: true });
  }

  private destroySegmentHandle(h: SegmentVisualHandle): void {
    this.segmentsContainer.removeChild(h.clipContainer);
    this.segmentsContainer.removeChild(h.maskGfx);
    h.maskGfx.destroy();
    h.sprite.destroy();
    h.flashSprite.destroy();
    h.clipContainer.destroy({ children: true });
  }

  private ensureHeadSprites(): boolean {
    if (this.headSprite && this.headSprite.texture && this.headSprite.texture.width > 0) {
      return true;
    }
    const tex = PIXI.Assets.get<PIXI.Texture>(SHAILUD_SPRITE_URL);
    if (!tex || tex.width <= 0) return false;

    const targetHeight = 212;
    this.headBaseScale = targetHeight / Math.max(1, tex.height);

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.96);
    sp.scale.set(this.headBaseScale);
    this.headSprite = sp;

    const flash = new PIXI.Sprite(tex);
    flash.anchor.set(0.5, 0.96);
    flash.scale.set(this.headBaseScale);
    flash.blendMode = 'add';
    flash.alpha = 0.78;
    flash.visible = false;
    this.headFlashSprite = flash;

    this.headClipContainer.addChild(sp, flash);
    return true;
  }

  private getOrCreateSegmentHandle(unitId: string): SegmentVisualHandle | null {
    const existing = this.segmentHandles.get(unitId);
    if (existing) return existing;

    const tex = PIXI.Assets.get<PIXI.Texture>(SHAILUD_SEGMENT_SPRITE_URL);
    if (!tex || tex.width <= 0) return null;

    const baseScale = Math.min(122 / Math.max(1, tex.width), 92 / Math.max(1, tex.height));

    const maskGfx = new PIXI.Graphics();
    const clipContainer = new PIXI.Container();
    clipContainer.mask = maskGfx;

    const sprite = new PIXI.Sprite(tex);
    sprite.anchor.set(0.5, 0.88);
    sprite.scale.set(baseScale);

    const flashSprite = new PIXI.Sprite(tex);
    flashSprite.anchor.set(0.5, 0.88);
    flashSprite.scale.set(baseScale);
    flashSprite.blendMode = 'add';
    flashSprite.alpha = 0.75;
    flashSprite.visible = false;

    clipContainer.addChild(sprite, flashSprite);
    this.segmentsContainer.addChild(maskGfx, clipContainer);

    const handle: SegmentVisualHandle = {
      clipContainer,
      maskGfx,
      sprite,
      flashSprite,
      baseScale,
    };
    this.segmentHandles.set(unitId, handle);
    return handle;
  }

  private pushDustPuff(
    x: number,
    y: number,
    vx: number,
    vy: number,
    startR: number,
    endR: number,
    ttl: number,
    maxAlpha: number
  ): void {
    while (this.dustPuffs.length >= MAX_DUST_PUFFS) {
      this.dustPuffs.shift();
    }
    this.dustPuffs.push({
      x,
      y,
      vx,
      vy,
      startR,
      endR,
      age: 0,
      ttl,
      maxAlpha,
      seed: Math.random() * Math.PI * 2,
    });
  }

  private stepAndDrawDust(dt: number): void {
    const next: SandDustPuff[] = [];
    for (const p of this.dustPuffs) {
      p.age += dt;
      if (p.age >= p.ttl) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.max(0, 1 - dt * 1.4);
      next.push(p);

      const t = p.age / p.ttl;
      const eased = easeOutCubic(t);
      const r = lerp(p.startR, p.endR, eased);
      const alpha =
        t < 0.2
          ? p.maxAlpha * (t / 0.2)
          : p.maxAlpha * (1 - (t - 0.2) / 0.8);

      // Soft warm ochre base shadow
      this.dustGfx
        .circle(p.x + r * 0.14, p.y + r * 0.22, r * 0.88)
        .fill({ color: 0xa66e30, alpha: alpha * 0.42 });

      // 3 overlapping airy cel-shaded sand-cream cloud lobes (no harsh outline)
      const a0 = p.seed;
      this.dustGfx
        .circle(p.x - r * 0.34, p.y + r * 0.06, r * 0.68)
        .fill({ color: 0xd69f52, alpha: alpha * 0.72 })
        .circle(p.x + Math.cos(a0) * r * 0.32, p.y + Math.sin(a0) * r * 0.22, r * 0.72)
        .fill({ color: 0xe9c27b, alpha: alpha * 0.78 })
        .circle(p.x - r * 0.18, p.y - r * 0.2, r * 0.6)
        .fill({ color: 0xf6dfa8, alpha: alpha * 0.68 });
    }
    this.dustPuffs = next;
  }

  sync(state: GameState, dt: number, envTime: number): void {
    this.trailsGfx.clear();
    this.subsurfaceGfx.clear();
    this.dustGfx.clear();
    this.bodyGfx.clear();
    this.headMask.clear();
    this.frontCraterLipGfx.clear();
    this.headClipContainer.visible = false;

    const sw = state.pveState?.sandworm;
    if (!sw) {
      this.stepAndDrawDust(dt);
      return;
    }

    const bossUnit = state.pveState?.bossUnitId
      ? state.units.find((u) => u.id === state.pveState!.bossUnitId)
      : state.units.find((u) => u.defId === 'shailud');

    if (!bossUnit || bossUnit.hp <= 0) {
      for (const h of this.segmentHandles.values()) {
        this.destroySegmentHandle(h);
      }
      this.segmentHandles.clear();
      this.stepAndDrawDust(dt);
      return;
    }

    if (sw.phase === 'telegraph') {
      const key = `${Math.round(sw.strikeX)}_${Math.round(sw.strikeY)}_${sw.enraged ? 1 : 0}`;
      if (this.lastPhase !== 'telegraph' || this.telegraphedStrikeKey !== key) {
        this.telegraphedStrikeKey = key;
        audioEngine.playWormTelegraph(sw.strikeX);
      }
    }
    this.lastPhase = sw.phase;

    this.drawSandTrails(sw);
    this.emitAndDrawSubsurfaceDust(sw, dt, envTime);
    this.stepAndDrawDust(dt);
    this.drawExposedSegments(state, sw, envTime);

    if (sw.phase === 'telegraph') {
      this.drawTelegraphSinkhole(sw, envTime);
    }

    if (
      sw.phase === 'erupting' ||
      sw.phase === 'vulnerable' ||
      sw.phase === 'submerging'
    ) {
      this.drawEruptedHead(sw, bossUnit.hitFlash, envTime);
    }
  }

  private drawSandTrails(sw: SandwormBossState): void {
    const trails = sw.trails;
    if (trails.length < 2) return;

    for (let i = 1; i < trails.length; i++) {
      const a = trails[i - 1]!;
      const b = trails[i]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > 75 || dist < 1) continue;

      const lifeRatio = Math.max(0, Math.min(1, Math.min(a.life, b.life) / Math.max(0.1, a.maxLife)));
      const fade = lifeRatio < 0.35 ? lifeRatio / 0.35 : 1;
      const w = b.width * (0.76 + 0.24 * lifeRatio);
      const nx = -(b.y - a.y) / dist;
      const ny = (b.x - a.x) / dist;

      // Soft displaced golden sand ridges along flanks (no harsh outlines)
      for (const side of [-1, 1] as const) {
        const bx = b.x + nx * w * 0.44 * side;
        const by = b.y + ny * w * 0.44 * side;
        this.trailsGfx
          .ellipse(bx, by, w * 0.24, w * 0.14)
          .fill({ color: side === -1 ? 0xf6dfa8 : 0xe9c27b, alpha: 0.34 * fade });
      }

      // Soft carved ochre trench
      this.trailsGfx
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: 0x8a5a28, width: w * 0.44, alpha: 0.24 * fade, cap: 'round' })
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: 0xb67d3c, width: w * 0.26, alpha: 0.2 * fade, cap: 'round' });
    }
  }

  private emitAndDrawSubsurfaceDust(
    sw: SandwormBossState,
    dt: number,
    envTime: number
  ): void {
    const spine = sw.spine;

    if (sw.phase === 'burrowing' || sw.phase === 'telegraph') {
      const headGap = sw.phase === 'telegraph' ? 0.032 : sw.enraged ? 0.038 : 0.048;
      this.dustSpawnTimer -= dt;
      if (this.dustSpawnTimer <= 0) {
        this.dustSpawnTimer = headGap;
        const spread = 24;
        for (let k = 0; k < 2; k++) {
          const ox = (Math.random() - 0.5) * spread;
          const oy = (Math.random() - 0.5) * spread * 0.65;
          this.pushDustPuff(
            sw.headX + ox,
            sw.headY + oy,
            10 + (Math.random() - 0.5) * 28,
            -16 - Math.random() * 18,
            12 + Math.random() * 6,
            26 + Math.random() * 14,
            0.55 + Math.random() * 0.25,
            0.66
          );
        }
      }

      // Secondary rising dust wisps along the front spine
      this.spineDustTimer -= dt;
      if (this.spineDustTimer <= 0 && spine.length > 4) {
        this.spineDustTimer = 0.085;
        const idx = 2 + Math.floor(Math.random() * Math.min(6, spine.length - 3));
        const pt = spine[idx];
        if (pt) {
          this.pushDustPuff(
            pt.x + (Math.random() - 0.5) * 20,
            pt.y + (Math.random() - 0.5) * 14,
            8 + (Math.random() - 0.5) * 18,
            -12 - Math.random() * 14,
            10 + Math.random() * 5,
            22 + Math.random() * 10,
            0.52 + Math.random() * 0.25,
            0.5
          );
        }
      }

      // Subtle churning sand prow ripple + flying sand clods at the head
      const hx = sw.headX;
      const hy = sw.headY;
      const ha = sw.headAngle;
      const prowX = hx + Math.cos(ha) * 18;
      const prowY = hy + Math.sin(ha) * 18;
      this.subsurfaceGfx
        .ellipse(prowX, prowY, 32, 20)
        .fill({ color: 0xf6dfa8, alpha: 0.28 })
        .ellipse(hx, hy, 22, 14)
        .fill({ color: 0xd69f52, alpha: 0.32 });

      for (let k = 0; k < 5; k++) {
        const orbit = envTime * (sw.enraged ? 9.5 : 6.5) + k * 1.25;
        const clodX = hx + Math.cos(orbit) * (20 + (k % 2) * 10);
        const clodY =
          hy +
          Math.sin(orbit) * (13 + (k % 2) * 6) -
          Math.abs(Math.sin(orbit * 1.5)) * 8;
        this.subsurfaceGfx
          .circle(clodX, clodY, 3.2 + (k % 2) * 1.5)
          .fill({ color: k % 2 === 0 ? 0xe9c27b : 0xa66e30, alpha: 0.82 })
          .stroke({ color: INK, width: 1.3, alpha: 0.65 });
      }
    } else if (sw.phase === 'erupting' || sw.phase === 'vulnerable' || sw.phase === 'submerging') {
      this.burstDustTimer -= dt;
      if (this.burstDustTimer <= 0) {
        const isVulnerable = sw.phase === 'vulnerable';
        this.burstDustTimer = isVulnerable ? 0.14 : 0.055;
        const puffCount = isVulnerable ? 1 : 2;
        for (let k = 0; k < puffCount; k++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = isVulnerable ? 38 + Math.random() * 24 : 36 + Math.random() * 34;
          this.pushDustPuff(
            sw.strikeX + Math.cos(ang) * dist,
            sw.strikeY + 8 + Math.sin(ang) * dist * 0.55,
            Math.cos(ang) * (isVulnerable ? 18 : 38),
            isVulnerable ? -8 - Math.random() * 10 : -22 - Math.random() * 20,
            isVulnerable ? 10 : 14,
            isVulnerable ? 22 + Math.random() * 8 : 32 + Math.random() * 14,
            isVulnerable ? 0.45 + Math.random() * 0.2 : 0.6 + Math.random() * 0.25,
            isVulnerable ? 0.42 : 0.7
          );
        }
      }
    }
  }

  private drawTelegraphSinkhole(sw: SandwormBossState, envTime: number): void {
    const progress = Math.max(0, Math.min(1, sw.phaseElapsed / Math.max(0.1, sw.phaseDuration)));
    const sx = sw.strikeX;
    const sy = sw.strikeY;
    const r = sw.strikeRadius;
    const pulse = 0.78 + 0.22 * Math.sin(envTime * 16);

    // Outer danger zone
    this.subsurfaceGfx
      .circle(sx, sy, r)
      .fill({ color: 0xef4444, alpha: 0.14 + progress * 0.22 })
      .stroke({ color: INK, width: 5, alpha: 0.88 })
      .circle(sx, sy, r)
      .stroke({ color: progress > 0.7 ? 0xef4444 : 0xfacc15, width: 3, alpha: pulse });

    // Expanding progress ring
    this.subsurfaceGfx
      .circle(sx, sy, Math.max(10, r * progress))
      .fill({ color: 0xf59e0b, alpha: 0.16 + progress * 0.18 })
      .stroke({ color: 0xfef08a, width: 2.4, alpha: 0.9 });

    // Swirling dark sand funnel in center
    const funnelR = 16 + progress * 24;
    this.subsurfaceGfx
      .ellipse(sx, sy, funnelR, funnelR * 0.62)
      .fill({ color: 0x261407, alpha: 0.65 + progress * 0.25 })
      .stroke({ color: 0x9a6332, width: 2.5, alpha: 0.85 });

    for (let k = 0; k < 6; k++) {
      const a = envTime * 6.5 + (Math.PI * 2 * k) / 6;
      const r0 = r * 0.88;
      const r1 = funnelR * 0.6;
      this.subsurfaceGfx
        .moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0 * 0.85)
        .quadraticCurveTo(
          sx + Math.cos(a + 0.5) * (r0 + r1) * 0.5,
          sy + Math.sin(a + 0.5) * (r0 + r1) * 0.42,
          sx + Math.cos(a + 1.0) * r1,
          sy + Math.sin(a + 1.0) * r1 * 0.6
        )
        .stroke({ color: 0xfde68a, width: 2, alpha: 0.72 });
    }

    // Emerging mandible glint right before eruption
    if (progress > 0.72) {
      const glintT = (progress - 0.72) / 0.28;
      for (let f = 0; f < 6; f++) {
        const fa = (Math.PI * 2 * f) / 6 + envTime * 4;
        const fx = sx + Math.cos(fa) * (12 * glintT);
        const fy = sy + Math.sin(fa) * (8 * glintT);
        this.subsurfaceGfx
          .poly([fx, fy - 7 * glintT, fx + 4, fy + 3, fx - 4, fy + 3])
          .fill({ color: 0xfef9c3, alpha: 0.95 })
          .stroke({ color: INK, width: 1.5 });
      }
    }
  }

  private drawExposedSegments(
    state: GameState,
    sw: SandwormBossState,
    envTime: number
  ): void {
    const activeIds = new Set<string>();

    for (const seg of sw.exposedSegments) {
      activeIds.add(seg.unitId);
      const segUnit = state.units.find((u) => u.id === seg.unitId);
      const isFlashing = Boolean(segUnit && segUnit.hitFlash > 0);
      const p = Math.max(0, Math.min(1, seg.progress));
      const x = seg.x;
      const y = seg.y;
      const r = seg.radius;
      const pulse = 0.85 + 0.15 * Math.sin(envTime * 8);

      // Clear targetable ground ring + countdown arc
      const riseAlpha = Math.sin(p * Math.PI);
      if (riseAlpha > 0.04) {
        this.bodyGfx
          .ellipse(x, y + 6, r * 1.32, r * 0.72)
          .fill({ color: 0xf59e0b, alpha: 0.14 * riseAlpha })
          .stroke({ color: INK, width: 3.5, alpha: 0.75 * riseAlpha })
          .ellipse(x, y + 6, r * 1.22, r * 0.64)
          .stroke({ color: 0xfacc15, width: 2.2, alpha: 0.9 * riseAlpha * pulse });

        const remRatio = Math.max(0, 1 - p);
        this.frontCraterLipGfx
          .arc(x, y + 6, r * 1.38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remRatio)
          .stroke({
            color: sw.enraged ? 0xf97316 : 0xfacc15,
            width: 3,
            alpha: 0.82 * riseAlpha,
            cap: 'round',
          });
      }

      const handle = this.getOrCreateSegmentHandle(seg.unitId);
      if (handle) {
        let spriteY = y + 12;
        let sx = handle.baseScale;
        let sy = handle.baseScale;
        const flipX = Math.cos(seg.angle) < 0 ? -1 : 1;

        if (p < 0.22) {
          const rt = easeOutBack(p / 0.22);
          spriteY = lerp(y + 92, y + 12, rt);
        } else if (p > 0.78) {
          const st = easeInCubic((p - 0.78) / 0.22);
          spriteY = lerp(y + 12, y + 98, st);
        } else {
          const breath = Math.sin(envTime * (sw.enraged ? 8 : 5.2));
          sy *= 1 + breath * 0.05;
          sx *= 1 - breath * 0.025;
        }

        const shudderX = isFlashing ? Math.sin(envTime * 90) * 3.5 : 0;
        handle.maskGfx.clear();
        handle.maskGfx
          .rect(x - 95, y - 130, 190, 142)
          .fill({ color: 0xffffff });

        handle.clipContainer.visible = true;
        handle.sprite.position.set(x + shudderX, spriteY);
        handle.sprite.scale.set(sx * flipX, sy);
        handle.sprite.tint = sw.enraged ? 0xffd4b8 : 0xffffff;

        handle.flashSprite.position.copyFrom(handle.sprite.position);
        handle.flashSprite.scale.copyFrom(handle.sprite.scale);
        handle.flashSprite.visible = isFlashing;

        // Churning sand mound collar in front of the segment's base seam
        if (riseAlpha > 0.05) {
          this.frontCraterLipGfx
            .ellipse(x - 28, y + 10, 22, 10)
            .fill({ color: 0xd69f52, alpha: 0.85 * riseAlpha })
            .ellipse(x + 28, y + 10, 22, 10)
            .fill({ color: 0xd69f52, alpha: 0.85 * riseAlpha })
            .ellipse(x, y + 12, 34, 11)
            .fill({ color: 0xe9c27b, alpha: 0.78 * riseAlpha });
        }
      } else {
        // Fallback if sprite texture isn't loaded yet
        const rise = riseAlpha;
        if (rise <= 0.04) continue;
        const archH = 26 * rise;
        for (let k = -2; k <= 2; k++) {
          const kt = k / 2;
          const rx = x + kt * 22;
          const ry = y + 4 - (1 - kt * kt) * archH;
          const ringR = (21 - Math.abs(k) * 2.2) * (0.75 + 0.25 * rise);
          const plateCol = isFlashing ? 0xffffff : k % 2 === 0 ? 0xc28b4e : 0x9a6332;
          this.bodyGfx
            .ellipse(rx, ry, ringR * 0.92, ringR * 1.05)
            .fill({ color: plateCol })
            .stroke({ color: INK, width: 2.8 });
        }
      }
    }

    for (const [id, handle] of this.segmentHandles) {
      if (!activeIds.has(id)) {
        this.destroySegmentHandle(handle);
        this.segmentHandles.delete(id);
      }
    }
  }

  private drawEruptedHead(
    sw: SandwormBossState,
    hitFlash: number,
    envTime: number
  ): void {
    const t = Math.max(0, Math.min(1, sw.phaseElapsed / Math.max(0.1, sw.phaseDuration)));
    let emergeScale = 1;
    let biteSnap = 0;
    if (sw.phase === 'erupting') {
      emergeScale = Math.min(1, t / 0.35);
      biteSnap = Math.sin(Math.min(1, t / 0.5) * Math.PI);
    } else if (sw.phase === 'vulnerable') {
      emergeScale = lerp(1.0, 0.45, t);
    } else if (sw.phase === 'submerging') {
      emergeScale = Math.max(0.05, lerp(0.45, 0.05, easeInQuad(t)));
    }

    const cx = sw.strikeX;
    const cy = sw.strikeY;
    const isFlashing = hitFlash > 0;
    const rumbleX =
      sw.phase === 'vulnerable' || sw.phase === 'submerging'
        ? Math.sin(envTime * 48) * 1.4
        : 0;
    const shudderX = (isFlashing ? Math.sin(envTime * 90) * 4 : 0) + rumbleX;
    const swayX =
      sw.phase === 'vulnerable' ? Math.sin(envTime * (sw.enraged ? 6.5 : 4.2)) * 3.5 : 0;

    // Back half of blown-out sand crater base (~84px radius)
    const craterR =
      sw.phase === 'erupting'
        ? 84 * Math.min(1, t * 2.5)
        : sw.phase === 'submerging'
          ? lerp(84, 34, easeInQuad(t))
          : 84;
    this.bodyGfx
      .ellipse(cx, cy + 12, craterR, craterR * 0.56)
      .fill({ color: 0x3b210d, alpha: 0.88 })
      .stroke({ color: INK, width: 3.5 });

    // If painted sprite is loaded, render the masked emerging Shailud sprite!
    if (this.ensureHeadSprites() && this.headSprite && this.headFlashSprite) {
      let spriteY = cy + 24;
      let sx = this.headBaseScale;
      let sy = this.headBaseScale;
      let rot = 0;

      if (sw.phase === 'erupting') {
        const riseT = Math.min(1, t / 0.35);
        const rise = easeOutBack(riseT);
        const baseRiseY = lerp(cy + 210, cy + 8, rise);
        // Gentle start of descent from t=0.5..1.0 for a seamless handoff into vulnerable
        spriteY = t > 0.5 ? lerp(cy + 8, cy + 24, (t - 0.5) / 0.5) : baseRiseY;

        // Dynamic launch stretch on burst + snappy bite clamp squash around t=0.35
        const launchStretch = Math.max(0, 1 - t / 0.25) * 0.18;
        const snap = Math.exp(-Math.pow((t - 0.35) / 0.12, 2));
        sx *= 1 - launchStretch * 0.5 + snap * 0.16;
        sy *= 1 + launchStretch - snap * 0.12;
      } else if (sw.phase === 'vulnerable') {
        // Progressively sink back down into the sand over the vulnerable window
        spriteY = lerp(cy + 24, cy + 132, t);
        const breath = Math.sin(envTime * (sw.enraged ? 7.2 : 4.5));
        sy *= 1 + breath * 0.035;
        sx *= 1 - breath * 0.02;
        rot = Math.sin(envTime * (sw.enraged ? 5.0 : 3.1)) * 0.025;
      } else if (sw.phase === 'submerging') {
        const sink = easeInQuad(t);
        spriteY = lerp(cy + 132, cy + 220, sink);
        sx *= 1 - sink * 0.12;
      }

      // Aura / targetable glow ring around crater
      if (sw.phase === 'vulnerable') {
        const auraPulse = 0.78 + 0.22 * Math.sin(envTime * 8);
        this.bodyGfx
          .ellipse(cx, cy + 12, craterR * 1.16, craterR * 0.64)
          .stroke({
            color: sw.enraged ? 0xf97316 : 0xfacc15,
            width: 3,
            alpha: 0.72 * auraPulse,
          });
      }

      // Clip rectangle above crater lip (y <= cy + 16)
      this.headMask.clear();
      this.headMask
        .rect(cx - 170, cy - 290, 340, 306)
        .fill({ color: 0xffffff });

      this.headClipContainer.visible = true;
      this.headSprite.position.set(cx + swayX * 0.5 + shudderX, spriteY);
      this.headSprite.scale.set(sx, sy);
      this.headSprite.rotation = rot;
      this.headSprite.tint = sw.enraged ? 0xffd4b8 : 0xffffff;

      this.headFlashSprite.position.copyFrom(this.headSprite.position);
      this.headFlashSprite.scale.copyFrom(this.headSprite.scale);
      this.headFlashSprite.rotation = rot;
      this.headFlashSprite.visible = isFlashing;

      // Front upturned sand crater rim drawn IN FRONT of worm base seam
      this.frontCraterLipGfx
        .arc(cx, cy + 12, craterR * 0.98, 0.08 * Math.PI, 0.92 * Math.PI)
        .stroke({ color: 0xe8c178, width: 8, alpha: 0.92, cap: 'round' })
        .arc(cx, cy + 12, craterR * 1.03, 0.1 * Math.PI, 0.9 * Math.PI)
        .stroke({ color: INK, width: 2.5, alpha: 0.78, cap: 'round' });

      // Diegetic vulnerability countdown arc around crater rim
      if (sw.phase === 'vulnerable') {
        const remRatio = Math.max(0, 1 - t);
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * remRatio;
        this.frontCraterLipGfx
          .arc(cx, cy + 12, craterR * 1.12, startA, endA)
          .stroke({
            color: sw.enraged ? 0xef4444 : 0xfacc15,
            width: 4.5,
            alpha: 0.94,
            cap: 'round',
          });
      }
      return;
    }

    // Fallback procedural drawing if texture is not loaded yet
    this.bodyGfx
      .ellipse(cx, cy + 12, craterR * 1.06, craterR * 0.6)
      .stroke({ color: 0xe8c178, width: 6, alpha: 0.72 });

    if (sw.phase === 'vulnerable') {
      const remRatio = Math.max(0, 1 - t);
      const startA = -Math.PI / 2;
      const endA = startA + Math.PI * 2 * remRatio;
      this.bodyGfx
        .arc(cx, cy + 12, craterR * 1.12, startA, endA)
        .stroke({
          color: sw.enraged ? 0xef4444 : 0xfacc15,
          width: 4.5,
          alpha: 0.92,
          cap: 'round',
        });
    }

    const bodyHeight = 145 * emergeScale;
    const ringCount = 7;
    for (let i = 0; i < ringCount; i++) {
      const rt = i / (ringCount - 1);
      const rx = cx + Math.sin(rt * 2.4 + envTime * 2.5) * 16 * emergeScale + swayX * rt + shudderX;
      const ry = cy + 6 - rt * bodyHeight * 0.72;
      const plateR = lerp(52, 42, rt) * emergeScale;
      const baseCol = isFlashing ? 0xffffff : i % 2 === 0 ? 0xc28b4e : 0xa36834;

      this.bodyGfx
        .ellipse(rx, ry, plateR, plateR * 0.68)
        .fill({ color: baseCol })
        .stroke({ color: INK, width: 3.2 });

      if (!isFlashing) {
        this.bodyGfx
          .ellipse(rx - plateR * 0.25, ry - plateR * 0.18, plateR * 0.45, plateR * 0.26)
          .fill({ color: 0xeab875, alpha: 0.78 });

        const ventCol = sw.enraged ? 0xf97316 : 0xfacc15;
        this.bodyGfx
          .ellipse(rx - plateR * 0.62, ry + 2, 6 * emergeScale, 3.5 * emergeScale)
          .fill({ color: ventCol })
          .stroke({ color: INK, width: 1.4 })
          .ellipse(rx + plateR * 0.62, ry + 2, 6 * emergeScale, 3.5 * emergeScale)
          .fill({ color: ventCol })
          .stroke({ color: INK, width: 1.4 });
      }
    }

    const headX = cx + swayX + shudderX;
    const headY = cy - bodyHeight * 0.78;
    const mawR = (54 + biteSnap * 10) * emergeScale;

    this.bodyGfx
      .ellipse(headX, headY, mawR * 1.12, mawR * 0.96)
      .fill({ color: isFlashing ? 0xffffff : 0xc28b4e })
      .stroke({ color: INK, width: 3.8 });

    if (!isFlashing) {
      for (const side of [-1, 0, 1] as const) {
        const hx = headX + side * mawR * 0.48;
        const hy = headY - mawR * 0.82;
        this.bodyGfx
          .poly([hx - 7 * emergeScale, hy + 8, hx, hy - 14 * emergeScale, hx + 7 * emergeScale, hy + 8])
          .fill({ color: 0xeab875 })
          .stroke({ color: INK, width: 2.2 });
      }
    }

    const innerR = mawR * (0.76 - biteSnap * 0.14);
    this.bodyGfx
      .ellipse(headX, headY + 3, innerR, innerR * 0.84)
      .fill({ color: 0x2a0808 })
      .stroke({ color: INK, width: 3 });

    this.bodyGfx
      .ellipse(headX, headY + 4, innerR * 0.48, innerR * 0.4)
      .fill({ color: sw.enraged ? 0xef4444 : 0xd97706, alpha: 0.42 + 0.18 * Math.sin(envTime * 9) });

    const fangCount = 12;
    for (let f = 0; f < fangCount; f++) {
      const a = (Math.PI * 2 * f) / fangCount + (sw.phase === 'vulnerable' ? Math.sin(envTime * 4) * 0.04 : 0);
      const baseX = headX + Math.cos(a) * innerR * 0.96;
      const baseY = headY + 3 + Math.sin(a) * innerR * 0.82;
      const tipDist = innerR * (0.48 + biteSnap * 0.16);
      const tipX = headX + Math.cos(a) * (innerR * 0.96 - tipDist);
      const tipY = headY + 3 + Math.sin(a) * (innerR * 0.82 - tipDist * 0.85);
      const nx = -Math.sin(a) * 5.5 * emergeScale;
      const ny = Math.cos(a) * 5.5 * emergeScale;

      this.bodyGfx
        .poly([baseX - nx, baseY - ny, tipX, tipY, baseX + nx, baseY + ny])
        .fill({ color: 0xfef9c3 })
        .stroke({ color: INK, width: 1.8 });
    }
  }
}
