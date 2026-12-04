import type {
  LeaderboardResponse,
  MatchHistoryResponse,
} from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';
import { AuthApiError } from './authApi';

async function requestRankedJson<T>(
  path: string,
  timeoutMs = 8000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${resolveApiBase()}${path}`, {
      method: 'GET',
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

export async function fetchLeaderboardApi(): Promise<LeaderboardResponse> {
  return requestRankedJson<LeaderboardResponse>('/api/leaderboard');
}

export async function fetchMatchHistoryApi(): Promise<MatchHistoryResponse> {
  return requestRankedJson<MatchHistoryResponse>('/api/matches/history');
}
