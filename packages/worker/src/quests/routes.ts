import {
  CHARACTER_REGISTRY,
  type BotDifficulty,
  type MatchOutcome,
  type PlayerMatchStats,
  type UnitMatchStats,
} from '@slop-royale/shared';
import { getSessionTokenFromRequest } from '../auth/cookies.js';
import { resolveSession } from '../auth/service.js';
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
  claimQuestReward,
  getPlayerQuests,
  recordMatchQuestProgress,
} from './service.js';

const VALID_DIFFICULTIES = new Set<BotDifficulty>(['chill', 'normal', 'hard', 'god']);
const VALID_OUTCOMES = new Set<MatchOutcome>(['victory', 'defeat', 'draw']);

function clampNonNegInt(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

function sanitizeSoloMatchStats(raw: unknown): PlayerMatchStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const byUnit: Record<string, UnitMatchStats> = {};

  if (obj.byUnit && typeof obj.byUnit === 'object') {
    for (const [charId, unitRaw] of Object.entries(
      obj.byUnit as Record<string, unknown>
    )) {
      if (!CHARACTER_REGISTRY[charId] || !unitRaw || typeof unitRaw !== 'object') {
        continue;
      }
      const u = unitRaw as Record<string, unknown>;
      byUnit[charId] = {
        cardsPlayed: clampNonNegInt(u.cardsPlayed, 120),
        damageDealt: clampNonNegInt(u.damageDealt, 80_000),
        damageTanked: clampNonNegInt(u.damageTanked, 80_000),
        healingDone: clampNonNegInt(u.healingDone, 40_000),
        towerDamage: clampNonNegInt(u.towerDamage, 15_000),
        kills: clampNonNegInt(u.kills, 150),
        ultimatesUsed: clampNonNegInt(u.ultimatesUsed, 40),
      };
    }
  }

  return {
    cardsPlayed: clampNonNegInt(obj.cardsPlayed, 120),
    bronzeSpent: clampNonNegInt(obj.bronzeSpent, 500),
    totalDamageDealt: clampNonNegInt(obj.totalDamageDealt, 80_000),
    totalDamageTanked: clampNonNegInt(obj.totalDamageTanked, 80_000),
    totalHealingDone: clampNonNegInt(obj.totalHealingDone, 40_000),
    towerDamageDealt: clampNonNegInt(obj.towerDamageDealt, 15_000),
    unitsKilled: clampNonNegInt(obj.unitsKilled, 150),
    ultimatesUsed: clampNonNegInt(obj.ultimatesUsed, 40),
    byUnit,
  };
}

function questHeaders(request: Request, env: Env, isHttps: boolean): Headers {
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
  const headers = questHeaders(request, env, isHttps);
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

export async function handleQuestsRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (
    path !== '/api/quests' &&
    path !== '/api/quests/solo-report' &&
    !(path.startsWith('/api/quests/') && path.endsWith('/claim'))
  ) {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routeQuestsRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[quests]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service des quêtes temporairement indisponible.'
    );
  }
}

async function routeQuestsRequest(
  request: Request,
  env: Env,
  path: string,
  isHttps: boolean
): Promise<Response> {
  const method = request.method.toUpperCase();
  const ip = getClientIp(request);
  const rawToken = getSessionTokenFromRequest(request);
  const session = rawToken ? await resolveSession(env.DB, rawToken) : null;

  if (path === '/api/quests') {
    if (method !== 'GET' && method !== 'HEAD') {
      return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
    }
    const limited = enforceRateLimit(request, env, isHttps, `quests:list:${ip}`, 40);
    if (limited) return limited;

    const payload = await getPlayerQuests(env.DB, session?.userId ?? null);
    return Response.json(payload, { headers: questHeaders(request, env, isHttps) });
  }

  if (method !== 'POST') {
    return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
  }
  if (!isValidMutationOrigin(request, env)) {
    return jsonError(request, env, isHttps, 403, 'Origine non autorisée.');
  }

  if (!session) {
    return jsonError(
      request,
      env,
      isHttps,
      401,
      'Un profil actif est requis pour cette action.'
    );
  }

  if (path === '/api/quests/solo-report') {
    const limited = enforceRateLimit(request, env, isHttps, `quests:solo:${ip}`, 12);
    if (limited) return limited;

    let body: {
      difficulty?: unknown;
      outcome?: unknown;
      durationSec?: unknown;
      stats?: unknown;
    } | null = null;
    try {
      body = (await request.json()) as {
        difficulty?: unknown;
        outcome?: unknown;
        durationSec?: unknown;
        stats?: unknown;
      } | null;
    } catch {
      return jsonError(request, env, isHttps, 400, 'Corps JSON invalide.');
    }

    const difficulty =
      body && typeof body === 'object' && typeof body.difficulty === 'string'
        ? (body.difficulty.trim() as BotDifficulty)
        : null;
    const outcome =
      body && typeof body === 'object' && typeof body.outcome === 'string'
        ? (body.outcome.trim() as MatchOutcome)
        : null;
    const durationSec =
      body && typeof body === 'object' && typeof body.durationSec === 'number'
        ? body.durationSec
        : NaN;

    if (!difficulty || !VALID_DIFFICULTIES.has(difficulty)) {
      return jsonError(request, env, isHttps, 400, 'Difficulté invalide.');
    }
    if (!outcome || !VALID_OUTCOMES.has(outcome)) {
      return jsonError(request, env, isHttps, 400, 'Résultat invalide.');
    }
    if (!Number.isFinite(durationSec) || durationSec < 10 || durationSec > 1800) {
      return jsonError(request, env, isHttps, 400, 'Durée de match invalide.');
    }

    const stats =
      body && typeof body === 'object' ? sanitizeSoloMatchStats(body.stats) : null;

    await recordMatchQuestProgress(env.DB, {
      userId: session.userId,
      mode: 'solo',
      outcome,
      botDifficulty: difficulty,
      stats,
    });

    const updated = await getPlayerQuests(env.DB, session.userId);
    return Response.json(updated, { headers: questHeaders(request, env, isHttps) });
  }

  // POST /api/quests/:questId/claim
  const limited = enforceRateLimit(request, env, isHttps, `quests:claim:${ip}`, 30);
  if (limited) return limited;

  const questId = path
    .slice('/api/quests/'.length, -'/claim'.length)
    .replace(/[^a-zA-Z0-9_-]/g, '');

  if (!questId) {
    return jsonError(request, env, isHttps, 400, 'Identifiant de quête invalide.');
  }

  const result = await claimQuestReward(env.DB, session.userId, questId);
  if (!result.ok) {
    return jsonError(request, env, isHttps, result.status, result.error);
  }

  return Response.json(result.value, {
    headers: questHeaders(request, env, isHttps),
  });
}
