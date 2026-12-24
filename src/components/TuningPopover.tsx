import { RotateCcw } from 'lucide-react';
import type { CSSProperties } from 'react';
import {
  DEFAULT_ANIMATION_PARAMS,
  type AnimationParams,
  type LoopDuration,
  type OrientationMode,
  type ResolvedOrientation,
  type RotationTurns,
} from '../types';

interface TuningPopoverProps {
  params: AnimationParams;
  resolvedOrientation: ResolvedOrientation;
  isRecording: boolean;
  onChange: (next: AnimationParams) => void;
  onReset: () => void;
}

const ORIENTATIONS: Array<{ value: OrientationMode; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'landscape', label: '16:9' },
  { value: 'portrait', label: '9:16' },
];
const DURATIONS: LoopDuration[] = [40, 64, 96];
const TURNS: RotationTurns[] = [1, 2, 3];

function sliderFillStyle(value: number, max = 1.5): CSSProperties {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return { '--slider-pct': `${pct.toFixed(1)}%` } as CSSProperties;
}

export function TuningPopover({
  params,
  resolvedOrientation,
  isRecording,
  onChange,
  onReset,
}: TuningPopoverProps) {
  const isDefault =
    params.orientationMode === DEFAULT_ANIMATION_PARAMS.orientationMode &&
    params.loopDuration === DEFAULT_ANIMATION_PARAMS.loopDuration &&
    params.rotationTurns === DEFAULT_ANIMATION_PARAMS.rotationTurns &&
    Math.abs(params.rotationIntensity - DEFAULT_ANIMATION_PARAMS.rotationIntensity) < 0.01 &&
    Math.abs(params.infiniteZoom - DEFAULT_ANIMATION_PARAMS.infiniteZoom) < 0.01 &&
    Math.abs(params.colorFlow - DEFAULT_ANIMATION_PARAMS.colorFlow) < 0.01 &&
    Math.abs(params.breathDepth - DEFAULT_ANIMATION_PARAMS.breathDepth) < 0.01 &&
    Math.abs(params.parallaxDepth - DEFAULT_ANIMATION_PARAMS.parallaxDepth) < 0.01;

  return (
    <div
      role="dialog"
      aria-label="Feinabstimmung der Animation"
      className="max-w-[calc(100vw-2rem)] w-[304px] sm:w-[340px] rounded-2xl aura-popover backdrop-blur-2xl p-5 shadow-2xl text-[#F4F1EA]"
    >
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
        <h2 className="text-base font-medium tracking-[-0.01em] text-[#F4F1EA]">
          Feinabstimmung
        </h2>
        <button
          type="button"
          onClick={onReset}
          disabled={isDefault || isRecording}
          className="inline-flex items-center gap-1.5 text-xs text-[#F4F1EA]/65 hover:text-[#F4F1EA] disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] rounded-full px-2 py-1 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
          <span>Zurücksetzen</span>
        </button>
      </div>

      <div className="mt-4 space-y-4">
        {/* Format: Auto / 16:9 / 9:16 */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#F4F1EA]/75">Format</span>
            <span className="text-xs font-medium text-[var(--aura-accent)]">
              {resolvedOrientation === 'portrait' ? 'Hochformat · 9:16' : 'Querformat · 16:9'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
            {ORIENTATIONS.map((opt) => {
              const active = params.orientationMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isRecording}
                  onClick={() => onChange({ ...params, orientationMode: opt.value })}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--aura-accent-mid)',
                          borderColor: 'var(--aura-border-strong)',
                        }
                      : undefined
                  }
                  className={`py-1.5 text-xs font-medium rounded-full border transition-all tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
                    active
                      ? 'text-[#F4F1EA] shadow-sm'
                      : 'border-transparent text-[#F4F1EA]/70 hover:text-[#F4F1EA] hover:bg-white/[0.05]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Schleifendauer */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#F4F1EA]/75">Atemzyklus</span>
            <span className="tabular-nums text-[#F4F1EA]/55">{params.loopDuration} s</span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
            {DURATIONS.map((sec) => {
              const active = params.loopDuration === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  disabled={isRecording}
                  onClick={() => onChange({ ...params, loopDuration: sec })}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--aura-accent-mid)',
                          borderColor: 'var(--aura-border-strong)',
                        }
                      : undefined
                  }
                  className={`py-1.5 text-xs font-medium rounded-full border transition-all tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
                    active
                      ? 'text-[#F4F1EA] shadow-sm'
                      : 'border-transparent text-[#F4F1EA]/70 hover:text-[#F4F1EA] hover:bg-white/[0.05]'
                  }`}
                >
                  {sec} s
                </button>
              );
            })}
          </div>
        </div>

        {/* Rotations-Rhythmus */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#F4F1EA]/75">Umdrehungen</span>
            <span className="tabular-nums text-[#F4F1EA]/55">{params.rotationTurns}×</span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
            {TURNS.map((turn) => {
              const active = params.rotationTurns === turn;
              return (
                <button
                  key={turn}
                  type="button"
                  disabled={isRecording}
                  onClick={() => onChange({ ...params, rotationTurns: turn })}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--aura-accent-mid)',
                          borderColor: 'var(--aura-border-strong)',
                        }
                      : undefined
                  }
                  className={`py-1.5 text-xs font-medium rounded-full border transition-all tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)] ${
                    active
                      ? 'text-[#F4F1EA] shadow-sm'
                      : 'border-transparent text-[#F4F1EA]/70 hover:text-[#F4F1EA] hover:bg-white/[0.05]'
                  }`}
                >
                  {turn === 1 ? '1× Ruhig' : turn === 2 ? '2× Fließend' : '3× Tief'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Luminous Thread Sliders */}
        <div className="pt-1 space-y-3.5">
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="slider-rotation" className="text-[#F4F1EA]/75">
                Schicht-Dynamik
              </label>
              <span className="tabular-nums text-[#F4F1EA]/60">
                {Math.round(params.rotationIntensity * 100)} %
              </span>
            </div>
            <input
              id="slider-rotation"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={params.rotationIntensity}
              style={sliderFillStyle(params.rotationIntensity)}
              onChange={(e) =>
                onChange({ ...params, rotationIntensity: parseFloat(e.target.value) })
              }
              className="gallery-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="slider-infinite-zoom" className="text-[#F4F1EA]/75">
                Unendlicher Zoom
              </label>
              <span className="tabular-nums text-[#F4F1EA]/60">
                {Math.round(params.infiniteZoom * 100)} %
              </span>
            </div>
            <input
              id="slider-infinite-zoom"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={params.infiniteZoom}
              style={sliderFillStyle(params.infiniteZoom)}
              onChange={(e) =>
                onChange({ ...params, infiniteZoom: parseFloat(e.target.value) })
              }
              className="gallery-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="slider-colorflow" className="text-[#F4F1EA]/75">
                Fließende Farben
              </label>
              <span className="tabular-nums text-[#F4F1EA]/60">
                {Math.round(params.colorFlow * 100)} %
              </span>
            </div>
            <input
              id="slider-colorflow"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={params.colorFlow}
              style={sliderFillStyle(params.colorFlow)}
              onChange={(e) => onChange({ ...params, colorFlow: parseFloat(e.target.value) })}
              className="gallery-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="slider-breath" className="text-[#F4F1EA]/75">
                Atempuls
              </label>
              <span className="tabular-nums text-[#F4F1EA]/60">
                {Math.round(params.breathDepth * 100)} %
              </span>
            </div>
            <input
              id="slider-breath"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={params.breathDepth}
              style={sliderFillStyle(params.breathDepth)}
              onChange={(e) => onChange({ ...params, breathDepth: parseFloat(e.target.value) })}
              className="gallery-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor="slider-parallax" className="text-[#F4F1EA]/75">
                Parallax-Tiefe
              </label>
              <span className="tabular-nums text-[#F4F1EA]/60">
                {Math.round(params.parallaxDepth * 100)} %
              </span>
            </div>
            <input
              id="slider-parallax"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={params.parallaxDepth}
              style={sliderFillStyle(params.parallaxDepth)}
              onChange={(e) => onChange({ ...params, parallaxDepth: parseFloat(e.target.value) })}
              className="gallery-slider"
            />
          </div>
        </div>
      </div>

      {isRecording && (
        <p className="mt-3 text-[11px] leading-relaxed text-[var(--aura-accent)]">
          Format, Zyklus und Umdrehungen sind während der laufenden Aufnahme gesperrt.
        </p>
      )}
    </div>
  );
}
