# Slop Royale — Feuille de Route Maître

> **Index unique** de la roadmap Profils, Progression, Arènes, Ranked & Solo PvE.
> Tout agent qui travaille sur cette roadmap **DOIT** suivre le protocole de session ci-dessous.

---

## Protocole de Session Agent (Gestion du Contexte)

1. **Chargement minimal (3 fichiers)** : Au début d'une tâche, lire uniquement :
   - `docs/ROADMAP.md` (ce fichier)
   - `docs/ARCHITECTURE.md` (carte technique vivante)
   - La fiche `docs/specs/phase-X-*.md` de la phase active (et `docs/DECISIONS.md` uniquement si un choix d'architecture est questionné).
2. **Skills obligatoires** : Respecter les invariants de `.agents/skills/` (`slop-royale-security`, `slop-royale-art-direction`, `slop-royale-game-feel`, `slop-royale-audio-craft`, `slop-royale-sprite-pipeline`, `anti-slop-visual-audit`) ainsi que les skills créées en Phase 2 et Phase 3.
3. **Périmètre strict** : Ne pas modifier de fonctionnalités hors de la phase active sans mettre à jour sa fiche de spec.
4. **Clôture de phase** :
   - Exécuter `npm run typecheck` (et la suite Vitest à partir de la Phase 0).
   - Cocher la phase terminée dans ce fichier (`[x]`).
   - Mettre à jour `docs/ARCHITECTURE.md` pour refléter le nouvel état réel du code.

---

## Invariant Modes de Jeu Préservés

À chaque phase, ces 4 modes existants doivent rester **100 % fonctionnels** :
- **Camp d'Entraînement** (1v0 local, 1 pont, tour 10 000 PV, cartes normalisées)
- **Duel Solo vs Bot** (local hors-ligne, 4 difficultés : Écuyer, Chevalier, Roi, Dieu)
- **Partie Rapide (1v1 non classé)** (matchmaking `quick` sans enjeu de trophées)
- **Salon Privé (Amis)** (code 6 caractères, lien & QR, rematch)

---

## État des Phases

| Phase | Statut | Dépendances | Objectif | Fiche |
| :--- | :---: | :--- | :--- | :--- |
| **Phase 0** — Fondations & Modularisation | [x] | Aucune | Découpage `simulation.ts` & `App.tsx`, Vitest, D1 local/prod | [phase-0-foundations.md](./specs/phase-0-foundations.md) |
| **Phase 1** — Profils & Authentification | [x] | Phase 0 | Invité instantané + liaison compte, cookies `HttpOnly`, D1 `users`/`sessions` | [phase-1-profiles-auth.md](./specs/phase-1-profiles-auth.md) |
| **Phase 2** — Progression, Cartes & Coffres | [x] | Phase 1 | XP/niveaux joueur & cartes, Or Royal, Cristaux Transcendants, coffre bois quotidien + coffres instantanés | [phase-2-progression-chests.md](./specs/phase-2-progression-chests.md) |
| **Phase 3** — Arènes, Ponts & Hazards | [x] | Phase 0 | Registre d'arènes, ponts variables, lave/météorites déterministes, bot adaptatif, lazy Pixi | [phase-3-arenas-hazards.md](./specs/phase-3-arenas-hazards.md) |
| **Phase 4** — Ranked & Classement | [x] | Phases 1, 2, 3 | File `ranked` par trophées, ligues & caps de niveau, leaderboard, historique | [phase-4-ranked-leaderboard.md](./specs/phase-4-ranked-leaderboard.md) |
| **Phase 5** — Mode Solo PvE & Boss | [x] | Phases 2, 3 | Défense par vagues & Boss multi-phases chronométrés sur `GameRoomDO` (`pve`) | [phase-5-solo-pve-bosses.md](./specs/phase-5-solo-pve-bosses.md) |
| **Phase 6** — Boutique & Skins | [x] | Phases 2, 5 | Boutique journalière (cartes en Or Royal), skins en jeu (Aleix Dark Arc, Viktor Sans Capuche), sélecteur épuré | [phase-6-shop-skins.md](./specs/phase-6-shop-skins.md) |
| **Phase 7** — Saisons & Audits Qualité | [ ] | Phases 4, 5, 6 | Audits visuel/audio/game-feel/sécurité, rollover saisons Ranked, équilibrage | [phase-7-polish-seasons.md](./specs/phase-7-polish-seasons.md) |

---

## Prochaine Action Recommandée

- Démarrer la **Phase 7** ([phase-7-polish-seasons.md](./specs/phase-7-polish-seasons.md)) : audits visuel/audio/game-feel/sécurité, rollover saisons Ranked et équilibrage.
