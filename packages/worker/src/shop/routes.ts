import type {
  BuyDailyOfferResponse,
  BuyShopChestResponse,
  BuySkinResponse,
  EquipSkinResponse,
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
  buyDailyShopOffer,
  buyShopChest,
  buyShopSkin,
  equipPlayerSkin,
  getPlayerShop,
} from './service.js';

function shopHeaders(request: Request, env: Env, isHttps: boolean): Headers {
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
  const headers = shopHeaders(request, env, isHttps);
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

/**
 * Handles `/api/shop`, `/api/shop/*`, and `/api/skins/*` routes,
 * or returns `null` if unmatched.
 */
export async function handleShopRequest(
  request: Request,
  env: Env
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isShopPath =
    path === '/api/shop' ||
    path.startsWith('/api/shop/') ||
    path.startsWith('/api/skins/');

  if (!isShopPath) {
    return null;
  }

  const isHttps = isSecureRequest(request);
  try {
    return await routeShopRequest(request, env, path, isHttps);
  } catch (err) {
    console.error('[shop]', err);
    return jsonError(
      request,
      env,
      isHttps,
      503,
      'Service boutique temporairement indisponible.'
    );
  }
}

async function routeShopRequest(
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

  if (method === 'GET' && path === '/api/shop') {
    const limited = enforceRateLimit(request, env, isHttps, `shop:get:${ip}`, 40);
    if (limited) return limited;

    const shop = await getPlayerShop(env.DB, session.userId);
    return Response.json(shop, { headers: shopHeaders(request, env, isHttps) });
  }

  const dailyBuyMatch = /^\/api\/shop\/daily\/([^/]+)\/buy$/.exec(path);
  if (method === 'POST' && dailyBuyMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `shop:daily:${ip}`, 20);
    if (limited) return limited;

    const rawSlot = decodeURIComponent(dailyBuyMatch[1]!);
    if (!/^\d+$/.test(rawSlot)) {
      return jsonError(request, env, isHttps, 400, 'Emplacement d’offre invalide.');
    }
    const slotIndex = Number(rawSlot);

    const res = await buyDailyShopOffer(env.DB, session.userId, slotIndex);
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const [profile, shop] = await Promise.all([
      loadUserProfile(env.DB, session.userId),
      getPlayerShop(env.DB, session.userId),
    ]);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: BuyDailyOfferResponse = {
      profile,
      offer: res.value.offer,
      shop,
    };
    return Response.json(payload, { headers: shopHeaders(request, env, isHttps) });
  }

  const chestBuyMatch = /^\/api\/shop\/chests\/([^/]+)\/buy$/.exec(path);
  if (method === 'POST' && chestBuyMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `shop:chest:${ip}`, 20);
    if (limited) return limited;

    let purchaseId: string | undefined;
    try {
      const body = (await request.json()) as { purchaseId?: unknown } | null;
      if (body && typeof body === 'object' && typeof body.purchaseId === 'string') {
        purchaseId = body.purchaseId;
      }
    } catch {
      purchaseId = undefined;
    }

    const tier = decodeURIComponent(chestBuyMatch[1]!);
    const res = await buyShopChest(env.DB, session.userId, tier, { purchaseId });
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const [profile, shop] = await Promise.all([
      loadUserProfile(env.DB, session.userId),
      getPlayerShop(env.DB, session.userId),
    ]);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: BuyShopChestResponse = {
      profile,
      chest: res.value.chest,
      priceGold: res.value.priceGold,
      shop,
    };
    return Response.json(payload, { headers: shopHeaders(request, env, isHttps) });
  }

  const skinBuyMatch = /^\/api\/shop\/skins\/([^/]+)\/buy$/.exec(path);
  if (method === 'POST' && skinBuyMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `shop:skin:${ip}`, 20);
    if (limited) return limited;

    const skinId = decodeURIComponent(skinBuyMatch[1]!);
    const res = await buyShopSkin(env.DB, session.userId, skinId);
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const [profile, shop] = await Promise.all([
      loadUserProfile(env.DB, session.userId),
      getPlayerShop(env.DB, session.userId),
    ]);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: BuySkinResponse = {
      profile,
      skin: res.value.skin,
      shop,
    };
    return Response.json(payload, { headers: shopHeaders(request, env, isHttps) });
  }

  const equipMatch = /^\/api\/skins\/([^/]+)\/equip$/.exec(path);
  if (method === 'POST' && equipMatch) {
    const limited = enforceRateLimit(request, env, isHttps, `shop:equip:${ip}`, 30);
    if (limited) return limited;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(request, env, isHttps, 400, 'Corps JSON invalide.');
    }

    if (!body || typeof body !== 'object' || !('skinId' in body)) {
      return jsonError(request, env, isHttps, 400, 'Champ skinId manquant.');
    }

    const rawSkinId = (body as { skinId?: unknown }).skinId;
    if (rawSkinId !== null && typeof rawSkinId !== 'string') {
      return jsonError(request, env, isHttps, 400, 'Champ skinId invalide.');
    }

    const cardId = decodeURIComponent(equipMatch[1]!);
    const normalizedSkinId =
      rawSkinId === null ? null : rawSkinId.trim() || null;

    const res = await equipPlayerSkin(env.DB, session.userId, cardId, normalizedSkinId);
    if (!res.ok) {
      return jsonError(request, env, isHttps, res.status, res.error);
    }

    const profile = await loadUserProfile(env.DB, session.userId);
    if (!profile) {
      return jsonError(request, env, isHttps, 500, 'Erreur lors du chargement du profil.');
    }

    const payload: EquipSkinResponse = {
      profile,
      cardId: res.value.cardId,
      skinId: res.value.skinId,
    };
    return Response.json(payload, { headers: shopHeaders(request, env, isHttps) });
  }

  return jsonError(request, env, isHttps, 405, 'Route ou méthode non autorisée.');
}
