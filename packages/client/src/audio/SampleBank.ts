import {
  SOUND_MANIFEST,
  type PreloadGroup,
  type SoundDef,
  type SoundId,
} from './soundManifest';

export interface PlaySampleOptions {
  pan?: number;
  gainScale?: number;
  playbackRate?: number;
  delay?: number;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class SampleBank {
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private failed = new Set<string>();
  private lastIndex = new Map<SoundId, number>();
  private lastPlayedAt = new Map<SoundId, number>();
  private activeVoices = new Map<SoundId, number>();
  private loadedGroups = new Set<PreloadGroup>();

  preloadGroup(ctx: AudioContext, group: PreloadGroup): void {
    if (this.loadedGroups.has(group)) return;
    this.loadedGroups.add(group);
    const urls = new Set<string>();
    for (const def of Object.values(SOUND_MANIFEST) as SoundDef[]) {
      if (def.group === group) {
        for (const u of def.urls) {
          urls.add(u);
        }
      }
    }
    for (const url of urls) {
      void this.loadUrl(ctx, url);
    }
  }

  async loadUrl(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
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

  private pickBuffer(ctx: AudioContext, id: SoundId, def: SoundDef): AudioBuffer | null {
    const urls = def.urls;
    if (urls.length === 0) return null;

    // Collect ready buffers; trigger lazy load for missing ones
    const ready: { idx: number; buf: AudioBuffer }[] = [];
    for (let i = 0; i < urls.length; i++) {
      const u = urls[i]!;
      const b = this.buffers.get(u);
      if (b) {
        ready.push({ idx: i, buf: b });
      } else {
        void this.loadUrl(ctx, u);
      }
    }
    if (ready.length === 0) return null;

    let chosen = ready[0]!;
    if (ready.length > 1) {
      const prev = this.lastIndex.get(id);
      const candidates =
        prev !== undefined ? ready.filter((c) => c.idx !== prev) : ready;
      const pool = candidates.length > 0 ? candidates : ready;
      chosen = pool[Math.floor(Math.random() * pool.length)]!;
    }
    this.lastIndex.set(id, chosen.idx);
    return chosen.buf;
  }

  /**
   * Plays a sample if loaded and within voice budget.
   * Returns `true` if a real sample was started (or intentionally throttled),
   * `false` if the sample is not loaded yet so the caller can run its synth fallback.
   */
  play(
    ctx: AudioContext,
    dest: AudioNode,
    id: SoundId,
    opts: PlaySampleOptions = {}
  ): boolean {
    const def: SoundDef = SOUND_MANIFEST[id];
    if (!def) return false;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minGap = def.minGapMs ?? 40;
    const prevMs = this.lastPlayedAt.get(id) ?? -Infinity;
    if (nowMs - prevMs < minGap) {
      return true;
    }

    const maxPoly = def.maxPolyphony ?? 4;
    const currentPoly = this.activeVoices.get(id) ?? 0;
    if (currentPoly >= maxPoly) {
      return true;
    }

    const buf = this.pickBuffer(ctx, id, def);
    if (!buf) {
      return false;
    }

    this.lastPlayedAt.set(id, nowMs);

    try {
      const t0 = ctx.currentTime + Math.max(0, opts.delay ?? 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const pitchJit = def.pitchJitter ?? 0;
      const rateRand = pitchJit > 0 ? 1 + (Math.random() * 2 - 1) * pitchJit : 1;
      src.playbackRate.value = clamp((opts.playbackRate ?? 1) * rateRand, 0.5, 2.0);

      const volJitDb = def.volumeJitterDb ?? 0;
      const jitterDb = volJitDb > 0 ? (Math.random() * 2 - 1) * volJitDb : 0;
      const linearGain =
        dbToLinear((def.gainDb ?? 0) + jitterDb) * clamp(opts.gainScale ?? 1, 0.05, 2.0);

      const gain = ctx.createGain();
      gain.gain.value = linearGain;

      src.connect(gain);
      const pan = opts.pan ?? 0;
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = clamp(pan, -0.75, 0.75);
        gain.connect(panner);
        panner.connect(dest);
      } else {
        gain.connect(dest);
      }

      this.activeVoices.set(id, currentPoly + 1);
      src.onended = () => {
        const left = (this.activeVoices.get(id) ?? 1) - 1;
        if (left <= 0) {
          this.activeVoices.delete(id);
        } else {
          this.activeVoices.set(id, left);
        }
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      };

      src.start(t0);
      return true;
    } catch {
      return false;
    }
  }
}
