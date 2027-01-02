import {
  ARENA_WIDTH,
  type ArenaHazardKind,
  type ChestTier,
  type ImpactMaterial,
  type ProjectileState,
  type SkinRarity,
  type UltimateAudioKind,
  type UnitWeightClass,
} from '@slop-royale/shared';
import { MusicDirector } from './MusicDirector';
import { SampleBank, type PlaySampleOptions } from './SampleBank';
import {
  SOUND_MANIFEST,
  getChampionVoiceSoundId,
  resolveAmbienceForArena,
  type MusicTrackId,
  type SoundId,
} from './soundManifest';

const STORAGE_KEY_V1 = 'slop-royale-audio-v1';
const STORAGE_KEY = 'slop-royale-audio-v2';

interface StoredAudioPrefs {
  muted: boolean;
  hapticsEnabled?: boolean;
  volume?: number;
  musicVolume?: number;
  musicMuted?: boolean;
  sfxVolume?: number;
  sfxMuted?: boolean;
}

export interface MusicContextInput {
  mode: 'lobby' | 'battle' | 'boss' | 'silent';
  arenaId?: string;
  intensity?: 0 | 1 | 2;
}

export interface ImpactAudioOptions {
  heavy?: boolean;
  shielded?: boolean;
  isUltimate?: boolean;
  isTower?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toPerceptualGain(slider01: number): number {
  const c = clamp(slider01, 0, 1);
  return c * c;
}

function jitter(base: number, pct = 0.07): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

class SlopAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private heroBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxVolGain: GainNode | null = null;
  private musicVolGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private timeStopFilter: BiquadFilterNode | null = null;

  private readonly sampleBank = new SampleBank();
  private readonly musicDirector = new MusicDirector();

  private whiteBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;

  private muted = false;
  private hapticsEnabled = true;
  private volume = 0.85;
  private musicVolume = 0.6;
  private musicMuted = false;
  private sfxVolume = 0.9;
  private sfxMuted = false;
  private chestDuckActive = false;
  private musicContext: MusicContextInput = { mode: 'lobby' };
  private lifecycleBound = false;
  private wasHidden = false;
  private uiRapidCount = 0;
  private uiRapidLastAt = 0;
  private timeStopActive = false;
  private lastPlayed = new Map<string, number>();
  private listeners = new Set<() => void>();

  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceDrumInterval: number | null = null;
  private ambienceDrumIntervalMs = 0;
  private ambienceDesired: { active: boolean; intensity: 0 | 1 | 2 } = {
    active: false,
    intensity: 0,
  };

  constructor() {
    const prefs = this.loadPrefs();
    this.muted = prefs.muted;
    this.hapticsEnabled = prefs.hapticsEnabled;
    this.volume = prefs.volume;
    this.musicVolume = prefs.musicVolume;
    this.musicMuted = prefs.musicMuted;
    this.sfxVolume = prefs.sfxVolume;
    this.sfxMuted = prefs.sfxMuted;
  }

