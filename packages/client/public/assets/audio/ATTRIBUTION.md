# Crédits & Licences Audio — Slop Royale

Tous les sons et musiques de `public/assets/audio/` sont 100 % gratuits et utilisés dans le respect de leurs licences.

## Musiques Orchestrales (CC BY 4.0)
- **"Minstrel Guild"** — Kevin MacLeod (`incompetech.com`) — *Lobby Royal*
- **"Clash Defiant"** — Kevin MacLeod (`incompetech.com`) — *Combat ×1 & ×2*
- **"Stoneworld Battle"** — Kevin MacLeod (`incompetech.com`) — *Mort Subite ×3*
- **"Final Battle of the Dark Wizards"** — Kevin MacLeod (`incompetech.com`) — *Boss PvE*

Licensed under Creative Commons: By Attribution 4.0 License  
http://creativecommons.org/licenses/by/4.0/

## Effets Sonores, UI, Magie, Voix & Ambiances (CC0 1.0 Public Domain)
- **RPG Sound Pack** — artisticdude (OpenGameArt.org) — CC0
- **80 CC0 RPG SFX** — rubberduck (OpenGameArt.org) — CC0
- **80 CC0 Creature SFX** — rubberduck (OpenGameArt.org) — CC0
- **100 CC0 SFX v2** — rubberduck (OpenGameArt.org) — CC0
- **SoundPack01 (Level up / Power up / Coin)** — OpenGameArt.org — CC0
- **Victory Fanfare** (`fanfare1.wav`) — OpenGameArt.org — CC0
- **Magic SFX Preview Pack** — OpenGameArt.org — CC0
- **Explosion & DeathFlash** — OpenGameArt.org — CC0

## Traitement & Normalisation
Traités automatiquement via `scripts/process-audio.mjs` (`ffmpeg-static`) :
- Format universel MP3 44.1 kHz (compatible iOS Safari, Android Chrome, Desktop)
- SFX / UI / Voix : Mono, 96 kbps, silence trimmé, normalisés **-18 LUFS** / TP **≤ -1 dBTP**
- Stingers / Fanfares : Mono, 112 kbps, normalisés **-17 LUFS** / TP **≤ -1 dBTP**
- Musiques : Stéréo, 112 kbps, normalisées **-23 LUFS** / TP **≤ -1.5 dBTP**
- Ambiances : Stéréo, 80 kbps, boucles 14 s, normalisées **-30 LUFS**
