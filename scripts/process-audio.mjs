import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'assets-src', 'audio');
const OUT = path.join(ROOT, 'packages', 'client', 'public', 'assets', 'audio');

const EXT = path.join(SRC, 'extracted');
const OGA = path.join(SRC, 'oga');
const MUS = path.join(SRC, 'music');

if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
  console.error('ffmpeg-static binary not found:', ffmpegPath);
  process.exit(1);
}

/**
 * Curated real studio audio jobs.
 * - kind: 'sfx' -> mono, 44.1kHz, 96kbps, silence trim, -18 LUFS, TP -1 dBTP
 * - kind: 'stinger' -> mono, 44.1kHz, 112kbps, trim start, -17 LUFS, TP -1 dBTP
 * - kind: 'music' -> stereo, 44.1kHz, 112kbps, trimmed segment, -23 LUFS, TP -1.5 dBTP, smooth fades
 * - kind: 'ambience' -> stereo, 44.1kHz, 80kbps, 16s loop slice, -30 LUFS, TP -3 dBTP
 */
const JOBS = [
  // ======================== MUSIC (Kevin MacLeod, CC BY 4.0) ========================
  {
    src: path.join(MUS, 'minstrel_guild.mp3'),
    out: 'music/lobby_theme.mp3',
    kind: 'music',
    start: 2,
    duration: 58,
    bitrate: '112k',
  },
  {
    src: path.join(MUS, 'clash_defiant.mp3'),
    out: 'music/battle_normal.mp3',
    kind: 'music',
    start: 4,
    duration: 60,
    bitrate: '112k',
  },
  {
    src: path.join(MUS, 'clash_defiant.mp3'),
    out: 'music/battle_intense.mp3',
    kind: 'music',
    start: 68,
    duration: 56,
    bitrate: '112k',
  },
  {
    src: path.join(MUS, 'stoneworld_battle.mp3'),
    out: 'music/battle_overtime.mp3',
    kind: 'music',
    start: 56,
    duration: 54,
    bitrate: '112k',
  },
  {
    src: path.join(MUS, 'dark_wizards.mp3'),
    out: 'music/boss_theme.mp3',
    kind: 'music',
    start: 18,
    duration: 60,
    bitrate: '112k',
  },

  // ======================== AMBIENCES (CC0 sfx_100_v2) ========================
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_ambient_01.ogg'),
    out: 'ambience/courtyard.mp3',
    kind: 'ambience',
    duration: 14,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_ambient_02.ogg'),
    out: 'ambience/volcano.mp3',
    kind: 'ambience',
    duration: 14,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_ambient_03.ogg'),
    out: 'ambience/frost.mp3',
    kind: 'ambience',
    duration: 14,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_ambient_04.ogg'),
    out: 'ambience/arcane.mp3',
    kind: 'ambience',
    duration: 14,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_water_01.ogg'),
    out: 'ambience/abyss.mp3',
    kind: 'ambience',
    duration: 14,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_loop_water_02.ogg'),
    out: 'ambience/jungle.mp3',
    kind: 'ambience',
    duration: 14,
  },

  // ======================== STINGERS / FANFARES ========================
  {
    src: path.join(OGA, 'fanfare1.wav'),
    out: 'stingers/victory_fanfare.mp3',
    kind: 'stinger',
    maxDuration: 3.4,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Downer01.aif'),
    out: 'stingers/defeat_horn.mp3',
    kind: 'stinger',
    maxDuration: 2.4,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise04.aif'),
    out: 'stingers/match_start.mp3',
    kind: 'stinger',
    maxDuration: 1.8,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Alarm.aif'),
    out: 'stingers/overtime_gong.mp3',
    kind: 'stinger',
    maxDuration: 1.8,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise06.aif'),
    out: 'stingers/league_promotion.mp3',
    kind: 'stinger',
    maxDuration: 2.2,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise05.aif'),
    out: 'stingers/draw_sting.mp3',
    kind: 'stinger',
    maxDuration: 1.8,
  },

  // ======================== UI & REWARDS ========================
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface1.wav'),
    out: 'ui/click_1.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface2.wav'),
    out: 'ui/click_2.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_switch_01.ogg'),
    out: 'ui/click_3.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface3.wav'),
    out: 'ui/confirm.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface4.wav'),
    out: 'ui/close.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface5.wav'),
    out: 'ui/error.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_switch_02.ogg'),
    out: 'ui/stat_tick.mp3',
    kind: 'sfx',
    maxDuration: 0.14,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'book_01.ogg'),
    out: 'ui/card_pick_1.mp3',
    kind: 'sfx',
    maxDuration: 0.35,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'book_02.ogg'),
    out: 'ui/card_pick_2.mp3',
    kind: 'sfx',
    maxDuration: 0.35,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_coins_01.ogg'),
    out: 'ui/coin_1.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_coins_02.ogg'),
    out: 'ui/coin_2.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'inventory', 'coin.wav'),
    out: 'ui/coin_3.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Coin01.aif'),
    out: 'ui/card_unlock.mp3',
    kind: 'sfx',
    maxDuration: 0.8,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Upper01.aif'),
    out: 'ui/ult_ready.mp3',
    kind: 'sfx',
    maxDuration: 1.0,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_lock_open_01.ogg'),
    out: 'ui/chest_shake.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'world', 'door.wav'),
    out: 'ui/chest_open.mp3',
    kind: 'sfx',
    maxDuration: 1.1,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise01.aif'),
    out: 'ui/chest_reveal.mp3',
    kind: 'sfx',
    maxDuration: 0.9,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise03.aif'),
    out: 'ui/chest_reveal_new.mp3',
    kind: 'sfx',
    maxDuration: 1.2,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise02.aif'),
    out: 'ui/card_upgrade.mp3',
    kind: 'sfx',
    maxDuration: 1.4,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_gem_01.ogg'),
    out: 'ui/gem_1.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_gem_02.ogg'),
    out: 'ui/gem_2.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_coins_03.ogg'),
    out: 'ui/shop_purchase.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'inventory', 'armor-light.wav'),
    out: 'ui/skin_equip.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'wood_02.ogg'),
    out: 'ui/invalid_drop.mp3',
    kind: 'sfx',
    maxDuration: 0.35,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'interface', 'interface6.wav'),
    out: 'ui/countdown_tick.mp3',
    kind: 'sfx',
    maxDuration: 0.25,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'Rise07.aif'),
    out: 'ui/mvp_reveal.mp3',
    kind: 'sfx',
    maxDuration: 1.2,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_coins_04.ogg'),
    out: 'ui/trophy_up.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'wood_04.ogg'),
    out: 'ui/trophy_down.mp3',
    kind: 'sfx',
  },

  // ======================== DEPLOY & IMPACT SFX ========================
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_footstep_01.ogg'),
    out: 'sfx/deploy_light.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_wood_hit_01.ogg'),
    out: 'sfx/deploy_medium.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_stones_01.ogg'),
    out: 'sfx/deploy_heavy.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_stones_02.ogg'),
    out: 'sfx/deploy_colossus.mp3',
    kind: 'sfx',
  },

  // Steel / Blade / Dagger / Kunai
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'blade_01.ogg'),
    out: 'sfx/blade_1.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'blade_02.ogg'),
    out: 'sfx/blade_2.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'blade_03.ogg'),
    out: 'sfx/blade_3.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_metal_hit_01.ogg'),
    out: 'sfx/metal_hit_1.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_metal_hit_02.ogg'),
    out: 'sfx/metal_hit_2.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },

  // Swing / Projectile Launch
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'swing.wav'),
    out: 'sfx/swing_1.mp3',
    kind: 'sfx',
    maxDuration: 0.4,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'swing2.wav'),
    out: 'sfx/swing_2.mp3',
    kind: 'sfx',
    maxDuration: 0.4,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'swing3.wav'),
    out: 'sfx/swing_3.mp3',
    kind: 'sfx',
    maxDuration: 0.4,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'sword-unsheathe.wav'),
    out: 'sfx/unsheathe_1.mp3',
    kind: 'sfx',
    maxDuration: 0.55,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'sword-unsheathe2.wav'),
    out: 'sfx/unsheathe_2.mp3',
    kind: 'sfx',
    maxDuration: 0.55,
  },

  // Heavy / Crush / Stone
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_hit_01.ogg'),
    out: 'sfx/heavy_hit_1.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_hit_02.ogg'),
    out: 'sfx/heavy_hit_2.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_hit_03.ogg'),
    out: 'sfx/heavy_hit_3.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },

  // Claw / Bite
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'beetle', 'bite-small.wav'),
    out: 'sfx/claw_1.mp3',
    kind: 'sfx',
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'beetle', 'bite-small2.wav'),
    out: 'sfx/claw_2.mp3',
    kind: 'sfx',
  },

  // Arrow / Wood
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_wood_hit_02.ogg'),
    out: 'sfx/arrow_hit_1.mp3',
    kind: 'sfx',
    maxDuration: 0.35,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_wood_hit_03.ogg'),
    out: 'sfx/arrow_hit_2.mp3',
    kind: 'sfx',
    maxDuration: 0.35,
  },

  // Shield Shatter (glass)
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_glass_01.ogg'),
    out: 'sfx/shield_shatter_1.mp3',
    kind: 'sfx',
    maxDuration: 0.8,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_glass_02.ogg'),
    out: 'sfx/shield_shatter_2.mp3',
    kind: 'sfx',
    maxDuration: 0.8,
  },

  // Magic / Arcane / Fire / Frost / Lightning / Heal / Poison
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'magic1.wav'),
    out: 'sfx/arcane_1.mp3',
    kind: 'sfx',
    maxDuration: 0.8,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'battle', 'spell.wav'),
    out: 'sfx/arcane_2.mp3',
    kind: 'sfx',
    maxDuration: 0.8,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'spell_01.ogg'),
    out: 'sfx/spell_1.mp3',
    kind: 'sfx',
    maxDuration: 0.9,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'spell_02.ogg'),
    out: 'sfx/spell_2.mp3',
    kind: 'sfx',
    maxDuration: 0.9,
  },
  {
    src: path.join(EXT, 'Magic_SFX_Preview_Pack', 'Fire impact 1.wav'),
    out: 'sfx/fire_impact_1.mp3',
    kind: 'sfx',
    maxDuration: 0.9,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'spell_fire_01.ogg'),
    out: 'sfx/fire_1.mp3',
    kind: 'sfx',
    maxDuration: 0.7,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'spell_fire_02.ogg'),
    out: 'sfx/fire_2.mp3',
    kind: 'sfx',
    maxDuration: 0.7,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'spell_fire_04.ogg'),
    out: 'sfx/fire_big.mp3',
    kind: 'sfx',
    maxDuration: 1.2,
  },
  {
    src: path.join(EXT, 'Magic_SFX_Preview_Pack', 'Ice attack 2.wav'),
    out: 'sfx/frost_1.mp3',
    kind: 'sfx',
    maxDuration: 0.9,
  },
  {
    src: path.join(EXT, 'Magic_SFX_Preview_Pack', 'Wind effects 5.wav'),
    out: 'sfx/blizzard.mp3',
    kind: 'sfx',
    maxDuration: 1.6,
  },
  {
    src: path.join(EXT, 'Magic_SFX_Preview_Pack', 'Healing Full.wav'),
    out: 'sfx/heal_1.mp3',
    kind: 'sfx',
    maxDuration: 1.0,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_gem_03.ogg'),
    out: 'sfx/chime_1.mp3',
    kind: 'sfx',
    maxDuration: 0.65,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'item_gem_04.ogg'),
    out: 'sfx/chime_2.mp3',
    kind: 'sfx',
    maxDuration: 0.65,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_thunder_01.ogg'),
    out: 'sfx/thunder_1.mp3',
    kind: 'sfx',
    maxDuration: 1.6,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'slime', 'slime1.wav'),
    out: 'sfx/poison_1.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'slime', 'slime3.wav'),
    out: 'sfx/poison_2.mp3',
    kind: 'sfx',
    maxDuration: 0.45,
  },
  {
    src: path.join(EXT, 'Magic_SFX_Preview_Pack', 'Misc 02.wav'),
    out: 'sfx/portal_whoosh.mp3',
    kind: 'sfx',
    maxDuration: 1.1,
  },
  {
    src: path.join(EXT, 'sfx_100_v2', 'sfx100v2_air_01.ogg'),
    out: 'sfx/dash_whoosh.mp3',
    kind: 'sfx',
    maxDuration: 0.6,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'FX01.aif'),
    out: 'sfx/time_stop.mp3',
    kind: 'stinger',
    maxDuration: 1.5,
  },
  {
    src: path.join(EXT, 'SoundPack01', 'FX02.aif'),
    out: 'sfx/vortex.mp3',
    kind: 'stinger',
    maxDuration: 1.8,
  },

  // Explosions / Tower Destruction
  {
    src: path.join(OGA, 'explosion.wav'),
    out: 'sfx/explosion_1.mp3',
    kind: 'stinger',
    maxDuration: 1.5,
  },
  {
    src: path.join(OGA, 'DeathFlash.flac'),
    out: 'sfx/tower_blast.mp3',
    kind: 'stinger',
    maxDuration: 2.0,
  },
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'stones_03.ogg'),
    out: 'sfx/rubble_1.mp3',
    kind: 'sfx',
    maxDuration: 0.85,
  },

  // Death
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'creature_die_01.ogg'),
    out: 'sfx/death_1.mp3',
    kind: 'sfx',
    maxDuration: 0.65,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'hurt_01.ogg'),
    out: 'sfx/death_2.mp3',
    kind: 'sfx',
    maxDuration: 0.55,
  },

  // ======================== CHAMPION / BOSS VOICES & BARKS (CC0) ========================
  {
    src: path.join(EXT, '80-CC0-RPG-SFX_0', 'creature_roar_01.ogg'),
    out: 'voice/dragon_roar.mp3',
    kind: 'sfx',
    maxDuration: 1.1,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'roar_02.ogg'),
    out: 'voice/beast_roar.mp3',
    kind: 'sfx',
    maxDuration: 1.0,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'roar_03.ogg'),
    out: 'voice/boss_roar.mp3',
    kind: 'sfx',
    maxDuration: 1.4,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'giant', 'giant1.wav'),
    out: 'voice/giant_1.mp3',
    kind: 'sfx',
    maxDuration: 0.85,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'giant', 'giant2.wav'),
    out: 'voice/giant_2.mp3',
    kind: 'sfx',
    maxDuration: 0.85,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'ogre', 'ogre1.wav'),
    out: 'voice/warrior_1.mp3',
    kind: 'sfx',
    maxDuration: 0.75,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'shade', 'shade1.wav'),
    out: 'voice/shade_1.mp3',
    kind: 'sfx',
    maxDuration: 0.75,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'shade', 'shade3.wav'),
    out: 'voice/stealth_1.mp3',
    kind: 'sfx',
    maxDuration: 0.75,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'howl.ogg'),
    out: 'voice/howl.mp3',
    kind: 'sfx',
    maxDuration: 1.1,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'monster_01.ogg'),
    out: 'voice/monster_1.mp3',
    kind: 'sfx',
    maxDuration: 1.0,
  },
  {
    src: path.join(EXT, '80-CC0-creature-SFX_0', 'monster_03.ogg'),
    out: 'voice/monster_2.mp3',
    kind: 'sfx',
    maxDuration: 1.1,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'NPC', 'gutteral beast', 'mnstr1.wav'),
    out: 'voice/boss_growl.mp3',
    kind: 'sfx',
    maxDuration: 1.2,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'inventory', 'metal-ringing.wav'),
    out: 'voice/shield_aegis.mp3',
    kind: 'sfx',
    maxDuration: 1.0,
  },
  {
    src: path.join(EXT, 'rpg_sound_pack', 'RPG Sound Pack', 'inventory', 'cloth-heavy.wav'),
    out: 'voice/cloak.mp3',
    kind: 'sfx',
    maxDuration: 0.65,
  },
];

