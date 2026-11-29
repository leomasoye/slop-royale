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
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  startScale: number;
  endScale: number;
  age: number;
  ttl: number;
}

interface SmokePuff {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  startScale: number;
  endScale: number;
  maxAlpha: number;
  age: number;
  ttl: number;
}

interface LightningBolt {
  gfx: PIXI.Graphics;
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
  private debris: DebrisPiece[] = [];
  private bursts: FireBurst[] = [];
  private smokes: SmokePuff[] = [];
  private lightningBolts: LightningBolt[] = [];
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
    for (const d of this.debris) d.gfx.destroy();
    for (const b of this.bursts) b.gfx.destroy();
    for (const sm of this.smokes) sm.gfx.destroy();
    for (const lb of this.lightningBolts) lb.gfx.destroy();

    this.particles = [];
    this.shockwaves = [];
    this.slashes = [];
    this.floatingNumbers = [];
    this.debris = [];
    this.bursts = [];
    this.smokes = [];
    this.lightningBolts = [];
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

  private spawnSlash(x: number, y: number, kind: 'leoy' | 'leoy_ult' | 'viktor'): void {
    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    if (kind === 'leoy_ult') {
      // Double croissant éthéré violet & or (Léoy Vide Statique)
      gfx
        .arc(0, 0, 29, -Math.PI * 0.85, Math.PI * 0.35)
        .stroke({ color: 0xa855f7, width: 7.5 })
        .arc(0, 0, 29, -Math.PI * 0.72, Math.PI * 0.25)
        .stroke({ color: 0xfacc15, width: 3.5 })
        .arc(0, 0, 22, Math.PI * 0.15, Math.PI * 1.15)
        .stroke({ color: 0xe0e7ff, width: 3 });
      gfx.rotation = (Math.random() - 0.5) * 1.6;
    } else if (kind === 'leoy') {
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
    this.slashes.push({ gfx, age: 0, ttl: kind === 'leoy_ult' ? 0.26 : 0.2 });
  }

  private spawnLightningBolt(x: number, y: number, radius: number): void {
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

    // Deux ramifications secondaires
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

    // Étoile d'impact électrique au sol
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

    this.effectsContainer.addChild(gfx);
    this.lightningBolts.push({ gfx, age: 0, ttl: 0.42 });

    this.spawnShockwave(x, y, radius, 0x38bdf8, 0.42);
    this.spawnShockwave(x, y, radius * 0.72, 0xfef08a, 0.34);
    this.spawnShockwave(x, y, radius * 1.18, 0xffffff, 0.28);
    this.spawnParticles(x, y, 10, 0x38bdf8, [90, 220], 5.6, 0.4);
    this.spawnParticles(x, y, 8, 0xfef08a, [75, 190], 4.8, 0.36);
    this.shakeIntensity = Math.max(this.shakeIntensity, 10);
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
    const text = new PIXI.Text({
      text: isHeal
        ? `+${Math.round(value)}`
        : isPoison
          ? `-${Math.round(value)} ☠`
          : shielded
            ? `-${Math.round(value)} 🛡`
            : `-${Math.round(value)}`,
      style: {
        fontFamily: '"Cinzel", Georgia, serif',
        fontSize: isHeal ? 13 : isPoison ? 12 : isUltimate ? 16 : isTower ? 15 : heavy ? 13.5 : 11.5,
        fontWeight: '900',
        fill: isHeal
          ? 0x4ade80
          : isPoison
            ? 0x86efac
            : shielded
              ? 0xcbd5e1
              : isUltimate
                ? 0xfef08a
                : isTower
                  ? 0xfaf0d7
                  : heavy
                    ? 0xfef08a
                    : 0xf0e6d2,
        stroke: { color: isHeal || isPoison ? 0x052e16 : 0x091428, width: 3.5 },
      },
    });
    text.anchor.set(0.5);
    text.scale.set(1.45);
    text.position.set(x + (Math.random() - 0.5) * 14, y - 16);
    this.effectsContainer.addChild(text);
    this.floatingNumbers.push({
      text,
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
    team: 0 | 1,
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
      this.effectsContainer.addChild(gfx);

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
    strokeColor = INK
  ): void {
    const gfx = new PIXI.Graphics();
    gfx.circle(0, 0, radius).fill({ color }).stroke({ color: strokeColor, width: 2 });
    gfx.position.set(x, y);
    gfx.scale.set(startScale);
    this.effectsContainer.addChild(gfx);
    this.bursts.push({ gfx, vx, vy, startScale, endScale, age: 0, ttl });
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
    const gfx = new PIXI.Graphics();
    gfx.circle(0, 0, radius).fill({ color }).stroke({ color: INK, width: 1.5, alpha: 0.55 });
    gfx.position.set(x, y);
    gfx.scale.set(startScale);
    gfx.alpha = maxAlpha;
    this.effectsContainer.addChild(gfx);
    this.smokes.push({ gfx, vx, vy, startScale, endScale, maxAlpha, age: 0, ttl });
  }

  spawnTowerPreBlast(x: number, y: number, team: 0 | 1): void {
    this.spawnFireBurst(x - 6, y - 4, 14, 0xf97316, -24, -18, 0.4, 1.35, 0.24);
    this.spawnFireBurst(x + 6, y + 3, 11, 0xfef08a, 22, -16, 0.35, 1.2, 0.2);
    if (Math.random() < 0.7) {
      this.spawnFireBurst(x, y - 10, 9, 0xfacc15, 0, -28, 0.3, 1.15, 0.22);
    }
    this.spawnParticles(x, y, 6, 0xfef08a, [55, 130], 4.5, 0.28);
    this.spawnDebris(x, y, 3, team, 0.65, 0.72);
    this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
  }

  spawnTowerMainExplosion(x: number, y: number, team: 0 | 1): void {
    const teamColor = team === 0 ? 0x0ac8b9 : 0xf43f5e;

    // Étoile d'éclair cartoon à 10 pointes construite avec .poly(...)
    const starPts: number[] = [];
    const points = 10;
    for (let i = 0; i < points * 2; i++) {
      const a = (i * Math.PI) / points;
      const r = i % 2 === 0 ? 46 : 19;
      starPts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGfx = new PIXI.Graphics();
    starGfx.poly(starPts).fill({ color: 0xfef9c3 }).stroke({ color: 0xf59e0b, width: 3 });
    starGfx.position.set(x, y - 6);
    starGfx.scale.set(0.35);
    this.effectsContainer.addChild(starGfx);
    this.bursts.push({
      gfx: starGfx,
      vx: 0,
      vy: 0,
      startScale: 0.35,
      endScale: 1.85,
      age: 0,
      ttl: 0.34,
    });

    this.spawnShockwave(x, y, 122, 0xfef08a, 0.56);
    this.spawnShockwave(x, y, 94, 0xf97316, 0.42);
    this.spawnShockwave(x, y, 144, teamColor, 0.66);

    const firePalette = [0xfef08a, 0xfacc15, 0xf97316, 0xea580c];
    for (let i = 0; i < 9; i++) {
      const angle = (Math.PI * 2 * i) / 9 + (Math.random() - 0.5) * 0.35;
      const speed = 35 + Math.random() * 55;
      this.spawnFireBurst(
        x + Math.cos(angle) * 10,
        y - 6 + Math.sin(angle) * 8,
        15 + Math.random() * 9,
        firePalette[i % firePalette.length]!,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 18,
        0.45,
        1.55,
        0.38 + Math.random() * 0.14
      );
    }

    this.spawnDebris(x, y, 16, team, 1.0, 1.0);
    this.spawnParticles(x, y, 14, 0xfef08a, [95, 250], 7.5, 0.58);
    this.spawnParticles(x, y, 8, teamColor, [75, 210], 7.0, 0.52);

    const smokePalette = [0x44403c, 0x57534e, 0x78716c];
    for (let i = 0; i < 7; i++) {
      this.spawnSmoke(
        x + (Math.random() - 0.5) * 34,
        y - 4 + (Math.random() - 0.5) * 20,
        14 + Math.random() * 8,
        smokePalette[i % smokePalette.length]!,
        (Math.random() - 0.5) * 26,
        -26 - Math.random() * 20,
        0.55,
        1.65,
        0.82,
        0.85 + Math.random() * 0.35
      );
    }

    this.shakeIntensity = Math.max(this.shakeIntensity, 13);
  }

  spawnTowerAfterPop(x: number, y: number, team: 0 | 1): void {
    this.spawnShockwave(x, y, 52, 0xf97316, 0.34);
    this.spawnFireBurst(x - 7, y, 12, 0xf97316, -16, -22, 0.4, 1.25, 0.26);
    this.spawnFireBurst(x + 7, y - 4, 10, 0xfef08a, 18, -20, 0.35, 1.15, 0.24);
    this.spawnFireBurst(x, y - 8, 9, 0xea580c, 0, -26, 0.35, 1.1, 0.25);
    this.spawnParticles(x, y, 6, 0xfef08a, [55, 145], 5.0, 0.32);
    this.spawnDebris(x, y, 3, team, 0.65, 0.7);
    this.shakeIntensity = Math.max(this.shakeIntensity, 4);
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
      this.spawnParticles(x + (Math.random() - 0.5) * 16, y, 1, 0xfacc15, [18, 38], 3.8, 0.45);
    }
  }

  private consumeFxEvent(ev: FxEvent): void {
    const teamColor = ev.team === 0 ? 0x0ac8b9 : 0xf43f5e;

    if (ev.type === 'ultimate_activate') {
      if (ev.sourceDefId === 'tagi') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.5, 0xfacc15, 0.36);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.1, 0x0ac8b9, 0.28);
        this.spawnParticles(ev.x, ev.y, 12, 0xfef08a, [60, 145], 5.5, 0.35);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      } else if (ev.sourceDefId === 'viktor') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 26) * 1.3, 0xc084fc, 0.32);
        this.spawnSmoke(ev.x, ev.y, 14, 0x312e81, 0, -18, 0.65, 1.4, 0.72, 0.42);
        this.spawnParticles(ev.x, ev.y, 9, 0xc084fc, [45, 110], 4.4, 0.3);
      } else if (ev.sourceDefId === 'aleix') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 36) * 1.4, 0x4ade80, 0.36);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 36) * 1.05, 0xc8aa6e, 0.28);
        this.spawnParticles(ev.x, ev.y, 12, 0x5eead4, [55, 130], 5.2, 0.34);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.5);
      } else if (ev.sourceDefId === 'drogon') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 38) * 1.9, 0xf97316, 0.42);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 38) * 1.35, 0xfacc15, 0.32);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          this.spawnFireBurst(
            ev.x + Math.cos(a) * 14,
            ev.y + Math.sin(a) * 14,
            12,
            i % 2 === 0 ? 0xf97316 : 0xfacc15,
            Math.cos(a) * 58,
            Math.sin(a) * 58,
            0.45,
            1.35,
            0.34
          );
        }
        this.spawnParticles(ev.x, ev.y, 14, 0xfef08a, [70, 165], 5.5, 0.38);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      } else if (ev.sourceDefId === 'leoy') {
        this.spawnShockwave(ev.x, ev.y, 420, 0xa855f7, 0.58);
        this.spawnShockwave(ev.x, ev.y, 320, 0xe0e7ff, 0.46);
        this.spawnShockwave(ev.x, ev.y, 210, 0xfacc15, 0.36);
        this.spawnParticles(ev.x, ev.y, 18, 0xc084fc, [90, 210], 5.8, 0.46);
        this.spawnParticles(ev.x, ev.y, 10, 0xfef08a, [65, 160], 4.8, 0.38);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
      } else if (ev.sourceDefId === 'saasha') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 24) * 1.6, 0x22c55e, 0.36);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 24) * 1.15, 0x84cc16, 0.28);
        this.spawnParticles(ev.x, ev.y, 10, 0x86efac, [55, 130], 4.8, 0.34);
        this.shakeIntensity = Math.max(this.shakeIntensity, 3);
      } else if (ev.sourceDefId === 'antonn') {
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.7, 0x38bdf8, 0.38);
        this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 30) * 1.2, 0xfacc15, 0.3);
        this.spawnParticles(ev.x, ev.y, 10, 0x38bdf8, [60, 145], 5.0, 0.35);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      } else if (ev.sourceDefId === 'lantoin') {
        this.spawnShockwave(ev.x, ev.y, 44, 0x10b981, 0.34);
        this.spawnShockwave(ev.x, ev.y, 30, 0xfef08a, 0.26);
        this.spawnParticles(ev.x, ev.y, 10, 0x34d399, [45, 115], 4.6, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'elza') {
        this.spawnShockwave(ev.x, ev.y, 44, 0x7dd3fc, 0.34);
        this.spawnShockwave(ev.x, ev.y, 30, 0xe0f2fe, 0.26);
        this.spawnParticles(ev.x, ev.y, 10, 0x7dd3fc, [45, 115], 4.6, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
      } else if (ev.sourceDefId === 'yso') {
        this.spawnShockwave(ev.x, ev.y, 52, 0xf59e0b, 0.38);
        this.spawnShockwave(ev.x, ev.y, 36, 0x38bdf8, 0.3);
        this.spawnParticles(ev.x, ev.y, 14, 0xfacc15, [65, 165], 5.2, 0.36);
        this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
      }
      return;
    }

    if (ev.type === 'ground_slam') {
      const slamR = ev.radius ?? 82;
      const tauntR = ev.tauntRadius ?? 195;
      this.spawnShockwave(ev.x, ev.y, slamR, 0xf59e0b, 0.38);
      this.spawnShockwave(ev.x, ev.y, slamR * 0.7, 0xfef08a, 0.28);
      this.spawnShockwave(ev.x, ev.y, tauntR, 0xf97316, 0.52);
      this.spawnDebris(ev.x, ev.y, 12, ev.team, 0.85, 0.85);
      this.spawnParticles(ev.x, ev.y, 14, 0xf59e0b, [80, 195], 6.0, 0.38);
      this.spawnParticles(ev.x, ev.y, 8, 0x94a3b8, [60, 145], 5.2, 0.32);
      this.shakeIntensity = Math.max(this.shakeIntensity, 9.5);
      return;
    }

    if (ev.type === 'blizzard') {
      const r = ev.radius ?? 125;
      this.spawnShockwave(ev.x, ev.y, r, 0x7dd3fc, 0.44);
      this.spawnShockwave(ev.x, ev.y, r * 0.68, 0xe0f2fe, 0.34);
      this.spawnParticles(ev.x, ev.y, 16, 0xe0f2fe, [60, 165], 4.8, 0.42);
      this.spawnParticles(ev.x, ev.y, 10, 0x7dd3fc, [45, 130], 4.0, 0.36);
      this.shakeIntensity = Math.max(this.shakeIntensity, 3);
      return;
    }

    if (ev.type === 'pounce_impact') {
      const r = ev.radius ?? 34;
      this.spawnShockwave(ev.x, ev.y, r, ev.isUltimate ? 0xfacc15 : 0xf59e0b, 0.32);
      if (ev.isUltimate) {
        this.spawnShockwave(ev.x, ev.y, r * 0.72, 0x38bdf8, 0.24);
      }
      this.spawnDebris(ev.x, ev.y, 6, ev.team, 0.6, 0.6);
      this.spawnParticles(ev.x, ev.y, 10, 0xfacc15, [60, 145], 5.0, 0.32);
      this.shakeIntensity = Math.max(this.shakeIntensity, ev.isUltimate ? 4.5 : 3);
      return;
    }

    if (ev.type === 'yso_toss') {
      const r = ev.radius ?? 28;
      this.spawnShockwave(ev.x, ev.y, r, 0xfacc15, 0.26);
      this.spawnParticles(ev.x, ev.y, 8, 0xfef08a, [55, 135], 4.4, 0.28);
      this.spawnParticles(ev.x, ev.y, 5, 0x38bdf8, [40, 100], 3.4, 0.24);
      return;
    }

    if (ev.type === 'heal') {
      this.spawnShockwave(ev.x, ev.y, 24, 0x10b981, 0.28);
      this.spawnParticles(ev.x, ev.y, 6, 0x4ade80, [35, 90], 4.2, 0.3);
      this.spawnParticles(ev.x, ev.y, 3, 0xfef08a, [25, 65], 3.2, 0.26);
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, false, false, false, false, true);
      }
      return;
    }

    if (ev.type === 'lightning_strike') {
      this.spawnLightningBolt(ev.x, ev.y, ev.radius ?? 72);
      return;
    }

    if (ev.type === 'flame_geyser') {
      const r = ev.radius ?? 68;
      this.spawnShockwave(ev.x, ev.y, r, 0xf97316, 0.38);
      this.spawnShockwave(ev.x, ev.y, r * 0.72, 0xfef08a, 0.28);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
        const dist = r * (0.42 + Math.random() * 0.32);
        this.spawnFireBurst(
          ev.x + Math.cos(a) * dist * 0.55,
          ev.y + Math.sin(a) * dist * 0.55,
          11 + Math.random() * 4,
          i % 2 === 0 ? 0xf97316 : 0xef4444,
          Math.cos(a) * 32,
          Math.sin(a) * 32 - 22,
          0.4,
          1.3,
          0.32
        );
      }
      this.spawnParticles(ev.x, ev.y, 8, 0xfef08a, [45, 120], 4.6, 0.34);
      return;
    }

    if (ev.type === 'deploy') {
      this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 28) * 1.25, 0x0ac8b9, 0.34);
      this.spawnShockwave(ev.x, ev.y, ev.radius ?? 24, 0xc8aa6e, 0.26);
      this.spawnParticles(ev.x, ev.y, 9, 0x0ac8b9, [45, 105], 5.0, 0.3);
      return;
    }

    if (ev.type === 'hit') {
      if (ev.isPoison) {
        this.spawnParticles(ev.x, ev.y, 5, 0x22c55e, [35, 85], 4.4, 0.34);
        this.spawnParticles(ev.x, ev.y, 3, 0x86efac, [25, 65], 3.2, 0.28);
        if (ev.value) {
          this.spawnDamageNumber(ev.x, ev.y, ev.value, false, false, false, true);
        }
        return;
      }
      if (ev.sourceDefId === 'leoy') {
        this.spawnSlash(ev.x, ev.y, ev.isUltimate ? 'leoy_ult' : 'leoy');
        this.spawnParticles(
          ev.x,
          ev.y,
          ev.isUltimate ? 9 : 6,
          ev.isUltimate ? 0xc084fc : 0x0ac8b9,
          [60, 145],
          ev.isUltimate ? 5.2 : 4.5,
          0.26
        );
      } else if (ev.sourceDefId === 'viktor') {
        this.spawnSlash(ev.x, ev.y, 'viktor');
        this.spawnParticles(ev.x, ev.y, 5, 0xc084fc, [65, 130], 3.8, 0.2);
      } else if (ev.sourceDefId === 'aleix') {
        this.spawnShockwave(ev.x, ev.y, 26, 0x4ade80, 0.24);
        this.spawnParticles(ev.x, ev.y, 8, 0x4ade80, [70, 150], 5.5, 0.3);
        this.shakeIntensity = Math.max(this.shakeIntensity, 1.8);
      } else if (ev.sourceDefId === 'drogon') {
        this.spawnParticles(ev.x, ev.y, 7, 0xf97316, [65, 135], 5.2, 0.28);
        this.spawnParticles(ev.x, ev.y, 4, 0xfef08a, [45, 100], 3.6, 0.22);
      } else if (ev.sourceDefId === 'tagi') {
        this.spawnShockwave(ev.x, ev.y, 22, 0x0ac8b9, 0.24);
        this.spawnParticles(ev.x, ev.y, 6, 0xfef08a, [55, 120], 4.6, 0.25);
      } else if (ev.sourceDefId === 'saasha') {
        this.spawnParticles(ev.x, ev.y, 5, ev.isUltimate ? 0x22c55e : 0x4ade80, [55, 115], 4.0, 0.24);
        this.spawnParticles(ev.x, ev.y, 3, 0xe2e8f0, [40, 95], 3.0, 0.2);
      } else if (ev.sourceDefId === 'antonn') {
        this.spawnParticles(ev.x, ev.y, 7, 0x38bdf8, [65, 145], 4.8, 0.28);
        this.spawnParticles(ev.x, ev.y, 4, 0xfacc15, [50, 115], 4.0, 0.24);
      } else if (ev.sourceDefId === 'al') {
        this.spawnShockwave(ev.x, ev.y, 24, 0xf59e0b, 0.24);
        this.spawnParticles(ev.x, ev.y, 7, 0xf59e0b, [65, 135], 5.2, 0.28);
        this.spawnParticles(ev.x, ev.y, 4, 0x94a3b8, [45, 100], 4.0, 0.24);
        this.shakeIntensity = Math.max(this.shakeIntensity, 2.2);
      } else if (ev.sourceDefId === 'lantoin') {
        this.spawnParticles(ev.x, ev.y, 6, 0x34d399, [50, 115], 4.4, 0.25);
        this.spawnParticles(ev.x, ev.y, 3, 0xfef08a, [40, 90], 3.4, 0.22);
      } else if (ev.sourceDefId === 'elza') {
        this.spawnParticles(ev.x, ev.y, 6, 0x7dd3fc, [50, 115], 4.2, 0.26);
        this.spawnParticles(ev.x, ev.y, 4, 0xe0f2fe, [35, 90], 3.2, 0.22);
      } else if (ev.sourceDefId === 'yso') {
        this.spawnSlash(ev.x, ev.y, 'leoy');
        this.spawnParticles(ev.x, ev.y, 7, 0xf59e0b, [60, 135], 4.8, 0.26);
      } else {
        this.spawnParticles(ev.x, ev.y, 6, 0xfde047, [55, 115], 4.8, 0.24);
      }
      if (ev.isUltimate) {
        const ultRing =
          ev.sourceDefId === 'saasha'
            ? 0x22c55e
            : ev.sourceDefId === 'antonn'
              ? 0x38bdf8
              : 0xfacc15;
        const ultSpark =
          ev.sourceDefId === 'saasha'
            ? 0x86efac
            : ev.sourceDefId === 'antonn'
              ? 0x38bdf8
              : 0xfef08a;
        this.spawnShockwave(ev.x, ev.y, 44, ultRing, 0.3);
        this.spawnParticles(ev.x, ev.y, 10, ultSpark, [80, 175], 6.0, 0.32);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      }
      if (ev.shielded) {
        this.spawnShockwave(ev.x, ev.y, 26, 0xcbd5e1, 0.22);
        this.spawnParticles(ev.x, ev.y, 5, 0xe2e8f0, [50, 105], 3.8, 0.22);
      }
      if (ev.value) {
        this.spawnDamageNumber(ev.x, ev.y, ev.value, false, ev.shielded, ev.isUltimate);
      }
      return;
    }

    if (ev.type === 'tower_hit') {
      if (ev.isPoison) {
        this.spawnParticles(ev.x, ev.y, 5, 0x22c55e, [35, 90], 4.8, 0.34);
        this.spawnParticles(ev.x, ev.y, 3, 0x86efac, [25, 65], 3.5, 0.28);
        if (ev.value) {
          this.spawnDamageNumber(ev.x, ev.y, ev.value, true, false, false, true);
        }
        return;
      }
      const sparkColor =
        ev.sourceDefId === 'aleix'
          ? 0x4ade80
          : ev.sourceDefId === 'leoy'
            ? 0x0ac8b9
            : ev.sourceDefId === 'drogon'
              ? 0xf97316
              : ev.sourceDefId === 'saasha'
                ? 0x22c55e
                : ev.sourceDefId === 'antonn'
                  ? 0x38bdf8
                  : ev.sourceDefId === 'al'
                    ? 0xf59e0b
                    : ev.sourceDefId === 'lantoin'
                      ? 0x34d399
                      : ev.sourceDefId === 'elza'
                        ? 0x7dd3fc
                        : ev.sourceDefId === 'yso'
                          ? 0xf59e0b
                          : 0xc8aa6e;
      this.spawnParticles(ev.x, ev.y, 8, sparkColor, [65, 135], 5.5, 0.3);
      if (ev.isUltimate) {
        this.spawnShockwave(
          ev.x,
          ev.y,
          52,
          ev.sourceDefId === 'antonn' ? 0x38bdf8 : 0xfacc15,
          0.34
        );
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
      const isAleix = ev.sourceDefId === 'aleix';
      const isDrogon = ev.sourceDefId === 'drogon';
      const isAntonn = ev.sourceDefId === 'antonn';
      const isLantoin = ev.sourceDefId === 'lantoin';
      this.spawnShockwave(
        ev.x,
        ev.y,
        ev.radius ?? 36,
        isAleix
          ? 0x4ade80
          : isDrogon
            ? 0xf97316
            : isAntonn
              ? 0x38bdf8
              : isLantoin
                ? 0x10b981
                : 0x0ac8b9,
        isLantoin ? 0.48 : 0.34
      );
      if (isDrogon || isAleix || isAntonn || isLantoin) {
        this.spawnShockwave(
          ev.x,
          ev.y,
          (ev.radius ?? 36) * 0.65,
          isAleix ? 0xfef08a : isAntonn ? 0xfef08a : isLantoin ? 0x5eead4 : 0xfacc15,
          0.28
        );
      }
      this.spawnParticles(
        ev.x,
        ev.y,
        isLantoin ? 14 : 8,
        isAleix
          ? 0x86efac
          : isDrogon
            ? 0xfef08a
            : isAntonn
              ? 0x38bdf8
              : isLantoin
                ? 0x34d399
                : 0x5eead4,
        isLantoin ? [75, 195] : [55, 130],
        isLantoin ? 5.8 : 4.5,
        isLantoin ? 0.38 : 0.28
      );
      if (isLantoin) {
        this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      }
      return;
    }

    if (ev.type === 'death') {
      this.spawnParticles(ev.x, ev.y, 11, teamColor, [50, 140], 6, 0.42);
      this.spawnParticles(ev.x, ev.y, 5, 0xc8aa6e, [30, 85], 4.5, 0.34);
      this.spawnShockwave(ev.x, ev.y, (ev.radius ?? 14) * 1.8, teamColor, 0.28);
      return;
    }

    if (ev.type === 'tower_destroy') {
      // Orchestré en plusieurs phases par ArenaRenderer pour éviter une détonation prématurée à t=0.
      return;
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
      } else if (proj.style === 'drogon_flame_jet') {
        // Jet de flammes rugissant et allongé de Drogon (Ultime)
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
        // Boule de feu draconique de Drogon
        this.projectilesGfx
          .moveTo(proj.x - dx * 20, proj.y - dy * 20)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xef4444, width: 7, alpha: 0.65 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 12, proj.y - dy * 12)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xf97316, width: 4, alpha: 0.85 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 9.5)
          .stroke({ color: 0xf97316, width: 2.2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 6.2)
          .fill({ color: 0xdc2626 })
          .stroke({ color: INK, width: 1.6 });
        this.projectilesGfx.circle(proj.x, proj.y, 3.0).fill({ color: 0xfef9c3 });
      } else if (proj.style === 'tagi_ult_orb') {
        // Méga-orbe solaire perforante de Tagi (Ultime)
        const pulse = 1 + 0.1 * Math.sin(state.elapsed * 22);
        this.projectilesGfx
          .moveTo(proj.x - dx * 42, proj.y - dy * 42)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x0ac8b9, width: 24, alpha: 0.42 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 30, proj.y - dy * 30)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0xfacc15, width: 12, alpha: 0.78 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 28 * pulse)
          .fill({ color: 0xfacc15, alpha: 0.16 })
          .stroke({ color: 0x0ac8b9, width: 3, alpha: 0.88 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 18 * pulse)
          .fill({ color: 0xf59e0b })
          .stroke({ color: INK, width: 2.5 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 9.5 * pulse)
          .fill({ color: 0xfef9c3 });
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

        // Empennage + fût
        this.projectilesGfx
          .moveTo(proj.x - dx * 14, proj.y - dy * 14)
          .lineTo(proj.x, proj.y)
          .stroke({ color: isPoisonArrow ? 0x166534 : 0x785a28, width: 2.8 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 14 + nx * 3.5, proj.y - dy * 14 + ny * 3.5)
          .lineTo(proj.x - dx * 10, proj.y - dy * 10)
          .lineTo(proj.x - dx * 14 - nx * 3.5, proj.y - dy * 14 - ny * 3.5)
          .stroke({ color: isPoisonArrow ? 0x4ade80 : 0x34d399, width: 2 });

        // Pointe de flèche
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
      } else if (proj.style === 'antonn_spear') {
        // Lance dorée héroïque d'Antonn + traînée électrique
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

        // Hampe en bronze/or
        this.projectilesGfx
          .moveTo(proj.x - dx * 32, proj.y - dy * 32)
          .lineTo(proj.x - dx * 2, proj.y - dy * 2)
          .stroke({ color: INK, width: 5.5 })
          .moveTo(proj.x - dx * 32, proj.y - dy * 32)
          .lineTo(proj.x - dx * 2, proj.y - dy * 2)
          .stroke({ color: 0xd4af37, width: 3.4 });

        // Fer de lance doré/acier tranchant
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
        // Grande orbe vortex lancée de Lantoin (Ultime)
        const pulse = 1 + 0.12 * Math.sin(state.elapsed * 24);
        this.projectilesGfx
          .moveTo(proj.x - dx * 34, proj.y - dy * 34)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x10b981, width: 18, alpha: 0.48 });
        this.projectilesGfx
          .moveTo(proj.x - dx * 24, proj.y - dy * 24)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x5eead4, width: 8, alpha: 0.8 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 19 * pulse)
          .fill({ color: 0x10b981, alpha: 0.2 })
          .stroke({ color: 0xfef08a, width: 2.6, alpha: 0.9 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 12 * pulse)
          .fill({ color: 0x0ac8b9 })
          .stroke({ color: INK, width: 2.2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.5 * pulse)
          .fill({ color: 0xfef9c3 });
      } else if (proj.style === 'lantoin_heal') {
        // Orbe lumineuse de soin de Lantoin (émeraude & or)
        this.projectilesGfx
          .moveTo(proj.x - dx * 18, proj.y - dy * 18)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x34d399, width: 6, alpha: 0.55 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 9)
          .fill({ color: 0x10b981, alpha: 0.25 })
          .stroke({ color: 0xfef08a, width: 2 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 5.2)
          .fill({ color: 0x4ade80 })
          .stroke({ color: INK, width: 1.5 });
        this.projectilesGfx.circle(proj.x, proj.y, 2.2).fill({ color: 0xffffff });
      } else if (proj.style === 'lantoin_bolt') {
        // Trait sacré émeraude-or de Lantoin
        this.projectilesGfx
          .moveTo(proj.x - dx * 16, proj.y - dy * 16)
          .lineTo(proj.x, proj.y)
          .stroke({ color: 0x10b981, width: 5, alpha: 0.6 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 7.5)
          .stroke({ color: 0xfef08a, width: 1.8 });
        this.projectilesGfx
          .circle(proj.x, proj.y, 4.6)
          .fill({ color: 0x0ac8b9 })
          .stroke({ color: INK, width: 1.4 });
      } else if (proj.style === 'elza_frost') {
        // Éclat de givre d'Elza
        const nx = -dy;
        const ny = dx;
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
      f.text.x += f.vx * dt;
      f.text.y += f.vy * dt;
      f.vy *= 0.94;
      const pop = f.age < 0.12 ? 1.45 - 0.45 * (f.age / 0.12) : 1.0;
      f.text.scale.set(pop);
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
        b.gfx.destroy();
        continue;
      }
      const t = b.age / b.ttl;
      const easeOut = 1 - (1 - t) * (1 - t);
      b.gfx.x += b.vx * dt;
      b.gfx.y += b.vy * dt;
      b.gfx.scale.set(b.startScale + (b.endScale - b.startScale) * easeOut);
      b.gfx.alpha = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65;
      nextBursts.push(b);
    }
    this.bursts = nextBursts;

    const nextSmokes: SmokePuff[] = [];
    for (const sm of this.smokes) {
      sm.age += dt;
      if (sm.age >= sm.ttl) {
        sm.gfx.destroy();
        continue;
      }
      const t = sm.age / sm.ttl;
      const easeOut = 1 - (1 - t) * (1 - t);
      sm.gfx.x += sm.vx * dt;
      sm.gfx.y += sm.vy * dt;
      sm.gfx.scale.set(sm.startScale + (sm.endScale - sm.startScale) * easeOut);
      sm.gfx.alpha = sm.maxAlpha * (1 - t);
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

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.1) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.max(0, 1 - dt * 7.5);
    } else {
      this.shakeIntensity = 0;
    }

    return { shakeX, shakeY };
  }
}
