---
name: slop-royale-roadmap-context
description: >-
  Protocole de gestion du contexte et de suivi de la roadmap Slop Royale (profils, progression, cartes/coffres, arènes/hazards, ranked, mode solo PvE/boss). À lire automatiquement avant toute tâche liée à l'une de ces fonctionnalités.
---

# Slop Royale — Gestion du Contexte & Roadmap

Ce projet évolue sur plusieurs chantiers majeurs. Pour éviter de saturer le contexte ou de perdre la cohérence entre sessions, applique **systématiquement** ce protocole :

## 1. Chargement minimal en début de session
Lis **uniquement** ces 3 documents avant d'explorer le code :
1. [docs/ROADMAP.md](../../../docs/ROADMAP.md) — pour identifier la phase active et ses prérequis.
2. [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) — pour connaître l'état réel des fichiers et bindings.
3. La fiche `docs/specs/phase-X-*.md` correspondant à la tâche demandée.

Si une question porte sur un choix produit/architecture déjà tranché (auth, niveaux en ranked, coffres, PvE Cloudflare, monnaies), consulte [docs/DECISIONS.md](../../../docs/DECISIONS.md) au lieu de re-questionner l'utilisateur.

## 2. Règles d'exécution
- **Ne déborde pas** du périmètre `Scope IN` de la fiche de phase active.
- **Respecte** les skills transverses :
  - `slop-royale-security` (cookies `HttpOnly`, hashes `SHA-256`, idempotence `reward_ledger`, zéro résultat client).
  - `slop-royale-art-direction`, `slop-royale-game-feel`, `slop-royale-audio-craft`, `anti-slop-visual-audit`.
- **Préserve** toujours les 4 modes existants (Entraînement, Solo Bot, Partie Rapide, Salon Privé).

## 3. Clôture obligatoire d'une phase
Avant de déclarer une phase terminée :
1. Exécute `npm run typecheck` et les tests Vitest (`packages/shared`, et `packages/worker` le cas échéant).
2. Coche la phase dans [docs/ROADMAP.md](../../../docs/ROADMAP.md).
3. Mets à jour [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) avec les nouveaux fichiers, routes et tables D1 créés.
