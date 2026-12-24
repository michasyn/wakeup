export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexA; // Spiegelung (Dual silhouettes, portrait)
uniform sampler2D uTexB; // Inneres Licht (Single silhouette, 16:9 landscape)
uniform float uAspectA;
uniform float uAspectB;
uniform float uCanvasAspect;
uniform float uPhase;          // [0, 1) mathematically seamless loop phase
uniform float uRotationTurns;  // Integer full rotations per cycle (1, 2, or 3)
uniform float uRotation;       // 0.0 .. 1.5 layer swirl & sway intensity
uniform float uInfiniteZoom;   // 0.0 .. 1.5 serene infinite spin-zoom depth
uniform float uColorFlow;      // 0.0 .. 1.5 flowing painterly advection & luminescence
uniform float uBreath;         // 0.0 .. 1.5 organic breathing pulse depth
uniform vec2 uParallax;        // [-1, 1] damped mouse or mobile tilt vector
uniform float uParallaxDepth;  // 0.0 .. 1.5 user-adjustable parallax depth
uniform float uAudioPulse;     // 0.0 .. 1.0 smoothed musical breath energy
uniform float uReducedMotion;  // 0.0 or 1.0

uniform float uInteractiveAngle; // Pointer & touch-glide cumulative rotation offset (radians)
uniform float uInteractiveSpin;  // Smoothed interactive angular velocity (rad/s) for subtle core lean

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Lightweight hash & 2-octave value noise for soft cloud dissolves and organic feathering
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  float v = 0.62 * vnoise(p);
  v += 0.38 * vnoise(m * p * 2.03 + vec2(17.1, 31.7));
  return v;
}

float fbm3(vec2 p) {
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  float v = 0.54 * vnoise(p);
  p = m * p * 2.02 + vec2(17.1, 31.7);
  v += 0.30 * vnoise(p);
  p = m * p * 2.04 + vec2(43.2, 11.9);
  v += 0.16 * vnoise(p);
  return v;
}

// Seamless periodically rising & curling oil-paint cloud density (3 serene waves per master loop)
float risingPainterlyCloud(vec2 p, float loopAngle, float flowFactor) {
  float c1 = fract(uPhase * 3.0);
  float c2 = fract(uPhase * 3.0 + 0.5);
  float w2 = 0.5 + 0.5 * cos(c1 * TAU);

  vec2 swirlOrbit = vec2(cos(loopAngle), sin(loopAngle)) * 0.34;
  vec2 warp = vec2(
    fbm2(p * 3.5 + swirlOrbit + vec2(2.3, 5.1)),
    fbm2(p * 3.5 - swirlOrbit + vec2(8.7, 1.9))
  ) - 0.5;

  vec2 pWarped = p * 4.3 + warp * (0.88 + 0.36 * flowFactor);
  float crossDrift = sin(loopAngle + p.y * 2.4) * 0.24;
  vec2 drift1 = vec2(crossDrift, -(c1 - 0.5) * 1.45);
  vec2 drift2 = vec2(crossDrift, -(c2 - 0.5) * 1.45);

  float n1 = fbm3(pWarped + drift1);
  float n2 = fbm3(pWarped + drift2 + vec2(5.7, 3.1));
  return mix(n1, n2, w2);
}

