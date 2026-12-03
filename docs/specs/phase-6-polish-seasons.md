# Phase 6 — Saisons Ranked, Équilibrage & Audits Qualité / Sécurité

> **Prérequis** : Phases 4, 5 | **Statut** : `[ ]`

## Objectif
Stabiliser l'ensemble du jeu pour une sortie publique propre : audits complets (visuel, game-feel, audio, sécurité), gestion des saisons Ranked et équilibrage global.

## Scope IN
1. **Audit Sécurité (`slop-royale-security`)** :
   - Vérification de tous les endpoints D1/auth/coffres/upgrades/PvE (rate limits, validation stricte des entrées JSON, protection CSRF `Origin`, cookies `HttpOnly`, clés d'idempotence `reward_ledger`).
   - Vérification PWA (`vite.config.ts` `navigateFallbackDenylist`, `_headers`, CSP).
2. **Audit Visuel, Game Feel & Audio (`anti-slop-visual-audit`, `slop-royale-game-feel`, `slop-royale-audio-craft`)** :
   - Revue de chaque nouvel écran (Profil, Collection/Cartes, Coffres, Sélecteur d'arène, Classement, Aventure PvE) contre la DA Obsidienne & Or Forgé.
   - Vérification des télégraphies de hazards (lave, météorites, boss) sur mobile et desktop.
3. **Saisons Ranked** :
   - Mécanique de fin de saison : archivage du classement, attribution des récompenses de fin de saison (Or Royal, Cristaux Transcendants, coffre de ligue) et soft-reset partiel des trophées.
4. **Équilibrage & Télémétrie** :
   - Ajustement des courbes Or Royal / XP / drop rates et des stats des Boss / vagues PvE.

## Critères de Validation (DoD)
- Aucun avertissement bloquant sur les 4 audits.
- `npm run typecheck`, `npm run test`, et `npm run deploy:dry-run` passent sans erreur.
