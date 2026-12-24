export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  extension: string;
}

export class LoopVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private activeStream: MediaStream | null = null;
  private mimeType = 'video/webm';
  private resolveStop: ((result: RecordingResult) => void) | null = null;
  private rejectStop: ((err: Error) => void) | null = null;

  public static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function'
    );
  }

  private static pickMimeType(includeAudio: boolean): string {
    const candidates = includeAudio
      ? [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ]
      : [
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ];

    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  public start(canvas: HTMLCanvasElement, audioStream: MediaStream | null): void {
    if (!LoopVideoRecorder.isSupported()) {
      throw new Error('Dein Browser unterstützt die direkte 16:9-Videoaufnahme leider nicht.');
    }

    if (this.recorder && this.recorder.state !== 'inactive') {
      throw new Error('Es läuft bereits eine Aufnahme.');
    }

    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let hasAudio = false;

    if (audioStream) {
      const audioTracks = audioStream.getAudioTracks();
      if (audioTracks.length > 0) {
        tracks.push(audioTracks[0]);
        hasAudio = true;
      }
    }

    const combinedStream = new MediaStream(tracks);
    this.activeStream = combinedStream;
    this.chunks = [];

    const selectedMime = LoopVideoRecorder.pickMimeType(hasAudio);
    this.mimeType = selectedMime || 'video/webm';

    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 8_000_000,
    };
    if (selectedMime) {
      options.mimeType = selectedMime;
    }

    const recorder = new MediaRecorder(combinedStream, options);
    this.recorder = recorder;

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      const err = new Error('Während der Videoaufnahme ist ein Fehler aufgetreten.');
      this.cleanupTracks();
      if (this.rejectStop) {
        this.rejectStop(err);
        this.resolveStop = null;
        this.rejectStop = null;
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(this.chunks, { type: this.mimeType });
      this.cleanupTracks();
      if (this.resolveStop) {
        this.resolveStop({
          blob,
          mimeType: this.mimeType,
          extension: 'webm',
        });
        this.resolveStop = null;
        this.rejectStop = null;
      }
    };

    recorder.start(250);
  }

  public stop(): Promise<RecordingResult> {
    return new Promise((resolve, reject) => {
      if (!this.recorder || this.recorder.state === 'inactive') {
        reject(new Error('Keine aktive Aufnahme vorhanden.'));
        return;
      }
      this.resolveStop = resolve;
      this.rejectStop = reject;
      this.recorder.stop();
    });
  }

  public cancel(): void {
    this.resolveStop = null;
    this.rejectStop = null;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    this.cleanupTracks();
    this.chunks = [];
  }

  private cleanupTracks(): void {
    if (this.activeStream) {
      for (const track of this.activeStream.getVideoTracks()) {
        track.stop();
      }
      this.activeStream = null;
    }
    this.recorder = null;
  }

  public static triggerDownload(
    result: RecordingResult,
    mode: 'loop' | 'free',
    orientation: 'landscape' | 'portrait'
  ): void {
    const url = URL.createObjectURL(result.blob);
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const ratioTag = orientation === 'portrait' ? '9x16' : '16x9';
    const suffix = mode === 'loop' ? `${ratioTag}-endlosschleife` : `${ratioTag}-aufnahme`;
    const filename = `innere-wirklichkeit-${suffix}-${stamp}.${result.extension}`;

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}