// Ultra-soft C1 mirror fold with wide shoulder so rotated outer regions never form crease lines
float smoothMirror1D(float x) {
  float m = mod(x, 2.0);
  float tri = m < 1.0 ? m : 2.0 - m;
  float t = clamp(tri, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  float edgeMask = 1.0 - smoothstep(0.0, 0.24, min(t, 1.0 - t));
  float res = mix(t, s, edgeMask * 0.85);
  return clamp(res * 0.94 + 0.03, 0.022, 0.978);
}

vec2 smoothMirror(vec2 uv) {
  return vec2(smoothMirror1D(uv.x), smoothMirror1D(uv.y));
}

// Gentle, low-frequency divergence-free organic curl (free of geometric lobes or grid folds)
vec2 periodicCurl(vec2 p, float loopAngle) {
  vec2 orbit = vec2(cos(loopAngle), sin(loopAngle)) * 0.55;
  vec2 q = p * 1.85 + orbit;
  float s1 = sin(q.y + 0.45 * cos(q.x - loopAngle));
  float c1 = cos(q.x + 0.45 * sin(q.y + loopAngle));
  return vec2(s1, -c1) * 0.55;
}

// Sample Artwork A (Portrait dual-silhouette reflection) harmonized for both 16:9 and 9:16
vec3 sampleArtworkA(vec2 q, bool isOuterWing) {
  float portalScale = 0.73;
  vec2 qMapped = q;

  // Keep rotated outer background smoothly inside the lush painterly interior (avoiding 4-corner border folds)
  if (isOuterWing) {
    float r = length(q);
    float wingBlend = smoothstep(0.30, 0.68, r);
    vec2 qSqueezed = uCanvasAspect >= 1.0
      ? vec2(q.x * 0.66, q.y * 0.88)
      : q * 0.88;
    qMapped = mix(q, qSqueezed, wingBlend * 0.78);
  }

  vec2 uvA = (qMapped * portalScale) / vec2(uAspectA, 1.0) + vec2(0.492, 0.495);
  return texture(uTexA, smoothMirror(uvA)).rgb;
}

// Sample Artwork B (16:9 landscape inner light portal) harmonized for both 16:9 and 9:16
vec3 sampleArtworkB(vec2 q, bool isOuterWing) {
  vec2 qMapped = q;

  // Keep rotated outer background smoothly inside the lush painterly interior
  if (isOuterWing) {
    float r = length(q);
    float wingBlend = smoothstep(0.30, 0.68, r);
    vec2 qSqueezed = uCanvasAspect < 1.0
      ? vec2(q.x * 0.88, q.y * 0.66)
      : q * 0.88;
    qMapped = mix(q, qSqueezed, wingBlend * 0.78);
  }

  vec2 uvB = qMapped / vec2(uAspectB, 1.0) + vec2(0.482, 0.512);
  return texture(uTexB, smoothMirror(uvB)).rgb;
}

// Cohesive dual-phase painterly flow + seamless Shepard Infinite Spin Zoom:
// Uses raised-cosine (sin^2/cos^2) overlapping octaves so layers endlessly spiral outward
// with zero pops, zero seams, and zero extra texture lookups
vec3 sampleBlendedFlow(
  vec2 q,
  float morphMask,
  float loopAngle,
  float flowStrength,
  bool isOuter,
  float zoomSpan,
  float spiralSpan
) {
  float r = max(length(q), 0.0001);
  vec2 tangent = vec2(-q.y, q.x) / r;
  vec2 curl = periodicCurl(q, loopAngle);

  vec2 velocity = tangent * (0.015 + 0.009 * smoothstep(0.20, 0.58, r)) + curl * 0.014;
  velocity *= flowStrength;

  // Hard cohesion cap prevents ghosting/overlapping even at maximum slider modulation
  float speed = length(velocity);
  if (speed > 0.024) {
    velocity *= 0.024 / speed;
  }

  // Exact integer harmonic (3 serene zoom octaves per 64s loop -> 100% seamless loop)
  float cycles = zoomSpan > 0.001 ? 3.0 : 6.0;
  float f1 = fract(uPhase * cycles);
  float f2 = fract(uPhase * cycles + 0.5);
  float blend = 0.5 + 0.5 * cos(f1 * TAU);

  float d1 = f1 - 0.5;
  float d2 = f2 - 0.5;
  vec2 q1 = q - velocity * d1;
  vec2 q2 = q - velocity * d2;

  if (zoomSpan > 0.001) {
    q1 = rot2(d1 * spiralSpan) * (q1 * exp2(-d1 * zoomSpan));
    q2 = rot2(d2 * spiralSpan) * (q2 * exp2(-d2 * zoomSpan));
  }

  if (morphMask <= 0.002) {
    return mix(sampleArtworkA(q1, isOuter), sampleArtworkA(q2, isOuter), blend);
  }
  if (morphMask >= 0.998) {
    return mix(sampleArtworkB(q1, isOuter), sampleArtworkB(q2, isOuter), blend);
  }

  vec3 colA = mix(sampleArtworkA(q1, isOuter), sampleArtworkA(q2, isOuter), blend);
  vec3 colB = mix(sampleArtworkB(q1, isOuter), sampleArtworkB(q2, isOuter), blend);
  return mix(colA, colB, morphMask);
}

// Luminance-aware rising & curling oil-paint advection for the central portal:
// Bright cloud skies rise and billow richly while dark face contours stay clear and sculptural
vec3 sampleCorePainterlyClouds(
  vec2 q,
  float morphMask,
  float loopAngle,
  float flowStrength,
  float zoomSpan,
  float spiralSpan
) {
  // Sample local anchor luminance to modulate brushstroke mobility (sky flows richly, face stays crisp)
  vec3 anchorCol;
  if (morphMask <= 0.002) {
    anchorCol = sampleArtworkA(q, false);
  } else if (morphMask >= 0.998) {
    anchorCol = sampleArtworkB(q, false);
  } else {
    anchorCol = mix(sampleArtworkA(q, false), sampleArtworkB(q, false), morphMask);
  }
  float anchorLuma = dot(anchorCol, vec3(0.299, 0.587, 0.114));
  float skyMobility = mix(0.22, 1.0, smoothstep(0.20, 0.58, anchorLuma));

  vec2 cloudCurl = periodicCurl(q * 1.45, loopAngle);
  vec2 upFlow = vec2(0.22 * sin(q.y * 5.0 + loopAngle * 2.0), 1.0) * 0.048;
  vec2 velocity = (upFlow + cloudCurl * 0.036) * flowStrength * skyMobility;

  float speed = length(velocity);
  if (speed > 0.056) {
    velocity *= 0.056 / speed;
  }

  // Exact integer harmonic (3 serene rising cloud octaves per 64s loop -> 100% seamless)
  float f1 = fract(uPhase * 3.0);
  float f2 = fract(uPhase * 3.0 + 0.5);
  float blend = 0.5 + 0.5 * cos(f1 * TAU);

  float d1 = f1 - 0.5;
  float d2 = f2 - 0.5;
  vec2 q1 = q - velocity * d1;
  vec2 q2 = q - velocity * d2;

  if (zoomSpan > 0.001) {
    q1 = rot2(d1 * spiralSpan) * (q1 * exp2(-d1 * zoomSpan));
    q2 = rot2(d2 * spiralSpan) * (q2 * exp2(-d2 * zoomSpan));
  }

  if (morphMask <= 0.002) {
    return mix(sampleArtworkA(q1, false), sampleArtworkA(q2, false), blend);
  }
  if (morphMask >= 0.998) {
    return mix(sampleArtworkB(q1, false), sampleArtworkB(q2, false), blend);
  }

  vec3 colA = mix(sampleArtworkA(q1, false), sampleArtworkA(q2, false), blend);
  vec3 colB = mix(sampleArtworkB(q1, false), sampleArtworkB(q2, false), blend);
  return mix(colA, colB, morphMask);
}

// Subtle meditative orbital light motes spiraling gently outward in perspective during Infinite Spin Zoom
float orbitalMotes(vec2 p, float loopAngle, float breathWave, float zoomStrength) {
  float r = length(p);
  if (r < 0.14 || r > 0.76) return 0.0;

  float radialFade = smoothstep(0.14, 0.26, r) * (1.0 - smoothstep(0.58, 0.76, r));
  float zoomMix = clamp(zoomStrength, 0.0, 1.0);
  float glow = 0.0;
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float seed = fract(fi * 0.6180339 + 0.13);
    float staticR = 0.27 + 0.34 * seed;

    // Logarithmic perspective radial expansion (exact 3 cycles per loop -> seamless)
    float zoomLife = fract(uPhase * 3.0 + seed);
    float zoomR = 0.15 * exp2(zoomLife * 2.28);
    float ringR = mix(staticR, zoomR, zoomMix);

    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float baseAng = fi * 2.3999632; // Golden angle distribution
    float spiralOffset = zoomLife * 1.15 * clamp(zoomStrength, 0.0, 1.5);
    float ang = baseAng + dir * (loopAngle + spiralOffset);

    float breatheR = ringR * (1.0 + 0.03 * breathWave * sin(fi * 1.7 + loopAngle * 2.0));
    vec2 motePos = vec2(cos(ang), sin(ang)) * breatheR;
    vec2 diff = p - motePos;
    float d2 = dot(diff, diff);
    if (d2 < 0.0018) {
      float depthScale = mix(1.0, 0.65 + 0.75 * zoomLife, zoomMix);
      float size = (0.0052 + 0.0046 * fract(fi * 0.371 + 0.2)) * depthScale;
      float lifeFade = mix(1.0, sin(zoomLife * PI), zoomMix);
      float twinkle = 0.55 + 0.45 * sin(loopAngle * 6.0 + fi * 2.3);
      glow += twinkle * lifeFade * smoothstep(size * 3.2, 0.0, sqrt(d2));
    }
  }
  return glow * radialFade;
}

