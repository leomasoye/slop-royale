# Slop Royale — Plan Directeur de Refonte Visuelle 3D & Interface

Ce document récapitule le plan complet de passage de **Slop Royale** à un rendu **3D pré-rendu façon Clash Royale** (modèles 3D texturés et animés dans Blender → spritesheets 8 directions dans PixiJS) tout en conservant un jeu léger à 60 FPS sur mobile et des VFX temps réel réactifs.

---

## 1. Architecture Technique Cible

| Couche | Technologie | Choix retenu |
| :--- | :--- | :--- |
| **Modélisation 3D** | Tripo3D / TRELLIS / Hunyuan3D 2 | À partir des références A-pose générées dans `tools/3d-pipeline/refs/` |
| **Rigging & Animations** | Mixamo (bipèdes) / Rig Blender dédié (créatures) | 5 animations standard : `idle`, `walk`, `attack`, `ult`, `death` |
| **Rendu Pré-rendu** | Blender 5.3 headless (`tools/3d-pipeline/render_spritesheet.py`) | Caméra `85mm`, plongée `42°`, éclairage **Heure Dorée Cour Royale** unifié, vibrance/netteté Supercell, contour encre `#1A0F07` (`3 px`) |
| **Format & Compression** | Grille compacte `224×224` px/frame (`optimize_sheet.py`) | Export **WebP RGBA (`quality=92`, `alpha_quality=95`)** + `sheet.json` PixiJS v8 (`5 angles → 8 directions` par miroir horizontal) |
| **Rendu Temps Réel** | PixiJS v8 (`UnitSpriteFactory.ts` + `ArenaRenderer.ts`) | Ombre portée directionnelle, anneau héraldique de camp, orbe/auras dynamiques, particules encrées & hitstop |
| **VFX & Sorts** | `VfxLayer.ts` (temps réel) | **Ne pas pré-rendre les sorts/auras sur les personnages** : orbes, éclairs, flammes, blizzard, vortex et impacts restent dynamiques et fluides |

---

## 2. Phase 1 — Benchmark & Standard Qualité : `Tagi` 3D

**Objectif :** valider la chaîne complète et caler le niveau de netteté, de couleur et d'intégration dans l'arène avant de produire le reste du roster.

- [x] Vues A-pose Face & Dos (`tagi-apose-front.png`, `tagi-apose-back.png`)
- [x] Modèle 3D texturé (`tools/3d-pipeline/models/tagi/tagi.glb`) + 5 animations Mixamo (`idle`, `walk`, `attack`, `ult`, `death`)
- [x] Lecteur 8 directions + mort animée sur place dans `ArenaRenderer.ts` / `UnitSpriteFactory.ts`
- [x] Refonte qualité **224 px WebP**, éclairage heure dorée + vibrance/unsharp mask, contour `#1A0F07` 3 px
- [x] Ombre portée directionnelle au sol + Orbe Solaire dynamique attachée en combat
- [ ] **Points de finition relevés en test :**
  - **Animation `death` dans le sol :** recaler `min_z >= 0` par frame sur `death` dans `render_spritesheet.py` (certaines chutes Mixamo traversent légèrement `Z=0`).
  - **Boule jaune de Tagi :** à affiner ou retirer une fois les vrais VFX d'attaque/ultime retravaillés.
  - **Cercle de camp (`teamRing`) & transitions d'animations :** adoucir/redessiner le cercle sous les unités 3D (trop géométrique face à la 3D) et lisser les enchaînements `idle` ↔ `walk` ↔ `attack`.
- [ ] Validation finale en jeu par l'utilisateur (`npm run dev`)

---

## 3. Phase 2 — Migration des 14 Personnages & Skins

### Pipeline par personnage
1. Générer la référence A-pose propre (`tools/3d-pipeline/refs/<id>-apose-front.png`).
2. Générer le modèle 3D texturé (Tripo3D / Meshy / TRELLIS) → déposer dans `tools/3d-pipeline/models/<id>/`.
3. Rigger et exporter les animations (`idle`, `walk`, `attack`, `ult`, `death`).
4. Lancer Blender + optimisation WebP :
   ```powershell
   & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/3d-pipeline/render_spritesheet.py -- --id <id> --input tools/3d-pipeline/models/<id> --frame-size 224 --outline-px 3
   python tools/3d-pipeline/optimize_sheet.py packages/client/public/assets/characters/<id>
   ```
