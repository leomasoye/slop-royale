import { DECK_SIZE, MATCH_DURATION_SEC, type RoomInfoResponse } from '@slop-royale/shared';
import { allocateRoomCode, type Env } from './env.js';

export { GameRoomDO } from './GameRoomDO.js';
export { MatchmakerDO } from './MatchmakerDO.js';

function withCors(headers: HeadersInit = {}): Headers {
  const out = new Headers(headers);
  out.set('Access-Control-Allow-Origin', '*');
  return out;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    if (url.pathname === '/health') {
      let queueSize = 0;
      try {
        const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
        const res = await mm.fetch('https://do/stats');
        if (res.ok) {
          const data = (await res.json()) as { queueSize?: number };
          queueSize = typeof data.queueSize === 'number' ? data.queueSize : 0;
        }
      } catch {
        queueSize = 0;
      }

      return Response.json(
        {
          ok: true,
          game: 'slop-royale',
          runtime: 'cloudflare',
          deckSize: DECK_SIZE,
          matchDurationSec: MATCH_DURATION_SEC,
          queueSize,
        },
        { headers: withCors() }
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      try {
        const code = await allocateRoomCode(env, 'private');
        return Response.json({ code }, { status: 201, headers: withCors() });
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : 'Erreur création salon.' },
          { status: 503, headers: withCors() }
        );
      }
    }

    if (request.method === 'GET' && url.pathname.startsWith('/api/rooms/')) {
      const rawCode = url.pathname.slice('/api/rooms/'.length);
      const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (code.length < 4) {
        const empty: RoomInfoResponse = {
          exists: false,
          code,
          playerCount: 0,
          joinable: false,
        };
        return Response.json(empty, { headers: withCors() });
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      const res = await stub.fetch(`https://do/info?code=${encodeURIComponent(code)}`);
      const info = (await res.json()) as RoomInfoResponse;
      return Response.json(info, { headers: withCors() });
    }

    if (url.pathname.startsWith('/ws/room/')) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const rawCode = url.pathname.slice('/ws/room/'.length);
      const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (code.length < 4) {
        return new Response('Invalid room code', { status: 400 });
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      return stub.fetch(request);
    }

    if (url.pathname === '/ws/matchmaking') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
