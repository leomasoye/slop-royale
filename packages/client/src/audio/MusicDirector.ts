import {
  AMBIENCE_URLS,
  MUSIC_TRACK_URLS,
  type AmbienceId,
  type MusicTrackId,
} from './soundManifest';

interface ActiveLoop {
  id: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export class MusicDirector {
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private failed = new Set<string>();

  private activeMusic: ActiveLoop | null = null;
  private activeAmbience: ActiveLoop | null = null;

  private desiredMusic: MusicTrackId | null = null;
  private desiredAmbience: AmbienceId | null = null;
  private desiredAmbienceLevel = 0;

  private musicRequestId = 0;
  private ambienceRequestId = 0;

  private async loadBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    if (this.failed.has(url)) return null;
    const inflight = this.loading.get(url);
    if (inflight) return inflight;

    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((buf) => {
        this.buffers.set(url, buf);
        this.loading.delete(url);
        return buf;
      })
      .catch(() => {
        this.failed.add(url);
        this.loading.delete(url);
        return null;
      });

    this.loading.set(url, promise);
    return promise;
  }

  private fadeOutAndStop(ctx: AudioContext, loop: ActiveLoop, fadeSec: number): void {
    try {
      const now = ctx.currentTime;
      loop.gain.gain.cancelScheduledValues(now);
      loop.gain.gain.setValueAtTime(Math.max(0.0001, loop.gain.gain.value), now);
      loop.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      loop.src.stop(now + fadeSec + 0.05);
    } catch {
      // Ignore already-stopped nodes
    }
  }

  setMusic(
    ctx: AudioContext | null,
    bus: GainNode | null,
    trackId: MusicTrackId | null,
    options?: { fadeSec?: number; enabled?: boolean }
  ): void {
    const fadeSec = options?.fadeSec ?? 0.9;
    const enabled = options?.enabled ?? true;
    this.desiredMusic = trackId;

    if (!ctx || !bus || !enabled || ctx.state !== 'running' || trackId === null) {
      if (ctx && this.activeMusic) {
        this.fadeOutAndStop(ctx, this.activeMusic, Math.min(0.45, fadeSec));
        this.activeMusic = null;
      }
      return;
    }

    if (this.activeMusic?.id === trackId) {
      return;
    }

    const reqId = ++this.musicRequestId;
    const url = MUSIC_TRACK_URLS[trackId];

    void this.loadBuffer(ctx, url).then((buf) => {
      if (!buf) return;
      if (reqId !== this.musicRequestId) return;
      if (this.desiredMusic !== trackId) return;
      if (ctx.state !== 'running') return;
      if (this.activeMusic?.id === trackId) return;

      const prev = this.activeMusic;
      if (prev) {
        this.fadeOutAndStop(ctx, prev, fadeSec);
      }

      try {
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.85, now + fadeSec);

        src.connect(gain);
        gain.connect(bus);
        src.start(now);

        this.activeMusic = { id: trackId, src, gain };
      } catch {
        this.activeMusic = null;
      }
    });
  }

  setAmbience(
    ctx: AudioContext | null,
    bus: GainNode | null,
    ambienceId: AmbienceId | null,
    options?: { level?: number; fadeSec?: number; enabled?: boolean }
  ): void {
    const fadeSec = options?.fadeSec ?? 0.8;
    const enabled = options?.enabled ?? true;
    const level = options?.level ?? 0.35;
    this.desiredAmbience = ambienceId;
    this.desiredAmbienceLevel = level;

    if (!ctx || !bus || !enabled || ctx.state !== 'running' || ambienceId === null) {
      if (ctx && this.activeAmbience) {
        this.fadeOutAndStop(ctx, this.activeAmbience, 0.35);
        this.activeAmbience = null;
      }
      return;
    }

    if (this.activeAmbience?.id === ambienceId) {
      const now = ctx.currentTime;
      this.activeAmbience.gain.gain.cancelScheduledValues(now);
      this.activeAmbience.gain.gain.setTargetAtTime(level, now, 0.25);
      return;
    }

    const reqId = ++this.ambienceRequestId;
    const url = AMBIENCE_URLS[ambienceId];

    void this.loadBuffer(ctx, url).then((buf) => {
      if (!buf) return;
      if (reqId !== this.ambienceRequestId) return;
      if (this.desiredAmbience !== ambienceId) return;
      if (ctx.state !== 'running') return;

      const prev = this.activeAmbience;
      if (prev) {
        this.fadeOutAndStop(ctx, prev, fadeSec);
      }

      try {
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(this.desiredAmbienceLevel, now + fadeSec);

        src.connect(gain);
        gain.connect(bus);
        src.start(now);

        this.activeAmbience = { id: ambienceId, src, gain };
      } catch {
        this.activeAmbience = null;
      }
    });
  }

  preloadTrack(ctx: AudioContext, trackId: MusicTrackId): void {
    void this.loadBuffer(ctx, MUSIC_TRACK_URLS[trackId]);
  }

  syncOnResume(
    ctx: AudioContext | null,
    musicBus: GainNode | null,
    ambienceBus: GainNode | null,
    musicEnabled: boolean,
    ambienceEnabled: boolean
  ): void {
    if (this.desiredMusic) {
      this.setMusic(ctx, musicBus, this.desiredMusic, {
        fadeSec: 0.5,
        enabled: musicEnabled,
      });
    }
    if (this.desiredAmbience) {
      this.setAmbience(ctx, ambienceBus, this.desiredAmbience, {
        level: this.desiredAmbienceLevel,
        fadeSec: 0.5,
        enabled: ambienceEnabled,
      });
    }
  }

  stopAll(ctx: AudioContext | null): void {
    this.musicRequestId++;
    this.ambienceRequestId++;
    if (ctx && this.activeMusic) {
      this.fadeOutAndStop(ctx, this.activeMusic, 0.2);
    }
    if (ctx && this.activeAmbience) {
      this.fadeOutAndStop(ctx, this.activeAmbience, 0.2);
    }
    this.activeMusic = null;
    this.activeAmbience = null;
  }
}
