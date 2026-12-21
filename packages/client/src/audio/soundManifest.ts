export type PreloadGroup = 'core' | 'battle' | 'boss';

export type SoundBusKind = 'sfx' | 'hero';

export type MusicTrackId =
  | 'lobby'
  | 'battle_normal'
  | 'battle_intense'
  | 'battle_overtime'
  | 'boss';

export type AmbienceId =
  | 'courtyard'
  | 'volcano'
  | 'frost'
  | 'arcane'
  | 'abyss'
  | 'jungle';

export interface SoundDef {
  urls: readonly string[];
  bus: SoundBusKind;
  group: PreloadGroup;
  gainDb?: number;
  pitchJitter?: number;
  volumeJitterDb?: number;
  minGapMs?: number;
  maxPolyphony?: number;
}

export const MUSIC_TRACK_URLS: Record<MusicTrackId, string> = {
  lobby: '/assets/audio/music/lobby_theme.mp3',
  battle_normal: '/assets/audio/music/battle_normal.mp3',
  battle_intense: '/assets/audio/music/battle_intense.mp3',
  battle_overtime: '/assets/audio/music/battle_overtime.mp3',
  boss: '/assets/audio/music/boss_theme.mp3',
};

export const AMBIENCE_URLS: Record<AmbienceId, string> = {
  courtyard: '/assets/audio/ambience/courtyard.mp3',
  volcano: '/assets/audio/ambience/volcano.mp3',
  frost: '/assets/audio/ambience/frost.mp3',
  arcane: '/assets/audio/ambience/arcane.mp3',
  abyss: '/assets/audio/ambience/abyss.mp3',
  jungle: '/assets/audio/ambience/jungle.mp3',
};

export function resolveAmbienceForArena(arenaId?: string): AmbienceId {
  switch (arenaId) {
    case 'volcano_caldera':
      return 'volcano';
    case 'frost_citadel':
      return 'frost';
    case 'arcane_spire':
    case 'dark_forest':
    case 'oscureov_abyss':
      return 'arcane';
    case 'abyss_archipelago':
    case 'kraken_maelstrom':
    case 'leviathan_trench':
      return 'abyss';
    case 'toxic_jungle':
    case 'arebola_grove':
    case 'goblin_glade':
      return 'jungle';
    default:
      return 'courtyard';
  }
}

