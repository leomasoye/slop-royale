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

    // 2. Articulated serpentine spine behind head (back-to-front)
    const isSubmerged = lv.phase === 'diving_telegraph' || lv.phase === 'surging';
    const bodyAlpha = isSubmerged ? 0.35 : 0.96;
    for (let i = lv.spine.length - 1; i >= 1; i--) {
      const pt = lv.spine[i]!;
      const t = 1 - i / Math.max(1, lv.spine.length - 1);
      const segR = 11 + t * 24;

      // Shadow
      this.spineGfx
        .ellipse(pt.x + 3, pt.y + 8, segR * 1.02, segR * 0.72)
        .fill({ color: 0x041521, alpha: 0.35 * bodyAlpha });

      // Armored scale segment
      this.spineGfx
        .circle(pt.x, pt.y, segR)
        .fill({ color: scaleBodyColor, alpha: bodyAlpha })
        .stroke({ color: INK, width: 3.2, alpha: bodyAlpha });

      // Golden dorsal fin crest
      if (i % 2 === 1) {
        this.spineGfx
          .poly([
            pt.x,
            pt.y - segR * 0.95,
            pt.x - segR * 0.35,
            pt.y - segR * 0.2,
            pt.x + segR * 0.35,
            pt.y - segR * 0.2,
          ])
          .fill({ color: crestColor, alpha: bodyAlpha })
          .stroke({ color: INK, width: 1.8, alpha: bodyAlpha });
      }

      // Bioluminescent rune dot
      if (i % 3 === 0) {
        this.spineGfx
          .circle(pt.x, pt.y + 2, Math.max(3, segR * 0.24))
          .fill({ color: runeColor, alpha: 0.9 * bodyAlpha });
      }
    }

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
}
