---
name: slop-royale-security
description: Security invariants for Slop Royale's multiplayer engine, Cloudflare Worker/Durable Objects, PWA headers, and the upcoming Accounts, Rewards & Progression architecture. Use whenever touching networking, auth, API endpoints, persistence, or PWA config.
---

# Slop Royale Security Architecture

All networking, PWA, and progression features in Slop Royale MUST obey these invariants.

## 1. Multiplayer Anti-Cheat & State Sanitization

- **Never broadcast raw canonical `GameState`**: Always pass `sanitizeStateForViewer(state, seat.team)` from `packages/shared/src/engine/perspective.ts` before sending `MATCH_START` or `SNAPSHOT` to a player socket.
- **Hidden information**:
  - Opponent `cash`, `hand`, `queue`, `deck`, and `ultimateCharges` are scrubbed to empty/zero.
  - Opponent `stats` are scrubbed until `state.status === 'finished'` (so `MatchEndModal` still works post-match without leaking live damage/economy).
  - Enemy stealthed units (`u.team !== viewerTeam && isUnitStealthed(u)`) are omitted from `units`, and any `targetId` referencing them is cleared.
- **Server-authoritative simulation**: Never trust client-submitted `cash`, `damage`, `winner`, `stats`, or reward payloads. `GameRoomCore` / `GameRoomDO` is the sole authority.

## 2. WebSocket, CORS & API Hardening

- **No blind `Access-Control-Allow-Origin: *`**: Use `withCorsHeaders(request, env)` and `isAllowedOrigin(request, env, requireOriginForWs)` in `packages/worker/src/security.ts`. Reject cross-origin WebSocket upgrades with `403`.
- **Payload & Rate Limits**:
  - WebSocket messages are capped at `4096` bytes (`MAX_WS_MESSAGE_BYTES` in Worker DOs and `maxPayload: 4096` in Node dev server).
  - Per-socket message rate limiting (`SocketRateLimiter`) closes flooding sockets with `1008`.
  - HTTP room creation (`POST /api/rooms`) and lookup (`GET /api/rooms/:code`) enforce IP rate limits (`429 Too Many Requests`).
- **Runtime input validation**: Never call `.trim()` or array methods on unvalidated JSON fields; check `typeof` / `Array.isArray` / `Number.isFinite` first.
- **Room codes & tokens**:
  - Room codes are 6 characters (`generateRoomCode(6)`).
  - Session tokens use 24 random bytes (192 bits) via `crypto.getRandomValues` and are compared using `constantTimeEqual`.

## 3. PWA & HTTP Security Headers

- Maintain `packages/client/public/_headers` AND `applySecurityHeaders` in `packages/worker/src/security.ts`:
  - Strict `Content-Security-Policy` without `script-src 'unsafe-inline'` or `'unsafe-eval'`.
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.
  - `Cache-Control: no-cache, must-revalidate` on `/sw.js` and `/index.html` so PWA updates propagate cleanly.
- **Service Worker cache hygiene**: `navigateFallbackDenylist` in `packages/client/vite.config.ts` MUST exclude `/api` and `/ws` (and future `/auth`). Never cache authenticated API responses in Workbox/CacheStorage.

## 4. Architecture Contract for Accounts, Rewards & Progression

When implementing accounts, currencies, chests, quests, or ranked progression:

1. **Authentication & Sessions**:
   - **NEVER store session tokens, JWTs, or refresh tokens in `localStorage` or `sessionStorage`** (any XSS would leak them).
   - Issue **opaque, random session tokens** (or short-lived signed tokens) stored in `HttpOnly; Secure; SameSite=Lax` (or `Strict`) cookies set by the Worker.
   - Store only a cryptographic hash (`SHA-256`) of the session token in D1/DO storage so a database read leak does not yield usable cookies.
   - Verify `Origin` on every mutating HTTP endpoint (`POST`, `PUT`, `PATCH`, `DELETE`) to block CSRF.

2. **Server-Authoritative Progression & Rewards**:
   - **NEVER accept match results or reward claims from the client** (no `POST /api/match-result`).
   - Award trophies, bronze/gold/gems, XP, and chest slots **directly from `GameRoomDO` -> `Account/Progression` service** when `GameRoomCore` transitions to `'finished'` (using an internal Worker/DO call, never exposed publicly).

3. **Idempotent Economy & Transactions**:
   - Every match reward grant, chest open, shop purchase, or quest claim MUST carry a unique idempotency key (`matchId`, `claimId`, `purchaseId`) enforced by a SQL `UNIQUE` constraint or atomic transaction in D1/DO SQLite to prevent double-spend / replay attacks.
   - Validate all prices, deck ownership, and unit levels server-side before starting a match or deducting currency.
