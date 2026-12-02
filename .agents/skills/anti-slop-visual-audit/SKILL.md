---
name: anti-slop-visual-audit
description: >-
  Six-point craft & anti-slop visual audit checklist for game UI and painted assets. Use before finalizing any visual redesign, sprite integration, or HUD update to catch flat vector placeholders, SaaS clichés, clipping, or cutout halos.
---

# Audit Visuel Anti-Slop (Grille de Contrôle Obligatoire)

Avant de considérer une refonte graphique ou un nouvel asset comme terminé, vérifier chacun des 6 points suivants :

1. **Matérialité Tangible** :
   - Les surfaces possèdent-elles une texture/grain réel (pierre, chêne, parchemin, herbe peinte) plutôt que des aplats unis numériques ?
   - Les métaux (or, fer, bronze) ont-ils un dégradé multi-étapes avec reflet spéculaire supérieur et ombre inférieure ?

2. **Profondeur Z & Biseaux Physiques** :
   - Chaque bouton et panneau cliquable a-t-il un biseau directionnel (lumière en haut, épaisseur solide en bas) et un enfoncement physique au clic ?
   - Le décor de l'arène sépare-t-il clairement les plans (sol → eau → berge 2.5D → ponts → unités → donjons → projectiles/VFX) ?

3. **Zéro Cliché Web / SaaS** :
   - Aucune police système/SaaS (`Inter`, `Roboto`, `Space Grotesk`), aucun badge pilule web générique, aucune carte Tailwind plate.

4. **Lisibilité Instantanée à 375px (Mobile)** :
   - Les unités Bleu Royal et Pourpre Royal se distinguent-elles en moins de 0.3s sur la pelouse ?
   - Les coûts en **Pièces de Bronze** (jamais `€`), les PV des tours et le chrono sont-ils lisibles d'un coup d'œil ?
   - Les boutons d'en-tête (Menu, Son/Mute, Chrono, Badge) tiennent-ils sur une ligne à `375px` sans débordement ?

5. **Inspection Visuelle Réelle des Assets (`read_file`)** :
   - Ouvrir chaque asset généré/détouré clé avec `read_file`.
   - Vérifier : zéro texte parasite généré dans l'image, zéro frange magenta/blanche autour des silhouettes, cadrage centré, lumière cohérente haut-gauche.

6. **Juice & Retours Physiques (`slop-royale-game-feel`)** :
   - Impact avec flash lumineux, particules cel-shadées encrées (pas uniquement des ronds uniformes), traits d'impact BD sur les gros coups, chiffres de dégâts lisibles, courbes `easeOut`, recul des donjons et dégradation progressive (`<60 %` / `<25 % PV`).
   - Hitstop visuel (`30–65 ms`) et micro-zoom sur les gros coups sans jamais désynchroniser la simulation (ni slow-mo sur KO de donjon).
   - Marques au sol (`MAX_DECALS = 16`), afterimages (`MAX_AFTERIMAGES = 24`), fantômes de mort (`MAX_DEATH_GHOSTS = 12`) et orbes d'ultime (`MAX_ULT_ORBS = 18`) plafonnés et détruits proprement au reset.
   - **Respect strict de la furtivité** : ni l'aperçu d'aggro au drag ni les fantômes d'éjection ne doivent révéler un Viktor ennemi invisible.

7. **Audit Audio, Tactilité & Lisibilité ×3 (`slop-royale-audio-craft`)** :
   - Zéro bip synthétique brut ; tous les effets passent par `AudioEngine` avec panoramique stéréo, variation de pitch et voice-budget (zéro saturation en Mort Subite ×3).
   - Nappe d'ambiance dynamique coupée proprement en quittant l'arène ou en Mute.
   - Bouton Mute accessible et persistant (`AudioToggleButton`), haptiques légères synchronisées avec l'état muet.
   - Tout personnage du `CHARACTER_REGISTRY` possède son bloc `feedback` complet (`weight`, `impactSound`, `particleMotif`, `accentColor`).
