# Slop Royale — Pipeline 3D → Spritesheet Clash Royale

Ce dossier contient les références A-pose et le script Blender automatisé pour transformer un modèle 3D animé (`.glb` / `.fbx`) en spritesheet PixiJS (`sheet.png` + `sheet.json`) fidèle à la direction artistique de **Slop Royale**.

---

## 1. Prérequis : installer Blender (gratuit)

Sous Windows (PowerShell) :

```powershell
winget install BlenderFoundation.Blender
```

Ou télécharger directement sur https://www.blender.org/download/ (Blender 4.2+ ou 5.x).

---

## 2. Générer le modèle 3D de Tagi (Tripo3D ou Meshy)

1. Ouvre **Tripo3D** (https://studio.tripo3d.ai) ou **Meshy** (https://www.meshy.ai).
2. Choisis **Image-to-3D** (ou **Multi-View** si disponible) et importe :
   - Face : `tools/3d-pipeline/refs/tagi-apose-front.png`
   - Dos (optionnel en Multi-View) : `tools/3d-pipeline/refs/tagi-apose-back.png`
3. Génère le modèle, puis lance l'**Auto-Rigging** (intégré à Tripo3D/Meshy, ou gratuitement via **Mixamo** https://www.mixamo.com en exportant en `.fbx` ou `.glb`).

---

## 3. Récupérer les 3 animations (`idle`, `walk`, `attack`)

Dépose les fichiers dans `tools/3d-pipeline/models/tagi/` selon l'une des deux options :

- **Option A — 3 fichiers séparés (recommandé avec Mixamo / Tripo) :**
  - `idle.glb` (ou `.fbx`) — pose d'attente calme
  - `walk.glb` (ou `.fbx`) — marche fluide
  - `attack.glb` (ou `.fbx`) — incantation / lancer de sort (*Spell Cast* / *Magic Attack*)
- **Option B — 1 fichier unique multi-actions :**
  - `tagi.glb` (ou `.fbx`) contenant les actions nommées `idle`, `walk`, `attack`.

---

## 4. Lancer le rendu automatique Blender → PixiJS

Depuis la racine du dépôt :

```powershell
blender --background --python tools/3d-pipeline/render_spritesheet.py -- --id tagi --input tools/3d-pipeline/models/tagi
```

### Options utiles
- `--yaw-offset 180` (ou `90` / `-90`) : corrige l'orientation si ton export Mixamo/Tripo ne regarde pas vers l'avant par défaut.
- `--frame-size 192` : taille carrée de chaque frame en pixels (défaut `192`).
- `--angles 5` : rend `S, SE, E, NE, N` (5 angles, symétrie miroir pour 8 directions) ; `--angles 2` pour `S, N` rapide.
- `--outline-px 2` : contour encre `#1A0F07` (mettre `0` pour désactiver).

### Fichiers générés
- `packages/client/public/assets/characters/tagi/sheet.png` — atlas RGBA prêt pour le jeu
- `packages/client/public/assets/characters/tagi/sheet.json` — descripteur PixiJS v8 (`idle_S`, `walk_S`, `attack_S`, ..., `walkDown`, `walkUp`, `attackDown`, `attackUp`)
- `tools/3d-pipeline/output/tagi/preview.png` — planche contact sur damier pour vérifier le rendu
