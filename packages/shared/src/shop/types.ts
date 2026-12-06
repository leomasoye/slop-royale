import type { PlayerProfile } from '../profile.js';
import type { SkinDef } from '../skins/types.js';

export interface DailyShopOfferDef {
  slotIndex: number;
  offerId: string;
  cardId: string;
  copies: number;
  priceGold: number;
  discountPercent?: number;
}

export interface DailyShopOfferView extends DailyShopOfferDef {
  purchased: boolean;
  purchasedAt: number | null;
  currentLevel: number;
  currentCopies: number;
}

export interface ShopSkinCatalogItem {
  skin: SkinDef;
  owned: boolean;
  equipped: boolean;
  canPurchase: boolean;
}

export interface ShopSnapshotResponse {
  dayKey: string;
  nextResetAt: number;
  dailyOffers: DailyShopOfferView[];
  skins: ShopSkinCatalogItem[];
}

export interface BuyDailyOfferResponse {
  profile: PlayerProfile;
  offer: DailyShopOfferView;
  shop: ShopSnapshotResponse;
}

export interface BuySkinResponse {
  profile: PlayerProfile;
  skin: SkinDef;
  shop: ShopSnapshotResponse;
}

export interface EquipSkinResponse {
  profile: PlayerProfile;
  cardId: string;
  skinId: string | null;
}
