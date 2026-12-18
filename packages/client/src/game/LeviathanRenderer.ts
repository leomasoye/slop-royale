import * as PIXI from 'pixi.js';
import type { GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;
const LEVIATHAN_HEAD_URL = '/assets/units/unit-leviathan-front.png?v=3';
const LEVIATHAN_SEGMENT_URL = '/assets/units/unit-leviathan-segment.png?v=2';
const LEVIATHAN_TAIL_URL = '/assets/units/unit-leviathan-tail.png?v=2';
const SPINE_COUNT = 16;

interface SpineFrame {
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  hw: number;
  rot: number;
}

export class LeviathanRenderer {
  readonly subsurfaceContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private surgeWarningGfx = new PIXI.Graphics();
  private environmentGfx = new PIXI.Graphics();
  private spineShadowGfx = new PIXI.Graphics();
  private articulatedBodyContainer = new PIXI.Container();
  private spineOverlayGfx = new PIXI.Graphics();
  private shieldGfx = new PIXI.Graphics();
  private headContainer = new PIXI.Container();
  private beamGfx = new PIXI.Graphics();

  private bodyGeometry: PIXI.MeshGeometry | null = null;
  private bodyMesh: PIXI.Mesh<PIXI.MeshGeometry> | null = null;
  private meshPositions = new Float32Array(SPINE_COUNT * 4);
  private tailSprite: PIXI.Sprite | null = null;
  private tailBaseScale = 1;

  private headSprite: PIXI.Sprite | null = null;
  private headFlashSprite: PIXI.Sprite | null = null;
  private headBaseScale = 1;

  constructor() {
    this.subsurfaceContainer.addChild(this.surgeWarningGfx, this.environmentGfx);
    this.bodyContainer.addChild(
      this.spineShadowGfx,
      this.articulatedBodyContainer,
      this.spineOverlayGfx,
      this.shieldGfx,
      this.headContainer,
      this.beamGfx
    );
  }

  reset(): void {
    this.surgeWarningGfx.clear();
    this.environmentGfx.clear();
    this.spineShadowGfx.clear();
    this.spineOverlayGfx.clear();
    this.shieldGfx.clear();
    this.beamGfx.clear();
    this.articulatedBodyContainer.visible = false;
    this.headContainer.visible = false;
  }

  destroy(): void {
    this.reset();
    this.surgeWarningGfx.destroy();
    this.environmentGfx.destroy();
    this.spineShadowGfx.destroy();
    this.spineOverlayGfx.destroy();
    this.shieldGfx.destroy();
    this.beamGfx.destroy();

    if (this.bodyMesh) {
      this.bodyMesh.destroy();
      this.bodyMesh = null;
    }
    if (this.bodyGeometry) {
      this.bodyGeometry.destroy();
      this.bodyGeometry = null;
    }
    if (this.tailSprite) {
      this.tailSprite.destroy();
      this.tailSprite = null;
    }
    if (this.headSprite) {
      this.headSprite.destroy();
      this.headSprite = null;
    }
    if (this.headFlashSprite) {
      this.headFlashSprite.destroy();
      this.headFlashSprite = null;
    }
    this.articulatedBodyContainer.destroy({ children: true });
    this.headContainer.destroy({ children: true });
  }

  private ensureHeadSprites(): boolean {
    if (this.headSprite && this.headSprite.texture && this.headSprite.texture.width > 0) {
      return true;
    }
    const tex = PIXI.Assets.get<PIXI.Texture>(LEVIATHAN_HEAD_URL);
    if (!tex || tex.width <= 0) return false;

    const targetHeight = 134;
    this.headBaseScale = targetHeight / Math.max(1, tex.height);

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.56);
    sp.scale.set(this.headBaseScale);
    this.headSprite = sp;

    const flash = new PIXI.Sprite(tex);
    flash.anchor.set(0.5, 0.56);
    flash.scale.set(this.headBaseScale);
    flash.blendMode = 'add';
    flash.alpha = 0.85;
    flash.visible = false;
    this.headFlashSprite = flash;

    this.headContainer.addChild(sp, flash);
    return true;
  }

  private ensureBodyMesh(): boolean {
    if (this.bodyMesh && this.tailSprite) {
      return true;
    }
    const segTex = PIXI.Assets.get<PIXI.Texture>(LEVIATHAN_SEGMENT_URL);
    const tailTex = PIXI.Assets.get<PIXI.Texture>(LEVIATHAN_TAIL_URL);
    if (!segTex || segTex.width <= 0 || !tailTex || tailTex.width <= 0) {
      return false;
    }

    segTex.source.style.addressModeU = 'clamp-to-edge';
    segTex.source.style.addressModeV = 'repeat';
    segTex.source.style.update();

    const uvs = new Float32Array(SPINE_COUNT * 4);
    for (let i = 0; i < SPINE_COUNT; i++) {
      const v = (i / (SPINE_COUNT - 1)) * 2.4;
      uvs[i * 4 + 0] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
    }

    const indices = new Uint32Array((SPINE_COUNT - 1) * 6);
    for (let i = 0; i < SPINE_COUNT - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[i * 6 + 0] = a;
      indices[i * 6 + 1] = b;
      indices[i * 6 + 2] = c;
      indices[i * 6 + 3] = c;
      indices[i * 6 + 4] = b;
      indices[i * 6 + 5] = d;
    }

    const geom = new PIXI.MeshGeometry({
      positions: this.meshPositions,
      uvs,
      indices,
    });
    const mesh = new PIXI.Mesh({
      geometry: geom,
      texture: segTex,
    });

    this.tailBaseScale = 82 / Math.max(1, tailTex.height);
    const tail = new PIXI.Sprite(tailTex);
    tail.anchor.set(0.5, 0.22);
    tail.scale.set(this.tailBaseScale);

    this.bodyGeometry = geom;
    this.bodyMesh = mesh;
    this.tailSprite = tail;
    this.articulatedBodyContainer.addChild(tail, mesh);
    return true;
  }

  sync(state: GameState, _dt: number, envTime: number): void {
    this.surgeWarningGfx.clear();
    this.environmentGfx.clear();
    this.spineShadowGfx.clear();
    this.spineOverlayGfx.clear();
    this.shieldGfx.clear();
    this.beamGfx.clear();

    const lv = state.pveState?.leviathan;
    if (!lv) {
      this.articulatedBodyContainer.visible = false;
      this.headContainer.visible = false;
      return;
    }

    const boss = state.pveState?.bossUnitId
      ? state.units.find((u) => u.id === state.pveState?.bossUnitId)
      : state.units.find((u) => u.defId === 'leviathan');

    if (!boss || boss.hp <= 0) {
      this.articulatedBodyContainer.visible = false;
      this.headContainer.visible = false;
      return;
    }

    const isEnraged = lv.enraged;
    const isStaggered = lv.phase === 'staggered';
    const isSubmerged = lv.phase === 'diving_telegraph' || lv.phase === 'surging';
    const bodyAlpha = isSubmerged ? 0.34 : 0.98;

    // 0. Bioluminescent Arena Corals & Phase 3 Lateral Current Streams
    this.drawCoralAndCurrents(lv.coralGlow ?? 0, lv.currentDir ?? 0, isEnraged, envTime);

    // 1. Redesigned Tidal Surge Telegraph & Cel-Shaded Tsunami Crest
    if (lv.phase === 'diving_telegraph' || lv.phase === 'surging') {
      this.drawTidalSurge(
        lv.phase,
        lv.surgeLaneX,
        lv.surgeWidth,
        lv.phaseElapsed,
        lv.phaseDuration,
        lv.surgeProgress,
        envTime
      );
    }

    // 1b. Close-range Hydro Burst Telegraph (Phase 2+)
    if (
      (lv.tailWhipTelegraph ?? 0) > 0 &&
      lv.tailWhipX !== undefined &&
      lv.tailWhipY !== undefined
    ) {
      const whipDur = Math.max(0.1, lv.tailWhipDuration ?? 0.95);
      const prog = 1 - Math.max(0, Math.min(1, (lv.tailWhipTelegraph ?? 0) / whipDur));
      const whipR = lv.tailWhipRadius ?? 118;
      const pulse = 0.72 + 0.28 * Math.sin(envTime * 18);
      this.surgeWarningGfx
        .circle(lv.tailWhipX, lv.tailWhipY, whipR)
        .fill({ color: 0x0ea5e9, alpha: 0.1 + prog * 0.16 })
        .stroke({ color: 0xfacc15, width: 3.2, alpha: 0.85 * pulse })
        .circle(lv.tailWhipX, lv.tailWhipY, whipR * prog)
        .stroke({ color: 0x67e8f9, width: 2.2, alpha: 0.78 });
    }

    // 2. Single-Draw-Call Articulated Serpentine Mesh Ribbon + Tail
    const frames = this.buildSpineFrames(lv.spine, envTime, isEnraged, isStaggered);
    this.drawBodyWakeAndShadow(frames, bodyAlpha, envTime);
    if (this.ensureBodyMesh() && frames.length >= 2) {
      this.articulatedBodyContainer.visible = true;
      this.articulatedBodyContainer.alpha = bodyAlpha;
      this.syncBodyMesh(frames);
    } else {
      this.articulatedBodyContainer.visible = false;
      this.drawFallbackProceduralBody(frames, isEnraged, bodyAlpha);
    }

    // Phase 3 Bio-electric arcs along spine
    if (isEnraged && !isSubmerged && !isStaggered && frames.length >= 6) {
      for (let i = 1; i < frames.length - 3; i += 4) {
        const a = frames[i]!;
        const b = frames[i + 2]!;
        const jitterX = Math.sin(envTime * 22 + i * 3.1) * 9;
        const jitterY = Math.cos(envTime * 19 + i * 2.3) * 7;
        this.spineOverlayGfx
          .moveTo(a.cx, a.cy)
          .lineTo((a.cx + b.cx) * 0.5 + jitterX, (a.cy + b.cy) * 0.5 + jitterY)
          .lineTo(b.cx, b.cy)
          .stroke({ color: 0x22d3ee, width: 3, alpha: 0.72, cap: 'round' })
          .moveTo(a.cx, a.cy)
          .lineTo((a.cx + b.cx) * 0.5 + jitterX, (a.cy + b.cy) * 0.5 + jitterY)
          .lineTo(b.cx, b.cy)
          .stroke({ color: 0xfef08a, width: 1.4, alpha: 0.9, cap: 'round' });
      }
    }

    // 3. Hexagonal Runic Scale Shield + Channel Countdown Ring
    if (lv.shieldActive && !isSubmerged) {
      this.drawHexScaleShield(
        lv.headX,
        lv.headY,
        boss.shieldHp,
        boss.maxShieldHp,
        lv.shieldChannelRemaining ?? 0,
        lv.shieldChannelDuration ?? 12,
        envTime
      );
    }

    // 4. Staggered Stars & +25% Vulnerability Ring
    if (isStaggered) {
      const sPulse = 1 + 0.06 * Math.sin(envTime * 10);
      this.shieldGfx
        .circle(lv.headX, lv.headY, 64 * sPulse)
        .fill({ color: 0x22c55e, alpha: 0.14 })
        .stroke({ color: 0xfacc15, width: 3.2, alpha: 0.92 });
      for (let i = 0; i < 3; i++) {
        const a = envTime * 4.5 + (Math.PI * 2 * i) / 3;
        const sx = lv.headX + Math.cos(a) * 44;
        const sy = lv.headY - 52 + Math.sin(a) * 14;
        this.shieldGfx
          .poly([sx, sy - 6, sx + 5, sy, sx, sy + 6, sx - 5, sy])
          .fill({ color: 0xfef08a })
          .stroke({ color: INK, width: 1.6 });
      }
    }

    // 5. Leviathan Head Sprite (directional rotation aligned to mouth aim)
    const isAiming =
      (lv.sweepTelegraph ?? 0) > 0 ||
      (lv.sweepTimer ?? 0) > 0 ||
      (lv.breathCharge ?? 0) > 0.05;
    let headRot = 0;
    if (isStaggered) {
      headRot = Math.sin(envTime * 5) * 0.22;
    } else if (lv.phase === 'surging' || lv.phase === 'diving_telegraph') {
      headRot = 0;
    } else if (isAiming) {
      const aim = lv.breathAimAngle ?? Math.PI / 2;
      headRot = Math.max(-0.72, Math.min(0.72, aim - Math.PI / 2));
    } else if (lv.phase === 'resurfacing') {
      headRot = Math.sin(envTime * 6) * 0.1;
    } else {
      headRot = Math.sin(envTime * 3.0) * 0.07 + (boss.facingLeft ? 0.12 : -0.12);
    }

    if (this.ensureHeadSprites() && this.headSprite) {
      this.headContainer.visible = true;
      this.headContainer.position.set(lv.headX, lv.headY);
      this.headContainer.alpha = isSubmerged ? 0.45 : 1;
      this.headContainer.rotation = headRot;
      this.headSprite.scale.set(this.headBaseScale, this.headBaseScale);
      this.headSprite.tint = isStaggered ? 0xcbd5e1 : 0xffffff;
      if (this.headFlashSprite) {
        this.headFlashSprite.scale.copyFrom(this.headSprite.scale);
        this.headFlashSprite.visible = boss.hitFlash > 0;
      }
    }

    // 6. Jaw Charge Orb, Sweep Telegraph Preview & Active Sweeping Hydro-Plasma Beam
    if (!isSubmerged && !isStaggered) {
      const mouthX = lv.headX - Math.sin(headRot) * 42;
      const mouthY = lv.headY + Math.cos(headRot) * 42;
      const charge = lv.breathCharge ?? 0;

      if (charge > 0.05 && (lv.sweepTimer ?? 0) <= 0) {
        const r = 6 + charge * 13;
        this.beamGfx
          .circle(mouthX, mouthY, r * 1.45)
          .fill({ color: 0x22d3ee, alpha: 0.25 + charge * 0.25 })
          .circle(mouthX, mouthY, r)
          .fill({ color: 0x67e8f9, alpha: 0.88 })
          .stroke({ color: INK, width: 1.8 })
          .circle(mouthX, mouthY, r * 0.45)
          .fill({ color: 0xfef9c3 });
      }

      if ((lv.sweepTelegraph ?? 0) > 0) {
        const ang = lv.sweepStartAngle ?? Math.PI / 2;
        const beamLen = 340;
        const endX = mouthX + Math.cos(ang) * beamLen;
        const endY = mouthY + Math.sin(ang) * beamLen;
        const pulse = 0.55 + 0.45 * Math.sin(envTime * 22);
        this.beamGfx
          .moveTo(mouthX, mouthY)
          .lineTo(endX, endY)
          .stroke({ color: 0x22d3ee, width: 10, alpha: 0.28 * pulse, cap: 'round' })
          .moveTo(mouthX, mouthY)
          .lineTo(endX, endY)
          .stroke({ color: 0xfef08a, width: 3, alpha: 0.85 * pulse, cap: 'round' });
      } else if ((lv.sweepTimer ?? 0) > 0) {
        const ang = lv.sweepCurrentAngle ?? Math.PI / 2;
        const beamLen = 340;
        const endX = mouthX + Math.cos(ang) * beamLen;
        const endY = mouthY + Math.sin(ang) * beamLen;
        const pulseW = 1 + 0.14 * Math.sin(envTime * 30);

        this.beamGfx
          .moveTo(mouthX, mouthY)
          .lineTo(endX, endY)
          .stroke({ color: 0x0284c7, width: 30 * pulseW, alpha: 0.42, cap: 'round' })
          .moveTo(mouthX, mouthY)
          .lineTo(endX, endY)
          .stroke({ color: 0x22d3ee, width: 16 * pulseW, alpha: 0.86, cap: 'round' })
          .moveTo(mouthX, mouthY)
          .lineTo(endX, endY)
          .stroke({ color: 0xfef9c3, width: 6.5 * pulseW, alpha: 0.96, cap: 'round' });

        this.beamGfx
          .circle(mouthX, mouthY, 15 * pulseW)
          .fill({ color: 0xe0f2fe, alpha: 0.92 })
          .stroke({ color: 0x22d3ee, width: 3 })
          .circle(endX, endY, 20 * pulseW)
          .fill({ color: 0x67e8f9, alpha: 0.65 })
          .stroke({ color: INK, width: 2.2 });
      }
    }
  }

  private drawCoralAndCurrents(
    coralGlow: number,
    currentDir: -1 | 0 | 1,
    isEnraged: boolean,
    envTime: number
  ): void {
    const glow = Math.max(coralGlow, isEnraged ? 0.35 + 0.15 * Math.sin(envTime * 3) : 0);
    if (glow > 0.04) {
      const coralSpots: Array<[number, number, number]> = [
        [24, 240, 0x22d3ee],
        [516, 260, 0x38bdf8],
        [24, 520, 0xfacc15],
        [516, 500, 0x22d3ee],
      ];
      for (const [cx, cy, col] of coralSpots) {
        const r = 24 + glow * 16;
        this.environmentGfx
          .circle(cx, cy, r)
          .fill({ color: col, alpha: 0.14 * glow })
          .circle(cx, cy, r * 0.52)
          .fill({ color: 0xe0f2fe, alpha: 0.24 * glow });
      }
    }

    if (currentDir !== 0) {
      for (let row = 0; row < 5; row++) {
        const y = 210 + row * 105;
        const speed = currentDir * 190;
        const xBase = (((envTime * speed + row * 110) % 540) + 540) % 540;
        this.environmentGfx
          .moveTo(xBase - currentDir * 44, y)
          .lineTo(xBase, y + Math.sin(envTime * 6 + row) * 6)
          .lineTo(xBase + currentDir * 44, y)
          .stroke({ color: 0x67e8f9, width: 3.2, alpha: 0.38, cap: 'round' });
      }
    }
  }

  private drawTidalSurge(
    phase: 'diving_telegraph' | 'surging',
    surgeLaneX: number,
    surgeWidth: number,
    phaseElapsed: number,
    phaseDuration: number,
    surgeProgress: number,
    envTime: number
  ): void {
    const halfW = surgeWidth * 0.5;
    const laneLeft = surgeLaneX - halfW;
    const laneRight = surgeLaneX + halfW;
    const laneTop = 100;
    const laneH = 570;

    if (phase === 'diving_telegraph') {
      const prog = Math.max(0, Math.min(1, phaseElapsed / Math.max(0.1, phaseDuration)));
      const pulse = 0.55 + 0.45 * Math.sin(envTime * 15);
      const shadowY = laneTop + 70 + prog * (laneH - 160);
      this.surgeWarningGfx
        .roundRect(laneLeft, laneTop, surgeWidth, laneH, 16)
        .fill({ color: 0x082f49, alpha: 0.16 + prog * 0.18 })
        .stroke({ color: 0x67e8f9, width: 2.2, alpha: 0.55 * pulse });

      this.surgeWarningGfx
        .ellipse(surgeLaneX, shadowY, halfW * 0.72, 68)
        .fill({ color: 0x041521, alpha: 0.42 + prog * 0.25 });

      for (let c = 0; c < 5; c++) {
        const cy = laneTop + 65 + ((c * 110 + envTime * 165) % (laneH - 110));
        this.surgeWarningGfx
          .moveTo(surgeLaneX - 24, cy - 12)
          .lineTo(surgeLaneX, cy + 12)
          .lineTo(surgeLaneX + 24, cy - 12)
          .stroke({ color: 0xfef08a, width: 3.4, alpha: 0.78, cap: 'round' });
      }
    } else {
      const waveY = 120 + surgeProgress * 530;
      this.surgeWarningGfx
        .roundRect(laneLeft, laneTop, surgeWidth, laneH, 16)
        .fill({ color: 0x0284c7, alpha: 0.24 });

      this.surgeWarningGfx
        .poly([
          laneLeft - 6,
          waveY - 38,
          surgeLaneX,
          waveY - 56,
          laneRight + 6,
          waveY - 38,
          laneRight + 10,
          waveY + 12,
          surgeLaneX + halfW * 0.45,
          waveY + 26,
          surgeLaneX,
          waveY + 18,
          surgeLaneX - halfW * 0.45,
          waveY + 26,
          laneLeft - 10,
          waveY + 12,
        ])
        .fill({ color: 0x0ea5e9, alpha: 0.86 })
        .stroke({ color: INK, width: 3.6 });

      this.surgeWarningGfx
        .poly([
          laneLeft - 8,
          waveY + 4,
          laneLeft + halfW * 0.35,
          waveY + 20,
          surgeLaneX,
          waveY + 8,
          laneRight - halfW * 0.35,
          waveY + 20,
          laneRight + 8,
          waveY + 4,
          laneRight,
          waveY - 12,
          surgeLaneX,
          waveY - 6,
          laneLeft,
          waveY - 12,
        ])
        .fill({ color: 0xf0f9ff, alpha: 0.94 })
        .stroke({ color: INK, width: 2.6 });

      this.surgeWarningGfx
        .poly([
          surgeLaneX,
          waveY - 46,
          surgeLaneX + 13,
          waveY - 8,
          surgeLaneX,
          waveY + 2,
          surgeLaneX - 13,
          waveY - 8,
        ])
        .fill({ color: 0xfacc15 })
        .stroke({ color: INK, width: 2.6 });
    }
  }

  private drawHexScaleShield(
    hx: number,
    hy: number,
    shieldHp: number,
    maxShieldHp: number,
    channelRemaining: number,
    channelDuration: number,
    envTime: number
  ): void {
    const ratio = maxShieldHp > 0 ? shieldHp / maxShieldHp : 1;
    const pulse = 1 + 0.04 * Math.sin(envTime * 7);
    const r = 64 * pulse;

    const hexPts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      hexPts.push(hx + Math.cos(a) * r, hy + Math.sin(a) * r);
    }
    this.shieldGfx
      .poly(hexPts)
      .fill({ color: 0x22d3ee, alpha: 0.14 })
      .stroke({ color: 0xfacc15, width: 3.6, alpha: 0.92 });

    const innerR = r * 0.78;
    const innerPts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      innerPts.push(hx + Math.cos(a) * innerR, hy + Math.sin(a) * innerR);
    }
    this.shieldGfx.poly(innerPts).stroke({ color: 0x67e8f9, width: 1.8, alpha: 0.75 });

    if (ratio < 0.6) {
      const crackCol = ratio < 0.25 ? 0xfef08a : INK;
      this.shieldGfx
        .moveTo(hx - r * 0.45, hy - r * 0.35)
        .lineTo(hx - r * 0.12, hy - r * 0.08)
        .lineTo(hx - r * 0.3, hy + r * 0.28)
        .moveTo(hx + r * 0.4, hy - r * 0.2)
        .lineTo(hx + r * 0.1, hy + r * 0.15)
        .stroke({ color: crackCol, width: ratio < 0.25 ? 3 : 2.2, alpha: 0.9 });
    }

    if (channelRemaining > 0 && channelDuration > 0) {
      const cProg = Math.max(0, Math.min(1, channelRemaining / channelDuration));
      const arcR = r + 10;
      const startA = -Math.PI / 2;
      const endA = startA + Math.PI * 2 * cProg;
      this.shieldGfx
        .arc(hx, hy, arcR, startA, endA)
        .stroke({ color: 0xfacc15, width: 4, alpha: 0.95, cap: 'round' });
    }
  }

  private buildSpineFrames(
    spine: ReadonlyArray<{ x: number; y: number; angle: number }>,
    envTime: number,
    isEnraged: boolean,
    isStaggered: boolean
  ): SpineFrame[] {
    const n = spine.length;
    const frames: SpineFrame[] = [];
    if (n < 2) return frames;

    for (let i = 0; i < n; i++) {
      const pt = spine[i]!;
      const prev = spine[Math.max(0, i - 1)]!;
      const next = spine[Math.min(n - 1, i + 1)]!;
      let tx = prev.x - next.x;
      let ty = prev.y - next.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen > 0.001) {
        tx /= tLen;
        ty /= tLen;
      } else {
        tx = Math.cos(pt.angle);
        ty = Math.sin(pt.angle);
      }
      const nx = -ty;
      const ny = tx;

      const t = i / (n - 1);
      const swayAmp = isStaggered ? 0.5 : 1;
      const sway =
        i === 0
          ? 0
          : Math.sin(envTime * (isEnraged ? 5.6 : 3.8) - i * 0.65) *
            (2.2 + t * 5.0) *
            swayAmp;
      const cx = pt.x + nx * sway;
      const cy = pt.y + ny * sway;

      const hw = 30 * (1 - 0.7 * Math.pow(t, 1.05));
      const rot = Math.atan2(ty, tx) - Math.PI / 2;

      frames.push({ cx, cy, tx, ty, nx, ny, hw, rot });
    }
    return frames;
  }

  private drawBodyWakeAndShadow(frames: SpineFrame[], bodyAlpha: number, envTime: number): void {
    const n = frames.length;
    if (n < 2) return;

    for (let i = 1; i < n - 1; i += 3) {
      const f = frames[i]!;
      const wakeSpread = f.hw + 7 + Math.sin(envTime * 5 + i) * 2.5;
      this.spineShadowGfx
        .moveTo(f.cx + f.nx * (f.hw + 2), f.cy + f.ny * (f.hw + 2))
        .lineTo(
          f.cx + f.nx * wakeSpread - f.tx * 12,
          f.cy + f.ny * wakeSpread - f.ty * 12
        )
        .moveTo(f.cx - f.nx * (f.hw + 2), f.cy - f.ny * (f.hw + 2))
        .lineTo(
          f.cx - f.nx * wakeSpread - f.tx * 12,
          f.cy - f.ny * wakeSpread - f.ty * 12
        )
        .stroke({ color: 0xe0f2fe, width: 2.2, alpha: 0.22 * bodyAlpha, cap: 'round' });
    }

    const shadowPts: number[] = [];
    for (let i = 0; i < n; i++) {
      const f = frames[i]!;
      shadowPts.push(f.cx + f.nx * f.hw + 4, f.cy + f.ny * f.hw + 10);
    }
    for (let i = n - 1; i >= 0; i--) {
      const f = frames[i]!;
      shadowPts.push(f.cx - f.nx * f.hw + 4, f.cy - f.ny * f.hw + 10);
    }
    this.spineShadowGfx.poly(shadowPts).fill({ color: 0x041521, alpha: 0.34 * bodyAlpha });
  }

  private syncBodyMesh(frames: SpineFrame[]): void {
    const count = Math.min(SPINE_COUNT, frames.length);
    for (let i = 0; i < SPINE_COUNT; i++) {
      const f = frames[Math.min(i, count - 1)]!;
      this.meshPositions[i * 4 + 0] = f.cx + f.nx * f.hw;
      this.meshPositions[i * 4 + 1] = f.cy + f.ny * f.hw;
      this.meshPositions[i * 4 + 2] = f.cx - f.nx * f.hw;
      this.meshPositions[i * 4 + 3] = f.cy - f.ny * f.hw;
    }
    this.bodyGeometry?.getBuffer('aPosition').update();

    const tailFrame = frames[count - 1]!;
    if (this.tailSprite) {
      this.tailSprite.position.set(tailFrame.cx, tailFrame.cy);
      this.tailSprite.rotation = tailFrame.rot + Math.PI;
      this.tailSprite.scale.set(this.tailBaseScale);
    }
  }

  private drawFallbackProceduralBody(
    frames: SpineFrame[],
    isEnraged: boolean,
    bodyAlpha: number
  ): void {
    const n = frames.length;
    if (n < 2) return;
    const bodyPts: number[] = [];
    for (let i = 0; i < n; i++) {
      const f = frames[i]!;
      bodyPts.push(f.cx + f.nx * f.hw, f.cy + f.ny * f.hw);
    }
    for (let i = n - 1; i >= 0; i--) {
      const f = frames[i]!;
      bodyPts.push(f.cx - f.nx * f.hw, f.cy - f.ny * f.hw);
    }
    this.spineShadowGfx
      .poly(bodyPts)
      .fill({ color: isEnraged ? 0x1e1b4b : 0x0f4c81, alpha: bodyAlpha })
      .stroke({ color: INK, width: 3.2, alpha: bodyAlpha });
  }
}
