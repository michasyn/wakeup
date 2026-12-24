import { Film, Repeat, Video } from 'lucide-react';
import type { LoopDuration, RecordingMode, ResolvedOrientation } from '../types';

interface RecordPopoverProps {
  loopDuration: LoopDuration;
  resolvedOrientation: ResolvedOrientation;
  isAudioEnabled: boolean;
  isSupported: boolean;
  onStartRecording: (mode: RecordingMode) => void;
}

export function RecordPopover({
  loopDuration,
  resolvedOrientation,
  isAudioEnabled,
  isSupported,
  onStartRecording,
}: RecordPopoverProps) {
  const ratioLabel = resolvedOrientation === 'portrait' ? '9:16' : '16:9';
  const resolutionLabel =
    resolvedOrientation === 'portrait' ? '1080 × 1920' : '1920 × 1080';

  return (
    <div
      role="dialog"
      aria-label={`${ratioLabel} Video aufnehmen`}
      className="max-w-[calc(100vw-2rem)] w-[300px] sm:w-[328px] rounded-2xl aura-popover backdrop-blur-2xl p-5 shadow-2xl text-[#F4F1EA]"
    >
      <div className="flex items-baseline justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <h2 className="text-base font-medium tracking-[-0.01em] text-[#F4F1EA]">
          Video festhalten
        </h2>
        <span className="text-xs text-[#F4F1EA]/55 tabular-nums">
          {ratioLabel} · {resolutionLabel}
        </span>
      </div>

      {!isSupported ? (
        <p className="mt-3.5 text-xs leading-relaxed text-[#F4F1EA]/75">
          Dein Browser unterstützt derzeit keine direkte Canvas-Videoaufnahme (MediaRecorder API).
        </p>
      ) : (
        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            onClick={() => onStartRecording('loop')}
            style={{
              backgroundColor: 'var(--aura-accent-soft)',
              borderColor: 'var(--aura-border-strong)',
            }}
            className="w-full text-left rounded-xl px-4 py-3.5 border hover:brightness-115 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
          >
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#F4F1EA]">
              <Repeat
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--aura-accent)' }}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>1 Endlosschleife aufnehmen</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-[#F4F1EA]/70 tabular-nums">
              Startet bei 0 % und endet exakt nach {loopDuration} s als nahtloser Loop (WebM).
            </p>
          </button>

          <button
            type="button"
            onClick={() => onStartRecording('free')}
            className="w-full text-left rounded-xl px-4 py-3.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aura-accent)]"
          >
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#F4F1EA]">
              <Video
                className="w-4 h-4 text-[#F4F1EA]/80 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>Freie Aufnahme starten</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-[#F4F1EA]/65">
              Läuft kontinuierlich weiter, bis du die Aufnahme manuell beendest.
            </p>
          </button>

          <div className="pt-1.5 flex items-center gap-2 text-[11px] text-[#F4F1EA]/55">
            <Film
              className="w-3.5 h-3.5 shrink-0 text-[#F4F1EA]/45"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>
              {isAudioEnabled
                ? 'Hintergrundmusik wird mit aufgenommen'
                : 'Stumme Aufnahme (Musik einschalten für Ton)'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
