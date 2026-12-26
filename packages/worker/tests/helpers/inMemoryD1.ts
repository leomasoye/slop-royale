export interface UserRow {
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
}

export interface CredRow {
  user_id: string;
  username_lower: string;
  username_raw: string | null;
  email_lower: string | null;
  email_raw: string | null;
  password_hash: string;
  password_salt: string;
  updated_at: number;
}

export interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  created_at: number;
  last_seen_at: number;
}

export interface DeckRow {
  user_id: string;
  slot_index: number;
  cards_json: string;
  is_active: number;
  updated_at: number;
}

export interface PlayerCardRow {
  user_id: string;
  card_id: string;
  level: number;
  copies: number;
  unlocked_at: number;
}

export interface PlayerChestRow {
  id: string;
  user_id: string;
  tier: string;
  source: string;
  created_at: number;
  opened_at: number | null;
}

export interface DailyClaimRow {
  user_id: string;
  claim_type: string;
  claim_date: string;
  claimed_at: number;
}

export interface RewardLedgerRow {
  idempotency_key: string;
  user_id: string;
  reason: string;
  delta_gold: number;
  delta_crystals: number;
  delta_xp: number;
  payload_json: string | null;
  created_at: number;
}

export interface SeasonRow {
  id: string;
  name: string;
  starts_at: number;
  ends_at: number;
  is_active: number;
}

export interface MatchRow {
  id: string;
  mode: string;
  arena_id: string;
  season_id: string | null;
  p0_user_id: string | null;
  p1_user_id: string | null;
  winner_team: number | null;
  p0_trophy_delta: number;
  p1_trophy_delta: number;
  duration_sec: number;
  finished_at: number;
}

function cloneMap<K, V extends object>(src: Map<K, V>): Map<K, V> {
  const out = new Map<K, V>();
  for (const [k, v] of src) {
    out.set(k, { ...v });
  }
  return out;
}

export class InMemoryD1 {
  users = new Map<string, UserRow>();
  credentials = new Map<string, CredRow>();
  sessions = new Map<string, SessionRow>();
  decks = new Map<string, DeckRow>();
  playerCards = new Map<string, PlayerCardRow>();
  playerChests = new Map<string, PlayerChestRow>();
  dailyClaims = new Map<string, DailyClaimRow>();
  rewardLedger = new Map<string, RewardLedgerRow>();
  seasons = new Map<string, SeasonRow>([
    [
      'season-1',
      {
        id: 'season-1',
        name: 'Saison 1 — L’Avènement Royal',
        starts_at: 1767225600000,
        ends_at: 1798761600000,
        is_active: 1,
      },
    ],
  ]);
  matches = new Map<string, MatchRow>();
  rankedTablesReady = true;
  pveProgress = new Map<
    string,
    {
      user_id: string;
      stage_id: string;
      best_stars: number;
      best_time_sec: number;
      first_cleared_at: number | null;
      clear_count: number;
    }
  >();
  pveEnergy = new Map<
    string,
    {
      user_id: string;
      energy: number;
      updated_at: number;
    }
  >();
  questProgress = new Map<
    string,
    {
      user_id: string;
      quest_id: string;
      period_key: string;
      progress: number;
      updated_at: number;
    }
  >();
  questClaims = new Map<
    string,
    {
      user_id: string;
      quest_id: string;
      period_key: string;
      claimed_at: number;
    }
  >();
  playerSkins = new Map<
    string,
    {
      user_id: string;
      skin_id: string;
      source: string;
      acquired_at: number;
    }
  >();
  playerEquippedSkins = new Map<
    string,
    {
      user_id: string;
      card_id: string;
      skin_id: string;
      updated_at: number;
    }
  >();
  playerShopDailyPurchases = new Map<
    string,
    {
      user_id: string;
      day_key: string;
      slot_index: number;
      offer_id: string;
      purchased_at: number;
    }
  >();
  playerItems = new Map<
    string,
    {
      user_id: string;
      item_id: string;
      quantity: number;
      updated_at: number;
    }
  >();