void main() {
  // Normalize so the shorter axis always spans [-0.5, 0.5], keeping the central circular
  // portal identically proportioned in both 16:9 landscape and 9:16 portrait
  vec2 aspectScale = uCanvasAspect >= 1.0
    ? vec2(uCanvasAspect, 1.0)
    : vec2(1.0, 1.0 / max(uCanvasAspect, 0.001));
  vec2 p = (vUv - 0.5) * aspectScale;
  float r = length(p);
  float theta = atan(p.y, p.x);

  float motionScale = mix(1.0, 0.12, uReducedMotion);
  float audioPulse = clamp(uAudioPulse, 0.0, 1.0) * motionScale;
  float loopAngle = uPhase * TAU;
  float morphAngle = loopAngle * 2.0; // Two serene morph cycles per 64s rotation loop

  // Organic meditative breathing pulse (8 calm breaths per 64s loop = 8s inhale/exhale)
  float breathRaw = 0.78 * sin(morphAngle * 4.0) + 0.22 * sin(morphAngle * 2.0);
  float breath = breathRaw * uBreath * motionScale;

  // Subtle meditative floating parallax across the 3 concentric depth planes
  vec2 para = uParallax * clamp(uParallaxDepth, 0.0, 1.85) * motionScale;
  vec2 pBg = p + para * 0.018;
  vec2 pMidPlane = p - para * 0.008;
  vec2 pFg = p - para * 0.024;
  vec2 pMotes = p - para * 0.032;

  // Shared soft organic cloud field (powers both line-free cloud morph & smooth layer feathering)
  vec2 cloudOrbit = vec2(cos(morphAngle), sin(morphAngle)) * 0.30;
  float cloudField = fbm2(pMidPlane * 2.35 + cloudOrbit);

  // Completely soft, cloud-like dissolve between Artwork A (Spiegelung) and Artwork B (Inneres Licht)
  float morphBase = 0.5 - 0.5 * cos(morphAngle);
  float transitionEnvelope = sin(morphBase * PI);
  float morphMask = smoothstep(
    0.0,
    1.0,
    clamp(morphBase + (cloudField - 0.5) * 0.22 * transitionEnvelope, 0.0, 1.0)
  );

  // Breathing portal radius modulation (aligned to foreground portal plane)
  float rCore = length(pFg);
  float rBreath = rCore * (1.0 - 0.048 * breath - 0.018 * audioPulse);
  float rMidBreath = length(pMidPlane) * (1.0 - 0.048 * breath);

  // Smooth, continuous concentric layer masks (zero step discontinuities)
  float rotFactor = clamp(uRotation, 0.0, 1.85);
  float edgeNoise = (cloudField - 0.5) * 0.05;

  float coreMask = 1.0 - smoothstep(0.23, 0.38, rBreath + edgeNoise * 0.72);
  float midInner = smoothstep(0.21, 0.35, rMidBreath + edgeNoise);
  float midOuter = 1.0 - smoothstep(0.39, 0.62, rMidBreath - edgeNoise);
  float midMask = clamp(midInner * midOuter * (0.46 + 0.26 * rotFactor), 0.0, 0.86);

  vec3 col = vec3(0.0);

  float zoomStrength = clamp(uInfiniteZoom, 0.0, 1.5) * motionScale;

  // Only evaluate Layer 1 & Layer 2 outside the opaque inner silhouette core
  if (coreMask < 0.998) {
    if (midMask < 0.998) {
      float outerAngle = (-loopAngle * uRotationTurns + uInteractiveAngle) * motionScale;
      float outerSwayTwist = sin(loopAngle * 2.0) * 0.08 * smoothstep(0.2, 0.8, length(pBg)) * rotFactor * motionScale;
      vec2 pOuter = rot2(outerAngle + outerSwayTwist) * (pBg * (1.0 - 0.025 * breath));
      col = sampleBlendedFlow(
        pOuter,
        morphMask,
        morphAngle,
        (0.75 + 0.40 * uColorFlow) * motionScale,
        true,
        0.92 * zoomStrength,
        -0.44 * zoomStrength
      );
    }

    if (midMask > 0.002) {
      float midAngle = (loopAngle * uRotationTurns - uInteractiveAngle * 0.72) * motionScale;
      float midSway = -sin(loopAngle * 2.0) * 0.07 * rotFactor * motionScale;
      vec2 pMid = rot2(midAngle + midSway) * (pMidPlane * (1.0 - 0.048 * breath));
      vec3 midCol = sampleBlendedFlow(
        pMid,
        morphMask,
        morphAngle,
        (0.68 + 0.36 * uColorFlow) * motionScale,
        true,
        0.84 * zoomStrength,
        0.48 * zoomStrength
      );
      col = mix(col, midCol, midMask);
    }
  }

  // Only evaluate Layer 3 inside the feathered central portal iris
  if (coreMask > 0.002) {
    // Serene coprime harmonics strictly periodic in uPhase [0, 1):
    // - sideWave (1x per 64s loop): left silhouette glides smoothly to mirrored right and back
    // - figGroundWave (3x per 64s loop): calm painterly figure-ground polarity shift across both artworks
    float sideWave = 0.5 - 0.5 * cos(loopAngle);
    float sideEnv = sin(sideWave * PI);
    float mirrorMix = smoothstep(
      0.0,
      1.0,
      clamp(sideWave + (cloudField - 0.5) * 0.24 * sideEnv, 0.0, 1.0)
    );

    float figGroundRaw = 0.5 - 0.5 * cos(loopAngle * 3.0);
    float figGroundEnv = sin(figGroundRaw * PI);
    float portalContain = 1.0 - smoothstep(0.21, 0.34, rBreath + edgeNoise * 0.52);
    float figGroundMix = smoothstep(
      0.10,
      0.90,
      clamp(figGroundRaw + (cloudField - 0.5) * 0.18 * figGroundEnv, 0.0, 1.0)
    ) * portalContain * motionScale;

    float spinLean = clamp(uInteractiveSpin * 0.085, -0.18, 0.18) * motionScale;
    float coreSway = sin(loopAngle * 2.0) * 0.045 * rotFactor * motionScale + spinLean;
    float coreScale = 1.0 - 0.065 * breath - 0.042 * figGroundMix;
    vec2 pCore = rot2(coreSway) * (pFg * coreScale);

    // Taper horizontal glide toward portal boundary so the circular rim stays perfectly centered
    float driftFocus = (1.0 - smoothstep(0.16, 0.39, rCore)) * motionScale;
    float driftMag = 0.064 * driftFocus;
    float coreFlowStrength = (0.35 + 0.85 * uColorFlow) * motionScale;

    vec3 coreCol = vec3(0.0);
    float coreZoomSpan = 0.22 * zoomStrength;
    float coreSpiralSpan = 0.06 * zoomStrength;
    if (mirrorMix <= 0.002) {
      vec2 pLeft = pCore - vec2(sideWave * driftMag, 0.0);
      coreCol = sampleCorePainterlyClouds(pLeft, morphMask, loopAngle, coreFlowStrength, coreZoomSpan, coreSpiralSpan);
    } else if (mirrorMix >= 0.998) {
      vec2 pRight = vec2(-pCore.x, pCore.y) - vec2((1.0 - sideWave) * driftMag, 0.0);
      coreCol = sampleCorePainterlyClouds(pRight, morphMask, loopAngle, coreFlowStrength, coreZoomSpan, -coreSpiralSpan);
    } else {
      vec2 pLeft = pCore - vec2(sideWave * driftMag, 0.0);
      vec2 pRight = vec2(-pCore.x, pCore.y) - vec2((1.0 - sideWave) * driftMag, 0.0);
      vec3 leftCol = sampleCorePainterlyClouds(pLeft, morphMask, loopAngle, coreFlowStrength, coreZoomSpan, coreSpiralSpan);
      vec3 rightCol = sampleCorePainterlyClouds(pRight, morphMask, loopAngle, coreFlowStrength, coreZoomSpan, -coreSpiralSpan);
      coreCol = mix(leftCol, rightCol, mirrorMix);
    }

    // Painterly figure-ground reversal: invert luminance polarity into each artwork's native
    // shadow & light palette (midnight indigo / warm umber <-> celestial ivory / sunlit gold)
    if (figGroundMix > 0.002) {
      float coreLuma = dot(coreCol, vec3(0.299, 0.587, 0.114));
      vec3 coreChroma = coreCol - vec3(coreLuma);
      float normLuma = smoothstep(0.05, 0.92, coreLuma);
      float invLuma = 1.0 - normLuma;
      float sculptedInv = mix(invLuma, invLuma * invLuma * (3.0 - 2.0 * invLuma), 0.38);

      vec3 shadowTone = mix(vec3(0.045, 0.075, 0.145), vec3(0.075, 0.055, 0.088), morphMask);
      vec3 midTone = mix(vec3(0.24, 0.42, 0.62), vec3(0.62, 0.38, 0.21), morphMask);
      vec3 lightTone = mix(vec3(0.84, 0.90, 0.98), vec3(0.99, 0.86, 0.58), morphMask);

      vec3 invLow = mix(shadowTone, midTone, smoothstep(0.0, 0.52, sculptedInv));
      vec3 invCol = mix(invLow, lightTone, smoothstep(0.42, 1.0, sculptedInv));

      // Preserve delicate internal brushstroke chroma + luminous threshold shimmer along profile edge
      float contourEdge = 4.0 * normLuma * invLuma;
      vec3 edgeGlow = mix(vec3(0.16, 0.28, 0.44), vec3(0.36, 0.24, 0.10), morphMask);
      invCol = clamp(invCol + coreChroma * 0.32 + edgeGlow * contourEdge * 0.22, 0.0, 1.0);

      coreCol = mix(coreCol, invCol, figGroundMix * 0.92);
    }

    // Delicate rising painterly cloud wisps & warm sunlit brushstroke shimmer drifting softly over the portal
    float cloudVeilStrength = (0.28 + 0.72 * clamp(uColorFlow, 0.0, 1.5)) * motionScale;
    if (portalContain > 0.002 && cloudVeilStrength > 0.01) {
      float cCenter = risingPainterlyCloud(pCore, loopAngle, uColorFlow);
      float cLit = risingPainterlyCloud(pCore + vec2(0.022, 0.026), loopAngle, uColorFlow);
      float cloudPuff = smoothstep(0.44, 0.79, cCenter);
      float relief = clamp((cCenter - cLit) * 3.4 + 0.48, 0.0, 1.0);

      vec3 cloudShadow = mix(vec3(0.22, 0.35, 0.52), vec3(0.56, 0.35, 0.22), morphMask);
      vec3 cloudSun = mix(vec3(0.93, 0.92, 0.96), vec3(1.0, 0.87, 0.60), morphMask);
      // Harmonize sunlit warmth gently during figure-ground inversion
      cloudShadow = mix(cloudShadow, vec3(0.14, 0.22, 0.36), figGroundMix * 0.45);
      cloudSun = mix(cloudSun, vec3(0.98, 0.86, 0.64), figGroundMix * 0.35);

      vec3 veilCol = mix(cloudShadow, cloudSun, smoothstep(0.16, 0.88, relief));
      float rimGleam = smoothstep(0.50, 0.92, relief) * cloudPuff;
      vec3 warmGleamTint = mix(vec3(0.84, 0.88, 0.96), vec3(1.0, 0.82, 0.48), morphMask);

      float veilAlpha =
        portalContain *
        cloudPuff *
        clamp(
          (0.22 * cloudVeilStrength + 0.04 * (0.5 + 0.5 * breath) + 0.07 * audioPulse) *
            (1.0 - 0.16 * figGroundMix),
          0.0,
          0.38
        );

      coreCol = mix(coreCol, veilCol, veilAlpha);
      coreCol += warmGleamTint * rimGleam * portalContain * (0.085 * cloudVeilStrength + 0.05 * audioPulse);
    }

    col = coreMask >= 0.998 ? coreCol : mix(col, coreCol, coreMask);
  }

  // -------------------------------------------------------------------------
  // Soft Cloud-Tinted Chromatic Aura & Breathing Rim Luminescence (Zero Lobes)
  // -------------------------------------------------------------------------
  float portalRim = exp(-pow((rBreath - 0.335) / 0.082, 2.0));
  float softSweep = 0.5 + 0.5 * sin(theta - loopAngle);
  float organicGlowWave = mix(cloudField, softSweep, 0.35);

  vec3 warmAmber = vec3(0.95, 0.68, 0.34);
  vec3 deepCobalt = vec3(0.22, 0.52, 0.88);
  vec3 richCrimson = vec3(0.78, 0.24, 0.22);

  vec3 flowTint = mix(
    mix(deepCobalt, richCrimson, 0.5 + 0.5 * sin(theta + loopAngle)),
    warmAmber,
    mix(organicGlowWave * 0.52, 0.74 + 0.26 * organicGlowWave, morphMask)
  );

  // Subtle directional light catch along the tilted portal rim + musical light resonance
  float tiltLight = 1.0 + 0.18 * dot(normalize(pFg + vec2(0.0001)), para);
  float auraStrength = ((0.11 + 0.085 * (0.5 + 0.5 * breath)) * uColorFlow + 0.13 * audioPulse) * clamp(tiltLight, 0.75, 1.3);
  col += flowTint * portalRim * auraStrength;

  // Soft cloud-like chromatic drift across outer atmosphere (no geometric clover rays)
  float outerFlowGlow = smoothstep(0.28, 0.76, r) * cloudField;
  col = mix(col, col * (0.95 + 0.22 * flowTint), outerFlowGlow * (0.28 * uColorFlow + 0.08 * audioPulse));

  // Gentle breathing inner radiance around the silhouette gaze
  float innerGlow = exp(-pow(rBreath / 0.26, 2.0)) * ((0.04 + 0.05 * (0.5 + 0.5 * breath)) * uColorFlow + 0.085 * audioPulse);
  col += mix(vec3(0.32, 0.58, 0.85), vec3(0.98, 0.80, 0.45), morphMask) * innerGlow;

  // Whisper-soft endless expanding depth wave emerging from the portal rim (purely radial, zero lobes)
  if (zoomStrength > 0.01) {
    float zWave1 = fract(uPhase * 3.0);
    float zWave2 = fract(uPhase * 3.0 + 0.5);
    float rWave1 = 0.24 * exp2(zWave1 * 1.62);
    float rWave2 = 0.24 * exp2(zWave2 * 1.62);
    float ring1 = exp(-pow((rBreath - rWave1) / (0.065 + 0.055 * zWave1), 2.0)) * sin(zWave1 * PI);
    float ring2 = exp(-pow((rBreath - rWave2) / (0.065 + 0.055 * zWave2), 2.0)) * sin(zWave2 * PI);
    float depthWave = (ring1 + ring2) * (0.55 + 0.45 * cloudField);
    col += flowTint * depthWave * (0.085 * zoomStrength * (0.55 + 0.45 * uColorFlow) + 0.04 * audioPulse);
  }

  // Subtle orbiting golden & ivory light motes floating on closest plane
  float motes = orbitalMotes(pMotes, loopAngle + uInteractiveAngle * 0.55 * motionScale, breath, zoomStrength);
  col += mix(vec3(0.86, 0.90, 1.0), vec3(1.0, 0.84, 0.55), morphMask) * motes * (0.22 * uColorFlow + 0.16 * audioPulse);

  // Subtle dark-room vignette adapted to both landscape and portrait aspect ratios
  vec2 vigScale = uCanvasAspect >= 1.0 ? vec2(0.86, 1.12) : vec2(1.12, 0.86);
  float vignette = 1.0 - smoothstep(0.62, 1.08, length(p * vigScale));
  col *= mix(0.76, 1.0, vignette);

  // Gentle contrast & painterly saturation polish + soft highlight roll-off
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.0 + 0.12 * uColorFlow);
  col = col / (1.0 + col * 0.18);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.97));

  fragColor = vec4(col, 1.0);
}
`;
