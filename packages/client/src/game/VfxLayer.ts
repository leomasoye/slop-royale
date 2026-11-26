import * as PIXI from 'pixi.js';
import type { FxEvent, GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;

interface Particle {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  age: number;
  ttl: number;
  spin: number;
}

interface Shockwave {
  gfx: PIXI.Graphics;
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
  text: PIXI.Text;
  vy: number;
  age: number;
  ttl: number;
}

export class VfxLayer {
  readonly container = new PIXI.Container();
  private projectilesGfx = new PIXI.Graphics();
  private effectsContainer = new PIXI.Container();

  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private slashes: SlashEffect[] = [];
  private floatingNumbers: FloatingNumber[] = [];
  private lastFxId = 0;
  private shakeIntensity = 0;

  constructor() {
    this.container.addChild(this.projectilesGfx, this.effectsContainer);
  }

  reset(): void {
    this.lastFxId = 0;
    this.shakeIntensity = 0;
    this.projectilesGfx.clear();

    for (const p of this.particles) p.gfx.destroy();
    for (const s of this.shockwaves) s.gfx.destroy();
    for (const sl of this.slashes) sl.gfx.destroy();
    for (const f of this.floatingNumbers) f.text.destroy();

    this.particles = [];
    this.shockwaves = [];
    this.slashes = [];
    this.floatingNumbers = [];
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
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = speedRange[0] + Math.random() * (speedRange[1] - speedRange[0]);
      const gfx = new PIXI.Graphics();
      gfx
        .circle(0, 0, size * 0.55)
        .fill({ color })
        .stroke({ color: INK, width: 1 });
      gfx.position.set(x, y);
      this.effectsContainer.addChild(gfx);
      this.particles.push({
        gfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        ttl,
        spin: (Math.random() - 0.5) * 8,
      });
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: number,
    ttl: number
  ): void {
    const gfx = new PIXI.Graphics();
    this.effectsContainer.addChild(gfx);
    this.shockwaves.push({ gfx, x, y, maxRadius, color, age: 0, ttl });
  }

  private spawnSlash(x: number, y: number, kind: 'leoy' | 'viktor'): void {
    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    if (kind === 'leoy') {
      // Arc de lame bleue lumineuse
      gfx
        .arc(0, 0, 22, -Math.PI * 0.75, Math.PI * 0.25)
        .stroke({ color: 0x38bdf8, width: 6 })
        .arc(0, 0, 22, -Math.PI * 0.65, Math.PI * 0.15)
        .stroke({ color: 0xe0f2fe, width: 2.5 });
      gfx.rotation = (Math.random() - 0.5) * 1.4;
    } else {
      // Double entaille rapide en croix de Viktor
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
    this.effectsContainer.addChild(gfx);
    this.slashes.push({ gfx, age: 0, ttl: 0.2 });
  }

  private spawnDamageNumber(x: number, y: number, value: number, isTower: boolean): void {
    const text = new PIXI.Text({
      text: `-${Math.round(value)}`,
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: isTower ? 15 : 12,
        fontWeight: '900',
        fill: isTower ? 0xfef08a : 0xf5ecd4,
        stroke: { color: INK, width: 3.5 },
      },
    });
    text.anchor.set(0.5);
    text.position.set(x + (Math.random() - 0.5) * 14, y - 16);
    this.effectsContainer.addChild(text);
    this.floatingNumbers.push({
      text,
      vy: isTower ? -44 : -32,
      age: 0,
      ttl: 0.58,
    });
  }

  private consumeFxEvent(ev: FxEvent): void {
    const teamColor = ev.team === 0 ? 0x60a5fa : 0xf87171;

    if (ev.type === 'deploy') {
      this.spawnShockwave(ev.x, ev.y, ev.radius ?? 28, 0xfef08a, 0.3);
      this.spawnParticles(ev.x, ev.y, 7, 0xf5ecd4, [40, 88], 5.5, 0.28);
      return;
    }

    if (ev.type === 'hit') {
      if (ev.sourceDefId === 'leoy') {
        this.spawnSlash(ev.x, ev.y, 'leoy');
        this.spawnParticles(ev.x, ev.y, 5, 0x38bdf8, [55, 115], 4.5, 0.22);
      } else if (ev.sourceDefId === 'viktor') {
        this.spawnSlash(ev.x, ev.y, 'viktor');
        this.spawnParticles(ev.x, ev.y, 4, 0xc084fc, [60, 120], 3.8, 0.18);
      } else if (ev.sourceDefId === 'aleix') {
        this.spawnParticles(ev.x, ev.y, 7, 0x4ade80, [65, 145], 5.5, 0.28);
      } else {
        this.spawnParticles(ev.x, ev.y, 6, 0xfde047, [55, 115], 4.8, 0.24);
      }
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, false);
      }
      return;
    }

    if (ev.type === 'tower_hit') {
      const sparkColor =
        ev.sourceDefId === 'aleix'
          ? 0x4ade80
          : ev.sourceDefId === 'leoy'
            ? 0x38bdf8
            : 0xf59e0b;
      this.spawnParticles(ev.x, ev.y, 7, sparkColor, [65, 130], 5.5, 0.28);
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, true);
      }
      this.shakeIntensity = Math.max(this.shakeIntensity, ev.sourceDefId === 'aleix' ? 3.5 : 2.5);
      return;
    }

    if (ev.type === 'splash') {
      const isAleix = ev.sourceDefId === 'aleix';
      this.spawnShockwave(
        ev.x,
        ev.y,
        ev.radius ?? 36,
        isAleix ? 0x4ade80 : 0xfacc15,
        0.32
      );
      this.spawnParticles(
        ev.x,
        ev.y,
        7,
        isAleix ? 0x86efac : 0xfef08a,
        [55, 125],
        4.5,
        0.26
      );
      return;
    }

    if (ev.type === 'death') {
      this.spawnParticles(ev.x, ev.y, 10, teamColor, [50, 135], 6, 0.4);
      this.spawnParticles(ev.x, ev.y, 5, 0xd6cfc2, [30, 85], 5, 0.35);
      this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 14) * 1.7, 0xf5ecd4, 0.25);
      return;
    }

    if (ev.type === 'tower_destroy') {
      this.spawnShockwave(ev.x, ev.y, ev.radius ?? 90, 0xfef08a, 0.48);
      this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 90) * 0.65, 0xf97316, 0.38);
      this.spawnParticles(ev.x, ev.y, 18, 0xf59e0b, [80, 220], 8.5, 0.58);
      this.spawnParticles(ev.x, ev.y, 10, 0x877d6e, [50, 160], 7.5, 0.52);
      this.shakeIntensity = Math.max(this.shakeIntensity, 8);
    }
  }

  update(state: GameState, dt: number): { shakeX: number; shakeY: number } {
    this.projectilesGfx.clear();
    for (const proj of state.projectiles) {
      const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);

      if (proj.style === 'tower_shell') {
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 5, alpha: 0.55 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6.5)
          .fill({ color: proj.team === 0 ? 0xfacc15 : 0xf87171 })
          .stroke({ color: INK, width: 2 });
        this.projectilesGfx
          .circle(proj.x - 1, proj.y - 1, 2.6)
          .fill({ color: 0xfef9c3 });
      } else {
        // Orbe dorée arcanique de Tagi
        this.projectilesGfx
          .moveTo(proj.x - dx * 15, proj.y - dy * 15)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfacc15, width: 5, alpha: 0.6 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 8.5)
          .stroke({ color: 0xfef08a, width: 2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.2)
          .fill({ color: 0xf59e0b })
          .stroke({ color: INK, width: 1.5 });
        this.projectilesGfx.circle(proj.x, proj.y, 2.4).fill({ color: 0xffffff });
      }
    }

    for (const ev of state.fxEvents) {
      if (ev.id > this.lastFxId) {
        this.lastFxId = ev.id;
        this.consumeFxEvent(ev);
      }
    }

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
        s.gfx.destroy();
        continue;
      }
      const t = s.age / s.ttl;
      const r = 6 + (s.maxRadius - 6) * t;
      s.gfx.clear();
      s.gfx
        .circle(s.x, s.y, r)
        .stroke({ color: s.color, width: Math.max(1.5, 4 * (1 - t)), alpha: 1 - t });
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
        f.text.destroy();
        continue;
      }
      const t = f.age / f.ttl;
      f.text.y += f.vy * dt;
      f.text.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      nextNumbers.push(f);
    }
    this.floatingNumbers = nextNumbers;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.1) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.max(0, 1 - dt * 12);
    } else {
      this.shakeIntensity = 0;
    }

    return { shakeX, shakeY };
  }
}
