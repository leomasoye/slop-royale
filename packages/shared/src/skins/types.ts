export type SkinRarity = 'rare' | 'epic' | 'legendary' | 'mythic';

export type SkinAcquisition = 'shop' | 'quest' | 'secret_quest' | 'event';

export type ShopCurrency = 'royal_gold' | 'transcendent_crystals';

export interface SkinPrice {
  currency: ShopCurrency;
  amount: number;
}

export interface SkinDef {
  id: string;
  characterId: string;
  name: string;
  shortLabel: string;
  description: string;
  rarity: SkinRarity;
  portraitAsset: string;
  /** Alias combat principal (= spriteFrontUrl). */
  spriteAsset: string;
  spriteFrontUrl: string;
  spriteBackUrl: string;
  acquisition: SkinAcquisition;
  price?: SkinPrice;
  questId?: string;
  hiddenUntilOwned?: boolean;
  accentColor?: string;
}

export type EquippedSkinsMap = Record<string, string>;
