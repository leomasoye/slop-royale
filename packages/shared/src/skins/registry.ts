import { CHARACTER_REGISTRY } from '../characters/registry.js';
import type { EquippedSkinsMap, SkinDef, SkinRarity } from './types.js';

export const SKIN_RARITY_CRYSTAL_PRICE: Record<SkinRarity, number> = {
  rare: 25,
  epic: 70,
  legendary: 150,
  mythic: 150,
};

export const SKIN_REGISTRY: Record<string, SkinDef> = {
  aleix_dark_arc: {
    id: 'aleix_dark_arc',
    characterId: 'aleix',
    name: 'Aleix — Dark Arc',
    shortLabel: 'Dark Arc',
    description:
      'Version sombre et gothique d’Aleix ornée de tatouages runiques cramoisis et armée d’une lame d’obsidienne.',
    rarity: 'epic',
    portraitAsset: '/assets/cards/card-aleix-dark-arc.png',
    spriteAsset: '/assets/units/unit-aleix-dark-arc-front.png',
    spriteFrontUrl: '/assets/units/unit-aleix-dark-arc-front.png',
    spriteBackUrl: '/assets/units/unit-aleix-dark-arc-back.png',
    spritesheet: '/assets/characters/aleix/skins/aleix_dark_arc/sheet.json?v=1',
    acquisition: 'shop',
    price: {
      currency: 'transcendent_crystals',
      amount: SKIN_RARITY_CRYSTAL_PRICE.epic,
    },
    accentColor: '#E11D48',
  },
  viktor_unhooded: {
    id: 'viktor_unhooded',
    characterId: 'viktor',
    name: 'Viktor — Sans Capuche',
    shortLabel: 'Sans Capuche',
    description:
      'Viktor tombe le voile et révèle ses cheveux bruns méchés de blond coiffés avec une raie au milieu.',
    rarity: 'rare',
    portraitAsset: '/assets/cards/card-viktor-unhooded.png',
    spriteAsset: '/assets/units/unit-viktor-unhooded-front.png',
    spriteFrontUrl: '/assets/units/unit-viktor-unhooded-front.png',
    spriteBackUrl: '/assets/units/unit-viktor-unhooded-back.png',
    spritesheet: '/assets/characters/viktor/skins/viktor_unhooded/sheet.json?v=1',
    acquisition: 'shop',
    price: {
      currency: 'transcendent_crystals',
      amount: SKIN_RARITY_CRYSTAL_PRICE.rare,
    },
    accentColor: '#A855F7',
  },
  elza_silver_frost: {
    id: 'elza_silver_frost',
    characterId: 'elza',
    name: 'Elza — Reine d’Argent',
    shortLabel: 'Reine d’Argent',
    description:
      'Skin Légendaire : cheveux argentés, robe blanche magique brodée de motifs argentés et marques lunaires sur les joues. Ses attaques et son Blizzard brillent d’un givre argenté.',
    rarity: 'legendary',
    portraitAsset: '/assets/cards/card-elza-silver-frost.png',
    spriteAsset: '/assets/units/unit-elza-silver-frost-front.png',
    spriteFrontUrl: '/assets/units/unit-elza-silver-frost-front.png',
    spriteBackUrl: '/assets/units/unit-elza-silver-frost-back.png',
    spritesheet: '/assets/characters/elza/skins/elza_silver_frost/sheet.json?v=1',
    acquisition: 'shop',
    price: {
      currency: 'transcendent_crystals',
      amount: SKIN_RARITY_CRYSTAL_PRICE.legendary,
    },
    accentColor: '#E2E8F0',
    vfx: {
      accentColor: 0xe2e8f0,
      secondaryColor: 0xffffff,
      vfxSummary: 'Attaques & Blizzard argentés',
    },
  },
  saasha_scarlet: {
    id: 'saasha_scarlet',
    characterId: 'saasha',
    name: 'Saasha — Écarlate',
    shortLabel: 'Écarlate',
    description:
      'Version écarlate et stylisée de Saasha : chevelure rouge vif, tenue d’archère noir obsidienne et rouge cramoisi, et arc sombre aux flèches rubis.',
    rarity: 'epic',
    portraitAsset: '/assets/cards/card-saasha-scarlet.png',
    spriteAsset: '/assets/units/unit-saasha-scarlet-front.png',
    spriteFrontUrl: '/assets/units/unit-saasha-scarlet-front.png',
    spriteBackUrl: '/assets/units/unit-saasha-scarlet-back.png',
    spritesheet: '/assets/characters/saasha/skins/saasha_scarlet/sheet.json?v=1',
    acquisition: 'shop',
    price: {
      currency: 'transcendent_crystals',
      amount: SKIN_RARITY_CRYSTAL_PRICE.epic,
    },
    accentColor: '#DC2626',
  },
  pauwl_abyssal_pirate: {
    id: 'pauwl_abyssal_pirate',
    characterId: 'pauwl',
    name: 'Päuwl — Corsaire des Abysses',
    shortLabel: 'Corsaire',
    description:
      'Apparence Épique débloquée en battant Leviratr : Päuwl revêt une tenue de pirate magique brun et doré et manie deux haches runiques chargées d’une énergie bleu lumineux.',
    rarity: 'epic',
    portraitAsset: '/assets/cards/card-pauwl-abyssal-pirate.png',
    spriteAsset: '/assets/units/unit-pauwl-abyssal-pirate-front.png',
    spriteFrontUrl: '/assets/units/unit-pauwl-abyssal-pirate-front.png',
    spriteBackUrl: '/assets/units/unit-pauwl-abyssal-pirate-back.png',
    spritesheet: '/assets/characters/pauwl/skins/pauwl_abyssal_pirate/sheet.json?v=1',
    acquisition: 'pve_boss',
    pveStageId: 'abyss_archipelago_10',
    unlockHint: 'Débloqué en battant Leviratr (Monde 3B · Niveau 10)',
    accentColor: '#38BDF8',
    vfx: {
      accentColor: 0x38bdf8,
      secondaryColor: 0xfacc15,
      vfxSummary: 'Lames & Ruée bleu lumineux',
    },
  },
  al_homeland_bastion: {
    id: 'al_homeland_bastion',
    characterId: 'al',
    name: 'Al — Bastion de la Patrie',
    shortLabel: 'Bastion',
    description:
      'Apparence Épique : Al revêt une armure médiévale en acier argenté et bleu royal, brandissant un rempart massif de défenseur de la patrie à la prestance héroïque. Ses frappes sismiques et sa provocation irradient un éclat bleu argenté.',
    rarity: 'epic',
    portraitAsset: '/assets/cards/card-al-homeland-bastion.png',
    spriteAsset: '/assets/units/unit-al-homeland-bastion-front.png',
    spriteFrontUrl: '/assets/units/unit-al-homeland-bastion-front.png',
    spriteBackUrl: '/assets/units/unit-al-homeland-bastion-back.png',
    spritesheet: '/assets/characters/al/skins/al_homeland_bastion/sheet.json?v=1',
    acquisition: 'shop',
    price: {
      currency: 'transcendent_crystals',
      amount: SKIN_RARITY_CRYSTAL_PRICE.epic,
    },
    accentColor: '#38BDF8',
    vfx: {
      accentColor: 0x38bdf8,
      secondaryColor: 0xe2e8f0,
      vfxSummary: 'Frappe Sismique & Provocation bleu argenté',
    },
  },
  yso_shadow_panther: {
    id: 'yso_shadow_panther',
    characterId: 'yso',
    name: 'Yso — Panthère d’Ombre',
    shortLabel: 'Panthère',
    description:
      'Apparence Légendaire débloquée avec 3 étoiles contre Oscureov : Yso se métamorphose en panthère noire imprégnée de magie violette. Ses griffures, ses bonds et sa Fureur Bondissante libèrent des éclats d’ombre améthyste.',
    rarity: 'legendary',
    portraitAsset: '/assets/cards/card-yso-shadow-panther.png',
    spriteAsset: '/assets/units/unit-yso-shadow-panther-front.png',
    spriteFrontUrl: '/assets/units/unit-yso-shadow-panther-front.png',
    spriteBackUrl: '/assets/units/unit-yso-shadow-panther-back.png',
    spritesheet: '/assets/characters/yso/skins/yso_shadow_panther/sheet.json?v=1',
    acquisition: 'pve_boss',
    pveStageId: 'toxic_jungle_8',
    unlockHint: 'Débloqué avec une victoire 3★ contre Oscureov (Monde 4 · Niveau 8)',
    accentColor: '#A855F7',
    vfx: {
      accentColor: 0xa855f7,
      secondaryColor: 0xe879f9,
      vfxSummary: 'Griffes, bonds & Fureur d’ombre violette',
    },
  },
};

