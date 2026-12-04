import type { GameState } from '@slop-royale/shared';

const SNAPSHOT_INTERVAL_MS = 50;

export class StateInterpolator {
  private prevState: GameState | null = null;
  private currState: GameState | null = null;
  private receivedAt = 0;

  reset(): void {
    this.prevState = null;
    this.currState = null;
    this.receivedAt = 0;
  }

  pushSnapshot(displayState: GameState, now = performance.now()): void {
    this.prevState = this.currState;
    this.currState = displayState;
    this.receivedAt = now;
  }

  getLatestState(): GameState | null {
    return this.currState;
  }

  getRenderState(now = performance.now()): GameState | null {
    if (!this.currState) return null;
    if (!this.prevState || this.currState.status !== 'playing') {
      return this.currState;
    }

    const alpha = Math.max(0, Math.min(1, (now - this.receivedAt) / SNAPSHOT_INTERVAL_MS));
    const prevUnits = new Map(this.prevState.units.map((u) => [u.id, u]));
    const prevProjs = new Map(this.prevState.projectiles.map((p) => [p.id, p]));

    const units = this.currState.units.map((u) => {
      const prev = prevUnits.get(u.id);
      if (!prev) return u;
      return {
        ...u,
        x: prev.x + (u.x - prev.x) * alpha,
        y: prev.y + (u.y - prev.y) * alpha,
      };
    });

    const projectiles = this.currState.projectiles.map((p) => {
      const prev = prevProjs.get(p.id);
      if (!prev) return p;
      return {
        ...p,
        x: prev.x + (p.x - prev.x) * alpha,
        y: prev.y + (p.y - prev.y) * alpha,
      };
    });

    const prevP0 = this.prevState.players[0];
    const currP0 = this.currState.players[0];
    const dtSinceSnapshot = Math.max(0, (now - this.receivedAt) / 1000);
    const hazards = this.currState.hazards.map((h) => ({
      ...h,
      remaining: Math.max(0, h.remaining - dtSinceSnapshot),
    }));

    return {
      ...this.currState,
      elapsed: this.currState.elapsed + dtSinceSnapshot * 0.85,
      players: [
        {
          ...currP0,
          cash: prevP0.cash + (currP0.cash - prevP0.cash) * alpha,
        },
        this.currState.players[1],
      ],
      units,
      projectiles,
      hazards,
    };
  }
}