function runFfmpeg(args) {
  const res = spawnSync(ffmpegPath, args, { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`ffmpeg failed (${res.status}): ${res.stderr?.slice(-400)}`);
  }
}

function buildFilterChain(job) {
  const filters = [];
  if (job.kind === 'sfx') {
    filters.push('silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01');
    if (job.maxDuration) {
      filters.push(`atrim=0:${job.maxDuration}`);
      filters.push(`afade=t=out:st=${Math.max(0.05, job.maxDuration - 0.04)}:d=0.04`);
    }
    filters.push('loudnorm=I=-18:TP=-1:LRA=9');
    filters.push('afade=t=in:st=0:d=0.003');
  } else if (job.kind === 'stinger') {
    filters.push('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02');
    if (job.maxDuration) {
      filters.push(`atrim=0:${job.maxDuration}`);
      filters.push(`afade=t=out:st=${Math.max(0.1, job.maxDuration - 0.12)}:d=0.12`);
    }
    filters.push('loudnorm=I=-17:TP=-1:LRA=11');
  } else if (job.kind === 'music') {
    const dur = job.duration ?? 56;
    filters.push('loudnorm=I=-23:TP=-1.5:LRA=12');
    filters.push('afade=t=in:st=0:d=0.6');
    filters.push(`afade=t=out:st=${Math.max(1, dur - 1.5)}:d=1.5`);
  } else if (job.kind === 'ambience') {
    const dur = job.duration ?? 14;
    filters.push('loudnorm=I=-30:TP=-3:LRA=10');
    filters.push('afade=t=in:st=0:d=0.8');
    filters.push(`afade=t=out:st=${Math.max(1, dur - 1.0)}:d=1.0`);
  }
  return filters.join(',');
}

