import * as PIXI from 'pixi.js';
import type { ArenaHazardState, GameState } from '@slop-royale/shared';

const INK = 0x1a0f07;
const MAX_TORNADO_PUFFS = 84;
const MAX_TRAIL_POINTS = 24;
const TRAIL_SAMPLE_INTERVAL = 0.075;
const TRAIL_MAX_LIFE = 2.6;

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

interface TornadoTrailPoint {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  width: number;
}

interface TornadoTrailTrack {
  points: TornadoTrailPoint[];
  sampleTimer: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const x = 1 - Math.max(0, Math.min(1, t));
  return 1 - x * x * x;
}

export class SandTornadoRenderer {
  readonly trailsContainer = new PIXI.Container();
  readonly bodyContainer = new PIXI.Container();

  private trailsGfx = new PIXI.Graphics();
  private telegraphGfx = new PIXI.Graphics();
  private dustGfx = new PIXI.Graphics();
  private funnelGfx = new PIXI.Graphics();

  private trailTracks = new Map<string, TornadoTrailTrack>();
  private dustPuffs: SandDustPuff[] = [];
  private dustSpawnTimer = 0;

  constructor() {
    this.trailsContainer.addChild(this.trailsGfx);
    this.bodyContainer.addChild(this.telegraphGfx, this.dustGfx, this.funnelGfx);
  }

  reset(): void {
    this.trailsGfx.clear();
    this.telegraphGfx.clear();
    this.dustGfx.clear();
    this.funnelGfx.clear();
    this.trailTracks.clear();
    this.dustPuffs = [];
    this.dustSpawnTimer = 0;
  }

