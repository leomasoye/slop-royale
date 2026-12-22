import { describe, expect, it, vi } from 'vitest';
import {
  GameRoomCore,
  LEAGUES,
  calculateRankedTrophyDeltas,
  canPairRankedPlayers,
  capCardLevels,
  capPlayerLevel,
  getLeagueForTrophies,
  getNextLeague,
  getRankedLevelCapForMatch,
  getRankedSearchWindow,
  getTowerMaxHpForPlayerLevel,
  selectRankedArenaForTrophies,
  type GameState,
  type RoomSocket,
  type ServerMessage,
} from '../src/index.js';

function createMockSocket(): RoomSocket & { messages: ServerMessage[] } {
  const messages: ServerMessage[] = [];
  return {
    messages,
    isOpen: true,
    send(data: string) {
      messages.push(JSON.parse(data) as ServerMessage);
    },
    close() {
      // noop
    },
  };
}

describe('ranked progression & matchmaking', () => {
  it('resolves leagues and next league progression accurately', () => {
    expect(LEAGUES).toHaveLength(6);
    expect(getLeagueForTrophies(-10).id).toBe('wooden');
    expect(getLeagueForTrophies(0).id).toBe('wooden');
    expect(getLeagueForTrophies(299).id).toBe('wooden');
    expect(getLeagueForTrophies(300).id).toBe('bronze');
    expect(getLeagueForTrophies(600).id).toBe('iron');
    expect(getLeagueForTrophies(1000).id).toBe('royal_gold');
    expect(getLeagueForTrophies(1500).id).toBe('obsidian');
    expect(getLeagueForTrophies(2100).id).toBe('transcendent');
    expect(getLeagueForTrophies(5000).id).toBe('transcendent');

    expect(getNextLeague('wooden')?.id).toBe('bronze');
    expect(getNextLeague('transcendent')).toBeNull();
  });

  it('computes league level caps and clamps card/player levels', () => {
    const woodenCap = getRankedLevelCapForMatch(120, 200);
    expect(woodenCap.league.id).toBe('wooden');
    expect(woodenCap.cardLevelCap).toBe(3);
    expect(woodenCap.playerLevelCap).toBe(4);

    const goldCap = getRankedLevelCapForMatch(1050, 1150);
    expect(goldCap.league.id).toBe('royal_gold');
    expect(goldCap.cardLevelCap).toBe(7);
    expect(goldCap.playerLevelCap).toBe(11);

    expect(capCardLevels({ tagi: 9, leoy: 2, aleix: 10 }, 3)).toEqual({
      tagi: 3,
      leoy: 2,
      aleix: 3,
    });
    expect(capPlayerLevel(12, 4)).toBe(4);
    expect(capPlayerLevel(2, 4)).toBe(2);
  });

  it('computes Elo/trophy deltas with defeat consolation gain and draws', () => {
    // Equal ratings: +24 for winner, +5 for loser
    const eq = calculateRankedTrophyDeltas(1000, 1000, 0);
    expect(eq.p0Delta).toBe(24);
    expect(eq.p1Delta).toBe(5);
    expect(eq.p0NewTrophies).toBe(1024);
    expect(eq.p1NewTrophies).toBe(1005);

    // Even at 0 or low trophies, defeat still grants small trophy gain (4..8)
    const low = calculateRankedTrophyDeltas(150, 150, 0);
    expect(low.p0Delta).toBe(24);
    expect(low.p1Delta).toBe(5);

    const zeroStart = calculateRankedTrophyDeltas(100, 0, 0);
    expect(zeroStart.p1Delta).toBeGreaterThanOrEqual(4);
    expect(zeroStart.p1Delta).toBeLessThanOrEqual(8);
    expect(zeroStart.p1NewTrophies).toBe(zeroStart.p1Delta);

    // Upset grants more than beating a weaker opponent
    const upset = calculateRankedTrophyDeltas(800, 1100, 0);
    const favorite = calculateRankedTrophyDeltas(1100, 800, 0);
    expect(upset.p0Delta).toBeGreaterThan(favorite.p0Delta);

    // Draw with close ratings yields 0
    const closeDraw = calculateRankedTrophyDeltas(1000, 1020, 'draw');
    expect(closeDraw.p0Delta).toBe(0);
    expect(closeDraw.p1Delta).toBe(0);
  });

  it('selects ranked arena by average trophies', () => {
    expect(selectRankedArenaForTrophies(0, 200)).toBe('royal_courtyard');
    expect(selectRankedArenaForTrophies(399, 400)).toBe('volcano_caldera');
    expect(selectRankedArenaForTrophies(800, 900)).toBe('frost_citadel');
    expect(selectRankedArenaForTrophies(1200, 1800)).toBe('arcane_spire');
  });

  it('enforces widening search windows, self-match prevention, and rematch cooldown', () => {
    expect(getRankedSearchWindow(0)).toBe(100);
    expect(getRankedSearchWindow(9.9)).toBe(100);
    expect(getRankedSearchWindow(10)).toBe(250);
    expect(getRankedSearchWindow(24.9)).toBe(250);
    expect(getRankedSearchWindow(25)).toBe(500);
    expect(getRankedSearchWindow(39.9)).toBe(500);
    expect(getRankedSearchWindow(40)).toBe(Infinity);

    const now = 1_000_000;
    // Same user cannot pair
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 500, joinedAt: now },
        { userId: 'u1', trophies: 500, joinedAt: now },
        now
      )
    ).toBe(false);

    // 180 diff blocked at 5s, allowed at 12s
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 500, joinedAt: now - 5_000 },
        { userId: 'u2', trophies: 680, joinedAt: now - 5_000 },
        now
      )
    ).toBe(false);
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 500, joinedAt: now - 12_000 },
        { userId: 'u2', trophies: 680, joinedAt: now - 5_000 },
        now
      )
    ).toBe(true);

    // Recent opponent blocked under 30s, allowed after 30s
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 500, joinedAt: now - 15_000, lastOpponentId: 'u2' },
        { userId: 'u2', trophies: 510, joinedAt: now - 15_000 },
        now
      )
    ).toBe(false);
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 500, joinedAt: now - 31_000, lastOpponentId: 'u2' },
        { userId: 'u2', trophies: 510, joinedAt: now - 31_000 },
        now
      )
    ).toBe(true);

    // Wide trophy gap (> 500) blocked under 40s, allowed at 40s+
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 100, joinedAt: now - 30_000 },
        { userId: 'u2', trophies: 1100, joinedAt: now - 30_000 },
        now
      )
    ).toBe(false);
    expect(
      canPairRankedPlayers(
        { userId: 'u1', trophies: 100, joinedAt: now - 40_000 },
        { userId: 'u2', trophies: 1100, joinedAt: now - 5_000 },
        now
      )
    ).toBe(true);
  });

  it('times out a matchmaking room after 15s when the second player fails to join', () => {
    vi.useFakeTimers();
    try {
      const closed: Array<{ code?: number; reason?: string }> = [];
      const room = new GameRoomCore('MMTO01', 'ranked');
      const s0 = createMockSocket();
      s0.close = (code?: number, reason?: string) => {
        closed.push({ code, reason });
      };

      room.join(s0, ['tagi', 'leoy', 'aleix', 'viktor'], undefined, true, 'user-0');
      expect(room.getPlayerCount()).toBe(1);

      vi.advanceTimersByTime(14_999);
      expect(closed).toHaveLength(0);
      expect(room.getPlayerCount()).toBe(1);

      vi.advanceTimersByTime(1);
      expect(closed).toHaveLength(1);
      expect(closed[0]?.code).toBe(4003);
      expect(room.getPlayerCount()).toBe(0);
      expect(s0.messages.some((m) => m.type === 'ERROR')).toBe(true);

      // Should NOT time out when the second player joins in time
      const closed2: Array<{ code?: number; reason?: string }> = [];
      const room2 = new GameRoomCore('MMTO02', 'ranked');
      const p0 = createMockSocket();
      p0.close = (code?: number, reason?: string) => {
        closed2.push({ code, reason });
      };
      const p1 = createMockSocket();
      room2.join(p0, ['tagi', 'leoy', 'aleix', 'viktor'], undefined, true, 'user-0');
      vi.advanceTimersByTime(5_000);
      room2.join(p1, ['tagi', 'leoy', 'aleix', 'viktor'], undefined, true, 'user-1');
      vi.advanceTimersByTime(20_000);
      expect(closed2).toHaveLength(0);

      room.dispose();
      room2.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('enforces ranked level caps and disables rematch voting in GameRoomCore', () => {
    let finishedCalled = 0;
    const room = new GameRoomCore(
      'RNKD01',
      'ranked',
      {
        onPhaseChange: (phase, _state, seq) => {
          if (phase === 'playing') {
            expect(seq).toBe(1);
          }
          if (phase === 'finished') {
            finishedCalled += 1;
          }
        },
      },
      Date.now(),
      {
        arenaId: 'volcano_caldera',
        cardLevelCap: 3,
        playerLevelCap: 4,
      }
    );

    const s0 = createMockSocket();
    const s1 = createMockSocket();
    room.join(s0, ['tagi', 'leoy', 'aleix', 'viktor'], undefined, true, 'user-0', {
      cardLevels: { tagi: 9, leoy: 2, aleix: 8, viktor: 1 },
      playerLevel: 12,
    });
    room.join(s1, ['tagi', 'leoy', 'aleix', 'viktor'], undefined, true, 'user-1', {
      cardLevels: { tagi: 5, leoy: 5, aleix: 5, viktor: 5 },
      playerLevel: 7,
    });

    // Trigger startMatch directly via private method for deterministic test without timers
    (room as unknown as { startMatch: () => void }).startMatch();
    expect(room.getMatchSeq()).toBe(1);

    const matchStart0 = s0.messages.find((m) => m.type === 'MATCH_START') as
      | { type: 'MATCH_START'; state: GameState }
      | undefined;
    expect(matchStart0).toBeDefined();
    expect(matchStart0!.state.normalizeLevels).toBe(false);
    expect(matchStart0!.state.arenaId).toBe('volcano_caldera');
    expect(matchStart0!.state.players[0].playerLevel).toBe(4);
    expect(matchStart0!.state.towers[0].maxHp).toBe(getTowerMaxHpForPlayerLevel(4));
    expect(matchStart0!.state.players[0].cardLevels.tagi).toBe(3);
    expect(matchStart0!.state.players[0].cardLevels.leoy).toBe(2);

    // Rematch vote is ignored in ranked
    room.handleDisconnect(1, s1, true);
    expect(finishedCalled).toBe(1);
    const statusBefore = s0.messages.filter((m) => m.type === 'ROOM_STATUS').length;
    room.handleRematchVote(0);
    const statusAfter = s0.messages.filter((m) => m.type === 'ROOM_STATUS').length;
    expect(statusAfter).toBe(statusBefore);

    room.dispose();
  });
});
