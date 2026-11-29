import { ARENA_HEIGHT } from '../constants.js';
import type { GameState, TeamId } from './types.js';

function flipTeam(team: TeamId): TeamId {
  return team === 0 ? 1 : 0;
}

function flipTargetId(targetId: string | null): string | null {
  if (targetId === 'tower_0') return 'tower_1';
  if (targetId === 'tower_1') return 'tower_0';
  return targetId;
}

export function toCanonicalPoint(
  viewerTeam: TeamId,
  x: number,
  y: number
): { x: number; y: number } {
  if (viewerTeam === 0) {
    return { x, y };
  }
  return { x, y: ARENA_HEIGHT - y };
}

export function toDisplayState(
  canonical: GameState,
  viewerTeam: TeamId
): GameState {
  if (viewerTeam === 0) {
    return canonical;
  }

  const t0 = canonical.towers[1];
  const t1 = canonical.towers[0];

  return {
    ...canonical,
    timeStop: canonical.timeStop
      ? {
          ...canonical.timeStop,
          team: flipTeam(canonical.timeStop.team),
        }
      : null,
    winner:
      canonical.winner === 0
        ? 1
        : canonical.winner === 1
          ? 0
          : canonical.winner,
    players: [
      {
        ...canonical.players[1],
        team: 0,
        ultimateCharges: { ...canonical.players[1].ultimateCharges },
      },
      {
        ...canonical.players[0],
        team: 1,
        ultimateCharges: { ...canonical.players[0].ultimateCharges },
      },
    ],
    towers: [
      {
        ...t0,
        team: 0,
        y: ARENA_HEIGHT - t0.y,
        aimAngle: -t0.aimAngle,
        targetId: flipTargetId(t0.targetId),
        poisonTeam: t0.poisonTeam !== null ? flipTeam(t0.poisonTeam) : null,
      },
      {
        ...t1,
        team: 1,
        y: ARENA_HEIGHT - t1.y,
        aimAngle: -t1.aimAngle,
        targetId: flipTargetId(t1.targetId),
        poisonTeam: t1.poisonTeam !== null ? flipTeam(t1.poisonTeam) : null,
      },
    ],
    units: canonical.units.map((u) => ({
      ...u,
      team: flipTeam(u.team),
      y: ARENA_HEIGHT - u.y,
      vy: -u.vy,
      knockbackVy: -u.knockbackVy,
      facingUp: !u.facingUp,
      attackAngle: -u.attackAngle,
      targetId: flipTargetId(u.targetId),
      poisonTeam: u.poisonTeam !== null ? flipTeam(u.poisonTeam) : null,
    })),
    projectiles: canonical.projectiles.map((p) => ({
      ...p,
      team: flipTeam(p.team),
      y: ARENA_HEIGHT - p.y,
      targetY: ARENA_HEIGHT - p.targetY,
      targetId: flipTargetId(p.targetId),
      dirY: p.dirY !== undefined ? -p.dirY : undefined,
    })),
    pendingDeploys: canonical.pendingDeploys.map((d) => ({
      ...d,
      team: flipTeam(d.team),
      y: ARENA_HEIGHT - d.y,
    })),
    zones: canonical.zones.map((z) => ({
      ...z,
      team: flipTeam(z.team),
      y: ARENA_HEIGHT - z.y,
    })),
    fxEvents: canonical.fxEvents.map((fx) => ({
      ...fx,
      team: flipTeam(fx.team),
      y: ARENA_HEIGHT - fx.y,
    })),
  };
}
