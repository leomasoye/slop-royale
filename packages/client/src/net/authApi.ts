import type { AuthMeResponse, PlayerProfile } from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';

export class AuthApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 7000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(`${resolveApiBase()}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const serverErr =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof (payload as { error?: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : `Erreur serveur (${res.status}).`;
      throw new AuthApiError(serverErr, res.status, false);
    }

    return payload as T;
  } catch (err) {
    if (err instanceof AuthApiError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AuthApiError('Le serveur met trop de temps à répondre.', 0, true);
    }
    throw new AuthApiError(
      'Impossible de contacter le serveur pour le moment.',
      0,
      true
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>('/api/auth/me', { method: 'GET' });
}

export async function createGuestSession(input?: {
  decks?: string[][];
  activeDeckIndex?: number;
}): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/auth/guest', {
    method: 'POST',
    body: JSON.stringify(input ?? {}),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}

export async function bindGuestAccountApi(input: {
  username: string;
  password: string;
  email?: string;
  displayName?: string;
}): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/auth/bind', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}

export async function registerAccountApi(input: {
  username: string;
  password: string;
  email?: string;
  displayName?: string;
  decks?: string[][];
  activeDeckIndex?: number;
}): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}

export async function loginAccountApi(input: {
  identifier: string;
  password: string;
}): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}

export async function logoutAccountApi(): Promise<void> {
  await requestJson<AuthMeResponse>('/api/auth/logout', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function patchProfileApi(patch: {
  displayName?: string;
  avatarId?: string;
}): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}

export async function saveProfileDecksApi(
  decks: string[][],
  activeIndex: number
): Promise<PlayerProfile> {
  const res = await requestJson<AuthMeResponse>('/api/profile/decks', {
    method: 'PUT',
    body: JSON.stringify({ decks, activeIndex }),
  });
  if (!res.profile) {
    throw new AuthApiError('Réponse profil invalide.', 500, false);
  }
  return res.profile;
}
