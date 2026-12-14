import * as PIXI from 'pixi.js';
import type { GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;
const LEVIATHAN_SPRITE_URL = '/assets/units/unit-leviathan-front.png';

export class LeviathanRenderer {
  readonly subsurfaceContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private surgeWarningGfx = new PIXI.Graphics();
  private spineGfx = new PIXI.Graphics();
  private shieldGfx = new PIXI.Graphics();
  private headContainer = new PIXI.Container();

  private headSprite: PIXI.Sprite | null = null;
  private headFlashSprite: PIXI.Sprite | null = null;
  private headBaseScale = 1;

  constructor() {
    this.subsurfaceContainer.addChild(this.surgeWarningGfx);
    this.bodyContainer.addChild(this.spineGfx, this.shieldGfx, this.headContainer);
  }

  reset(): void {
    this.surgeWarningGfx.clear();
    this.spineGfx.clear();
    this.shieldGfx.clear();
    this.headContainer.visible = false;
  }

  destroy(): void {
    this.reset();
    this.surgeWarningGfx.destroy();
    this.spineGfx.destroy();
    this.shieldGfx.destroy();
    if (this.headSprite) {
      this.headSprite.destroy();
      this.headSprite = null;
    }
    if (this.headFlashSprite) {
      this.headFlashSprite.destroy();
      this.headFlashSprite = null;
    }
    this.headContainer.destroy({ children: true });
  }

  private ensureHeadSprites(): boolean {
    if (this.headSprite && this.headSprite.texture && this.headSprite.texture.width > 0) {
      return true;
    }
    const tex = PIXI.Assets.get<PIXI.Texture>(LEVIATHAN_SPRITE_URL);
    if (!tex || tex.width <= 0) return false;

    const targetHeight = 148;
    this.headBaseScale = targetHeight / Math.max(1, tex.height);

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.56);
    sp.scale.set(this.headBaseScale);
    this.headSprite = sp;

    const flash = new PIXI.Sprite(tex);
    flash.anchor.set(0.5, 0.56);
    flash.scale.set(this.headBaseScale);
    flash.blendMode = 'add';
    flash.alpha = 0.8;
    flash.visible = false;
    this.headFlashSprite = flash;

    this.headContainer.addChild(sp, flash);
    return true;
  }

  sync(state: GameState, _dt: number, envTime: number): void {
    this.surgeWarningGfx.clear();
    this.spineGfx.clear();
    this.shieldGfx.clear();

    const lv = state.pveState?.leviathan;
    if (!lv) {
      this.headContainer.visible = false;
      return;
    }

    const boss = state.pveState?.bossUnitId
      ? state.units.find((u) => u.id === state.pveState?.bossUnitId)
      : state.units.find((u) => u.defId === 'leviathan');

    if (!boss || boss.hp <= 0) {
      this.headContainer.visible = false;
      return;
    }

    const isEnraged = lv.enraged;
    const runeColor = isEnraged ? 0xfb7185 : 0x22d3ee;
    const scaleBodyColor = isEnraged ? 0x1e1b4b : 0x0f4c81;
    const crestColor = 0xfacc15;

    // 1. Dive Surge Lane Telegraph or Active Tidal Rush
    if (lv.phase === 'diving_telegraph' || lv.phase === 'surging') {
      const halfW = lv.surgeWidth * 0.5;
      const laneLeft = lv.surgeLaneX - halfW;
      const laneTop = 100;
      const laneH = 570;

      if (lv.phase === 'diving_telegraph') {
        const prog = Math.max(0, Math.min(1, lv.phaseElapsed / Math.max(0.1, lv.phaseDuration)));
        const pulse = 0.6 + 0.4 * Math.sin(envTime * 14);
        this.surgeWarningGfx
          .roundRect(laneLeft, laneTop, lv.surgeWidth, laneH, 14)
          .fill({ color: 0x0284c7, alpha: 0.14 + prog * 0.18 })
          .stroke({ color: INK, width: 4, alpha: 0.85 })
          .roundRect(laneLeft, laneTop, lv.surgeWidth, laneH, 14)
          .stroke({ color: 0x67e8f9, width: 2.6, alpha: pulse });

        // Directional chevrons showing southward rush
        for (let c = 0; c < 6; c++) {
          const cy = laneTop + 50 + ((c * 90 + envTime * 140) % (laneH - 90));
          this.surgeWarningGfx
            .moveTo(lv.surgeLaneX - 24, cy - 12)
            .lineTo(lv.surgeLaneX, cy + 12)
            .lineTo(lv.surgeLaneX + 24, cy - 12)
            .stroke({ color: 0xfef08a, width: 3.5, alpha: 0.78 });
        }
      } else {
        // Surging wave crest
        const waveY = 120 + lv.surgeProgress * 530;
        this.surgeWarningGfx
          .roundRect(laneLeft, laneTop, lv.surgeWidth, laneH, 14)
          .fill({ color: 0x0ea5e9, alpha: 0.28 })
          .stroke({ color: 0x67e8f9, width: 3, alpha: 0.85 });

        this.surgeWarningGfx
          .ellipse(lv.surgeLaneX, waveY, halfW * 1.05, 34)
          .fill({ color: 0xe0f2fe, alpha: 0.82 })
          .stroke({ color: INK, width: 3.5 });
      }
    }

    // 2. Sculpted sea-dragon serpentine body behind head
    const isSubmerged = lv.phase === 'diving_telegraph' || lv.phase === 'surging';
    const bodyAlpha = isSubmerged ? 0.35 : 0.96;
    this.drawSerpentineBody(
      lv.spine,
      envTime,
      isEnraged,
      bodyAlpha,
      scaleBodyColor,
      crestColor,
      runeColor
    );

    // 3. Scale Shield barrier in Phase 2 / 3
    if (lv.shieldActive && !isSubmerged) {
      const pulse = 1 + 0.05 * Math.sin(envTime * 7);
      this.shieldGfx
        .circle(lv.headX, lv.headY, 68 * pulse)
        .fill({ color: 0x22d3ee, alpha: 0.14 })
        .stroke({ color: 0xfacc15, width: 3.5, alpha: 0.9 })
        .circle(lv.headX, lv.headY, 56 * pulse)
        .stroke({ color: 0x67e8f9, width: 2.2, alpha: 0.8 });
    }

    // 4. Leviathan Head sprite
    if (this.ensureHeadSprites() && this.headSprite) {
      this.headContainer.visible = true;
      this.headContainer.position.set(lv.headX, lv.headY);
      this.headContainer.alpha = isSubmerged ? 0.45 : 1;
      const tilt = Math.sin(envTime * 3.2) * 0.06;
      this.headContainer.rotation = tilt;
      const flip = boss.facingLeft ? -1 : 1;
      this.headSprite.scale.set(this.headBaseScale * flip, this.headBaseScale);
      this.headSprite.tint = isEnraged ? 0xffd1dc : 0xffffff;
      if (this.headFlashSprite) {
        this.headFlashSprite.scale.copyFrom(this.headSprite.scale);
        this.headFlashSprite.visible = boss.hitFlash > 0;
      }
    }
  }

  private drawSerpentineBody(
    spine: ReadonlyArray<{ x: number; y: number; angle: number }>,
    envTime: number,
    isEnraged: boolean,
    bodyAlpha: number,
    scaleBodyColor: number,
    crestColor: number,
    runeColor: number
  ): void {
    const n = spine.length;
    if (n < 2) return;

    interface SpineFrame {
      cx: number;
      cy: number;
      tx: number;
      ty: number;
      nx: number;
      ny: number;
      hw: number;
      lx: number;
      ly: number;
      rx: number;
      ry: number;
    }

    const frames: SpineFrame[] = [];
    for (let i = 0; i < n; i++) {
      const pt = spine[i]!;
      const prev = spine[Math.max(0, i - 1)]!;
      const next = spine[Math.min(n - 1, i + 1)]!;
      // Tangent points forward toward the head (index 0)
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
      const sway =
        i === 0
          ? 0
          : Math.sin(envTime * (isEnraged ? 6.2 : 4.2) - i * 0.65) * (2.5 + t * 5.5);
      const cx = pt.x + nx * sway;
      const cy = pt.y + ny * sway;

      const baseHw = 30 * (1 - 0.85 * Math.pow(t, 1.15)) + Math.sin(t * Math.PI) * 5;
      const hw = i === 0 ? baseHw * 0.92 : baseHw;

      frames.push({
        cx,
        cy,
        tx,
        ty,
        nx,
        ny,
        hw,
        lx: cx + nx * hw,
        ly: cy + ny * hw,
        rx: cx - nx * hw,
        ry: cy - ny * hw,
      });
    }

    // 1. Foaming water wake along the flanks
    for (let i = 1; i < n - 1; i += 2) {
      const f = frames[i]!;
      const wakeSpread = f.hw + 8 + Math.sin(envTime * 5 + i) * 3;
      this.spineGfx
        .moveTo(f.cx + f.nx * (f.hw + 2), f.cy + f.ny * (f.hw + 2))
        .lineTo(
          f.cx + f.nx * wakeSpread - f.tx * 14,
          f.cy + f.ny * wakeSpread - f.ty * 14
        )
        .moveTo(f.cx - f.nx * (f.hw + 2), f.cy - f.ny * (f.hw + 2))
        .lineTo(
          f.cx - f.nx * wakeSpread - f.tx * 14,
          f.cy - f.ny * wakeSpread - f.ty * 14
        )
        .stroke({ color: 0xe0f2fe, width: 2.5, alpha: 0.24 * bodyAlpha, cap: 'round' });
    }

    // 2. Unified underwater drop shadow
    const shadowPts: number[] = [];
    for (let i = 0; i < n; i++) {
      shadowPts.push(frames[i]!.lx + 4, frames[i]!.ly + 10);
    }
    for (let i = n - 1; i >= 0; i--) {
      shadowPts.push(frames[i]!.rx + 4, frames[i]!.ry + 10);
    }
    this.spineGfx.poly(shadowPts).fill({ color: 0x041521, alpha: 0.36 * bodyAlpha });

    // 3. Swept pectoral sea-dragon fins near the neck
    const finA = frames[Math.min(1, n - 1)]!;
    const finB = frames[Math.min(4, n - 1)]!;
    const finMid = frames[Math.min(2, n - 1)]!;
    const finColor = isEnraged ? 0x312e81 : 0x0c4a6e;
    for (const side of [1, -1] as const) {
      const baseAx = finA.cx + finA.nx * finA.hw * 0.85 * side;
      const baseAy = finA.cy + finA.ny * finA.hw * 0.85 * side;
      const baseBx = finB.cx + finB.nx * finB.hw * 0.85 * side;
      const baseBy = finB.cy + finB.ny * finB.hw * 0.85 * side;
      const tipX =
        finMid.cx + finMid.nx * (finMid.hw + 34) * side - finMid.tx * 24;
      const tipY =
        finMid.cy + finMid.ny * (finMid.hw + 34) * side - finMid.ty * 24;
      const midNotchX =
        finB.cx + finB.nx * (finB.hw + 14) * side - finB.tx * 12;
      const midNotchY =
        finB.cy + finB.ny * (finB.hw + 14) * side - finB.ty * 12;

      this.spineGfx
        .poly([baseAx, baseAy, tipX, tipY, midNotchX, midNotchY, baseBx, baseBy])
        .fill({ color: finColor, alpha: bodyAlpha })
        .stroke({ color: INK, width: 2.8, alpha: bodyAlpha });

      // Forged-gold leading fin spine & bioluminescent ray
      this.spineGfx
        .moveTo(baseAx, baseAy)
        .lineTo(tipX, tipY)
        .stroke({ color: crestColor, width: 3.2, alpha: bodyAlpha, cap: 'round' })
        .moveTo(
          (baseAx + baseBx) * 0.5,
          (baseAy + baseBy) * 0.5
        )
        .lineTo(
          (tipX + midNotchX) * 0.5,
          (tipY + midNotchY) * 0.5
        )
        .stroke({ color: runeColor, width: 2.0, alpha: 0.85 * bodyAlpha, cap: 'round' });
    }

    // 4. Forked caudal tail fin at the end of the spine
    const tail = frames[n - 1]!;
    const tailTipL = {
      x: tail.cx - tail.tx * 38 + tail.nx * 25,
      y: tail.cy - tail.ty * 38 + tail.ny * 25,
    };
    const tailTipR = {
      x: tail.cx - tail.tx * 38 - tail.nx * 25,
      y: tail.cy - tail.ty * 38 - tail.ny * 25,
    };
    const tailNotch = {
      x: tail.cx - tail.tx * 15,
      y: tail.cy - tail.ty * 15,
    };
    this.spineGfx
      .poly([
        tail.lx,
        tail.ly,
        tailTipL.x,
        tailTipL.y,
        tailNotch.x,
        tailNotch.y,
        tailTipR.x,
        tailTipR.y,
        tail.rx,
        tail.ry,
      ])
      .fill({ color: finColor, alpha: bodyAlpha })
      .stroke({ color: INK, width: 2.8, alpha: bodyAlpha });

    this.spineGfx
      .moveTo(tail.cx, tail.cy)
      .lineTo(tailTipL.x, tailTipL.y)
      .moveTo(tail.cx, tail.cy)
      .lineTo(tailTipR.x, tailTipR.y)
      .stroke({ color: crestColor, width: 2.4, alpha: bodyAlpha, cap: 'round' });

    // 5. Unified sculpted serpentine body polygon
    const bodyPts: number[] = [];
    for (let i = 0; i < n; i++) {
      bodyPts.push(frames[i]!.lx, frames[i]!.ly);
    }
    for (let i = n - 1; i >= 0; i--) {
      bodyPts.push(frames[i]!.rx, frames[i]!.ry);
    }
    this.spineGfx
      .poly(bodyPts)
      .fill({ color: scaleBodyColor, alpha: bodyAlpha })
      .stroke({ color: INK, width: 3.4, alpha: bodyAlpha });

    // 6. Cel-shaded 3D volume bands (shadow flank + sunlit upper-left highlight)
    const shadowBandColor = isEnraged ? 0x0f0d2e : 0x082f49;
    const highlightBandColor = isEnraged ? 0x4338ca : 0x2576b0;

    const ventralPts: number[] = [];
    for (let i = 0; i < n; i++) {
      const f = frames[i]!;
      ventralPts.push(f.cx - f.nx * f.hw * 0.12, f.cy - f.ny * f.hw * 0.12);
    }
    for (let i = n - 1; i >= 0; i--) {
      const f = frames[i]!;
      ventralPts.push(f.cx - f.nx * f.hw * 0.88, f.cy - f.ny * f.hw * 0.88);
    }
    this.spineGfx.poly(ventralPts).fill({ color: shadowBandColor, alpha: 0.72 * bodyAlpha });

    const dorsalPts: number[] = [];
    for (let i = 0; i < n; i++) {
      const f = frames[i]!;
      dorsalPts.push(f.cx + f.nx * f.hw * 0.82, f.cy + f.ny * f.hw * 0.82);
    }
    for (let i = n - 1; i >= 0; i--) {
      const f = frames[i]!;
      dorsalPts.push(f.cx + f.nx * f.hw * 0.14, f.cy + f.ny * f.hw * 0.14);
    }
    this.spineGfx.poly(dorsalPts).fill({ color: highlightBandColor, alpha: 0.65 * bodyAlpha });

    // 7. Armored chevron scale seams, golden harness ribs & runic glyphs
    for (let i = 1; i < n - 1; i++) {
      const f = frames[i]!;
      const slx = f.cx + f.nx * f.hw * 0.84;
      const sly = f.cy + f.ny * f.hw * 0.84;
      const srx = f.cx - f.nx * f.hw * 0.84;
      const sry = f.cy - f.ny * f.hw * 0.84;
      const tipX = f.cx + f.tx * Math.min(10, f.hw * 0.42);
      const tipY = f.cy + f.ty * Math.min(10, f.hw * 0.42);

      if (i % 3 === 1) {
        // Forged-gold armor rib band matching Leviathan's collar
        this.spineGfx
          .moveTo(slx, sly)
          .lineTo(tipX, tipY)
          .lineTo(srx, sry)
          .stroke({ color: INK, width: 4.4, alpha: 0.85 * bodyAlpha, cap: 'round' })
          .moveTo(slx, sly)
          .lineTo(tipX, tipY)
          .lineTo(srx, sry)
          .stroke({ color: crestColor, width: 2.2, alpha: 0.92 * bodyAlpha, cap: 'round' });

        // Bioluminescent runic diamond
        const rSize = Math.max(3, f.hw * 0.24);
        this.spineGfx
          .poly([
            f.cx + f.tx * rSize,
            f.cy + f.ty * rSize,
            f.cx + f.nx * rSize * 0.72,
            f.cy + f.ny * rSize * 0.72,
            f.cx - f.tx * rSize,
            f.cy - f.ty * rSize,
            f.cx - f.nx * rSize * 0.72,
            f.cy - f.ny * rSize * 0.72,
          ])
          .fill({ color: runeColor, alpha: 0.92 * bodyAlpha })
          .stroke({ color: INK, width: 1.4, alpha: 0.85 * bodyAlpha });
      } else {
        this.spineGfx
          .moveTo(slx, sly)
          .lineTo(tipX, tipY)
          .lineTo(srx, sry)
          .stroke({ color: INK, width: 1.9, alpha: 0.58 * bodyAlpha, cap: 'round' });
      }
    }

    // 8. Continuous scalloped golden dorsal fin ridge along the spine
    if (n >= 4) {
      const ridgePts: number[] = [];
      for (let i = 1; i <= n - 2; i++) {
        const f = frames[i]!;
        const peakLift = (i % 2 === 1 ? 10 : 5) + f.hw * 0.22;
        ridgePts.push(f.cx, f.cy - peakLift);
      }
      for (let i = n - 2; i >= 1; i--) {
        const f = frames[i]!;
        ridgePts.push(f.cx, f.cy - 2);
      }
      this.spineGfx
        .poly(ridgePts)
        .fill({ color: crestColor, alpha: 0.9 * bodyAlpha })
        .stroke({ color: INK, width: 1.8, alpha: 0.85 * bodyAlpha });
    }
  }
}
