# Phase 1 — Profils Joueurs, Comptes & Authentification Sécurisée

> **Prérequis** : Phase 0 | **Statut** : `[x]`

## Objectif
Donner à chaque joueur un profil persistant côté serveur (pseudo, avatar/blason, decks synchronisés, stats) avec création d'invité sans friction et liaison de compte pour ne jamais perdre sa progression.

## Scope IN
1. **Schéma D1 (`0002_accounts.sql`)** :
   - `users (id TEXT PK, display_name TEXT, avatar_id TEXT, is_guest INTEGER, trophies INTEGER DEFAULT 0, best_trophies INTEGER DEFAULT 0, league_id TEXT DEFAULT 'wooden', xp INTEGER DEFAULT 0, level INTEGER DEFAULT 1, royal_gold INTEGER DEFAULT 0, transcendent_crystals INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER)`
   - `auth_credentials (user_id TEXT PK, username_lower TEXT UNIQUE, email_lower TEXT UNIQUE, password_hash TEXT, password_salt TEXT, updated_at INTEGER)`
   - `sessions (token_hash TEXT PK, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER, last_seen_at INTEGER)`
   - `player_decks (user_id TEXT, slot_index INTEGER, cards_json TEXT, is_active INTEGER, updated_at INTEGER, PRIMARY KEY (user_id, slot_index))`
2. **Sécurité Auth (`packages/worker/src/auth/`)** :
   - **Jamais de token/JWT en `localStorage` ou `sessionStorage`** : cookie `slop_session` en `HttpOnly; Secure; SameSite=Lax; Path=/`.
   - Stockage exclusif du hash `SHA-256` du token dans `sessions`.
   - Mots de passe hachés en **PBKDF2-SHA256** (100 000 itérations via `crypto.subtle`, sel aléatoire 16 octets).
   - Vérification stricte de l'en-tête `Origin` sur tous les endpoints mutateurs (`POST`, `PATCH`, `DELETE`).
   - Rate limit IP sur `/api/auth/login`, `/api/auth/register`, `/api/auth/guest`.
3. **Endpoints API (`packages/worker/src/index.ts`)** :
   - `GET /api/auth/me` : retourne le profil courant (ou `{ authenticated: false }`).
   - `POST /api/auth/guest` : crée un invité + cookie session (et importe les decks `localStorage` envoyés si valides).
   - `POST /api/auth/bind` : lie un compte invité à un `username` + `password` (et `email` optionnel) sans perdre son `userId`.
   - `POST /api/auth/login` & `POST /api/auth/logout`.
   - `PATCH /api/profile` : modifier `displayName`, `avatarId`, et `PUT /api/profile/decks` pour sauvegarder les 3 slots.
4. **Identité vérifiée sur WebSocket** :
   - Lors de l'upgrade `/ws/room/*` et `/ws/matchmaking`, le Worker lit le cookie `slop_session`, résout `userId` en D1 et le transmet au Durable Object via en-tête interne `X-Slop-User-Id` (jamais fourni par le client).
5. **Client (`packages/client`)** :
   - `vite.config.ts` : ajouter `/^\/auth/` dans `navigateFallbackDenylist` + proxy `/auth` si utilisé.
   - `ProfileContext` : charge `/api/auth/me` au démarrage, crée automatiquement une session invité si nécessaire, migre `slop_royale_decks_v1`, synchronise les modifications de deck.
   - UI : bandeau Profil dans le lobby + modal Profil / Connexion / « Sécuriser mon compte » (avertissement doux pour les invités).

## Scope OUT
- Pas de verrouillage/déblocage de cartes ni de coffres (Phase 2).
- Pas de trophées gagnés/perdus ni de file ranked (Phase 4).

## Critères de Validation (DoD)
- Tests unitaires sur hachage PBKDF2, tokens SHA-256, validation pseudo/deck, rejet `Origin` invalide.
- Inscription/liaison, déconnexion, reconnexion sur un autre navigateur restaurent exactement le profil et les decks.
- `npm run typecheck` + `npm run test` verts.
