import {
  DECK_SIZE,
  MATCH_DURATION_SEC,
  resolveVersusArenaId,
  type RoomInfoResponse,
} from '@slop-royale/shared';
import { getSessionTokenFromRequest } from './auth/cookies.js';
import { handleAuthOrProfileRequest } from './auth/routes.js';
import { resolveSession } from './auth/service.js';
import { allocateRoomCode, type Env } from './env.js';
import { handleProgressionRequest } from './progression/routes.js';
import { handlePveRequest } from './pve/routes.js';
import { handleQuestsRequest } from './quests/routes.js';
import { handleRankedRequest } from './ranked/routes.js';
import { handleShopRequest } from './shop/routes.js';
import {
  applySecurityHeaders,
  checkHttpRateLimit,
  getClientIp,
  isAllowedOrigin,
  isSecureRequest,
  isValidMutationOrigin,
  withCorsHeaders,
} from './security.js';

export { GameRoomDO } from './GameRoomDO.js';
export { MatchmakerDO } from './MatchmakerDO.js';

const INTERNAL_USER_ID_HEADER = 'X-Slop-User-Id';

function apiHeaders(request: Request, env: Env, isHttps: boolean): Headers {
  const headers = withCorsHeaders(request, env);
  applySecurityHeaders(headers, isHttps);
  return headers;
}

async function forwardWebSocketWithIdentity(
  request: Request,
  env: Env,
  stub: DurableObjectStub
): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete(INTERNAL_USER_ID_HEADER);

  try {
    const token = getSessionTokenFromRequest(request);
    if (token) {
      const session = await resolveSession(env.DB, token);
      if (session) {
        headers.set(INTERNAL_USER_ID_HEADER, session.userId);
      }
    }
  } catch {
    // Do not block WebSocket gameplay if D1 is temporarily unavailable
  }

  return stub.fetch(new Request(request, { headers }));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isHttps = isSecureRequest(request);

    if (request.method === 'OPTIONS') {
      if (request.headers.get('Origin') && !isAllowedOrigin(request, env, false)) {
        return new Response('Forbidden origin', { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: withCorsHeaders(request, env),
      });
    }

    const authResponse = await handleAuthOrProfileRequest(request, env);
    if (authResponse) {
      return authResponse;
    }

    const progressionResponse = await handleProgressionRequest(request, env);
    if (progressionResponse) {
      return progressionResponse;
    }

    const rankedResponse = await handleRankedRequest(request, env);
    if (rankedResponse) {
      return rankedResponse;
    }

    const pveResponse = await handlePveRequest(request, env);
    if (pveResponse) {
      return pveResponse;
    }

    const questsResponse = await handleQuestsRequest(request, env);
    if (questsResponse) {
      return questsResponse;
    }

    const shopResponse = await handleShopRequest(request, env);
    if (shopResponse) {
      return shopResponse;
    }

    if (url.pathname === '/health') {
      let queueSize = 0;
      let quickQueueSize = 0;
      let rankedQueueSize = 0;
      try {
        const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
        const res = await mm.fetch('https://do/stats');
        if (res.ok) {
          const data = (await res.json()) as {
            queueSize?: number;
            quickQueueSize?: number;
            rankedQueueSize?: number;
          };
          queueSize = typeof data.queueSize === 'number' ? data.queueSize : 0;
          quickQueueSize =
            typeof data.quickQueueSize === 'number' ? data.quickQueueSize : 0;
          rankedQueueSize =
            typeof data.rankedQueueSize === 'number' ? data.rankedQueueSize : 0;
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
          quickQueueSize,
          rankedQueueSize,
        },
        { headers: apiHeaders(request, env, isHttps) }
      );
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      if (!isValidMutationOrigin(request, env)) {
        return Response.json(
          { error: 'Origine non autorisée.' },
          { status: 403, headers: apiHeaders(request, env, isHttps) }
        );
      }

      const ip = getClientIp(request);
      if (!checkHttpRateLimit(`create:${ip}`, 12, 60_000)) {
        const headers = apiHeaders(request, env, isHttps);
        headers.set('Retry-After', '60');
        return Response.json(
          { error: 'Trop de créations de salons. Réessaie dans une minute.' },
          { status: 429, headers }
        );
      }

      try {
        let requestedArenaId: unknown;
        const contentType = request.headers.get('Content-Type') ?? '';
        if (contentType.includes('application/json')) {
          try {
            const body = (await request.json()) as { arenaId?: unknown } | null;
            if (body && typeof body === 'object') {
              requestedArenaId = body.arenaId;
            }
          } catch {
            // Optional JSON body
          }
        }
        const arenaId = resolveVersusArenaId(requestedArenaId);
        const code = await allocateRoomCode(env, 'private', arenaId);
        return Response.json(
          { code, arenaId },
          { status: 201, headers: apiHeaders(request, env, isHttps) }
        );
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : 'Erreur création salon.' },
          { status: 503, headers: apiHeaders(request, env, isHttps) }
        );
      }
    }

    if (request.method === 'GET' && url.pathname.startsWith('/api/rooms/')) {
      const ip = getClientIp(request);
      if (!checkHttpRateLimit(`lookup:${ip}`, 40, 60_000)) {
        const headers = apiHeaders(request, env, isHttps);
        headers.set('Retry-After', '60');
        return Response.json(
          { error: 'Trop de requêtes. Réessaie dans une minute.' },
          { status: 429, headers }
        );
      }

      const rawCode = url.pathname.slice('/api/rooms/'.length);
      const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (code.length < 4 || code.length > 8) {
        const empty: RoomInfoResponse = {
          exists: false,
          code,
          playerCount: 0,
          joinable: false,
        };
        return Response.json(empty, { headers: apiHeaders(request, env, isHttps) });
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      const res = await stub.fetch(`https://do/info?code=${encodeURIComponent(code)}`);
      const info = (await res.json()) as RoomInfoResponse;
      return Response.json(info, { headers: apiHeaders(request, env, isHttps) });
    }

    if (url.pathname.startsWith('/ws/room/')) {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      if (!isAllowedOrigin(request, env, true)) {
        return new Response('Forbidden origin', { status: 403 });
      }
      const rawCode = url.pathname.slice('/ws/room/'.length);
      const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (code.length < 4 || code.length > 8) {
        return new Response('Invalid room code', { status: 400 });
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      return forwardWebSocketWithIdentity(request, env, stub);
    }

    if (url.pathname === '/ws/matchmaking') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      if (!isAllowedOrigin(request, env, true)) {
        return new Response('Forbidden origin', { status: 403 });
      }
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      return forwardWebSocketWithIdentity(request, env, stub);
    }

    const assetRes = await env.ASSETS.fetch(request);
    const secured = new Response(assetRes.body, assetRes);
    applySecurityHeaders(secured.headers, isHttps);
    return secured;
  },
} satisfies ExportedHandler<Env>;
