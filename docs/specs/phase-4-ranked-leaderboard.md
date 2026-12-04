# Phase 4 — Mode Ranked, Matchmaking par Trophées & Classement

> **Prérequis** : Phases 1, 2, 3 | **Statut** : `[x]`

## Objectif
Lancer la compétition 1v1 classée avec matchmaking par trophées, ligues à plafond de niveau, récompenses automatiques en fin de match et classement global, sans altérer la Partie Rapide non classée ni les Salons Privés.

## Scope IN
1. **Protocole & Modes (`packages/shared`)** :
   - Étendre `RoomMode` → `'private' | 'quick' | 'ranked'` (et préparer `'pve'` pour Phase 5).
   - `progression/ranked.ts` : définition des **Ligues** (Bois, Bronze, Fer, Or Royal, Obsidienne, Transcendant), seuils de trophées, **plafond de niveau de cartes par ligue** (ADR-002), formule de calcul ELO/Trophées, sélection d'arène selon la moyenne de trophées des 2 joueurs.
   - Nouveau message serveur `MATCH_REWARDS` (trophées delta, Or Royal, XP, coffre gagné le cas échéant).
2. **Matchmaking Multi-Files (`packages/worker/src/MatchmakerDO.ts`)** :
   - Séparer la file `quick` (non classée, ouverte à tous, pas de trophées) de la file `ranked` (compte authentifié requis, deck validé).
   - Appariement `ranked` par fenêtre de trophées élargie dans le temps (`±100` de 0 à 10 s, `±250` de 10 à 25 s, `±500` au-delà) + protection anti-rematch consécutif contre le même `userId`.
3. **Résolution Server-Authoritative (`packages/worker/src/GameRoomDO.ts`)** :
   - Injecter les `userId`, niveaux de cartes (plafonnés par ligue en `ranked`) et `arenaId` à l'initialisation de la room.
   - À la transition vers `'finished'`, `GameRoomDO` appelle en interne `ProgressionService.finalizeMatch(...)` (avec `idempotency_key = match:<roomCode>:<matchSeq>`).
   - Désactiver `REMATCH_VOTE` en mode `ranked` (retour lobby ou relance file).
   - En `quick`, octroyer uniquement un léger bonus XP/Or (plafonné par jour), 0 trophée.
4. **Schéma D1 (`0004_ranked.sql`) & Endpoints** :
   - `seasons (id TEXT PK, name TEXT, starts_at INTEGER, ends_at INTEGER, is_active INTEGER)`
   - `matches (id TEXT PK, mode TEXT, arena_id TEXT, season_id TEXT, p0_user_id TEXT, p1_user_id TEXT, winner_team INTEGER, p0_trophy_delta INTEGER, p1_trophy_delta INTEGER, duration_sec INTEGER, finished_at INTEGER)`
   - Index sur `users (trophies DESC, updated_at ASC)`.
   - `GET /api/leaderboard` (Top 100 + rang exact du joueur connecté) et `GET /api/matches/history` (20 derniers matchs).
5. **Client (`packages/client`)** :
   - Bouton **Partie Classée (Ranked)** distinct de **Partie Rapide (Détente)** dans l'onglet Bataille.
   - Onglet **Classement** (Leaderboard + badge Ligue + Route des Arènes/Trophées).
   - `MatchEndModal.tsx` : affichage animé du delta de trophées, de l'Or Royal, de l'XP et de l'ouverture instantanée du coffre gagné.

## Scope OUT
- Pas de mode Solo PvE par vagues/boss (Phase 5).
- Pas encore de clôture automatique de fin de saison (Phase 6).

## Critères de Validation (DoD)
- Tests sur le calcul ELO/trophées, le plafond de niveau par ligue et l'idempotence de `finalizeMatch`.
- Un match `ranked` met à jour D1 côté serveur uniquement ; un match `quick` ne touche pas aux trophées.
- `npm run typecheck` + `npm run test` verts.