  prepare(sql: string): D1PreparedStatement {
    const db = this;
    let params: unknown[] = [];

    const stmt = {
      bind(...args: unknown[]) {
        params = args;
        return stmt;
      },
      async first<T = unknown>(): Promise<T | null> {
        const res = await db.execute(sql, params);
        return (res.results[0] as T | undefined) ?? null;
      },
      async all<T = unknown>(): Promise<D1Result<T>> {
        const res = await db.execute(sql, params);
        return {
          results: res.results as T[],
          success: true,
          meta: {} as D1Result['meta'],
        };
      },
      async run(): Promise<D1Result> {
        await db.execute(sql, params);
        return {
          results: [],
          success: true,
          meta: {} as D1Result['meta'],
        };
      },
      async raw<T = unknown[]>(): Promise<T[]> {
        return [];
      },
      __sql: sql,
      __getParams: () => params,
    };

    return stmt as unknown as D1PreparedStatement;
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    const snap = {
      users: cloneMap(this.users),
      credentials: cloneMap(this.credentials),
      sessions: cloneMap(this.sessions),
      decks: cloneMap(this.decks),
      playerCards: cloneMap(this.playerCards),
      playerChests: cloneMap(this.playerChests),
      dailyClaims: cloneMap(this.dailyClaims),
      rewardLedger: cloneMap(this.rewardLedger),
      seasons: cloneMap(this.seasons),
      matches: cloneMap(this.matches),
      pveProgress: cloneMap(this.pveProgress),
      pveEnergy: cloneMap(this.pveEnergy),
      questProgress: cloneMap(this.questProgress),
      questClaims: cloneMap(this.questClaims),
      playerSkins: cloneMap(this.playerSkins),
      playerEquippedSkins: cloneMap(this.playerEquippedSkins),
      playerShopDailyPurchases: cloneMap(this.playerShopDailyPurchases),
      playerItems: cloneMap(this.playerItems),
    };

    const out: D1Result<T>[] = [];
    try {
      for (const st of statements) {
        const internal = st as unknown as {
          __sql: string;
          __getParams: () => unknown[];
        };
        const res = await this.execute(internal.__sql, internal.__getParams());
        out.push({
          results: res.results as T[],
          success: true,
          meta: {} as D1Result['meta'],
        });
      }
      return out;
    } catch (err) {
      this.users = snap.users;
      this.credentials = snap.credentials;
      this.sessions = snap.sessions;
      this.decks = snap.decks;
      this.playerCards = snap.playerCards;
      this.playerChests = snap.playerChests;
      this.dailyClaims = snap.dailyClaims;
      this.rewardLedger = snap.rewardLedger;
      this.seasons = snap.seasons;
      this.matches = snap.matches;
      this.pveProgress = snap.pveProgress;
      this.pveEnergy = snap.pveEnergy;
      this.questProgress = snap.questProgress;
      this.questClaims = snap.questClaims;
      this.playerSkins = snap.playerSkins;
      this.playerEquippedSkins = snap.playerEquippedSkins;
      this.playerShopDailyPurchases = snap.playerShopDailyPurchases;
      this.playerItems = snap.playerItems;
      throw err;
    }
  }

  private async execute(
    rawSql: string,
    params: unknown[]
  ): Promise<{ results: unknown[] }> {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql.startsWith('SELECT u.id, u.display_name')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      if (!u) return { results: [] };
      const c = this.credentials.get(userId);
      return {
        results: [
          {
            ...u,
            username_raw: c?.username_raw ?? null,
            username_lower: c?.username_lower ?? null,
            email_raw: c?.email_raw ?? null,
            email_lower: c?.email_lower ?? null,
          },
        ],
      };
    }

