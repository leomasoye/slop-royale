import {
  CHARACTER_REGISTRY,
  DECK_SLOT_COUNT,
  DEFAULT_AVATAR_ID,
  DEFAULT_DECK_IDS,
  STARTER_CARD_IDS,
  isSkinAvatarId,
  isValidAvatarId,
  sanitizeDeck,
  sanitizeDeckSlots,
  validateDeckSlotsPayload,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
  type PlayerProfile,
} from '@slop-royale/shared';
import {
  ensureStarterCards,
  grantChest,
  loadDailyChestStatus,
  loadPlayerCards,
  loadPlayerInventory,
  loadUnopenedChests,
} from '../progression/service.js';
import {
  loadPlayerEquippedSkins,
  loadPlayerOwnedSkinIds,
} from '../shop/service.js';
import { SESSION_TTL_MS } from './cookies.js';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from './crypto.js';

const GUEST_SUFFIX_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;

interface UserJoinRow {
  id: string;
  display_name: string;
  avatar_id: string;
  is_guest: number;
  trophies: number;
  best_trophies: number;
  league_id: string;
  xp: number;
  level: number;
  royal_gold: number;
  transcendent_crystals: number;
  created_at: number;
  updated_at: number;
  username_raw: string | null;
  username_lower: string | null;
  email_raw: string | null;
  email_lower: string | null;
}

interface DeckRow {
  slot_index: number;
  cards_json: string;
  is_active: number;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  last_seen_at: number;
}

interface CredentialLoginRow {
  user_id: string;
  password_hash: string;
  password_salt: string;
}

export type ServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string };

export function createDefaultDisplayName(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += GUEST_SUFFIX_CHARS[bytes[i]! % GUEST_SUFFIX_CHARS.length]!;
  }
  return `Commandant-${suffix}`;
}

function parseDeckJson(raw: string, ownedCardIds?: ReadonlySet<string>): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return sanitizeDeck(DEFAULT_DECK_IDS, ownedCardIds);
    const strIds = parsed.filter((x): x is string => typeof x === 'string');
    return sanitizeDeck(strIds, ownedCardIds);
  } catch {
    return sanitizeDeck(DEFAULT_DECK_IDS, ownedCardIds);
  }
}

export async function loadUserProfile(
  db: D1Database,
  userId: string
): Promise<PlayerProfile | null> {
  const userRow = await db
    .prepare(
      `SELECT u.id, u.display_name, u.avatar_id, u.is_guest,
              u.trophies, u.best_trophies, u.league_id,
              u.xp, u.level, u.royal_gold, u.transcendent_crystals,
              u.created_at, u.updated_at,
              c.username_raw, c.username_lower, c.email_raw, c.email_lower
       FROM users u
       LEFT JOIN auth_credentials c ON c.user_id = u.id
       WHERE u.id = ?`
    )
    .bind(userId)
    .first<UserJoinRow>();

  if (!userRow) return null;

  await ensureStarterCards(db, userId);

  const [deckResult, cards, inventory, dailyChest, unopenedChests, ownedSkinIds] = await Promise.all([
    db
      .prepare(
        `SELECT slot_index, cards_json, is_active
         FROM player_decks
         WHERE user_id = ?
         ORDER BY slot_index ASC`
      )
      .bind(userId)
      .all<DeckRow>(),
    loadPlayerCards(db, userId),
    loadPlayerInventory(db, userId),
    loadDailyChestStatus(db, userId),
    loadUnopenedChests(db, userId),
    loadPlayerOwnedSkinIds(db, userId),
  ]);
  const equippedSkins = await loadPlayerEquippedSkins(db, userId, ownedSkinIds);

  const ownedCardIds = new Set(cards.map((c) => c.cardId));
  const decks: string[][] = Array.from({ length: DECK_SLOT_COUNT }, () =>
    sanitizeDeck(DEFAULT_DECK_IDS, ownedCardIds)
  );
  let activeDeckIndex = 0;

  for (const row of deckResult.results ?? []) {
    if (row.slot_index >= 0 && row.slot_index < DECK_SLOT_COUNT) {
      decks[row.slot_index] = parseDeckJson(row.cards_json, ownedCardIds);
      if (row.is_active === 1) {
        activeDeckIndex = row.slot_index;
      }
    }
  }

  const resolvedAvatarId =
    isValidAvatarId(userRow.avatar_id) &&
    (!isSkinAvatarId(userRow.avatar_id) || ownedSkinIds.includes(userRow.avatar_id))
      ? userRow.avatar_id
      : DEFAULT_AVATAR_ID;

  return {
    id: userRow.id,
    displayName: userRow.display_name,
    avatarId: resolvedAvatarId,
    isGuest: userRow.is_guest === 1,
    username: userRow.username_raw ?? userRow.username_lower ?? null,
    email: userRow.email_raw ?? userRow.email_lower ?? null,
    trophies: userRow.trophies,
    bestTrophies: userRow.best_trophies,
    leagueId: userRow.league_id,
    xp: userRow.xp,
    level: userRow.level,
    royalGold: userRow.royal_gold,
    transcendentCrystals: userRow.transcendent_crystals,
    cards,
    inventory,
    dailyChest,
    unopenedChests,
    ownedSkinIds,
    equippedSkins,
    decks,
    activeDeckIndex,
    createdAt: userRow.created_at,
    updatedAt: userRow.updated_at,
  };
}

