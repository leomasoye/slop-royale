import { getPveStageDef, type PveStartResponse } from '@slop-royale/shared';
import { getSessionTokenFromRequest } from '../auth/cookies.js';
import { resolveSession } from '../auth/service.js';
import { allocateRoomCode, type Env } from '../env.js';
import {
  applySecurityHeaders,
  checkHttpRateLimit,
  getClientIp,
  isSecureRequest,
  isValidMutationOrigin,
  withCorsHeaders,
} from '../security.js';
import {
  buyPveEnergyWithGold,
  canUserStartPveStage,
  consumePveEnergy,
  getPlayerPveStages,
  refundPveEnergy,
} from './service.js';

function pveHeaders(request: Request, env: Env, isHttps: boolean): Headers {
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
  const headers = pveHeaders(request, env, isHttps);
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

export async function handlePveRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (
    path !== '/api/pve/stages' &&
    path !== '/api/pve/start' &&
    path !== '/api/pve/energy/buy'
  ) {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routePveRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[pve]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service PvE temporairement indisponible.'
    );
  }
}

async function routePveRequest(
  request: Request,
  env: Env,
  path: string,
  isHttps: boolean
): Promise<Response> {
  const method = request.method.toUpperCase();
  const ip = getClientIp(request);
  const rawToken = getSessionTokenFromRequest(request);
  const session = rawToken ? await resolveSession(env.DB, rawToken) : null;

  if (path === '/api/pve/stages') {
    if (method !== 'GET' && method !== 'HEAD') {
      return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
    }
    const limited = enforceRateLimit(request, env, isHttps, `pve:stages:${ip}`, 40);
    if (limited) return limited;

    const payload = await getPlayerPveStages(env.DB, session?.userId ?? null);
    return Response.json(payload, { headers: pveHeaders(request, env, isHttps) });
  }

  if (path === '/api/pve/energy/buy') {
    if (method !== 'POST') {
      return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
    }
    if (!isValidMutationOrigin(request, env)) {
      return jsonError(request, env, isHttps, 403, 'Origine non autorisée.');
    }
    const limited = enforceRateLimit(request, env, isHttps, `pve:energy:${ip}`, 30);
    if (limited) return limited;

    if (!session) {
      return jsonError(
        request,
        env,
        isHttps,
        401,
        'Un profil actif est requis pour recharger l’énergie.'
      );
    }

    let body: { amount?: unknown; purchaseId?: unknown } | null = null;
    try {
      body = (await request.json()) as { amount?: unknown; purchaseId?: unknown } | null;
    } catch {
      return jsonError(request, env, isHttps, 400, 'Corps JSON invalide.');
    }

    const rawAmount =
      body && typeof body === 'object' && body.amount !== undefined ? body.amount : 1;
    const amount = typeof rawAmount === 'number' ? rawAmount : NaN;
    const purchaseId =
      body &&
      typeof body === 'object' &&
      typeof body.purchaseId === 'string' &&
      body.purchaseId.trim().length > 0 &&
      body.purchaseId.trim().length <= 64
        ? body.purchaseId.trim()
        : crypto.randomUUID();

    const result = await buyPveEnergyWithGold(
      env.DB,
      session.userId,
      amount,
      purchaseId
    );
    if (!result.ok) {
      return jsonError(request, env, isHttps, result.status, result.error);
    }
    return Response.json(result.data, {
      status: 200,
      headers: pveHeaders(request, env, isHttps),
    });
  }

  // POST /api/pve/start
  if (method !== 'POST') {
    return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
  }
  if (!isValidMutationOrigin(request, env)) {
    return jsonError(request, env, isHttps, 403, 'Origine non autorisée.');
  }
  const limited = enforceRateLimit(request, env, isHttps, `pve:start:${ip}`, 20);
  if (limited) return limited;

  if (!session) {
    return jsonError(
      request,
      env,
      isHttps,
      401,
      'Un profil actif est requis pour lancer un niveau Solo PvE.'
    );
  }

  let body: { stageId?: unknown } | null = null;
  try {
    body = (await request.json()) as { stageId?: unknown } | null;
  } catch {
    return jsonError(request, env, isHttps, 400, 'Corps JSON invalide.');
  }

  const stageId =
    body && typeof body === 'object' && typeof body.stageId === 'string'
      ? body.stageId.trim()
      : '';
  const stage = getPveStageDef(stageId);
  if (!stage) {
    return jsonError(request, env, isHttps, 400, 'Niveau PvE inconnu.');
  }

  const gate = await canUserStartPveStage(env.DB, session.userId, stage.id);
  if (!gate.ok) {
    return jsonError(request, env, isHttps, gate.status, gate.error);
  }

  const nowMs = Date.now();
  const energyRes = await consumePveEnergy(env.DB, session.userId, nowMs);
  if (!energyRes.ok) {
    const minsLeft = energyRes.state.nextRegenAt
      ? Math.max(1, Math.ceil((energyRes.state.nextRegenAt - nowMs) / 60_000))
      : 1;
    return Response.json(
      {
        error: `Énergie épuisée — prochaine recharge dans ${minsLeft} min.`,
        energy: energyRes.state,
      },
      { status: 429, headers: pveHeaders(request, env, isHttps) }
    );
  }

  let code: string;
  try {
    code = await allocateRoomCode(env, 'pve', stage.arenaId, {
      expectedUserIds: [session.userId],
      pveStageId: stage.id,
    });
  } catch (err) {
    await refundPveEnergy(env.DB, session.userId, Date.now()).catch(() => {});
    throw err;
  }

  const responsePayload: PveStartResponse = {
    code,
    stageId: stage.id,
    arenaId: stage.arenaId,
    energy: energyRes.state,
  };
  return Response.json(responsePayload, {
    status: 201,
    headers: pveHeaders(request, env, isHttps),
  });
}
