# Phase 6 — Boutique Journalière & Skins de Personnages

> **Prérequis** : Phases 2, 5 | **Statut** : `[ ]`

## Objectif
Ajouter une **Boutique Journalière** permettant de dépenser son Or Royal pour acheter des copies de cartes, ainsi qu'un **système de Skins visuels** extensibles (visibles à la fois sur les portraits **et en combat dans PixiJS**), avec une interface épurée pour changer d'apparence sans surcharger le lobby ni la collection.

## Scope IN

### 1. Registre des Skins & Catalogue Boutique (`packages/shared/src/skins/` & `packages/shared/src/shop/`)
- **Registre extensible `SKIN_REGISTRY` (`packages/shared/src/skins/`)** :
  - `SkinDef` : `id`, `characterId`, `name`, `description`, `rarity`, `portraitAsset`, `spriteAsset` (spritesheet de combat dédiée), `acquisition` (`'shop' | 'quest' | 'secret_quest' | 'event'`), `price?: { currency: 'royal_gold' | 'transcendent_crystals'; amount: number }`, `questId?: string`, `hiddenUntilOwned?: boolean` (pour les skins de quêtes secrètes).
  - Les prix, monnaies et modes d'obtention sont 100 % pilotés par ce registre afin de pouvoir être ajustés ou enrichis sans modifier la logique métier.
- **2 skins de lancement** (suivant `slop-royale-sprite-pipeline`) :
  1. **Aleix — « Dark Arc »** (`aleix_dark_arc`) : version sombre / gothique avec tatouages (portrait + spritesheet complète en jeu).
  2. **Viktor — « Sans Capuche »** (`viktor_unhooded`) : Viktor sans capuche, cheveux bruns avec mèches blondes et raie au milieu (*middle part*) (portrait + spritesheet complète en jeu).
- **Générateur d'offres journalières (`packages/shared/src/shop/`)** :
  - Génération déterministe par jour UTC (`YYYY-MM-DD`) et par joueur (ou globale) de **3 à 4 offres de cartes** achetables en **Or Royal** (copies de cartes débloquées, quantités et prix variables selon la rareté/niveau, 1 achat max par emplacement et par jour).
  - Règle de résolution de la vitrine skins : expose les skins achetables (`acquisition === 'shop'`) et masque automatiquement les skins `hiddenUntilOwned: true` tant qu'ils ne sont pas débloqués.

### 2. Propagation en Combat (`packages/shared/src/engine/` & `GameRoomCore`)
- Ajout du champ optionnel `skinId?: string` sur `Unit` (et `equippedSkins: Partial<Record<CharacterId, string>>` dans `SeatProgression` / `createInitialGameState`).
- En multijoueur / Ranked / PvE, `GameRoomDO` charge les skins équipés **depuis D1** (jamais depuis le client) pour garantir qu'un joueur ne peut afficher que des skins possédés.
- `perspective.ts` (`sanitizeStateForViewer` / `toDisplayState`) conserve `skinId` sur les unités visibles (information purement cosmétique, aucune fuite stratégique).
- Les modes locaux (Entraînement, Solo vs Bot) lisent les skins équipés depuis le profil chargé (avec repli sur le cache local).

### 3. Schéma D1 (`0007_shop_skins.sql`) & Endpoints Worker (`packages/worker/src/shop/`)
- **Migration `0007_shop_skins.sql`** :
  - `player_skins (user_id TEXT NOT NULL, skin_id TEXT NOT NULL, source TEXT NOT NULL, acquired_at INTEGER NOT NULL, PRIMARY KEY (user_id, skin_id))`
  - `player_equipped_skins (user_id TEXT NOT NULL, card_id TEXT NOT NULL, skin_id TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, card_id))`
  - `player_shop_daily_purchases (user_id TEXT NOT NULL, day_key TEXT NOT NULL, slot_index INTEGER NOT NULL, offer_id TEXT NOT NULL, purchased_at INTEGER NOT NULL, PRIMARY KEY (user_id, day_key, slot_index))`
