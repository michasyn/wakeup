import type { CSSProperties } from 'react';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rgb(r: number, g: number, b: number): string {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;
}

/**
 * Computes smoothly breathing atmospheric UI color variables synchronized with the
 * painting cycle: midnight cobalt/cerulean during Spiegelung (phase 0/1) transitioning
 * organically into warm amber-gold during Inneres Licht (phase 0.5).
 */
export function computeAuraStyle(phase: number): CSSProperties {
  const p = ((phase % 1) + 1) % 1;
  const morph = 0.5 - 0.5 * Math.cos(p * Math.PI * 4); // 0 = Spiegelung, 1 = Inneres Licht

  // Luminous accent: moonlit sky-blue (#8EBBE8) -> warm sunlit gold (#ECC078)
  const accR = lerp(142, 236, morph);
  const accG = lerp(187, 192, morph);
  const accB = lerp(232, 120, morph);

  // Secondary chromatic harmony for luminous thread gradient
  const secR = lerp(110, 212, morph);
  const secG = lerp(152, 146, morph);
  const secB = lerp(218, 92, morph);

  // Dark tinted smoked glass surface: deep midnight indigo -> deep warm umber-obsidian
  const surfR = lerp(9, 20, morph);
  const surfG = lerp(14, 14, morph);
  const surfB = lerp(24, 11, morph);

  // Popover slightly richer glass backdrop for effortless reading legibility
  const popR = lerp(8, 17, morph);
  const popG = lerp(12, 12, morph);
  const popB = lerp(21, 10, morph);

  return {
    '--aura-accent': rgb(accR, accG, accB),
    '--aura-accent-soft': rgba(accR, accG, accB, 0.16),
    '--aura-accent-mid': rgba(accR, accG, accB, 0.28),
    '--aura-secondary': rgba(secR, secG, secB, 0.55),
    '--aura-border': rgba(accR, accG, accB, 0.24),
    '--aura-border-strong': rgba(accR, accG, accB, 0.44),
    '--aura-glow': rgba(accR, accG, accB, 0.26),
    '--aura-surface': rgba(surfR, surfG, surfB, 0.54),
    '--aura-popover': rgba(popR, popG, popB, 0.78),
  } as CSSProperties;
}
