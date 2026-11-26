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
   - Les coûts en `€`, les PV des tours et le chrono sont-ils lisibles d'un coup d'œil ?

5. **Inspection Visuelle Réelle des Assets (`read_file`)** :
   - Ouvrir chaque asset généré/détouré clé avec `read_file`.
   - Vérifier : zéro texte parasite généré dans l'image, zéro frange magenta/blanche autour des silhouettes, cadrage centré, lumière cohérente haut-gauche.

6. **Juice & Retours Physiques** :
   - Impact avec flash lumineux, particules chaudes, chiffres de dégâts lisibles, recul des donjons et micro *screen-shake* sur les gros coups.