    if (sql.startsWith('SELECT id, xp, level, royal_gold, transcendent_crystals FROM users')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ ...u }] : [] };
    }

    if (sql.startsWith('SELECT level FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ level: u.level }] : [] };
    }

    if (sql.startsWith('SELECT slot_index, cards_json, is_active FROM player_decks')) {
      const userId = params[0] as string;
      const rows = Array.from(this.decks.values())
        .filter((d) => d.user_id === userId)
        .sort((a, b) => a.slot_index - b.slot_index);
      return { results: rows };
    }

    if (sql.startsWith('SELECT token_hash, user_id, expires_at, last_seen_at FROM sessions')) {
      const tokenHash = params[0] as string;
      const s = this.sessions.get(tokenHash);
      return { results: s ? [s] : [] };
    }

    if (sql.startsWith('UPDATE sessions SET last_seen_at = ?')) {
      const [lastSeenAt, tokenHash] = params as [number, string];
      const s = this.sessions.get(tokenHash);
      if (s) s.last_seen_at = lastSeenAt;
      return { results: [] };
    }

    if (sql.startsWith('DELETE FROM sessions WHERE token_hash = ?')) {
      const tokenHash = params[0] as string;
      this.sessions.delete(tokenHash);
      return { results: [] };
    }

    if (sql.startsWith('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')) {
      const [userId, now] = params as [string, number];
      for (const [k, s] of this.sessions) {
        if (s.user_id === userId && s.expires_at <= now) {
          this.sessions.delete(k);
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO sessions')) {
      const [token_hash, user_id, expires_at, created_at, last_seen_at] = params as [
        string,
        string,
        number,
        number,
        number,
      ];
      this.sessions.set(token_hash, {
        token_hash,
        user_id,
        expires_at,
        created_at,
        last_seen_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO users')) {
      const [id, display_name, avatar_id, created_at, updated_at] = params as [
        string,
        string,
        string,
        number,
        number,
      ];
      const is_guest = sql.includes(', 0, 0, 0,') ? 0 : 1;
      this.users.set(id, {
        id,
        display_name,
        avatar_id,
        is_guest,
        trophies: 0,
        best_trophies: 0,
        league_id: 'wooden',
        xp: 0,
        level: 1,
        royal_gold: 0,
        transcendent_crystals: 0,
        created_at,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_decks') && sql.includes('ON CONFLICT')) {
      const [user_id, slot_index, cards_json, is_active, updated_at] = params as [
        string,
        number,
        string,
        number,
        number,
      ];
      this.decks.set(`${user_id}:${slot_index}`, {
        user_id,
        slot_index,
        cards_json,
        is_active,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_decks')) {
      const [user_id, slot_index, cards_json, is_active, updated_at] = params as [
        string,
        number,
        string,
        number,
        number,
      ];
      this.decks.set(`${user_id}:${slot_index}`, {
        user_id,
        slot_index,
        cards_json,
        is_active,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id FROM auth_credentials WHERE username_lower = ?')) {
      const usernameLower = params[0] as string;
      for (const c of this.credentials.values()) {
        if (c.username_lower === usernameLower) {
          return { results: [{ user_id: c.user_id }] };
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id FROM auth_credentials WHERE email_lower = ?')) {
      const emailLower = params[0] as string;
      for (const c of this.credentials.values()) {
        if (c.email_lower === emailLower) {
          return { results: [{ user_id: c.user_id }] };
        }
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO auth_credentials')) {
      const [
        user_id,
        username_lower,
        username_raw,
        email_lower,
        email_raw,
        password_hash,
        password_salt,
        updated_at,
      ] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        string,
        string,
        number,
      ];
      for (const c of this.credentials.values()) {
        if (c.username_lower === username_lower) {
          throw new Error('UNIQUE constraint failed: auth_credentials.username_lower');
        }
        if (email_lower && c.email_lower === email_lower) {
          throw new Error('UNIQUE constraint failed: auth_credentials.email_lower');
        }
      }
      this.credentials.set(user_id, {
        user_id,
        username_lower,
        username_raw,
        email_lower,
        email_raw,
        password_hash,
        password_salt,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET is_guest = 0, display_name = ?, updated_at = ?')) {
      const [display_name, updated_at, id] = params as [string, number, string];
      const u = this.users.get(id);
      if (u) {
        u.is_guest = 0;
        u.display_name = display_name;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET display_name = ?, avatar_id = ?, updated_at = ?')) {
      const [display_name, avatar_id, updated_at, id] = params as [
        string,
        string,
        number,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.display_name = display_name;
        u.avatar_id = avatar_id;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ?')) {
      const [royal_gold, transcendent_crystals, xp, level, updated_at, id] = params as [
        number,
        number,
        number,
        number,
        number,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.royal_gold = royal_gold;
        u.transcendent_crystals = transcendent_crystals;
        u.xp = xp;
        u.level = level;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET royal_gold = ?, xp = ?, level = ?, updated_at = ?')) {
      const [royal_gold, xp, level, updated_at, id] = params as [
        number,
        number,
        number,
        number,
        string,
      ];
      const u = this.users.get(id);
      if (u) {
        u.royal_gold = royal_gold;
        u.xp = xp;
        u.level = level;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET updated_at = ?')) {
      const [updated_at, id] = params as [number, string];
      const u = this.users.get(id);
      if (u) u.updated_at = updated_at;
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, password_hash, password_salt FROM auth_credentials')) {
      const [usernameLower, emailLower] = params as [string, string];
      for (const c of this.credentials.values()) {
        if (c.username_lower === usernameLower || c.email_lower === emailLower) {
          return { results: [c] };
        }
      }
      return { results: [] };
    }

    // Progression queries: player_cards
    if (sql.startsWith('SELECT card_id FROM player_cards WHERE user_id = ?')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerCards.values())
        .filter((c) => c.user_id === userId)
        .map((c) => ({ card_id: c.card_id }));
      return { results: rows };
    }

    if (sql.startsWith('SELECT user_id, card_id, level, copies, unlocked_at FROM player_cards WHERE user_id = ? AND card_id = ?')) {
      const [userId, cardId] = params as [string, string];
      const c = this.playerCards.get(`${userId}:${cardId}`);
      return { results: c ? [{ ...c }] : [] };
    }

    if (sql.startsWith('SELECT user_id, card_id, level, copies, unlocked_at FROM player_cards WHERE user_id = ?')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerCards.values())
        .filter((c) => c.user_id === userId)
        .sort((a, b) => a.unlocked_at - b.unlocked_at || a.card_id.localeCompare(b.card_id));
      return { results: rows.map((r) => ({ ...r })) };
    }

    if (sql.startsWith('INSERT OR IGNORE INTO player_cards (user_id, card_id, level, copies, unlocked_at)')) {
      const [user_id, card_id, unlocked_at] = params as [string, string, number];
      const key = `${user_id}:${card_id}`;
      if (!this.playerCards.has(key)) {
        this.playerCards.set(key, {
          user_id,
          card_id,
          level: 1,
          copies: 0,
          unlocked_at,
        });
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_cards (user_id, card_id, level, copies, unlocked_at) VALUES (?, ?, 1, 0, ?)')) {
      const [user_id, card_id, unlocked_at] = params as [string, string, number];
      const key = `${user_id}:${card_id}`;
      if (this.playerCards.has(key)) {
        throw new Error('UNIQUE constraint failed: player_cards');
      }
      this.playerCards.set(key, {
        user_id,
        card_id,
        level: 1,
        copies: 0,
        unlocked_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_cards (user_id, card_id, level, copies, unlocked_at) VALUES (?, ?, 1, ?, ?)')) {
      const [user_id, card_id, copies, unlocked_at] = params as [
        string,
        string,
        number,
        number,
      ];
      const key = `${user_id}:${card_id}`;
      if (this.playerCards.has(key)) {
        throw new Error('UNIQUE constraint failed: player_cards');
      }
      this.playerCards.set(key, {
        user_id,
        card_id,
        level: 1,
        copies,
        unlocked_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_cards SET copies = copies + ? WHERE user_id = ? AND card_id = ?')) {
      const [delta, userId, cardId] = params as [number, string, string];
      const c = this.playerCards.get(`${userId}:${cardId}`);
      if (c) c.copies += delta;
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_cards SET level = ?, copies = ? WHERE user_id = ? AND card_id = ? AND level = ?')) {
      const [nextLevel, nextCopies, userId, cardId, expectedLevel] = params as [
        number,
        number,
        string,
        string,
        number,
      ];
      const c = this.playerCards.get(`${userId}:${cardId}`);
      if (c && c.level === expectedLevel) {
        c.level = nextLevel;
        c.copies = nextCopies;
      }
      return { results: [] };
    }

    // Progression queries: player_daily_claims
    if (sql.startsWith("SELECT claimed_at FROM player_daily_claims WHERE user_id = ? AND claim_type = 'daily_wooden' AND claim_date = ?")) {
      const [userId, claimDate] = params as [string, string];
      const row = this.dailyClaims.get(`${userId}:daily_wooden:${claimDate}`);
      return { results: row ? [{ claimed_at: row.claimed_at }] : [] };
    }

    if (sql.startsWith("INSERT INTO player_daily_claims (user_id, claim_type, claim_date, claimed_at) VALUES (?, 'daily_wooden', ?, ?)")) {
      const [userId, claimDate, claimedAt] = params as [string, string, number];
      const key = `${userId}:daily_wooden:${claimDate}`;
      if (this.dailyClaims.has(key)) {
        throw new Error('UNIQUE constraint failed: player_daily_claims');
      }
      this.dailyClaims.set(key, {
        user_id: userId,
        claim_type: 'daily_wooden',
        claim_date: claimDate,
        claimed_at: claimedAt,
      });
      return { results: [] };
    }

    // Progression queries: player_chests
    if (sql.startsWith('SELECT tier, COUNT(*) AS count FROM player_chests WHERE user_id = ?')) {
      const [userId, dayStartMs, nextResetAt] = params as [string, number, number];
      const counts = new Map<string, number>();
      for (const ch of this.playerChests.values()) {
        if (
          ch.user_id === userId &&
          ch.source === 'shop_purchase' &&
          ch.created_at >= dayStartMs &&
          ch.created_at < nextResetAt
        ) {
          counts.set(ch.tier, (counts.get(ch.tier) ?? 0) + 1);
        }
      }
      return {
        results: Array.from(counts.entries()).map(([tier, count]) => ({
          tier,
          count,
        })),
      };
    }

    if (sql.startsWith('SELECT id, user_id, tier, source, created_at, opened_at FROM player_chests WHERE user_id = ? AND opened_at IS NULL')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerChests.values())
        .filter((ch) => ch.user_id === userId && ch.opened_at === null)
        .sort((a, b) => a.created_at - b.created_at);
      return { results: rows.map((r) => ({ ...r })) };
    }

    if (sql.startsWith('SELECT id, user_id, tier, source, created_at, opened_at FROM player_chests WHERE user_id = ? AND opened_at IS NOT NULL')) {
      const [userId, limit] = params as [string, number];
      const rows = Array.from(this.playerChests.values())
        .filter((ch) => ch.user_id === userId && ch.opened_at !== null)
        .sort((a, b) => (b.opened_at ?? 0) - (a.opened_at ?? 0))
        .slice(0, limit);
      return { results: rows.map((r) => ({ ...r })) };
    }

    if (sql.startsWith('SELECT id, user_id, tier, source, created_at, opened_at FROM player_chests WHERE id = ? AND user_id = ?')) {
      const [id, userId] = params as [string, string];
      const ch = this.playerChests.get(id);
      return { results: ch && ch.user_id === userId ? [{ ...ch }] : [] };
    }

    if (sql.startsWith('INSERT INTO player_chests (id, user_id, tier, source, created_at, opened_at) VALUES (?, ?, ?, ?, ?, NULL)')) {
      const [id, user_id, tier, source, created_at] = params as [
        string,
        string,
        string,
        string,
        number,
      ];
      if (this.playerChests.has(id)) {
        throw new Error('UNIQUE constraint failed: player_chests.id');
      }
      this.playerChests.set(id, {
        id,
        user_id,
        tier,
        source,
        created_at,
        opened_at: null,
      });
      return { results: [] };
    }

    if (sql.startsWith("INSERT INTO player_chests (id, user_id, tier, source, created_at, opened_at) VALUES (?, ?, 'wooden', 'daily_free', ?, ?)")) {
      const [id, user_id, created_at, opened_at] = params as [
        string,
        string,
        number,
        number,
      ];
      if (this.playerChests.has(id)) {
        throw new Error('UNIQUE constraint failed: player_chests.id');
      }
      this.playerChests.set(id, {
        id,
        user_id,
        tier: 'wooden',
        source: 'daily_free',
        created_at,
        opened_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_chests SET opened_at = ? WHERE id = ? AND user_id = ? AND opened_at IS NULL')) {
      const [openedAt, id, userId] = params as [number, string, string];
      const ch = this.playerChests.get(id);
      if (ch && ch.user_id === userId && ch.opened_at === null) {
        ch.opened_at = openedAt;
      }
      return { results: [] };
    }

    // Progression queries: reward_ledger
    if (sql.startsWith('INSERT INTO reward_ledger')) {
      const hasHardcodedReason = sql.includes("'daily_wooden_chest'") || sql.includes("'card_upgrade'");
      const [
        idempotency_key,
        user_id,
        reasonOrGold,
        goldOrCrystals,
        crystalsOrXp,
        xpOrPayload,
        payloadOrCreated,
        maybeCreated,
      ] = params as unknown[];

      const key = idempotency_key as string;
      if (this.rewardLedger.has(key)) {
        throw new Error('UNIQUE constraint failed: reward_ledger.idempotency_key');
      }

      if (hasHardcodedReason) {
        const reason = sql.includes("'daily_wooden_chest'")
          ? 'daily_wooden_chest'
          : 'card_upgrade';
        if (reason === 'card_upgrade') {
          this.rewardLedger.set(key, {
            idempotency_key: key,
            user_id: user_id as string,
            reason,
            delta_gold: reasonOrGold as number,
            delta_crystals: 0,
            delta_xp: goldOrCrystals as number,
            payload_json: crystalsOrXp as string | null,
            created_at: xpOrPayload as number,
          });
        } else {
          this.rewardLedger.set(key, {
            idempotency_key: key,
            user_id: user_id as string,
            reason,
            delta_gold: reasonOrGold as number,
            delta_crystals: goldOrCrystals as number,
            delta_xp: crystalsOrXp as number,
            payload_json: xpOrPayload as string | null,
            created_at: payloadOrCreated as number,
          });
        }
      } else {
        this.rewardLedger.set(key, {
          idempotency_key: key,
          user_id: user_id as string,
          reason: reasonOrGold as string,
          delta_gold: goldOrCrystals as number,
          delta_crystals: crystalsOrXp as number,
          delta_xp: xpOrPayload as number,
          payload_json: payloadOrCreated as string | null,
          created_at: maybeCreated as number,
        });
      }
      return { results: [] };
    }

    // Ranked & match finalization queries
    if (sql.startsWith('CREATE TABLE IF NOT EXISTS seasons')) {
      this.rankedTablesReady = true;
      return { results: [] };
    }

    if (sql.startsWith('CREATE TABLE IF NOT EXISTS matches')) {
      this.rankedTablesReady = true;
      return { results: [] };
    }

    if (
      sql.startsWith('CREATE INDEX IF NOT EXISTS idx_users_trophies_rank') ||
      sql.startsWith('CREATE INDEX IF NOT EXISTS idx_matches_p0_finished') ||
      sql.startsWith('CREATE INDEX IF NOT EXISTS idx_matches_p1_finished')
    ) {
      return { results: [] };
    }

    if (sql.startsWith('INSERT OR IGNORE INTO seasons')) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: seasons');
      }
      const [id, name, starts_at, ends_at] = params as [
        string,
        string,
        number,
        number,
      ];
      if (!this.seasons.has(id)) {
        this.seasons.set(id, {
          id,
          name,
          starts_at,
          ends_at,
          is_active: 1,
        });
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT id FROM seasons WHERE is_active = 1')) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: seasons');
      }
      const active = Array.from(this.seasons.values())
        .filter((s) => s.is_active === 1)
        .sort((a, b) => b.starts_at - a.starts_at);
      return { results: active[0] ? [{ id: active[0].id }] : [] };
    }

    if (sql.startsWith('SELECT id, name, starts_at, ends_at, is_active FROM seasons WHERE is_active = 1')) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: seasons');
      }
      const active = Array.from(this.seasons.values())
        .filter((s) => s.is_active === 1)
        .sort((a, b) => b.starts_at - a.starts_at);
      return { results: active[0] ? [{ ...active[0] }] : [] };
    }

    if (sql.startsWith('SELECT id, trophies, best_trophies, league_id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ ...u }] : [] };
    }

    if (sql.startsWith('SELECT trophies FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ trophies: u.trophies }] : [] };
    }

    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM reward_ledger WHERE user_id = ? AND reason = ? AND created_at >= ?')) {
      const [userId, reason, minCreated] = params as [string, string, number];
      let cnt = 0;
      for (const row of this.rewardLedger.values()) {
        if (row.user_id === userId && row.reason === reason && row.created_at >= minCreated) {
          cnt += 1;
        }
      }
      return { results: [{ cnt }] };
    }

    if (sql.startsWith('UPDATE users SET transcendent_crystals = transcendent_crystals + ?, updated_at = ? WHERE id = ?')) {
      const [deltaCrystals, updatedAt, id] = params as [number, number, string];
      const u = this.users.get(id);
      if (u) {
        u.transcendent_crystals += deltaCrystals;
        u.updated_at = updatedAt;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET trophies = ?, best_trophies = ?, league_id = ?, royal_gold = ?, xp = ?, level = ?, updated_at = ? WHERE id = ?')) {
      const [trophies, best_trophies, league_id, royal_gold, xp, level, updated_at, id] =
        params as [number, number, string, number, number, number, number, string];
      const u = this.users.get(id);
      if (u) {
        u.trophies = trophies;
        u.best_trophies = best_trophies;
        u.league_id = league_id;
        u.royal_gold = royal_gold;
        u.xp = xp;
        u.level = level;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO matches')) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: matches');
      }
      const [
        id,
        mode,
        arena_id,
        season_id,
        p0_user_id,
        p1_user_id,
        winner_team,
        p0_trophy_delta,
        p1_trophy_delta,
        duration_sec,
        finished_at,
      ] = params as [
        string,
        string,
        string,
        string | null,
        string | null,
        string | null,
        number | null,
        number,
        number,
        number,
        number,
      ];
      if (season_id !== null && !this.seasons.has(season_id)) {
        throw new Error('FOREIGN KEY constraint failed');
      }
      if (this.matches.has(id)) {
        throw new Error('UNIQUE constraint failed: matches.id');
      }
      this.matches.set(id, {
        id,
        mode,
        arena_id,
        season_id,
        p0_user_id,
        p1_user_id,
        winner_team,
        p0_trophy_delta,
        p1_trophy_delta,
        duration_sec,
        finished_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('SELECT id, display_name, avatar_id, is_guest, trophies, best_trophies, league_id, level, updated_at FROM users WHERE is_guest = 0 ORDER BY trophies DESC')) {
      const limit = params[0] as number;
      const rows = Array.from(this.users.values())
        .filter((u) => u.is_guest === 0)
        .sort((a, b) => b.trophies - a.trophies || a.updated_at - b.updated_at)
        .slice(0, limit)
        .map((u) => ({ ...u }));
      return { results: rows };
    }

    if (sql.startsWith('SELECT COUNT(*) AS total FROM users WHERE is_guest = 0')) {
      let total = 0;
      for (const u of this.users.values()) {
        if (u.is_guest === 0) total += 1;
      }
      return { results: [{ total }] };
    }

    if (sql.startsWith('SELECT id, display_name, avatar_id, is_guest, trophies, best_trophies, league_id, level, updated_at FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ ...u }] : [] };
    }

    if (sql.startsWith('SELECT COUNT(*) AS higher_count FROM users WHERE is_guest = 0 AND (trophies > ?')) {
      const [trophies, , updatedAt] = params as [number, number, number];
      let higher_count = 0;
      for (const u of this.users.values()) {
        if (
          u.is_guest === 0 &&
          (u.trophies > trophies || (u.trophies === trophies && u.updated_at < updatedAt))
        ) {
          higher_count += 1;
        }
      }
      return { results: [{ higher_count }] };
    }

    if (sql.startsWith('SELECT id, mode, arena_id, season_id, p0_user_id, p1_user_id, winner_team, p0_trophy_delta, p1_trophy_delta, duration_sec, finished_at FROM matches WHERE p0_user_id = ? OR p1_user_id = ?')) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: matches');
      }
      const [u0, u1, limit] = params as [string, string, number];
      const rows = Array.from(this.matches.values())
        .filter((m) => m.p0_user_id === u0 || m.p1_user_id === u1)
        .sort((a, b) => b.finished_at - a.finished_at)
        .slice(0, limit)
        .map((m) => ({ ...m }));
      return { results: rows };
    }

    if (sql.startsWith("SELECT p0_user_id, p1_user_id, finished_at FROM matches WHERE (p0_user_id = ? OR p1_user_id = ?) AND mode = 'ranked'")) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: matches');
      }
      const [u0, u1] = params as [string, string];
      const rows = Array.from(this.matches.values())
        .filter((m) => m.mode === 'ranked' && (m.p0_user_id === u0 || m.p1_user_id === u1))
        .sort((a, b) => b.finished_at - a.finished_at)
        .slice(0, 1)
        .map((m) => ({
          p0_user_id: m.p0_user_id,
          p1_user_id: m.p1_user_id,
          finished_at: m.finished_at,
        }));
      return { results: rows };
    }

    if (sql.startsWith('SELECT id, display_name, avatar_id, league_id FROM users WHERE id IN (')) {
      const idSet = new Set(params as string[]);
      const rows = Array.from(this.users.values())
        .filter((u) => idSet.has(u.id))
        .map((u) => ({
          id: u.id,
          display_name: u.display_name,
          avatar_id: u.avatar_id,
          league_id: u.league_id,
        }));
      return { results: rows };
    }

    if (sql.startsWith("SELECT p0_user_id, p1_user_id FROM matches WHERE (p0_user_id = ? OR p1_user_id = ?) AND mode = 'ranked'")) {
      if (!this.rankedTablesReady) {
        throw new Error('D1_ERROR: no such table: matches');
      }
      const [u0, u1] = params as [string, string];
      const rows = Array.from(this.matches.values())
        .filter((m) => m.mode === 'ranked' && (m.p0_user_id === u0 || m.p1_user_id === u1))
        .sort((a, b) => b.finished_at - a.finished_at);
      return {
        results: rows[0]
          ? [{ p0_user_id: rows[0].p0_user_id, p1_user_id: rows[0].p1_user_id }]
          : [],
      };
    }

    if (sql.startsWith("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE user_id = ? AND reason = 'pve_repeat' AND created_at >= ?")) {
      const [userId, minCreated] = params as [string, number];
      let cnt = 0;
      for (const row of this.rewardLedger.values()) {
        if (row.user_id === userId && row.reason === 'pve_repeat' && row.created_at >= minCreated) {
          cnt += 1;
        }
      }
      return { results: [{ cnt }] };
    }

    if (sql.startsWith('SELECT id, trophies, league_id, xp, level, royal_gold, transcendent_crystals FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return { results: u ? [{ ...u }] : [] };
    }

    if (sql.startsWith('UPDATE users SET royal_gold = ?, transcendent_crystals = ?, xp = ?, level = ?, updated_at = ? WHERE id = ?')) {
      const [royal_gold, transcendent_crystals, xp, level, updated_at, id] =
        params as [number, number, number, number, number, string];
      const u = this.users.get(id);
      if (u) {
        u.royal_gold = royal_gold;
        u.transcendent_crystals = transcendent_crystals;
        u.xp = xp;
        u.level = level;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, energy, updated_at FROM player_pve_energy WHERE user_id = ?')) {
      const [userId] = params as [string];
      const row = this.pveEnergy.get(userId);
      return { results: row ? [{ ...row }] : [] };
    }

    if (sql.startsWith('INSERT INTO player_pve_energy')) {
      const [user_id, energy, updated_at] = params as [string, number, number];
      this.pveEnergy.set(user_id, { user_id, energy, updated_at });
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count FROM player_pve_progress WHERE user_id = ? AND stage_id = ?')) {
      const [userId, stageId] = params as [string, string];
      const row = this.pveProgress.get(`${userId}:${stageId}`);
      return { results: row ? [{ ...row }] : [] };
    }

    if (sql.startsWith('SELECT user_id, stage_id, best_stars, best_time_sec, first_cleared_at, clear_count FROM player_pve_progress WHERE user_id = ?')) {
      const [userId] = params as [string];
      const rows = Array.from(this.pveProgress.values())
        .filter((r) => r.user_id === userId)
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT INTO player_pve_progress')) {
      const [user_id, stage_id, best_stars, best_time_sec, first_cleared_at] =
        params as [string, string, number, number, number | null];
      const key = `${user_id}:${stage_id}`;
      if (this.pveProgress.has(key)) {
        throw new Error('UNIQUE constraint failed: player_pve_progress');
      }
      this.pveProgress.set(key, {
        user_id,
        stage_id,
        best_stars,
        best_time_sec,
        first_cleared_at,
        clear_count: 1,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_pve_progress')) {
      const [best_stars, best_time_sec, first_cleared_at, user_id, stage_id] =
        params as [number, number, number, string, string];
      const key = `${user_id}:${stage_id}`;
      const row = this.pveProgress.get(key);
      if (row) {
        row.best_stars = best_stars;
        row.best_time_sec = best_time_sec;
        row.first_cleared_at = row.first_cleared_at ?? first_cleared_at;
        row.clear_count += 1;
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, quest_id, period_key, progress, updated_at FROM player_quest_progress WHERE user_id = ? AND period_key = ?')) {
      const [userId, periodKey] = params as [string, string];
      const rows = Array.from(this.questProgress.values())
        .filter((r) => r.user_id === userId && r.period_key === periodKey)
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT INTO player_quest_progress')) {
      const [user_id, quest_id, period_key, progress, updated_at] =
        params as [string, string, string, number, number];
      const key = `${user_id}:${quest_id}:${period_key}`;
      if (this.questProgress.has(key)) {
        throw new Error('UNIQUE constraint failed: player_quest_progress');
      }
      this.questProgress.set(key, {
        user_id,
        quest_id,
        period_key,
        progress,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_quest_progress')) {
      const [progress, updated_at, user_id, quest_id, period_key] =
        params as [number, number, string, string, string];
      const key = `${user_id}:${quest_id}:${period_key}`;
      const row = this.questProgress.get(key);
      if (row) {
        row.progress = progress;
        row.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, quest_id, period_key, claimed_at FROM player_quest_claims WHERE user_id = ? AND period_key IN (?, \'permanent\')')) {
      const [userId, periodDate] = params as [string, string];
      const rows = Array.from(this.questClaims.values())
        .filter(
          (r) =>
            r.user_id === userId &&
            (r.period_key === periodDate || r.period_key === 'permanent')
        )
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT INTO player_quest_claims')) {
      const [user_id, quest_id, period_key, claimed_at] =
        params as [string, string, string, number];
      const key = `${user_id}:${quest_id}:${period_key}`;
      if (this.questClaims.has(key)) {
        throw new Error('UNIQUE constraint failed: player_quest_claims');
      }
      this.questClaims.set(key, {
        user_id,
        quest_id,
        period_key,
        claimed_at,
      });
      return { results: [] };
    }

    // Phase 6: Shop & Skins
    if (sql.startsWith('SELECT id, royal_gold, transcendent_crystals FROM users WHERE id = ?')) {
      const userId = params[0] as string;
      const u = this.users.get(userId);
      return {
        results: u
          ? [
              {
                id: u.id,
                royal_gold: u.royal_gold,
                transcendent_crystals: u.transcendent_crystals,
              },
            ]
          : [],
      };
    }

    if (sql.startsWith('UPDATE users SET royal_gold = ?, updated_at = ? WHERE id = ?')) {
      const [royal_gold, updated_at, id] = params as [number, number, string];
      const u = this.users.get(id);
      if (u) {
        u.royal_gold = royal_gold;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE users SET royal_gold = ?, transcendent_crystals = ?, updated_at = ? WHERE id = ?')) {
      const [royal_gold, transcendent_crystals, updated_at, id] =
        params as [number, number, number, string];
      const u = this.users.get(id);
      if (u) {
        u.royal_gold = royal_gold;
        u.transcendent_crystals = transcendent_crystals;
        u.updated_at = updated_at;
      }
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, skin_id, source, acquired_at FROM player_skins WHERE user_id = ?')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerSkins.values())
        .filter((r) => r.user_id === userId)
        .sort((a, b) => a.acquired_at - b.acquired_at || a.skin_id.localeCompare(b.skin_id))
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT OR IGNORE INTO player_skins (user_id, skin_id, source, acquired_at)')) {
      const [user_id, skin_id, source, acquired_at] =
        params as [string, string, string, number];
      const key = `${user_id}:${skin_id}`;
      if (!this.playerSkins.has(key)) {
        this.playerSkins.set(key, { user_id, skin_id, source, acquired_at });
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_skins (user_id, skin_id, source, acquired_at)')) {
      const [user_id, skin_id, source, acquired_at] =
        params as [string, string, string, number];
      const key = `${user_id}:${skin_id}`;
      if (this.playerSkins.has(key)) {
        throw new Error('UNIQUE constraint failed: player_skins');
      }
      this.playerSkins.set(key, { user_id, skin_id, source, acquired_at });
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, card_id, skin_id, updated_at FROM player_equipped_skins WHERE user_id = ?')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerEquippedSkins.values())
        .filter((r) => r.user_id === userId)
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('DELETE FROM player_equipped_skins WHERE user_id = ? AND card_id = ?')) {
      const [user_id, card_id] = params as [string, string];
      this.playerEquippedSkins.delete(`${user_id}:${card_id}`);
      return { results: [] };
    }

    if (sql.startsWith('INSERT OR REPLACE INTO player_equipped_skins (user_id, card_id, skin_id, updated_at)')) {
      const [user_id, card_id, skin_id, updated_at] =
        params as [string, string, string, number];
      this.playerEquippedSkins.set(`${user_id}:${card_id}`, {
        user_id,
        card_id,
        skin_id,
        updated_at,
      });
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, day_key, slot_index, offer_id, purchased_at FROM player_shop_daily_purchases WHERE user_id = ? AND day_key = ?')) {
      const [userId, dayKey] = params as [string, string];
      const rows = Array.from(this.playerShopDailyPurchases.values())
        .filter((r) => r.user_id === userId && r.day_key === dayKey)
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT INTO player_shop_daily_purchases (user_id, day_key, slot_index, offer_id, purchased_at)')) {
      const [user_id, day_key, slot_index, offer_id, purchased_at] =
        params as [string, string, number, string, number];
      const key = `${user_id}:${day_key}:${slot_index}`;
      if (this.playerShopDailyPurchases.has(key)) {
        throw new Error('UNIQUE constraint failed: player_shop_daily_purchases');
      }
      this.playerShopDailyPurchases.set(key, {
        user_id,
        day_key,
        slot_index,
        offer_id,
        purchased_at,
      });
      return { results: [] };
    }

    // Phase 10: Player items (keys & consumables)
    if (
      sql.startsWith('CREATE TABLE IF NOT EXISTS player_items') ||
      sql.startsWith('CREATE INDEX IF NOT EXISTS idx_player_items_user')
    ) {
      return { results: [] };
    }

    if (sql.startsWith('SELECT user_id, item_id, quantity, updated_at FROM player_items WHERE user_id = ?')) {
      const userId = params[0] as string;
      const rows = Array.from(this.playerItems.values())
        .filter((r) => r.user_id === userId)
        .map((r) => ({ ...r }));
      return { results: rows };
    }

    if (sql.startsWith('INSERT INTO player_items (user_id, item_id, quantity, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT')) {
      const [user_id, item_id, updated_at] = params as [string, string, number];
      const key = `${user_id}:${item_id}`;
      const existing = this.playerItems.get(key);
      if (existing) {
        existing.quantity += 1;
        existing.updated_at = updated_at;
      } else {
        this.playerItems.set(key, { user_id, item_id, quantity: 1, updated_at });
      }
      return { results: [] };
    }

    if (sql.startsWith('INSERT INTO player_items (user_id, item_id, quantity, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT')) {
      const [user_id, item_id, quantity, updated_at] = params as [
        string,
        string,
        number,
        number,
      ];
      const key = `${user_id}:${item_id}`;
      const existing = this.playerItems.get(key);
      if (existing) {
        existing.quantity += quantity;
        existing.updated_at = updated_at;
      } else {
        this.playerItems.set(key, { user_id, item_id, quantity, updated_at });
      }
      return { results: [] };
    }

    if (sql.startsWith('UPDATE player_items SET quantity = quantity - 1, updated_at = ? WHERE user_id = ? AND item_id = ?')) {
      const [updated_at, user_id, item_id] = params as [number, string, string];
      const key = `${user_id}:${item_id}`;
      const existing = this.playerItems.get(key);
      if (!existing || existing.quantity - 1 < 0) {
        throw new Error('CHECK constraint failed: player_items.quantity >= 0');
      }
      existing.quantity -= 1;
      existing.updated_at = updated_at;
      return { results: [] };
    }

    throw new Error(`Unhandled SQL in test mock: ${sql}`);
  }
}