5. Déclarer `spritesheet: '/assets/characters/<id>/sheet.json'` dans `packages/shared/src/characters/registry.ts` et vérifier en jeu.

### Tableau de suivi du roster (14 personnages)

| ID | Nom | Morphologie / Rôle | Difficulté rig | Stratégie d'animation & armes | Ref A-pose | 3D + Rig | Spritesheet | En jeu |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `tagi` | Tagi | Humanoïde (robe) | Moyenne | Lévitation/petits pas + Orbe Solaire PixiJS | ✅ | ✅ | ✅ (224px WebP) | ✅ |
| `leoy` | Léoy | Humanoïde (combattant) | **Facile** | Mixamo bipède + épée attachée en main/VFX | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `viktor` | Viktor | Humanoïde (assassin) | **Facile** | Mixamo bipède + dagues + camouflage PixiJS | ✅ | 🔄 (FBX prêt) | ⬜ | ⬜ |
| `antonn` | Antonn | Humanoïde (lancier) | **Facile** | Mixamo bipède + lance foudre 3D (`--weapon spear`) | ✅ | ✅ | ✅ (224px WebP) | ✅ |
| `pauwl` | Pauwl | Humanoïde (dueliste) | **Facile** | Mixamo bipède + haches / dash | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `saasha` | Saasha | Humanoïde (archère) | **Facile** | Mixamo archer + flèches/poison PixiJS | ✅ | ⬜ | ⬜ | ⬜ |
| `batys` | Batys | Humanoïde (ninja/kunai) | **Facile** | Mixamo bipède + lancer kunai + clone | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `aleix` | Aleix | Colosse musclé | Moyenne | Mixamo lourd + grande épée 3D (`--weapon greatsword`) + bouclier PixiJS | ✅ | ✅ | ✅ (224px WebP) | ✅ |
| `al` | AL | Colosse blindé | Moyenne | Mixamo lourd + slam sismique | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `lantoin` | Lantoin | Humanoïde (robe/cape) | Moyenne | Mixamo petits pas + vortex PixiJS | ✅ | ⬜ | ⬜ | ⬜ |
| `elza` | Elza | Humanoïde (robe givre) | Moyenne | Mixamo petits pas + blizzard PixiJS | ✅ | ⬜ | ⬜ | ⬜ |
| `eeve` | Eeve | Humanoïde ailée (ange) | Moyenne | Mixamo + ailes statiques/battement procédural | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `yso` | Yso | Quadrupède (chat tigré) | **Difficile** | Rig quadrupède Blender / anim procédurale bond | ⏳ (quota 429) | ⬜ | ⬜ | ⬜ |
| `drogon` | Drogon | Dragon ailé (aérien) | **Difficile** | Rig dragon ailé + battement ailes Blender | ✅ | ⬜ | ⬜ | ⬜ |

---

## 4. Phase 3 — Tours 3D & Bâtiments d'Arène

**Meilleur rapport impact visuel / temps** (aucun rig bipède nécessaire) :
- **Tours principales** : `tower-blue` (Bleu Royal + Or) et `tower-red` (Pourpre Royal + Bronze), puis variantes d'arènes (`tower-dwarf-base`, `tower-great-pyramid`, `tower-black-galleon`).
- **Structure modulaire recommandée :**
  - **Base de tour statique 3D** pré-rendue en 4 états de dégradation (`100%`, `75%`, `40%`, `0% ruines`).
  - **Tourelle / défenseur / cristal supérieur** rendu sur **8 directions** qui pivote en temps réel vers la cible.
  - **Fissures incandescentes & débris** conservés en dynamique dans `ArenaRenderer.ts`.

---

## 5. Phase 4 — Attaques, Projectiles & VFX de Combat

