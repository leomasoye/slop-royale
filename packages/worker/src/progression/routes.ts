import type {
  CardUpgradeResponse,
  ChestOpenOptions,
  ChestOpenResponse,
  ProgressionSnapshotResponse,
} from '@slop-royale/shared';
import { getSessionTokenFromRequest } from '../auth/cookies.js';
import { loadUserProfile, resolveSession } from '../auth/service.js';
import type { Env } from '../env.js';
import {
  applySecurityHeaders,
  checkHttpRateLimit,
  getClientIp,
  isSecureRequest,
  isValidMutationOrigin,
  withCorsHeaders,
} from '../security.js';
import {
  claimDailyWoodenChest,
  loadRecentOpenedChests,
  openPlayerChest,
  previewDailyWoodenChest,
  previewPlayerChest,
  upgradePlayerCard,
} from './service.js';

function progressionHeaders(request: Request, env: Env, isHttps: boolean): Headers {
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
  const headers = progressionHeaders(request, env, isHttps);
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

async function parseChestOpenOptions(
  request: Request
): Promise<{ ok: true; value: ChestOpenOptions } | { ok: false; error: string }> {
  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, error: 'Corps de requête invalide.' };
  }
  if (!rawText || rawText.trim().length === 0) {
    return { ok: true, value: {} };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'JSON invalide.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Options de coffre invalides.' };
  }

  const obj = parsed as Record<string, unknown>;
  const out: ChestOpenOptions = {};

  if (obj.useUpgradeKey !== undefined) {
    if (typeof obj.useUpgradeKey !== 'boolean') {
      return { ok: false, error: 'Paramètre useUpgradeKey invalide.' };
    }
    out.useUpgradeKey = obj.useUpgradeKey;
  }

  if (obj.chosenCardId !== undefined && obj.chosenCardId !== null) {
    if (typeof obj.chosenCardId !== 'string') {
      return { ok: false, error: 'Paramètre chosenCardId invalide.' };
    }
    const trimmed = obj.chosenCardId.trim();
    if (trimmed.length === 0 || trimmed.length > 40) {
      return { ok: false, error: 'Identifiant de champion invalide.' };
    }
    out.chosenCardId = trimmed;
  } else if (obj.chosenCardId === null) {
    out.chosenCardId = null;
  }

  return { ok: true, value: out };
}

/**
 * Handles `/api/progression`, `/api/chests/*`, and `/api/cards/*` routes,
 * or returns `null` if unmatched.
 */
export async function handleProgressionRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isProgressionPath =
    path === '/api/progression' ||
    path === '/api/chests/daily/claim' ||
    path.startsWith('/api/chests/') ||
    path.startsWith('/api/cards/');

  if (!isProgressionPath) {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routeProgressionRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[progression]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service de progression temporairement indisponible.'
    );
  }
}

async function routeProgressionRequest(
  request: Request,
  env: Env,
  path: string,
  isHttps: boolean
): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    if (!isValidMutationOrigin(request, env)) {
      return jsonError(request, env, isHttps, 403, 'Origine non autorisée.');
    }
  }

  const rawToken = getSessionTokenFromRequest(request);
  const session = await resolveSession(env.DB, rawToken);
  if (!session) {
    return jsonError(request, env, isHttps, 401, 'Authentification requise.');
  }

  const ip = getClientIp(request);

  if (method === 'GET' && path === '/api/progression') {
    const limited = enforceRateLimit(request, env, isHttps, `prog:get:${ip}`, 40);
    if (limited) return limited;

    const [profile, recentOpenedChests] = await Promise.all([
      loadUserProfile(env.DB, session.userId),
      loadRecentOpenedChests(env.DB, session.userId, 10),
    ]);
    if (!profile) {
      return jsonError(request, env, isHttps, 404, 'Profil introuvable.');
    }

    const payload: ProgressionSnapshotResponse = {
      profile,
      recentOpenedChests,
    };
    return Response.json(payload, { headers: progressionHeaders(request, env, isHttps) });
  }

  if (method === 'POST' && path === '/api/chests/daily/preview') {
    const limited = enforceRateLimit(request, env, isHttps, `prog:daily:${ip}`, 30);
    if (limited) return limited;

    const opts = await parseChestOpenOptions(request);
    if (!opts.ok) {
      return jsonError(request, env, isHttps, 400, opts.error);
    }

    const res = await previewDailyWoodenChest(env.DB, session.userId, {
      chestOptions: opts.value,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { reward: res.value.reward },
      { headers: progressionHeaders(request, env, isHttps) }
    );
  }

  if (method === 'POST' && path === '/api/chests/daily/claim') {
    const limited = enforceRateLimit(request, env, isHttps, `prog:daily:${ip}`, 15);
    if (limited) return limited;

    const opts = await parseChestOpenOptions(request);
    if (!opts.ok) {
      return jsonError(request, env, isHttps, 400, opts.error);
    }

    const res = await claimDailyWoodenChest(env.DB, session.userId, {
      chestOptions: opts.value,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const profile = await loadUserProfile(env.DB, session.userId);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: ChestOpenResponse = {
      profile,
      reward: res.value.reward,
    };
    return Response.json(payload, { headers: progressionHeaders(request, env, isHttps) });
  }

  const previewMatch = /^\/api\/chests\/([^/]+)\/preview$/.exec(path);
  if (method === 'POST' && previewMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `prog:open:${ip}`, 40);
    if (limited) return limited;

    const opts = await parseChestOpenOptions(request);
    if (!opts.ok) {
      return jsonError(request, env, isHttps, 400, opts.error);
    }

    const chestId = decodeURIComponent(previewMatch[1]!);
    const res = await previewPlayerChest(env.DB, session.userId, chestId, {
      chestOptions: opts.value,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { reward: res.value.reward },
      { headers: progressionHeaders(request, env, isHttps) }
    );
  }

  const openMatch = /^\/api\/chests\/([^/]+)\/open$/.exec(path);
  if (method === 'POST' && openMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `prog:open:${ip}`, 30);
    if (limited) return limited;

    const opts = await parseChestOpenOptions(request);
    if (!opts.ok) {
      return jsonError(request, env, isHttps, 400, opts.error);
    }

    const chestId = decodeURIComponent(openMatch[1]!);
    const res = await openPlayerChest(env.DB, session.userId, chestId, {
      chestOptions: opts.value,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const profile = await loadUserProfile(env.DB, session.userId);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: ChestOpenResponse = {
      profile,
      reward: res.value.reward,
    };
    return Response.json(payload, { headers: progressionHeaders(request, env, isHttps) });
  }

  const upgradeMatch = /^\/api\/cards\/([^/]+)\/upgrade$/.exec(path);
  if (method === 'POST' && upgradeMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `prog:upgrade:${ip}`, 30);
    if (limited) return limited;

    const cardId = decodeURIComponent(upgradeMatch[1]!);
    const res = await upgradePlayerCard(env.DB, session.userId, cardId);
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const profile = await loadUserProfile(env.DB, session.userId);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: CardUpgradeResponse = {
      profile,
      card: res.value.card,
      cost: res.value.cost,
      leveledUpPlayer: res.value.leveledUpPlayer,
      grantedMilestoneChests: res.value.grantedMilestoneChests,
    };
    return Response.json(payload, { headers: progressionHeaders(request, env, isHttps) });
  }

  return jsonError(request, env, isHttps, 405, 'Route ou méthode non autorisée.');
}
