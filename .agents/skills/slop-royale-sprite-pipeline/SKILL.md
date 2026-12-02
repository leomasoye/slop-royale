---
name: slop-royale-sprite-pipeline
description: >-
  Step-by-step workflow for generating, cutting out, formatting, and integrating custom Medieval/Royal painted character spritesheets and card portraits into Slop Royale. Use whenever the user defines new characters or provides generated sprite assets.
---

# Slop Royale — Pipeline Personnages & Sprites Peints (Médiéval / Royal)

Ce workflow intègre les personnages dictés par l'utilisateur en conservant le rendu **peint à la main médiéval-royal** (style Supercell / Clash Royale).

## 1. Directives de Génération des Assets

1. **Portraits de Cartes (`card-<id>.png` ou `.svg`)** :
   - Style **jeu vidéo stylisé / cel-shadé vibrant** (type *Brawl Stars / Clash Royale / LoL stylisé*, pas réaliste), proportions expressives, cadrage buste dynamique, **sans cadre, sans badge de prix, sans texte**.
2. **Sprites de Terrain (`unit-<id>-front.png` + `unit-<id>-back.png`)** :
   - Vue 3/4 plongeante (~45°), style 2D cartoon cel-shadé à contours noirs nets, proportions lisibles sur écran mobile, lumière chaude haut-gauche.
   - Fournir les deux orientations : **Face** (`spriteFrontUrl`, unité orientée vers le bas) et **Dos** (`spriteBackUrl`, unité montant vers le haut), plus miroir gauche/droite automatique selon `facingLeft`.
   - Si généré en raster : isolé sur fond uni plat `#FF00FF` (magenta pur), **sans ombre portée au sol, sans herbe, sans texte**, puis détouré avec `node scripts/chroma-cutout.mjs`.

## 2. Arborescence des Assets

```text
packages/client/public/assets/
├── cards/
│   └── card-<id>.png              # Portrait de carte carré
├── units/
│   └── unit-<id>.png              # Miniature 3/4 détourée (ou dossier characters/<id>/ pour spritesheet)
└── characters/<id>/
    ├── sheet.png                  # Spritesheet multi-frames (si animé frame-par-frame)
    └── sheet.json                 # Descripteur PixiJS (walkUp, walkDown, attackUp, attackDown)
```

## 3. Enregistrement dans le Jeu

1. Déclarer la fiche dans `packages/shared/src/characters/registry.ts` avec `visuals.cardArt` et `visuals.spriteUrl` (et/ou `visuals.spritesheet` + `visuals.animations`).
2. **Remplir obligatoirement `feedback` (`CharacterFeedbackDef`)** dans `registry.ts` (`weight`, `impactSound`, `ultimateSound`, `particleMotif`, `accentColor`, `secondaryColor`, `groundDecal`, `ultimateCalloutTone`, `hitstopSec`) en suivant les skills `slop-royale-audio-craft` et `slop-royale-game-feel`.
3. Synchroniser `stats.attackWindup` avec le moment de l'impact.
4. Précharger la texture dans `ArenaRenderer.ts` (`PRELOAD_ASSETS`) pour qu'elle soit immédiatement disponible dans `UnitSpriteFactory.ts`.
5. Vérifier avec `npm run build` et `npm run typecheck`.