export function getSkinDef(skinId: string | null | undefined): SkinDef | undefined {
  if (typeof skinId !== 'string' || skinId.length === 0) return undefined;
  return SKIN_REGISTRY[skinId];
}

export function getAllSkins(): SkinDef[] {
  return Object.values(SKIN_REGISTRY);
}

export function getSkinsForCharacter(characterId: string): SkinDef[] {
  return Object.values(SKIN_REGISTRY).filter((s) => s.characterId === characterId);
}

export function isSkinForCharacter(skinId: string, characterId: string): boolean {
  const skin = getSkinDef(skinId);
  return Boolean(skin && skin.characterId === characterId);
}

export function resolveCardPortraitArt(
  characterId: string,
  equippedSkins?: Readonly<Record<string, string>> | null,
  overrideSkinId?: string | null
): string | undefined {
  const charDef = CHARACTER_REGISTRY[characterId];
  const candidateSkinId = overrideSkinId ?? equippedSkins?.[characterId];
  if (candidateSkinId) {
    const skin = getSkinDef(candidateSkinId);
    if (skin && skin.characterId === characterId) {
      return skin.portraitAsset;
    }
  }
  return charDef?.visuals.cardArt;
}

export interface ResolvedUnitSpriteUrls {
  frontUrl?: string;
  backUrl?: string;
  frontWalkUrl?: string;
  frontAttackUrl?: string;
  backWalkUrl?: string;
  backAttackUrl?: string;
}