export const SOUND_MANIFEST = {
  // ---------------- UI & Progression ----------------
  ui_click: {
    urls: ['/assets/audio/ui/click_1.mp3', '/assets/audio/ui/click_2.mp3', '/assets/audio/ui/click_3.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -4,
    pitchJitter: 0.05,
    minGapMs: 40,
    maxPolyphony: 3,
  },
  ui_confirm: {
    urls: ['/assets/audio/ui/confirm.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -2,
    pitchJitter: 0.03,
    minGapMs: 65,
    maxPolyphony: 2,
  },
  ui_close: {
    urls: ['/assets/audio/ui/close.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -3,
    pitchJitter: 0.04,
    minGapMs: 65,
    maxPolyphony: 2,
  },
  ui_error: {
    urls: ['/assets/audio/ui/error.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -2,
    pitchJitter: 0.03,
    minGapMs: 90,
    maxPolyphony: 2,
  },
  ui_collect: {
    urls: ['/assets/audio/ui/coin_1.mp3', '/assets/audio/ui/coin_2.mp3', '/assets/audio/ui/coin_3.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -3,
    pitchJitter: 0.03,
    minGapMs: 36,
    maxPolyphony: 4,
  },
  ui_stat_tick: {
    urls: ['/assets/audio/ui/stat_tick.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -8,
    pitchJitter: 0.04,
    minGapMs: 45,
    maxPolyphony: 2,
  },
  card_pick: {
    urls: ['/assets/audio/ui/card_pick_1.mp3', '/assets/audio/ui/card_pick_2.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -2,
    pitchJitter: 0.06,
    minGapMs: 55,
    maxPolyphony: 2,
  },
  card_unlock: {
    urls: ['/assets/audio/ui/card_unlock.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.03,
    minGapMs: 140,
    maxPolyphony: 2,
  },
  invalid_drop: {
    urls: ['/assets/audio/ui/invalid_drop.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -2,
    pitchJitter: 0.05,
    minGapMs: 120,
    maxPolyphony: 2,
  },
  ult_ready: {
    urls: ['/assets/audio/ui/ult_ready.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.02,
    minGapMs: 280,
    maxPolyphony: 2,
  },
  countdown_tick: {
    urls: ['/assets/audio/ui/countdown_tick.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.02,
    minGapMs: 200,
    maxPolyphony: 2,
  },
  mvp_reveal: {
    urls: ['/assets/audio/ui/mvp_reveal.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    minGapMs: 300,
    maxPolyphony: 1,
  },
  chest_shake: {
    urls: ['/assets/audio/ui/chest_shake.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    pitchJitter: 0.04,
    minGapMs: 160,
    maxPolyphony: 2,
  },
  chest_open: {
    urls: ['/assets/audio/ui/chest_open.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 0,
    pitchJitter: 0.03,
    minGapMs: 200,
    maxPolyphony: 1,
  },
  chest_reveal: {
    urls: ['/assets/audio/ui/chest_reveal.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    pitchJitter: 0.02,
    minGapMs: 90,
    maxPolyphony: 2,
  },
  chest_reveal_new: {
    urls: ['/assets/audio/ui/chest_reveal_new.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 0,
    minGapMs: 150,
    maxPolyphony: 1,
  },
  card_upgrade: {
    urls: ['/assets/audio/ui/card_upgrade.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 0,
    minGapMs: 200,
    maxPolyphony: 1,
  },
  shop_purchase: {
    urls: ['/assets/audio/ui/shop_purchase.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    minGapMs: 150,
    maxPolyphony: 2,
  },
  skin_equip: {
    urls: ['/assets/audio/ui/skin_equip.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    pitchJitter: 0.04,
    minGapMs: 150,
    maxPolyphony: 2,
  },
  trophy_up: {
    urls: ['/assets/audio/ui/trophy_up.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    minGapMs: 180,
    maxPolyphony: 2,
  },
  trophy_down: {
    urls: ['/assets/audio/ui/trophy_down.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -2,
    minGapMs: 180,
    maxPolyphony: 2,
  },

  // ---------------- Stingers / Fanfares ----------------
  match_start: {
    urls: ['/assets/audio/stingers/match_start.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 600,
    maxPolyphony: 1,
  },
  overtime_gong: {
    urls: ['/assets/audio/stingers/overtime_gong.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -2,
    minGapMs: 500,
    maxPolyphony: 1,
  },
  victory_fanfare: {
    urls: ['/assets/audio/stingers/victory_fanfare.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 1,
    minGapMs: 600,
    maxPolyphony: 1,
  },
  defeat_horn: {
    urls: ['/assets/audio/stingers/defeat_horn.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 0,
    minGapMs: 600,
    maxPolyphony: 1,
  },
  draw_sting: {
    urls: ['/assets/audio/stingers/draw_sting.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: -1,
    minGapMs: 600,
    maxPolyphony: 1,
  },
  league_promotion: {
    urls: ['/assets/audio/stingers/league_promotion.mp3'],
    bus: 'hero',
    group: 'core',
    gainDb: 1,
    minGapMs: 400,
    maxPolyphony: 1,
  },

  // ---------------- Deploy Weights ----------------
  deploy_light: {
    urls: ['/assets/audio/sfx/deploy_light.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.08,
    minGapMs: 50,
    maxPolyphony: 3,
  },
  deploy_medium: {
    urls: ['/assets/audio/sfx/deploy_medium.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -2,
    pitchJitter: 0.07,
    minGapMs: 55,
    maxPolyphony: 3,
  },
  deploy_heavy: {
    urls: ['/assets/audio/sfx/deploy_heavy.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: 0,
    pitchJitter: 0.06,
    minGapMs: 65,
    maxPolyphony: 3,
  },
  deploy_colossus: {
    urls: ['/assets/audio/sfx/deploy_colossus.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: 1,
    pitchJitter: 0.05,
    minGapMs: 80,
    maxPolyphony: 2,
  },

  // ---------------- Projectile Launch ----------------
  proj_swing: {
    urls: ['/assets/audio/sfx/swing_1.mp3', '/assets/audio/sfx/swing_2.mp3', '/assets/audio/sfx/swing_3.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.09,
    minGapMs: 60,
    maxPolyphony: 3,
  },
  proj_magic: {
    urls: ['/assets/audio/sfx/arcane_1.mp3', '/assets/audio/sfx/spell_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -7,
    pitchJitter: 0.08,
    minGapMs: 70,
    maxPolyphony: 3,
  },
  proj_fire: {
    urls: ['/assets/audio/sfx/fire_1.mp3', '/assets/audio/sfx/fire_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.08,
    minGapMs: 75,
    maxPolyphony: 3,
  },
  proj_frost: {
    urls: ['/assets/audio/sfx/frost_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -7,
    pitchJitter: 0.08,
    minGapMs: 75,
    maxPolyphony: 2,
  },
  proj_blade: {
    urls: ['/assets/audio/sfx/unsheathe_1.mp3', '/assets/audio/sfx/unsheathe_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -7,
    pitchJitter: 0.1,
    minGapMs: 65,
    maxPolyphony: 3,
  },

  // ---------------- Impact Materials (12 types) ----------------
  impact_steel_slash: {
    urls: ['/assets/audio/sfx/blade_1.mp3', '/assets/audio/sfx/blade_2.mp3', '/assets/audio/sfx/metal_hit_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.09,
    volumeJitterDb: 1.5,
    minGapMs: 45,
    maxPolyphony: 4,
  },
  impact_dagger_slice: {
    urls: ['/assets/audio/sfx/blade_2.mp3', '/assets/audio/sfx/blade_3.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.1,
    volumeJitterDb: 1.5,
    minGapMs: 45,
    maxPolyphony: 4,
  },
  impact_kunai_slice: {
    urls: ['/assets/audio/sfx/blade_3.mp3', '/assets/audio/sfx/metal_hit_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.1,
    volumeJitterDb: 1.5,
    minGapMs: 45,
    maxPolyphony: 4,
  },
  impact_heavy_crush: {
    urls: ['/assets/audio/sfx/heavy_hit_1.mp3', '/assets/audio/sfx/heavy_hit_2.mp3', '/assets/audio/sfx/heavy_hit_3.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -2,
    pitchJitter: 0.07,
    volumeJitterDb: 1.5,
    minGapMs: 50,
    maxPolyphony: 3,
  },
  impact_arcane_orb: {
    urls: ['/assets/audio/sfx/arcane_1.mp3', '/assets/audio/sfx/arcane_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.08,
    minGapMs: 55,
    maxPolyphony: 3,
  },
  impact_flame_burst: {
    urls: ['/assets/audio/sfx/fire_impact_1.mp3', '/assets/audio/sfx/fire_1.mp3', '/assets/audio/sfx/fire_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.08,
    minGapMs: 55,
    maxPolyphony: 3,
  },
  impact_arrow_twang: {
    urls: ['/assets/audio/sfx/arrow_hit_1.mp3', '/assets/audio/sfx/arrow_hit_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.09,
    minGapMs: 45,
    maxPolyphony: 4,
  },
  impact_lightning_spear: {
    urls: ['/assets/audio/sfx/thunder_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.07,
    minGapMs: 70,
    maxPolyphony: 3,
  },
  impact_sanctuary_chime: {
    urls: ['/assets/audio/sfx/chime_1.mp3', '/assets/audio/sfx/chime_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.06,
    minGapMs: 65,
    maxPolyphony: 3,
  },
  impact_seraph_chime: {
    urls: ['/assets/audio/ui/gem_1.mp3', '/assets/audio/ui/gem_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.06,
    minGapMs: 65,
    maxPolyphony: 3,
  },
  impact_frost_crystal: {
    urls: ['/assets/audio/sfx/frost_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.08,
    minGapMs: 55,
    maxPolyphony: 3,
  },
  impact_feral_claw: {
    urls: ['/assets/audio/sfx/claw_1.mp3', '/assets/audio/sfx/claw_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.09,
    minGapMs: 50,
    maxPolyphony: 3,
  },

  // ---------------- Combat Events ----------------
  heal: {
    urls: ['/assets/audio/sfx/heal_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.05,
    minGapMs: 110,
    maxPolyphony: 2,
  },
  poison_tick: {
    urls: ['/assets/audio/sfx/poison_1.mp3', '/assets/audio/sfx/poison_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -8,
    pitchJitter: 0.09,
    minGapMs: 140,
    maxPolyphony: 2,
  },
  shield_shatter: {
    urls: ['/assets/audio/sfx/shield_shatter_1.mp3', '/assets/audio/sfx/shield_shatter_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -2,
    pitchJitter: 0.06,
    minGapMs: 90,
    maxPolyphony: 2,
  },
  death: {
    urls: ['/assets/audio/sfx/death_1.mp3', '/assets/audio/sfx/death_2.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.09,
    minGapMs: 75,
    maxPolyphony: 3,
  },
  portal_whoosh: {
    urls: ['/assets/audio/sfx/portal_whoosh.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.06,
    minGapMs: 140,
    maxPolyphony: 2,
  },
  explosion: {
    urls: ['/assets/audio/sfx/explosion_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    pitchJitter: 0.06,
    minGapMs: 100,
    maxPolyphony: 2,
  },
  tower_blast: {
    urls: ['/assets/audio/sfx/tower_blast.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 2,
    minGapMs: 250,
    maxPolyphony: 1,
  },
  rubble: {
    urls: ['/assets/audio/sfx/rubble_1.mp3'],
    bus: 'sfx',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.08,
    minGapMs: 120,
    maxPolyphony: 2,
  },

  // ---------------- Ultimates (14 kinds) ----------------
  ult_solar_orb: {
    urls: ['/assets/audio/sfx/spell_2.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_time_stop: {
    urls: ['/assets/audio/sfx/time_stop.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 1,
    minGapMs: 300,
    maxPolyphony: 1,
  },
  ult_shield_aegis: {
    urls: ['/assets/audio/voice/shield_aegis.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_stealth_cloak: {
    urls: ['/assets/audio/voice/cloak.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -1,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_dragon_inferno: {
    urls: ['/assets/audio/sfx/fire_big.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 1,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_venom_arrow: {
    urls: ['/assets/audio/sfx/poison_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -1,
    minGapMs: 200,
    maxPolyphony: 1,
  },
  ult_olympus_lightning: {
    urls: ['/assets/audio/sfx/thunder_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 1,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_seismic_slam: {
    urls: ['/assets/audio/sfx/explosion_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 1,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_vortex_pull: {
    urls: ['/assets/audio/sfx/vortex.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 240,
    maxPolyphony: 1,
  },
  ult_blizzard_storm: {
    urls: ['/assets/audio/sfx/blizzard.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 240,
    maxPolyphony: 1,
  },
  ult_feral_roar: {
    urls: ['/assets/audio/voice/beast_roar.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 220,
    maxPolyphony: 1,
  },
  ult_axe_dash: {
    urls: ['/assets/audio/sfx/dash_whoosh.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 200,
    maxPolyphony: 1,
  },
  ult_seraph_blessing: {
    urls: ['/assets/audio/sfx/heal_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 1,
    minGapMs: 240,
    maxPolyphony: 1,
  },
  ult_clone_split: {
    urls: ['/assets/audio/sfx/portal_whoosh.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: 0,
    minGapMs: 220,
    maxPolyphony: 1,
  },

  // ---------------- Champion Deploy Signatures / Voices ----------------
  voice_tagi: {
    urls: ['/assets/audio/sfx/spell_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.05,
    minGapMs: 320,
    maxPolyphony: 1,
  },
  voice_leoy: {
    urls: ['/assets/audio/sfx/unsheathe_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.05,
    minGapMs: 320,
    maxPolyphony: 1,
  },
  voice_aleix: {
    urls: ['/assets/audio/voice/giant_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.05,
    minGapMs: 380,
    maxPolyphony: 1,
  },
  voice_viktor: {
    urls: ['/assets/audio/voice/shade_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.06,
    minGapMs: 320,
    maxPolyphony: 1,
  },
  voice_drogon: {
    urls: ['/assets/audio/voice/dragon_roar.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.05,
    minGapMs: 400,
    maxPolyphony: 1,
  },
  voice_saasha: {
    urls: ['/assets/audio/sfx/dash_whoosh.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -6,
    pitchJitter: 0.06,
    minGapMs: 280,
    maxPolyphony: 1,
  },
  voice_antonn: {
    urls: ['/assets/audio/voice/warrior_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.05,
    minGapMs: 380,
    maxPolyphony: 1,
  },
  voice_al: {
    urls: ['/assets/audio/voice/giant_2.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -3,
    pitchJitter: 0.05,
    minGapMs: 380,
    maxPolyphony: 1,
  },
  voice_lantoin: {
    urls: ['/assets/audio/sfx/chime_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.04,
    minGapMs: 320,
    maxPolyphony: 1,
  },
  voice_elza: {
    urls: ['/assets/audio/sfx/frost_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.05,
    minGapMs: 300,
    maxPolyphony: 1,
  },
  voice_yso: {
    urls: ['/assets/audio/voice/howl.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.06,
    minGapMs: 360,
    maxPolyphony: 1,
  },
  voice_pauwl: {
    urls: ['/assets/audio/sfx/unsheathe_2.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -4,
    pitchJitter: 0.06,
    minGapMs: 320,
    maxPolyphony: 1,
  },
  voice_eeve: {
    urls: ['/assets/audio/ui/gem_1.mp3', '/assets/audio/ui/gem_2.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.04,
    minGapMs: 340,
    maxPolyphony: 1,
  },
  voice_batys: {
    urls: ['/assets/audio/voice/stealth_1.mp3'],
    bus: 'hero',
    group: 'battle',
    gainDb: -5,
    pitchJitter: 0.06,
    minGapMs: 300,
    maxPolyphony: 1,
  },

  // ---------------- Boss PvE Signatures ----------------
  boss_roar: {
    urls: ['/assets/audio/voice/boss_roar.mp3', '/assets/audio/voice/boss_growl.mp3'],
    bus: 'hero',
    group: 'boss',
    gainDb: 1,
    pitchJitter: 0.06,
    minGapMs: 350,
    maxPolyphony: 1,
  },
  boss_monster: {
    urls: ['/assets/audio/voice/monster_1.mp3', '/assets/audio/voice/monster_2.mp3'],
    bus: 'sfx',
    group: 'boss',
    gainDb: -1,
    pitchJitter: 0.08,
    minGapMs: 260,
    maxPolyphony: 2,
  },
} as const satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof SOUND_MANIFEST;

export function getChampionVoiceSoundId(characterId?: string): SoundId | null {
  if (!characterId) return null;
  const key = `voice_${characterId}` as SoundId;
  return key in SOUND_MANIFEST ? key : null;
}
