import { useCallback, useEffect, useRef, useState } from 'react';
import { BackgroundMusicPlayer } from './audio/BackgroundMusicPlayer';
import {
  GalleryControls,
  type ActivePopover,
  type TapRipple,
} from './components/GalleryControls';
import { ConsciousnessRenderer } from './engine/ConsciousnessRenderer';
import { ParallaxController } from './engine/ParallaxController';
import {
  RotationInteractionController,
  type RotationInteractionState,
} from './engine/RotationInteractionController';
import { LoopVideoRecorder } from './recording/LoopVideoRecorder';
import {
  DEFAULT_ANIMATION_PARAMS,
  loadSavedParams,
  saveParams,
  type AnimationParams,
  type RecordingMode,
  type RecordingStatus,
  type ResolvedOrientation,
  type TiltSensorStatus,
} from './types';

const HUD_IDLE_MS = 3000;
const PRE_MUSIC_SPEED_FACTOR = 0.1;
const ACTIVE_FRAME_INTERVAL_MS = 1000 / 30; // 30 fps silky meditative display & recording
const IDLE_DRIFT_FRAME_INTERVAL_MS = 1000 / 20; // 20 fps during 10% pre-music drift
const UI_SYNC_INTERVAL_MS = 250; // Sync React HUD at most 4x/sec, and only while HUD/recording is visible
const ZERO_ROTATION: RotationInteractionState = { angle: 0, spinRate: 0 };

interface ViewportMetrics {
  orientation: ResolvedOrientation;
  compact: boolean;
}

function detectViewportMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return { orientation: 'landscape', compact: false };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    orientation: h > w ? 'portrait' : 'landscape',
    compact: Math.max(w, h) < 1000,
  };
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ConsciousnessRenderer | null>(null);
  const audioRef = useRef<BackgroundMusicPlayer | null>(null);
  const recorderRef = useRef<LoopVideoRecorder | null>(null);
  const parallaxRef = useRef<ParallaxController | null>(null);
  const rotationRef = useRef<RotationInteractionController | null>(null);
  const rippleIdRef = useRef<number>(1);
  const lastTouchTimeRef = useRef<number>(0);
  const hasExplicitAudioPrefRef = useRef<boolean>(false);
  const autoStartInFlightRef = useRef<boolean>(false);
  const hasMusicStartedOnceRef = useRef<boolean>(false);
  const speedFactorRef = useRef<number>(PRE_MUSIC_SPEED_FACTOR);

  // High-frequency animation clock refs
  const phaseRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(true);
  const paramsRef = useRef<AnimationParams>(loadSavedParams());
  const reducedMotionRef = useRef<boolean>(false);
  const needsRenderRef = useRef<boolean>(true);

  // Recording sync refs
  const recordingStatusRef = useRef<RecordingStatus>('idle');
  const recordingModeRef = useRef<RecordingMode>('loop');
  const recordingOrientationRef = useRef<ResolvedOrientation>('landscape');
  const recordingStartTimeRef = useRef<number>(0);
  const recordingAccumPhaseRef = useRef<number>(0);

  // HUD auto-hide refs
  const hideTimerRef = useRef<number | null>(null);
  const hoveringControlsRef = useRef<boolean>(false);
  const hudVisibleRef = useRef<boolean>(false);
  const lastSyncedPhaseRef = useRef<number>(-1);
  const noticeTimerRef = useRef<number | null>(null);

  // React UI state
  const [params, setParams] = useState<AnimationParams>(() => paramsRef.current);
  const [viewportMetrics, setViewportMetrics] = useState<ViewportMetrics>(() =>
    detectViewportMetrics()
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [uiPhase, setUiPhase] = useState<number>(0);
  const [isAudioEnabled, setIsAudioEnabled] = useState<boolean>(false);
  const [hasMusicStartedOnce, setHasMusicStartedOnce] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hudVisible, setHudVisible] = useState<boolean>(false);
  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>('idle');
  const [recordingMode, setRecordingMode] = useState<RecordingMode>('loop');
  const [recordingElapsedSec, setRecordingElapsedSec] = useState<number>(0);
  const [recordingProgress, setRecordingProgress] = useState<number>(0);
  const [tiltSensorStatus, setTiltSensorStatus] = useState<TiltSensorStatus>('unsupported');
  const [tiltPromptDismissed, setTiltPromptDismissed] = useState<boolean>(false);
  const [tapRipples, setTapRipples] = useState<TapRipple[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const isRecordingSupported = LoopVideoRecorder.isSupported();

  // Freeze orientation during active recording so MediaRecorder stream dimensions remain stable
  const resolvedOrientation: ResolvedOrientation =
    recordingStatus === 'recording'
      ? recordingOrientationRef.current
      : params.orientationMode === 'auto'
        ? viewportMetrics.orientation
        : params.orientationMode;

  // Adaptive internal resolution: Full HD (1920x1080 / 1080x1920) during video recording,
  // crisp HD (1280x720 or 960x540 on compact screens) during live viewing to slash GPU/CPU load
  const longEdge = recordingStatus === 'recording' ? 1920 : viewportMetrics.compact ? 960 : 1280;
  const shortEdge = recordingStatus === 'recording' ? 1080 : viewportMetrics.compact ? 540 : 720;
  const canvasWidth = resolvedOrientation === 'portrait' ? shortEdge : longEdge;
  const canvasHeight = resolvedOrientation === 'portrait' ? longEdge : shortEdge;

  const showNotice = useCallback((message: string, durationMs = 4000) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, durationMs);
  }, []);

  const scheduleHudHide = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (!hoveringControlsRef.current && recordingStatusRef.current === 'idle') {
        setActivePopover((current) => {
          if (current !== 'none') return current;
          setHudVisible(false);
          return current;
        });
      }
    }, HUD_IDLE_MS);
  }, []);

  const revealHud = useCallback(() => {
    if (!hudVisibleRef.current) {
      lastSyncedPhaseRef.current = phaseRef.current;
      setUiPhase(phaseRef.current);
    }
    hudVisibleRef.current = true;
    setHudVisible(true);
    scheduleHudHide();
  }, [scheduleHudHide]);

  // Respond dynamically to window resize & device rotation (Querformat / Hochformat)
  useEffect(() => {
    const handleViewportResize = () => {
      const next = detectViewportMetrics();
      setViewportMetrics((prev) =>
        prev.orientation === next.orientation && prev.compact === next.compact ? prev : next
      );
    };
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleViewportResize);
    return () => {
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('orientationchange', handleViewportResize);
    };
  }, []);

  // Re-paint immediately when canvas internal resolution or orientation changes
  useEffect(() => {
    needsRenderRef.current = true;
    if (rendererRef.current && rendererRef.current.isReady()) {
      const currentParallax = parallaxRef.current?.getCurrent() ?? { x: 0, y: 0 };
      const currentAudioPulse = audioRef.current?.getCurrentEnergy() ?? 0;
      rendererRef.current.render(
        phaseRef.current,
        paramsRef.current,
        reducedMotionRef.current,
        currentParallax,
        currentAudioPulse,
        rotationRef.current?.getCurrent() ?? ZERO_ROTATION
      );
      needsRenderRef.current = false;
    }
  }, [canvasWidth, canvasHeight]);

  // Keep refs in sync with React state
  useEffect(() => {
    hudVisibleRef.current = hudVisible;
  }, [hudVisible]);

  useEffect(() => {
    paramsRef.current = params;
    needsRenderRef.current = true;
    saveParams(params);
  }, [params]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    needsRenderRef.current = true;
    audioRef.current?.setPlaybackActive(isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    recordingStatusRef.current = recordingStatus;
    if (recordingStatus === 'recording') {
      setHudVisible(true);
    } else if (recordingStatus === 'idle') {
      scheduleHudHide();
    }
  }, [recordingStatus, scheduleHudHide]);

  useEffect(() => {
    recordingModeRef.current = recordingMode;
  }, [recordingMode]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const handleChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Stop active recording and download file
  const finishRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || recordingStatusRef.current !== 'recording') return;

    const mode = recordingModeRef.current;
    const orientation = recordingOrientationRef.current;
    const ratioLabel = orientation === 'portrait' ? '9:16' : '16:9';

    recordingStatusRef.current = 'saving';
    setRecordingStatus('saving');

    try {
      const result = await recorder.stop();
      LoopVideoRecorder.triggerDownload(result, mode, orientation);
      showNotice(
        mode === 'loop'
          ? `${ratioLabel} Endlosschleife gespeichert (WebM)`
          : `${ratioLabel} Video gespeichert (WebM)`,
        4200
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Die Videoaufnahme konnte nicht gespeichert werden.';
      showNotice(msg, 5000);
    } finally {
      recordingStatusRef.current = 'idle';
      setRecordingStatus('idle');
      setRecordingProgress(0);
      setRecordingElapsedSec(0);
    }
  }, [showNotice]);

  // Initialize WebGL2 renderer, soundscape, recorder, and 60fps animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let rafId = 0;
    let lastTimestamp = performance.now();
    let lastRenderTime = 0;
    let lastUiSync = 0;
    let wasHidden = false;

    setIsLoading(true);
    setLoadError(null);

    const renderer = new ConsciousnessRenderer(canvas);
    rendererRef.current = renderer;

    const audio = new BackgroundMusicPlayer();
    audioRef.current = audio;
    hasExplicitAudioPrefRef.current = false;
    autoStartInFlightRef.current = false;
    hasMusicStartedOnceRef.current = false;
    speedFactorRef.current = PRE_MUSIC_SPEED_FACTOR;
    needsRenderRef.current = true;
    setIsAudioEnabled(false);
    setHasMusicStartedOnce(false);

    const recorder = new LoopVideoRecorder();
    recorderRef.current = recorder;

    const parallaxController = new ParallaxController((status) => {
      if (!disposed) {
        setTiltSensorStatus(status);
      }
    });
    parallaxRef.current = parallaxController;
    setTiltSensorStatus(parallaxController.getSensorStatus());

    const rotationController = new RotationInteractionController();
    rotationRef.current = rotationController;

    const tick = (now: number) => {
      if (disposed) return;

      // Zero CPU/GPU work while browser tab is hidden in the background
      if (document.hidden) {
        wasHidden = true;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (wasHidden) {
        wasHidden = false;
        lastTimestamp = now;
        lastRenderTime = 0;
        needsRenderRef.current = true;
      }

      const isRecordingNow = recordingStatusRef.current === 'recording';
      const isLoopRecording = isRecordingNow && recordingModeRef.current === 'loop';
      const motionSettled =
        parallaxController.isSettled() && (isLoopRecording || rotationController.isSettled());
      const targetIntervalMs =
        isRecordingNow || hasMusicStartedOnceRef.current || !motionSettled
          ? ACTIVE_FRAME_INTERVAL_MS
          : IDLE_DRIFT_FRAME_INTERVAL_MS;

      // Frame-rate pacing: 30 fps active (20 fps during 10% pre-music drift) instead of 60-120 fps
      if (!needsRenderRef.current && now - lastRenderTime < targetIntervalMs - 1.5) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dtSec = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      lastRenderTime = now;

      const activeParams = paramsRef.current;

      // Stay at barely perceptible 10% drift until music starts for the first time,
      // then glide smoothly up to regular 100% speed (recording always runs at exact 100%)
      if (isRecordingNow) {
        speedFactorRef.current = 1.0;
      } else {
        const targetSpeed = hasMusicStartedOnceRef.current ? 1.0 : PRE_MUSIC_SPEED_FACTOR;
        const speedAlpha = 1 - Math.exp(-1.6 * dtSec);
        speedFactorRef.current += (targetSpeed - speedFactorRef.current) * speedAlpha;
      }

      if (isPlayingRef.current) {
        const deltaPhase = (dtSec / activeParams.loopDuration) * speedFactorRef.current;
        phaseRef.current = (phaseRef.current + deltaPhase) % 1;

        if (isLoopRecording) {
          recordingAccumPhaseRef.current += deltaPhase;
        }
      }

      const parallaxVec = parallaxController.step(dtSec);
      const rotationState = isLoopRecording ? ZERO_ROTATION : rotationController.step(dtSec);
      const audioPulse = audio.sampleEnergy(dtSec);

      // Skip GPU draw completely when paused and all motion/rotation/audio envelopes have settled
      const shouldRender =
        isPlayingRef.current ||
        isRecordingNow ||
        needsRenderRef.current ||
        !parallaxController.isSettled() ||
        (!isLoopRecording && !rotationController.isSettled()) ||
        audioPulse > 0.001;

      if (shouldRender) {
        renderer.render(
          phaseRef.current,
          activeParams,
          reducedMotionRef.current,
          parallaxVec,
          audioPulse,
          rotationState
        );
        needsRenderRef.current = false;
      }

      if (
        isRecordingNow &&
        recordingModeRef.current === 'loop' &&
        recordingAccumPhaseRef.current >= 1.0
      ) {
        void finishRecording();
      }

      // Only trigger React HUD state updates while HUD or recording badge is actually visible
      if ((hudVisibleRef.current || isRecordingNow) && now - lastUiSync >= UI_SYNC_INTERVAL_MS) {
        lastUiSync = now;
        if (Math.abs(phaseRef.current - lastSyncedPhaseRef.current) > 0.0015) {
          lastSyncedPhaseRef.current = phaseRef.current;
          setUiPhase(phaseRef.current);
        }

        if (isRecordingNow) {
          const elapsed = (now - recordingStartTimeRef.current) / 1000;
          setRecordingElapsedSec(elapsed);
          if (recordingModeRef.current === 'loop') {
            setRecordingProgress(Math.min(1, recordingAccumPhaseRef.current));
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    renderer
      .init()
      .then(() => {
        if (disposed) return;
        setIsLoading(false);
        lastTimestamp = performance.now();
        renderer.render(
          phaseRef.current,
          paramsRef.current,
          reducedMotionRef.current,
          parallaxController.getCurrent(),
          0,
          rotationController.getCurrent()
        );
        rafId = window.requestAnimationFrame(tick);
      })
      .catch((err) => {
        if (disposed) return;
        setIsLoading(false);
        setLoadError(
          err instanceof Error ? err.message : 'Die Kunstwerke konnten nicht geladen werden.'
        );
      });

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      parallaxController.dispose();
      rotationController.reset();
      recorder.cancel();
      audio.dispose();
      renderer.dispose();
      rendererRef.current = null;
      audioRef.current = null;
      recorderRef.current = null;
      parallaxRef.current = null;
      rotationRef.current = null;
    };
  }, [reloadToken, finishRecording]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Handlers
  const handleTogglePlay = useCallback(() => {
    if (recordingStatusRef.current === 'recording' && recordingModeRef.current === 'loop') {
      return;
    }
    const nextPlaying = !isPlayingRef.current;
    setIsPlaying(nextPlaying);
    if (!nextPlaying) {
      hoveringControlsRef.current = false;
      setActivePopover('none');
      setHudVisible(false);
    } else {
      revealHud();
    }
  }, [revealHud]);

  const handleSeek = useCallback((nextPhase: number) => {
    const wrapped = ((nextPhase % 1) + 1) % 1;
    phaseRef.current = wrapped;
    setUiPhase(wrapped);
    if (rendererRef.current) {
      const currentParallax = parallaxRef.current?.getCurrent() ?? { x: 0, y: 0 };
      const currentAudioPulse = audioRef.current?.getCurrentEnergy() ?? 0;
      rendererRef.current.render(
        wrapped,
        paramsRef.current,
        reducedMotionRef.current,
        currentParallax,
        currentAudioPulse,
        rotationRef.current?.getCurrent() ?? ZERO_ROTATION
      );
    }
  }, []);

  const handleRequestTiltSensor = useCallback(async () => {
    const controller = parallaxRef.current;
    if (!controller) return;
    const result = await controller.requestMobileSensorPermission();
    setTiltSensorStatus(result);
    if (result === 'active') {
      showNotice('Neigungssensor für Parallax aktiviert', 3200);
    } else if (result === 'denied') {
      setTiltPromptDismissed(true);
    }
  }, [showNotice]);

  const handleToggleOrientation = useCallback(() => {
    if (recordingStatusRef.current === 'recording') return;
    const next: ResolvedOrientation =
      resolvedOrientation === 'landscape' ? 'portrait' : 'landscape';
    setParams((prev) => ({ ...prev, orientationMode: next }));
    revealHud();
  }, [resolvedOrientation, revealHud]);

  const markMusicStartedOnce = useCallback(() => {
    if (!hasMusicStartedOnceRef.current) {
      hasMusicStartedOnceRef.current = true;
      setHasMusicStartedOnce(true);
    }
  }, []);

  const spawnLightRingAtPercent = useCallback((xPct: number, yPct: number) => {
    const id = rippleIdRef.current++;
    setTapRipples((prev) => [...prev.slice(-3), { id, xPct, yPct }]);
    window.setTimeout(() => {
      setTapRipples((prev) => prev.filter((r) => r.id !== id));
    }, 1200);
  }, []);

  const tryAutoStartMusic = useCallback(async () => {
    const audio = audioRef.current;
    if (
      !audio ||
      hasExplicitAudioPrefRef.current ||
      autoStartInFlightRef.current ||
      audio.isEnabled() ||
      !isPlayingRef.current
    ) {
      return;
    }

    autoStartInFlightRef.current = true;
    try {
      const ok = await audio.setEnabled(true, {
        fadeDurationSec: 1.2,
        playbackActive: isPlayingRef.current,
      });
      if (ok) {
        hasExplicitAudioPrefRef.current = true;
        markMusicStartedOnce();
        setIsAudioEnabled(true);
      }
    } finally {
      autoStartInFlightRef.current = false;
    }
  }, [markMusicStartedOnce]);

  const handleHeroAction = useCallback(async () => {
    spawnLightRingAtPercent(50, 50);

    // If paused after initial start, simply resume animation & synchronized audio
    if (hasMusicStartedOnceRef.current) {
      if (!isPlayingRef.current) {
        isPlayingRef.current = true;
        setIsPlaying(true);
      }
      return;
    }

    const audio = audioRef.current;
    hasExplicitAudioPrefRef.current = true;
    markMusicStartedOnce();

    if (!isPlayingRef.current) {
      isPlayingRef.current = true;
      setIsPlaying(true);
    }

    if (!audio) return;
    const ok = await audio.setEnabled(true, {
      fadeDurationSec: 1.2,
      playbackActive: true,
    });
    setIsAudioEnabled(ok);
    if (!ok) {
      showNotice('Die Hintergrundmusik konnte in diesem Browser nicht gestartet werden.', 4000);
    }
  }, [markMusicStartedOnce, showNotice, spawnLightRingAtPercent]);

  const handleToggleAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    hasExplicitAudioPrefRef.current = true;
    const nextEnabled = !audio.isEnabled();
    const ok = await audio.setEnabled(nextEnabled, {
      fadeDurationSec: nextEnabled ? 0.85 : 0.35,
      playbackActive: isPlayingRef.current,
    });
    setIsAudioEnabled(ok);
    if (nextEnabled && ok) {
      markMusicStartedOnce();
    }
    if (nextEnabled && !ok) {
      showNotice('Die Hintergrundmusik konnte in diesem Browser nicht gestartet werden.', 4000);
    } else if (nextEnabled && ok && !isPlayingRef.current) {
      showNotice('Musik aktiviert – startet beim Fortsetzen der Animation', 3200);
    }
    revealHud();
  }, [markMusicStartedOnce, revealHud, showNotice]);

  const handleStartRecording = useCallback(
    (mode: RecordingMode) => {
      const canvas = canvasRef.current;
      const recorder = recorderRef.current;
      const renderer = rendererRef.current;
      if (!canvas || !recorder || !renderer || !renderer.isReady()) return;

      setActivePopover('none');
      recordingOrientationRef.current = resolvedOrientation;

      // Upgrade canvas synchronously to Full HD (1920x1080 or 1080x1920) before locking MediaRecorder stream
      const recW = resolvedOrientation === 'portrait' ? 1080 : 1920;
      const recH = resolvedOrientation === 'portrait' ? 1920 : 1080;
      if (canvas.width !== recW || canvas.height !== recH) {
        canvas.width = recW;
        canvas.height = recH;
      }

      if (mode === 'loop') {
        phaseRef.current = 0;
        lastSyncedPhaseRef.current = 0;
        setUiPhase(0);
        recordingAccumPhaseRef.current = 0;
        setRecordingProgress(0);
        rotationRef.current?.reset();
        isPlayingRef.current = true;
        setIsPlaying(true);
        audioRef.current?.setPlaybackActive(true);
      }

      const currentParallax = parallaxRef.current?.getCurrent() ?? { x: 0, y: 0 };
      const currentAudioPulse = audioRef.current?.getCurrentEnergy() ?? 0;
      renderer.render(
        phaseRef.current,
        paramsRef.current,
        reducedMotionRef.current,
        currentParallax,
        currentAudioPulse,
        mode === 'loop' ? ZERO_ROTATION : rotationRef.current?.getCurrent() ?? ZERO_ROTATION
      );

      try {
        const audioStream = audioRef.current ? audioRef.current.getAudioStream() : null;
        recorder.start(canvas, audioStream);
        recordingModeRef.current = mode;
        setRecordingMode(mode);
        recordingStatusRef.current = 'recording';
        setRecordingStatus('recording');
        recordingStartTimeRef.current = performance.now();
        setRecordingElapsedSec(0);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Die Aufnahme konnte nicht gestartet werden.';
        showNotice(msg, 5000);
      }
    },
    [resolvedOrientation, showNotice]
  );

  const handleToggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      if (!document.fullscreenElement) {
        await stage.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showNotice('Vollbildmodus wird in diesem Fenster derzeit nicht unterstützt.', 3500);
    }
    revealHud();
  }, [revealHud, showNotice]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        handleToggleOrientation();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        void handleToggleAudio();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void handleToggleFullscreen();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (recordingStatusRef.current === 'recording') {
          void finishRecording();
        } else if (recordingStatusRef.current === 'idle') {
          revealHud();
          setActivePopover((prev) => (prev === 'record' ? 'none' : 'record'));
        }
      } else if (e.key === 'Escape') {
        setActivePopover('none');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleTogglePlay,
    handleToggleOrientation,
    handleToggleAudio,
    handleToggleFullscreen,
    finishRecording,
    revealHud,
  ]);

  const handleStageClick = () => {
    // Ignore synthetic click immediately following touchstart
    if (performance.now() - lastTouchTimeRef.current < 500) return;

    void tryAutoStartMusic();

    if (activePopover !== 'none') {
      setActivePopover('none');
      return;
    }

    revealHud();
  };

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    lastTouchTimeRef.current = performance.now();
    void tryAutoStartMusic();
    revealHud();
    if (activePopover !== 'none') {
      setActivePopover('none');
      return;
    }
    const touch = e.touches[0];
    const rect = frameRef.current?.getBoundingClientRect();
    if (touch && rect) {
      parallaxRef.current?.setPointerFromClient(touch.clientX, touch.clientY, rect);
      rotationRef.current?.beginTouch(touch.clientX, touch.clientY, rect);
      needsRenderRef.current = true;
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    const rect = frameRef.current?.getBoundingClientRect();
    if (touch && rect) {
      parallaxRef.current?.setPointerFromClient(touch.clientX, touch.clientY, rect);
      rotationRef.current?.onPointerMove(touch.clientX, touch.clientY, rect, true);
      needsRenderRef.current = true;
    }
  };

  const handleCanvasTouchEnd = () => {
    rotationRef.current?.endStroke(true);
  };

  const handleStagePointerMove = (e: React.MouseEvent<HTMLElement>) => {
    if (performance.now() - lastTouchTimeRef.current < 500) return;
    revealHud();
    const frameRect = frameRef.current?.getBoundingClientRect();
    const parallaxRect = frameRect ?? stageRef.current?.getBoundingClientRect();
    if (parallaxRect) {
      parallaxRef.current?.setPointerFromClient(e.clientX, e.clientY, parallaxRect);
    }

    if (frameRect && !hoveringControlsRef.current) {
      const insideFrame =
        e.clientX >= frameRect.left &&
        e.clientX <= frameRect.right &&
        e.clientY >= frameRect.top &&
        e.clientY <= frameRect.bottom;
      if (insideFrame) {
        rotationRef.current?.onPointerMove(e.clientX, e.clientY, frameRect, false);
        needsRenderRef.current = true;
      } else {
        rotationRef.current?.endStroke(true);
      }
    }
  };

  const handleStagePointerLeave = () => {
    parallaxRef.current?.resetPointerTarget();
    rotationRef.current?.endStroke(true);
  };

  const stageDimensionClass =
    resolvedOrientation === 'portrait'
      ? 'w-[min(100vw,calc(100vh*9/16))] h-[min(100vh,calc(100vw*16/9))]'
      : 'w-[min(100vw,calc(100vh*16/9))] h-[min(100vh,calc(100vw*9/16))]';

  const showHero =
    !isLoading &&
    !loadError &&
    recordingStatus === 'idle' &&
    (!hasMusicStartedOnce || !isPlaying);

  return (
    <main
      ref={stageRef}
      onClick={() => void tryAutoStartMusic()}
      onMouseMove={handleStagePointerMove}
      onMouseLeave={handleStagePointerLeave}
      className={`relative w-screen h-screen bg-[#050507] flex items-center justify-center overflow-hidden select-none ${
        !hudVisible && !isLoading && !showHero ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* Mathematically exact 16:9 or 9:16 projection frame centered in obsidian dark room */}
      <div
        ref={frameRef}
        className={`relative ${stageDimensionClass} touch-none bg-[#050507] overflow-hidden shadow-[0_0_90px_rgba(0,0,0,0.9)] transition-[width,height] duration-300 ease-out`}
        onClick={handleStageClick}
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleCanvasTouchMove}
        onTouchEnd={handleCanvasTouchEnd}
        onTouchCancel={handleCanvasTouchEnd}
      >
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          aria-label={`wake up! — a piece of digital art (${
            resolvedOrientation === 'portrait' ? '9:16' : '16:9'
          })`}
          className="block w-full h-full object-contain"
        />

        {/* Polished Loading State */}
        {isLoading && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#050507] px-6 text-center">
            <div
              className="w-16 h-16 rounded-full border border-[#E5A952]/30 border-t-[#E5A952] animate-spin"
              aria-hidden="true"
            />
            <p className="mt-6 text-3xl font-semibold tracking-[-0.03em] text-[#F4F1EA]">
              wake up!
            </p>
            <p className="mt-1.5 text-xs font-light tracking-[0.02em] text-[#F4F1EA]/60">
              a piece of digital art
            </p>
          </div>
        )}

        {/* Graceful Error State */}
        {loadError && !isLoading && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#050507] px-6 text-center">
            <p className="text-2xl font-medium tracking-[-0.02em] text-[#F4F1EA]">
              Darstellung unterbrochen
            </p>
            <p className="mt-2 max-w-md text-sm text-[#F4F1EA]/70">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadToken((n) => n + 1)}
              className="mt-5 px-5 py-2.5 rounded-lg bg-[#E5A952] text-[#050507] text-xs font-medium hover:bg-[#edba6d] transition-colors cursor-pointer"
            >
              Erneut laden
            </button>
          </div>
        )}

        {/* Hidden Minimal Controls revealed on mouse movement */}
        {!isLoading && !loadError && (
          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
          >
            <GalleryControls
              visible={hudVisible}
              isPlaying={isPlaying}
              phase={uiPhase}
              params={params}
              resolvedOrientation={resolvedOrientation}
              isAudioEnabled={isAudioEnabled}
              isFullscreen={isFullscreen}
              recordingStatus={recordingStatus}
              recordingMode={recordingMode}
              recordingElapsedSec={recordingElapsedSec}
              recordingProgress={recordingProgress}
              isRecordingSupported={isRecordingSupported}
              tiltSensorStatus={tiltSensorStatus}
              tiltPromptDismissed={tiltPromptDismissed}
              tapRipples={tapRipples}
              activePopover={activePopover}
              notice={notice}
              showHero={showHero}
              hasMusicStartedOnce={hasMusicStartedOnce}
              onHeroAction={() => void handleHeroAction()}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onToggleAudio={() => void handleToggleAudio()}
              onRequestTiltSensor={() => void handleRequestTiltSensor()}
              onDismissTiltPrompt={() => setTiltPromptDismissed(true)}
              onTogglePopover={(pop) => {
                setActivePopover(pop);
                revealHud();
              }}
              onChangeParams={setParams}
              onResetParams={() => {
                setParams(DEFAULT_ANIMATION_PARAMS);
              }}
              onStartRecording={handleStartRecording}
              onStopRecording={() => void finishRecording()}
              onToggleFullscreen={() => void handleToggleFullscreen()}
              onInteractStart={() => {
                hoveringControlsRef.current = true;
                rotationRef.current?.endStroke(true);
                setHudVisible(true);
                if (hideTimerRef.current !== null) {
                  window.clearTimeout(hideTimerRef.current);
                  hideTimerRef.current = null;
                }
              }}
              onInteractEnd={() => {
                hoveringControlsRef.current = false;
                scheduleHudHide();
              }}
            />
          </div>
        )}
      </div>
    </main>
  );
}
