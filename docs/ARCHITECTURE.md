# Slop Royale — Architecture Technique Vivante

> Ce document décrit l'**état réel** du monorepo ainsi que l'**architecture cible** validée.
> Il doit être mis à jour à la fin de chaque phase.

---

## 1. Vue d'Ensemble du Monorepo (État Actuel — Post-Phase 6)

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
- `src/constants.ts` : dimensions arène (`540×840`), rivière (`390..450`), `ArenaMode = 'standard' | 'training'`, ponts fallback (`BRIDGES`, `TRAINING_BRIDGES`) et `getArenaBridges(arenaIdOrMode)` / `getArenaRiverBounds(arenaIdOrMode)`, constantes économie combat (`MAX_CASH = 10`, `DECK_SIZE = 4`, `HAND_SIZE = 3`).
- `src/arenas/` : `types.ts` & `registry.ts` (`ARENA_REGISTRY` — 17 arènes incluant `shailud_dunes`, `kraken_maelstrom`, `leviathan_trench`, `toxic_jungle`, `arebola_grove`, `dark_forest`, `oscureov_abyss` et `snowy_peaks` ; `riverKind` étendu à `'acid'` et `'ice'` ; règles de hazards incluant `boss_slam`, `rock_rain`, `sandstorm`, `sand_tornado`, `sand_gust`, `whirlpool`, `abyss_geyser`, `ink_cloud`, `tentacle_whip`, `toxic_spore_cloud`, `root_eruption`, `eclipse_mist`, `shadow_rift` et `blizzard_gust`, thèmes visuels et `resolveVersusArenaId`).
- `src/characters/types.ts` & `src/characters/registry.ts` : 15 personnages (`tagi`, `leoy`, `aleix`, `viktor`, `drogon`, `saasha`, `antonn`, `al`, `lantoin`, `elza`, `yso`, `pauwl`, `eeve`, `batys`, `samael`) enrichis avec `starterCard`, `unlockArenaId` et `STARTER_CARD_IDS`.
- `src/pve/` : `types.ts`, `enemies.ts` (`PVE_ENEMY_REGISTRY` incluant `shailud`, `dune_viper`, `sand_vulture`, `kraken`, `kraken_tentacle`, `leviathan`, `leviathan_coil`, la flotte/faune abyssale, le bestiaire complet du Monde 4 : `acid_mantis`, `venom_hornet`, `plague_beetle`, `jungle_cobra`, `spore_toad`, `carnivorous_plant`, `arebola`, `arebola_pod`, `vampire_bat`, `shadow_stalker`, `dusk_wisp`, `night_treant`, `eclipse_totem`, `oscureov`, `oscureov_clone`, et le bestiaire du Monde 5 : `snow_goat`, `snowman_thrower`, `frost_yeti`, `ice_hawk`, `frost_obelisk`), `stages.ts` (10 chapitres / 43 niveaux actifs dont Monde 3A « Désert des Ruines » 8 niveaux, Monde 3B « Archipel des Abysses » 10 niveaux avec anneaux dorsaux destructibles sur Leviratr, Monde 4 « Jungle Toxique » 8 niveaux, Monde 5 « Sommets Enneigés » ouvert sur ses 5 premiers niveaux équilibrés sur 7 prévus sans boss final, plus chapitres à venir 6A « Terres de Feu », 6B « Plaines Nuageuses », Monde Final 7 « Univers Stellaire » et Monde Bonus « Sanctuaire Astral » ; `computePveStars`, `isPveChapterCompleted`, `isPveChapterUnlocked`, `isPveStageUnlocked`, `PVE_DAILY_REPEAT_REWARD_CAP = 8`).
- `src/balance/` : `types.ts` & `simulator.ts` (simulateur Monte-Carlo d'équilibrage PvP Bot-vs-Bot déterministe : `enumerateAllDecks`, `buildDeckPool`, `simulateVersusMatch`, `sampleMatchPairTasks`, `simulateMatchPairChunk`, `aggregateBalanceReport`, `runBalanceSimulation`, `simulateHeadToHead`, `computeStaticBreakpoints` — pilotable en multi-thread via `scripts/sim-balance.mjs` / `npm run sim:balance`).
- `src/quests/` : `types.ts` & `registry.ts` (`QUEST_REGISTRY` : 4 quêtes journalières réinitialisées à 00:00 UTC + 6 chaînes d'exploits permanents adaptatifs à 21 paliers via `MILESTONE_CHAINS` et `resolveActiveMilestoneQuests`, `isDifficultyAtLeast`).
- `src/progression/` : types (`types.ts`), courbes (`scaling.ts` — XP joueur `1..15`, PV/dégâts tour, stats cartes `1..10` × `1.08^(lv-1)`, coûts d'amélioration, coffres de paliers) et compétitif (`ranked.ts` — 6 ligues Bois → Transcendante avec caps de niveau, calcul Elo/trophées, sélection d'arène par moyenne de trophées, fenêtres matchmaking `±100/±250/±500`, anti-rematch 30 s).
- `src/skins/` : `types.ts` & `registry.ts` (`SKIN_REGISTRY` — `aleix_dark_arc`, `viktor_unhooded`, `elza_silver_frost`, `saasha_scarlet`, `pauwl_abyssal_pirate`, `al_homeland_bastion`, `yso_shadow_panther`, résolution portraits `resolveCardPortraitArt`, sprites `resolveUnitSpriteUrls`, et validation `sanitizeEquippedSkins`).
- `src/shop/` : `types.ts` & `generator.ts` (`generateDailyShopOffers` déterministe par jour UTC et joueur, `resolveShopSkinCatalog` avec masquage `hiddenUntilOwned`).
- `src/deck.ts` : validation et normalisation (`isValidDeck(deck, ownedCardIds?)`, `sanitizeDeck(deck, ownedCardIds?)`), pioche/rotation (`createStartingHandAndQueue`, `rotateHandOnPlay`), decks bot (`generateBotDeck`).
- `src/profile.ts` : types `PlayerProfile` (incluant `cards`, `dailyChest`, `unopenedChests`) / `AuthMeResponse` / `DeckSlotsPayload` et validateurs purs (`validateDeckSlotsPayload` avec vérification d'ownership).
- `src/engine/` : moteur modulaire (façade `simulation.ts` + `stepSimulation`) supportant `arenaId`, `arenaSeed`, `hazards`, `cardLevels`, `playerLevels` et `normalizeLevels` dans `createInitialGameState` :
  - `state.ts` : initialisation (`createInitialGameState`, `createTower`), prédicats d'état, déploiement (`canPlayCard`, `playCard`, `stepPendingDeploys`, `cleanupDeadUnits`).
  - `movement.ts` : pathing multi-ponts dynamique (`getNavigationTarget`, `isOnAnyBridgeX` via `getArenaDef(state.arenaId)`), séparation/limites (`resolveUnitSeparationAndBounds`), knockback et déplacement.
  - `combat.ts` : ciblage (`acquireUnitTarget`, `acquireHealTarget`, `findSecondaryTargetsInRange`), dégâts/soins, pounce, tours (`stepTowers`), projectiles (`stepProjectiles`).
  - `ultimates.ts` : activation et effets spéciaux (`activateUltimate`, `canActivateUltimate`, `getUltimateTargetUnit`, `triggerAntonnLightning`).
  - `zones.ts` : zones actives (`stepZones` — vortex de Lantoin, blizzard d'Elza).
  - `hazards.ts` : moteur déterministe de hazards environnementaux (`nextHazardRandom` PRNG Mulberry32 sur `arenaSeed`, cycle `telegraph` 1.8 s → `active` → `expired`, `lava_surge`, `meteor_strike`, `frost_storm`, `arcane_lightning`, `boss_slam`, `rock_rain`).
  - `waveDirector.ts` & `bossAi.ts` : directeur de vagues PvE (`stepWaveDirector`, incluant `stepPlantHuntDirector` pour l'éclosion progressive de plantes carnivores et les hordes continues) et IA de Grand Boss multi-phases (`stepBossAi` avec phases configurables, invocation de sbires par palier de PV `hpDropSpawn`, `boss_slam` et `rock_rain`).
  - `winCondition.ts` : horloge/bronze (`stepClockAndCash`) et conditions de victoire/mort subite/PvE (`evaluateWinConditions`).
- `src/engine/bot.ts` : IA 4 difficultés (`chill`, `normal`, `hard`, `god`), sélection dynamique de ponts (`getNearestBridge`, `getOppositeBridge`, `getBridgeForLane` pour 1, 2 ou 3+ ponts) et évitement des hazards (`isPositionHazardousForCard`, `findSafeDeployPosition`).
- `src/engine/perspective.ts` :
  - `sanitizeStateForViewer(state, viewerTeam)` : masque l'économie/main/deck/stats adverses et les unités camouflées.
  - `toDisplayState(state, viewerTeam)` / `toCanonicalPoint(...)` : miroir vertical pour le joueur 1 (incluant `hazards`).
- `src/net/GameRoomCore.ts` : machine à états de salon (`waiting` → `countdown` → `playing` → `finished`), ticks 20 Hz (`TICK_MS = 50`), reconnexion par jeton 192 bits, `userId` associé à chaque siège (`getSeatUserId`), sélection d'arène `arenaId` (`setArena`) + `arenaSeed` aléatoire au démarrage, filtrage de deck par `SeatProgression`, `normalizeLevels` (désactivé en `ranked`), plafonds `cardLevelCap` / `playerLevelCap` par ligue, `matchSeq` et désactivation de `REMATCH_VOTE` en `ranked`/`pve`.
- `src/protocol.ts` : messages WS `ClientMessage` / `ServerMessage` (incluant `arenaId`, `SET_ARENA`, `QUEUE_JOIN.mode`, `levelCap`, `MATCH_REWARDS`), `RoomMode = 'private' | 'quick' | 'ranked' | 'pve'`, `QueueMode = 'quick' | 'ranked'`.
- `tests/` : suite Vitest (`arenas.test.ts`, `balance.test.ts`, `deck.test.ts`, `perspective.test.ts`, `profile.test.ts`, `progression.test.ts`, `pve.test.ts`, `quests.test.ts`, `ranked.test.ts`, `simulation.test.ts`).

### `packages/worker`
- `wrangler.jsonc` : `ASSETS` (`run_worker_first: ["/ws", "/ws/*", "/api/*", "/health"]`), Durable Objects SQLite `GameRoomDO` et `MatchmakerDO`, binding D1 `DB` (`slop-royale-db`, `migrations_dir: "migrations"`).
- `src/env.ts` : `Env` inclut `DB: D1Database`.
- `migrations/` :
  - `0001_init.sql` : table `schema_meta`.
  - `0002_accounts.sql` : tables `users`, `auth_credentials`, `sessions`, `player_decks`.
  - `0003_progression.sql` : tables `player_cards`, `player_chests`, `player_daily_claims`, `reward_ledger` (`schema_version = '0003_progression'`).
  - `0004_ranked.sql` : tables `seasons`, `matches` (seed `season-1`), index `idx_users_trophies_rank`, `idx_matches_p0_finished`, `idx_matches_p1_finished` (`schema_version = '0004_ranked'`).
  - `0005_pve.sql` : table `player_pve_progress`, index `idx_pve_progress_user` (`schema_version = '0005_pve'`).
  - `0006_quests.sql` : tables `player_quest_progress`, `player_quest_claims` (`schema_version = '0006_quests'`).
  - `0007_shop_skins.sql` : tables `player_skins`, `player_equipped_skins`, `player_shop_daily_purchases` (`schema_version = '0007_shop_skins'`).
  - `0008_legendary_chest.sql` : extension de la contrainte `CHECK` de `player_chests` pour `'crystal'` et `'legendary'` (`schema_version = '0008_legendary_chest'`).
  - `0010_player_items.sql` : table `player_items` (clés royales `upgrade_key`, `choice_key`, `crystal_key` avec contrainte `CHECK (quantity >= 0)`, `schema_version = '0010_player_items'`).
- `src/progression/` :
  - `loot.ts` : tables de loot pondérées (`wooden`, `silver`, `gold`, `obsidian`) via `crypto.getRandomValues`.
  - `service.ts` : `claimDailyWoodenChest`, `openPlayerChest`, `upgradePlayerCard`, `grantChest`, `getPlayerMatchProgression`, `finalizeMatch` (idempotent via `match:<roomCode>:<matchSeq>`, trophées/ligues/coffres/cristaux de promotion en `ranked`, bonus journalier plafonné en `quick`).
  - `routes.ts` : endpoints `GET /api/progression`, `POST /api/chests/daily/claim`, `POST /api/chests/:id/open`, `POST /api/cards/:cardId/upgrade` avec `Origin` strict, cookies `HttpOnly`, et rate limiting IP.
- `src/pve/` :
  - `service.ts` : `getPlayerPveStages`, `canUserStartPveStage`, `finalizePveStage` (1re victoire idempotente via `pve-first-clear:<userId>:<stageId>` avec Or Royal, Cristaux Transcendants, XP et Coffre, plus répétitions plafonnées/jour).
  - `routes.ts` : endpoints `GET /api/pve/stages` et `POST /api/pve/start` (auth obligatoire, `Origin` strict, rate limiting IP, allocation `GameRoomDO` en mode `'pve'`).
- `src/quests/` :
  - `service.ts` : `getPlayerQuests`, `recordMatchQuestProgress` (hooké dans `finalizeMatch` et `finalizePveStage`), `claimQuestReward` (idempotent via `quest-claim:<userId>:<questId>:<periodKey>`, supporte `reward.skinId`).
  - `routes.ts` : endpoints `GET /api/quests`, `POST /api/quests/solo-report`, `POST /api/quests/:questId/claim` avec `Origin` strict, cookies `HttpOnly`, et rate limiting IP.
- `src/shop/` :
  - `service.ts` : `getPlayerShop`, `buyDailyShopOffer` (idempotent `shop-daily:<userId>:<YYYY-MM-DD>:<slotIndex>`), `buyShopSkin` (idempotent `shop-skin:<userId>:<skinId>`), `equipPlayerSkin`, `grantPlayerSkin`.
  - `routes.ts` : endpoints `GET /api/shop`, `POST /api/shop/daily/:slotIndex/buy`, `POST /api/shop/skins/:skinId/buy`, `POST /api/skins/:cardId/equip` avec `Origin` strict, cookies `HttpOnly`, et rate limiting IP.
- `src/ranked/` :
  - `service.ts` : `getActiveSeason`, `getLeaderboard` (Top 100 + rang exact), `getMatchHistory` (20 derniers matchs), `getPlayerRankedQueueInfo`.
  - `routes.ts` : endpoints `GET /api/leaderboard` et `GET /api/matches/history` avec `Cache-Control: no-store, private` et rate limiting IP.
- `src/auth/` :
  - `crypto.ts` : PBKDF2-SHA256 (100 000 itérations, sel 16 octets), tokens opaques 256 bits, hash `SHA-256`, `constantTimeEqual`.
  - `cookies.ts` : cookie `slop_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`).
  - `service.ts` : création invité + migration decks, liaison compte, inscription/connexion, sessions D1 (hash `SHA-256` uniquement), mise à jour profil/decks.
  - `routes.ts` : endpoints `/api/auth/me`, `/api/auth/guest`, `/api/auth/bind`, `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/profile`, `/api/profile/decks` avec `Cache-Control: no-store, private`, contrôle `Origin` strict et rate limiting IP.
- `src/index.ts` : routeur HTTP/WS (`/health`, `/api/auth/*`, `/api/profile*`, `/api/progression`, `/api/chests/*`, `/api/cards/*`, `/api/leaderboard`, `/api/matches/history`, `POST /api/rooms`, `GET /api/rooms/:code`, `/ws/room/:code`, `/ws/matchmaking`, fallback `ASSETS`). Résout `slop_session` et injecte l'en-tête interne `X-Slop-User-Id` sur les upgrades WebSocket.
- `src/GameRoomDO.ts` : enveloppe Durable Object avec hibernation WS (`serializeAttachment`), conservation de `userId` (`X-Slop-User-Id`), vérification d'ownership des cartes via `getPlayerMatchProgression`, plafonds `cardLevelCap`/`playerLevelCap` et `expectedUserIds` en `ranked`, appel interne à `finalizeMatch` à la fin du duel + envoi `MATCH_REWARDS`, et persistance SQLite locale de la room (`room_meta`).
- `src/MatchmakerDO.ts` : files séparées `quick` (FIFO) et `ranked` (appariement par trophées à fenêtre élargie `±100/±250/±500`, `alarm()` toutes les 2 s, anti-rematch consécutif 30 s via table SQLite `recent_opponents`, validation d'ownership du deck, sélection d'arène & cap par ligue).
- `src/security.ts` : CSP stricte, CORS vérifié par `Origin` (`Access-Control-Allow-Credentials: true`), `isValidMutationOrigin` sur mutations HTTP, `SocketRateLimiter`, `checkHttpRateLimit`, taille max WS `4096` octets.
- `tests/` : suite Vitest (`auth.crypto.test.ts`, `auth.security.test.ts`, `auth.routes.test.ts`, `progression.routes.test.ts`, `pve.routes.test.ts`, `quests.routes.test.ts`, `ranked.routes.test.ts`).

### `packages/client`
- `src/App.tsx` : chef d'orchestre léger (~380 lignes) combinant les hooks métier, la boucle `requestAnimationFrame` et le HUD d'arène.
- `src/hooks/` :
  - `matchTypes.ts` (`MatchMode`, `HudSnapshot`, `extractHud`)
  - `useLocalMatch.ts` (Solo IA & Entraînement)
  - `useOnlineMatch.ts` (cycle `MultiplayerClient`, matchmaking, reconnexion, `StateInterpolator`)
  - `useArenaInput.ts` (sélection, drag/drop cartes, preview ghost, feedback invalide)
- `src/context/ProfileContext.tsx` : bootstrap `/api/auth/me` + création invité sans friction, migration `slop_royale_decks_v1`, synchronisation cloud des 3 decks et du profil, repli hors-ligne.
- `src/ui/LobbyShell.tsx` & `src/ui/LobbyOverlay.tsx` : shell jeu mobile centré (`max-w-[548px]` sur desktop, plein écran `100dvh` sur mobile) avec header permanent (Or Royal, Cristaux Transcendants, Mute, Profil), barre de navigation à 4 onglets (**Bataille · Cartes · Boutique · Solo**), accès rapides **Coffres** & **Quêtes** et modales dédiées (`RoyalSheetModal`).
- `src/ui/MobileMenuPrimitives.tsx` & `src/ui/WorldArt.tsx` : primitives visuelles du menu hors-combat (`Flourish`, `ArtworkFrame`, `SegmentedControl`, `ScreenHeading`, `ArchChampCard`, `RoyalSheetModal`) et illustrations SVG vectorielles des 6 mondes PvE.
- `src/ui/ShopTabView.tsx` : Boutique Royale avec sous-onglets **Offres du jour** (Or Royal + timer UTC) et **Apparences** (portrait, aperçu sprite en combat et achat/équipement direct).
- `src/ui/PveTabView.tsx`, `src/ui/PveUpcomingWorldPanel.tsx` & `src/ui/PveHudBanner.tsx` : bannière illustrée du monde actif (`WorldArt`) + modale **Atlas des mondes** (10 chapitres dont embranchements 3A/3B et 6A/6B, Monde 5 ouvert sur 5 niveaux sur 7, Monde Final 7 et Monde Bonus à étoiles), chemin sinueux d'étapes avec modale de briefing de mission, et HUD PvE en combat.
- `src/ui/RankedTabView.tsx` & `src/ui/LeagueBadge.tsx` : modale **Classement** (Top 100 + rang exact, Route des Ligues & Arènes, Historique des 20 derniers matchs) et écussons héraldiques par ligue.
- `src/ui/MatchEndModal.tsx` : récapitulatif post-match avec MVP, stats comparatives, delta de trophées animé, bannière Promotion, Or Royal/XP et ouverture instantanée de coffre gagné.
- `src/ui/ArenaSelector.tsx` & `src/ui/OnlineRoomModal.tsx` : sélecteur d'arène pour **Solo vs IA** et **Salon Privé** (hôte modifiable en attente, invité en lecture seule).
- `src/ui/CardsTabView.tsx`, `src/ui/ChampionSheetModal.tsx`, `src/ui/DeckWorkshop.tsx` & `src/ui/DeckBuilderModal.tsx` : onglet **Cartes** (**Mes decks** / **Champions** avec cartes en arche, tris multi-critères et défilement fluide), **Fiche Champion** en modale (`Combat`, `Deck & Niv.`, `Skins`), et atelier modal pour les salons privés.
- `src/ui/ChestShelfWidget.tsx`, `src/ui/ChestOpeningModal.tsx` & `src/ui/CurrencyIcons.tsx` : Coffre en Bois Quotidien, réserve de coffres à ouverture instantanée, animation de révélation carte par carte, icônes Or Royal & Cristaux Transcendants.
- `src/ui/ProfileBanner.tsx`, `src/ui/ProfileTabView.tsx`, `src/ui/QuestsBannerWidget.tsx`, `src/ui/QuestsTabView.tsx` & `src/ui/AccountAuthModal.tsx` : bandeau profil avec Or Royal, Cristaux et barre XP dans le lobby, encart Quêtes Royales sous le profil, page dédiée Quêtes (journalières avec timer UTC + exploits permanents), vue Profil complète et modal Liaison/Connexion/Édition.
- `src/game/ArenaRenderer.ts`, `src/game/SandwormRenderer.ts`, `src/game/SandTornadoRenderer.ts`, `src/game/KrakenRenderer.ts`, `src/game/LeviathanRenderer.ts`, `src/game/ArebolaRenderer.ts` & `src/game/OscureovRenderer.ts` : rendu PixiJS 8 de l'arène piloté par `arenaId` (`getArenaDef`), **préchargement lazy** des seules textures de l'arène jouée, rendu thématique `riverKind` (`water`/`lava`/`ice`/`void`/`acid`/`none`), ponts variables, zones de hazards (`telegraph` + `active`, dont tornades de sable organiques à pistes au sol via `SandTornadoRenderer`), voile d'ombre temporaire d'Oscureov (`OscureovRenderer`) et renderers dédiés des Grands Boss (Shailud, Krakosp, Leviratr, Arebola et Oscureov).
- `src/game/VfxLayer.ts`, `src/game/UnitSpriteFactory.ts`, `src/audio/AudioEngine.ts` : VFX encrés (incluant `hazard_impact`), sprites et foley Web Audio (incluant coffres, améliorations, télégraphes et impacts de hazards).
- `src/net/apiBase.ts`, `src/net/authApi.ts`, `src/net/progressionApi.ts`, `src/net/pveApi.ts`, `src/net/questsApi.ts`, `src/net/rankedApi.ts`, `src/net/MultiplayerClient.ts` & `src/net/StateInterpolator.ts` : API auth/profil/progression/pve/quests/ranked (`credentials: 'include'`), gestion WS room + matchmaking (`quick`/`ranked`), `MATCH_REWARDS`, heartbeat, reconnexion.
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