  destroy(): void {
    this.reset();
    this.trailsGfx.destroy();
    this.telegraphGfx.destroy();
    this.dustGfx.destroy();
    this.funnelGfx.destroy();
    this.trailsContainer.destroy({ children: true });
    this.bodyContainer.destroy({ children: true });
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
    while (this.dustPuffs.length >= MAX_TORNADO_PUFFS) {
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

      // Soft warm ochre base shadow (Shailud palette)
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

  private updateAndDrawTrails(
    activeTornadoes: readonly ArenaHazardState[],
    dt: number
  ): void {
    const activeById = new Map<string, ArenaHazardState>();
    for (const h of activeTornadoes) {
      activeById.set(h.id, h);
    }

    for (const [id, track] of this.trailTracks) {
      for (const pt of track.points) {
        pt.life -= dt;
      }
      track.points = track.points.filter((pt) => pt.life > 0);

      const active = activeById.get(id);
      if (active) {
        track.sampleTimer -= dt;
        if (track.sampleTimer <= 0) {
          track.sampleTimer += TRAIL_SAMPLE_INTERVAL;
          const last = track.points[track.points.length - 1];
          if (!last || Math.hypot(active.x - last.x, active.y - last.y) >= 4) {
            track.points.push({
              x: active.x,
              y: active.y + 4,
              life: TRAIL_MAX_LIFE,
              maxLife: TRAIL_MAX_LIFE,
              width: active.radius * 0.95,
            });
            while (track.points.length > MAX_TRAIL_POINTS) {
              track.points.shift();
            }
          }
        }
      } else if (track.points.length === 0) {
        this.trailTracks.delete(id);
      }
    }

    for (const h of activeTornadoes) {
      if (!this.trailTracks.has(h.id)) {
        this.trailTracks.set(h.id, {
          points: [
            {
              x: h.x,
              y: h.y + 4,
              life: TRAIL_MAX_LIFE,
              maxLife: TRAIL_MAX_LIFE,
              width: h.radius * 0.95,
            },
          ],
          sampleTimer: TRAIL_SAMPLE_INTERVAL,
        });
      }
    }

    for (const track of this.trailTracks.values()) {
      const pts = track.points;
      if (pts.length < 2) continue;

      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 75 || dist < 1) continue;

        const lifeRatio = Math.max(
          0,
          Math.min(1, Math.min(a.life, b.life) / Math.max(0.1, b.maxLife))
        );
        const fade = lifeRatio < 0.35 ? lifeRatio / 0.35 : 1;
        const w = b.width * (0.72 + 0.28 * lifeRatio);
        const nx = -(b.y - a.y) / dist;
        const ny = (b.x - a.x) / dist;

        // Soft displaced golden sand ridges along flanks (same recipe as Shailud)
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
  }

  private drawTelegraph(h: ArenaHazardState, envTime: number): void {
    const total = Math.max(0.1, h.duration);
    const progress = Math.max(0, Math.min(1, 1 - h.remaining / total));
    const pulse = 0.72 + 0.28 * Math.sin(envTime * 13);
    const r = h.radius;

    // Organic sand danger zone
    this.telegraphGfx
      .circle(h.x, h.y, r)
      .fill({ color: 0xd69f52, alpha: 0.12 + progress * 0.14 })
      .stroke({ color: 0xa66e30, width: 2.5, alpha: 0.78 })
      .circle(h.x, h.y, r * 0.96)
      .stroke({ color: 0xf6dfa8, width: 1.8, alpha: 0.72 * pulse });

    // Expanding progress ring
    this.telegraphGfx
      .circle(h.x, h.y, Math.max(8, r * progress))
      .fill({ color: 0xe9c27b, alpha: 0.14 + progress * 0.12 })
      .stroke({ color: 0xf6dfa8, width: 2.0, alpha: 0.82 });

    // Widening dark sand funnel at center
    const funnelR = 12 + progress * 20;
    this.telegraphGfx
      .ellipse(h.x, h.y + 3, funnelR, funnelR * 0.58)
      .fill({ color: 0x3b210d, alpha: 0.52 + progress * 0.24 })
      .stroke({ color: 0xa66e30, width: 2.0, alpha: 0.8 });

    // 6 curved converging wind streaks
    for (let k = 0; k < 6; k++) {
      const a = envTime * 6.2 + (Math.PI * 2 * k) / 6;
      const r0 = r * 0.88;
      const r1 = funnelR * 0.62;
      this.telegraphGfx
        .moveTo(h.x + Math.cos(a) * r0, h.y + Math.sin(a) * r0 * 0.84)
        .quadraticCurveTo(
          h.x + Math.cos(a + 0.52) * (r0 + r1) * 0.5,
          h.y + Math.sin(a + 0.52) * (r0 + r1) * 0.42,
          h.x + Math.cos(a + 1.04) * r1,
          h.y + Math.sin(a + 1.04) * r1 * 0.58
        )
        .stroke({ color: k % 2 === 0 ? 0xf6dfa8 : 0xe9c27b, width: 2.0, alpha: 0.78 });
    }
  }

  private drawActiveFunnel(h: ArenaHazardState, envTime: number): void {
    const total = Math.max(0.1, h.duration);
    const lifeNorm = Math.max(0, Math.min(1, h.remaining / total));
    const fade = lifeNorm < 0.25 ? lifeNorm / 0.25 : 1;
    const r = h.radius;

    // 1. Soft ground shadow + subtle readable range ring + churning base collar
    this.funnelGfx
      .ellipse(h.x, h.y + 6, r * 0.72, r * 0.4)
      .fill({ color: 0x6b4219, alpha: 0.36 * fade })
      .circle(h.x, h.y, r)
      .stroke({ color: 0xa66e30, width: 2.0, alpha: 0.45 * fade })
      .circle(h.x, h.y, r * 0.97)
      .stroke({ color: 0xf6dfa8, width: 1.5, alpha: 0.55 * fade });

    // Swirling sand collar at base
    for (let c = 0; c < 4; c++) {
      const ca = envTime * 4.8 + (Math.PI * 2 * c) / 4;
      const cx = h.x + Math.cos(ca) * r * 0.34;
      const cy = h.y + 4 + Math.sin(ca) * r * 0.18;
      this.funnelGfx
        .ellipse(cx, cy, r * 0.28, r * 0.14)
        .fill({ color: c % 2 === 0 ? 0xe9c27b : 0xd69f52, alpha: 0.52 * fade });
    }

    // 2. Organic 7-tier cloudy sand funnel (no harsh black outlines on dust lobes)
    const layers = 7;
    const funnelHeight = 82;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const rx = r * (0.24 + t * 0.7);
      const ry = rx * 0.44;
      const swayX = Math.sin(envTime * 6.8 - i * 0.85) * (4 + t * 9);
      const cx = h.x + swayX;
      const cy = h.y - t * funnelHeight;
      const spin = envTime * (7.2 - t * 2.1) + i * 1.3;

      // Base warm ochre shadow lobe
      this.funnelGfx
        .ellipse(cx + 3, cy + 3, rx * 0.96, ry * 0.96)
        .fill({ color: 0xa66e30, alpha: (0.44 - t * 0.1) * fade });

      // 3 overlapping sand-cream lobes forming a cel-shaded cloud tier
      for (let lobe = 0; lobe < 3; lobe++) {
        const la = spin + (Math.PI * 2 * lobe) / 3;
        const lx = cx + Math.cos(la) * rx * 0.28;
        const ly = cy + Math.sin(la) * ry * 0.28;
        const lobeCol = lobe === 0 ? 0xd69f52 : lobe === 1 ? 0xe9c27b : 0xf6dfa8;
        const lobeAlpha = (0.58 - t * 0.14) * fade;
        this.funnelGfx
          .ellipse(lx, ly, rx * 0.68, ry * 0.72)
          .fill({ color: lobeCol, alpha: lobeAlpha });
      }
    }

    // 3. 4 helical wind ribbons sweeping up the funnel
    for (let s = 0; s < 4; s++) {
      const baseA = envTime * 6.4 + (Math.PI * 2 * s) / 4;
      const midA = baseA + 1.35;
      const topA = baseA + 2.7;

      const x0 = h.x + Math.cos(baseA) * r * 0.28;
      const y0 = h.y - 6 + Math.sin(baseA) * r * 0.14;
      const xm = h.x + Math.sin(envTime * 6.8 - 2.4) * 7 + Math.cos(midA) * r * 0.62;
      const ym = h.y - 42 + Math.sin(midA) * r * 0.24;
      const x1 = h.x + Math.sin(envTime * 6.8 - 5.1) * 12 + Math.cos(topA) * r * 0.92;
      const y1 = h.y - 80 + Math.sin(topA) * r * 0.34;

      this.funnelGfx
        .moveTo(x0, y0)
        .quadraticCurveTo(xm, ym, x1, y1)
        .stroke({
          color: s % 2 === 0 ? 0xf6dfa8 : 0xfde68a,
          width: 2.4,
          alpha: 0.68 * fade,
          cap: 'round',
        });
    }

    // 4. 7 inked sandstone pebbles orbiting up the vortex
    for (let k = 0; k < 7; k++) {
      const orbit = envTime * 6.8 + (Math.PI * 2 * k) / 7;
      const hT = ((k / 7 + envTime * 0.55) % 1);
      const orbitR = r * (0.34 + hT * 0.58);
      const px = h.x + Math.sin(envTime * 6.8 - hT * 5) * (4 + hT * 8) + Math.cos(orbit) * orbitR;
      const py = h.y - hT * 78 + Math.sin(orbit) * orbitR * 0.42;
      const pebbleR = 2.6 + (k % 2) * 1.4;
      this.funnelGfx
        .circle(px, py, pebbleR)
        .fill({ color: k % 2 === 0 ? 0xe9c27b : 0xa66e30, alpha: 0.86 * fade })
        .stroke({ color: INK, width: 1.3, alpha: 0.65 * fade });
    }
  }

  sync(state: GameState, dt: number, envTime: number): void {
    this.trailsGfx.clear();
    this.telegraphGfx.clear();
    this.dustGfx.clear();
    this.funnelGfx.clear();

    const tornadoes = state.hazards.filter((h) => h.kind === 'sand_tornado');
    const activeTornadoes = tornadoes.filter((h) => h.phase === 'active');
    const telegraphs = tornadoes.filter((h) => h.phase === 'telegraph');

    this.updateAndDrawTrails(activeTornadoes, dt);

    if (dt > 0 && (activeTornadoes.length > 0 || telegraphs.length > 0)) {
      this.dustSpawnTimer -= dt;
      if (this.dustSpawnTimer <= 0) {
        this.dustSpawnTimer = activeTornadoes.length > 0 ? 0.045 : 0.075;
        for (const h of telegraphs) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 8 + Math.random() * 18;
          this.pushDustPuff(
            h.x + Math.cos(ang) * dist,
            h.y + Math.sin(ang) * dist * 0.55,
            Math.cos(ang) * 12,
            -16 - Math.random() * 14,
            8 + Math.random() * 4,
            18 + Math.random() * 8,
            0.48 + Math.random() * 0.2,
            0.48
          );
        }
        for (const h of activeTornadoes) {
          // Base swirl puff
          const ang = Math.random() * Math.PI * 2;
          const dist = h.radius * (0.2 + Math.random() * 0.45);
          this.pushDustPuff(
            h.x + Math.cos(ang) * dist,
            h.y + 4 + Math.sin(ang) * dist * 0.45,
            Math.cos(ang) * 26,
            -18 - Math.random() * 18,
            11 + Math.random() * 5,
            24 + Math.random() * 12,
            0.55 + Math.random() * 0.22,
            0.62
          );
          // Upper funnel plume puff
          if (Math.random() < 0.7) {
            this.pushDustPuff(
              h.x + (Math.random() - 0.5) * h.radius * 0.9,
              h.y - 52 - Math.random() * 26,
              (Math.random() - 0.5) * 30,
              -22 - Math.random() * 16,
              12 + Math.random() * 6,
              28 + Math.random() * 12,
              0.52 + Math.random() * 0.2,
              0.48
            );
          }
        }
      }
    }

    this.stepAndDrawDust(dt);

    for (const h of telegraphs) {
      this.drawTelegraph(h, envTime);
    }
    for (const h of activeTornadoes) {
      this.drawActiveFunnel(h, envTime);
    }
  }
}
