import {
  Compass,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useMemo, useRef } from 'react';
import {
  formatDuration,
  getPhaseLabel,
  type AnimationParams,
  type RecordingMode,
  type RecordingStatus,
  type ResolvedOrientation,
  type TiltSensorStatus,
} from '../types';
import { computeAuraStyle } from '../utils/auraTheme';
import { RecordPopover } from './RecordPopover';
import { TuningPopover } from './TuningPopover';

export type ActivePopover = 'none' | 'tuning' | 'record';

export interface TapRipple {
  id: number;
  xPct: number;
  yPct: number;
}

interface GalleryControlsProps {
  visible: boolean;
  isPlaying: boolean;
  phase: number;
  params: AnimationParams;
  resolvedOrientation: ResolvedOrientation;
  isAudioEnabled: boolean;
  isFullscreen: boolean;
  recordingStatus: RecordingStatus;
  recordingMode: RecordingMode;
  recordingElapsedSec: number;
  recordingProgress: number;
  isRecordingSupported: boolean;
  tiltSensorStatus: TiltSensorStatus;
  tiltPromptDismissed: boolean;
  tapRipples: TapRipple[];
  activePopover: ActivePopover;
  notice: string | null;
  showHero: boolean;
  hasMusicStartedOnce: boolean;
  onHeroAction: () => void;
  onTogglePlay: () => void;
  onSeek: (nextPhase: number) => void;
  onToggleAudio: () => void;
  onRequestTiltSensor: () => void;
  onDismissTiltPrompt: () => void;
  onTogglePopover: (popover: ActivePopover) => void;
  onChangeParams: (next: AnimationParams) => void;
  onResetParams: () => void;
  onStartRecording: (mode: RecordingMode) => void;
  onStopRecording: () => void;
  onToggleFullscreen: () => void;
  onInteractStart: () => void;
  onInteractEnd: () => void;
}

