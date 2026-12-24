import { BACKGROUND_MUSIC_URL } from '../types';

export interface EnableAudioOptions {
  fadeDurationSec?: number;
  playbackActive?: boolean;
}

const TARGET_GAIN = 0.82;
const SILENT_GAIN = 0.0001;

/**
 * Streams the background MP3 track through a Web Audio graph so we get:
 * - Click-free fade-in / fade-out transitions
 * - Synchronized pause/resume with the visual animation
 * - Calm, smoothed frequency-envelope energy for subtle portal light breathing
 * - Direct MediaStream audio output for 16:9 / 9:16 WebM video recordings
 */
export class BackgroundMusicPlayer {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;

  private enabled = false;
  private playbackActive = true;
  private initialized = false;
  private smoothedEnergy = 0;
  private pauseTimerId: number | null = null;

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

  private clearPauseTimer(): void {
    if (this.pauseTimerId !== null) {
      window.clearTimeout(this.pauseTimerId);
      this.pauseTimerId = null;
    }
  }

  private ensureInitialized(): boolean {
    if (this.initialized && this.ctx && this.audioEl && this.masterGain) {
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const audioEl = new Audio(BACKGROUND_MUSIC_URL);
    audioEl.loop = true;
    audioEl.preload = 'auto';
    audioEl.crossOrigin = 'anonymous';
    // Keep playback inline on iOS Safari
    audioEl.setAttribute('playsinline', 'true');

    const ctx = new AudioCtx();
    const sourceNode = ctx.createMediaElementSource(audioEl);

    const masterGain = ctx.createGain();
    masterGain.gain.value = SILENT_GAIN;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.86;

    const mediaDest = ctx.createMediaStreamDestination();

    // Route: AudioElement -> MasterGain -> Speakers + Analyser + Video Recorder Stream
    sourceNode.connect(masterGain);
    masterGain.connect(ctx.destination);
    masterGain.connect(analyser);
    masterGain.connect(mediaDest);

    this.audioEl = audioEl;
    this.ctx = ctx;
    this.sourceNode = sourceNode;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.mediaDest = mediaDest;
    this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.initialized = true;
    return true;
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

  private scheduleGentlePause(fadeDurationSec: number): void {
    this.clearPauseTimer();
    this.rampGainTo(SILENT_GAIN, fadeDurationSec);
    const delayMs = Math.round(fadeDurationSec * 1000) + 60;
    this.pauseTimerId = window.setTimeout(() => {
      this.pauseTimerId = null;
      if ((!this.enabled || !this.playbackActive) && this.audioEl && !this.audioEl.paused) {
        this.audioEl.pause();
      }
    }, delayMs);
  }

  public async setEnabled(enable: boolean, options?: EnableAudioOptions): Promise<boolean> {
    if (typeof options?.playbackActive === 'boolean') {
      this.playbackActive = options.playbackActive;
    }

    if (enable) {
      if (!this.ensureInitialized() || !this.ctx || !this.audioEl || !this.masterGain) {
        return false;
      }

      this.clearPauseTimer();

      try {
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume();
        }
        this.enabled = true;

        if (this.playbackActive) {
          await this.audioEl.play();
          this.rampGainTo(TARGET_GAIN, options?.fadeDurationSec ?? 0.9);
        } else {
          // Remain enabled in paused state; will fade in seamlessly when playback resumes
          this.rampGainTo(SILENT_GAIN, 0.12);
          if (!this.audioEl.paused) {
            this.audioEl.pause();
          }
        }
        return true;
      } catch {
        this.enabled = false;
        return false;
      }
    } else {
      this.enabled = false;
      if (this.initialized) {
        this.scheduleGentlePause(options?.fadeDurationSec ?? 0.35);
      }
      return false;
    }
  }

  public setPlaybackActive(active: boolean): void {
    if (this.playbackActive === active) return;
    this.playbackActive = active;

    if (!this.enabled || !this.initialized || !this.ctx || !this.audioEl) {
      return;
    }

    if (active) {
      this.clearPauseTimer();
      const resumePlayback = async () => {
        if (!this.ctx || !this.audioEl || !this.enabled || !this.playbackActive) return;
        try {
          if (this.ctx.state === 'suspended') {
            await this.ctx.resume();
          }
          await this.audioEl.play();
          this.rampGainTo(TARGET_GAIN, 0.55);
        } catch {
          // Ignore transient resume block; user can tap Musik button anytime
        }
      };
      void resumePlayback();
    } else {
      this.scheduleGentlePause(0.38);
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
      this.audioEl &&
      !this.audioEl.paused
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
    this.clearPauseTimer();
    this.enabled = false;
    this.smoothedEnergy = 0;

    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // Ignore cleanup errors
      }
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
    }

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
    }

    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
    }

    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }

    this.audioEl = null;
    this.ctx = null;
    this.sourceNode = null;
    this.masterGain = null;
    this.analyser = null;
    this.mediaDest = null;
    this.freqBins = null;
    this.initialized = false;
  }
}
