import { BACKGROUND_MUSIC_URL } from '../types';

export interface EnableAudioOptions {
  fadeDurationSec?: number;
  playbackActive?: boolean;
}

const TARGET_GAIN = 0.82;
const SILENT_GAIN = 0.0001;
const OVERLAP_SECONDS = 10.0;
const LOOKAHEAD_SECONDS = 15.0;
const SCHEDULER_INTERVAL_MS = 1000;

/**
 * Plays the background MP3 track through a sample-accurate Web Audio buffer scheduler:
 * - Seamless 10-second pure overlap between the end of one pass and the start of the next
 * - Exact sample-level pause & resume (including mid-overlap) via AudioContext suspend/resume
 * - Click-free fade-in / fade-out transitions and transparent peak protection
 * - Calm, smoothed frequency-envelope energy for subtle portal light breathing
 * - Direct MediaStream audio output for 16:9 / 9:16 WebM video recordings
 */
export class BackgroundMusicPlayer {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;

  private audioBuffer: AudioBuffer | null = null;
  private loadPromise: Promise<AudioBuffer | null> | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();

  private enabled = false;
  private playbackActive = true;
  private initialized = false;
  private disposed = false;
  private hasStartedPlayback = false;
  private nextStartTime = 0;

  private smoothedEnergy = 0;
  private suspendTimerId: number | null = null;
  private schedulerTimerId: number | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getCurrentEnergy(): number {
    return this.smoothedEnergy;
  }

  public getAudioStream(): MediaStream | null {
    if (!this.enabled || !this.mediaDest) return null;
    return this.mediaDest.stream;
  }

  private clearSuspendTimer(): void {
    if (this.suspendTimerId !== null) {
      window.clearTimeout(this.suspendTimerId);
      this.suspendTimerId = null;
    }
  }

  private stopScheduler(): void {
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
  }

  private startScheduler(): void {
    this.stopScheduler();
    this.scheduleAhead();
    this.schedulerTimerId = window.setInterval(() => {
      this.scheduleAhead();
    }, SCHEDULER_INTERVAL_MS);
  }

  private ensureInitialized(): boolean {
    if (this.disposed) return false;
    if (this.initialized && this.ctx && this.mixBus && this.masterGain) {
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();

    const mixBus = ctx.createGain();
    mixBus.gain.value = 1.0;

    // Transparent safety limiter prevents digital clipping during pure overlap peaks
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 3.0;
    limiter.ratio.value = 12.0;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;

    const masterGain = ctx.createGain();
    masterGain.gain.value = SILENT_GAIN;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.86;

    const mediaDest = ctx.createMediaStreamDestination();

    // Route: BufferSources -> MixBus -> Limiter -> MasterGain -> Speakers + Analyser + Recorder
    mixBus.connect(limiter);
    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);
    masterGain.connect(analyser);
    masterGain.connect(mediaDest);

    this.ctx = ctx;
    this.mixBus = mixBus;
    this.limiter = limiter;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.mediaDest = mediaDest;
    this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.initialized = true;
    return true;
  }

  private async ensureBufferLoaded(): Promise<AudioBuffer | null> {
    if (this.audioBuffer) return this.audioBuffer;
    if (!this.ctx || this.disposed) return null;

    if (!this.loadPromise) {
      const ctx = this.ctx;
      this.loadPromise = (async () => {
        try {
          const response = await fetch(BACKGROUND_MUSIC_URL);
          if (!response.ok) return null;
          const arrayBuffer = await response.arrayBuffer();
          if (this.disposed || this.ctx !== ctx) return null;
          const decoded = await ctx.decodeAudioData(arrayBuffer);
          if (this.disposed || this.ctx !== ctx) return null;
          this.audioBuffer = decoded;
          return decoded;
        } catch {
          return null;
        } finally {
          if (!this.audioBuffer) {
            this.loadPromise = null;
          }
        }
      })();
    }

    return this.loadPromise;
  }

  private scheduleAhead(): void {
    if (
      this.disposed ||
      !this.enabled ||
      !this.playbackActive ||
      !this.ctx ||
      !this.mixBus ||
      !this.audioBuffer ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const duration = this.audioBuffer.duration;
    if (!Number.isFinite(duration) || duration <= 0.1) return;

    const overlap = Math.min(OVERLAP_SECONDS, duration * 0.45);
    const stride = Math.max(0.5, duration - overlap);
    const now = this.ctx.currentTime;

    if (!this.hasStartedPlayback) {
      this.nextStartTime = now + 0.04;
      this.hasStartedPlayback = true;
    } else if (this.nextStartTime < now) {
      // Recover cleanly if system clock jumped after OS sleep
      this.nextStartTime = now + 0.04;
    }

    while (this.nextStartTime <= now + LOOKAHEAD_SECONDS) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.audioBuffer;
      source.connect(this.mixBus);

      this.activeSources.add(source);
      source.onended = () => {
        this.activeSources.delete(source);
        try {
          source.disconnect();
        } catch {
          // Ignore disconnect errors on cleanup
        }
      };

      source.start(this.nextStartTime);
      this.nextStartTime += stride;
    }
  }

  private rampGainTo(target: number, durationSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const gainParam = this.masterGain.gain;
    const safeDuration = Math.max(0.05, durationSec);
    // Exponential time constant reaches ~95% in 3 * tau
    const timeConstant = safeDuration / 3.0;
    gainParam.cancelScheduledValues(now);
    gainParam.setValueAtTime(Math.max(SILENT_GAIN, gainParam.value), now);
    gainParam.setTargetAtTime(Math.max(SILENT_GAIN, target), now, timeConstant);
  }

