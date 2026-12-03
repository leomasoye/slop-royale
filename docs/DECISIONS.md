# Slop Royale — Journal des Décisions d'Architecture (ADR)

Ce fichier fige les décisions validées afin qu'aucune future session n'ait à les remettre en question.

---

## ADR-001 — Comptes Joueurs, Invités & Persistance des Données
- **Statut** : Validé
- **Décision** :
  - Tout nouveau joueur reçoit automatiquement un **profil invité instantané** (zéro friction) via un cookie de session opaque `HttpOnly; Secure; SameSite=Lax` dont seul le hash `SHA-256` est stocké dans D1 (`sessions`).
  - Pour éviter toute perte de données (changement d'appareil, suppression cookies), le joueur peut **lier son compte** à un identifiant unique (`username` / `email`) + mot de passe haché en **PBKDF2-SHA256** (Web Crypto API, sel aléatoire par utilisateur).
  - L'UI affiche un rappel discret (« Sécuriser mon compte ») aux invités ayant déjà progressé.
  - Les decks existants dans `localStorage` (`slop_royale_decks_v1`) sont migrés automatiquement vers D1 à la création du profil.

## ADR-002 — Niveaux de Cartes en Combat (Option A)
- **Statut** : Validé
- **Décision** :
  - Les niveaux des cartes (1 à 10) et le niveau de tour du joueur **s'appliquent en mode Ranked et en mode PvE**.
  - Un **plafond de niveau par ligue** est appliqué en Ranked pour garantir des matchs compétitifs et limiter les écarts extrêmes.
  - En **Camp d'Entraînement**, les niveaux sont normalisés (`normalizeLevels: true`) pour tester les mécaniques pures. En **Salon Privé**, l'hôte peut activer ou désactiver la normalisation.

## ADR-003 — Système de Coffres (Quotidien + Ouverture Instantanée)
- **Statut** : Validé
- **Décision** :
  - **1 Coffre en Bois gratuit par jour** réclamable dans le lobby (clé d'idempotence `daily-wooden:<userId>:<YYYY-MM-DD>` en UTC ou fuseau serveur figé).
  - **Des coffres gagnables en récompenses** (victoires Ranked, paliers PvE, route des trophées) selon des paliers (`wooden`, `silver`, `gold`, `obsidian`).
  - **Ouverture instantanée** : aucun timer d'attente ni mécanisme de déblocage bloquant.
  - Un plafond quotidien sain sur les drops de matchs protège l'économie tout en gardant la boucle gratifiante.
  - Le tirage des récompenses est 100 % côté serveur et protégé par `reward_ledger (idempotency_key UNIQUE)`.

## ADR-004 — Exécution Serveur du Mode Solo PvE & Impact Quotas Cloudflare
- **Statut** : Validé
- **Décision** :
  - Les niveaux **Solo PvE récompensés** (Défense par vagues & Grands Boss) tournent de manière **server-authoritative sur `GameRoomDO`** en mode `'pve'` (1 seul joueur connecté par WebSocket).
  - Les modes **Entraînement** et **Duel Solo vs Bot** restent **100 % locaux côté client** (0 requête Cloudflare).
- **Analyse d'impact sur les quotas Cloudflare** :
  - **Worker HTTP/WS** : 2 requêtes par partie PvE (`POST /api/pve/start` + 1 upgrade WebSocket).
  - **Messages WebSocket entrants sur Durable Object** (`PLAY_CARD`, `ACTIVATE_ULTIMATE`, `PING`) : facturés au **ratio 20:1** sur Cloudflare (~70 messages sur une partie de 3 min ≈ ~4 requêtes DO facturables).
  - **Snapshots sortants 20 Hz** envoyés par le serveur au client : **non comptés** comme requêtes facturables.
  - **Durée d'exécution DO (GB-s)** : ~180 s × 128 Mo ≈ ~23 GB-s par partie complète de 3 minutes (soit ~550 parties complètes/jour dans le palier gratuit de 13 000 GB-s/jour, ou ~17 000 parties/mois dans les 400 000 GB-s/mois du forfait Workers Paid à 5 \$/mois).
  - **Garde-fous** : fermeture et `dispose()` immédiats du `GameRoomDO` dès la fin du niveau ou déconnexion du joueur ; architecture `packages/shared/src/pve/` agnostique permettant un basculement ultérieur vers une vérification par replay déterministe si le trafic explose.

## ADR-005 — Économie & Monnaies (Cohérence Direction Artistique)
- **Statut** : Validé
- **Décision** :
  - **Pièces de Bronze** : ressource tactique exclusivement en combat (0 à 10). Jamais utilisée hors combat.
  - **Or Royal** (`royal_gold`) : monnaie principale de progression pour améliorer les cartes et effectuer des achats courants.
  - **Cristaux Transcendants** (`transcendent_crystals`) : monnaie rare obtenue via les premières victoires de Boss PvE, paliers de ligue/saison et coffres rares, réservée aux usages spéciaux/élite (coffres spéciaux, déblocages ou cosmétiques futurs).

## ADR-006 — Backend Unique de Référence (`packages/worker` + D1)
- **Statut** : Validé
- **Décision** :
  - Toute la persistance (D1) et les services métier (Auth, Profils, Progression, Coffres, Ranked, PvE) résident dans `packages/worker` (utilisé par défaut par `npm run dev` via Wrangler).
  - `packages/server` reste un serveur Node LAN léger pour le multijoueur local sans progression.
