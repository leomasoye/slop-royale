import type {
  BuyDailyOfferResponse,
  BuyShopChestResponse,
  BuySkinResponse,
  EquipSkinResponse,
  PurchasableChestTier,
  ShopSnapshotResponse,
} from '@slop-royale/shared';
import { resolveApiBase } from './apiBase';
import { AuthApiError } from './authApi';

async function requestShopJson<T>(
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

export async function fetchShopApi(): Promise<ShopSnapshotResponse> {
  return requestShopJson<ShopSnapshotResponse>('/api/shop', {
    method: 'GET',
  });
}

export async function buyDailyOfferApi(
  slotIndex: number
): Promise<BuyDailyOfferResponse> {
  return requestShopJson<BuyDailyOfferResponse>(
    `/api/shop/daily/${encodeURIComponent(String(slotIndex))}/buy`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function buyShopChestApi(
  tier: PurchasableChestTier,
  purchaseId?: string
): Promise<BuyShopChestResponse> {
  return requestShopJson<BuyShopChestResponse>(
    `/api/shop/chests/${encodeURIComponent(tier)}/buy`,
    {
      method: 'POST',
      body: JSON.stringify(purchaseId ? { purchaseId } : {}),
    }
  );
}

export async function buySkinApi(skinId: string): Promise<BuySkinResponse> {
  return requestShopJson<BuySkinResponse>(
    `/api/shop/skins/${encodeURIComponent(skinId)}/buy`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function equipSkinApi(
  cardId: string,
  skinId: string | null
): Promise<EquipSkinResponse> {
  return requestShopJson<EquipSkinResponse>(
    `/api/skins/${encodeURIComponent(cardId)}/equip`,
    {
      method: 'POST',
      body: JSON.stringify({ skinId }),
    }
  );
}
