---
name: slop-royale-arena-pipeline
description: >-
  Checklist obligatoire pour ajouter ou modifier une arène dans Slop Royale (registre d'arènes, ponts variables, hazards déterministes, miroir vertical, rendu lazy PixiJS, VFX, foley et tests Vitest).
---

# Slop Royale — Pipeline d'Ajout d'Arène

Toute nouvelle arène ajoutée au jeu doit suivre cette checklist dans l'ordre pour préserver le déterminisme multijoueur, les performances mobiles et la Direction Artistique.

## 1. Déclaration dans `packages/shared/src/arenas/registry.ts`
- Ajouter l'identifiant dans `ArenaId` (`packages/shared/src/arenas/types.ts`).
- Définir l'entrée dans `ARENA_REGISTRY` :
  - `riverYMin` / `riverYMax` et `riverKind` (`'water' | 'lava' | 'ice' | 'void'`).
  - `bridges` (`BridgeRect[]`) : **largeur minimale `>= 66 px`** pour qu'un colosse (`hitRadius = 24`, marge `24 * 0.35 = 8.4`) puisse traverser sans blocage dans `isOnAnyBridgeX`.
  - `hazards` (`ArenaHazardRule[]`) : chaque règle déclare `telegraphDuration` (`1.8` s standard), `activeDuration`, `targetLayer` (`'all' | 'ground'`) et des paramètres déterministes (`shape: 'circle' | 'band'`).
  - `visualTheme` : ne référencer que les textures réellement nécessaires à cette arène (pour le préchargement lazy dans `ArenaRenderer.ts`).

## 2. Simulation Déterministe & Miroir (`packages/shared/src/engine/`)
- Toute nouvelle mécanique de hazard doit utiliser `nextHazardRandom(state)` (jamais `Math.random()`) pour garantir la synchro client/serveur.
- Vérifier que `toDisplayState(state, 1)` dans `perspective.ts` miroite toute nouvelle coordonnée spatiale (`ARENA_HEIGHT - y`).
- Vérifier que `bot.ts` n'utilise **aucun** index de pont en dur (`BRIDGES[0]`) et évite les hazards via `isPositionHazardousForCard`.

## 3. Rendu Lazy, VFX & Audio (`packages/client/`)
- `ArenaRenderer.ts` :
  - `preloadAssets()` ne charge **que** les URLs déclarées dans `this.arenaDef.visualTheme` + les sprites d'unités.
  - Tout nouveau `ArenaHazardKind` doit avoir :
    1. Un rendu `telegraph` (contour `#1A0F07` + remplissage progressif) et `active` dans `renderHazards`.
    2. Un effet d'impact dédié dans `VfxLayer.ts` (`hazard_impact`, particules encrées `spawnShapedParticles`, zéro rond générique).
    3. Des sons multicouches dans `AudioEngine.ts` (`playHazardTelegraph` et `playHazardImpact`) avec panoramique stéréo et voice-budget.

## 4. Validation Obligatoire
- Ajouter les cas de test dans `packages/shared/tests/arenas.test.ts` (traversée des ponts, déterminisme `arenaSeed`, miroir équipe 1, simulation bot sur 400+ ticks).
- Exécuter `npm run typecheck` et `npm run test` avant de clôturer.
