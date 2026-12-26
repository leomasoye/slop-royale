import type {
  CardUpgradeResponse,
  ChestOpenOptions,
  ChestOpenResponse,
  ChestOpenReward,
  ProgressionSnapshotResponse,
} from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';
import { AuthApiError } from './authApi';

async function requestProgressionJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 8000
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

export async function fetchProgressionApi(): Promise<ProgressionSnapshotResponse> {
  return requestProgressionJson<ProgressionSnapshotResponse>('/api/progression', {
    method: 'GET',
  });
}

export async function previewDailyChestApi(
  options?: ChestOpenOptions
): Promise<{ reward: ChestOpenReward }> {
  return requestProgressionJson<{ reward: ChestOpenReward }>('/api/chests/daily/preview', {
    method: 'POST',
    body: JSON.stringify(options ?? {}),
  });
}

export async function claimDailyChestApi(
  options?: ChestOpenOptions
): Promise<ChestOpenResponse> {
  return requestProgressionJson<ChestOpenResponse>('/api/chests/daily/claim', {
    method: 'POST',
    body: JSON.stringify(options ?? {}),
  });
}

export async function previewChestApi(
  chestId: string,
  options?: ChestOpenOptions
): Promise<{ reward: ChestOpenReward }> {
  return requestProgressionJson<{ reward: ChestOpenReward }>(
    `/api/chests/${encodeURIComponent(chestId)}/preview`,
    {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }
  );
}

export async function openChestApi(
  chestId: string,
  options?: ChestOpenOptions
): Promise<ChestOpenResponse> {
  return requestProgressionJson<ChestOpenResponse>(
    `/api/chests/${encodeURIComponent(chestId)}/open`,
    {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }
  );
}

export async function upgradeCardApi(cardId: string): Promise<CardUpgradeResponse> {
  return requestProgressionJson<CardUpgradeResponse>(
    `/api/cards/${encodeURIComponent(cardId)}/upgrade`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}
