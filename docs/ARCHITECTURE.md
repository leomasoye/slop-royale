# Slop Royale — Architecture Technique Vivante

> Ce document décrit l'**état réel** du monorepo ainsi que l'**architecture cible** validée.
> Il doit être mis à jour à la fin de chaque phase.

---

## 1. Vue d'Ensemble du Monorepo (État Actuel — Post-Phase 1)

```text
slop royale/
├── packages/
│   ├── shared/     # Moteur déterministe, personnages, decks, protocole WS, tests Vitest
│   ├── worker/     # Cloudflare Worker + Durable Objects (GameRoomDO, MatchmakerDO) + D1 (DB) + Assets
│   ├── client/     # React 19 + Vite PWA + Tailwind v4 + PixiJS 8
│   └── server/     # Serveur Node/Fastify léger (mode LAN dev:node uniquement, sans D1)
├── scripts/        # Scripts de dev (dev.mjs lance dev:worker + dev:client) et génération d'assets
└── .agents/skills/ # Skills métier (DA, Game Feel, Audio, Sécurité, Sprites, Roadmap)
```

### `packages/shared`
- `src/constants.ts` : dimensions arène (`540×840`), rivière (`390..450`), `ArenaMode = 'standard' | 'training'`, ponts fixes (`BRIDGES`, `TRAINING_BRIDGES`), constantes économie combat (`MAX_CASH = 10`, `DECK_SIZE = 4`, `HAND_SIZE = 3`).
- `src/characters/types.ts` & `src/characters/registry.ts` : 11 personnages (`tagi`, `leoy`, `aleix`, `viktor`, `drogon`, `saasha`, `antonn`, `al`, `lantoin`, `elza`, `yso`).
- `src/deck.ts` : validation et normalisation (`sanitizeDeck`), pioche/rotation (`createStartingHandAndQueue`, `rotateHandOnPlay`), decks bot (`generateBotDeck`).
- `src/profile.ts` : types `PlayerProfile` / `AuthMeResponse` / `DeckSlotsPayload` et validateurs purs (`isValidAvatarId`, `validateDisplayName`, `validateUsername`, `validateEmail`, `validatePassword`, `validateDeckSlotsPayload`, `sanitizeDeckSlots`).
- `src/engine/` : moteur modulaire (façade `simulation.ts` + `stepSimulation`) :
  - `state.ts` : initialisation (`createInitialGameState`, `createTower`), prédicats d'état, déploiement (`canPlayCard`, `playCard`, `stepPendingDeploys`, `cleanupDeadUnits`).
  - `movement.ts` : pathing ponts (`getNavigationTarget`, `isOnAnyBridgeX`), séparation/limites (`resolveUnitSeparationAndBounds`), knockback et déplacement.
  - `combat.ts` : ciblage (`acquireUnitTarget`, `acquireHealTarget`, `findSecondaryTargetsInRange`), dégâts/soins, pounce, tours (`stepTowers`), projectiles (`stepProjectiles`).
  - `ultimates.ts` : activation et effets spéciaux (`activateUltimate`, `canActivateUltimate`, `getUltimateTargetUnit`, `triggerAntonnLightning`).
  - `zones.ts` : zones actives (`stepZones` — vortex de Lantoin, blizzard d'Elza).
  - `winCondition.ts` : horloge/bronze (`stepClockAndCash`) et conditions de victoire/mort subite (`evaluateWinConditions`).
- `src/engine/bot.ts` (**1 632 lignes**) : IA 4 difficultés (`chill`, `normal`, `hard`, `god`). **Point d'attention** : contient 5 références directes à `BRIDGES[0]` / `BRIDGES[1]` à remplacer en Phase 3.
- `src/engine/perspective.ts` :
  - `sanitizeStateForViewer(state, viewerTeam)` : masque l'économie/main/deck/stats adverses et les unités camouflées.
  - `toDisplayState(state, viewerTeam)` / `toCanonicalPoint(...)` : miroir vertical pour le joueur 1. Tout nouvel élément spatial devra y être miroité.
- `src/net/GameRoomCore.ts` : machine à états de salon (`waiting` → `countdown` → `playing` → `finished`), ticks 20 Hz (`TICK_MS = 50`), reconnexion par jeton 192 bits, `userId` associé à chaque siège (`getSeatUserId`).
- `src/protocol.ts` : messages WS `ClientMessage` / `ServerMessage`, `RoomMode = 'private' | 'quick'`.
- `tests/` : suite Vitest (`deck.test.ts`, `perspective.test.ts`, `profile.test.ts`, `simulation.test.ts`).

### `packages/worker`
- `wrangler.jsonc` : `ASSETS` (`run_worker_first: ["/ws", "/ws/*", "/api/*", "/health"]`), Durable Objects SQLite `GameRoomDO` et `MatchmakerDO`, binding D1 `DB` (`slop-royale-db`, `migrations_dir: "migrations"`).
- `src/env.ts` : `Env` inclut `DB: D1Database`.
- `migrations/` :
  - `0001_init.sql` : table `schema_meta`.
  - `0002_accounts.sql` : tables `users`, `auth_credentials`, `sessions`, `player_decks` (`schema_version = '0002_accounts'`).
- `src/auth/` :
  - `crypto.ts` : PBKDF2-SHA256 (100 000 itérations, sel 16 octets), tokens opaques 256 bits, hash `SHA-256`, `constantTimeEqual`.
  - `cookies.ts` : cookie `slop_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`).
  - `service.ts` : création invité + migration decks, liaison compte, inscription/connexion, sessions D1 (hash `SHA-256` uniquement), mise à jour profil/decks.
  - `routes.ts` : endpoints `/api/auth/me`, `/api/auth/guest`, `/api/auth/bind`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/profile`, `/api/profile/decks` avec `Cache-Control: no-store, private`, contrôle `Origin` strict et rate limiting IP.
- `src/index.ts` : routeur HTTP/WS (`/health`, `/api/auth/*`, `/api/profile*`, `POST /api/rooms`, `GET /api/rooms/:code`, `/ws/room/:code`, `/ws/matchmaking`, fallback `ASSETS`). Résout `slop_session` et injecte l'en-tête interne `X-Slop-User-Id` sur les upgrades WebSocket.
- `src/GameRoomDO.ts` : enveloppe Durable Object avec hibernation WS (`serializeAttachment`), conservation de `userId` (`X-Slop-User-Id`), et persistance SQLite locale de la room (`room_meta`).
- `src/MatchmakerDO.ts` : file unique FIFO (`quick`) en mémoire/attachments WS avec conservation de `userId`.
- `src/security.ts` : CSP stricte, CORS vérifié par `Origin` (`Access-Control-Allow-Credentials: true`), `isValidMutationOrigin` sur mutations HTTP, `SocketRateLimiter`, `checkHttpRateLimit`, taille max WS `4096` octets.
- `tests/` : suite Vitest (`auth.crypto.test.ts`, `auth.security.test.ts`, `auth.routes.test.ts`).

### `packages/client`
- `src/App.tsx` : chef d'orchestre léger (~380 lignes) combinant les hooks métier, la boucle `requestAnimationFrame` et le HUD d'arène.
- `src/hooks/` :
  - `matchTypes.ts` (`MatchMode`, `HudSnapshot`, `extractHud`)
  - `useLocalMatch.ts` (Solo IA & Entraînement)
  - `useOnlineMatch.ts` (cycle `MultiplayerClient`, matchmaking, reconnexion, `StateInterpolator`)
  - `useArenaInput.ts` (sélection, drag/drop cartes, preview ghost, feedback invalide)
- `src/context/ProfileContext.tsx` : bootstrap `/api/auth/me` + création invité sans friction, migration `slop_royale_decks_v1`, synchronisation cloud des 3 decks et du profil, repli hors-ligne.
- `src/ui/LobbyShell.tsx` & `src/ui/LobbyOverlay.tsx` : shell de navigation par onglets (**Bataille · Cartes · Solo PvE · Classement · Profil**) en Obsidienne & Or Forgé Hextech.
- `src/ui/DeckWorkshop.tsx`, `src/ui/CardsTabView.tsx` & `src/ui/DeckBuilderModal.tsx` : atelier de deck unifié (inline dans l'onglet Cartes avec stats détaillées et auto-synchro cloud, et modale dans `OnlineRoomModal`).
- `src/ui/ProfileBanner.tsx`, `src/ui/ProfileTabView.tsx` & `src/ui/AccountAuthModal.tsx` : bandeau profil dans le lobby, vue Profil complète (niveau, trophées, Or Royal, Cristaux, synchro decks) et modal Liaison/Connexion/Édition.
- `src/game/ArenaRenderer.ts` (**1 772 lignes**) : rendu PixiJS 8 de l'arène, tours, unités, jauges, effets de gel temporel. Précharge toutes les textures au `mount()`.
- `src/game/VfxLayer.ts`, `src/game/UnitSpriteFactory.ts`, `src/audio/AudioEngine.ts` : VFX encrés, sprites et foley Web Audio.
- `src/net/apiBase.ts`, `src/net/authApi.ts`, `src/net/MultiplayerClient.ts` & `src/net/StateInterpolator.ts` : API auth/profil (`credentials: 'include'`), gestion WS room + matchmaking, heartbeat, reconnexion.
- `src/storage/deckStorage.ts` : cache local des 3 slots de decks en `localStorage` (`slop_royale_decks_v1`).
- `vite.config.ts` : PWA Workbox avec `navigateFallbackDenylist: [/^\/api\//, /^\/ws/, /^\/health/, /^\/auth/]`.

### `packages/server`
- Serveur Fastify + `ws` utilisé uniquement via `npm run dev:node` pour tests LAN locaux. N'hébergera pas D1 ni la progression.

---

## 2. Architecture Cible (Phases 0 à 6)

```text
[Client React + PixiJS PWA]
   │  HTTPS (Cookies HttpOnly) + WSS
   ▼
[Cloudflare Worker (packages/worker)]
   ├── /api/auth/*       ──► AuthService (SHA-256 sessions, PBKDF2 passwords) ──► D1 (DB)
   ├── /api/profile/*    ──► ProfileService ───────────────────────────────────► D1 (DB)
   ├── /api/cards/*      ──► ProgressionService (idempotent via reward_ledger) ► D1 (DB)
   ├── /api/chests/*     ──► ProgressionService (coffre bois quotidien + loot) ─► D1 (DB)
   ├── /api/leaderboard  ──► RankedQueryService ───────────────────────────────► D1 (DB)
   ├── /api/pve/*        ──► PvEStageService + GameRoomDO (mode 'pve') ────────► D1 (DB)
   ├── /ws/matchmaking   ──► MatchmakerDO (files 'quick' et 'ranked')
   └── /ws/room/:code    ──► GameRoomDO (modes 'private'|'quick'|'ranked'|'pve')
                                └── Fin de match ──► ProgressionService.finalizeMatch() ──► D1 (DB)
```

---

## 3. Invariants Non Négociables

- **Sécurité** (`.agents/skills/slop-royale-security/SKILL.md`) :
  - Jamais de token/JWT en `localStorage` ou `sessionStorage` : cookies `HttpOnly; Secure; SameSite=Lax` uniquement, hash `SHA-256` en base D1.
  - Aucun endpoint client pour déclarer un résultat de match ou une récompense : seul `GameRoomDO` en interne déclenche `ProgressionService.finalizeMatch`.
  - Toute opération économique utilise une clé d'idempotence `UNIQUE` dans `reward_ledger`.
  - `sanitizeStateForViewer` obligatoire avant chaque envoi réseau.
- **Direction Artistique & Game Feel** (`.agents/skills/slop-royale-art-direction/`, `slop-royale-game-feel/`, `slop-royale-audio-craft/`, `anti-slop-visual-audit/`) :
  - Monnaie en combat : **Pièces de Bronze** uniquement.
  - Monnaies méta : **Or Royal** (améliorations/achats) et **Cristaux Transcendants** (usage rare/élite).
  - Typographie `Cinzel` (`font-royal`) + `Plus Jakarta Sans` / `Crimson Pro`, matériaux Obsidienne & Or Forgé Hextech.