export function resolveUnitSpriteUrls(
  characterId: string,
  skinId?: string | null
): ResolvedUnitSpriteUrls {
  const charDef = CHARACTER_REGISTRY[characterId];
  if (skinId) {
    const skin = getSkinDef(skinId);
    if (skin && skin.characterId === characterId) {
      const result: ResolvedUnitSpriteUrls = {
        frontUrl: skin.spriteFrontUrl,
        backUrl: skin.spriteBackUrl,
      };
      if (skin.spriteFrontWalkUrl) result.frontWalkUrl = skin.spriteFrontWalkUrl;
      if (skin.spriteFrontAttackUrl) result.frontAttackUrl = skin.spriteFrontAttackUrl;
      if (skin.spriteBackWalkUrl) result.backWalkUrl = skin.spriteBackWalkUrl;
      if (skin.spriteBackAttackUrl) result.backAttackUrl = skin.spriteBackAttackUrl;
      return result;
    }
  }
  if (!charDef) {
    return {};
  }
  const result: ResolvedUnitSpriteUrls = {
    frontUrl: charDef.visuals.spriteFrontUrl ?? charDef.visuals.spriteUrl,
    backUrl: charDef.visuals.spriteBackUrl,
  };
  if (charDef.visuals.spriteFrontWalkUrl) result.frontWalkUrl = charDef.visuals.spriteFrontWalkUrl;
  if (charDef.visuals.spriteFrontAttackUrl) result.frontAttackUrl = charDef.visuals.spriteFrontAttackUrl;
  if (charDef.visuals.spriteBackWalkUrl) result.backWalkUrl = charDef.visuals.spriteBackWalkUrl;
  if (charDef.visuals.spriteBackAttackUrl) result.backAttackUrl = charDef.visuals.spriteBackAttackUrl;
  return result;
}

export function resolveUnitSpritesheetUrl(
  characterId: string,
  skinId?: string | null
): string | undefined {
  if (skinId) {
    const skin = getSkinDef(skinId);
    if (skin && skin.characterId === characterId) {
      return skin.spritesheet;
    }
    return undefined;
  }
  return CHARACTER_REGISTRY[characterId]?.visuals.spritesheet;
}

export function sanitizeEquippedSkins(
  raw: Record<string, string> | undefined | null,
  ownedSkinIds?: ReadonlySet<string> | readonly string[]
): EquippedSkinsMap {
  if (!raw || typeof raw !== 'object') return {};
  const ownedSet =
    ownedSkinIds === undefined
      ? null
      : ownedSkinIds instanceof Set
        ? ownedSkinIds
        : new Set(ownedSkinIds);

  const sanitized: EquippedSkinsMap = {};
  for (const [cardId, skinId] of Object.entries(raw)) {
    if (typeof cardId !== 'string' || typeof skinId !== 'string') continue;
    if (!CHARACTER_REGISTRY[cardId]) continue;
    const skin = getSkinDef(skinId);
    if (!skin || skin.characterId !== cardId) continue;
    if (ownedSet && !ownedSet.has(skinId)) continue;
    sanitized[cardId] = skinId;
  }
  return sanitized;
}
