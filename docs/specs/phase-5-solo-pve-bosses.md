# Phase 5 — Mode Solo PvE Complet (Vagues & Grands Boss)

> **Prérequis** : Phases 2, 3 | **Statut** : `[ ]`

## Objectif
Ajouter une campagne Solo PvE complète et rejouable avec récompenses sécurisées, alternant **Défenses de Tour contre des vagues d'ennemis** et **Combats contre de Grands Boss dans un temps défini**.

## Scope IN
1. **Catalogue & Types PvE (`packages/shared/src/pve/`)** :
   - `StageDef` : `id`, `chapter`, `order`, `title`, `kind ('wave_defense' | 'boss_raid')`, `arenaId`, `timeLimitSec`, `recommendedLevel`, `firstClearRewards` (Or Royal, **Cristaux Transcendants**, Coffre), `repeatRewards` (plafonnées/jour).
   - Pour `wave_defense` : liste de `WaveDef` (délai, annonce, spawns `{ defId, lane, count, intervalSec, statMultiplier }`).
   - Pour `boss_raid` : `BossDef` (PV massifs, taille, vitesse, attaques, phases à 66 % et 33 % PV avec invocation de sbires + attaques de zone télégraphiées réutilisant le système `ArenaHazard` de la Phase 3).
2. **Extension du Moteur Unique (`packages/shared/src/engine/`)** :
   - `waveDirector.ts` : déclenche les vagues selon `state.elapsed`, suit la progression (`currentWave / totalWaves`).
   - `bossAi.ts` : comportement du Boss (`isBoss: true`, `bossPhase: 1 | 2 | 3`, télégraphie des compétences, immunité aux knockbacks excessifs).
   - `winCondition.ts` :
     - `wave_defense` : victoire quand toutes les vagues sont terminées et qu'il n'y a plus d'ennemis vivants ; défaite si la tour du joueur tombe.
     - `boss_raid` : victoire si le Boss atteint 0 PV avant `timeLimitSec` ; défaite si le chrono expire ou si la tour tombe.
   - Miroir/sanitation dans `perspective.ts` et ajout de `pveState` dans `GameState`.
3. **Exécution Serveur `GameRoomDO` (`mode: 'pve'`)** :
   - `POST /api/pve/start` : vérifie l'auth, valide le déblocage du stage, alloue un `GameRoomDO` en mode `'pve'` pour ce seul joueur.
   - Fin de match : `GameRoomDO` appelle `ProgressionService.finalizePveStage(...)` puis `dispose()` immédiatement la room pour optimiser la durée GB-s Cloudflare (cf. ADR-004).
4. **Schéma D1 (`0005_pve.sql`) & Endpoints** :
   - `player_pve_progress (user_id TEXT, stage_id TEXT, best_stars INTEGER, best_time_sec INTEGER, first_cleared_at INTEGER, clear_count INTEGER DEFAULT 0, PRIMARY KEY (user_id, stage_id))`
   - `GET /api/pve/stages` (liste des niveaux + statut joueur).
5. **Client (`packages/client`)** :
   - Onglet **Solo PvE** : carte des chapitres (niveaux Vagues & Boss, étoiles, récompenses 1re victoire).
   - HUD PvE en combat : bandeau `Vague X / N` ou barre de vie épique du Boss multi-phases en haut d'arène + chrono de raid.
   - `ArenaRenderer.ts` / `UnitSpriteFactory.ts` : mise en scène visuelle des Boss (échelle, aura de phase, barre de vie dédiée).

## Scope OUT
- Coopération 2 joueurs PvE (hors scope initial).

## Critères de Validation (DoD)
- Tests Vitest sur `waveDirector`, transitions de phases Boss, et conditions de victoire/défaite PvE.
- Validation serveur : impossible de réclamer 2 fois la récompense `firstClear` (protégée par `reward_ledger`).
- Les modes locaux (Entraînement & Duel vs Bot) restent jouables hors-ligne.
- `npm run typecheck` + `npm run test` verts.
