import {
  canActivateUltimate,
  getCharacterDef,
  getNextCardId,
  type GameState,
  type MatchStatus,
  type PlayerMatchStats,
  type PveState,
  type TeamId,
  type TimeStopState,
} from '@slop-royale/shared';
import type { UltimateHudItem } from '../ui/UltimateBar';

export type MatchMode = 'solo' | 'training' | 'online' | 'pve_offline';

export interface HudSnapshot {
  cash: number;
  hand: string[];
  nextCard: string | null;
  equippedSkins: Record<string, string>;
  elapsed: number;
  timeRemaining: number;
  isOvertime: boolean;
  overtimeRemaining: number;
  cashMultiplier: 1 | 2 | 3;
  timeStop: TimeStopState | null;
  status: MatchStatus;
  winner: TeamId | 'draw' | null;
  myHp: number;
  myMaxHp: number;
  enemyHp: number;
  enemyMaxHp: number;
  ultimates: UltimateHudItem[];
  myStats: PlayerMatchStats;
  enemyStats: PlayerMatchStats;
  pveState: PveState | null;
}

export function extractHud(state: GameState): HudSnapshot {
  const player = state.players[0];
  const ultimates: UltimateHudItem[] = [];
  for (const defId of player.deck) {
    const def = getCharacterDef(defId);
    if (!def.ultimate) continue;
    const charge = player.ultimateCharges[defId] ?? 0;
    const myUnits = state.units.filter(
      (u) => u.team === 0 && u.defId === defId && u.hp > 0
    );
    const isOnField = myUnits.length > 0;
    const isActive = myUnits.some(
      (u) =>
        u.ultTimer > 0 ||
        u.ultTagiReady ||
        u.ultSaashaReady ||
        u.ultAntonnReady ||
        u.ultYsoActive
    );
    ultimates.push({
      defId,
      charge,
      maxCharge: def.ultimate.maxCharge,
      isOnField,
      isActive,
      canActivate: canActivateUltimate(state, 0, defId),
    });
  }

  return {
    cash: player.cash,
    hand: [...player.hand],
    nextCard: getNextCardId(player),
    equippedSkins: { ...(player.equippedSkins ?? {}) },
    elapsed: state.elapsed,
    timeRemaining: state.timeRemaining,
    isOvertime: state.isOvertime,
    overtimeRemaining: state.overtimeRemaining,
    cashMultiplier: state.cashMultiplier,
    timeStop: state.timeStop ? { ...state.timeStop } : null,
    status: state.status,
    winner: state.winner,
    myHp: state.towers[0].hp,
    myMaxHp: state.towers[0].maxHp,
    enemyHp: state.towers[1].hp,
    enemyMaxHp: state.towers[1].maxHp,
    ultimates,
    myStats: player.stats,
    enemyStats: state.players[1].stats,
    pveState: state.pveState ?? null,
  };
}