| Type d'effet | Approche recommandée | Exemples |
| :--- | :--- | :--- |
| **Projectiles solides** | 3D pré-rendue orientée selon l'angle (optionnel) | Flèches de Saasha, Kunais de Batys, Haches de Pauwl, Lance d'Antonn |
| **Sorts & Énergies** | **PixiJS temps réel** (`VfxLayer.ts` + shaders) | Orbe Solaire de Tagi, Boule de feu de Drogon, Blizzard d'Elza, Vortex de Lantoin, Éclairs d'Antonn |
| **Auras & États** | **PixiJS temps réel** | Vide Statique de Léoy, Furtivité de Viktor, Poison, Bouclier d'Aleix, Grâce d'Eeve |

### Visuels d'attaques & d'ultimes à générer (après reset du quota d'images)
- [ ] **Remplacer les cercles vectoriels plats d'ultime (`ultOverlay` dans `UnitSpriteFactory.ts`) :** actuellement, quand un perso 3D déclenche/charge son ultime (ex. cercle bleu simple sur Antonn, anneaux géométriques sur Tagi), le tracé `PIXI.Graphics` plat contraste fortement avec le rendu 3D. À remplacer par de vrais VFX stylisés peints (runes lumineuses texturées, arcs électriques animés autour de la lance, ondes de choc radiales en dégradé/additive bloom, éclats/étincelles orientés).
- [ ] **Icônes / sprites de projectiles & sorts** peints cel-shadés alignés sur la direction artistique 3D (`tagi_orb` / Méga-Orbe Solaire, `drogon_fireball` / souffle infernal, flèches & flèche empoisonnée de `saasha`, lance de foudre d'`antonn`, kunai de `batys`, hache de `pauwl`, vortex de `lantoin`, blizzard d'`elza`).
- [ ] **Refonte visuelle des ultimes en combat :** séquences de télégraphe, arcs de frappe, impacts au sol et décals plus cohérents avec le volume 3D des personnages (pour remplacer les effets vectoriels basiques comme la petite boule jaune flottante de Tagi).
- [ ] **Synchronisation exacte animation ↔ projectile/impact :** caler l'instant de départ de chaque projectile sur la frame précise de lancer/frappe de l'animation 3D.
- [ ] **Polish des transitions d'animations 3D :** ajouter un léger *blend* / tempo adapté par personnage entre `idle`, `walk`, `attack` et `ult` pour un rendu plus fluide et naturel.

---

## 6. Phase 5 — Cohérence Globale de l'Interface (HUD & Menus) & Performances

1. **Poids & Chargement Progressif (critique dès > 5 persos 3D) :**
   - Aujourd'hui `sheet.webp` fait ~0,8–1,2 Mo par personnage (excellent pour un POC).
   - Dès que le roster dépassera ~12–15 Mo de spritesheets au total, **retirer `assets/characters/**` du pré-cache obligatoire PWA** et charger à la demande les spritesheets des **8 cartes du deck actif + cartes adverses** (avec cache runtime `StaleWhileRevalidate`).
   - Les portraits `card-*.png` / `card-*-160.png` restent pré-cachés instantanément pour des menus ultra-rapides.
2. **Harmonie HUD & Cartes :**
   - Conserver la charte **Obsidienne & Or Forgé Hextech** (`Cinzel` / `Plus Jakarta Sans`, sceaux en Pièces de Bronze).
   - Aligner tous les portraits de cartes sur le standard peint cel-shadé vibrant (Drogon déjà mis à jour au même niveau que Tagi/Yso).
   - Ajouter à terme un **aperçu animé (`idle_S`)** du personnage 3D dans la fiche détail de la collection.
3. **Automatisation Future (optionnelle) :**
   - Les Spaces Hugging Face gratuits étant instables pour du batch (`ZeroGPU` / `Not Found`), si tu souhaites automatiser la génération 3D des 13+ personnages d'un coup, connecter un script CLI ou MCP vers une **API GPU fiable** (**Tripo API**, **Meshy API**, ou **TRELLIS / Hunyuan3D sur Modal / RunPod** à ~0,05–0,20 € par modèle).
   - Le rigging et le contrôle visuel final resteront semi-assistés pour garantir zéro déformation sur les robes, ailes et créatures.
