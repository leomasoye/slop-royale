import type { AuthMeResponse } from '@slop-royale/shared';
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
  buildClearSessionCookie,
  buildSessionCookie,
  getSessionTokenFromRequest,
} from './cookies.js';
import {
  bindGuestAccount,
  createGuestAccount,
  deleteSession,
  loadUserProfile,
  loginWithPassword,
  registerAccount,
  resolveSession,
  updatePlayerDecks,
  updateProfile,
} from './service.js';

const MAX_JSON_BODY_BYTES = 8192;

function authHeaders(
  request: Request,
  env: Env,
  isHttps: boolean,
  extraSetCookie?: string
): Headers {
  const headers = withCorsHeaders(request, env);
  applySecurityHeaders(headers, isHttps);
  headers.set('Cache-Control', 'no-store, private');
  if (extraSetCookie) {
    headers.set('Set-Cookie', extraSetCookie);
  }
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
  const headers = authHeaders(request, env, isHttps);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return Response.json({ error }, { status, headers });
}

type JsonReadResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string };

async function readJsonBody(request: Request): Promise<JsonReadResult> {
  let text = '';
  try {
    text = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Corps de requête illisible.' };
  }

  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Corps de requête trop volumineux.' };
  }

  if (!text.trim()) {
    return { ok: true, data: {} };
  }

  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Objet JSON attendu.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'JSON invalide.' };
  }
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
      'Trop de tentatives. Réessaie dans une minute.',
      { 'Retry-After': '60' }
    );
  }
  return null;
}

/**
 * Handles `/api/auth/*` and `/api/profile*` routes, or returns `null` if unmatched.
 */
export async function handleAuthOrProfileRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith('/api/auth/') && path !== '/api/profile' && path !== '/api/profile/decks') {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routeAuthOrProfileRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[auth/profile]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service de profils temporairement indisponible.'
    );
  }
}

