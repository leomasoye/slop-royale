---
name: slop-royale-art-direction
description: >-
  Enforces Slop Royale's handcrafted Medieval / Royal Courtyard Toybox art direction (Supercell / Clash Royale inspired lighting, sculpted wood/stone/gold bevels, painted raster arena and sprites). Use whenever modifying client visuals, PixiJS rendering, HUD components, or CSS in Slop Royale so nothing looks like generic AI slop.
---

# Slop Royale — Direction Artistique « Cour Royale Jeu Vidéo Stylisé » (Médiéval / Royal)

L'identité visuelle de **Slop Royale** repose sur un **style jeu vidéo 2D cartoon cel-shadé** (*Brawl Stars / Kingdom Rush / Clash Royale* stylisé : contours noirs nets, aplats de couleurs vives et cel-shading propre, proportions exagérées et lisibles — zéro rendu photo-réaliste ou granuleux) combiné à un **skeuomorphisme tactile bois, pierre, bronze et parchemin** pour le HUD.

## 1. Interdictions Strictes Anti-Slop

- **Zéro rendu trop réaliste ou rigide** : privilégier des visages et silhouettes cartoon/jeu vidéo expressifs, un cel-shading franc, des couleurs saturées et des formes exagérées lisibles sur mobile.
- **Zéro UI web/SaaS déguisée** : pas de cartes `rounded-xl` plates, pas de boutons web plats, pas de glassmorphisme, pas de glow néon générique.
- **Zéro typographie générique** : utiliser uniquement `Cinzel` (titres, coûts en pièces de bronze, chrono, KO) et `Crimson Pro` (libellés, descriptions).
- **Monnaie unique** : les coûts et la jauge de ressources utilisent exclusivement les **Pièces de Bronze** (`#F3BA83 → #CD7F32 → #7C3F12`) — jamais d'euros (`€`).

## 2. Les 4 Matières Physiques & Lumière

Tout élément d'interface ou de décor doit évoquer une matière tangible éclairée par un soleil chaud d'**heure dorée** (haut-gauche) :
1. **Or Martelé Biseauté** (`#FFF3B0 → #EAB308 → #854D0E`) : boutons d'action principaux, sceaux de prix `€`, bordures royales et victoires. Jamais un jaune plat.
2. **Chêne Clouté de Fer** (`#5C3A21 → #3B2414 → #23140A`) : plateaux du HUD, bannières de menu, cadres de cartes, avec rivets métalliques et veinage subtil.
3. **Pierre Calcaire Taillée** (`#8C8273 → #5C5449 → #38332C`) : donjons, remparts, boutons secondaires, jauge de PV et barre supérieure, avec chanfreins lumineux.
4. **Parchemin Vieilli** (`#EFE2C4 → #D5BE92`) : fonds de modales, parchemins de fin de match, cartouches de noms de cartes, avec grain organique et vignettage chaud aux bords.

## 3. Lisibilité en Combat (Bleu Royal vs Pourpre Royal)

- Palette vivante et contrastée (jamais *grimdark* terne) : pelouse royale ensoleillée, douves turquoise-céruléen `#0E7490` / `#2DD4BF`.
- **Camp Allié (Sud)** : Bleu Royal `#1D4ED8` / `#38BDF8` bordé d'or.
- **Camp Ennemi (Nord)** : Pourpre Royal `#B91C1C` / `#FB7185` bordé de bronze.
- Chaque unité au sol possède une **ombre portée douce ancrée** et un **anneau héraldique** de camp.

## 4. Références Techniques

Consulter [materials-and-bevels.md](./references/materials-and-bevels.md) pour les recettes CSS exactes des biseaux 3D, textures de grain SVG et états pressés.
