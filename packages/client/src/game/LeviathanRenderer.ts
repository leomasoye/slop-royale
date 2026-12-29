import * as PIXI from 'pixi.js';
import type { GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;
const LEVIATHAN_HEAD_URL = '/assets/units/unit-leviathan-front.png?v=3';
const LEVIATHAN_SEGMENT_URL = '/assets/units/unit-leviathan-segment.png?v=2';
const LEVIATHAN_TAIL_URL = '/assets/units/unit-leviathan-tail.png?v=2';
const SPINE_COUNT = 16;
const MAX_SURGE_SPRAY = 68;

interface SurgeSprayParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  ttl: number;
  kind: 'foam' | 'droplet' | 'spark';
  color: number;
}

interface SpineFrame {
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  hw: number;
  rot: number;
  emerge: number;
}

export class LeviathanRenderer {
  readonly subsurfaceContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private surgeWarningGfx = new PIXI.Graphics();
  private environmentGfx = new PIXI.Graphics();
  private spineShadowGfx = new PIXI.Graphics();
  private articulatedBodyContainer = new PIXI.Container();
  private spineOverlayGfx = new PIXI.Graphics();
  private finAndCollarGfx = new PIXI.Graphics();
  private shieldGfx = new PIXI.Graphics();
  private surgeCrestGfx = new PIXI.Graphics();
  private surgeSprayGfx = new PIXI.Graphics();
  private headContainer = new PIXI.Container();
  private beamGfx = new PIXI.Graphics();

