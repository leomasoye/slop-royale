import { generateRoomCode, type ArenaId, type RoomMode } from '@slop-royale/shared';

export interface Env {
  ASSETS: Fetcher;
  GAME_ROOM: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
  DB: D1Database;
  ALLOWED_ORIGINS?: string;
}

export interface AllocateRoomOptions {
  cardLevelCap?: number | null;
  playerLevelCap?: number | null;
  expectedUserIds?: string[];
  pveStageId?: string | null;
}

export async function allocateRoomCode(
  env: Env,
  mode: RoomMode,
  arenaId?: ArenaId,
  options?: AllocateRoomOptions
): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const code = generateRoomCode(6);
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
    const res = await stub.fetch('https://do/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        mode,
        arenaId,
        cardLevelCap: options?.cardLevelCap ?? null,
        playerLevelCap: options?.playerLevelCap ?? null,
        expectedUserIds: options?.expectedUserIds,
        pveStageId: options?.pveStageId ?? null,
      }),
    });
    if (res.ok) {
      return code;
    }
  }
  throw new Error('Impossible de créer un nouveau salon pour le moment.');
}