export function GalleryControls({
  visible,
  isPlaying,
  phase,
  params,
  resolvedOrientation,
  isAudioEnabled,
  isFullscreen,
  recordingStatus,
  recordingMode,
  recordingElapsedSec,
  recordingProgress,
  isRecordingSupported,
  tiltSensorStatus,
  tiltPromptDismissed,
  tapRipples,
  activePopover,
  notice,
  showHero,
  hasMusicStartedOnce,
  onHeroAction,
  onTogglePlay,
  onSeek,
  onToggleAudio,
  onRequestTiltSensor,
  onDismissTiltPrompt,
  onTogglePopover,
  onChangeParams,
  onResetParams,
  onStartRecording,
  onStopRecording,
  onToggleFullscreen,
  onInteractStart,
  onInteractEnd,
}: GalleryControlsProps) {
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const isRecording = recordingStatus === 'recording';
  const isSaving = recordingStatus === 'saving';
  const isPortrait = resolvedOrientation === 'portrait';
  const ratioLabel = isPortrait ? '9:16' : '16:9';
  const phaseLabel = getPhaseLabel(phase);
  const auraStyle = useMemo(() => computeAuraStyle(phase), [phase]);
  const pct = Math.max(0, Math.min(100, phase * 100));

  const handleScrubPointer = (clientX: number) => {
    if (isRecording && recordingMode === 'loop') return;
    const el = scrubberRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(0.999, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <div style={auraStyle} className="pointer-events-none absolute inset-0 z-20">
      {/* Delicate ephemeral luminous light rings on tap or click */}
      {tapRipples.map((ripple) => (
        <div
          key={ripple.id}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <span
            className="animate-light-ring absolute w-24 h-24 rounded-full border"
            style={{
              left: `${ripple.xPct}%`,
              top: `${ripple.yPct}%`,
              borderColor: 'var(--aura-accent)',
              boxShadow:
                '0 0 18px var(--aura-glow), inset 0 0 12px var(--aura-glow)',
            }}
          />
          <span
            className="animate-light-ring-core absolute w-8 h-8 rounded-full"
            style={{
              left: `${ripple.xPct}%`,
              top: `${ripple.yPct}%`,
              background:
                'radial-gradient(circle, var(--aura-accent-mid) 0%, transparent 72%)',
            }}
          />
        </div>
      ))}

      {/* Website-style Hero Section: left half on landscape, top-left above portal on 9:16 portrait */}
      <section
        aria-label="wake up! — a piece of digital art"
        aria-hidden={!showHero}
        className={`pointer-events-none absolute inset-0 transition-all duration-700 ease-out ${
          showHero ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
        } ${
          isPortrait
            ? 'flex items-start justify-start pt-7 px-6 sm:pt-10 sm:px-8'
            : 'flex items-center justify-start px-8 sm:px-12 md:px-16 lg:px-20'
        }`}
      >
        <div className={isPortrait ? 'max-w-[88%]' : 'max-w-[46%] min-w-[260px]'}>
          <h1
            className={`font-semibold tracking-[-0.035em] leading-[0.95] text-[#F4F1EA] drop-shadow-[0_4px_24px_rgba(0,0,0,0.48)] ${
              isPortrait
                ? 'text-[clamp(2.35rem,10.5vw,3.5rem)]'
                : 'text-[clamp(2.6rem,6.2vw,5.25rem)]'
            }`}
          >
            wake up!
          </h1>
          <p
            className={`font-light tracking-[0.025em] text-[#F4F1EA]/84 drop-shadow-[0_2px_14px_rgba(0,0,0,0.55)] ${
              isPortrait
                ? 'mt-2 text-[clamp(0.92rem,3.6vw,1.15rem)]'
                : 'mt-3 text-[clamp(0.98rem,1.45vw,1.3rem)]'
            }`}
          >
            a piece of digital art
          </p>

          <div className={isPortrait ? 'relative inline-flex mt-5 sm:mt-6' : 'relative inline-flex mt-7 sm:mt-8'}>
            {/* Subtle luminous halo breathing softly in the artwork's live color atmosphere */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2.5 rounded-full animate-hero-cta-glow"
              style={{
                background:
                  'radial-gradient(ellipse at center, var(--aura-accent-mid) 0%, var(--aura-glow) 48%, transparent 74%)',
              }}
            />
            <button
              type="button"
              tabIndex={showHero ? 0 : -1}
              onClick={(e) => {
                e.stopPropagation();
                onHeroAction();
              }}
              style={{ borderColor: 'var(--aura-border-strong)' }}
              className={`group relative inline-flex items-center gap-3 min-h-[48px] pl-3 pr-6 py-2.5 rounded-full aura-glass backdrop-blur-xl text-sm font-medium tracking-[0.01em] text-[#F4F1EA] whitespace-nowrap shrink-0 transition-all duration-200 ease-out hover:scale-[1.03] hover:brightness-115 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
                showHero ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full border transition-transform duration-200 group-hover:scale-105 shrink-0"
                style={{
                  backgroundColor: 'var(--aura-accent-soft)',
                  borderColor: 'var(--aura-border-strong)',
                }}
              >
                <Play
                  className="w-3.5 h-3.5 translate-x-[1px] fill-current"
                  style={{ color: 'var(--aura-accent)' }}
                  strokeWidth={1.6}
                />
              </span>
              <span>{hasMusicStartedOnce ? 'Fortsetzen' : 'Animation starten'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Top compact exhibition caption (shown on hover only while Hero is hidden) */}
      <header
        className={`pointer-events-none absolute inset-x-0 top-0 px-6 py-5 sm:px-8 sm:py-7 bg-gradient-to-b from-black/65 via-black/20 to-transparent transition-opacity duration-500 ${
          (visible && !showHero) || isRecording ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className={showHero ? 'opacity-0' : 'opacity-100 transition-opacity duration-300'}>
            <p className="text-xl sm:text-2xl font-medium tracking-[-0.025em] text-[#F4F1EA] leading-tight">
              wake up!
            </p>
            <p className="mt-1 text-xs font-light tracking-[0.02em] text-[#F4F1EA]/65">
              a piece of digital art
            </p>
          </div>

          {isRecording && (
            <div
              className="pointer-events-auto flex items-center gap-2.5 rounded-full aura-glass backdrop-blur-xl px-4 py-1.5 text-xs text-[#F4F1EA]"
              style={{ borderColor: 'var(--aura-border-strong)' }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: 'var(--aura-accent)',
                  boxShadow: '0 0 10px var(--aura-accent)',
                }}
                aria-hidden="true"
              />
              <span className="font-medium whitespace-nowrap shrink-0">
                {recordingMode === 'loop' ? 'Schleife' : 'Aufnahme'}
              </span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span
                className="tabular-nums whitespace-nowrap shrink-0"
                style={{ color: 'var(--aura-accent)' }}
              >
                {recordingMode === 'loop'
                  ? `${Math.min(100, Math.round(recordingProgress * 100))} %`
                  : formatDuration(recordingElapsedSec)}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Discreet mobile tilt-sensor activation button (shown only on iOS devices requiring permission) */}
      {tiltSensorStatus === 'prompt' && !tiltPromptDismissed && !showHero && activePopover === 'none' && (
        <div
          className={`pointer-events-auto absolute inset-x-0 z-25 flex justify-center px-4 transition-all duration-300 ${
            visible ? 'bottom-24' : 'bottom-6'
          }`}
        >
          <div className="inline-flex items-center rounded-full aura-glass backdrop-blur-2xl overflow-hidden">
            <button
              type="button"
              onClick={onRequestTiltSensor}
              className="inline-flex items-center gap-2.5 h-11 pl-4 pr-3.5 text-xs font-medium text-[#F4F1EA] hover:text-[var(--aura-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
            >
              <Compass
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--aura-accent)' }}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>Neigungssensor aktivieren</span>
            </button>
            <span className="w-px h-4 bg-white/15" aria-hidden="true" />
            <button
              type="button"
              onClick={onDismissTiltPrompt}
              aria-label="Hinweis zum Neigungssensor schließen"
              className="inline-flex items-center justify-center w-10 h-11 text-[#F4F1EA]/60 hover:text-[#F4F1EA] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Transient quiet notice (export complete / sensor activated / errors) */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 bottom-24 z-30 flex justify-center px-4"
        >
          <div className="rounded-full aura-popover backdrop-blur-2xl px-5 py-2 text-xs text-[#F4F1EA] text-center">
            {notice}
          </div>
        </div>
      )}

      {/* Bottom auto-hiding fluid luminous glass dock (hidden while Hero title is shown) */}
      <div
        aria-hidden={!(visible && !showHero)}
        onMouseEnter={visible && !showHero ? onInteractStart : undefined}
        onMouseLeave={visible && !showHero ? onInteractEnd : undefined}
        className={`absolute inset-x-0 bottom-0 flex flex-col items-center px-3 pb-5 pt-12 sm:px-5 sm:pb-6 bg-gradient-to-t from-black/72 via-black/22 to-transparent transition-all duration-500 ${
          visible && !showHero
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* Active Popover positioned cleanly above the glass dock */}
        {activePopover !== 'none' && visible && !showHero && (
          <div className="mb-3.5">
            {activePopover === 'tuning' ? (
              <TuningPopover
                params={params}
                resolvedOrientation={resolvedOrientation}
                isRecording={isRecording}
                onChange={onChangeParams}
                onReset={onResetParams}
              />
            ) : (
              <RecordPopover
                loopDuration={params.loopDuration}
                resolvedOrientation={resolvedOrientation}
                isAudioEnabled={isAudioEnabled}
                isSupported={isRecordingSupported}
                onStartRecording={onStartRecording}
              />
            )}
          </div>
        )}

        {/* Fluid Luminous Glass Bar with Delicate Light Thread */}
        <nav
          aria-label="Animationssteuerung"
          className="flex items-center gap-1.5 sm:gap-2 max-w-full rounded-full aura-glass backdrop-blur-2xl px-2 py-1.5 sm:px-3 sm:py-2"
        >
          {/* Play / Pause inside a subtle circular portal ring */}
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={isRecording && recordingMode === 'loop'}
            aria-label={isPlaying ? 'Animation pausieren' : 'Animation fortsetzen'}
            title={isPlaying ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)'}
            style={{
              borderColor: 'var(--aura-border-strong)',
              backgroundColor: 'var(--aura-accent-soft)',
            }}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border text-[#F4F1EA] hover:brightness-125 disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 translate-x-[1px]" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>

          {/* Delicate Luminous Light Thread Scrubber (landscape / wide viewports) */}
          {!isPortrait && (
            <div className="hidden sm:flex items-center gap-3.5 pl-2 pr-1.5 min-w-[170px] md:min-w-[230px]">
              <div
                ref={scrubberRef}
                role="slider"
                tabIndex={0}
                aria-label="Position in der Endlosschleife"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                aria-valuetext={`${phaseLabel}, ${Math.round(pct)} Prozent`}
                onPointerDown={(e) => {
                  if (isRecording && recordingMode === 'loop') return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleScrubPointer(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  handleScrubPointer(e.clientX);
                }}
                onKeyDown={(e) => {
                  if (isRecording && recordingMode === 'loop') return;
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    onSeek((phase + 0.04) % 1);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    onSeek((phase - 0.04 + 1) % 1);
                  }
                }}
                className={`relative flex-1 h-10 flex items-center select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] rounded-full ${
                  isRecording && recordingMode === 'loop'
                    ? 'cursor-default opacity-60'
                    : 'cursor-pointer'
                }`}
              >
                {/* Hair-thin luminous thread */}
                <div className="w-full h-[1.5px] rounded-full bg-gradient-to-r from-white/10 via-white/25 to-white/10 relative">
                  {/* Subtle midpoint shimmer marking Inneres Licht */}
                  <span
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/30"
                    aria-hidden="true"
                  />
                  {/* Active illuminated thread segment */}
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      background:
                        'linear-gradient(90deg, var(--aura-secondary), var(--aura-accent))',
                      boxShadow: '0 0 10px var(--aura-glow)',
                    }}
                  />
                </div>
                {/* Soft glowing pearl gliding along the light thread */}
                <span
                  aria-hidden="true"
                  className="absolute w-2.5 h-2.5 rounded-full bg-[#F4F1EA] -translate-x-1/2 pointer-events-none"
                  style={{
                    left: `${pct}%`,
                    boxShadow:
                      '0 0 12px var(--aura-accent), 0 0 4px rgba(255, 255, 255, 0.9)',
                  }}
                />
              </div>
              <span className="text-[11px] text-[#F4F1EA]/55 tabular-nums w-9 text-right shrink-0">
                {formatDuration(phase * params.loopDuration)}
              </span>
            </div>
          )}

          <span
            className="w-1 h-1 rounded-full bg-white/25 mx-0.5 shrink-0"
            aria-hidden="true"
          />

          {/* Background Music Toggle */}
          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={isAudioEnabled}
            aria-label={isAudioEnabled ? 'Hintergrundmusik ausschalten' : 'Hintergrundmusik einschalten'}
            title="Musik umschalten (M)"
            style={
              isAudioEnabled
                ? {
                    backgroundColor: 'var(--aura-accent-soft)',
                    borderColor: 'var(--aura-border-strong)',
                    color: 'var(--aura-accent)',
                  }
                : undefined
            }
            className={`inline-flex items-center justify-center gap-2 h-10 ${
              isPortrait ? 'w-10' : 'px-3'
            } rounded-full border text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
              isAudioEnabled
                ? 'hover:brightness-115'
                : 'border-transparent text-[#F4F1EA]/78 hover:text-[#F4F1EA] hover:bg-white/[0.08]'
            }`}
          >
            {isAudioEnabled ? (
              <Volume2 className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            )}
            {!isPortrait && (
              <span className="hidden lg:inline">{isAudioEnabled ? 'Musik an' : 'Musik'}</span>
            )}
          </button>

          {/* Tuning Toggle */}
          <button
            type="button"
            onClick={() => onTogglePopover(activePopover === 'tuning' ? 'none' : 'tuning')}
            aria-expanded={activePopover === 'tuning'}
            aria-label="Feinabstimmung öffnen"
            title="Feinabstimmung"
            style={
              activePopover === 'tuning'
                ? {
                    backgroundColor: 'var(--aura-accent-soft)',
                    borderColor: 'var(--aura-border-strong)',
                  }
                : undefined
            }
            className={`inline-flex items-center justify-center gap-2 h-10 ${
              isPortrait ? 'w-10' : 'px-3'
            } rounded-full border text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
              activePopover === 'tuning'
                ? 'text-[#F4F1EA]'
                : 'border-transparent text-[#F4F1EA]/78 hover:text-[#F4F1EA] hover:bg-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {!isPortrait && <span className="hidden lg:inline">Abstimmung</span>}
          </button>

          {/* Video Recording Button */}
          {isRecording ? (
            <button
              type="button"
              onClick={onStopRecording}
              title="Aufnahme stoppen und speichern (R)"
              style={{
                backgroundColor: 'var(--aura-accent)',
                boxShadow: '0 0 18px var(--aura-glow)',
              }}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-medium text-[#07080D] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4F1EA]"
            >
              <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>Stoppen</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onTogglePopover(activePopover === 'record' ? 'none' : 'record')}
              aria-expanded={activePopover === 'record'}
              aria-label={`${ratioLabel} Video aufnehmen`}
              title={`${ratioLabel} Video aufnehmen (R)`}
              style={
                activePopover === 'record'
                  ? {
                      backgroundColor: 'var(--aura-accent-soft)',
                      borderColor: 'var(--aura-border-strong)',
                    }
                  : undefined
              }
              className={`inline-flex items-center justify-center gap-2 h-10 ${
                isPortrait ? 'w-10' : 'px-3'
              } rounded-full border text-xs font-medium transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
                activePopover === 'record'
                  ? 'text-[#F4F1EA]'
                  : 'border-transparent text-[#F4F1EA]/80 hover:text-[#F4F1EA] hover:bg-white/[0.08]'
              }`}
            >
              <Video className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              {!isPortrait && (
                <span className="hidden sm:inline">
                  {isSaving ? 'Speichert…' : 'Aufnehmen'}
                </span>
              )}
            </button>
          )}

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Vollbild beenden' : 'Vollbild aktivieren'}
            title={isFullscreen ? 'Vollbild beenden (F)' : 'Vollbild (F)'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full text-[#F4F1EA]/75 hover:text-[#F4F1EA] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </div>
  );
}
