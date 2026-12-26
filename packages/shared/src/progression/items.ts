import type { ChestTier, PlayerInventoryItem } from './types.js';

export type KeyItemId = 'upgrade_key' | 'choice_key' | 'crystal_key';
export type InventoryItemId = KeyItemId;
export type InventoryItemRarity = 'epic' | 'legendary';

export interface InventoryItemDef {
  id: InventoryItemId;
  name: string;
  shortName: string;
  rarity: InventoryItemRarity;
  description: string;
  shortEffect: string;
  howToObtain: string;
  accentHex: string;
  borderHex: string;
  bgHex: string;
  applicableTiers: readonly ChestTier[];
  mandatoryForCrystal?: boolean;
}

export const KEY_ITEM_IDS: readonly KeyItemId[] = [
  'upgrade_key',
  'choice_key',
  'crystal_key',
] as const;

export const UPGRADE_KEY_LOOT_MULTIPLIER = 1.5;
export const UPGRADE_KEY_BONUS_SLOTS = 1;

const STANDARD_CHEST_TIERS: readonly ChestTier[] = [
  'wooden',
  'silver',
  'gold',
  'obsidian',
  'legendary',
] as const;

export const INVENTORY_ITEM_REGISTRY: Record<InventoryItemId, InventoryItemDef> = {
  upgrade_key: {
    id: 'upgrade_key',
    name: 'Clé d’Amélioration',
    shortName: 'Amélioration',
    rarity: 'epic',
    description:
      'Booste un coffre standard à l’ouverture : +50 % Or Royal, +50 % copies de cartes, +50 % XP, +50 % Cristaux (si présents) et +1 champion bonus.',
    shortEffect: '+50 % butin & +1 carte bonus',
    howToObtain: 'Drop rare dans les coffres standards (Bois à Légendaire).',
    accentHex: '#FACC15',
    borderHex: '#D97706',
    bgHex: '#2D2207',
    applicableTiers: STANDARD_CHEST_TIERS,
  },
  choice_key: {
    id: 'choice_key',
    name: 'Clé de Choix',
    shortName: 'Choix',
    rarity: 'epic',
    description:
      'Permet de sélectionner une troupe déjà débloquée : elle est garantie dans le coffre avec le plus gros lot de copies tiré.',
    shortEffect: '1 troupe débloquée garantie',
    howToObtain: 'Drop rare dans les coffres standards (Bois à Légendaire).',
    accentHex: '#34D399',
    borderHex: '#0AC8B9',
    bgHex: '#082E3A',
    applicableTiers: STANDARD_CHEST_TIERS,
  },
  crystal_key: {
    id: 'crystal_key',
    name: 'Clé de Cristal',
    shortName: 'Cristal',
    rarity: 'legendary',
    description:
      'Seule clé capable de briser le sceau d’un Coffre de Cristal. Il faut posséder le coffre et 1 Clé de Cristal pour l’ouvrir.',
    shortEffect: 'Requise pour Coffre de Cristal',
    howToObtain: 'Drop rare dans les coffres standards (Bois à Légendaire).',
    accentHex: '#22D3EE',
    borderHex: '#C084FC',
    bgHex: '#1A1033',
    applicableTiers: ['crystal'],
    mandatoryForCrystal: true,
  },
};

export function isValidInventoryItemId(id: unknown): id is InventoryItemId {
  return typeof id === 'string' && id in INVENTORY_ITEM_REGISTRY;
}

export function getInventoryItemDef(id: string): InventoryItemDef | undefined {
  return isValidInventoryItemId(id) ? INVENTORY_ITEM_REGISTRY[id] : undefined;
}

export function getAllKeyItemDefs(): readonly InventoryItemDef[] {
  return KEY_ITEM_IDS.map((id) => INVENTORY_ITEM_REGISTRY[id]);
}

export function getInventoryItemCount(
  inventory: readonly PlayerInventoryItem[] | null | undefined,
  itemId: InventoryItemId
): number {
  if (!inventory || inventory.length === 0) return 0;
  const entry = inventory.find((item) => item.itemId === itemId);
  return entry && Number.isFinite(entry.quantity) ? Math.max(0, Math.floor(entry.quantity)) : 0;
}

export function toKeyCounts(
  inventory: readonly PlayerInventoryItem[] | null | undefined
): Record<KeyItemId, number> {
  return {
    upgrade_key: getInventoryItemCount(inventory, 'upgrade_key'),
    choice_key: getInventoryItemCount(inventory, 'choice_key'),
    crystal_key: getInventoryItemCount(inventory, 'crystal_key'),
  };
}

export function getTotalKeyCount(
  inventory: readonly PlayerInventoryItem[] | null | undefined
): number {
  const counts = toKeyCounts(inventory);
  return counts.upgrade_key + counts.choice_key + counts.crystal_key;
}
