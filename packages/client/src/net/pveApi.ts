import type {
  PveBuyEnergyResponse,
  PveStagesResponse,
  PveStartResponse,
} from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';
import { AuthApiError } from './authApi';

async function requestPveJson<T>(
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

export async function fetchPveStagesApi(): Promise<PveStagesResponse> {
  return requestPveJson<PveStagesResponse>('/api/pve/stages', { method: 'GET' });
}

export async function startPveStageApi(stageId: string): Promise<PveStartResponse> {
  return requestPveJson<PveStartResponse>('/api/pve/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stageId }),
  });
}

export async function buyPveEnergyApi(amount: number): Promise<PveBuyEnergyResponse> {
  const purchaseId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return requestPveJson<PveBuyEnergyResponse>('/api/pve/energy/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, purchaseId }),
  });
}
