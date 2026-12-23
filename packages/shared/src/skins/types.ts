export type SkinRarity = 'rare' | 'epic' | 'legendary' | 'mythic';

export type SkinAcquisition = 'shop' | 'quest' | 'secret_quest' | 'event' | 'pve_boss';

export type ShopCurrency = 'royal_gold' | 'transcendent_crystals';

export interface SkinPrice {
  currency: ShopCurrency;
  amount: number;
}

export interface SkinVfxOverrides {
  /** Primary hex color (0xRRGGBB) for attacks, impacts, aura & ultimate. */
  accentColor?: number;
  /** Secondary highlight hex color (0xRRGGBB) for particles & inner rings. */
  secondaryColor?: number;
  /** Short UI summary of in-game VFX changes (shown in shop & card inspector). */
  vfxSummary?: string;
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
  spriteFrontWalkUrl?: string;
  spriteFrontAttackUrl?: string;
  spriteBackWalkUrl?: string;
  spriteBackAttackUrl?: string;
  /** Optional 3D spritesheet atlas URL (PixiJS JSON + WebP). */
  spritesheet?: string;
  acquisition: SkinAcquisition;
  price?: SkinPrice;
  questId?: string;
  pveStageId?: string;
  unlockHint?: string;
  hiddenUntilOwned?: boolean;
  accentColor?: string;
  /** Custom in-game combat VFX overrides (used by Legendary & Mythic skins). */
  vfx?: SkinVfxOverrides;
}

export type EquippedSkinsMap = Record<string, string>;
