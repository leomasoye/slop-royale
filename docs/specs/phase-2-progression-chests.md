# Phase 2 — Progression, Niveaux de Cartes, Monnaies & Coffres

> **Prérequis** : Phase 1 | **Statut** : `[ ]`

## Objectif
Implémenter la boucle de progression complète : XP & niveaux joueur, déblocage & amélioration des cartes (niveaux 1 à 10), économie **Or Royal** + **Cristaux Transcendants**, **1 Coffre en Bois gratuit par jour**, et **coffres gagnables à ouverture instantanée**.

## Scope IN
1. **Contrats partagés (`packages/shared/src/progression/` & `characters/`)** :
   - Enrichir `CharacterDef` avec `rarity: 'common' | 'rare' | 'epic' | 'legendary'`, `starterCard: boolean`, `unlockArenaId: string`.
   - Définir les 4 cartes de départ débloquées dès le niveau 1 (`tagi`, `leoy`, `aleix`, `viktor`).
   - `scaling.ts` : courbes de progression (XP joueur → niveau 1..15, PV tour selon niveau joueur, stats carte selon niveau 1..10, coût en copies + **Or Royal** par niveau).
   - `options.cardLevels?: [Record<string, number>, Record<string, number>]` et `options.normalizeLevels?: boolean` dans `createInitialGameState`.
   - `sanitizeDeck(deck, ownedCardIds?)` : filtre côté serveur pour interdire de jouer une carte non débloquée.
2. **Schéma D1 (`0003_progression.sql`)** :
   - `player_cards (user_id TEXT, card_id TEXT, level INTEGER DEFAULT 1, copies INTEGER DEFAULT 0, unlocked_at INTEGER, PRIMARY KEY (user_id, card_id))`
   - `player_chests (id TEXT PK, user_id TEXT NOT NULL, tier TEXT NOT NULL, source TEXT NOT NULL, created_at INTEGER, opened_at INTEGER)`
   - `player_daily_claims (user_id TEXT, claim_type TEXT, claim_date TEXT, claimed_at INTEGER, PRIMARY KEY (user_id, claim_type, claim_date))`
   - `reward_ledger (idempotency_key TEXT PK, user_id TEXT NOT NULL, reason TEXT NOT NULL, delta_gold INTEGER, delta_crystals INTEGER, delta_xp INTEGER, payload_json TEXT, created_at INTEGER)`
3. **Service Économie & Coffres (`packages/worker/src/progression/`)** :
   - `ProgressionService` avec transactions atomiques D1 + vérification `idempotency_key` systématique.
   - **Coffre en Bois quotidien** (`POST /api/chests/daily/claim`) : gratuit 1 fois/jour (`claim_date` UTC), ouverture instantanée, donne Or Royal + copies de cartes (+ faible chance de Cristaux Transcendants).
   - **Coffres de récompense** (`wooden`, `silver`, `gold`, `obsidian`) : ouverture instantanée via `POST /api/chests/:id/open` (ou ouverture directe à l'obtention + historique), tables de loot pondérées côté serveur.
   - **Amélioration de cartes** (`POST /api/cards/:cardId/upgrade`) : vérifie copies + Or Royal, déduit et incrémente le niveau + octroie de l'XP joueur.
4. **UI Client (`packages/client`)** :
   - Refonte de `DeckBuilderModal.tsx` en onglet/vue **Collection & Decks** (cartes verrouillées grisées avec condition, barre de copies `X/Y`, badge niveau, bouton Améliorer en Or Royal).
   - Widget **Coffre en Bois Quotidien** + réserve de coffres à ouvrir instantanément dans le lobby.
   - `ChestOpeningModal.tsx` : animation d'ouverture, révélation carte par carte, SFX dédiés dans `AudioEngine.ts`.
   - Affichage Or Royal & Cristaux Transcendants dans le header du lobby (respect strict de `slop-royale-art-direction`).
5. **Skill à créer** :
   - `.agents/skills/slop-royale-progression-economy/SKILL.md` documentant toutes les formules et clés d'idempotence.

## Scope OUT
- Pas encore de gains via Ranked (Phase 4) ni PvE (Phase 5) — en Phase 2 on teste les récompenses via le coffre quotidien, les jalons de profil et les outils/tests serveur.

## Critères de Validation (DoD)
- Tests Vitest sur les courbes de scaling, la normalisation, et la non-régression de `reward_ledger` (double-requête sur `daily/claim` ou `chest/open` refusée/idempotente).
- Impossible côté client de jouer une carte non possédée en multijoueur.
- `npm run typecheck` + `npm run test` verts.
