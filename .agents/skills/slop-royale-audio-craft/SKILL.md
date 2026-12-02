---
name: slop-royale-audio-craft
description: >-
  Enforces Slop Royale's physical-modeling foley, stereo spatialization, voice-budget throttling, dynamic ducking, and tactile haptics architecture. Use whenever adding characters, modifying VFX, updating HUD interactions, or changing audio in Slop Royale.
---

# Slop Royale — Architecture Sonore « Matière & Foley » (Anti-Slop Audio)

Le son dans **Slop Royale** doit évoquer le poids physique, la matière (bronze, acier, pierre, chêne, givre, foudre, feu, arcane) et la lisibilité en combat. Tout passe par le singleton [`AudioEngine.ts`](../../../packages/client/src/audio/AudioEngine.ts).

## 1. Interdictions Strictes Anti-Slop Audio

- **Zéro bip synthétique brut** : interdiction absolue d'oscillateurs nus `sine` / `square` / `sawtooth` à fréquence fixe façon jeu Flash ou alarme Web.
- **Synthèse multicouche orientée matière** : chaque son combine au minimum :
  1. Un **transitoire d'attaque** (bruit blanc/rose filtré court 8–35 ms, ou clic mécanique).
  2. Un **corps résonant** (bruit filtré en bande, partiels inharmoniques ou *sub-thump* à enveloppe de pitch exponentielle).
  3. Un **relâchement/air** (queue filtrée ou écho court).
- **Variation organique obligatoire** : appliquer un *jitter* de hauteur (`±6 % à ±8 %`) et une légère variation de filtre à chaque déclenchement pour éviter l'effet mitrailleuse mécanique (notamment sur Viktor ou Saasha).

## 2. Graphe de Mixage, Spatialisation & Ducking

```text
sfxBus ──▶ timeStopFilter (LPF 22kHz → 480Hz si Vide Statique) ──▶ duckGain (0.42..1.0) ──┐
                                                                                           ├──▶ DynamicsCompressor ──▶ masterGain ──▶ destination
heroBus (Ultimes, Explosions de Donjon, Bannières, Fin de Match) ──────────────────────────┘
```

- **Panoramique stéréo spatialisé** : toute source issue de l'arène passe par un `StereoPannerNode` mappé de `x / ARENA_WIDTH` vers `[-0.65, +0.65]` (`panFromArenaX(x)`).
- **Voice-Budget (Anti-Saturation en Mort Subite ×3)** :
  - Utiliser `canPlay(category, minGapMs)` pour limiter les doublons dans la même fenêtre temporelle (`hit` ≥ 42 ms par matière, `poison` ≥ 120 ms, `heal` ≥ 90 ms, `coin` ≥ 120 ms, `projectile` ≥ 55 ms).
- **Ducking dynamique** : les Ultimes majeurs et les explosions de donjon appellent `duck(0.42, 0.25, 0.45)` sur `sfxBus` tout en jouant sur `heroBus`, garantissant leur lisibilité au-dessus de la mêlée.
- **Bris de bouclier (`playShieldShatter`)** : éclats métalliques/cristallins spatialisés lorsqu'un bouclier absorbe son dernier point de vie.
- **Nappe d'ambiance dynamique (`setMatchAmbience`)** : brise de cour royale très feutrée au calme (`intensity: 0`), renforcée par un tambour de guerre grave lointain en Bronze ×2 ou donjon `< 30 % PV` (`intensity: 1`), puis plus rapide en ×3 / Mort Subite (`intensity: 2`). Routée via `timeStopFilter`, coupée instantanément au Mute et nettoyée dès la sortie de l'arène.
- **Signature DSP « Vide Statique » (Léoy)** : `setTimeStop(true)` abaisse le passe-bas `timeStopFilter` à `480 Hz` (effet espace figé) avec un *sub-drop*, émet des tics d'horloge étouffés (`playTimeStopTick()`), puis restaure à `22000 Hz` avec un *whoosh* inversé à la fin.

## 3. Retours Tactiles du HUD & Haptique

- **HUD & Monnaie Bronze** :
  - `playCardPick()` : froissement sec de parchemin/carte épaisse au saisi.
  - `playCardUnlocked()` : tintement discret de bronze à l'instant où le trésor atteint le coût d'une carte en main.
  - `playInvalidDrop()` : coup sourd de bois mat si dépôt hors zone.
  - `playUltimateReady()` : résonance cristalline/or quand un ultime devient activable.
- **Haptique mobile (`navigator.vibrate`)** :
  - Toujours conditionnée à `!muted` et encapsulée dans `vibrate(...)` sans jamais bloquer si absente.
  - Durées courtes uniquement : `8 ms` (saisie carte), `16 ms` (atterrissage déploiement), `24 ms` (ultime / impact lourd), `[30, 35, 55]` (explosion principale du donjon).
- **Contrôle Persistant** : l'état muet est sauvegardé dans `localStorage` (`slop-royale-audio-v1`) et exposé via `AudioToggleButton` dans le Lobby et l'en-tête de l'Arène.

## 4. Checklist Obligatoire lors de l'Ajout d'un Personnage

1. Dans `packages/shared/src/characters/registry.ts`, remplir `feedback` (`CharacterFeedbackDef`) :
   - `weight`: `'light' | 'medium' | 'heavy' | 'colossus'` (pilote le *sub-thump* de déploiement et de mort).
   - `impactSound`: variante de `ImpactMaterial`.
   - `ultimateSound`: variante de `UltimateAudioKind`.
2. Si le personnage introduit un archétype sonore absent de `ImpactMaterial` ou `UltimateAudioKind` :
   - Ajouter la variante dans `packages/shared/src/characters/types.ts`.
   - Implémenter sa recette multicouche (transitoire + corps + queue, zéro oscillateur nu) dans `AudioEngine.ts`.
3. Vérifier l'équilibre du mixage en mode Entraînement et en Mort Subite ×3 avec un casque/haut-parleur.
