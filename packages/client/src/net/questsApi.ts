import type {
  QuestClaimResponse,
  QuestsResponse,
  SoloQuestReportPayload,
} from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';
import { AuthApiError } from './authApi';

async function requestQuestsJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 8000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${resolveApiBase()}${path}`, {
      ...init,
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

export async function fetchQuestsApi(): Promise<QuestsResponse> {
  return requestQuestsJson<QuestsResponse>('/api/quests', { method: 'GET' });
}

export async function claimQuestApi(questId: string): Promise<QuestClaimResponse> {
  return requestQuestsJson<QuestClaimResponse>(
    `/api/quests/${encodeURIComponent(questId)}/claim`,
    { method: 'POST' }
  );
}

export async function reportSoloQuestApi(
  payload: SoloQuestReportPayload
): Promise<QuestsResponse> {
  return requestQuestsJson<QuestsResponse>('/api/quests/solo-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