  private scheduleGentleSuspend(fadeDurationSec: number): void {
    this.clearSuspendTimer();
    this.stopScheduler();
    this.rampGainTo(SILENT_GAIN, fadeDurationSec);

    const delayMs = Math.round(fadeDurationSec * 1000) + 60;
    this.suspendTimerId = window.setTimeout(() => {
      this.suspendTimerId = null;
      if ((!this.enabled || !this.playbackActive) && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, delayMs);
  }

  private async resumeAndPlay(fadeDurationSec: number): Promise<boolean> {
    if (!this.ctx || !this.masterGain || this.disposed) return false;

    this.clearSuspendTimer();

    try {
      // Unlock/resume AudioContext immediately within user gesture before async fetch/decode
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      const buffer = await this.ensureBufferLoaded();
      if (!buffer || this.disposed) return false;

      if (!this.enabled || !this.playbackActive) {
        this.rampGainTo(SILENT_GAIN, 0.08);
        if (this.ctx.state === 'running') {
          await this.ctx.suspend();
        }
        return this.enabled;
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      this.startScheduler();
      this.rampGainTo(TARGET_GAIN, fadeDurationSec);
      return true;
    } catch {
      return false;
    }
  }

  public async setEnabled(enable: boolean, options?: EnableAudioOptions): Promise<boolean> {
    if (typeof options?.playbackActive === 'boolean') {
      this.playbackActive = options.playbackActive;
    }

    if (enable) {
      if (!this.ensureInitialized() || !this.ctx || !this.masterGain) {
        return false;
      }

      this.enabled = true;

      if (this.playbackActive) {
        const ok = await this.resumeAndPlay(options?.fadeDurationSec ?? 0.9);
        if (!ok && !this.disposed) {
          this.enabled = false;
          return false;
        }
        return this.enabled;
      } else {
        // Remain enabled in paused state; preload buffer and keep AudioContext frozen
        this.clearSuspendTimer();
        this.stopScheduler();
        this.rampGainTo(SILENT_GAIN, 0.08);
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
        void this.ensureBufferLoaded();
        return true;
      }
    } else {
      this.enabled = false;
      if (this.initialized) {
        this.scheduleGentleSuspend(options?.fadeDurationSec ?? 0.35);
      }
      return false;
    }
  }

  public setPlaybackActive(active: boolean): void {
    if (this.playbackActive === active) return;
    this.playbackActive = active;

    if (!this.enabled || !this.initialized || !this.ctx) {
      return;
    }

    if (active) {
      void this.resumeAndPlay(0.5);
    } else {
      this.scheduleGentleSuspend(0.35);
    }
  }

  /**
   * Computes a calm, heavily smoothed 0..1 musical breath pulse from the warm low-to-mid
   * spectrum so the portal rim and inner glow breathe organically with the track.
   */
  public sampleEnergy(dtSec: number): number {
    const dt = Math.min(0.1, Math.max(0.001, dtSec));
    let targetEnergy = 0;

    if (
      this.enabled &&
      this.playbackActive &&
      this.analyser &&
      this.freqBins &&
      this.ctx &&
      this.ctx.state === 'running' &&
      this.activeSources.size > 0
    ) {
      this.analyser.getByteFrequencyData(this.freqBins);

      // Focus on warm sub-bass, resonant pads, and whispered vocal body (bins 1..26)
      const startBin = 1;
      const endBin = Math.min(26, this.freqBins.length - 1);
      let weightedSum = 0;
      let weightTotal = 0;

      for (let i = startBin; i <= endBin; i++) {
        // Slightly favor warm low-mids over high shimmer
        const weight = i <= 8 ? 1.35 : 0.85;
        weightedSum += (this.freqBins[i] / 255) * weight;
        weightTotal += weight;
      }

      const avg = weightTotal > 0 ? weightedSum / weightTotal : 0;
      // Soft noise-floor suppression and meditative gentle dynamic curve
      const normalized = Math.max(0, Math.min(1, (avg - 0.08) / 0.52));
      targetEnergy = Math.pow(normalized, 1.15);
    }

    // Asymmetric smoothing: gentle bloom on swells, slower contemplative decay
    const rate = targetEnergy > this.smoothedEnergy ? 3.2 : 1.7;
    const alpha = 1 - Math.exp(-rate * dt);
    this.smoothedEnergy += (targetEnergy - this.smoothedEnergy) * alpha;

    if (this.smoothedEnergy < 0.001 && targetEnergy === 0) {
      this.smoothedEnergy = 0;
    }

    return this.smoothedEnergy;
  }

  public dispose(): void {
    this.disposed = true;
    this.clearSuspendTimer();
    this.stopScheduler();
    this.enabled = false;
    this.smoothedEnergy = 0;

    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeSources.clear();

    for (const node of [this.mixBus, this.limiter, this.masterGain, this.analyser]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      }
    }

    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }

    this.ctx = null;
    this.mixBus = null;
    this.limiter = null;
    this.masterGain = null;
    this.analyser = null;
    this.mediaDest = null;
    this.freqBins = null;
    this.audioBuffer = null;
    this.loadPromise = null;
    this.hasStartedPlayback = false;
    this.initialized = false;
  }
}