let totalBytes = 0;
let okCount = 0;
const failures = [];

for (const job of JOBS) {
  const dest = path.join(OUT, job.out);
  if (!fs.existsSync(job.src)) {
    failures.push(`MISSING SRC: ${job.out} <- ${job.src}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });

  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  if (job.start !== undefined) {
    args.push('-ss', String(job.start));
  }
  args.push('-i', job.src);
  if (job.duration !== undefined) {
    args.push('-t', String(job.duration));
  }
  const channels = job.kind === 'music' || job.kind === 'ambience' ? '2' : '1';
  const bitrate =
    job.bitrate ??
    (job.kind === 'music'
      ? '112k'
      : job.kind === 'ambience'
        ? '80k'
        : job.kind === 'stinger'
          ? '112k'
          : '96k');

  args.push(
    '-vn',
    '-af',
    buildFilterChain(job),
    '-ar',
    '44100',
    '-ac',
    channels,
    '-c:a',
    'libmp3lame',
    '-b:a',
    bitrate,
    '-write_xing',
    '1',
    dest
  );

  try {
    runFfmpeg(args);
    const stat = fs.statSync(dest);
    totalBytes += stat.size;
    okCount++;
  } catch (err) {
    failures.push(`FAIL ${job.out}: ${err.message}`);
  }
}

const attribution = `# Crédits & Licences Audio — Slop Royale

Tous les sons et musiques de \`public/assets/audio/\` sont 100 % gratuits et utilisés dans le respect de leurs licences.

## Musiques Orchestrales (CC BY 4.0)
- **"Minstrel Guild"** — Kevin MacLeod (\`incompetech.com\`) — *Lobby Royal*
- **"Clash Defiant"** — Kevin MacLeod (\`incompetech.com\`) — *Combat ×1 & ×2*
- **"Stoneworld Battle"** — Kevin MacLeod (\`incompetech.com\`) — *Mort Subite ×3*
- **"Final Battle of the Dark Wizards"** — Kevin MacLeod (\`incompetech.com\`) — *Boss PvE*

Licensed under Creative Commons: By Attribution 4.0 License  
http://creativecommons.org/licenses/by/4.0/

## Effets Sonores, UI, Magie, Voix & Ambiances (CC0 1.0 Public Domain)
- **RPG Sound Pack** — artisticdude (OpenGameArt.org) — CC0
- **80 CC0 RPG SFX** — rubberduck (OpenGameArt.org) — CC0
- **80 CC0 Creature SFX** — rubberduck (OpenGameArt.org) — CC0
- **100 CC0 SFX v2** — rubberduck (OpenGameArt.org) — CC0
- **SoundPack01 (Level up / Power up / Coin)** — OpenGameArt.org — CC0
- **Victory Fanfare** (\`fanfare1.wav\`) — OpenGameArt.org — CC0
- **Magic SFX Preview Pack** — OpenGameArt.org — CC0
- **Explosion & DeathFlash** — OpenGameArt.org — CC0

## Traitement & Normalisation
Traités automatiquement via \`scripts/process-audio.mjs\` (\`ffmpeg-static\`) :
- Format universel MP3 44.1 kHz (compatible iOS Safari, Android Chrome, Desktop)
- SFX / UI / Voix : Mono, 96 kbps, silence trimmé, normalisés **-18 LUFS** / TP **≤ -1 dBTP**
- Stingers / Fanfares : Mono, 112 kbps, normalisés **-17 LUFS** / TP **≤ -1 dBTP**
- Musiques : Stéréo, 112 kbps, normalisées **-23 LUFS** / TP **≤ -1.5 dBTP**
- Ambiances : Stéréo, 80 kbps, boucles 14 s, normalisées **-30 LUFS**
`;
fs.writeFileSync(path.join(OUT, 'ATTRIBUTION.md'), attribution, 'utf8');

console.log(`Processed ${okCount}/${JOBS.length} audio assets.`);
console.log(`Total size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
if (failures.length > 0) {
  console.error('Failures:\n' + failures.join('\n'));
  process.exit(1);
}