  private surgeSpray: SurgeSprayParticle[] = [];
  private surgeSprayAccum = 0;
  private wasSurging = false;
  private lastSurgeLaneX = 270;
  private lastSurgeWidth = 170;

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
      this.finAndCollarGfx,
      this.shieldGfx,
      this.surgeCrestGfx,
      this.surgeSprayGfx,
      this.headContainer,
      this.beamGfx
    );
  }

  reset(): void {
    this.surgeWarningGfx.clear();
    this.environmentGfx.clear();
    this.spineShadowGfx.clear();
    this.spineOverlayGfx.clear();
    this.finAndCollarGfx.clear();
    this.shieldGfx.clear();
    this.surgeCrestGfx.clear();
    this.surgeSprayGfx.clear();
    this.beamGfx.clear();
    this.surgeSpray = [];
    this.surgeSprayAccum = 0;
    this.wasSurging = false;
    this.articulatedBodyContainer.visible = false;
    this.headContainer.visible = false;
  }

  destroy(): void {
    this.reset();
    this.surgeWarningGfx.destroy();
    this.environmentGfx.destroy();
    this.spineShadowGfx.destroy();
    this.spineOverlayGfx.destroy();
    this.finAndCollarGfx.destroy();
    this.shieldGfx.destroy();
    this.surgeCrestGfx.destroy();
    this.surgeSprayGfx.destroy();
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

  sync(state: GameState, dt: number, envTime: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.surgeWarningGfx.clear();
    this.environmentGfx.clear();
    this.spineShadowGfx.clear();
    this.spineOverlayGfx.clear();
    this.finAndCollarGfx.clear();
    this.shieldGfx.clear();
    this.surgeCrestGfx.clear();
    this.surgeSprayGfx.clear();
    this.beamGfx.clear();

    const lv = state.pveState?.leviathan;
    if (!lv) {
      this.articulatedBodyContainer.visible = false;
      this.headContainer.visible = false;
      if (this.surgeSpray.length > 0) this.stepAndDrawSurgeSpray(safeDt);
      return;
    }

    const boss = state.pveState?.bossUnitId
      ? state.units.find((u) => u.id === state.pveState?.bossUnitId)
      : state.units.find((u) => u.defId === 'leviathan');

    if (!boss || boss.hp <= 0) {
      this.articulatedBodyContainer.visible = false;
      this.headContainer.visible = false;
      if (this.surgeSpray.length > 0) this.stepAndDrawSurgeSpray(safeDt);
      return;
    }

    const isEnraged = lv.enraged;
    const isStaggered = lv.phase === 'staggered';
    const isSubmerged = lv.phase === 'diving_telegraph' || lv.phase === 'surging';

    // Progressive smooth submersion / resurfacing alpha instead of sudden pop
    let bodyAlpha = 0.98;
    let headAlpha = 1;
    if (lv.phase === 'diving_telegraph') {
      const diveProg = Math.min(1, lv.phaseElapsed / Math.max(0.1, lv.phaseDuration));
      bodyAlpha = 0.95 - diveProg * 0.62;
      headAlpha = 1 - diveProg * 0.56;
    } else if (lv.phase === 'surging') {
      bodyAlpha = 0.34;
      headAlpha = 0.45;
    } else if (lv.phase === 'resurfacing') {
      const resProg = Math.min(1, lv.phaseElapsed / Math.max(0.1, lv.phaseDuration));
      bodyAlpha = 0.52 + resProg * 0.46;
      headAlpha = 0.65 + resProg * 0.35;
    }

    // 0. Bioluminescent Arena Corals & Phase 3 Lateral Current Streams
    this.drawCoralAndCurrents(lv.coralGlow ?? 0, lv.currentDir ?? 0, isEnraged, envTime);

    // 0b. Energy tethers connecting Leviathan's Scale Shield to active Dorsal Coils
    if (lv.coils && lv.coils.length > 0) {
      this.drawCoilTethers(lv.headX, lv.headY, lv.coils, isEnraged, envTime);
    }

    // 1. Redesigned Tidal Surge Telegraph & Cel-Shaded Tsunami Crest
    if (lv.phase === 'diving_telegraph' || lv.phase === 'surging') {
      this.drawTidalSurge(
        lv.phase,
        lv.surgeLaneX,
        lv.surgeWidth,
        lv.phaseElapsed,
        lv.phaseDuration,
        lv.surgeProgress,
        envTime,
        safeDt
      );
      if (lv.phase === 'surging') {
        this.wasSurging = true;
        this.lastSurgeLaneX = lv.surgeLaneX;
        this.lastSurgeWidth = lv.surgeWidth;
      }
    } else if (this.wasSurging) {
      this.wasSurging = false;
      this.emitSurgeCrashBurst(this.lastSurgeLaneX, this.lastSurgeWidth, 640);
    }

    if (this.surgeSpray.length > 0) {
      this.stepAndDrawSurgeSpray(safeDt);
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

    // 2. Single-Draw-Call Articulated Serpentine Mesh Ribbon with Surface Cresting + Foam Rings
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

    // 2b. Surface Foam Break Rings + Bioluminescent Dorsal Spines (tail-to-mouth charge wave!)
    const chargeLevel = Math.max(
      lv.breathCharge ?? 0,
      (lv.sweepTelegraph ?? 0) > 0 ? 0.85 : (lv.sweepTimer ?? 0) > 0 ? 1 : 0
    );
    this.drawDorsalCrestsAndFoam(frames, bodyAlpha, chargeLevel, isEnraged, isStaggered, envTime);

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

    // 5. Leviathan Head Sprite + Articulated Pectoral Fins & Neck Collar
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

    this.drawPectoralFinsAndCollar(
      lv.headX,
      lv.headY,
      headRot,
      headAlpha,
      isSubmerged,
      isEnraged,
      isStaggered,
      envTime
    );

    if (this.ensureHeadSprites() && this.headSprite) {
      this.headContainer.visible = true;
      this.headContainer.position.set(lv.headX, lv.headY);
      this.headContainer.alpha = headAlpha;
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

  private drawCoilTethers(
    hx: number,
    hy: number,
    coils: ReadonlyArray<{ unitId: string; x: number; y: number }>,
    isEnraged: boolean,
    envTime: number
  ): void {
    const pulse = 0.55 + 0.45 * Math.sin(envTime * 11);
    for (let i = 0; i < coils.length; i++) {
      const c = coils[i]!;
      const midX = (hx + c.x) * 0.5 + Math.sin(envTime * 5 + i * 2) * 18;
      const midY = (hy + c.y) * 0.5;
      // Submerged dark serpentine loop shadow connecting head to dorsal coil
      this.environmentGfx
        .moveTo(hx, hy)
        .quadraticCurveTo(midX, midY, c.x, c.y)
        .stroke({ color: 0x062338, width: 26, alpha: 0.32, cap: 'round' })
        .moveTo(hx, hy)
        .quadraticCurveTo(midX, midY, c.x, c.y)
        .stroke({
          color: isEnraged ? 0xfacc15 : 0x22d3ee,
          width: 4.5,
          alpha: 0.52 * pulse,
          cap: 'round',
        })
        .moveTo(hx, hy)
        .quadraticCurveTo(midX, midY, c.x, c.y)
        .stroke({ color: 0xfef9c3, width: 1.6, alpha: 0.85 * pulse, cap: 'round' });

      // Foaming water ring beneath each emerging dorsal coil
      const ringR = 30 + Math.sin(envTime * 6 + i) * 3;
      this.environmentGfx
        .ellipse(c.x, c.y + 8, ringR, ringR * 0.46)
        .fill({ color: 0x082f49, alpha: 0.34 })
        .stroke({ color: 0xe0f2fe, width: 2.4, alpha: 0.72 })
        .ellipse(c.x, c.y + 8, ringR + 7, (ringR + 7) * 0.46)
        .stroke({ color: 0xfacc15, width: 1.8, alpha: 0.55 * pulse });
    }
  }

  private drawPectoralFinsAndCollar(
    hx: number,
    hy: number,
    headRot: number,
    alpha: number,
    isSubmerged: boolean,
    isEnraged: boolean,
    isStaggered: boolean,
    envTime: number
  ): void {
    const cosR = Math.cos(headRot);
    const sinR = Math.sin(headRot);
    const toWorld = (lx: number, ly: number): [number, number] => [
      hx + lx * cosR - ly * sinR,
      hy + lx * sinR + ly * cosR,
    ];

    const rowFreq = isStaggered ? 1.8 : isEnraged ? 5.8 : 3.6;
    const rowSwing = isSubmerged ? -14 : Math.sin(envTime * rowFreq) * 11;
    const finSpread = isSubmerged ? 0.62 : 1.0;
    const finFill = isEnraged ? 0x1e3a8a : 0x0e7490;
    const finMembrane = isEnraged ? 0x38bdf8 : 0x22d3ee;

    for (const side of [-1, 1] as const) {
      const [bx, by] = toWorld(side * 24, -18);
      const [tipX, tipY] = toWorld(side * (66 * finSpread), -32 + rowSwing);
      const [midX, midY] = toWorld(side * (56 * finSpread), -4 + rowSwing * 0.65);
      const [rootX, rootY] = toWorld(side * 22, 6);

      this.finAndCollarGfx
        .poly([bx, by, tipX, tipY, midX, midY, rootX, rootY])
        .fill({ color: finFill, alpha: 0.92 * alpha })
        .stroke({ color: INK, width: 2.8, alpha });

      // Translucent bioluminescent fin membrane highlight
      const [h1x, h1y] = toWorld(side * 30, -14);
      const [h2x, h2y] = toWorld(side * (56 * finSpread), -24 + rowSwing * 0.85);
      const [h3x, h3y] = toWorld(side * (47 * finSpread), -7 + rowSwing * 0.55);
      this.finAndCollarGfx
        .poly([h1x, h1y, h2x, h2y, h3x, h3y])
        .fill({ color: finMembrane, alpha: 0.42 * alpha });

      // Golden fin spine rib
      this.finAndCollarGfx
        .moveTo(bx, by)
        .lineTo(tipX, tipY)
        .stroke({ color: 0xfacc15, width: 2, alpha: 0.78 * alpha, cap: 'round' });
    }

    // Armored neck collar seamlessly joining the 3/4 head into the serpentine body
    const [c1x, c1y] = toWorld(-27, -26);
    const [c2x, c2y] = toWorld(0, -38);
    const [c3x, c3y] = toWorld(27, -26);
    const [c4x, c4y] = toWorld(20, -10);
    const [c5x, c5y] = toWorld(-20, -10);
    this.finAndCollarGfx
      .poly([c1x, c1y, c2x, c2y, c3x, c3y, c4x, c4y, c5x, c5y])
      .fill({ color: isEnraged ? 0x172554 : 0x0c4a6e, alpha: 0.96 * alpha })
      .stroke({ color: INK, width: 2.8, alpha });
  }

  private drawDorsalCrestsAndFoam(
    frames: SpineFrame[],
    bodyAlpha: number,
    chargeLevel: number,
    isEnraged: boolean,
    isStaggered: boolean,
    envTime: number
  ): void {
    const n = frames.length;
    if (n < 4) return;

    // 1. White-cyan breaking surface foam rings where arches crest above water
    for (let i = 2; i < n - 1; i++) {
      const f = frames[i]!;
      if (f.emerge > 0.7) {
        const crestStrength = (f.emerge - 0.7) / 0.3;
        const rX = f.hw * 1.28;
        const rY = f.hw * 0.52;
        this.spineShadowGfx
          .ellipse(f.cx, f.cy + 4, rX, rY)
          .stroke({
            color: 0xe0f2fe,
            width: 2.4,
            alpha: (0.28 + crestStrength * 0.42) * bodyAlpha,
          });
      }
    }

    // 2. Bioluminescent dorsal spines (light up tail -> mouth as plasma charges!)
    for (let i = 1; i < n - 2; i += 2) {
      const f = frames[i]!;
      const tailToHeadPos = 1 - i / Math.max(1, n - 2);
      const isLitByCharge =
        chargeLevel > 0.05 && tailToHeadPos <= Math.min(1, chargeLevel * 1.15);
      const ridgeH = (11 - (i / n) * 5) * (0.75 + 0.35 * f.emerge);
      const spineColor = isStaggered
        ? 0x64748b
        : isLitByCharge
          ? 0xfef08a
          : isEnraged
            ? 0x38bdf8
            : 0x22d3ee;
      const spineAlpha = (isLitByCharge ? 0.96 : 0.45 + f.emerge * 0.45) * bodyAlpha;

      const tipX = f.cx - f.tx * 5;
      const tipY = f.cy - f.ty * 5 - ridgeH;
      const p1x = f.cx + f.nx * 4;
      const p1y = f.cy + f.ny * 4;
      const p2x = f.cx - f.nx * 4;
      const p2y = f.cy - f.ny * 4;

      this.spineOverlayGfx
        .poly([p1x, p1y, tipX, tipY, p2x, p2y])
        .fill({ color: spineColor, alpha: spineAlpha })
        .stroke({ color: INK, width: 1.6, alpha: bodyAlpha });

      if (isLitByCharge) {
        const glowPulse = 0.65 + 0.35 * Math.sin(envTime * 24 - i);
        this.spineOverlayGfx
          .circle(tipX, tipY, 5.5)
          .fill({ color: 0x67e8f9, alpha: 0.48 * glowPulse * bodyAlpha });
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

  private pushSurgeSpray(p: SurgeSprayParticle): void {
    while (this.surgeSpray.length >= MAX_SURGE_SPRAY) {
      this.surgeSpray.shift();
    }
    this.surgeSpray.push(p);
  }

  private emitSurgeSpray(
    surgeLaneX: number,
    surgeWidth: number,
    waveY: number,
    dt: number
  ): void {
    this.surgeSprayAccum += dt * 42;
    const halfW = surgeWidth * 0.5 + 10;
    while (this.surgeSprayAccum >= 1) {
      this.surgeSprayAccum -= 1;
      const u = Math.random() * 2 - 1;
      const bow = (1 - u * u) * 26;
      const sx = surgeLaneX + u * halfW;
      const sy = waveY + bow - 10 + (Math.random() - 0.5) * 14;
      const roll = Math.random();
      if (roll < 0.48) {
        this.pushSurgeSpray({
          x: sx,
          y: sy,
          vx: u * (55 + Math.random() * 85) + (Math.random() - 0.5) * 32,
          vy: -28 - Math.random() * 52,
          r: 5 + Math.random() * 5.5,
          age: 0,
          ttl: 0.34 + Math.random() * 0.22,
          kind: 'foam',
          color: Math.random() < 0.65 ? 0xf8fafc : 0xbae6fd,
        });
      } else if (roll < 0.84) {
        this.pushSurgeSpray({
          x: sx,
          y: sy,
          vx: u * (95 + Math.random() * 120),
          vy: 45 + Math.random() * 95,
          r: 2.6 + Math.random() * 2.4,
          age: 0,
          ttl: 0.26 + Math.random() * 0.16,
          kind: 'droplet',
          color: Math.random() < 0.5 ? 0xe0f2fe : 0x67e8f9,
        });
      } else {
        this.pushSurgeSpray({
          x: sx,
          y: sy - 6,
          vx: u * (65 + Math.random() * 75),
          vy: -35 + Math.random() * 65,
          r: 3 + Math.random() * 2,
          age: 0,
          ttl: 0.22 + Math.random() * 0.14,
          kind: 'spark',
          color: Math.random() < 0.35 ? 0xfef08a : 0x67e8f9,
        });
      }
    }
  }

  private emitSurgeCrashBurst(surgeLaneX: number, surgeWidth: number, y: number): void {
    const halfW = surgeWidth * 0.5;
    for (let i = 0; i < 18; i++) {
      const u = (i / 17) * 2 - 1;
      const sx = surgeLaneX + u * halfW * (0.9 + Math.random() * 0.2);
      const isFoam = i % 2 === 0;
      this.pushSurgeSpray({
        x: sx,
        y: y + (Math.random() - 0.5) * 18,
        vx: u * (70 + Math.random() * 90),
        vy: isFoam ? -35 - Math.random() * 55 : 25 + Math.random() * 85,
        r: isFoam ? 7 + Math.random() * 6 : 3 + Math.random() * 2.5,
        age: 0,
        ttl: isFoam ? 0.42 + Math.random() * 0.2 : 0.3 + Math.random() * 0.16,
        kind: isFoam ? 'foam' : 'droplet',
        color: isFoam ? 0xf8fafc : 0x67e8f9,
      });
    }
  }

  private stepAndDrawSurgeSpray(dt: number): void {
    const next: SurgeSprayParticle[] = [];
    for (const p of this.surgeSpray) {
      p.age += dt;
      if (p.age >= p.ttl) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'droplet') {
        p.vy += 180 * dt;
      } else if (p.kind === 'foam') {
        p.vx *= Math.max(0, 1 - dt * 2.6);
        p.vy *= Math.max(0, 1 - dt * 2.4);
      } else {
        p.vx *= Math.max(0, 1 - dt * 3.0);
        p.vy *= Math.max(0, 1 - dt * 3.0);
      }
      const t = p.age / p.ttl;
      const alpha = t < 0.2 ? 0.95 : (1 - (t - 0.2) / 0.8) * 0.95;

      if (p.kind === 'foam') {
        const rad = p.r * (0.75 + t * 0.75);
        this.surgeSprayGfx
          .circle(p.x, p.y, rad)
          .fill({ color: p.color, alpha: alpha * 0.86 })
          .stroke({ color: INK, width: 1.2, alpha: alpha * 0.45 });
      } else if (p.kind === 'droplet') {
        const ang = Math.atan2(p.vy, p.vx);
        const len = p.r * 3.2;
        this.surgeSprayGfx
          .moveTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len)
          .lineTo(p.x, p.y)
          .stroke({ color: p.color, width: Math.max(1.4, p.r * 1.1), alpha, cap: 'round' });
      } else {
        const s = p.r * (1.2 - t * 0.65);
        this.surgeSprayGfx
          .poly([p.x, p.y - s, p.x + s * 0.6, p.y, p.x, p.y + s, p.x - s * 0.6, p.y])
          .fill({ color: p.color, alpha });
      }
      next.push(p);
    }
    this.surgeSpray = next;
  }

  private drawTidalSurge(
    phase: 'diving_telegraph' | 'surging',
    surgeLaneX: number,
    surgeWidth: number,
    phaseElapsed: number,
    phaseDuration: number,
    surgeProgress: number,
    envTime: number,
    dt: number
  ): void {
    const halfW = surgeWidth * 0.5;
    const laneLeft = surgeLaneX - halfW;
    const laneRight = surgeLaneX + halfW;
    const laneTop = 100;
    const laneH = 570;

    if (phase === 'diving_telegraph') {
      const prog = Math.max(0, Math.min(1, phaseElapsed / Math.max(0.1, phaseDuration)));
      const pulse = 0.55 + 0.45 * Math.sin(envTime * 15);

      // 1. Undulating abyssal current channel
      const channelPts: number[] = [];
      const edgeSamples = 10;
      for (let k = 0; k <= edgeSamples; k++) {
        const t = k / edgeSamples;
        const y = laneTop + t * laneH;
        const wave = Math.sin(envTime * 7 + k * 0.9) * 5;
        channelPts.push(laneLeft + wave, y);
      }
      for (let k = edgeSamples; k >= 0; k--) {
        const t = k / edgeSamples;
        const y = laneTop + t * laneH;
        const wave = Math.sin(envTime * 7 + k * 0.9 + 1.4) * 5;
        channelPts.push(laneRight + wave, y);
      }
      this.surgeWarningGfx
        .poly(channelPts)
        .fill({ color: 0x082f49, alpha: 0.18 + prog * 0.18 })
        .stroke({ color: 0x22d3ee, width: 2.4, alpha: 0.52 + 0.25 * pulse });

      // 2. Four longitudinal flowing current ribbons
      for (let r = 0; r < 4; r++) {
        const u = -0.68 + (r / 3) * 1.36;
        const baseX = surgeLaneX + u * halfW;
        const offsetY = (envTime * (120 + r * 18) + r * 95) % (laneH - 120);
        const ry = laneTop + 30 + offsetY;
        const ribbonLen = 68 + (r % 2) * 26;
        this.surgeWarningGfx
          .moveTo(baseX, ry)
          .quadraticCurveTo(baseX + Math.sin(envTime * 5 + r) * 8, ry + ribbonLen * 0.5, baseX, ry + ribbonLen)
          .stroke({ color: r % 2 === 0 ? 0x0ea5e9 : 0x67e8f9, width: 2.4, alpha: 0.34 + prog * 0.18, cap: 'round' });
      }

      // 3. Multi-segment sinuous submerged Leviathan shadow
      const headShadowY = laneTop + 45 + prog * prog * (laneH - 140);
      for (let seg = 6; seg >= 0; seg--) {
        const t = seg / 6;
        const sy = Math.max(laneTop + 18, headShadowY - seg * 26);
        const sway = Math.sin(envTime * 8.5 - seg * 0.85) * (8 + t * 10);
        const rx = halfW * (0.48 - t * 0.22);
        const ry = 22 - t * 6;
        this.surgeWarningGfx
          .ellipse(surgeLaneX + sway, sy, rx, ry)
          .fill({ color: 0x041521, alpha: (0.38 + prog * 0.24) * (1 - t * 0.22) });
        if (seg < 5) {
          this.surgeWarningGfx
            .circle(surgeLaneX + sway, sy, 3.2 - t * 0.8)
            .fill({ color: 0x22d3ee, alpha: 0.45 + 0.35 * Math.sin(envTime * 16 - seg) });
        }
      }

      // 4. Five scrolling dual-layered directional danger chevrons
      for (let c = 0; c < 5; c++) {
        const rawOffset = (c * (laneH / 5) + envTime * 185) % laneH;
        const cy = laneTop + rawOffset;
        const edgeFade = Math.min(1, Math.min(rawOffset / 60, (laneH - rawOffset) / 60));
        this.surgeWarningGfx
          .moveTo(surgeLaneX - 28, cy - 12)
          .lineTo(surgeLaneX, cy + 12)
          .lineTo(surgeLaneX + 28, cy - 12)
          .stroke({ color: 0x22d3ee, width: 6, alpha: 0.42 * edgeFade, cap: 'round', join: 'round' })
          .moveTo(surgeLaneX - 24, cy - 11)
          .lineTo(surgeLaneX, cy + 10)
          .lineTo(surgeLaneX + 24, cy - 11)
          .stroke({ color: 0xfef08a, width: 2.6, alpha: 0.85 * edgeFade, cap: 'round', join: 'round' });
      }

      // 5. Swelling pre-crest foam boil at top edge
      if (prog > 0.5) {
        const boil = (prog - 0.5) * 2;
        for (let b = 0; b < 7; b++) {
          const u = (b / 6) * 2 - 1;
          const bx = surgeLaneX + u * halfW * 0.92;
          const by = laneTop + 10 + Math.sin(envTime * 18 + b * 1.4) * 5 + (1 - u * u) * 14 * boil;
          const br = (9 + boil * 15) * (0.78 + 0.22 * Math.sin(envTime * 14 + b));
          this.surgeWarningGfx
            .ellipse(bx, by, br * 1.35, br * 0.8)
            .fill({ color: b % 2 === 0 ? 0xe0f2fe : 0xbae6fd, alpha: 0.35 + boil * 0.5 });
        }
      }
    } else {
      const waveY = 120 + surgeProgress * 530;
      const fadeEnd = surgeProgress > 0.88 ? Math.max(0, 1 - (surgeProgress - 0.88) / 0.12) : 1;

      // A. Subsurface wash & drawback (drawn on surgeWarningGfx below units)
      for (let k = 0; k < 6; k++) {
        const u = (k / 5) * 2 - 1;
        const dx = surgeLaneX + u * halfW * 0.82;
        const bowAhead = (1 - u * u) * 26;
        const drawTop = waveY + bowAhead + 18;
        this.surgeWarningGfx
          .moveTo(dx, drawTop + 52)
          .lineTo(dx - u * 8, drawTop + 6)
          .stroke({ color: 0xbae6fd, width: 2.0, alpha: 0.36 * fadeEnd, cap: 'round' });
      }

      const wakeH = Math.max(24, waveY - laneTop);
      this.surgeWarningGfx
        .roundRect(laneLeft - 4, laneTop, surgeWidth + 8, wakeH, 14)
        .fill({ color: 0x0284c7, alpha: 0.26 * fadeEnd });

      // V-wake foam streaks & trailing caustic rings
      for (let s = 0; s < 5; s++) {
        const trailDist = 26 + s * 46;
        const sy = waveY - trailDist;
        if (sy < laneTop + 12) continue;
        const trailFade = Math.max(0, 1 - trailDist / Math.max(120, wakeH)) * fadeEnd;
        const spread = halfW * (0.42 + s * 0.14);
        this.surgeWarningGfx
          .moveTo(surgeLaneX - spread * 0.35, sy - 10)
          .lineTo(surgeLaneX - spread, sy + 18)
          .moveTo(surgeLaneX + spread * 0.35, sy - 10)
          .lineTo(surgeLaneX + spread, sy + 18)
          .stroke({ color: 0xbae6fd, width: 3.0, alpha: 0.45 * trailFade, cap: 'round' });
        if (s % 2 === 1) {
          this.surgeWarningGfx
            .ellipse(
              surgeLaneX + Math.sin(envTime * 5 + s) * 18,
              sy,
              14 + s * 3,
              6 + s * 1.4
            )
            .stroke({ color: 0x67e8f9, width: 1.8, alpha: 0.42 * trailFade });
        }
      }

      // B. Towering 2.5D Cel-Shaded Curling Wave Wall (drawn on surgeCrestGfx above units)
      const cols = 10;
      const spanLeft = laneLeft - 14;
      const spanRight = laneRight + 14;
      const sampleX = (i: number) => spanLeft + ((spanRight - spanLeft) * i) / cols;
      const sampleBow = (i: number) => {
        const u = (i / cols) * 2 - 1;
        return (1 - u * u) * 26;
      };
      const sampleChop = (i: number) => Math.sin(envTime * 15 + i * 1.15) * 5.5;

      // Layer 1: Dark ground shadow / trough ahead of wave
      const shadowPts: number[] = [];
      for (let i = 0; i <= cols; i++) {
        const x = sampleX(i);
        const y = waveY + sampleBow(i) + 14;
        shadowPts.push(x, y);
      }
      for (let i = cols; i >= 0; i--) {
        const x = sampleX(i);
        const y = waveY + sampleBow(i) + 34;
        shadowPts.push(x, y);
      }
      this.surgeCrestGfx
        .poly(shadowPts)
        .fill({ color: 0x041521, alpha: 0.4 * fadeEnd });

      // Layer 2: Deep abyssal swell base
      const basePts: number[] = [];
      for (let i = 0; i <= cols; i++) {
        basePts.push(sampleX(i), waveY + sampleBow(i) - 58 + sampleChop(i) * 0.4);
      }
      for (let i = cols; i >= 0; i--) {
        basePts.push(sampleX(i), waveY + sampleBow(i) + 18);
      }
      this.surgeCrestGfx
        .poly(basePts)
        .fill({ color: 0x0c4a6e, alpha: 0.9 * fadeEnd })
        .stroke({ color: INK, width: 3.4, alpha: fadeEnd });

      // Layer 3: Vibrant cerulean / turquoise mid-barrel + bioluminescent veins
      const midPts: number[] = [];
      for (let i = 0; i <= cols; i++) {
        midPts.push(sampleX(i), waveY + sampleBow(i) - 42 + sampleChop(i) * 0.55);
      }
      for (let i = cols; i >= 0; i--) {
        midPts.push(sampleX(i), waveY + sampleBow(i) + 10);
      }
      this.surgeCrestGfx
        .poly(midPts)
        .fill({ color: 0x0ea5e9, alpha: 0.88 * fadeEnd });

      const barrelPts: number[] = [];
      for (let i = 0; i <= cols; i++) {
        barrelPts.push(sampleX(i), waveY + sampleBow(i) - 24 + sampleChop(i) * 0.7);
      }
      for (let i = cols; i >= 0; i--) {
        barrelPts.push(sampleX(i), waveY + sampleBow(i) + 2);
      }
      this.surgeCrestGfx
        .poly(barrelPts)
        .fill({ color: 0x22d3ee, alpha: 0.72 * fadeEnd });

      for (let v = 0; v < 3; v++) {
        const vyOff = -36 + v * 12;
        this.surgeCrestGfx.moveTo(spanLeft + 12, waveY + sampleBow(0) + vyOff);
        for (let i = 1; i <= cols; i++) {
          this.surgeCrestGfx.lineTo(
            sampleX(i),
            waveY + sampleBow(i) + vyOff + Math.sin(envTime * 18 + i + v * 2) * 3.5
          );
        }
        this.surgeCrestGfx.stroke({
          color: v === 1 ? 0xe0f2fe : 0x67e8f9,
          width: v === 1 ? 2.2 : 3.2,
          alpha: (0.62 + 0.2 * Math.sin(envTime * 14 + v)) * fadeEnd,
          cap: 'round',
        });
      }

      // Layer 4: Sculpted curling cartoon foam billows
      for (let i = 0; i <= cols; i++) {
        const fx = sampleX(i);
        const fy = waveY + sampleBow(i) + sampleChop(i) - 4;
        const u = (i / cols) * 2 - 1;
        const sizeMod = 1 - Math.abs(u) * 0.24;
        const fr = (14 + (i % 2) * 3.5) * sizeMod;
        this.surgeCrestGfx
          .ellipse(fx, fy + 2, fr * 1.18, fr * 0.78)
          .fill({ color: 0xbae6fd, alpha: 0.94 * fadeEnd })
          .stroke({ color: INK, width: 2.2, alpha: fadeEnd })
          .ellipse(fx - fr * 0.14, fy - fr * 0.22, fr * 0.92, fr * 0.56)
          .fill({ color: 0xf8fafc, alpha: 0.97 * fadeEnd });
      }

      // Layer 5: Leviathan's Armored Golden Dorsal Fin & Razor V-Spray
      const finX = surgeLaneX;
      const finBaseY = waveY + 26 - 16;
      // Left & right curving V-spray plumes parting around the dorsal fin
      for (const side of [-1, 1] as const) {
        this.surgeCrestGfx
          .poly([
            finX + side * 6,
            finBaseY + 2,
            finX + side * 34,
            finBaseY - 22,
            finX + side * 52,
            finBaseY - 40 + Math.sin(envTime * 18 + side) * 3,
            finX + side * 36,
            finBaseY - 6,
            finX + side * 14,
            finBaseY + 12,
          ])
          .fill({ color: 0xe0f2fe, alpha: 0.9 * fadeEnd })
          .stroke({ color: INK, width: 1.8, alpha: 0.85 * fadeEnd });
      }
      // Dark gold flank + sunlit gold crest + cyan rune core
      this.surgeCrestGfx
        .poly([
          finX,
          finBaseY - 42,
          finX + 16,
          finBaseY - 4,
          finX + 11,
          finBaseY + 12,
          finX - 11,
          finBaseY + 12,
          finX - 16,
          finBaseY - 4,
        ])
        .fill({ color: 0xca8a04, alpha: fadeEnd })
        .stroke({ color: INK, width: 2.6, alpha: fadeEnd })
        .poly([
          finX,
          finBaseY - 42,
          finX + 3,
          finBaseY + 8,
          finX - 12,
          finBaseY - 4,
        ])
        .fill({ color: 0xfacc15, alpha: fadeEnd })
        .moveTo(finX - 1, finBaseY - 38)
        .lineTo(finX - 10, finBaseY - 5)
        .stroke({ color: 0xfef9c3, width: 2.0, alpha: 0.92 * fadeEnd, cap: 'round' })
        .poly([
          finX,
          finBaseY - 22,
          finX + 5.5,
          finBaseY - 7,
          finX,
          finBaseY + 4,
          finX - 5.5,
          finBaseY - 7,
        ])
        .fill({ color: 0x22d3ee, alpha: 0.95 * fadeEnd })
        .stroke({ color: INK, width: 1.4, alpha: fadeEnd });

      // C. Continuous crest spray particles
      this.emitSurgeSpray(surgeLaneX, surgeWidth, waveY, dt);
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
      const swayAmp = isStaggered ? 0.45 : 1;
      const waveSpeed = isEnraged ? 5.2 : 3.6;
      const emerge = i === 0 ? 1 : 0.5 + 0.5 * Math.sin(envTime * waveSpeed - i * 0.78);
      const sway =
        i === 0
          ? 0
          : Math.sin(envTime * waveSpeed - i * 0.65) * (2.6 + t * 5.8) * swayAmp;
      const crestLiftY = i === 0 ? 0 : -(emerge - 0.5) * 6.5 * (1 - t * 0.4);
      const cx = pt.x + nx * sway;
      const cy = pt.y + ny * sway + crestLiftY;

      // Swell slightly on cresting arches and taper cleanly on submerged dips
      const baseHw = 31 * (1 - 0.68 * Math.pow(t, 1.05));
      const hw = baseHw * (0.76 + 0.34 * emerge);
      const rot = Math.atan2(ty, tx) - Math.PI / 2;

      frames.push({ cx, cy, tx, ty, nx, ny, hw, rot, emerge });
    }
    return frames;
  }

  private drawBodyWakeAndShadow(frames: SpineFrame[], bodyAlpha: number, envTime: number): void {
    const n = frames.length;
    if (n < 2) return;

    for (let i = 1; i < n - 1; i += 2) {
      const f = frames[i]!;
      const wakeSpread = f.hw + 7 + Math.sin(envTime * 5 + i) * 2.5;
      const wakeAlpha = (0.14 + f.emerge * 0.2) * bodyAlpha;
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
        .stroke({ color: 0xe0f2fe, width: 2.2, alpha: wakeAlpha, cap: 'round' });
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
    this.spineShadowGfx.poly(shadowPts).fill({ color: 0x041521, alpha: 0.38 * bodyAlpha });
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
