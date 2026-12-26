---
name: slop-royale-progression-economy
description: >-
  Formules de scaling, économie Or Royal & Cristaux Transcendants, tables de coffres et clés d'idempotence reward_ledger de Slop Royale. À lire avant toute modification de la progression, des récompenses, des coffres, des ligues ou du PvE.
---

# Slop Royale — Économie, Progression & Idempotence

Ce document fige les formules et contrats de progression introduits en Phase 2 (`packages/shared/src/progression/` et `packages/worker/src/progression/`).

## 1. Monnaies & Niveaux

- **Pièces de Bronze** : ressource tactique exclusivement en combat (`0..10`), jamais persistée hors match.
- **Or Royal** (`royal_gold`) : monnaie principale de progression pour améliorer les cartes.
- **Cristaux Transcendants** (`transcendent_crystals`) : monnaie rare (coffres, paliers de ligue/saison, premières victoires de Boss PvE).
- **Niveau Joueur (`1..25`)** :
  - Seuils XP (`PLAYER_XP_THRESHOLDS`) : `[0, 50, 150, 300, 550, 900, 1350, 1950, 2700, 3650, 4800, 6200, 7900, 10000, 12500, 15500, 19100, 23400, 28500, 34500, 41500, 49700, 59300, 70500, 83500]`.
  - PV Donjon : `round(2500 * (1 + 0.06 * (playerLevel - 1)))` (Niv. 1 = `2500`, Niv. 15 = `4600`, Niv. 25 = `6100`).
  - Dégâts Donjon : `round(90 * (1 + 0.05 * (playerLevel - 1)))` (Niv. 1 = `90`, Niv. 15 = `153`, Niv. 25 = `198`).
  - Paliers de coffres automatiques (`PLAYER_LEVEL_MILESTONE_CHESTS`) : Niv. 2 (`silver`), 3 (`gold`), 5 (`obsidian`), 8 (`gold`), 10 (`obsidian`), 12 (`obsidian`), 15 (`obsidian`), 18 (`obsidian`), 20 (`obsidian`), 22 (`obsidian`), 25 (`obsidian`).
  - Correspondance PvE `getExpectedCardLevelForPlayerLevel(playerLevel)` : `1..2→1`, `3..5→2`, `6..8→3`, `9..10→4`, `11..13→5`, `14..15→6`, `16..18→7`, `19..21→8`, `22..23→9`, `24..25→10`. Le `recommendedLevel` des stages PvE désigne le **Niveau Joueur**.

## 2. Cartes & Scaling (`1..10`)

- **4 cartes de départ** (`STARTER_CARD_IDS`, débloquées dès la création du profil au niveau 1) : `tagi`, `leoy`, `aleix`, `viktor`.
- **7 cartes débloquables** : `saasha`, `elza`, `yso`, `lantoin`, `al`, `drogon`, `antonn`.
- **Multiplicateur de combat** : `1.08 ^ (cardLevel - 1)` appliqué via `getScaledCharacterStats` à `hp`, `damage`, `behaviors.healAmount`, `ultimate.shieldHp`, `ultimate.poisonDps`, `ultimate.auraDps`.
- **Déblocage dans un coffre** : si la carte n'est pas encore possédée, 1 copie la débloque au niveau 1 et `copies - 1` est crédité vers le niveau 2.
- **Normalisation** : en `training`, `quick` et `private` (Phase 2), `normalizeLevels: true` force toutes les cartes et tours au niveau 1 (`NORMALIZED_CARD_LEVEL = 1`, `NORMALIZED_PLAYER_LEVEL = 1`).
- **Anti-triche deck** : `sanitizeDeck(deck, ownedCardIds)` et `validateDeckSlotsPayload(..., ownedCardIds)` interdisent d'enregistrer ou jouer en ligne une carte non débloquée.

## 3. Coffres & Tables de Loot (`loot.ts`)

Tous les coffres sont à **ouverture instantanée** (aucun timer bloquant) et tirés 100 % côté serveur (`crypto.getRandomValues`) :
- **`wooden`** : 35–65 Or Royal, 12 % de 1–2 Cristaux, 10 XP, 2 cartes (4–6 copies totales).
- **`silver`** : 90–150 Or Royal, 35 % de 2–4 Cristaux, 25 XP, 3 cartes (9–13 copies totales).
- **`gold`** : 220–340 Or Royal, 70 % de 4–8 Cristaux, 55 XP, 3–4 cartes (18–26 copies totales).
- **`obsidian`** : 480–720 Or Royal, 100 % de 10–18 Cristaux, 120 XP, 4 cartes (32–44 copies totales).
- **`crystal`** *(non obtenable pour le moment)* : 300–450 Or Royal, 0 % de Cristaux Transcendants, 80 XP, 3 cartes (20–28 copies totales), + 1 skin aléatoire en fin d'ouverture (priorité aux skins non possédés). **Requiert obligatoirement 1 `crystal_key` pour s'ouvrir.**

## 3 bis. Clés Royales & Inventaire (`items.ts`, `player_items`)

- **Clé d’Amélioration (`upgrade_key`)** : applicable aux coffres standards (`wooden`..`legendary`, y compris le coffre quotidien). Donne **+50 % Or Royal, +50 % copies, +50 % XP, +50 % Cristaux (si > 0) et +1 slot carte bonus**.
- **Clé de Choix (`choice_key`)** : applicable aux coffres standards (cumulable avec `upgrade_key`). Garantit **1 troupe déjà débloquée** avec le plus gros lot de copies tiré.
- **Clé de Cristal (`crystal_key`)** : **seule possibilité** d'ouvrir un Coffre de Cristal (`tier === 'crystal'`). Les modificateurs `upgrade_key` et `choice_key` sont interdits sur ce palier.
- **Chances de drop de clé dans les coffres** (tirage indépendant `${baseSeed}:keydrop`) :
  - Clés standards (`upgrade_key` / `choice_key`, 50/50) : `wooden` **2 %**, `silver` **4 %**, `gold` **8 %**, `obsidian` **16 %**, `legendary` **32 %**, `crystal` **0 %**.
  - Clé de Cristal (`crystal_key`, ×0,1) : `wooden` **0,2 %**, `silver` **0,4 %**, `gold` **0,8 %**, `obsidian` **1,6 %**, `legendary` **3,2 %**, `crystal` **0 %**.

## 4. Clés d'Idempotence `reward_ledger`

Toute opération économique insère une clé `UNIQUE` dans `reward_ledger` dans le même `db.batch()` que les mises à jour de soldes :
- Coffre quotidien : `daily-wooden:<userId>:<YYYY-MM-DD>` (UTC)
- Ouverture de coffre : `chest-open:<userId>:<chestId>`
- Amélioration de carte : `card-upgrade:<userId>:<cardId>:lv<nextLevel>`
- Cadeau de bienvenue : `milestone:welcome-chest:<userId>`
- Liaison de compte invité : `milestone:account-bound:<userId>`
- Palier de niveau joueur : `milestone:player-level:<userId>:<level>`
