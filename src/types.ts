const ASSET_BASE = import.meta.env.BASE_URL;

export const ARTWORK_REFLECTION_URL = `${ASSET_BASE}assets/aistudio/DALL_E_2025-09-05_20.52.45_-_A_surreal_image_titled__The_Shadow_Sides_of_the_Self___featuring_a_full_human_figure_in_a_circular_composition_where_the_shadow_side_forms_the_lower_h_0fbeba01.webp`;

export const ARTWORK_LIGHT_URL = `${ASSET_BASE}assets/aistudio/DALL_E_2025-09-05_20.52.39_-_A_surreal_image_titled__The_Shadow_Sides_of_the_Self___featuring_a_full_human_figure_in_a_circular_composition_where_the_shadow_side_forms_the_lower_h_246b07d5.webp`;

export const BACKGROUND_MUSIC_URL = `${ASSET_BASE}assets/aistudio/MICHASYN-wake-up2_eba18c95.mp3`;

export type LoopDuration = 40 | 64 | 96;
export type RotationTurns = 1 | 2 | 3;
export type OrientationMode = 'auto' | 'landscape' | 'portrait';
export type ResolvedOrientation = 'landscape' | 'portrait';
export type TiltSensorStatus = 'unsupported' | 'prompt' | 'active' | 'denied';
export type RecordingMode = 'loop' | 'free';
export type RecordingStatus = 'idle' | 'recording' | 'saving';

export interface AnimationParams {
  orientationMode: OrientationMode;
  loopDuration: LoopDuration;
  rotationTurns: RotationTurns;
  rotationIntensity: number; // 0.0 to 1.5
  infiniteZoom: number; // 0.0 to 1.5
  colorFlow: number; // 0.0 to 1.5
  breathDepth: number; // 0.0 to 1.5
  parallaxDepth: number; // 0.0 to 1.5
}

export const DEFAULT_ANIMATION_PARAMS: AnimationParams = {
  orientationMode: 'auto',
  loopDuration: 64,
  rotationTurns: 1,
  rotationIntensity: 1.0,
  infiniteZoom: 1.0,
  colorFlow: 1.0,
  breathDepth: 1.0,
  parallaxDepth: 1.0,
};

const STORAGE_KEY = 'innere-wirklichkeit:params:v1';

export function loadSavedParams(): AnimationParams {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ANIMATION_PARAMS;
    const parsed = JSON.parse(raw) as Partial<AnimationParams>;
    const validOrientation: OrientationMode =
      parsed.orientationMode === 'auto' ||
      parsed.orientationMode === 'landscape' ||
      parsed.orientationMode === 'portrait'
        ? parsed.orientationMode
        : DEFAULT_ANIMATION_PARAMS.orientationMode;

    // Migrate previous 20/32/48 durations smoothly to 40/64/96 for exact 50% slower rotation
    const rawDur = parsed.loopDuration as number | undefined;
    const validDuration: LoopDuration =
      rawDur === 40 || rawDur === 20
        ? 40
        : rawDur === 64 || rawDur === 32
          ? 64
          : rawDur === 96 || rawDur === 48
            ? 96
            : DEFAULT_ANIMATION_PARAMS.loopDuration;

    const validTurns: RotationTurns =
      parsed.rotationTurns === 1 || parsed.rotationTurns === 2 || parsed.rotationTurns === 3
        ? parsed.rotationTurns
        : DEFAULT_ANIMATION_PARAMS.rotationTurns;

    const clampParam = (val: unknown, fallback: number): number => {
      if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
      return Math.min(1.5, Math.max(0, val));
    };

    return {
      orientationMode: validOrientation,
      loopDuration: validDuration,
      rotationTurns: validTurns,
      rotationIntensity: clampParam(parsed.rotationIntensity, DEFAULT_ANIMATION_PARAMS.rotationIntensity),
      infiniteZoom: clampParam(parsed.infiniteZoom, DEFAULT_ANIMATION_PARAMS.infiniteZoom),
      colorFlow: clampParam(parsed.colorFlow, DEFAULT_ANIMATION_PARAMS.colorFlow),
      breathDepth: clampParam(parsed.breathDepth, DEFAULT_ANIMATION_PARAMS.breathDepth),
      parallaxDepth: clampParam(parsed.parallaxDepth, DEFAULT_ANIMATION_PARAMS.parallaxDepth),
    };
  } catch {
    return DEFAULT_ANIMATION_PARAMS;
  }
}

export function saveParams(params: AnimationParams): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(params));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function getPhaseLabel(phase: number): string {
  // Two full Spiegelung <-> Inneres Licht morph cycles per master rotation loop
  const p = (((phase * 2) % 1) + 1) % 1;
  if (p < 0.16 || p >= 0.84) return 'Spiegelung';
  if (p < 0.36) return 'Wandel';
  if (p < 0.64) return 'Inneres Licht';
  return 'Integration';
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
