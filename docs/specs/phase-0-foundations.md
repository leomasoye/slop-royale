# Phase 0 — Fondations, Modularisation & Infrastructure D1

> **Prérequis** : Aucun | **Statut** : `[x]`

## Objectif
Assainir les fichiers monolithiques (`simulation.ts`, `App.tsx`), installer une suite de tests unitaires (Vitest) et configurer Cloudflare D1 afin que toutes les phases suivantes puissent s'empiler proprement sans casser les 4 modes actuels.

## Scope IN
1. **Tests unitaires (`packages/shared`)** :
   - Installer `vitest` et ajouter `"test": "vitest run"` dans `packages/shared/package.json` et la racine.
   - Écrire des tests de non-régression pour : `sanitizeDeck`, `rotateHandOnPlay`, `sanitizeStateForViewer`, `toDisplayState`, boucle `stepSimulation` (déploiement, attaque, victoire par destruction de tour, overtime).
2. **Modularisation de `packages/shared/src/engine/`** :
   - Extraire les responsabilités de `simulation.ts` (2 347 lignes) vers :
     - `state.ts` (initialisation, `createTower`, stats)
     - `movement.ts` (pathing ponts, collisions, knockback)
     - `combat.ts` (ciblage, projectiles, dégâts, soins, poison)
     - `ultimates.ts` (activation et effets spéciaux)
     - `zones.ts` (vortex, blizzard)
     - `winCondition.ts` (tours, mort subite, égalité)
   - Conserver `simulation.ts` comme façade ré-exportant les mêmes symboles publics pour zéro rupture d'imports.
3. **Découpage client (`packages/client/src/`)** :
   - Extraire de `App.tsx` (1 155 lignes) :
     - `hooks/useLocalMatch.ts` (Solo IA & Entraînement)
     - `hooks/useOnlineMatch.ts` (cycle `MultiplayerClient`, matchmaking, reconnexion)
     - `hooks/useArenaInput.ts` (drag/drop cartes, preview ghost, snap ponts)
   - Introduire un shell de navigation par onglets dans le lobby (`LobbyShell` / `LobbyOverlay`) préparant les futurs onglets (**Bataille · Cartes · Solo PvE · Classement · Profil**), fidèle à la DA Obsidienne & Or Forgé.
4. **Infrastructure Cloudflare D1 (`packages/worker`)** :
   - Ajouter le binding `d1_databases` (`DB`) dans `packages/worker/wrangler.jsonc` et `DB: D1Database` dans `packages/worker/src/env.ts`.
   - Créer le dossier `packages/worker/migrations/` avec une migration initiale `0001_init.sql` (table `schema_meta` ou socle initial) et les scripts `db:migrate:local` / `db:migrate:remote` dans `packages/worker/package.json`.

## Scope OUT
- Pas d'authentification, pas de profils, pas de monnaies, pas de nouvelles arènes ni de PvE dans cette phase.

## Fichiers Impactés
- `package.json`, `packages/shared/package.json`, `packages/shared/src/engine/*`
- `packages/client/src/App.tsx`, `packages/client/src/hooks/*`, `packages/client/src/ui/LobbyOverlay.tsx`
- `packages/worker/wrangler.jsonc`, `packages/worker/src/env.ts`, `packages/worker/migrations/*`, `packages/worker/package.json`

## Critères de Validation (DoD)
- `npm run typecheck` passe sans erreur.
- `npm run test` (Vitest) passe à 100 %.
- `npm run dev` démarre Worker + Client et les 4 modes existants fonctionnent à l'identique.
- Migration D1 locale appliquée avec succès via Wrangler.
