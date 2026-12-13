import * as PIXI from 'pixi.js';
import type { GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;
const KRAKEN_SPRITE_URL = '/assets/units/unit-kraken-front.png';

export class KrakenRenderer {
  readonly trailsContainer = new PIXI.Container();
  readonly subsurfaceContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private maelstromGfx = new PIXI.Graphics();
  private tentaclesDecoGfx = new PIXI.Graphics();
  private tentacleRingsGfx = new PIXI.Graphics();
  private shellGfx = new PIXI.Graphics();
  private headContainer = new PIXI.Container();

  private headSprite: PIXI.Sprite | null = null;
  private headFlashSprite: PIXI.Sprite | null = null;
  private headBaseScale = 1;

  constructor() {
    this.trailsContainer.addChild(this.maelstromGfx);
    this.subsurfaceContainer.addChild(this.tentacleRingsGfx, this.tentaclesDecoGfx);
    this.bodyContainer.addChild(this.shellGfx, this.headContainer);
  }

  reset(): void {
    this.maelstromGfx.clear();
    this.tentaclesDecoGfx.clear();
    this.tentacleRingsGfx.clear();
    this.shellGfx.clear();
    this.headContainer.visible = false;
  }

  destroy(): void {
    this.reset();
    this.maelstromGfx.destroy();
    this.tentaclesDecoGfx.destroy();
    this.tentacleRingsGfx.destroy();
    this.shellGfx.destroy();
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
    const tex = PIXI.Assets.get<PIXI.Texture>(KRAKEN_SPRITE_URL);
    if (!tex || tex.width <= 0) return false;

    const targetHeight = 168;
    this.headBaseScale = targetHeight / Math.max(1, tex.height);

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5, 0.62);
    sp.scale.set(this.headBaseScale);
    this.headSprite = sp;

    const flash = new PIXI.Sprite(tex);
    flash.anchor.set(0.5, 0.62);
    flash.scale.set(this.headBaseScale);
    flash.blendMode = 'add';
    flash.alpha = 0.78;
    flash.visible = false;
    this.headFlashSprite = flash;

    this.headContainer.addChild(sp, flash);
    return true;
  }

  sync(state: GameState, _dt: number, envTime: number): void {
    this.maelstromGfx.clear();
    this.tentaclesDecoGfx.clear();
    this.tentacleRingsGfx.clear();
    this.shellGfx.clear();

    const kr = state.pveState?.kraken;
    if (!kr) {
      this.headContainer.visible = false;
      return;
    }

    const boss = state.pveState?.bossUnitId
      ? state.units.find((u) => u.id === state.pveState?.bossUnitId)
      : state.units.find((u) => u.defId === 'kraken');

    if (!boss || boss.hp <= 0) {
      this.headContainer.visible = false;
      return;
    }

    const phase = state.pveState?.bossPhase ?? 1;
    const spinSpeed = phase >= 3 ? 2.4 : phase === 2 ? 1.65 : 1.1;
    const mainAccent = phase >= 3 ? 0xfb7185 : 0x22d3ee;

    // 1. Swirling abyssal maelstrom under the Kraken
    for (let ring = 0; ring < 4; ring++) {
      const rx = 128 - ring * 22 + Math.sin(envTime * 2.4 + ring) * 4;
      const ry = rx * 0.56;
      const aOffset = envTime * spinSpeed * (ring % 2 === 0 ? 1 : -0.8) + ring * 1.1;
      this.maelstromGfx
        .ellipse(boss.x, boss.y + 10, rx, ry)
        .stroke({ color: ring === 0 ? 0x0e7490 : mainAccent, width: 3.5 - ring * 0.5, alpha: 0.25 + ring * 0.12 });

      for (let k = 0; k < 3; k++) {
        const a = aOffset + (Math.PI * 2 * k) / 3;
        const fx = boss.x + Math.cos(a) * rx;
        const fy = boss.y + 10 + Math.sin(a) * ry;
        this.maelstromGfx
          .circle(fx, fy, 4.2 - ring * 0.6)
          .fill({ color: 0xe0f2fe, alpha: 0.72 });
      }
    }

    // 2. 6 animated decorative tentacles radiating around Kraken base
    for (let i = 0; i < 6; i++) {
      const baseAngle = (Math.PI * 2 * i) / 6 + 0.3;
      const sway = Math.sin(envTime * (2.2 + (i % 2) * 0.5) + i * 1.3) * 18;
      const startX = boss.x + Math.cos(baseAngle) * 28;
      const startY = boss.y + 14 + Math.sin(baseAngle) * 16;
      const midX = boss.x + Math.cos(baseAngle) * 66 + sway * 0.5;
      const midY = boss.y + 16 + Math.sin(baseAngle) * 40;
      const tipX = boss.x + Math.cos(baseAngle) * 96 + sway;
      const tipY = boss.y + 18 + Math.sin(baseAngle) * 56;

      this.tentaclesDecoGfx
        .moveTo(startX, startY)
        .quadraticCurveTo(midX, midY, tipX, tipY)
        .stroke({ color: INK, width: 16, cap: 'round' })
        .moveTo(startX, startY)
        .quadraticCurveTo(midX, midY, tipX, tipY)
        .stroke({ color: phase >= 3 ? 0xbe123c : 0x881337, width: 11, cap: 'round' })
        .circle(tipX, tipY, 4.5)
        .fill({ color: mainAccent, alpha: 0.9 });
    }

    // 3. Foam rings around each live spawned tentacle
    for (const tRef of kr.tentacles) {
      const pulse = 1 + 0.1 * Math.sin(envTime * 5 + tRef.x * 0.1);
      this.tentacleRingsGfx
        .ellipse(tRef.x, tRef.y + 6, 30 * pulse, 17 * pulse)
        .fill({ color: 0x083344, alpha: 0.45 })
        .stroke({ color: mainAccent, width: 2.4, alpha: 0.8 });
    }

    // 4. Abyssal Shell runic shield when >= 2 tentacles are alive
    if (kr.shellActive) {
      const rot = envTime * 1.4;
      this.shellGfx
        .ellipse(boss.x, boss.y + 4, 86, 62)
        .fill({ color: 0x06b6d4, alpha: 0.12 })
        .stroke({ color: 0x67e8f9, width: 3.2, alpha: 0.85 });
      for (let s = 0; s < 6; s++) {
        const a = rot + (Math.PI * 2 * s) / 6;
        const rx = boss.x + Math.cos(a) * 86;
        const ry = boss.y + 4 + Math.sin(a) * 62;
        this.shellGfx
          .circle(rx, ry, 5)
          .fill({ color: 0xfef08a, alpha: 0.92 })
          .stroke({ color: INK, width: 1.5 });
      }
    }

    // 5. Kraken Head sprite with breathing bob & hit flash
    if (this.ensureHeadSprites() && this.headSprite) {
      this.headContainer.visible = true;
      const bob = Math.sin(envTime * 2.5) * 4;
      const breath = 1 + Math.sin(envTime * 2.5) * 0.03;
      this.headContainer.position.set(boss.x, boss.y + bob);
      this.headContainer.rotation = Math.sin(envTime * 1.4) * 0.04;
      this.headSprite.scale.set(this.headBaseScale * breath, this.headBaseScale * (2 - breath));
      this.headSprite.tint = phase >= 3 ? 0xffcbd5 : 0xffffff;
      if (this.headFlashSprite) {
        this.headFlashSprite.scale.copyFrom(this.headSprite.scale);
        this.headFlashSprite.visible = boss.hitFlash > 0;
      }
    }
  }
}
