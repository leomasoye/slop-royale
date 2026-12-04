import { generateRoomCode, type ArenaId, type RoomMode } from '@slop-royale/shared';

export interface Env {
  ASSETS: Fetcher;
  GAME_ROOM: DurableObjectNamespace;
  MATCHMAKER: DurableObjectNamespace;
  DB: D1Database;
  ALLOWED_ORIGINS?: string;
}

export async function allocateRoomCode(
  env: Env,
  mode: RoomMode,
  arenaId?: ArenaId
): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const code = generateRoomCode(6);
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
    const res = await stub.fetch('https://do/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, mode, arenaId }),
    });
    if (res.ok) {
      return code;
    }
  }
  throw new Error('Impossible de créer un nouveau salon pour le moment.');
}
