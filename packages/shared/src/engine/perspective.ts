import { ARENA_HEIGHT } from '../constants.js';
import { isUnitStealthed } from './simulation.js';
import type { GameState, PlayerMatchStats, TeamId } from './types.js';

function createEmptyPlayerStats(): PlayerMatchStats {
  return {
    cardsPlayed: 0,
    bronzeSpent: 0,
    totalDamageDealt: 0,
    totalDamageTanked: 0,
    totalHealingDone: 0,
    towerDamageDealt: 0,
    unitsKilled: 0,
    ultimatesUsed: 0,
    byUnit: {},
  };
}

/**
 * Produces a canonical GameState safe to send to `viewerTeam`:
 * - Strips opponent private economy/hand/queue/deck/ultimateCharges.
 * - Strips live opponent match stats until the match is finished.
 * - Omits stealthed enemy units (and clears targets pointing to them).
 */
export function sanitizeStateForViewer(
  canonical: GameState,
  viewerTeam: TeamId
): GameState {
  const enemyTeam: TeamId = viewerTeam === 0 ? 1 : 0;
  const enemyPlayer = canonical.players[enemyTeam];
  const scrubbedEnemy = {
    ...enemyPlayer,
    cash: 0,
    hand: [],
    queue: [],
    deck: [],
    cardLevels: {},
    equippedSkins: {},
    ultimateCharges: {},
    stats:
      canonical.status === 'finished'
        ? enemyPlayer.stats
        : createEmptyPlayerStats(),
  };

  const hiddenUnitIds = new Set<string>();
  const visibleUnits = canonical.units.filter((u) => {
    if (u.team !== viewerTeam && isUnitStealthed(u)) {
      hiddenUnitIds.add(u.id);
      return false;
    }
    return true;
  });

  const units =
    hiddenUnitIds.size === 0
      ? visibleUnits
      : visibleUnits.map((u) =>
          u.targetId && hiddenUnitIds.has(u.targetId)
            ? { ...u, targetId: null }
            : u
        );

  const towers: [typeof canonical.towers[0], typeof canonical.towers[1]] =
    hiddenUnitIds.size === 0
      ? canonical.towers
      : [
          canonical.towers[0].targetId &&
          hiddenUnitIds.has(canonical.towers[0].targetId)
            ? { ...canonical.towers[0], targetId: null }
            : canonical.towers[0],
          canonical.towers[1].targetId &&
          hiddenUnitIds.has(canonical.towers[1].targetId)
            ? { ...canonical.towers[1], targetId: null }
            : canonical.towers[1],
        ];

  return {
    ...canonical,
    players:
      viewerTeam === 0
        ? [canonical.players[0], scrubbedEnemy]
        : [scrubbedEnemy, canonical.players[1]],
    towers,
    units,
  };
}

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
        cardLevels: { ...canonical.players[1].cardLevels },
        equippedSkins: { ...canonical.players[1].equippedSkins },
        ultimateCharges: { ...canonical.players[1].ultimateCharges },
      },
      {
        ...canonical.players[0],
        team: 1,
        cardLevels: { ...canonical.players[0].cardLevels },
        equippedSkins: { ...canonical.players[0].equippedSkins },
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
    hazards: canonical.hazards.map((h) => ({
      ...h,
      y: ARENA_HEIGHT - h.y,
      ...(h.vy !== undefined ? { vy: -h.vy } : {}),
    })),
    portals: canonical.portals.map((p) => ({
      ...p,
      y: ARENA_HEIGHT - p.y,
    })),
    fxEvents: canonical.fxEvents.map((fx) => ({
      ...fx,
      team: flipTeam(fx.team),
      y: ARENA_HEIGHT - fx.y,
      ...(fx.fromY !== undefined ? { fromY: ARENA_HEIGHT - fx.fromY } : {}),
    })),
    ...(canonical.pveState &&
    (canonical.pveState.sandworm ||
      canonical.pveState.kraken ||
      canonical.pveState.leviathan ||
      canonical.pveState.arebola ||
      canonical.pveState.oscureov)
      ? {
          pveState: {
            ...canonical.pveState,
            ...(canonical.pveState.sandworm
              ? {
                  sandworm: {
                    ...canonical.pveState.sandworm,
                    headY: ARENA_HEIGHT - canonical.pveState.sandworm.headY,
                    headAngle: -canonical.pveState.sandworm.headAngle,
                    strikeY: ARENA_HEIGHT - canonical.pveState.sandworm.strikeY,
                    waypointY: ARENA_HEIGHT - canonical.pveState.sandworm.waypointY,
                    spine: canonical.pveState.sandworm.spine.map((pt) => ({
                      ...pt,
                      y: ARENA_HEIGHT - pt.y,
                      angle: -pt.angle,
                    })),
                    trails: canonical.pveState.sandworm.trails.map((tr) => ({
                      ...tr,
                      y: ARENA_HEIGHT - tr.y,
                    })),
                    exposedSegments: canonical.pveState.sandworm.exposedSegments.map((seg) => ({
                      ...seg,
                      y: ARENA_HEIGHT - seg.y,
                      angle: -seg.angle,
                    })),
                  },
                }
              : {}),
            ...(canonical.pveState.kraken
              ? {
                  kraken: {
                    ...canonical.pveState.kraken,
                    tentacles: canonical.pveState.kraken.tentacles.map((t) => ({
                      ...t,
                      y: ARENA_HEIGHT - t.y,
                    })),
                  },
                }
              : {}),
            ...(canonical.pveState.leviathan
              ? {
                  leviathan: {
                    ...canonical.pveState.leviathan,
                    headY: ARENA_HEIGHT - canonical.pveState.leviathan.headY,
                    headAngle: -canonical.pveState.leviathan.headAngle,
                    ...(canonical.pveState.leviathan.tailWhipY !== undefined
                      ? { tailWhipY: ARENA_HEIGHT - canonical.pveState.leviathan.tailWhipY }
                      : {}),
                    ...(canonical.pveState.leviathan.breathAimAngle !== undefined
                      ? { breathAimAngle: -canonical.pveState.leviathan.breathAimAngle }
                      : {}),
                    ...(canonical.pveState.leviathan.sweepCurrentAngle !== undefined
                      ? { sweepCurrentAngle: -canonical.pveState.leviathan.sweepCurrentAngle }
                      : {}),
                    ...(canonical.pveState.leviathan.sweepStartAngle !== undefined
                      ? { sweepStartAngle: -canonical.pveState.leviathan.sweepStartAngle }
                      : {}),
                    ...(canonical.pveState.leviathan.sweepEndAngle !== undefined
                      ? { sweepEndAngle: -canonical.pveState.leviathan.sweepEndAngle }
                      : {}),
                    ...(canonical.pveState.leviathan.coils
                      ? {
                          coils: canonical.pveState.leviathan.coils.map((c) => ({
                            ...c,
                            y: ARENA_HEIGHT - c.y,
                          })),
                        }
                      : {}),
                    spine: canonical.pveState.leviathan.spine.map((pt) => ({
                      ...pt,
                      y: ARENA_HEIGHT - pt.y,
                      angle: -pt.angle,
                    })),
                  },
                }
              : {}),
            ...(canonical.pveState.arebola
              ? {
                  arebola: {
                    ...canonical.pveState.arebola,
                    pods: canonical.pveState.arebola.pods.map((p) => ({
                      ...p,
                      y: ARENA_HEIGHT - p.y,
                    })),
                  },
                }
              : {}),
            ...(canonical.pveState.oscureov
              ? {
                  oscureov: {
                    ...canonical.pveState.oscureov,
                    ambushY: ARENA_HEIGHT - canonical.pveState.oscureov.ambushY,
                    dashTargetY: ARENA_HEIGHT - canonical.pveState.oscureov.dashTargetY,
                    dashOriginY: ARENA_HEIGHT - canonical.pveState.oscureov.dashOriginY,
                  },
                }
              : {}),
          },
        }
      : {}),
  };
}
