---
name: slop-royale-game-feel
description: >-
  Enforces Slop Royale's kinetic game-feel grammar: client-side visual hitstop, directional camera punch and micro-zoom, cel-shaded inked particle motifs, toybox drop physics, transient ground decals, and progressive tower degradation. Use whenever modifying combat VFX, animations, arena rendering, HUD feedback, or adding characters.
---

# Slop Royale — Grammaire Cinétique & « Game Feel »

Le ressenti de **Slop Royale** repose sur un principe inspiré de *Supercell / Riot* : **poids lisible, impact franc, et Signal > Bruit** sur écran mobile (`375px`).

## 1. Principes & Budgets Cinétiques

1. **Hitstop Visuel Client-Side (`30–65 ms`)** :
   - Déclenché uniquement sur les moments signatures (`lightning_strike`, `ground_slam`, `tower_main_explosion`, ultimes majeurs).
   - **Zéro slow-mo sur KO de donjon** : la séquence d'explosion reste à pleine vitesse pour garder le rythme vif.
   - **Règle d'or réseau** : le hitstop gèle uniquement l'horloge visuelle (`visualTime`, défilement d'eau, particules) et laisse les flashs blancs claquer — **il ne modifie jamais `dt` de la simulation ni l'interpolation multijoueur**.
2. **Punch Caméra Directionnel, Micro-Zoom & Traits BD** :
   - Préférer une impulsion directionnelle (`addDirectionalKick(dx, dy, mag)`) et un micro-zoom élastique (`1.015–1.032×` centré sur l'arène, retour amorti) plutôt qu'un tremblement purement aléatoire.
   - **Traits d'impact BD (`spawnComicImpactLines`)** : 8 traits radiaux encrés très brefs (`95 ms`) sur les coups massifs (`>= 220` dégâts, ultimes, éclair, frappe sismique, explosion de donjon).
3. **Courbes Non-Linéaires, Morts Cartoon & Bris de Bouclier** :
   - Ondes de choc en `easeOutCubic(t)` (jaillissement vif puis décélération).
   - Déploiements en **Toybox Drop** (`UnitSpriteFactory.ts`) : chute verticale courte avec étirement puis *squash-and-stretch* élastique à l'atterrissage, proportionnel à `feedback.weight`.
   - **Projection de mort cartoon (`MAX_DEATH_GHOSTS = 12`)** : éjection/rotation de `0.28 s` à l'élimination + **orbes de charge d'ultime (`MAX_ULT_ORBS = 18`)** volant vers le bouton correspondant avec micro-pulse HUD (`.royal-ult-absorb`).
   - **Bris de bouclier (`spawnShieldShatter`)** : éclats gris-argent + choc cyan quand `shieldHp` passe de `> 0` à `0`.
4. **Particules Cel-Shadées Encrées (`#1A0F07`) — Fin des ronds génériques** :
   - Toujours passer par `spawnShapedParticles(...)` avec un `ParticleMotif` typé :
     `spark_diamond`, `slash_shard`, `stone_chunk`, `ember_tongue`, `frost_crystal`, `venom_drop`, `lightning_arc`, `sanctuary_petal`, `shadow_wisp`.
5. **Anticipation Visuelle, Aperçu Tactique & Ergonomie Mobile** :
   - **Télégraphes diégétiques** : scintillement du donjon (`0.18 s` avant le tir), lignes convergentes sur le *windup* d'une attaque ultime chargée, et posture d'affût ambrée sur le bond prêt d'Yso.
   - **Placement Ghost & Magnétisme** : le drag-and-drop affiche **toujours** la silhouette visuelle de la troupe (sprite raster ou rig procédural — jamais de texte 3 lettres), applique un décalage vertical tactile (`-34 px` sur *touch*) pour que le doigt ne masque pas la troupe, et se cale automatiquement sur la zone valide la plus proche (`clampToDeployZone`).
   - **Aperçu d'aggro au drag** : courbe lumineuse de pose + anneaux sur les ennemis dans `aggroRadius`/`stats.range` (en respectant strictement la furtivité : **jamais** révéler un Viktor ennemi invisible) et anneaux émeraude sur les alliés blessés à portée de soin.
   - **Pleine largeur mobile** : en portrait mobile (`<= 560px`), l'arène exploite toute la largeur disponible (`worldScaleX` jusqu'à `1.24× worldScaleY`) avec un HUD compact (`100dvh`).
6. **Storytelling Environnemental & Caps Mémoire** :
   - **Marques au sol (`GroundDecalKind`)** : `scorch`, `crater`, `frost`, `venom`, `claw` sous les unités (`decalsContainer`), strictement plafonnées à `MAX_DECALS = 16` avec fondu doux sur les 2 dernières secondes et destruction propre dans `reset()`/`destroy()`.
   - **Dégradation des Donjons** : fissures sombres sous `60 % PV`, fissures incandescentes + fumerolles continues sous `25 % PV` avant la séquence d'explosion finale.
   - **Vie d'arène** : poussières dorées dérivantes (ou braises en entraînement), éclaboussures sur les ponts, traînées *afterimage* sur les déplacements rapides/ultimes (`MAX_AFTERIMAGES = 24`).
7. **Signal > Bruit (Lisibilité Mobile 375px)** :
   - Les VFX et marques au sol ne doivent **jamais masquer** les anneaux héraldiques de camp, les barres de PV, ni bloquer les clics sur l'arène (`pointer-events-none` pour tout overlay HUD).
   - **Zéro alerte textuelle intrusive sur les ultimes** : un ultime se communique par son VFX signature, son hitstop/micro-zoom et son stinger audio diégétique, sans bannière écrite qui encombre l'écran.

## 2. Signatures par Personnage (`CharacterFeedbackDef`)

Tout personnage déclaré dans [`registry.ts`](../../../packages/shared/src/characters/registry.ts) pilote automatiquement `VfxLayer.ts` et `UnitSpriteFactory.ts` via son champ `feedback` :
- `weight` : `'light' | 'medium' | 'heavy' | 'colossus'` (amplitude du Toybox Drop, de l'anneau de poussière et du recul).
- `particleMotif` : forme de particule encrée utilisée à l'impact, au splash et à l'ultime.
- `accentColor` / `secondaryColor` : couleurs principales cel-shadées (`0xRRGGBB`).
- `groundDecal` : marque au sol éventuelle sur les gros coups/ultimes/morts.
- `hitstopSec` : durée optionnelle du micro-gel d'image sur l'ultime ou le coup signature.

## 3. Checklist lors de l'Ajout d'un Personnage ou Effet

1. Renseigner l'intégralité de `feedback` dans `packages/shared/src/characters/registry.ts`.
2. Vérifier que le **Placement Ghost** affiche le vrai sprite + cercle de portée (`stats.range`) et zone (`splashRadius` / `healRange`).
3. Si le héros possède une mécanique unique (chaînes de provocation d'AL, afterimages de Léoy/Yso, flaque de poison à la mort de Saasha, flash de ciel d'Antonn), l'implémenter dans `VfxLayer.ts` ou `ArenaRenderer.ts` avec nettoyage strict des ressources PixiJS.
4. Tester la lisibilité visuelle en situation chargée (Mort Subite ×3, plusieurs unités superposées).
