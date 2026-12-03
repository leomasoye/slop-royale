# Phase 3 — Système d'Arènes, Ponts Variables & Événements Externes

> **Prérequis** : Phase 0 | **Statut** : `[ ]`

## Objectif
Remplacer `ArenaMode = 'standard' | 'training'` par un système d'arènes complet (`ARENA_REGISTRY`) supportant des ponts différents (1, 2, 3 ponts, largeurs/positions variées), des thèmes visuels propres et des événements environnementaux déterministes (lave, météorites, givre, foudre).

## Scope IN
1. **Registre d'Arènes (`packages/shared/src/arenas/`)** :
   - `ArenaDef` : `id`, `name`, `description`, `requiredTrophies`, `riverYMin`, `riverYMax`, `riverKind ('water' | 'lava' | 'ice' | 'void')`, `bridges: BridgeRect[]`, `hazards: ArenaHazardRule[]`, `visualTheme` (urls d'assets + couleurs fallback).
   - Arènes initiales :
     1. `royal_courtyard` (2 ponts classiques, rivière eau, aucun hazard — arène de départ)
     2. `training_camp` (1 pont central, tour 10 000 PV, niveaux normalisés)
     3. `volcano_caldera` (2 ponts décalés/étroits ou 1 large pont central, rivière lave, coulées de lave sur bande latérale + chutes de météorites télégraphiées)
     4. `frost_citadel` (3 ponts, rivière gelée, tempêtes de givre périodiques ralentissant les unités dans une zone)
     5. `arcane_spire` (2 ponts asymétriques, impacts d'éclairs arcaniques périodiques)
2. **Moteur de Hazards Déterministe (`packages/shared/src/engine/hazards.ts`)** :
   - Seed PRNG stocké dans `GameState` (`arenaSeed`) pour synchro parfaite serveur/client.
   - Cycle : `telegraph` (1.8 s de marquage visuel + audio avant impact) → `active` (dégâts / slow / brûlure) → `expired`.
   - Ajout de `arenaId` et `hazards: ArenaHazardState[]` dans `GameState`.
   - **Miroir vertical** de `hazards` dans `perspective.ts` (`toDisplayState`).
3. **Refonte IA Bot (`packages/shared/src/engine/bot.ts`)** :
   - Supprimer les 5 références en dur à `BRIDGES[0]` / `BRIDGES[1]` ; utiliser `getArenaBridges(state.arenaId)` dynamiquement (1, 2 ou 3+ ponts).
   - Éviter de déployer une unité directement dans un hazard en phase `telegraph` ou `active`.
4. **Rendu & Audio (`packages/client`)** :
   - `ArenaRenderer.ts` : **préchargement lazy par `arenaId`** (ne charge que les textures de l'arène jouée), rendu de la rivière selon `riverKind`, rendu des zones télégraphiées (cercle/bande pulsante + contour `#1A0F07`) et impacts VFX (`VfxLayer.ts`), foley d'alerte et d'impact (`AudioEngine.ts`).
   - Sélecteur d'arène dans le lobby pour les parties **Solo vs Bot** et **Salon Privé**.
5. **Skill à créer** :
   - `.agents/skills/slop-royale-arena-pipeline/SKILL.md` documentant la checklist pour ajouter une nouvelle arène.

## Scope OUT
- Pas de déblocage automatique d'arène par trophées Ranked (fait en Phase 4) — les arènes sont testables en Solo/Privé dès la Phase 3.

## Critères de Validation (DoD)
- Tests Vitest sur le pathfinding multi-ponts (1, 2, 3 ponts), le déterminisme des hazards et le miroir `toDisplayState` pour l'équipe 1.
- Le bot joue proprement sur toutes les arènes sans erreur d'index.
- `npm run typecheck` + `npm run test` verts.
