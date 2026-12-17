import * as PIXI from 'pixi.js';
import type { GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;

export class ArebolaRenderer {
  readonly trailsContainer = new PIXI.Container();
  readonly overlayContainer = new PIXI.Container();

  private rootsGfx = new PIXI.Graphics();
  private sapGfx = new PIXI.Graphics();

  constructor() {
    this.trailsContainer.addChild(this.rootsGfx);
    this.overlayContainer.addChild(this.sapGfx);
  }

  reset(): void {
    this.rootsGfx.clear();
    this.sapGfx.clear();
  }

  destroy(): void {
    this.reset();
    this.rootsGfx.destroy();
    this.sapGfx.destroy();
  }

  sync(state: GameState, envTime: number): void {
    this.rootsGfx.clear();
    this.sapGfx.clear();

    const ar = state.pveState?.arebola;
    const bossId = state.pveState?.bossUnitId;
    if (!ar || !bossId) return;

    const boss = state.units.find((u) => u.id === bossId && u.hp > 0);
    if (!boss) return;

    const pulse = 0.5 + 0.5 * Math.sin(envTime * (ar.enraged ? 5.2 : 3.0));
    const rootColor = ar.enraged ? 0xe879f9 : 0x84cc16;

    // Couronne de racines rampantes au pied d'Arebola
    for (let i = 0; i < 7; i++) {
      const baseAngle = (i / 7) * Math.PI * 2 + 0.25;
      const reach = 48 + (i % 2) * 14 + pulse * 6;
      const ex = boss.x + Math.cos(baseAngle) * reach;
      const ey = boss.y + 14 + Math.sin(baseAngle) * reach * 0.52;
      const cx = boss.x + Math.cos(baseAngle + 0.28) * reach * 0.55;
      const cy = boss.y + 14 + Math.sin(baseAngle + 0.28) * reach * 0.32;

      this.rootsGfx
        .moveTo(boss.x, boss.y + 12)
        .quadraticCurveTo(cx, cy, ex, ey)
        .stroke({ width: 7, color: INK, alpha: 0.72, cap: 'round' });

      this.rootsGfx
        .moveTo(boss.x, boss.y + 12)
        .quadraticCurveTo(cx, cy, ex, ey)
        .stroke({ width: 3.5, color: rootColor, alpha: 0.65 + pulse * 0.25, cap: 'round' });
    }

    // Filaments de sève lumineux entre les bulbes et Arebola
    for (let i = 0; i < ar.pods.length; i++) {
      const pod = ar.pods[i]!;
      const midX = (pod.x + boss.x) * 0.5 + Math.sin(envTime * 2.4 + i * 2) * 18;
      const midY = (pod.y + boss.y) * 0.5 - 14;

      this.sapGfx
        .moveTo(pod.x, pod.y - 6)
        .quadraticCurveTo(midX, midY, boss.x, boss.y + 4)
        .stroke({ width: 6, color: INK, alpha: 0.55, cap: 'round' });

      this.sapGfx
        .moveTo(pod.x, pod.y - 6)
        .quadraticCurveTo(midX, midY, boss.x, boss.y + 4)
        .stroke({ width: 3, color: 0xa3e635, alpha: 0.75 + pulse * 0.2, cap: 'round' });

      // Gouttelettes de sève voyageant du bulbe vers le tronc
      for (let d = 0; d < 3; d++) {
        const t = (envTime * 0.85 + d / 3 + i * 0.2) % 1;
        const inv = 1 - t;
        const gx = inv * inv * pod.x + 2 * inv * t * midX + t * t * boss.x;
        const gy = inv * inv * (pod.y - 6) + 2 * inv * t * midY + t * t * (boss.y + 4);
        this.sapGfx
          .circle(gx, gy, 4.2)
          .fill({ color: 0xd9f99d, alpha: 0.92 })
          .stroke({ width: 1.5, color: INK, alpha: 0.8 });
      }
    }
  }
}
