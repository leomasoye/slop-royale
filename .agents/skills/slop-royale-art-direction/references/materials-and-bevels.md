# Recettes Matérielles & Biseaux Tactiles (CSS)

## 1. Grain Organique (à superposer aux surfaces)
Utiliser une `data:image/svg+xml` `<feTurbulence>` discrète (`opacity: 0.06..0.12`) sur les panneaux de bois, pierre et parchemin pour supprimer l'aspect lisse plastique.

## 2. Or Martelé (CTA & Sceaux)
- Surface : `linear-gradient(180deg, #FEF08A 0%, #EAB308 42%, #B45309 100%)`
- Bordure : `2px solid #451A03`
- Biseau 3D : `inset 0 2px 0 rgba(255,255,255,0.65), inset 0 -3px 0 rgba(120,53,15,0.75), 0 4px 0 #271306, 0 8px 14px rgba(0,0,0,0.45)`
- État actif (`:active`) : `translateY(2px)` + réduction de la lèvre inférieure à `0 2px 0 #271306`.

## 3. Chêne Clouté (Cadres & Plateaux)
- Surface : `linear-gradient(180deg, #5C3A21 0%, #3B2414 55%, #26160B 100%)`
- Bordure : `3px solid #1A0F07`
- Biseau : `inset 0 1.5px 0 rgba(245, 208, 138, 0.28), inset 0 -3px 0 rgba(0, 0, 0, 0.55), 0 6px 14px rgba(0, 0, 0, 0.55)`

## 4. Pierre Taillée (HUD Secondaire & Boutons Neutres)
- Surface : `linear-gradient(180deg, #877D6E 0%, #595247 55%, #3B362F 100%)`
- Bordure : `2px solid #1C1917`
- Biseau : `inset 0 1.5px 0 rgba(255, 248, 235, 0.35), inset 0 -3px 0 rgba(20, 17, 15, 0.65), 0 3px 0 #14110F`

## 5. Parchemin Vieilli (Modales & Cartouches)
- Surface : `radial-gradient(ellipse at center, #F5ECD4 0%, #E3CFA6 68%, #C6A874 100%)`
- Ombre intérieure : `inset 0 0 24px rgba(92, 58, 33, 0.38)`
- Texte encre : `#2C160B` (jamais noir pur `#000000`).