  private loadPrefs(): {
    muted: boolean;
    hapticsEnabled: boolean;
    volume: number;
    musicVolume: number;
    musicMuted: boolean;
    sfxVolume: number;
    sfxMuted: boolean;
  } {
    const defaults = {
      muted: false,
      hapticsEnabled: true,
      volume: 0.85,
      musicVolume: 0.6,
      musicMuted: false,
      sfxVolume: 0.9,
      sfxMuted: false,
    };
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return defaults;
      }
      const raw =
        window.localStorage.getItem(STORAGE_KEY) ??
        window.localStorage.getItem(STORAGE_KEY_V1);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<StoredAudioPrefs>;
      const num = (v: unknown, fb: number) =>
        typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 1) : fb;
      return {
        muted: Boolean(parsed.muted),
        hapticsEnabled: parsed.hapticsEnabled !== false,
        volume: num(parsed.volume, defaults.volume),
        musicVolume: num(parsed.musicVolume, defaults.musicVolume),
        musicMuted: Boolean(parsed.musicMuted),
        sfxVolume: num(parsed.sfxVolume, defaults.sfxVolume),
        sfxMuted: Boolean(parsed.sfxMuted),
      };
    } catch {
      return defaults;
    }
  }

  private savePrefs(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload: StoredAudioPrefs = {
        muted: this.muted,
        hapticsEnabled: this.hapticsEnabled,
        volume: this.volume,
        musicVolume: this.musicVolume,
        musicMuted: this.musicMuted,
        sfxVolume: this.sfxVolume,
        sfxMuted: this.sfxMuted,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors (private browsing, quota)
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const cb of this.listeners) {
      cb();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  private applyBusGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : toPerceptualGain(this.volume),
        now,
        0.02
      );
    }
    if (this.musicVolGain) {
      this.musicVolGain.gain.cancelScheduledValues(now);
      this.musicVolGain.gain.setTargetAtTime(
        this.musicMuted ? 0 : toPerceptualGain(this.musicVolume),
        now,
        0.03
      );
    }
    if (this.sfxVolGain) {
      this.sfxVolGain.gain.cancelScheduledValues(now);
      this.sfxVolGain.gain.setTargetAtTime(
        this.sfxMuted ? 0 : toPerceptualGain(this.sfxVolume),
        now,
        0.02
      );
    }
  }

  setVolume(next: number): void {
    const clamped = clamp(next, 0, 1);
    if (Math.abs(this.volume - clamped) < 0.001) return;
    this.volume = clamped;
    this.savePrefs();
    this.applyBusGains();
    this.notify();
  }

  setMusicVolume(next: number): void {
    const clamped = clamp(next, 0, 1);
    if (Math.abs(this.musicVolume - clamped) < 0.001) return;
    this.musicVolume = clamped;
    this.savePrefs();
    this.applyBusGains();
    this.syncMusic();
    this.notify();
  }

  setMusicMuted(next: boolean): void {
    if (this.musicMuted === next) return;
    this.musicMuted = next;
    this.savePrefs();
    this.applyBusGains();
    this.syncMusic();
    this.notify();
  }

  toggleMusicMute(): boolean {
    this.unlock();
    this.setMusicMuted(!this.musicMuted);
    return this.musicMuted;
  }

  setSfxVolume(next: number): void {
    const clamped = clamp(next, 0, 1);
    if (Math.abs(this.sfxVolume - clamped) < 0.001) return;
    this.sfxVolume = clamped;
    this.savePrefs();
    this.applyBusGains();
    this.notify();
  }

  setSfxMuted(next: boolean): void {
    if (this.sfxMuted === next) return;
    this.sfxMuted = next;
    this.savePrefs();
    this.applyBusGains();
    this.syncAmbience();
    this.notify();
  }

  toggleSfxMute(): boolean {
    this.unlock();
    this.setSfxMuted(!this.sfxMuted);
    if (!this.sfxMuted) {
      this.playUiClick();
    }
    return this.sfxMuted;
  }

  setMuted(next: boolean): void {
    if (this.muted === next) return;
    this.muted = next;
    this.savePrefs();
    this.applyBusGains();
    this.syncAmbience();
    this.syncMusic();
    this.notify();
  }

  isHapticsEnabled(): boolean {
    return this.hapticsEnabled;
  }

  setHapticsEnabled(next: boolean): void {
    if (this.hapticsEnabled === next) return;
    this.hapticsEnabled = next;
    this.savePrefs();
    if (this.hapticsEnabled) {
      this.vibrate(10);
    }
    this.notify();
  }

  toggleHaptics(): boolean {
    this.setHapticsEnabled(!this.hapticsEnabled);
    return this.hapticsEnabled;
  }

  toggleMute(): boolean {
    this.unlock();
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playUiClick();
    }
    return this.muted;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.bindLifecycleHandlers();
    this.sampleBank.preloadGroup(ctx, 'core');

    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        // Silent 1-sample kick improves hardware unlock reliability on iOS Safari
        const kick = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = kick;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore unlock kick errors
      }
      void ctx.resume()
        .then(() => {
          this.applyBusGains();
          this.syncAmbience();
          this.syncMusic();
        })
        .catch(() => {});
    } else if (state === 'running') {
      this.applyBusGains();
      this.syncAmbience();
      this.syncMusic();
    }
  }

  tryAutoStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.bindLifecycleHandlers();
    this.sampleBank.preloadGroup(ctx, 'core');
    if (ctx.state === 'running') {
      this.applyBusGains();
      this.syncAmbience();
      this.syncMusic();
      return;
    }
    void ctx.resume()
      .then(() => {
        if (ctx.state === 'running') {
          this.applyBusGains();
          this.syncAmbience();
          this.syncMusic();
        }
      })
      .catch(() => {
        // Autoplay blocked until first user gesture; global listeners will handle it.
      });
  }

  preloadBattleAssets(isBoss = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.sampleBank.preloadGroup(ctx, 'battle');
    this.musicDirector.preloadTrack(ctx, 'battle_normal');
    this.musicDirector.preloadTrack(ctx, 'battle_intense');
    this.musicDirector.preloadTrack(ctx, 'battle_overtime');
    if (isBoss) {
      this.sampleBank.preloadGroup(ctx, 'boss');
      this.musicDirector.preloadTrack(ctx, 'boss');
    }
  }

  private bindLifecycleHandlers(): void {
    if (this.lifecycleBound || typeof document === 'undefined') return;
    this.lifecycleBound = true;

    document.addEventListener('visibilitychange', () => {
      const ctx = this.ctx;
      if (!ctx) return;
      if (document.hidden) {
        this.wasHidden = true;
        if (ctx.state === 'running') {
          void ctx.suspend().catch(() => {});
        }
      } else if (this.wasHidden) {
        this.wasHidden = false;
        if (!this.muted && ctx.state === 'suspended') {
          void ctx.resume()
            .then(() => {
              this.musicDirector.syncOnResume(
                this.ctx,
                this.musicBus,
                this.ambienceGain,
                !this.muted && !this.musicMuted,
                !this.muted && !this.sfxMuted
              );
              this.syncAmbience();
            })
            .catch(() => {});
        }
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        if (this.ctx && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : toPerceptualGain(this.volume);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      const sfxVolGain = ctx.createGain();
      sfxVolGain.gain.value = this.sfxMuted ? 0 : toPerceptualGain(this.sfxVolume);

      const musicVolGain = ctx.createGain();
      musicVolGain.gain.value = this.musicMuted ? 0 : toPerceptualGain(this.musicVolume);

      const musicDuckGain = ctx.createGain();
      musicDuckGain.gain.value = this.chestDuckActive ? 0.35 : 1;

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.72;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.92;

      const timeStopFilter = ctx.createBiquadFilter();
      timeStopFilter.type = 'lowpass';
      timeStopFilter.frequency.value = 22000;
      timeStopFilter.Q.value = 0.85;

      const duckGain = ctx.createGain();
      duckGain.gain.value = 1;

      const heroBus = ctx.createGain();
      heroBus.gain.value = 1.05;

      // SFX & Ambience chain
      sfxBus.connect(timeStopFilter);
      timeStopFilter.connect(duckGain);
      duckGain.connect(sfxVolGain);
      heroBus.connect(sfxVolGain);
      sfxVolGain.connect(compressor);

      // Music chain (ducked independently, separate music volume slider)
      musicBus.connect(musicDuckGain);
      musicDuckGain.connect(musicVolGain);
      musicVolGain.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.sfxBus = sfxBus;
      this.heroBus = heroBus;
      this.musicBus = musicBus;
      this.sfxVolGain = sfxVolGain;
      this.musicVolGain = musicVolGain;
      this.musicDuckGain = musicDuckGain;
      this.duckGain = duckGain;
      this.timeStopFilter = timeStopFilter;

      const ambienceGain = ctx.createGain();
      ambienceGain.gain.value = 0.4;
      ambienceGain.connect(timeStopFilter);
      this.ambienceGain = ambienceGain;

      ctx.addEventListener('statechange', () => {
        if (ctx.state === 'running') {
          this.applyBusGains();
          this.sampleBank.preloadGroup(ctx, 'core');
          this.syncAmbience();
          this.syncMusic();
        }
      });

      this.createNoiseBuffers(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private playSample(id: SoundId, opts: PlaySampleOptions = {}): boolean {
    if (this.muted || this.sfxMuted) return true;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    const def = SOUND_MANIFEST[id];
    const dest = def.bus === 'hero' ? this.heroBus : this.sfxBus;
    if (!dest) return false;
    return this.sampleBank.play(ctx, dest, id, opts);
  }

  setMusicContext(next: MusicContextInput): void {
    if (
      this.musicContext.mode === next.mode &&
      this.musicContext.arenaId === next.arenaId &&
      this.musicContext.intensity === next.intensity
    ) {
      return;
    }
    this.musicContext = next;
    this.syncMusic();
  }

  setChestDuck(active: boolean): void {
    if (this.chestDuckActive === active) return;
    this.chestDuckActive = active;
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(active ? 0.35 : 1, now, 0.14);
  }

  private resolveMusicTrack(): MusicTrackId | null {
    const { mode, intensity = 0 } = this.musicContext;
    if (mode === 'silent') return null;
    if (mode === 'lobby') return 'lobby';
    if (mode === 'boss') return 'boss';
    if (intensity === 2) return 'battle_overtime';
    if (intensity === 1) return 'battle_intense';
    return 'battle_normal';
  }

  private syncMusic(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const musicEnabled = !this.muted && !this.musicMuted && ctx.state === 'running';
    const trackId = this.resolveMusicTrack();
    this.musicDirector.setMusic(ctx, this.musicBus, trackId, {
      fadeSec: trackId === 'lobby' ? 0.85 : 1.0,
      enabled: musicEnabled,
    });

    const isArenaActive =
      this.musicContext.mode === 'battle' || this.musicContext.mode === 'boss';
    const ambienceEnabled = !this.muted && !this.sfxMuted && ctx.state === 'running';
    this.musicDirector.setAmbience(
      ctx,
      this.ambienceGain,
      isArenaActive ? resolveAmbienceForArena(this.musicContext.arenaId) : null,
      {
        level: 0.32,
        fadeSec: 0.9,
        enabled: ambienceEnabled,
      }
    );
  }

  private createNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 1.5);

    const white = ctx.createBuffer(1, len, sr);
    const pink = ctx.createBuffer(1, len, sr);
    const brown = ctx.createBuffer(1, len, sr);

    const wData = white.getChannelData(0);
    const pData = pink.getChannelData(0);
    const bData = brown.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    for (let i = 0; i < len; i++) {
      const rnd = Math.random() * 2 - 1;
      wData[i] = rnd;

      b0 = 0.99886 * b0 + rnd * 0.0555179;
      b1 = 0.99332 * b1 + rnd * 0.0750759;
      b2 = 0.96900 * b2 + rnd * 0.1538520;
      b3 = 0.86650 * b3 + rnd * 0.3104856;
      b4 = 0.55000 * b4 + rnd * 0.5329522;
      b5 = -0.7616 * b5 - rnd * 0.0168980;
      pData[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + rnd * 0.5362) * 0.11, -1, 1);
      b6 = rnd * 0.115926;

      lastBrown = (lastBrown + 0.035 * rnd) / 1.035;
      bData[i] = clamp(lastBrown * 3.2, -1, 1);
    }

    this.whiteBuffer = white;
    this.pinkBuffer = pink;
    this.brownBuffer = brown;
  }

  private panFromArenaX(x?: number): number {
    if (x === undefined || Number.isNaN(x)) return 0;
    const norm = (x / ARENA_WIDTH) * 2 - 1;
    return clamp(norm * 0.65, -0.65, 0.65);
  }

  private canPlay(category: string, minGapMs: number): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayed.get(category) ?? -Infinity;
    if (now - prev < minGapMs) return false;
    this.lastPlayed.set(category, now);
    return true;
  }

  private ready(busKind: 'sfx' | 'hero' = 'sfx'): {
    ctx: AudioContext;
    bus: GainNode;
    now: number;
  } | null {
    if (this.muted || this.sfxMuted) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    const bus = busKind === 'hero' ? this.heroBus : this.sfxBus;
    if (!bus) return null;
    return { ctx, bus, now: ctx.currentTime };
  }

  private connectPanned(
    ctx: AudioContext,
    node: AudioNode,
    bus: GainNode,
    pan: number
  ): void {
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -0.8, 0.8);
      node.connect(panner);
      panner.connect(bus);
    } else {
      node.connect(bus);
    }
  }

  private playNoiseBurst(opts: {
    busKind?: 'sfx' | 'hero';
    noise?: 'white' | 'pink' | 'brown';
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    duration: number;
    attack?: number;
    gain: number;
    pan?: number;
    delay?: number;
  }): void {
    const env = this.ready(opts.busKind ?? 'sfx');
    if (!env) return;
    const { ctx, bus, now } = env;
    const buf =
      opts.noise === 'brown'
        ? this.brownBuffer
        : opts.noise === 'pink'
          ? this.pinkBuffer
          : this.whiteBuffer;
    if (!buf) return;

    const t0 = now + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const maxOffset = Math.max(0, buf.duration - opts.duration - 0.05);
    const offset = Math.random() * maxOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(clamp(opts.freqStart, 40, 18000), t0);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        clamp(opts.freqEnd, 40, 18000),
        t0 + opts.duration
      );
    }
    filter.Q.value = opts.q ?? 1.2;

    const g = ctx.createGain();
    const atk = Math.min(opts.attack ?? 0.005, opts.duration * 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

    src.connect(filter);
    filter.connect(g);
    this.connectPanned(ctx, g, bus, opts.pan ?? 0);

    src.start(t0, offset, opts.duration + 0.02);
    src.stop(t0 + opts.duration + 0.03);
  }

  private playThump(opts: {
    busKind?: 'sfx' | 'hero';
    freqStart: number;
    freqEnd: number;
    duration: number;
    gain: number;
    pan?: number;
    delay?: number;
    type?: OscillatorType;
  }): void {
    const env = this.ready(opts.busKind ?? 'sfx');
    if (!env) return;
    const { ctx, bus, now } = env;
    const t0 = now + (opts.delay ?? 0);

    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(clamp(opts.freqStart, 24, 6000), t0);
    osc.frequency.exponentialRampToValueAtTime(
      clamp(opts.freqEnd, 24, 6000),
      t0 + opts.duration
    );

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(clamp(opts.freqStart * 2.2, 120, 6000), t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

    osc.connect(lp);
    lp.connect(g);
    this.connectPanned(ctx, g, bus, opts.pan ?? 0);

    osc.start(t0);
    osc.stop(t0 + opts.duration + 0.02);
  }

  private playMetallicPartials(opts: {
    busKind?: 'sfx' | 'hero';
    fundamental: number;
    ratios?: number[];
    duration: number;
    gain: number;
    pan?: number;
    delay?: number;
  }): void {
    const env = this.ready(opts.busKind ?? 'sfx');
    if (!env) return;
    const { ctx, bus, now } = env;
    const t0 = now + (opts.delay ?? 0);
    const ratios = opts.ratios ?? [1, 1.48, 2.13];

    const sum = ctx.createGain();
    sum.gain.value = 1;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(clamp(opts.fundamental * 1.4, 150, 12000), t0);
    bp.Q.value = 1.6;
    sum.connect(bp);
    this.connectPanned(ctx, bp, bus, opts.pan ?? 0);

    ratios.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(
        clamp(opts.fundamental * ratio * jitter(1, 0.015), 60, 14000),
        t0
      );

      const g = ctx.createGain();
      const partialGain = opts.gain / (1 + idx * 0.85);
      const decay = opts.duration * Math.pow(0.76, idx);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(partialGain, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);

      osc.connect(g);
      g.connect(sum);
      osc.start(t0);
      osc.stop(t0 + decay + 0.02);
    });
  }

  private duck(level = 0.42, holdSec = 0.22, releaseSec = 0.42): void {
    if (!this.ctx || !this.duckGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setValueAtTime(this.duckGain.gain.value, now);
    this.duckGain.gain.linearRampToValueAtTime(level, now + 0.02);
    this.duckGain.gain.setValueAtTime(level, now + holdSec);
    this.duckGain.gain.linearRampToValueAtTime(1, now + holdSec + releaseSec);

    if (this.musicDuckGain && !this.chestDuckActive) {
      const mLevel = Math.max(0.28, level * 0.85);
      this.musicDuckGain.gain.cancelScheduledValues(now);
      this.musicDuckGain.gain.setValueAtTime(this.musicDuckGain.gain.value, now);
      this.musicDuckGain.gain.linearRampToValueAtTime(mLevel, now + 0.025);
      this.musicDuckGain.gain.setValueAtTime(mLevel, now + holdSec);
      this.musicDuckGain.gain.linearRampToValueAtTime(1, now + holdSec + releaseSec + 0.1);
    }
  }

  vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore environments blocking vibration
    }
  }

  vibrateNav(): void {
    this.vibrate(7);
  }

  vibrateSuccess(): void {
    this.vibrate([14, 24, 22]);
  }

  vibrateError(): void {
    this.vibrate([14, 30, 14]);
  }

  // ---------------------------------------------------------------------------
  // Time Stop DSP (Léoy - Vide Statique)
  // ---------------------------------------------------------------------------

  setTimeStop(active: boolean): void {
    if (this.timeStopActive === active) return;
    this.timeStopActive = active;
    const ctx = this.ctx;
    const filter = this.timeStopFilter;
    if (!ctx || !filter) return;

    const now = ctx.currentTime;
    filter.frequency.cancelScheduledValues(now);
    filter.Q.cancelScheduledValues(now);
    if (active) {
      filter.frequency.setValueAtTime(filter.frequency.value, now);
      filter.frequency.exponentialRampToValueAtTime(480, now + 0.16);
      filter.Q.setTargetAtTime(2.6, now, 0.05);
    } else {
      filter.frequency.setValueAtTime(Math.max(300, filter.frequency.value), now);
      filter.frequency.exponentialRampToValueAtTime(22000, now + 0.24);
      filter.Q.setTargetAtTime(0.85, now, 0.08);
      if (!this.muted) {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 320,
          freqEnd: 2400,
          q: 2.2,
          duration: 0.22,
          gain: 0.14,
        });
      }
    }
    this.syncAmbience();
  }

  playTimeStopTick(): void {
    if (!this.canPlay('time_stop_tick', 550)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(1450, 0.04),
      q: 6,
      duration: 0.032,
      gain: 0.075,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: 240,
      freqEnd: 95,
      duration: 0.035,
      gain: 0.05,
    });
  }

  // ---------------------------------------------------------------------------
  // UI & HUD Foley
  // ---------------------------------------------------------------------------

  private nextRapidPitchMultiplier(): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.uiRapidLastAt < 380) {
      this.uiRapidCount = Math.min(6, this.uiRapidCount + 1);
    } else {
      this.uiRapidCount = 0;
    }
    this.uiRapidLastAt = now;
    return 1 + this.uiRapidCount * 0.045;
  }

  playUiClick(): void {
    this.unlock();
    this.vibrateNav();
    if (this.playSample('ui_click')) return;
    if (!this.canPlay('ui_click', 45)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(1900, 0.08),
      q: 2.4,
      duration: 0.024,
      gain: 0.08,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(260, 0.08),
      freqEnd: jitter(110, 0.08),
      duration: 0.025,
      gain: 0.06,
    });
  }

  playUiConfirm(): void {
    this.unlock();
    this.vibrate(12);
    if (this.playSample('ui_confirm')) return;
    if (!this.canPlay('ui_confirm', 65)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(2100, 0.07),
      q: 2.5,
      duration: 0.022,
      gain: 0.075,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(660, 0.06),
      ratios: [1, 1.5],
      duration: 0.095,
      gain: 0.065,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(940, 0.06),
      ratios: [1, 1.5],
      duration: 0.095,
      gain: 0.075,
      delay: 0.045,
    });
    this.vibrate(12);
  }

  playUiClose(): void {
    this.unlock();
    this.vibrateNav();
    if (this.playSample('ui_close')) return;
    if (!this.canPlay('ui_close', 65)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'pink',
      filterType: 'lowpass',
      freqStart: jitter(780, 0.07),
      freqEnd: jitter(240, 0.07),
      duration: 0.075,
      gain: 0.09,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(215, 0.07),
      freqEnd: jitter(78, 0.07),
      duration: 0.085,
      gain: 0.08,
    });
    this.vibrateNav();
  }

  playUiError(): void {
    this.unlock();
    this.vibrateError();
    if (this.playSample('ui_error')) return;
    if (!this.canPlay('ui_error', 90)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 420,
      freqEnd: 150,
      duration: 0.07,
      gain: 0.13,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(165, 0.07),
      freqEnd: 68,
      duration: 0.075,
      gain: 0.11,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(135, 0.07),
      freqEnd: 58,
      duration: 0.06,
      gain: 0.09,
      delay: 0.045,
    });
    this.vibrateError();
  }

  playUiCollect(step?: number): void {
    this.unlock();
    this.vibrate(6);
    const scale = [1, 1.12, 1.25, 1.33, 1.5, 1.66, 1.88];
    const ratio =
      step !== undefined
        ? scale[Math.max(0, Math.min(scale.length - 1, step))]!
        : this.nextRapidPitchMultiplier();
    if (this.playSample('ui_collect', { playbackRate: Math.min(1.5, ratio) })) return;
    if (!this.canPlay('ui_collect', 36)) return;
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(740 * ratio, 0.05),
      ratios: [1, 1.5, 2.02],
      duration: 0.11,
      gain: 0.065,
    });
  }

  playCardPick(): void {
    this.unlock();
    this.vibrate(8);
    if (this.playSample('card_pick')) return;
    if (!this.canPlay('card_pick', 55)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(850, 0.08),
      freqEnd: jitter(2350, 0.08),
      q: 1.8,
      duration: 0.055,
      gain: 0.11,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: 195,
      freqEnd: 92,
      duration: 0.03,
      gain: 0.05,
    });
    this.vibrate(8);
  }

  playCardUnlocked(): void {
    if (this.playSample('card_unlock')) return;
    if (!this.canPlay('card_unlock', 150)) return;
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(1360, 0.04),
      ratios: [1, 1.51, 2.27],
      duration: 0.14,
      gain: 0.045,
    });
  }

  playInvalidDrop(): void {
    this.vibrateError();
    if (this.playSample('invalid_drop')) return;
    if (!this.canPlay('invalid_drop', 120)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 420,
      freqEnd: 160,
      duration: 0.09,
      gain: 0.14,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: 135,
      freqEnd: 68,
      duration: 0.095,
      gain: 0.12,
    });
    this.vibrateError();
  }

  playUltimateReady(): void {
    if (this.playSample('ult_ready')) return;
    if (!this.canPlay('ult_ready', 280)) return;
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: 980,
      ratios: [1, 1.5, 2.02],
      duration: 0.24,
      gain: 0.065,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: 1310,
      ratios: [1, 1.5, 2.04],
      duration: 0.26,
      gain: 0.055,
      delay: 0.065,
    });
  }

  playMatchStart(): void {
    this.unlock();
    this.vibrate([12, 24, 18]);
    if (this.playSample('match_start')) return;
    this.playPhaseBanner('gold');
  }

  playPhaseBanner(tone: 'cyan' | 'bronze' | 'gold' | 'crimson'): void {
    if (tone === 'crimson' && this.playSample('overtime_gong')) return;
    if (tone !== 'crimson' && this.playSample('ult_ready', { playbackRate: tone === 'gold' ? 1.08 : 0.96 })) return;
    if (!this.canPlay('phase_banner', 250)) return;
    const base =
      tone === 'crimson' ? 145 : tone === 'gold' ? 220 : tone === 'cyan' ? 196 : 168;
    this.playThump({
      busKind: 'hero',
      freqStart: base,
      freqEnd: base * 0.48,
      duration: 0.22,
      gain: 0.16,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 1650,
      q: 1.5,
      duration: 0.24,
      gain: 0.11,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: base * 2.5,
      ratios: [1, 1.49, 2.0],
      duration: 0.36,
      gain: 0.08,
      delay: 0.03,
    });
  }

  playCountdownTick(sec: number): void {
    if (this.playSample('countdown_tick', { playbackRate: sec <= 3 ? 1.25 : 1.0, gainScale: sec <= 3 ? 1.25 : 0.9 })) return;
    if (!this.canPlay(`countdown_${sec}`, 400)) return;
    const urgent = sec <= 3;
    this.playThump({
      busKind: 'hero',
      freqStart: urgent ? 185 : 140,
      freqEnd: urgent ? 58 : 52,
      duration: urgent ? 0.16 : 0.12,
      gain: urgent ? 0.18 : 0.11,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: urgent ? 1900 : 1250,
      q: 3.5,
      duration: 0.035,
      gain: urgent ? 0.09 : 0.055,
    });
  }

  playStatTick(): void {
    const mult = this.nextRapidPitchMultiplier();
    if (this.playSample('ui_stat_tick', { playbackRate: Math.min(1.4, mult) })) return;
    if (!this.canPlay('stat_tick', 50)) return;
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(2100 * mult, 0.08),
      q: 4.5,
      duration: 0.016,
      gain: 0.032,
    });
  }

  playMvpReveal(): void {
    if (this.playSample('mvp_reveal')) return;
    if (!this.canPlay('mvp_reveal', 400)) return;
    this.playThump({
      busKind: 'hero',
      freqStart: 175,
      freqEnd: 64,
      duration: 0.18,
      gain: 0.15,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: 740,
      ratios: [1, 1.5, 2.01, 2.98],
      duration: 0.42,
      gain: 0.09,
      delay: 0.02,
    });
  }

  playMatchEnd(result: 'victory' | 'defeat' | 'draw'): void {
    if (!this.canPlay('match_end', 600)) return;
    this.duck(0.32, 0.5, 0.8);
    const sid: SoundId =
      result === 'victory'
        ? 'victory_fanfare'
        : result === 'defeat'
          ? 'defeat_horn'
          : 'draw_sting';
    if (this.playSample(sid)) return;

    if (result === 'victory') {
      this.playThump({
        busKind: 'hero',
        freqStart: 155,
        freqEnd: 52,
        duration: 0.28,
        gain: 0.2,
      });
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: freq,
          ratios: [1, 1.5, 2.01],
          duration: i === notes.length - 1 ? 0.72 : 0.32,
          gain: 0.085,
          delay: i * 0.09,
        });
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 1200,
        freqEnd: 3800,
        duration: 0.45,
        gain: 0.07,
        delay: 0.26,
      });
    } else if (result === 'defeat') {
      this.playThump({
        busKind: 'hero',
        freqStart: 125,
        freqEnd: 38,
        duration: 0.42,
        gain: 0.22,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'brown',
        filterType: 'lowpass',
        freqStart: 560,
        freqEnd: 130,
        duration: 0.48,
        gain: 0.16,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 311,
        ratios: [1, 1.41, 1.92],
        duration: 0.42,
        gain: 0.075,
        delay: 0.06,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 233,
        ratios: [1, 1.41, 1.89],
        duration: 0.58,
        gain: 0.08,
        delay: 0.22,
      });
    } else {
      this.playThump({
        busKind: 'hero',
        freqStart: 145,
        freqEnd: 56,
        duration: 0.24,
        gain: 0.16,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 440,
        ratios: [1, 1.5, 2],
        duration: 0.46,
        gain: 0.08,
        delay: 0.05,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Combat Foley
  // ---------------------------------------------------------------------------

  playDeployStart(x: number, weight: UnitWeightClass = 'medium'): void {
    if (!this.canPlay('deploy_start', 60)) return;
    const pan = this.panFromArenaX(x);
    const pitchBoost = weight === 'colossus' ? 0.72 : weight === 'heavy' ? 0.86 : 1.05;
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: 280 * pitchBoost,
      freqEnd: 1250 * pitchBoost,
      q: 1.9,
      duration: 0.22,
      gain: 0.11,
      pan,
    });
  }

  playDeployVoice(x: number, characterId?: string): void {
    const sid = getChampionVoiceSoundId(characterId);
    if (!sid) return;
    this.playSample(sid, { pan: this.panFromArenaX(x) });
  }

  playDeployLand(x: number, weight: UnitWeightClass = 'medium'): void {
    const pan = this.panFromArenaX(x);
    const vib = weight === 'colossus' ? 22 : weight === 'heavy' ? 15 : weight === 'medium' ? 10 : 0;
    if (vib > 0) this.vibrate(vib);
    const sid: SoundId =
      weight === 'colossus'
        ? 'deploy_colossus'
        : weight === 'heavy'
          ? 'deploy_heavy'
          : weight === 'medium'
            ? 'deploy_medium'
            : 'deploy_light';
    if (this.playSample(sid, { pan })) return;
    if (!this.canPlay(`deploy_land_${weight}`, 45)) return;
    const cfg =
      weight === 'colossus'
        ? { f0: 118, f1: 36, dur: 0.22, gain: 0.22, dustFreq: 420, dustGain: 0.16, vib: 22 }
        : weight === 'heavy'
          ? { f0: 145, f1: 45, dur: 0.16, gain: 0.17, dustFreq: 600, dustGain: 0.12, vib: 15 }
          : weight === 'medium'
            ? { f0: 185, f1: 62, dur: 0.11, gain: 0.12, dustFreq: 950, dustGain: 0.085, vib: 10 }
            : { f0: 240, f1: 92, dur: 0.08, gain: 0.085, dustFreq: 1400, dustGain: 0.06, vib: 0 };

    this.playThump({
      freqStart: jitter(cfg.f0, 0.06),
      freqEnd: cfg.f1,
      duration: cfg.dur,
      gain: cfg.gain,
      pan,
    });
    this.playNoiseBurst({
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: jitter(cfg.dustFreq, 0.08),
      freqEnd: 140,
      duration: cfg.dur * 0.85,
      gain: cfg.dustGain,
      pan,
    });
    if (cfg.vib > 0) this.vibrate(cfg.vib);
  }

  playProjectileLaunch(x: number, style: ProjectileState['style']): void {
    const pan = this.panFromArenaX(x);
    const mapped: SoundId =
      style === 'batys_kunai' || style === 'samael_shard'
        ? 'proj_blade'
        : style === 'drogon_fireball' || style === 'drogon_flame_jet'
          ? 'proj_fire'
          : style === 'elza_frost' || style === 'snowball'
            ? 'proj_frost'
            : style === 'tagi_orb' || style === 'tagi_ult_orb' || style === 'lantoin_bolt'
              ? 'proj_magic'
              : 'proj_swing';
    if (style !== 'samael_boulder' && this.playSample(mapped, { pan })) return;
    if (!this.canPlay(`proj_${style}`, 55)) return;

    if (style === 'samael_boulder') {
      this.playThump({
        freqStart: jitter(135, 0.08),
        freqEnd: 42,
        duration: 0.18,
        gain: 0.16,
        pan,
      });
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(620, 0.08),
        freqEnd: 210,
        q: 1.1,
        duration: 0.2,
        gain: 0.14,
        pan,
      });
    } else if (style === 'samael_shard') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(2200, 0.08),
        freqEnd: 920,
        q: 2.2,
        duration: 0.06,
        gain: 0.08,
        pan,
      });
    } else if (style === 'batys_kunai') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(2800, 0.08),
        freqEnd: 1150,
        q: 2.6,
        duration: 0.055,
        gain: 0.075,
        pan,
      });
      this.playMetallicPartials({
        fundamental: jitter(2400, 0.08),
        ratios: [1, 1.62],
        duration: 0.04,
        gain: 0.032,
        pan,
      });
    } else if (style === 'saasha_arrow' || style === 'saasha_poison_arrow') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(2200, 0.08),
        freqEnd: 950,
        q: 2.2,
        duration: 0.075,
        gain: 0.085,
        pan,
      });
      this.playThump({
        freqStart: jitter(340, 0.07),
        freqEnd: 140,
        duration: 0.045,
        gain: 0.055,
        pan,
      });
    } else if (style === 'drogon_fireball' || style === 'drogon_flame_jet') {
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(520, 0.08),
        freqEnd: 240,
        q: 1.1,
        duration: style === 'drogon_flame_jet' ? 0.16 : 0.12,
        gain: 0.11,
        pan,
      });
    } else if (style === 'antonn_spear') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(1800, 0.07),
        freqEnd: 620,
        q: 2.4,
        duration: 0.11,
        gain: 0.1,
        pan,
      });
      this.playThump({
        freqStart: 220,
        freqEnd: 88,
        duration: 0.07,
        gain: 0.075,
        pan,
      });
    } else if (style === 'elza_frost' || style === 'snowball') {
      this.playMetallicPartials({
        fundamental: jitter(1850, 0.07),
        ratios: [1, 1.72, 2.54],
        duration: 0.08,
        gain: 0.045,
        pan,
      });
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'highpass',
        freqStart: 2800,
        duration: 0.055,
        gain: 0.045,
        pan,
      });
    } else if (style === 'boss_spike') {
      this.playThump({
        freqStart: jitter(180, 0.08),
        freqEnd: 72,
        duration: 0.11,
        gain: 0.11,
        pan,
      });
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(1600, 0.08),
        freqEnd: 620,
        q: 1.4,
        duration: 0.09,
        gain: 0.075,
        pan,
      });
    } else if (style === 'goblin_spear') {
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(1450, 0.08),
        freqEnd: 720,
        q: 1.5,
        duration: 0.08,
        gain: 0.06,
        pan,
      });
    } else if (style === 'boss_ballista') {
      this.playThump({
        freqStart: jitter(135, 0.06),
        freqEnd: 46,
        duration: 0.14,
        gain: 0.16,
        pan,
      });
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(1650, 0.08),
        freqEnd: 420,
        q: 1.4,
        duration: 0.14,
        gain: 0.11,
        pan,
      });
    } else if (style === 'dwarf_bolt' || style === 'abyss_ray_bolt' || style === 'sand_quill') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(2200, 0.08),
        freqEnd: 950,
        q: 2.4,
        duration: 0.05,
        gain: 0.065,
        pan,
      });
      this.playMetallicPartials({
        fundamental: jitter(1120, 0.06),
        ratios: [1, 1.5],
        duration: 0.07,
        gain: 0.04,
        pan,
      });
    } else if (style === 'tower_shell' || style === 'pirate_cannonball') {
      this.playThump({
        freqStart: jitter(155, 0.06),
        freqEnd: 54,
        duration: 0.11,
        gain: 0.12,
        pan,
      });
      this.playNoiseBurst({
        noise: 'brown',
        filterType: 'lowpass',
        freqStart: 620,
        freqEnd: 160,
        duration: 0.09,
        gain: 0.09,
        pan,
      });
    } else if (
      style === 'desert_curse' ||
      style === 'acid_spit' ||
      style === 'thorn_volley' ||
      style === 'dusk_orb' ||
      style === 'eclipse_bolt'
    ) {
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(
          style === 'acid_spit'
            ? 1150
            : style === 'thorn_volley'
              ? 1350
              : style === 'eclipse_bolt'
                ? 760
                : 900,
          0.08
        ),
        freqEnd: style === 'eclipse_bolt' ? 320 : 480,
        q: 2.0,
        duration: 0.11,
        gain: 0.075,
        pan,
      });
    } else if (style === 'venom_stinger') {
      this.playNoiseBurst({
        noise: 'white',
        filterType: 'bandpass',
        freqStart: jitter(2500, 0.08),
        freqEnd: 1150,
        q: 2.6,
        duration: 0.06,
        gain: 0.07,
        pan,
      });
    } else {
      // tagi_orb / tagi_ult_orb / lantoin_bolt / lantoin_heal / lantoin_vortex_orb
      const isUlt = style === 'tagi_ult_orb' || style === 'lantoin_vortex_orb';
      this.playNoiseBurst({
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: jitter(isUlt ? 760 : 1080, 0.08),
        freqEnd: isUlt ? 280 : 520,
        q: 2.0,
        duration: isUlt ? 0.18 : 0.09,
        gain: isUlt ? 0.13 : 0.07,
        pan,
      });
    }
  }

  playImpact(x: number, material: ImpactMaterial, opts: ImpactAudioOptions = {}): void {
    const pan = this.panFromArenaX(x);
    const boost = opts.isUltimate ? 1.3 : opts.heavy || opts.isTower ? 1.12 : 1;
    const sampleKey = `impact_${material}` as SoundId;
    if (sampleKey in SOUND_MANIFEST && this.playSample(sampleKey, { pan, gainScale: boost })) {
      return;
    }
    const gap = opts.isUltimate ? 25 : material === 'dagger_slice' ? 42 : 50;
    if (!this.canPlay(`hit_${material}`, gap)) return;

    switch (material) {
      case 'steel_slash':
      case 'feral_claw': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(2500, 0.08),
          freqEnd: 920,
          q: 2.1,
          duration: 0.065,
          gain: 0.095 * boost,
          pan,
        });
        this.playMetallicPartials({
          fundamental: jitter(material === 'feral_claw' ? 680 : 940, 0.08),
          ratios: [1, 1.56, 2.34],
          duration: 0.09,
          gain: 0.05 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(190, 0.07),
          freqEnd: 68,
          duration: 0.065,
          gain: 0.085 * boost,
          pan,
        });
        break;
      }
      case 'dagger_slice': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'highpass',
          freqStart: jitter(2800, 0.09),
          duration: 0.036,
          gain: 0.075 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(260, 0.08),
          freqEnd: 110,
          duration: 0.035,
          gain: 0.055 * boost,
          pan,
        });
        break;
      }
      case 'heavy_crush': {
        this.playThump({
          freqStart: jitter(135, 0.06),
          freqEnd: 38,
          duration: 0.16,
          gain: 0.18 * boost,
          pan,
        });
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: jitter(540, 0.08),
          freqEnd: 120,
          duration: 0.13,
          gain: 0.14 * boost,
          pan,
        });
        break;
      }
      case 'arcane_orb': {
        this.playThump({
          freqStart: jitter(220, 0.07),
          freqEnd: 74,
          duration: 0.1,
          gain: 0.1 * boost,
          pan,
        });
        this.playMetallicPartials({
          fundamental: jitter(780, 0.08),
          ratios: [1, 1.5, 2.25],
          duration: 0.14,
          gain: 0.06 * boost,
          pan,
        });
        break;
      }
      case 'flame_burst': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'lowpass',
          freqStart: jitter(1100, 0.08),
          freqEnd: 180,
          duration: 0.16,
          gain: 0.14 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(155, 0.07),
          freqEnd: 52,
          duration: 0.12,
          gain: 0.11 * boost,
          pan,
        });
        break;
      }
      case 'arrow_twang': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(2100, 0.08),
          q: 3.0,
          duration: 0.03,
          gain: 0.08 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(290, 0.08),
          freqEnd: 115,
          duration: 0.04,
          gain: 0.06 * boost,
          pan,
        });
        break;
      }
      case 'lightning_spear': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(3200, 0.08),
          freqEnd: 780,
          q: 1.8,
          duration: 0.11,
          gain: 0.13 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(195, 0.06),
          freqEnd: 54,
          duration: 0.13,
          gain: 0.13 * boost,
          pan,
        });
        break;
      }
      case 'sanctuary_chime': {
        this.playMetallicPartials({
          fundamental: jitter(960, 0.06),
          ratios: [1, 1.5, 2.02],
          duration: 0.13,
          gain: 0.055 * boost,
          pan,
        });
        this.playThump({
          freqStart: 220,
          freqEnd: 92,
          duration: 0.06,
          gain: 0.065 * boost,
          pan,
        });
        break;
      }
      case 'frost_crystal': {
        this.playMetallicPartials({
          fundamental: jitter(1950, 0.07),
          ratios: [1, 1.73, 2.61],
          duration: 0.11,
          gain: 0.055 * boost,
          pan,
        });
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'highpass',
          freqStart: 3100,
          duration: 0.05,
          gain: 0.055 * boost,
          pan,
        });
        break;
      }
      case 'seraph_chime': {
        this.playMetallicPartials({
          fundamental: jitter(1320, 0.06),
          ratios: [1, 1.5, 2.25],
          duration: 0.14,
          gain: 0.055 * boost,
          pan,
        });
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: jitter(2200, 0.06),
          q: 2.0,
          duration: 0.05,
          gain: 0.05 * boost,
          pan,
        });
        break;
      }
      case 'kunai_slice': {
        this.playMetallicPartials({
          fundamental: jitter(2600, 0.08),
          ratios: [1, 1.58, 2.34],
          duration: 0.045,
          gain: 0.055 * boost,
          pan,
        });
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(3000, 0.08),
          freqEnd: 1200,
          q: 2.4,
          duration: 0.045,
          gain: 0.08 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(260, 0.08),
          freqEnd: 110,
          duration: 0.035,
          gain: 0.055 * boost,
          pan,
        });
        break;
      }
      case 'stone_shard': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(1850, 0.08),
          freqEnd: 540,
          q: 1.6,
          duration: 0.075,
          gain: 0.11 * boost,
          pan,
        });
        this.playThump({
          freqStart: jitter(190, 0.08),
          freqEnd: 62,
          duration: 0.09,
          gain: 0.12 * boost,
          pan,
        });
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'lowpass',
          freqStart: jitter(780, 0.08),
          freqEnd: 220,
          duration: 0.11,
          gain: 0.085 * boost,
          pan,
        });
        break;
      }
    }

    if (opts.shielded) {
      this.playMetallicPartials({
        fundamental: jitter(640, 0.06),
        ratios: [1, 1.38, 2.11],
        duration: 0.11,
        gain: 0.07,
        pan,
      });
    }

    if (opts.isTower) {
      this.playNoiseBurst({
        noise: 'brown',
        filterType: 'lowpass',
        freqStart: 420,
        freqEnd: 110,
        duration: 0.08,
        gain: 0.075,
        pan,
      });
    }
  }

  playPoisonTick(x: number): void {
    if (this.playSample('poison_tick', { pan: this.panFromArenaX(x) })) return;
    if (!this.canPlay('poison_tick', 140)) return;
    this.playNoiseBurst({
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(1350, 0.1),
      freqEnd: jitter(2200, 0.1),
      q: 5.5,
      duration: 0.065,
      gain: 0.045,
      pan: this.panFromArenaX(x),
    });
  }

  playHeal(x: number): void {
    if (this.playSample('heal', { pan: this.panFromArenaX(x) })) return;
    if (!this.canPlay('heal_chime', 100)) return;
    const pan = this.panFromArenaX(x);
    this.playMetallicPartials({
      fundamental: jitter(880, 0.05),
      ratios: [1, 1.5, 2.0],
      duration: 0.18,
      gain: 0.055,
      pan,
    });
    this.playMetallicPartials({
      fundamental: jitter(1320, 0.05),
      ratios: [1, 1.5],
      duration: 0.16,
      gain: 0.04,
      pan,
      delay: 0.045,
    });
  }

  playDeath(x: number, weight: UnitWeightClass = 'medium'): void {
    const heavy = weight === 'heavy' || weight === 'colossus';
    if (this.playSample('death', { pan: this.panFromArenaX(x), playbackRate: heavy ? 0.84 : 1.04, gainScale: heavy ? 1.2 : 0.9 })) return;
    if (!this.canPlay('unit_death', 65)) return;
    const pan = this.panFromArenaX(x);
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: heavy ? 520 : 880,
      freqEnd: 190,
      q: 1.5,
      duration: heavy ? 0.18 : 0.12,
      gain: heavy ? 0.13 : 0.09,
      pan,
    });
    this.playThump({
      freqStart: heavy ? 130 : 185,
      freqEnd: 46,
      duration: heavy ? 0.15 : 0.09,
      gain: heavy ? 0.12 : 0.08,
      pan,
    });
  }

  playUltimate(x: number, kind: UltimateAudioKind): void {
    const pan = this.panFromArenaX(x);
    this.duck(0.4, 0.25, 0.45);
    this.vibrate(24);
    const ultKey = `ult_${kind}` as SoundId;
    if (ultKey in SOUND_MANIFEST && this.playSample(ultKey, { pan })) return;
    if (!this.canPlay(`ult_${kind}`, 90)) return;

    switch (kind) {
      case 'time_stop': {
        this.playThump({
          busKind: 'hero',
          freqStart: 220,
          freqEnd: 34,
          duration: 0.42,
          gain: 0.24,
          pan,
        });
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 520,
          ratios: [1, 1.41, 2.18, 3.05],
          duration: 0.48,
          gain: 0.09,
          pan,
        });
        break;
      }
      case 'dragon_inferno': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'brown',
          filterType: 'bandpass',
          freqStart: 240,
          freqEnd: 920,
          q: 1.2,
          duration: 0.44,
          gain: 0.22,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 140,
          freqEnd: 42,
          duration: 0.34,
          gain: 0.2,
          pan,
        });
        break;
      }
      case 'shield_aegis': {
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 420,
          ratios: [1, 1.48, 2.08, 2.84],
          duration: 0.45,
          gain: 0.11,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 165,
          freqEnd: 56,
          duration: 0.2,
          gain: 0.15,
          pan,
        });
        break;
      }
      case 'stealth_cloak': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 1650,
          freqEnd: 320,
          q: 2.8,
          duration: 0.28,
          gain: 0.13,
          pan,
        });
        break;
      }
      case 'olympus_lightning':
      case 'solar_orb': {
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 680,
          ratios: [1, 1.5, 2.02],
          duration: 0.32,
          gain: 0.095,
          pan,
        });
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 1100,
          freqEnd: 3200,
          q: 2.0,
          duration: 0.2,
          gain: 0.09,
          pan,
        });
        break;
      }
      case 'seismic_slam': {
        this.playThump({
          busKind: 'hero',
          freqStart: 140,
          freqEnd: 36,
          duration: 0.28,
          gain: 0.2,
          pan,
        });
        break;
      }
      case 'vortex_pull': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 340,
          freqEnd: 1550,
          q: 3.2,
          duration: 0.34,
          gain: 0.12,
          pan,
        });
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 720,
          ratios: [1, 1.5, 2.25],
          duration: 0.32,
          gain: 0.075,
          pan,
        });
        break;
      }
      case 'blizzard_storm': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 1400,
          freqEnd: 2900,
          q: 2.2,
          duration: 0.38,
          gain: 0.12,
          pan,
        });
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 1480,
          ratios: [1, 1.62, 2.41],
          duration: 0.3,
          gain: 0.065,
          pan,
        });
        break;
      }
      case 'venom_arrow': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 1200,
          freqEnd: 2800,
          q: 4.0,
          duration: 0.2,
          gain: 0.1,
          pan,
        });
        break;
      }
      case 'feral_roar': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'brown',
          filterType: 'bandpass',
          freqStart: 280,
          freqEnd: 680,
          q: 1.6,
          duration: 0.34,
          gain: 0.18,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 180,
          freqEnd: 58,
          duration: 0.24,
          gain: 0.16,
          pan,
        });
        break;
      }
      case 'axe_dash': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 900,
          freqEnd: 2400,
          q: 1.4,
          duration: 0.2,
          gain: 0.18,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 240,
          freqEnd: 95,
          duration: 0.16,
          gain: 0.14,
          pan,
        });
        break;
      }
      case 'seraph_blessing': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 1200,
          freqEnd: 3200,
          q: 1.5,
          duration: 0.28,
          gain: 0.11,
          pan,
        });
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 880,
          ratios: [1, 1.25, 1.5, 2],
          duration: 0.42,
          gain: 0.11,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 190,
          freqEnd: 72,
          duration: 0.18,
          gain: 0.12,
          pan,
        });
        break;
      }
      case 'clone_split': {
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 1600,
          freqEnd: 420,
          q: 1.4,
          duration: 0.22,
          gain: 0.15,
          pan,
        });
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 1120,
          ratios: [1, 1.48, 2.02],
          duration: 0.32,
          gain: 0.09,
          pan,
        });
        this.playThump({
          busKind: 'hero',
          freqStart: 210,
          freqEnd: 78,
          duration: 0.15,
          gain: 0.12,
          pan,
        });
        break;
      }
      case 'meteor_ascension': {
        this.duck(0.45, 0.24, 0.45);
        // Rising dark-wing wind sweep
        this.playNoiseBurst({
          busKind: 'hero',
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 240,
          freqEnd: 1750,
          q: 1.35,
          duration: 0.34,
          gain: 0.16,
          pan,
        });
        // Deep resonant sovereign ascension swell
        this.playThump({
          busKind: 'hero',
          freqStart: 78,
          freqEnd: 145,
          duration: 0.32,
          gain: 0.2,
          pan,
        });
        // Luminous crystalline self-heal harmonic partials
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental: 494,
          ratios: [1, 1.26, 1.5, 2],
          duration: 0.48,
          gain: 0.085,
          pan,
        });
        this.vibrate(20);
        break;
      }
    }
  }

  playLightningStrike(x: number): void {
    if (!this.canPlay('lightning_strike', 60)) return;
    const pan = this.panFromArenaX(x);
    this.duck(0.36, 0.32, 0.55);

    // Craquement sec immédiat
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'highpass',
      freqStart: 1600,
      duration: 0.14,
      gain: 0.24,
      pan,
    });
    // Sub-tonnerre roulant
    this.playThump({
      busKind: 'hero',
      freqStart: 190,
      freqEnd: 34,
      duration: 0.38,
      gain: 0.26,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 680,
      freqEnd: 95,
      duration: 0.52,
      gain: 0.22,
      pan,
      delay: 0.05,
    });
    this.vibrate(28);
  }

  playDefensiveBeam(x: number): void {
    if (!this.canPlay('obelisk_beam', 90)) return;
    const pan = this.panFromArenaX(x);

    // Transitoire cristallin
    this.playNoiseBurst({
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(3200, 0.08),
      freqEnd: 1150,
      q: 2.8,
      duration: 0.045,
      gain: 0.085,
      pan,
    });
    // Corps résonant cristal / pierre
    this.playMetallicPartials({
      fundamental: jitter(520, 0.07),
      ratios: [1, 1.49, 2.02, 2.98],
      duration: 0.22,
      gain: 0.055,
      pan,
    });
    this.playThump({
      freqStart: jitter(190, 0.06),
      freqEnd: 78,
      duration: 0.14,
      gain: 0.085,
      pan,
    });
    // Queue solaire filtrée
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(1450, 0.08),
      freqEnd: 480,
      q: 1.8,
      duration: 0.2,
      gain: 0.075,
      pan,
    });
  }

  playGroundSlam(x: number): void {
    if (!this.canPlay('ground_slam', 60)) return;
    const pan = this.panFromArenaX(x);
    this.duck(0.4, 0.28, 0.48);

    this.playThump({
      busKind: 'hero',
      freqStart: 145,
      freqEnd: 32,
      duration: 0.34,
      gain: 0.26,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 640,
      freqEnd: 90,
      duration: 0.32,
      gain: 0.22,
      pan,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: 320,
      ratios: [1, 1.44, 2.06],
      duration: 0.35,
      gain: 0.08,
      pan,
    });
    this.vibrate(26);
  }

  playPounceImpact(x: number, isUltimate = false): void {
    if (!this.canPlay('pounce_impact', 55)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      freqStart: isUltimate ? 195 : 165,
      freqEnd: 46,
      duration: 0.16,
      gain: isUltimate ? 0.18 : 0.13,
      pan,
    });
    this.playNoiseBurst({
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 650,
      q: 1.8,
      duration: 0.085,
      gain: isUltimate ? 0.13 : 0.09,
      pan,
    });
  }

  playTowerPreBlast(x: number, step: number): void {
    if (!this.canPlay(`tower_pre_${step}`, 50)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      busKind: 'hero',
      freqStart: 140 + step * 18,
      freqEnd: 44,
      duration: 0.15,
      gain: 0.16,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: 900 + step * 250,
      freqEnd: 240,
      duration: 0.14,
      gain: 0.13,
      pan,
    });
  }

  playTowerMainExplosion(x: number): void {
    const pan = this.panFromArenaX(x);
    this.duck(0.3, 0.45, 0.75);
    this.vibrate([30, 35, 55]);
    if (this.playSample('tower_blast', { pan })) {
      this.playSample('rubble', { pan, delay: 0.14 });
      return;
    }
    if (!this.canPlay('tower_main_explosion', 200)) return;

    this.playThump({
      busKind: 'hero',
      freqStart: 135,
      freqEnd: 28,
      duration: 0.58,
      gain: 0.3,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 1200,
      freqEnd: 110,
      duration: 0.75,
      gain: 0.28,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 2400,
      freqEnd: 420,
      q: 1.1,
      duration: 0.26,
      gain: 0.18,
      pan,
    });
    this.vibrate([30, 35, 55]);
  }

  playTowerAfterPop(x: number): void {
    if (!this.canPlay('tower_after_pop', 70)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      busKind: 'hero',
      freqStart: 155,
      freqEnd: 48,
      duration: 0.14,
      gain: 0.13,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 780,
      freqEnd: 160,
      duration: 0.16,
      gain: 0.12,
      pan,
    });
  }

  playShieldShatter(x: number): void {
    if (this.playSample('shield_shatter', { pan: this.panFromArenaX(x) })) return;
    if (!this.canPlay('shield_shatter', 90)) return;
    const pan = this.panFromArenaX(x);
    this.playNoiseBurst({
      noise: 'white',
      filterType: 'highpass',
      freqStart: 2200,
      duration: 0.12,
      gain: 0.14,
      pan,
    });
    this.playMetallicPartials({
      fundamental: jitter(1180, 0.05),
      ratios: [1, 1.62, 2.38, 3.41],
      duration: 0.22,
      gain: 0.09,
      pan,
    });
    this.playMetallicPartials({
      fundamental: jitter(1640, 0.05),
      ratios: [1, 1.54, 2.45],
      duration: 0.18,
      gain: 0.075,
      pan,
      delay: 0.045,
    });
    this.playThump({
      freqStart: 210,
      freqEnd: 72,
      duration: 0.08,
      gain: 0.09,
      pan,
    });
  }

  // ---------------------------------------------------------------------------
  // Progression, Coffres & Améliorations (Matière Bois, Fer, Or & Arcane)
  // ---------------------------------------------------------------------------

  playChestShake(): void {
    this.vibrate(10);
    if (this.playSample('chest_shake')) return;
    if (!this.canPlay('chest_shake', 120)) return;
    // Cliquetis de serrure + bois creux qui tremble
    this.playNoiseBurst({
      noise: 'brown',
      filterType: 'bandpass',
      freqStart: jitter(340, 0.08),
      freqEnd: 160,
      q: 1.8,
      duration: 0.09,
      gain: 0.11,
    });
    this.playMetallicPartials({
      fundamental: jitter(720, 0.07),
      ratios: [1, 1.48, 2.21],
      duration: 0.08,
      gain: 0.055,
      delay: 0.025,
    });
  }

  playKeyUse(): void {
    this.vibrate(14);
    if (!this.canPlay('key_use', 90)) return;
    // Cliquetis métallique de serrure + tintement cristallin
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(2200, 0.06),
      freqEnd: 920,
      q: 3.1,
      duration: 0.075,
      gain: 0.13,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(784, 0.03),
      ratios: [1, 1.5, 2.0, 2.6],
      duration: 0.22,
      gain: 0.085,
      delay: 0.025,
    });
  }

  playKeyDropReveal(): void {
    this.vibrate([14, 24, 18]);
    if (this.playSample('chest_reveal_new', { gainScale: 1.05 })) return;
    if (!this.canPlay('key_drop_reveal', 120)) return;
    // Carillon arcanique de découverte d'une clé rare
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(880, 0.02),
      ratios: [1, 1.25, 1.5, 2.0, 3.0],
      duration: 0.58,
      gain: 0.11,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(1174, 0.02),
      ratios: [1, 1.5, 2.0],
      duration: 0.44,
      gain: 0.085,
      delay: 0.11,
    });
  }

  playChestOpen(tier: ChestTier): void {
    const isLegendary = tier === 'legendary';
    this.vibrate(isLegendary ? [22, 30, 38] : 24);
    if (this.playSample('chest_open', { gainScale: isLegendary ? 1.25 : 1.0 })) {
      if (isLegendary) {
        this.playSample('chest_reveal_new', { delay: 0.18 });
      }
      return;
    }
    if (!this.canPlay('chest_open', 220)) return;
    const isElite = tier === 'gold' || tier === 'obsidian' || tier === 'crystal' || isLegendary;

    // Loquet qui saute + craquement de couvercle
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: jitter(isLegendary ? 1720 : 1450, 0.06),
      freqEnd: 480,
      q: 2.2,
      duration: isLegendary ? 0.18 : 0.14,
      gain: isLegendary ? 0.18 : 0.15,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: isLegendary ? 140 : isElite ? 160 : 190,
      freqEnd: isLegendary ? 42 : 52,
      duration: isLegendary ? 0.32 : 0.24,
      gain: isLegendary ? 0.26 : isElite ? 0.22 : 0.16,
    });

    // Accord d'ouverture selon le palier
    const baseFreq =
      isLegendary
        ? 523
        : tier === 'crystal'
          ? 587
          : tier === 'obsidian'
            ? 392
            : tier === 'gold'
              ? 440
              : tier === 'silver'
                ? 494
                : 349;
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(baseFreq, 0.03),
      ratios: isLegendary ? [1, 1.25, 1.5, 2.0, 2.5] : isElite ? [1, 1.25, 1.5, 2.0] : [1, 1.5, 2.0],
      duration: isLegendary ? 0.78 : isElite ? 0.55 : 0.36,
      gain: isLegendary ? 0.13 : isElite ? 0.11 : 0.08,
      delay: 0.06,
    });
  }

  playChestCardReveal(isNewUnlock = false): void {
    this.vibrate(isNewUnlock ? 16 : 8);
    if (this.playSample(isNewUnlock ? 'chest_reveal_new' : 'chest_reveal')) return;
    if (!this.canPlay('chest_reveal', 90)) return;

    // Froissement de parchemin + éclat de matière
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(1900, 0.07),
      freqEnd: 820,
      q: 1.6,
      duration: 0.08,
      gain: 0.1,
    });

    const fundamental = isNewUnlock ? 659 : 494;

    this.playMetallicPartials({
      busKind: isNewUnlock ? 'hero' : 'sfx',
      fundamental: jitter(fundamental, 0.04),
      ratios: isNewUnlock ? [1, 1.25, 1.5, 2.0] : [1, 1.5, 2.0],
      duration: isNewUnlock ? 0.34 : 0.22,
      gain: isNewUnlock ? 0.09 : 0.065,
      delay: 0.03,
    });

    if (isNewUnlock) {
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: jitter(fundamental * 1.5, 0.03),
        ratios: [1, 1.5, 2.0],
        duration: 0.38,
        gain: 0.08,
        delay: 0.11,
      });
    }
  }

  playCardUpgrade(): void {
    this.vibrateSuccess();
    if (this.playSample('card_upgrade')) return;
    if (!this.canPlay('card_upgrade', 180)) return;
    // Coup d'enclume forgée + résonance d'or
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'highpass',
      freqStart: 2200,
      duration: 0.08,
      gain: 0.12,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: 210,
      freqEnd: 62,
      duration: 0.18,
      gain: 0.18,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(523.25, 0.03),
      ratios: [1, 1.5, 2.02],
      duration: 0.28,
      gain: 0.085,
      delay: 0.02,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(783.99, 0.03),
      ratios: [1, 1.5, 2.0],
      duration: 0.36,
      gain: 0.09,
      delay: 0.09,
    });
  }

  // ---------------------------------------------------------------------------
  // Dynamic Arena Ambience (Courtyard Breeze + Escalating Distant War-Drum)
  // ---------------------------------------------------------------------------

  setMatchAmbience(active: boolean, intensity: 0 | 1 | 2): void {
    if (
      this.ambienceDesired.active === active &&
      this.ambienceDesired.intensity === intensity
    ) {
      return;
    }
    this.ambienceDesired = { active, intensity };
    this.syncAmbience();
  }

  private stopAmbienceBed(): void {
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
        this.ambienceSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.ambienceSource = null;
    }
    if (this.ctx && this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  private clearAmbienceDrum(): void {
    if (this.ambienceDrumInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.ambienceDrumInterval);
      this.ambienceDrumInterval = null;
      this.ambienceDrumIntervalMs = 0;
    }
  }

  private playAmbienceDrumPulse(intensity: 1 | 2): void {
    if (this.muted || this.timeStopActive) return;
    const gain = intensity === 2 ? 0.062 : 0.042;
    this.playThump({
      freqStart: jitter(92, 0.04),
      freqEnd: 42,
      duration: 0.16,
      gain,
    });
    this.playThump({
      freqStart: jitter(84, 0.04),
      freqEnd: 38,
      duration: 0.14,
      gain: gain * 0.72,
      delay: 0.14,
    });
  }

  private syncAmbience(): void {
    // Real arena ambience MP3 loops are managed by MusicDirector via setMusicContext().
    // Keep legacy synthetic hiss stopped so it never muddies the real audio mix.
    this.stopAmbienceBed();
    this.clearAmbienceDrum();
  }

  playPortalWhoosh(x: number): void {
    if (this.playSample('portal_whoosh', { pan: this.panFromArenaX(x) })) return;
    if (!this.canPlay('portal_whoosh', 120)) return;
    const pan = this.panFromArenaX(x);
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(380, 0.08),
      freqEnd: jitter(1900, 0.08),
      q: 2.0,
      duration: 0.22,
      gain: 0.09,
      pan,
    });
    this.playMetallicPartials({
      fundamental: jitter(660, 0.07),
      ratios: [1, 1.5, 2.25],
      duration: 0.2,
      gain: 0.045,
      pan,
    });
  }

  playHazardTelegraph(x: number, kind: ArenaHazardKind): void {
    if (!this.canPlay(`haz_tele_${kind}`, 220)) return;
    const pan = this.panFromArenaX(x);

    switch (kind) {
      case 'lava_surge': {
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'bandpass',
          freqStart: jitter(240, 0.08),
          freqEnd: 480,
          q: 1.4,
          duration: 0.34,
          gain: 0.11,
          pan,
        });
        this.playThump({
          freqStart: 105,
          freqEnd: 54,
          duration: 0.24,
          gain: 0.11,
          pan,
        });
        break;
      }
      case 'meteor_strike': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: jitter(1650, 0.07),
          freqEnd: 420,
          q: 1.8,
          duration: 0.38,
          gain: 0.12,
          pan,
        });
        this.playThump({
          freqStart: 165,
          freqEnd: 78,
          duration: 0.18,
          gain: 0.08,
          pan,
        });
        break;
      }
      case 'frost_storm': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(1250, 0.08),
          freqEnd: 2400,
          q: 2.2,
          duration: 0.36,
          gain: 0.085,
          pan,
        });
        this.playMetallicPartials({
          fundamental: jitter(1620, 0.06),
          ratios: [1, 1.62, 2.41],
          duration: 0.22,
          gain: 0.04,
          pan,
        });
        break;
      }
      case 'arcane_lightning': {
        this.playMetallicPartials({
          fundamental: jitter(780, 0.07),
          ratios: [1, 1.49, 2.23],
          duration: 0.26,
          gain: 0.06,
          pan,
        });
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'highpass',
          freqStart: 2200,
          duration: 0.16,
          gain: 0.07,
          pan,
        });
        break;
      }
      case 'boss_slam': {
        this.playThump({
          freqStart: jitter(110, 0.06),
          freqEnd: 46,
          duration: 0.28,
          gain: 0.14,
          pan,
        });
        break;
      }
      case 'rock_rain': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: jitter(1150, 0.08),
          freqEnd: 340,
          q: 1.6,
          duration: 0.28,
          gain: 0.08,
          pan,
        });
        break;
      }
      case 'sandstorm':
      case 'sand_tornado':
      case 'sand_gust':
      case 'blizzard_gust': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: jitter(
            kind === 'blizzard_gust' ? 1280 : kind === 'sand_tornado' ? 760 : 900,
            0.1
          ),
          freqEnd: kind === 'blizzard_gust' ? 680 : kind === 'sand_gust' ? 540 : 420,
          q: kind === 'sand_tornado' || kind === 'blizzard_gust' ? 1.8 : 1.2,
          duration: 0.34,
          gain: 0.08,
          pan,
        });
        break;
      }
      case 'cannon_barrage': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(1800, 0.08),
          freqEnd: 380,
          q: 1.8,
          duration: 0.24,
          gain: 0.075,
          pan,
        });
        break;
      }
      case 'tidal_wave': {
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: 680,
          freqEnd: 240,
          duration: 0.36,
          gain: 0.09,
          pan,
        });
        break;
      }
      case 'whirlpool': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 540,
          freqEnd: 920,
          q: 1.5,
          duration: 0.32,
          gain: 0.08,
          pan,
        });
        break;
      }
      case 'abyss_geyser': {
        this.playThump({
          freqStart: jitter(105, 0.06),
          freqEnd: 48,
          duration: 0.24,
          gain: 0.11,
          pan,
        });
        break;
      }
      case 'ink_cloud':
      case 'toxic_spore_cloud':
      case 'eclipse_mist': {
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: kind === 'toxic_spore_cloud' ? 680 : kind === 'eclipse_mist' ? 540 : 480,
          freqEnd: 180,
          duration: 0.28,
          gain: 0.08,
          pan,
        });
        break;
      }
      case 'root_eruption':
      case 'shadow_rift': {
        this.playThump({
          freqStart: jitter(kind === 'shadow_rift' ? 140 : 110, 0.06),
          freqEnd: 46,
          duration: 0.22,
          gain: 0.11,
          pan,
        });
        break;
      }
      case 'tentacle_whip': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 320,
          freqEnd: 1100,
          q: 1.4,
          duration: 0.26,
          gain: 0.1,
          pan,
        });
        break;
      }
    }
  }

  playHazardImpact(x: number, kind: ArenaHazardKind): void {
    const minGap = kind === 'rock_rain' ? 110 : 180;
    if (!this.canPlay(`haz_imp_${kind}`, minGap)) return;
    const pan = this.panFromArenaX(x);

    switch (kind) {
      case 'lava_surge': {
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: jitter(780, 0.08),
          freqEnd: 150,
          duration: 0.34,
          gain: 0.16,
          pan,
        });
        this.playThump({
          freqStart: 135,
          freqEnd: 42,
          duration: 0.24,
          gain: 0.14,
          pan,
        });
        this.vibrate(14);
        break;
      }
      case 'meteor_strike': {
        this.playThump({
          freqStart: jitter(145, 0.06),
          freqEnd: 34,
          duration: 0.28,
          gain: 0.22,
          pan,
        });
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'lowpass',
          freqStart: 1150,
          freqEnd: 120,
          duration: 0.28,
          gain: 0.17,
          pan,
        });
        this.vibrate(22);
        break;
      }
      case 'frost_storm': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(2200, 0.08),
          freqEnd: 680,
          q: 1.4,
          duration: 0.34,
          gain: 0.12,
          pan,
        });
        this.playMetallicPartials({
          fundamental: jitter(1880, 0.07),
          ratios: [1, 1.71, 2.58],
          duration: 0.24,
          gain: 0.055,
          pan,
        });
        this.vibrate(12);
        break;
      }
      case 'arcane_lightning': {
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: jitter(3400, 0.08),
          freqEnd: 520,
          q: 1.5,
          duration: 0.2,
          gain: 0.18,
          pan,
        });
        this.playThump({
          freqStart: jitter(190, 0.06),
          freqEnd: 40,
          duration: 0.22,
          gain: 0.18,
          pan,
        });
        this.vibrate(20);
        break;
      }
      case 'boss_slam': {
        this.playThump({
          freqStart: jitter(125, 0.06),
          freqEnd: 32,
          duration: 0.34,
          gain: 0.24,
          pan,
        });
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: 900,
          freqEnd: 110,
          duration: 0.28,
          gain: 0.18,
          pan,
        });
        this.vibrate(24);
        break;
      }
      case 'rock_rain': {
        this.playThump({
          freqStart: jitter(140, 0.08),
          freqEnd: 38,
          duration: 0.24,
          gain: 0.18,
          pan,
        });
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: jitter(1100, 0.08),
          freqEnd: 140,
          duration: 0.22,
          gain: 0.14,
          pan,
        });
        this.vibrate(16);
        break;
      }
      case 'sandstorm':
      case 'sand_tornado':
      case 'sand_gust':
      case 'blizzard_gust': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: jitter(
            kind === 'blizzard_gust' ? 1700 : kind === 'sand_gust' ? 1450 : 1250,
            0.08
          ),
          freqEnd: kind === 'blizzard_gust' ? 520 : 380,
          q: kind === 'sand_tornado' || kind === 'blizzard_gust' ? 1.5 : 1.1,
          duration: 0.38,
          gain: kind === 'sandstorm' ? 0.11 : 0.135,
          pan,
        });
        this.vibrate(kind === 'sandstorm' ? 10 : 15);
        break;
      }
      case 'cannon_barrage': {
        this.playThump({
          freqStart: jitter(150, 0.06),
          freqEnd: 34,
          duration: 0.3,
          gain: 0.22,
          pan,
        });
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: 950,
          freqEnd: 110,
          duration: 0.28,
          gain: 0.17,
          pan,
        });
        this.vibrate(22);
        break;
      }
      case 'tidal_wave': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'lowpass',
          freqStart: 1400,
          freqEnd: 220,
          duration: 0.42,
          gain: 0.15,
          pan,
        });
        this.playThump({
          freqStart: 110,
          freqEnd: 44,
          duration: 0.24,
          gain: 0.13,
          pan,
        });
        this.vibrate(16);
        break;
      }
      case 'whirlpool': {
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: 880,
          freqEnd: 260,
          q: 1.3,
          duration: 0.42,
          gain: 0.14,
          pan,
        });
        this.vibrate(12);
        break;
      }
      case 'abyss_geyser': {
        this.playThump({
          freqStart: jitter(140, 0.06),
          freqEnd: 38,
          duration: 0.26,
          gain: 0.2,
          pan,
        });
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 1850,
          freqEnd: 420,
          q: 1.2,
          duration: 0.32,
          gain: 0.15,
          pan,
        });
        this.vibrate(18);
        break;
      }
      case 'ink_cloud':
      case 'toxic_spore_cloud':
      case 'eclipse_mist': {
        this.playNoiseBurst({
          noise: 'brown',
          filterType: 'lowpass',
          freqStart: kind === 'toxic_spore_cloud' ? 920 : kind === 'eclipse_mist' ? 780 : 720,
          freqEnd: 140,
          duration: 0.34,
          gain: 0.14,
          pan,
        });
        this.vibrate(kind === 'toxic_spore_cloud' ? 12 : 10);
        break;
      }
      case 'root_eruption':
      case 'shadow_rift': {
        this.playThump({
          freqStart: jitter(kind === 'shadow_rift' ? 150 : 120, 0.06),
          freqEnd: 38,
          duration: 0.28,
          gain: 0.2,
          pan,
        });
        this.playNoiseBurst({
          noise: 'pink',
          filterType: 'bandpass',
          freqStart: kind === 'shadow_rift' ? 1900 : 1250,
          freqEnd: 420,
          q: 1.5,
          duration: 0.18,
          gain: 0.12,
          pan,
        });
        this.vibrate(16);
        break;
      }
      case 'tentacle_whip': {
        this.playThump({
          freqStart: jitter(130, 0.06),
          freqEnd: 34,
          duration: 0.3,
          gain: 0.22,
          pan,
        });
        this.playNoiseBurst({
          noise: 'white',
          filterType: 'bandpass',
          freqStart: 2200,
          freqEnd: 480,
          q: 1.6,
          duration: 0.18,
          gain: 0.16,
          pan,
        });
        this.vibrate(22);
        break;
      }
    }
  }

  playTrophyDelta(positive: boolean): void {
    if (positive) this.vibrate(12);
    if (this.playSample(positive ? 'trophy_up' : 'trophy_down')) return;
    if (!this.canPlay('trophy_delta', 180)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (positive) {
      this.playMetallicPartials({
        fundamental: 587.33,
        ratios: [1, 1.25, 1.5],
        duration: 0.24,
        gain: 0.08,
      });
      this.vibrate(12);
    } else {
      this.playThump({
        freqStart: 185,
        freqEnd: 78,
        duration: 0.2,
        gain: 0.09,
      });
    }
  }

  playLeaguePromotion(): void {
    this.vibrate([16, 28, 24]);
    if (this.playSample('league_promotion')) return;
    if (!this.canPlay('league_promo', 600)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playMetallicPartials({
      fundamental: 523.25,
      ratios: [1, 1.25, 1.5, 2],
      duration: 0.55,
      gain: 0.11,
    });
    this.playNoiseBurst({
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 1400,
      freqEnd: 2800,
      q: 1.8,
      duration: 0.3,
      gain: 0.06,
    });
    this.vibrate([16, 28, 24]);
  }

  playShopPurchase(): void {
    this.vibrateSuccess();
    if (this.playSample('shop_purchase')) return;
    if (!this.canPlay('shop_purchase', 120)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(1800, 0.06),
      freqEnd: 780,
      q: 2.2,
      duration: 0.06,
      gain: 0.08,
    });
    this.playMetallicPartials({
      fundamental: jitter(880, 0.05),
      ratios: [1, 1.25, 1.5],
      duration: 0.24,
      gain: 0.095,
    });
    this.vibrateSuccess();
  }

  playWormTelegraph(x: number): void {
    if (!this.canPlay('worm_telegraph', 400)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      freqStart: jitter(92, 0.06),
      freqEnd: 34,
      duration: 0.45,
      gain: 0.16,
      pan,
    });
    this.playNoiseBurst({
      noise: 'brown',
      filterType: 'bandpass',
      freqStart: 220,
      freqEnd: 780,
      q: 1.4,
      duration: 0.48,
      gain: 0.14,
      pan,
    });
    this.vibrate(14);
  }

  playWormErupt(x: number): void {
    const pan = this.panFromArenaX(x);
    this.duck(0.35, 0.3, 0.55);
    this.vibrate(28);
    if (this.playSample('boss_roar', { pan }) && this.playSample('explosion', { pan, delay: 0.04 })) return;
    if (!this.canPlay('worm_erupt', 300)) return;
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(128, 0.06),
      freqEnd: 28,
      duration: 0.42,
      gain: 0.28,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 950,
      freqEnd: 95,
      duration: 0.46,
      gain: 0.24,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 1950,
      freqEnd: 460,
      q: 1.3,
      duration: 0.18,
      gain: 0.14,
      pan,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(210, 0.06),
      ratios: [1, 1.41, 2.15],
      duration: 0.32,
      gain: 0.085,
      pan,
      delay: 0.03,
    });
    this.vibrate(28);
  }

  playWormSubmerge(x: number): void {
    if (!this.canPlay('worm_submerge', 300)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      freqStart: jitter(108, 0.06),
      freqEnd: 32,
      duration: 0.3,
      gain: 0.17,
      pan,
    });
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'lowpass',
      freqStart: 1100,
      freqEnd: 160,
      duration: 0.36,
      gain: 0.15,
      pan,
    });
    this.vibrate(14);
  }

  playWormSegmentBreach(x: number): void {
    if (!this.canPlay('worm_segment', 240)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      freqStart: jitter(145, 0.07),
      freqEnd: 48,
      duration: 0.18,
      gain: 0.14,
      pan,
    });
    this.playNoiseBurst({
      noise: 'brown',
      filterType: 'bandpass',
      freqStart: jitter(680, 0.08),
      freqEnd: 240,
      q: 1.5,
      duration: 0.22,
      gain: 0.12,
      pan,
    });
  }

  playSkinEquip(): void {
    this.vibrate(10);
    if (this.playSample('skin_equip')) return;
    if (!this.canPlay('skin_equip', 100)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(620, 0.07),
      freqEnd: 1650,
      q: 1.4,
      duration: 0.14,
      gain: 0.075,
    });
    this.playMetallicPartials({
      fundamental: jitter(659.25, 0.05),
      ratios: [1, 1.5, 2.02],
      duration: 0.22,
      gain: 0.07,
    });
    this.vibrate(10);
  }

  playSkinUnlockCharge(rarity: SkinRarity): void {
    if (this.muted || !this.canPlay('skin_unlock_charge', 250)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (rarity === 'rare') {
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 420,
        freqEnd: 1450,
        q: 1.8,
        duration: 0.28,
        gain: 0.08,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 523.25,
        ratios: [1, 1.5],
        duration: 0.26,
        gain: 0.04,
      });
    } else if (rarity === 'epic') {
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 280,
        freqEnd: 1950,
        q: 1.5,
        duration: 0.42,
        gain: 0.11,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 64,
        freqEnd: 112,
        duration: 0.36,
        gain: 0.12,
      });
    } else if (rarity === 'legendary') {
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 240,
        freqEnd: 2400,
        q: 1.35,
        duration: 0.56,
        gain: 0.13,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 58,
        freqEnd: 132,
        duration: 0.52,
        gain: 0.15,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 392,
        ratios: [1, 1.5, 2],
        duration: 0.5,
        gain: 0.055,
      });
    } else {
      // mythic
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'brown',
        filterType: 'bandpass',
        freqStart: 190,
        freqEnd: 2200,
        q: 1.2,
        duration: 0.68,
        gain: 0.16,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 52,
        freqEnd: 120,
        duration: 0.64,
        gain: 0.18,
      });
      this.playMetallicPartials({
        busKind: 'hero',
        fundamental: 293.66,
        ratios: [1, 1.5, 2.02, 2.98],
        duration: 0.62,
        gain: 0.065,
      });
    }
  }

  playSkinUnlockReveal(rarity: SkinRarity): void {
    if (this.muted || !this.canPlay('skin_unlock_reveal', 250)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const scheduleNote = (
      delayMs: number,
      fundamental: number,
      ratios: number[],
      duration: number,
      gain: number
    ) => {
      const trigger = () => {
        if (this.muted) return;
        this.playMetallicPartials({
          busKind: 'hero',
          fundamental,
          ratios,
          duration,
          gain,
        });
      };
      if (delayMs <= 0) {
        trigger();
      } else if (typeof window !== 'undefined') {
        window.setTimeout(trigger, delayMs);
      }
    };

    if (rarity === 'rare') {
      this.duck(0.6, 0.15, 0.35);
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 650,
        freqEnd: 2100,
        q: 1.6,
        duration: 0.2,
        gain: 0.1,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 125,
        freqEnd: 52,
        duration: 0.18,
        gain: 0.15,
      });
      scheduleNote(0, 523.25, [1, 1.5, 2], 0.34, 0.065);
      scheduleNote(85, 659.25, [1, 1.5, 2], 0.36, 0.07);
      scheduleNote(170, 783.99, [1, 1.5, 2.02], 0.52, 0.085);
      this.vibrate(14);
    } else if (rarity === 'epic') {
      this.duck(0.5, 0.2, 0.45);
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 380,
        freqEnd: 2300,
        q: 1.3,
        duration: 0.26,
        gain: 0.13,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 140,
        freqEnd: 40,
        duration: 0.28,
        gain: 0.2,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'white',
        filterType: 'highpass',
        freqStart: 2400,
        duration: 0.18,
        gain: 0.065,
      });
      scheduleNote(0, 587.33, [1, 1.5, 2], 0.36, 0.07);
      scheduleNote(75, 739.99, [1, 1.5, 2], 0.38, 0.075);
      scheduleNote(155, 880, [1, 1.5, 2.01], 0.46, 0.08);
      scheduleNote(250, 1174.66, [1, 1.5, 2.02], 0.68, 0.095);
      this.vibrate([14, 30, 22]);
    } else if (rarity === 'legendary') {
      this.duck(0.4, 0.28, 0.58);
      this.playThump({
        busKind: 'hero',
        freqStart: 155,
        freqEnd: 32,
        duration: 0.48,
        gain: 0.26,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'white',
        filterType: 'highpass',
        freqStart: 2800,
        duration: 0.28,
        gain: 0.085,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 420,
        freqEnd: 2600,
        q: 1.2,
        duration: 0.32,
        gain: 0.13,
      });
      scheduleNote(0, 523.25, [1, 1.5, 2], 0.42, 0.075);
      scheduleNote(70, 783.99, [1, 1.5, 2], 0.44, 0.08);
      scheduleNote(145, 987.77, [1, 1.5, 2.01], 0.48, 0.082);
      scheduleNote(225, 1174.66, [1, 1.5, 2.01], 0.56, 0.09);
      scheduleNote(320, 1567.98, [1, 1.5, 2.02], 0.85, 0.105);
      this.vibrate([14, 35, 28, 30, 18]);
    } else {
      // mythic
      this.duck(0.34, 0.34, 0.68);
      this.playThump({
        busKind: 'hero',
        freqStart: 165,
        freqEnd: 28,
        duration: 0.62,
        gain: 0.3,
      });
      this.playThump({
        busKind: 'hero',
        freqStart: 92,
        freqEnd: 34,
        duration: 0.52,
        gain: 0.18,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'white',
        filterType: 'highpass',
        freqStart: 2600,
        duration: 0.34,
        gain: 0.095,
      });
      this.playNoiseBurst({
        busKind: 'hero',
        noise: 'pink',
        filterType: 'bandpass',
        freqStart: 320,
        freqEnd: 2900,
        q: 1.15,
        duration: 0.42,
        gain: 0.15,
      });
      scheduleNote(0, 587.33, [1, 1.5, 2, 2.5], 0.48, 0.08);
      scheduleNote(75, 880, [1, 1.5, 2, 2.5], 0.52, 0.085);
      scheduleNote(155, 1108.73, [1, 1.5, 2.01], 0.56, 0.09);
      scheduleNote(245, 1318.51, [1, 1.5, 2.01], 0.64, 0.095);
      scheduleNote(350, 1760, [1, 1.5, 2.02], 0.96, 0.115);
      this.vibrate([18, 40, 34, 35, 24]);
    }
  }

  playKrakenSever(x: number): void {
    if (!this.canPlay('kraken_sever', 260)) return;
    const pan = this.panFromArenaX(x);
    this.duck(0.42, 0.25, 0.45);
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(155, 0.06),
      freqEnd: 36,
      duration: 0.34,
      gain: 0.24,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 520,
      q: 1.5,
      duration: 0.22,
      gain: 0.16,
      pan,
    });
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(520, 0.06),
      ratios: [1, 1.42, 2.1],
      duration: 0.28,
      gain: 0.08,
      pan,
    });
    this.vibrate(24);
  }

  playLeviathanDive(x: number): void {
    if (!this.canPlay('leviathan_dive', 350)) return;
    const pan = this.panFromArenaX(x);
    this.playThump({
      freqStart: jitter(110, 0.06),
      freqEnd: 32,
      duration: 0.4,
      gain: 0.18,
      pan,
    });
    this.playNoiseBurst({
      noise: 'brown',
      filterType: 'lowpass',
      freqStart: 920,
      freqEnd: 140,
      duration: 0.42,
      gain: 0.16,
      pan,
    });
    this.vibrate(14);
  }

  playLeviathanSurge(x: number): void {
    if (!this.canPlay('leviathan_surge', 350)) return;
    const pan = this.panFromArenaX(x);
    this.duck(0.35, 0.3, 0.55);
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(135, 0.06),
      freqEnd: 28,
      duration: 0.44,
      gain: 0.28,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'pink',
      filterType: 'lowpass',
      freqStart: 1650,
      freqEnd: 160,
      duration: 0.48,
      gain: 0.22,
      pan,
    });
    this.vibrate(28);
  }

  playLeviathanStagger(x: number): void {
    if (!this.canPlay('leviathan_stagger', 300)) return;
    const pan = this.panFromArenaX(x);
    this.duck(0.32, 0.35, 0.6);
    this.playMetallicPartials({
      busKind: 'hero',
      fundamental: jitter(1480, 0.06),
      ratios: [1, 1.42, 1.98, 2.75],
      duration: 0.38,
      gain: 0.14,
      pan,
    });
    this.playThump({
      busKind: 'hero',
      freqStart: jitter(175, 0.06),
      freqEnd: 34,
      duration: 0.46,
      gain: 0.26,
      pan,
    });
    this.playNoiseBurst({
      busKind: 'hero',
      noise: 'white',
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 380,
      q: 1.5,
      duration: 0.32,
      gain: 0.18,
      pan,
    });
    this.vibrate([24, 30, 42]);
  }

  playLeviathanTailWhip(x: number): void {
    if (!this.canPlay('leviathan_tail_whip', 260)) return;
    const pan = this.panFromArenaX(x);
    this.playNoiseBurst({
      noise: 'pink',
      filterType: 'bandpass',
      freqStart: jitter(1250, 0.08),
      freqEnd: 210,
      q: 1.3,
      duration: 0.26,
      gain: 0.18,
      pan,
    });
    this.playThump({
      freqStart: jitter(145, 0.07),
      freqEnd: 42,
      duration: 0.22,
      gain: 0.19,
      pan,
    });
    this.vibrate(20);
  }
}

export const audioEngine = new SlopAudioEngine();
