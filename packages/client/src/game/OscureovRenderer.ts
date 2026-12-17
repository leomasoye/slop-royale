import * as PIXI from 'pixi.js';
import { ARENA_HEIGHT, ARENA_WIDTH, type GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;

export class OscureovRenderer {
  readonly trailsContainer = new PIXI.Container();
  readonly darknessContainer = new PIXI.Container();
  readonly aboveDarknessContainer = new PIXI.Container();

  private trailGfx = new PIXI.Graphics();
  private darknessGfx = new PIXI.Graphics();
  private lightHalosGfx = new PIXI.Graphics();
  private ambushGfx = new PIXI.Graphics();

  constructor() {
    this.trailsContainer.addChild(this.trailGfx);
    this.lightHalosGfx.blendMode = 'add';
    this.darknessContainer.addChild(this.darknessGfx, this.lightHalosGfx);
    this.aboveDarknessContainer.addChild(this.ambushGfx);
  }

  reset(): void {
    this.trailGfx.clear();
    this.darknessGfx.clear();
    this.lightHalosGfx.clear();
    this.ambushGfx.clear();
  }

  destroy(): void {
    this.reset();
    this.trailGfx.destroy();
    this.darknessGfx.destroy();
    this.lightHalosGfx.destroy();
    this.ambushGfx.destroy();
  }

  sync(state: GameState, envTime: number): void {
    this.trailGfx.clear();
    this.darknessGfx.clear();
    this.lightHalosGfx.clear();
    this.ambushGfx.clear();

    const os = state.pveState?.oscureov;
    const bossId = state.pveState?.bossUnitId;
    if (!os) return;

    const boss = bossId
      ? state.units.find((u) => u.id === bossId && u.hp > 0)
      : undefined;

    // 1. Voile d'Ombre sur la carte (WebGL-safe : voile + vignette + halos lumineux doux)
    if (os.darknessAlpha > 0.01) {
      const a = Math.min(0.58, os.darknessAlpha);
      this.darknessGfx
        .rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT)
        .fill({ color: 0x050210, alpha: a * 0.86 });

      // Vignette douce sur les bords pour accentuer l'ambiance nocturne
      const borderAlpha = a * 0.42;
      this.darknessGfx
        .rect(0, 0, ARENA_WIDTH, 110)
        .fill({ color: 0x03010a, alpha: borderAlpha })
        .rect(0, ARENA_HEIGHT - 110, ARENA_WIDTH, 110)
        .fill({ color: 0x03010a, alpha: borderAlpha })
        .rect(0, 0, 56, ARENA_HEIGHT)
        .fill({ color: 0x03010a, alpha: borderAlpha * 0.85 })
        .rect(ARENA_WIDTH - 56, 0, 56, ARENA_HEIGHT)
        .fill({ color: 0x03010a, alpha: borderAlpha * 0.85 });

      // Halo chaleureux autour du Donjon allié
      const t0 = state.towers[0];
      if (t0 && t0.hp > 0) {
        this.lightHalosGfx
          .circle(t0.x, t0.y, 128)
          .fill({ color: 0xf59e0b, alpha: a * 0.14 })
          .circle(t0.x, t0.y, 82)
          .fill({ color: 0xfde68a, alpha: a * 0.18 });
      }

      // Halos discrets autour des unités alliées pour garder une lisibilité parfaite
      for (const u of state.units) {
        if (u.team !== 0 || u.hp <= 0) continue;
        this.lightHalosGfx
          .circle(u.x, u.y, 44)
          .fill({ color: 0x38bdf8, alpha: a * 0.16 });
      }
    }

    // 2. Traînée de Ruée d'Ombre ou halo de récupération au sol
    if (boss && os.phase === 'dashing') {
      this.trailGfx
        .moveTo(os.dashOriginX, os.dashOriginY)
        .lineTo(boss.x, boss.y)
        .stroke({ width: 22, color: 0x4c1d95, alpha: 0.48, cap: 'round' })
        .stroke({ width: 10, color: 0xe879f9, alpha: 0.72, cap: 'round' });
    } else if (boss && os.phase === 'recovering') {
      const pulse = 0.5 + 0.5 * Math.sin(envTime * 8);
      this.trailGfx
        .circle(boss.x, boss.y + 8, 36 + pulse * 6)
        .stroke({ width: 2.5, color: 0x4ade80, alpha: 0.55 + pulse * 0.3 });
    }

    // 3. Télégraphe d'Embuscade au-dessus du Voile d'Ombre (yeux pourpres + cercle rétrécissant)
    if (os.phase === 'ambush_telegraph') {
      const progress = Math.min(1, os.phaseElapsed / Math.max(0.1, os.phaseDuration));
      const r = os.ambushRadius * (1.15 - progress * 0.25);

      this.ambushGfx
        .circle(os.ambushX, os.ambushY, os.ambushRadius)
        .fill({ color: 0xbe123c, alpha: 0.16 + progress * 0.22 })
        .stroke({ width: 3, color: INK, alpha: 0.8 });

      this.ambushGfx
        .circle(os.ambushX, os.ambushY, r)
        .stroke({ width: 2.5, color: 0xf43f5e, alpha: 0.9 });

      const eyeY = os.ambushY - 6;
      this.ambushGfx
        .ellipse(os.ambushX - 8, eyeY, 4.5, 2.4)
        .fill({ color: 0xf43f5e, alpha: 0.96 })
        .ellipse(os.ambushX + 8, eyeY, 4.5, 2.4)
        .fill({ color: 0xf43f5e, alpha: 0.96 })
        .circle(os.ambushX - 8, eyeY, 1.4)
        .fill({ color: 0xfef08a, alpha: 0.96 })
        .circle(os.ambushX + 8, eyeY, 1.4)
        .fill({ color: 0xfef08a, alpha: 0.96 });
    }

    // 4. Fissures d'ombre brillantes au-dessus du Voile d'Ombre
    for (const h of state.hazards) {
      if (h.kind !== 'shadow_rift') continue;
      if (h.phase === 'telegraph') {
        const p = 1 - Math.max(0, h.remaining / Math.max(0.1, h.duration));
        this.ambushGfx
          .circle(h.x, h.y, h.radius)
          .stroke({ width: 2.2, color: 0xc084fc, alpha: 0.55 + p * 0.42 });
      }
    }
  }
}
