import { getSessionTokenFromRequest } from '../auth/cookies.js';
import { resolveSession } from '../auth/service.js';
import type { Env } from '../env.js';
import {
  applySecurityHeaders,
  checkHttpRateLimit,
  getClientIp,
  isSecureRequest,
  withCorsHeaders,
} from '../security.js';
import { getLeaderboard, getMatchHistory } from './service.js';

function rankedHeaders(request: Request, env: Env, isHttps: boolean): Headers {
  const headers = withCorsHeaders(request, env);
  applySecurityHeaders(headers, isHttps);
  headers.set('Cache-Control', 'no-store, private');
  return headers;
}

function jsonError(
  request: Request,
  env: Env,
  isHttps: boolean,
  status: number,
  error: string,
  extraHeaders?: Record<string, string>
): Response {
  const headers = rankedHeaders(request, env, isHttps);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return Response.json({ error }, { status, headers });
}

function enforceRateLimit(
  request: Request,
  env: Env,
  isHttps: boolean,
  bucketKey: string,
  maxRequests: number
): Response | null {
  if (!checkHttpRateLimit(bucketKey, maxRequests, 60_000)) {
    return jsonError(
      request,
      env,
      isHttps,
      429,
      'Trop de requêtes. Réessaie dans une minute.',
      { 'Retry-After': '60' }
    );
  }
  return null;
}

/**
 * Handles `/api/leaderboard` and `/api/matches/history` routes,
 * or returns `null` if unmatched.
 */
export async function handleRankedRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isRankedPath =
    path === '/api/leaderboard' || path === '/api/matches/history';

  if (!isRankedPath) {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routeRankedRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[ranked]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service de classement temporairement indisponible.'
    );
  }
}

async function routeRankedRequest(
  request: Request,
  env: Env,
  path: string,
  isHttps: boolean
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
  }

  const ip = getClientIp(request);
  const rawToken = getSessionTokenFromRequest(request);
  const session = rawToken ? await resolveSession(env.DB, rawToken) : null;

  if (path === '/api/leaderboard') {
    const limited = enforceRateLimit(request, env, isHttps, `ranked:lb:${ip}`, 40);
    if (limited) return limited;

    const payload = await getLeaderboard(env.DB, session?.userId ?? null, 100);
    return Response.json(payload, { headers: rankedHeaders(request, env, isHttps) });
  }

  if (path === '/api/matches/history') {
    const limited = enforceRateLimit(
      request,
      env,
      isHttps,
      `ranked:history:${ip}`,
      40
    );
    if (limited) return limited;

    if (!session) {
      return jsonError(request, env, isHttps, 401, 'Authentification requise.');
    }

    const payload = await getMatchHistory(env.DB, session.userId, 20);
    return Response.json(payload, { headers: rankedHeaders(request, env, isHttps) });
  }

  return jsonError(request, env, isHttps, 404, 'Route introuvable.');
}