- **Service & Routes (`packages/worker/src/shop/`)** :
  - `GET /api/shop` : retourne les offres journalières du jour UTC (avec état acheté/disponible + chrono de reset) et le catalogue des skins visibles (statut possédé / équipé / prix / source).
  - `POST /api/shop/daily/:slotIndex/buy` : vérifie le solde d'Or Royal, débite de façon atomique, crédite les copies de cartes, enregistre l'achat dans `player_shop_daily_purchases` et dans `reward_ledger` (`shop-daily:<userId>:<YYYY-MM-DD>:<slotIndex>`).
  - `POST /api/shop/skins/:skinId/buy` : vérifie que le skin est achetable en boutique et non déjà possédé, débite la monnaie configurée (Or Royal ou Cristaux Transcendants), insère dans `player_skins` et `reward_ledger` (`shop-skin:<userId>:<skinId>`).
  - `POST /api/skins/:cardId/equip` : équipe un skin possédé (ou `null` pour revenir à l'apparence par défaut) après vérification d'ownership dans `player_skins`.
  - **Hook Quêtes (`packages/worker/src/quests/`)** : extension optionnelle de `QuestReward` pour pouvoir attribuer un `skinId` lors de la réclamation d'une quête (normale ou secrète) de manière idempotente.
  - Toutes les routes respectent `slop-royale-security` : cookie `HttpOnly`, contrôle `Origin` strict, rate limiting IP, `Cache-Control: no-store, private`.

### 4. Rendu PixiJS & Assets (`packages/client/src/game/`)
- `UnitSpriteFactory.ts` : support d'une clé de texture `(defId, skinId)` avec chargement **lazy** des spritesheets de skins uniquement lorsqu'un joueur de la partie équipe ce skin (aucun surcoût mémoire si le skin n'est pas utilisé).
- Production et intégration des spritesheets + portraits pour **Aleix (Dark Arc)** et **Viktor (Sans Capuche)** selon `slop-royale-sprite-pipeline` (détourage propre, zéro halo, cohérence d'échelle et d'éclairage en arène).

### 5. Interface Client Épurée (`packages/client/src/ui/`)
- **Vue Boutique (`ShopTabView.tsx`)** accessible depuis `LobbyShell.tsx` (DA Obsidienne & Or Forgé) :
  - Section 1 : **Boutique Journalière** (cartes en Or Royal + compte à rebours avant 00:00 UTC + feedback sonore/visuel à l'achat).
  - Section 2 : **Apparences (Skins)** : cartes de skins mettant en avant le portrait et un aperçu du sprite en jeu, prix variable ou badge « Quête », bouton **Acheter** ou **Équiper** direct si déjà débloqué.
- **Changement de skin sans surcharge dans la Collection (`CardsTabView.tsx` / `DeckWorkshop.tsx`)** :
  - Aucune icône superflue sur les cartes qui n'ont pas de skin.
  - Sur la fiche détail d'un personnage disposant d'au moins 1 skin (ex. Aleix, Viktor), un **sélecteur compact en 1 clic** (pastilles / carrousel minimaliste `Classique · Dark Arc`) permet de basculer d'apparence instantanément, mettant à jour le portrait dans le deck, la main et l'arène.

## Scope OUT
- Paiements en argent réel (Stripe / IAP) — uniquement Or Royal, Cristaux Transcendants et récompenses de quêtes.
- Skins de tours ou d'arènes (envisageable ultérieurement).
- Modifications de stats liées aux skins (les skins sont **100 % cosmétiques**).

## Critères de Validation (DoD)
- Tests Vitest (`packages/shared` & `packages/worker`) sur : génération journalière déterministe, achat idempotent (impossible d'acheter 2 fois le même slot ou le même skin), refus en cas de solde insuffisant, refus d'équiper un skin non possédé, et propagation de `skinId` dans l'état de jeu.
- Les 2 skins (**Aleix Dark Arc** et **Viktor Sans Capuche**) s'affichent correctement sur les portraits, dans la main et en combat PixiJS (y compris en miroir vertical joueur 1).
- Les 4 modes existants (Entraînement, Solo Bot, Partie Rapide, Salon Privé) restent 100 % fonctionnels.
- `npm run typecheck` et `npm run test` verts.
