import type { GameState } from '@slop-royale/shared';

const SNAPSHOT_INTERVAL_MS = 50;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class StateInterpolator {
  private prevState: GameState | null = null;
  private currState: GameState | null = null;
  private receivedAt = 0;
  private smoothedIntervalMs = SNAPSHOT_INTERVAL_MS;

  reset(): void {
    this.prevState = null;
    this.currState = null;
    this.receivedAt = 0;
    this.smoothedIntervalMs = SNAPSHOT_INTERVAL_MS;
  }

  pushSnapshot(displayState: GameState, now = performance.now()): void {
    if (this.receivedAt > 0) {
      const dt = Math.max(35, Math.min(110, now - this.receivedAt));
      this.smoothedIntervalMs = this.smoothedIntervalMs * 0.7 + dt * 0.3;
    }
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

    const alpha = Math.max(
      0,
      Math.min(1, (now - this.receivedAt) / this.smoothedIntervalMs)
    );
    const prevUnits = new Map(this.prevState.units.map((u) => [u.id, u]));
    const prevProjs = new Map(this.prevState.projectiles.map((p) => [p.id, p]));

    const units = this.currState.units.map((u) => {
      const prev = prevUnits.get(u.id);
      if (!prev) return u;
      if (Math.hypot(u.x - prev.x, u.y - prev.y) > 140) return u;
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

    const prevSw = this.prevState.pveState?.sandworm;
    const currSw = this.currState.pveState?.sandworm;
    let pveState = this.currState.pveState;
    if (pveState && prevSw && currSw && prevSw.phase === currSw.phase) {
      const prevSegById = new Map(prevSw.exposedSegments.map((s) => [s.unitId, s]));
      pveState = {
        ...pveState,
        sandworm: {
          ...currSw,
          headX: prevSw.headX + (currSw.headX - prevSw.headX) * alpha,
          headY: prevSw.headY + (currSw.headY - prevSw.headY) * alpha,
          headAngle: lerpAngle(prevSw.headAngle, currSw.headAngle, alpha),
          phaseElapsed:
            prevSw.phaseElapsed + (currSw.phaseElapsed - prevSw.phaseElapsed) * alpha,
          slitherPhase:
            prevSw.slitherPhase + (currSw.slitherPhase - prevSw.slitherPhase) * alpha,
          spine: currSw.spine.map((pt, idx) => {
            const pPt = prevSw.spine[idx];
            if (!pPt) return pt;
            return {
              x: pPt.x + (pt.x - pPt.x) * alpha,
              y: pPt.y + (pt.y - pPt.y) * alpha,
              angle: lerpAngle(pPt.angle, pt.angle, alpha),
            };
          }),
          exposedSegments: currSw.exposedSegments.map((seg) => {
            const pSeg = prevSegById.get(seg.unitId);
            if (!pSeg) return seg;
            return {
              ...seg,
              progress: pSeg.progress + (seg.progress - pSeg.progress) * alpha,
            };
          }),
        },
      };
    }

    const prevLv = this.prevState.pveState?.leviathan;
    const currLv = this.currState.pveState?.leviathan;
    if (
      pveState &&
      prevLv &&
      currLv &&
      Math.hypot(currLv.headX - prevLv.headX, currLv.headY - prevLv.headY) < 120
    ) {
      pveState = {
        ...pveState,
        leviathan: {
          ...currLv,
          headX: prevLv.headX + (currLv.headX - prevLv.headX) * alpha,
          headY: prevLv.headY + (currLv.headY - prevLv.headY) * alpha,
          headAngle: lerpAngle(prevLv.headAngle, currLv.headAngle, alpha),
          phaseElapsed:
            prevLv.phase === currLv.phase
              ? prevLv.phaseElapsed + (currLv.phaseElapsed - prevLv.phaseElapsed) * alpha
              : currLv.phaseElapsed,
          surgeProgress:
            prevLv.phase === currLv.phase
              ? prevLv.surgeProgress + (currLv.surgeProgress - prevLv.surgeProgress) * alpha
              : currLv.surgeProgress,
          ...(prevLv.breathCharge !== undefined && currLv.breathCharge !== undefined
            ? {
                breathCharge:
                  prevLv.breathCharge + (currLv.breathCharge - prevLv.breathCharge) * alpha,
              }
            : {}),
          ...(prevLv.breathAimAngle !== undefined && currLv.breathAimAngle !== undefined
            ? {
                breathAimAngle: lerpAngle(prevLv.breathAimAngle, currLv.breathAimAngle, alpha),
              }
            : {}),
          ...(prevLv.sweepCurrentAngle !== undefined && currLv.sweepCurrentAngle !== undefined
            ? {
                sweepCurrentAngle: lerpAngle(
                  prevLv.sweepCurrentAngle,
                  currLv.sweepCurrentAngle,
                  alpha
                ),
              }
            : {}),
          ...(prevLv.tailWhipTelegraph !== undefined && currLv.tailWhipTelegraph !== undefined
            ? {
                tailWhipTelegraph:
                  prevLv.tailWhipTelegraph +
                  (currLv.tailWhipTelegraph - prevLv.tailWhipTelegraph) * alpha,
              }
            : {}),
          ...(prevLv.coralGlow !== undefined && currLv.coralGlow !== undefined
            ? {
                coralGlow: prevLv.coralGlow + (currLv.coralGlow - prevLv.coralGlow) * alpha,
              }
            : {}),
          spine: currLv.spine.map((pt, idx) => {
            const pPt = prevLv.spine[idx];
            if (!pPt) return pt;
            return {
              x: pPt.x + (pt.x - pPt.x) * alpha,
              y: pPt.y + (pt.y - pPt.y) * alpha,
              angle: lerpAngle(pPt.angle, pt.angle, alpha),
            };
          }),
        },
      };
    }

    return {
      ...this.currState,
      pveState,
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
