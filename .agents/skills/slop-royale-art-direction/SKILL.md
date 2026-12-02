---
name: slop-royale-art-direction
description: >-
  Enforces Slop Royale's handcrafted Medieval / Royal Courtyard Toybox art direction (Supercell / Clash Royale inspired lighting, sculpted wood/stone/gold bevels, painted raster arena and sprites). Use whenever modifying client visuals, PixiJS rendering, HUD components, or CSS in Slop Royale so nothing looks like generic AI slop.
---

# Slop Royale — Direction Artistique « Cour Royale Jeu Vidéo Stylisé » (Médiéval / Royal)

L'identité visuelle de **Slop Royale** combine deux mondes complémentaires :
1. **Arène 2.5D Peinte Cartoon Cel-Shadée** (*Brawl Stars / Kingdom Rush / Clash Royale* stylisé : contours noirs `#1A0F07` nets, aplats de couleurs vives, proportions expressives et lisibles — zéro rendu photo-réaliste ou granuleux).
2. **HUD « Arcane / Hextech Obsidienne & Or Forgé »** : panneaux en obsidienne profonde (`#091428` / `#060D1A`), bordures en or forgé (`#C8AA6E` / `#F5EAD2`), accents cyan Hextech (`#0AC8B9`), sceaux en **Pièces de Bronze** et boutons biseautés tangibles (voir [`packages/client/src/index.css`](../../../packages/client/src/index.css)).

## 1. Interdictions Strictes Anti-Slop

- **Zéro rendu trop réaliste ou rigide** : privilégier des visages et silhouettes cartoon/jeu vidéo expressifs, un cel-shading franc, des couleurs saturées et des formes exagérées lisibles sur mobile.
- **Zéro UI web/SaaS déguisée** : pas de cartes `rounded-xl` plates, pas de boutons web plats, pas de glassmorphisme sans bordure métallique, pas de glow néon générique.
- **Zéro typographie générique** : utiliser uniquement `Cinzel` (`font-royal` pour titres, coûts en pièces de bronze, chrono, KO) et `Plus Jakarta Sans` / `Crimson Pro` pour le texte courant.
- **Monnaie unique** : les coûts et la jauge de ressources utilisent exclusivement les **Pièces de Bronze** (`#F8E4BC → #C89B3C → #785A28`) — jamais d'euros (`€`).

## 2. Matières Physiques, Lumière & HUD

Tout élément d'arène ou de décor évoque une matière tangible éclairée par un soleil chaud d'**heure dorée** (haut-gauche), tandis que le HUD applique un skeuomorphisme obsidienne/métal :
1. **Or Forgé Hextech** (`#F5EAD2 → #C8AA6E → #9B7635`) : boutons d'action principaux (`royal-gold-btn`), bordures royales et victoires.
2. **Pièce de Bronze Martelée** (`#F8E4BC → #C89B3C → #785A28`) : sceaux de coût (`royal-bronze-seal`), jauge de ressources et médaillon de trésor.
3. **Obsidienne & Acier** (`#1B2A42 → #091428 → #060D1A`) : plateaux du HUD (`royal-wood-panel`), boutons secondaires (`royal-stone-bar`), encarts de stats (`royal-parchment`), avec chanfreins lumineux supérieurs.
4. **Cyan Hextech & Rubis Impérial** (`#0AC8B9` / `#E11D48` / `#FACC15`) : sélections actives (`royal-blue-btn`), alertes Mort Subite (`royal-crimson-banner`) et surcharges Mode Dieu (`royal-god-btn`).

## 3. Lisibilité en Combat (Bleu Royal vs Pourpre Royal)

- Palette vivante et contrastée (jamais *grimdark* terne) : pelouse royale ensoleillée, douves turquoise-céruléen `#0E7490` / `#2DD4BF`.
- **Camp Allié (Sud)** : Bleu Royal `#1D4ED8` / `#38BDF8` bordé d'or.
- **Camp Ennemi (Nord)** : Pourpre Royal `#B91C1C` / `#FB7185` bordé de bronze.
- Chaque unité au sol possède une **ombre portée douce ancrée** et un **anneau héraldique** de camp.

## 4. Références & Skills Complémentaires

- Consulter [materials-and-bevels.md](./references/materials-and-bevels.md) pour les recettes CSS des biseaux 3D et états pressés.
- Consulter `slop-royale-game-feel` pour le hitstop, le micro-zoom caméra, les motifs de particules encrées, les marques au sol et le placement ghost.
- Consulter `slop-royale-audio-craft` pour le mixage foley, la spatialisation stéréo et les retours haptiques.