export async function resolveSession(
  db: D1Database,
  rawToken: string | null
): Promise<{ userId: string; tokenHash: string } | null> {
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  const row = await db
    .prepare(
      'SELECT token_hash, user_id, expires_at, last_seen_at FROM sessions WHERE token_hash = ?'
    )
    .bind(tokenHash)
    .first<SessionRow>();

  if (!row) return null;

  if (row.expires_at <= now) {
    await db
      .prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
    return null;
  }

  if (now - row.last_seen_at > LAST_SEEN_THROTTLE_MS) {
    await db
      .prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?')
      .bind(now, tokenHash)
      .run();
  }

  return { userId: row.user_id, tokenHash };
}

export async function createSession(
  db: D1Database,
  userId: string
): Promise<{ token: string; tokenHash: string }> {
  const token = generateOpaqueToken();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  await db.batch([
    db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')
      .bind(userId, now),
    db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)'
      )
      .bind(tokenHash, userId, expiresAt, now, now),
  ]);

  return { token, tokenHash };
}

export async function deleteSession(
  db: D1Database,
  rawToken: string | null
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await sha256Hex(rawToken);
  await db
    .prepare('DELETE FROM sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .run();
}

export async function createGuestAccount(
  db: D1Database,
  input?: {
    displayName?: unknown;
    avatarId?: unknown;
    decks?: unknown;
    activeDeckIndex?: unknown;
  }
): Promise<{ profile: PlayerProfile; token: string }> {
  const userId = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const token = generateOpaqueToken();
  const tokenHash = await sha256Hex(token);

  const nameRes = validateDisplayName(input?.displayName);
  const displayName = nameRes.ok ? nameRes.value : createDefaultDisplayName();
  const avatarId =
    typeof input?.avatarId === 'string' && CHARACTER_REGISTRY[input.avatarId]
      ? input.avatarId
      : DEFAULT_AVATAR_ID;
  const deckPayload = sanitizeDeckSlots(
    input?.decks,
    input?.activeDeckIndex,
    STARTER_CARD_IDS
  );

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO users (
          id, display_name, avatar_id, is_guest,
          trophies, best_trophies, league_id,
          xp, level, royal_gold, transcendent_crystals,
          created_at, updated_at
        ) VALUES (?, ?, ?, 1, 0, 0, 'wooden', 0, 1, 0, 0, ?, ?)`
      )
      .bind(userId, displayName, avatarId, now, now),
  ];

  for (const starterId of STARTER_CARD_IDS) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_cards (user_id, card_id, level, copies, unlocked_at)
           VALUES (?, ?, 1, 0, ?)`
        )
        .bind(userId, starterId, now)
    );
  }

  for (let i = 0; i < DECK_SLOT_COUNT; i++) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_decks (user_id, slot_index, cards_json, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(
          userId,
          i,
          JSON.stringify(deckPayload.decks[i]!),
          i === deckPayload.activeIndex ? 1 : 0,
          now
        )
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(tokenHash, userId, expiresAt, now, now)
  );

  await db.batch(statements);
  await grantChest(
    db,
    userId,
    'wooden',
    'welcome_gift',
    `milestone:welcome-chest:${userId}`,
    now
  );

  const profile = await loadUserProfile(db, userId);
  if (!profile) {
    throw new Error('Échec lors de la création du profil invité.');
  }

  return { profile, token };
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toUpperCase().includes('UNIQUE');
}

