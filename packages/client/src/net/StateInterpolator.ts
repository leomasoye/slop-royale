import type { GameState } from '@slop-royale/shared';

const MAX_BUFFER_ENTRIES = 12;
const BASE_INTERP_DELAY_MS = 100;
const MAX_INTERP_DELAY_MS = 200;
const MAX_EXTRAPOLATION_SEC = 0.08;
const OFFSET_SNAP_THRESHOLD_MS = 180;

interface BufferedSnapshot {
  state: GameState;
  receivedAt: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function collectFxEvents(
  entries: BufferedSnapshot[],
  endIdxInclusive: number
): GameState['fxEvents'] {
  if (endIdxInclusive <= 0) {
    return entries[0]?.state.fxEvents ?? [];
  }
  const seen = new Set<number>();
  const combined: GameState['fxEvents'] = [];
  for (let i = 0; i <= endIdxInclusive && i < entries.length; i++) {
    const events = entries[i]!.state.fxEvents;
    for (const ev of events) {
      if (!seen.has(ev.id)) {
        seen.add(ev.id);
        combined.push(ev);
      }
    }
  }
  combined.sort((a, b) => a.id - b.id);
  return combined;
}

export class StateInterpolator {
  private entries: BufferedSnapshot[] = [];
  private serverTimeOffsetMs: number | null = null;
  private lastReceivedAt = 0;
  private jitterMs = 0;

  reset(): void {
    this.entries = [];
    this.serverTimeOffsetMs = null;
    this.lastReceivedAt = 0;
    this.jitterMs = 0;
  }

  pushSnapshot(displayState: GameState, now = performance.now()): void {
    const last = this.entries[this.entries.length - 1];
    if (last && displayState.elapsed < last.state.elapsed) {
      this.reset();
    }

    const prevLast = this.entries[this.entries.length - 1];
    if (prevLast && this.lastReceivedAt > 0) {
      const dt = Math.max(0, now - this.lastReceivedAt);
      const expectedDt = Math.max(
        10,
        Math.min(250, (displayState.elapsed - prevLast.state.elapsed) * 1000)
      );
      const sampleJitter = Math.min(120, Math.abs(dt - expectedDt));
      this.jitterMs = this.jitterMs * 0.8 + sampleJitter * 0.2;
    }

    const measuredOffset = displayState.elapsed * 1000 - now;
    if (
      this.serverTimeOffsetMs === null ||
      Math.abs(measuredOffset - this.serverTimeOffsetMs) > OFFSET_SNAP_THRESHOLD_MS
    ) {
      this.serverTimeOffsetMs = measuredOffset;
    } else {
      // Track downward clock drift quickly so renderServerSec never permanently outruns latest.elapsed
      const diff = measuredOffset - this.serverTimeOffsetMs;
      const weight = diff < 0 ? 0.35 : 0.08;
      this.serverTimeOffsetMs += diff * weight;
    }

    this.lastReceivedAt = now;
    this.entries.push({ state: displayState, receivedAt: now });
    while (this.entries.length > MAX_BUFFER_ENTRIES) {
      this.entries.shift();
    }
  }

  getLatestState(): GameState | null {
    return this.entries[this.entries.length - 1]?.state ?? null;
  }

  getRenderState(now = performance.now()): GameState | null {
    const len = this.entries.length;
    if (len === 0) return null;
    const latest = this.entries[len - 1]!;
    if (len === 1 || latest.state.status !== 'playing') {
      return latest.state;
    }

    const interpDelayMs = Math.max(
      BASE_INTERP_DELAY_MS,
      Math.min(MAX_INTERP_DELAY_MS, BASE_INTERP_DELAY_MS + this.jitterMs * 1.5)
    );
    const offset =
      this.serverTimeOffsetMs ?? latest.state.elapsed * 1000 - latest.receivedAt;
    const renderServerSec = (now + offset - interpDelayMs) / 1000;

    if (renderServerSec >= latest.state.elapsed) {
      const fxEvents = collectFxEvents(this.entries, len - 1);
      if (this.entries.length > 2) {
        this.entries.splice(0, this.entries.length - 2);
      }
      const extraSec = Math.min(
        MAX_EXTRAPOLATION_SEC,
        Math.max(0, renderServerSec - latest.state.elapsed)
      );
      if (extraSec > 0.001 && latest.state.units.length > 0) {
        const units = latest.state.units.map((u) =>
          u.animState === 'walk' && u.hp > 0 && (u.vx !== 0 || u.vy !== 0)
            ? { ...u, x: u.x + u.vx * extraSec, y: u.y + u.vy * extraSec }
            : u
        );
        return {
          ...latest.state,
          units,
          fxEvents,
        };
      }
      return fxEvents.length === latest.state.fxEvents.length
        ? latest.state
        : { ...latest.state, fxEvents };
    }

    let prevIdx = 0;
    let nextIdx = 1;
    let alpha = 0;

    if (renderServerSec > this.entries[0]!.state.elapsed) {
      for (let i = 0; i < len - 1; i++) {
        const a = this.entries[i]!;
        const b = this.entries[i + 1]!;
        if (renderServerSec >= a.state.elapsed && renderServerSec <= b.state.elapsed) {
          prevIdx = i;
          nextIdx = i + 1;
          const span = Math.max(0.001, b.state.elapsed - a.state.elapsed);
          alpha = Math.max(0, Math.min(1, (renderServerSec - a.state.elapsed) / span));
          break;
        }
      }
    }

    const prevState = this.entries[prevIdx]!.state;
    const currState = this.entries[nextIdx]!.state;
    const fxEvents = collectFxEvents(this.entries, nextIdx);

    const prevUnits = new Map(prevState.units.map((u) => [u.id, u]));
    const prevProjs = new Map(prevState.projectiles.map((p) => [p.id, p]));

    const units = currState.units.map((u) => {
      const prev = prevUnits.get(u.id);
      if (!prev) return u;
      if (Math.hypot(u.x - prev.x, u.y - prev.y) > 140) return u;
      return {
        ...u,
        x: prev.x + (u.x - prev.x) * alpha,
        y: prev.y + (u.y - prev.y) * alpha,
      };
    });

    const projectiles = currState.projectiles.map((p) => {
      const prev = prevProjs.get(p.id);
      if (!prev) return p;
      return {
        ...p,
        x: prev.x + (p.x - prev.x) * alpha,
        y: prev.y + (p.y - prev.y) * alpha,
      };
    });

    const prevP0 = prevState.players[0];
    const currP0 = currState.players[0];
    const elapsedSpan = Math.max(0, currState.elapsed - prevState.elapsed);
    const dtFromPrev = elapsedSpan * alpha;
    const hazards = currState.hazards.map((h) => ({
      ...h,
      remaining: Math.max(0, h.remaining + (elapsedSpan - dtFromPrev)),
    }));

    const prevSw = prevState.pveState?.sandworm;
    const currSw = currState.pveState?.sandworm;
    let pveState = currState.pveState;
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

    const prevLv = prevState.pveState?.leviathan;
    const currLv = currState.pveState?.leviathan;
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

    if (prevIdx > 0 && this.entries.length - prevIdx >= 2) {
      this.entries.splice(0, prevIdx);
    }

    return {
      ...currState,
      pveState,
      elapsed: Math.max(prevState.elapsed, Math.min(currState.elapsed, renderServerSec)),
      players: [
        {
          ...currP0,
          cash: prevP0.cash + (currP0.cash - prevP0.cash) * alpha,
        },
        currState.players[1],
      ],
      units,
      projectiles,
      hazards,
      fxEvents,
    };
  }
}