async function routeAuthOrProfileRequest(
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

  if (method === 'GET' && path === '/api/auth/me') {
    const token = getSessionTokenFromRequest(request);
    const session = await resolveSession(env.DB, token);
    if (!session) {
      const payload: AuthMeResponse = { authenticated: false };
      return Response.json(payload, { headers: authHeaders(request, env, isHttps) });
    }
    const profile = await loadUserProfile(env.DB, session.userId);
    if (!profile) {
      const payload: AuthMeResponse = { authenticated: false };
      return Response.json(payload, {
        headers: authHeaders(request, env, isHttps, buildClearSessionCookie(isHttps)),
      });
    }
    const payload: AuthMeResponse = { authenticated: true, profile };
    return Response.json(payload, { headers: authHeaders(request, env, isHttps) });
  }

  if (method === 'POST' && path === '/api/auth/guest') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `auth:guest:${ip}`, 10);
    if (limited) return limited;

    const existingToken = getSessionTokenFromRequest(request);
    const existingSession = await resolveSession(env.DB, existingToken);
    if (existingSession) {
      const existingProfile = await loadUserProfile(env.DB, existingSession.userId);
      if (existingProfile) {
        return Response.json(
          { authenticated: true, profile: existingProfile } satisfies AuthMeResponse,
          { headers: authHeaders(request, env, isHttps) }
        );
      }
    }

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const { profile, token } = await createGuestAccount(env.DB, {
      displayName: bodyRes.data.displayName,
      avatarId: bodyRes.data.avatarId,
      decks: bodyRes.data.decks,
      activeDeckIndex: bodyRes.data.activeDeckIndex,
    });

    return Response.json(
      { authenticated: true, profile } satisfies AuthMeResponse,
      {
        status: 201,
        headers: authHeaders(
          request,
          env,
          isHttps,
          buildSessionCookie(token, isHttps)
        ),
      }
    );
  }

  if (method === 'POST' && path === '/api/auth/bind') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `auth:bind:${ip}`, 8);
    if (limited) return limited;

    const rawToken = getSessionTokenFromRequest(request);
    const session = await resolveSession(env.DB, rawToken);
    if (!session) {
      return jsonError(request, env, isHttps, 401, 'Session expirée ou manquante.');
    }

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const res = await bindGuestAccount(
      env.DB,
      session.userId,
      {
        username: bodyRes.data.username,
        password: bodyRes.data.password,
        email: bodyRes.data.email,
        displayName: bodyRes.data.displayName,
      },
      session.tokenHash
    );
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { authenticated: true, profile: res.value.profile } satisfies AuthMeResponse,
      {
        headers: authHeaders(
          request,
          env,
          isHttps,
          buildSessionCookie(res.value.token, isHttps)
        ),
      }
    );
  }

  if (method === 'POST' && path === '/api/auth/register') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `auth:register:${ip}`, 8);
    if (limited) return limited;

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const rawToken = getSessionTokenFromRequest(request);
    const session = await resolveSession(env.DB, rawToken);
    if (session) {
      const current = await loadUserProfile(env.DB, session.userId);
      if (current?.isGuest) {
        const bound = await bindGuestAccount(
          env.DB,
          session.userId,
          {
            username: bodyRes.data.username,
            password: bodyRes.data.password,
            email: bodyRes.data.email,
            displayName: bodyRes.data.displayName,
          },
          session.tokenHash
        );
        if (!bound.ok) {
          return jsonError(request, env, isHttps, bound.status, bound.error);
        }
        return Response.json(
          { authenticated: true, profile: bound.value.profile } satisfies AuthMeResponse,
          {
            headers: authHeaders(
              request,
              env,
              isHttps,
              buildSessionCookie(bound.value.token, isHttps)
            ),
          }
        );
      }
    }

    const res = await registerAccount(env.DB, {
      username: bodyRes.data.username,
      password: bodyRes.data.password,
      email: bodyRes.data.email,
      displayName: bodyRes.data.displayName,
      avatarId: bodyRes.data.avatarId,
      decks: bodyRes.data.decks,
      activeDeckIndex: bodyRes.data.activeDeckIndex,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { authenticated: true, profile: res.value.profile } satisfies AuthMeResponse,
      {
        status: 201,
        headers: authHeaders(
          request,
          env,
          isHttps,
          buildSessionCookie(res.value.token, isHttps)
        ),
      }
    );
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `auth:login:${ip}`, 10);
    if (limited) return limited;

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const res = await loginWithPassword(
      env.DB,
      bodyRes.data.identifier ?? bodyRes.data.username,
      bodyRes.data.password
    );
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { authenticated: true, profile: res.value.profile } satisfies AuthMeResponse,
      {
        headers: authHeaders(
          request,
          env,
          isHttps,
          buildSessionCookie(res.value.token, isHttps)
        ),
      }
    );
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const rawToken = getSessionTokenFromRequest(request);
    await deleteSession(env.DB, rawToken);
    return Response.json(
      { authenticated: false } satisfies AuthMeResponse,
      {
        headers: authHeaders(
          request,
          env,
          isHttps,
          buildClearSessionCookie(isHttps)
        ),
      }
    );
  }

  if (method === 'PATCH' && path === '/api/profile') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `profile:patch:${ip}`, 20);
    if (limited) return limited;

    const rawToken = getSessionTokenFromRequest(request);
    const session = await resolveSession(env.DB, rawToken);
    if (!session) {
      return jsonError(request, env, isHttps, 401, 'Authentification requise.');
    }

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const res = await updateProfile(env.DB, session.userId, {
      displayName: bodyRes.data.displayName,
      avatarId: bodyRes.data.avatarId,
    });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { authenticated: true, profile: res.value } satisfies AuthMeResponse,
      { headers: authHeaders(request, env, isHttps) }
    );
  }

  if (method === 'PUT' && path === '/api/profile/decks') {
    const ip = getClientIp(request);
    const limited = enforceRateLimit(request, env, isHttps, `profile:decks:${ip}`, 30);
    if (limited) return limited;

    const rawToken = getSessionTokenFromRequest(request);
    const session = await resolveSession(env.DB, rawToken);
    if (!session) {
      return jsonError(request, env, isHttps, 401, 'Authentification requise.');
    }

    const bodyRes = await readJsonBody(request);
    if (!bodyRes.ok) {
      return jsonError(request, env, isHttps, bodyRes.status, bodyRes.error);
    }

    const res = await updatePlayerDecks(
      env.DB,
      session.userId,
      bodyRes.data.decks,
      bodyRes.data.activeIndex
    );
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    return Response.json(
      { authenticated: true, profile: res.value } satisfies AuthMeResponse,
      { headers: authHeaders(request, env, isHttps) }
    );
  }

  return jsonError(request, env, isHttps, 405, 'Méthode non autorisée.');
}