export async function bindGuestAccount(
  db: D1Database,
  userId: string,
  input: {
    username: unknown;
    password: unknown;
    email?: unknown;
    displayName?: unknown;
  },
  oldTokenHash?: string
): Promise<ServiceResult<{ profile: PlayerProfile; token: string }>> {
  const existing = await loadUserProfile(db, userId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }
  if (!existing.isGuest) {
    return { ok: false, status: 409, error: 'Ce compte est déjà lié.' };
  }

  const usernameRes = validateUsername(input.username);
  if (!usernameRes.ok) {
    return { ok: false, status: 400, error: usernameRes.error };
  }
  const passwordRes = validatePassword(input.password);
  if (!passwordRes.ok) {
    return { ok: false, status: 400, error: passwordRes.error };
  }
  const emailRes = validateEmail(input.email);
  if (!emailRes.ok) {
    return { ok: false, status: 400, error: emailRes.error };
  }

  let nextDisplayName = existing.displayName;
  if (input.displayName !== undefined) {
    const dnRes = validateDisplayName(input.displayName);
    if (!dnRes.ok) {
      return { ok: false, status: 400, error: dnRes.error };
    }
    nextDisplayName = dnRes.value;
  } else if (existing.displayName.startsWith('Commandant-')) {
    nextDisplayName = usernameRes.value.raw;
  }

  const dupUsername = await db
    .prepare('SELECT user_id FROM auth_credentials WHERE username_lower = ?')
    .bind(usernameRes.value.lower)
    .first<{ user_id: string }>();
  if (dupUsername) {
    return {
      ok: false,
      status: 409,
      error: 'Cet identifiant est déjà utilisé par un autre commandant.',
    };
  }

  if (emailRes.value.lower) {
    const dupEmail = await db
      .prepare('SELECT user_id FROM auth_credentials WHERE email_lower = ?')
      .bind(emailRes.value.lower)
      .first<{ user_id: string }>();
    if (dupEmail) {
      return {
        ok: false,
        status: 409,
        error: 'Cette adresse e-mail est déjà associée à un compte.',
      };
    }
  }

  const { hashHex, saltHex } = await hashPassword(passwordRes.value);
  const now = Date.now();
  const token = generateOpaqueToken();
  const newTokenHash = await sha256Hex(token);
  const expiresAt = now + SESSION_TTL_MS;

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO auth_credentials (
          user_id, username_lower, username_raw, email_lower, email_raw,
          password_hash, password_salt, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        userId,
        usernameRes.value.lower,
        usernameRes.value.raw,
        emailRes.value.lower,
        emailRes.value.raw,
        hashHex,
        saltHex,
        now
      ),
    db
      .prepare(
        'UPDATE users SET is_guest = 0, display_name = ?, updated_at = ? WHERE id = ?'
      )
      .bind(nextDisplayName, now, userId),
  ];

  if (oldTokenHash) {
    statements.push(
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(oldTokenHash)
    );
  }
  statements.push(
    db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)'
      )
      .bind(newTokenHash, userId, expiresAt, now, now)
  );

  try {
    await db.batch(statements);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        status: 409,
        error: 'Identifiant ou e-mail déjà utilisé.',
      };
    }
    throw err;
  }

  await grantChest(
    db,
    userId,
    'silver',
    'account_bound',
    `milestone:account-bound:${userId}`,
    now
  );

  const profile = await loadUserProfile(db, userId);
  if (!profile) {
    return { ok: false, status: 500, error: 'Erreur lors du rechargement du profil.' };
  }

  return { ok: true, value: { profile, token } };
}

export async function registerAccount(
  db: D1Database,
  input: {
    username: unknown;
    password: unknown;
    email?: unknown;
    displayName?: unknown;
    avatarId?: unknown;
    decks?: unknown;
    activeDeckIndex?: unknown;
  }
): Promise<ServiceResult<{ profile: PlayerProfile; token: string }>> {
  const usernameRes = validateUsername(input.username);
  if (!usernameRes.ok) {
    return { ok: false, status: 400, error: usernameRes.error };
  }
  const passwordRes = validatePassword(input.password);
  if (!passwordRes.ok) {
    return { ok: false, status: 400, error: passwordRes.error };
  }
  const emailRes = validateEmail(input.email);
  if (!emailRes.ok) {
    return { ok: false, status: 400, error: emailRes.error };
  }

  let displayName = usernameRes.value.raw;
  if (input.displayName !== undefined) {
    const dnRes = validateDisplayName(input.displayName);
    if (!dnRes.ok) {
      return { ok: false, status: 400, error: dnRes.error };
    }
    displayName = dnRes.value;
  }

  const dupUsername = await db
    .prepare('SELECT user_id FROM auth_credentials WHERE username_lower = ?')
    .bind(usernameRes.value.lower)
    .first<{ user_id: string }>();
  if (dupUsername) {
    return { ok: false, status: 409, error: 'Cet identifiant est déjà utilisé.' };
  }

  if (emailRes.value.lower) {
    const dupEmail = await db
      .prepare('SELECT user_id FROM auth_credentials WHERE email_lower = ?')
      .bind(emailRes.value.lower)
      .first<{ user_id: string }>();
    if (dupEmail) {
      return { ok: false, status: 409, error: 'Cette adresse e-mail est déjà utilisée.' };
    }
  }

  const userId = crypto.randomUUID();
  const avatarId =
    typeof input.avatarId === 'string' && CHARACTER_REGISTRY[input.avatarId]
      ? input.avatarId
      : DEFAULT_AVATAR_ID;
  const deckPayload = sanitizeDeckSlots(
    input.decks,
    input.activeDeckIndex,
    STARTER_CARD_IDS
  );
  const { hashHex, saltHex } = await hashPassword(passwordRes.value);
  const now = Date.now();
  const token = generateOpaqueToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = now + SESSION_TTL_MS;

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO users (
          id, display_name, avatar_id, is_guest,
          trophies, best_trophies, league_id,
          xp, level, royal_gold, transcendent_crystals,
          created_at, updated_at
        ) VALUES (?, ?, ?, 0, 0, 0, 'wooden', 0, 1, 0, 0, ?, ?)`
      )
      .bind(userId, displayName, avatarId, now, now),
    db
      .prepare(
        `INSERT INTO auth_credentials (
          user_id, username_lower, username_raw, email_lower, email_raw,
          password_hash, password_salt, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        userId,
        usernameRes.value.lower,
        usernameRes.value.raw,
        emailRes.value.lower,
        emailRes.value.raw,
        hashHex,
        saltHex,
        now
      ),
  ];

  for (const starterId of STARTER_CARD_IDS) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_cards (user_id, card_id, level, copies, unlocked_at)
           VALUES (?, ?, 1, 0, ?)`
        )
        .bind(userId, starterId, now)
    );
  }

  for (let i = 0; i < DECK_SLOT_COUNT; i++) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_decks (user_id, slot_index, cards_json, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(
          userId,
          i,
          JSON.stringify(deckPayload.decks[i]!),
          i === deckPayload.activeIndex ? 1 : 0,
          now
        )
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(tokenHash, userId, expiresAt, now, now)
  );

  try {
    await db.batch(statements);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { ok: false, status: 409, error: 'Identifiant ou e-mail déjà utilisé.' };
    }
    throw err;
  }

  await grantChest(
    db,
    userId,
    'wooden',
    'welcome_gift',
    `milestone:welcome-chest:${userId}`,
    now
  );

  const profile = await loadUserProfile(db, userId);
  if (!profile) {
    return { ok: false, status: 500, error: 'Erreur lors du chargement du profil.' };
  }

  return { ok: true, value: { profile, token } };
}

export async function loginWithPassword(
  db: D1Database,
  identifier: unknown,
  password: unknown
): Promise<ServiceResult<{ profile: PlayerProfile; token: string }>> {
  if (typeof identifier !== 'string' || typeof password !== 'string') {
    return {
      ok: false,
      status: 400,
      error: 'Identifiant et mot de passe requis.',
    };
  }

  const normalizedId = identifier.trim().toLowerCase();
  if (!normalizedId || password.length === 0 || password.length > 128) {
    return {
      ok: false,
      status: 401,
      error: 'Identifiant ou mot de passe incorrect.',
    };
  }

  const cred = await db
    .prepare(
      `SELECT user_id, password_hash, password_salt
       FROM auth_credentials
       WHERE username_lower = ? OR email_lower = ?`
    )
    .bind(normalizedId, normalizedId)
    .first<CredentialLoginRow>();

  if (!cred) {
    return {
      ok: false,
      status: 401,
      error: 'Identifiant ou mot de passe incorrect.',
    };
  }

  const valid = await verifyPassword(
    password,
    cred.password_hash,
    cred.password_salt
  );
  if (!valid) {
    return {
      ok: false,
      status: 401,
      error: 'Identifiant ou mot de passe incorrect.',
    };
  }

  const { token } = await createSession(db, cred.user_id);
  const profile = await loadUserProfile(db, cred.user_id);
  if (!profile) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  return { ok: true, value: { profile, token } };
}

export async function updateProfile(
  db: D1Database,
  userId: string,
  patch: { displayName?: unknown; avatarId?: unknown }
): Promise<ServiceResult<PlayerProfile>> {
  const existing = await loadUserProfile(db, userId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  let nextDisplayName = existing.displayName;
  if (patch.displayName !== undefined) {
    const dnRes = validateDisplayName(patch.displayName);
    if (!dnRes.ok) {
      return { ok: false, status: 400, error: dnRes.error };
    }
    nextDisplayName = dnRes.value;
  }

  let nextAvatarId = existing.avatarId;
  if (patch.avatarId !== undefined) {
    if (!isValidAvatarId(patch.avatarId)) {
      return { ok: false, status: 400, error: 'Avatar invalide.' };
    }
    if (isSkinAvatarId(patch.avatarId) && !existing.ownedSkinIds.includes(patch.avatarId)) {
      return {
        ok: false,
        status: 403,
        error: 'Tu ne possèdes pas encore cette apparence.',
      };
    }
    nextAvatarId = patch.avatarId;
  }

  const now = Date.now();
  await db
    .prepare(
      'UPDATE users SET display_name = ?, avatar_id = ?, updated_at = ? WHERE id = ?'
    )
    .bind(nextDisplayName, nextAvatarId, now, userId)
    .run();

  const updated = await loadUserProfile(db, userId);
  if (!updated) {
    return { ok: false, status: 500, error: 'Profil introuvable après mise à jour.' };
  }

  return { ok: true, value: updated };
}

export async function updatePlayerDecks(
  db: D1Database,
  userId: string,
  decks: unknown,
  activeIndex: unknown
): Promise<ServiceResult<PlayerProfile>> {
  const existing = await loadUserProfile(db, userId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Profil introuvable.' };
  }

  const ownedCardIds = new Set(existing.cards.map((c) => c.cardId));
  const validated = validateDeckSlotsPayload(decks, activeIndex, ownedCardIds);
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  const now = Date.now();
  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < DECK_SLOT_COUNT; i++) {
    statements.push(
      db
        .prepare(
          `INSERT INTO player_decks (user_id, slot_index, cards_json, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, slot_index) DO UPDATE SET
             cards_json = excluded.cards_json,
             is_active = excluded.is_active,
             updated_at = excluded.updated_at`
        )
        .bind(
          userId,
          i,
          JSON.stringify(validated.value.decks[i]!),
          i === validated.value.activeIndex ? 1 : 0,
          now
        )
    );
  }

  statements.push(
    db
      .prepare('UPDATE users SET updated_at = ? WHERE id = ?')
      .bind(now, userId)
  );

  await db.batch(statements);

  const updated = await loadUserProfile(db, userId);
  if (!updated) {
    return { ok: false, status: 500, error: 'Profil introuvable après sauvegarde.' };
  }

  return { ok: true, value: updated };
}
