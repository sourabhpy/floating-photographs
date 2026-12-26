"use client";

import { useEffect, useRef } from "react";
import { waterAudio } from "@/lib/waterAudio";

type BubblePhoto = {
  id: number;
  src: string;
  alt: string;
  focusY: number; // 0..1 vertical focal point for cover crop
  desktopRadius: number;
  mobileRadius: number;
};

const BUBBLE_PHOTOS: BubblePhoto[] = [
  {
    id: 1,
    src: "/photos/photo-1.jpg",
    alt: "Mountain sunset reflection",
    focusY: 0.45,
    desktopRadius: 152,
    mobileRadius: 96,
  },
  {
    id: 2,
    src: "/photos/photo-2.jpg",
    alt: "Misty emerald ridges",
    focusY: 0.45,
    desktopRadius: 132,
    mobileRadius: 86,
  },
  {
    id: 3,
    src: "/photos/photo-3.jpg",
    alt: "Starry coastal night",
    focusY: 0.45,
    desktopRadius: 144,
    mobileRadius: 92,
  },
  {
    id: 4,
    src: "/photos/photo-4.jpg",
    alt: "Golden desert dunes",
    focusY: 0.45,
    desktopRadius: 124,
    mobileRadius: 80,
  },
  {
    id: 5,
    src: "/photos/photo-5.jpg",
    alt: "Alpine lake morning",
    focusY: 0.45,
    desktopRadius: 148,
    mobileRadius: 94,
  },
  {
    id: 6,
    src: "/photos/photo-6.jpg",
    alt: "Twilight violet horizon",
    focusY: 0.45,
    desktopRadius: 140,
    mobileRadius: 88,
  },
  {
    id: 7,
    src: "/photos/photo-7.jpg",
    alt: "Sunlit valley hills",
    focusY: 0.45,
    desktopRadius: 140,
    mobileRadius: 88,
  },
];

const MAX_RIPPLES = 18;
const MAX_SCROLL_WAVES = 8;

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_quad; // -1..1
uniform vec2 u_res;
uniform vec2 u_center;
uniform vec2 u_halfSize;
uniform float u_angle;
out vec2 v_local;
out vec2 v_px;

void main() {
  v_local = a_quad;
  vec2 scaled = a_quad * (u_halfSize * 1.16);
  float c = cos(u_angle);
  float s = sin(u_angle);
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 px = u_center + rotated;
  v_px = px;
  vec2 ndc = (px / u_res) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_px;
uniform sampler2D u_tex;
uniform vec2 u_halfSize;
uniform vec2 u_caDir;
uniform float u_impulse;
uniform float u_time;
uniform float u_phase;
uniform vec4 u_ripples[${MAX_RIPPLES}];     // x, y, dirX, dirY
uniform vec4 u_rippleState[${MAX_RIPPLES}]; // strength, radius, age, initSpeed
uniform int u_rippleCount;
uniform vec4 u_scrollWaves[${MAX_SCROLL_WAVES}]; // amp, dirY, phase, frontY
uniform int u_scrollWaveCount;
out vec4 outColor;

void main() {
  vec2 pBase = v_local * 1.16;

  // Traveling fluid-trail ripples + speed-scaled circular expanding ring
  vec2 totalPush = vec2(0.0);
  vec2 totalDir = vec2(0.0);
  float totalWake = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    if (i >= u_rippleCount) break;
    vec4 rip = u_ripples[i];
    vec4 st = u_rippleState[i];
    vec2 toFrag = v_px - rip.xy;
    float d2 = dot(toFrag, toFrag);
    float sig = st.y;
    float maxRing = 26.0 + st.w * 52.0;
    float ringWidth = 3.6 + st.w * 3.0;
    float cutoff = max(sig * 3.0, maxRing + ringWidth * 3.0);
    if (d2 < cutoff * cutoff) {
      float dist = sqrt(d2);
      float g = exp(-d2 / (2.0 * sig * sig)) * st.x;
      float ringFront = min(maxRing, st.z * (42.0 + st.w * 55.0));
      float ringSig = sig * (1.35 + st.w * 0.9);
      float ringEnv = exp(-d2 / (2.0 * ringSig * ringSig)) * st.x;
      float ring = exp(-pow((dist - ringFront) / ringWidth, 2.0)) * ringEnv;
      vec2 radialDir = dist > 0.5 ? toFrag / dist : rip.zw;

      totalPush += rip.zw * (g * 13.0) + radialDir * (ring * 11.0);
      totalDir += (rip.zw * g + radialDir * ring);
      totalWake = max(totalWake, max(g, ring * 0.95));
    }
  }

  // Thin, multiple traveling scroll waves (no chromatic aberration on scroll waves)
  for (int i = 0; i < ${MAX_SCROLL_WAVES}; i++) {
    if (i >= u_scrollWaveCount) break;
    vec4 sw = u_scrollWaves[i];
    if (sw.x <= 0.005) continue;
    float bend = sin(v_px.x * 0.014 + sw.z) * 16.0;
    float d = (v_px.y - sw.w) + bend;
    float w = exp(-(d * d) / (2.0 * 16.0 * 16.0)) * sw.x;
    float rip = sin(d * 0.12 - sw.z * sw.y) * 0.65 + 0.35;
    vec2 dir = vec2(sin(v_px.x * 0.016 + sw.z) * 0.35, sw.y);
    totalPush += dir * (w * (160.0 + 140.0 * rip));
  }
  vec2 p = pBase - totalPush / max(vec2(1.0), u_halfSize);

  float boxAspect = u_halfSize.x / max(1.0, u_halfSize.y);
  vec2 b = vec2(boxAspect, 1.0);
  vec2 qPos = vec2(p.x * boxAspect, p.y);
  // Sharp rectangle corners (no border radius)
  vec2 dVec = abs(qPos) - b;
  float sdf = length(max(dVec, 0.0)) + min(max(dVec.x, dVec.y), 0.0);

  // Subtle organic edge-only wobble on the outer boundary
  float edgeZone = smoothstep(-0.18, 0.0, sdf);
  float edgeWobble = sin(u_time * 2.6 + u_phase + atan(p.y, p.x) * 3.0) * 0.0012
    + u_impulse * 0.0035 * sin(u_time * 14.0 + u_phase + dot(p, u_caDir) * 6.0);
  float wobbledSdf = sdf - edgeWobble * edgeZone;
  if (wobbledSdf > 0.0) discard;

  float edgeAlpha = smoothstep(0.0, -0.015, wobbledSdf);
  // 0.0 in the entire center/interior, ramping smoothly to 1.0 only near the outer edges
  float edgeMask = smoothstep(-0.20, -0.01, wobbledSdf);
  float r = length(p) * 0.7071;

  // Full-photo water undulation + gentle swirl across the entire print
  float globalFactor = 0.65 + 0.35 * edgeMask;
  float ripple = sin(p.x * 6.5 + p.y * 5.0 - u_time * 3.4 + u_phase) * (0.0038 + u_impulse * 0.010)
    + sin(r * 14.0 - u_time * 9.0 + u_phase) * (0.0022 + u_impulse * 0.011) * globalFactor;
  float swirlAngle = (0.012 + u_impulse * 0.055) * sin(u_time * 1.1 + u_phase) * globalFactor;
  float cs = cos(swirlAngle);
  float sn = sin(swirlAngle);
  vec2 swirledP = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
  vec2 refractedP = swirledP + u_caDir * (ripple * 0.65) + p * (ripple * 0.55);

  // Polaroid photo window: 6.5% left/right/top margins, 19% classic Polaroid bottom chin
  vec2 winMin = vec2(-0.87, -0.87);
  vec2 winMax = vec2(0.87, 0.62);
  vec2 photoUv = (refractedP - winMin) / (winMax - winMin);
  float inPhotoX = smoothstep(0.0, 0.008, photoUv.x) * smoothstep(1.0, 0.992, photoUv.x);
  float inPhotoY = smoothstep(0.0, 0.008, photoUv.y) * smoothstep(1.0, 0.992, photoUv.y);
  float inPhoto = inPhotoX * inPhotoY;

  vec2 uvCenter = clamp(photoUv, 0.002, 0.998);
  // Subtle full-photo optical chromatic aberration (stronger on edges/impact, very subtle in center)
  vec2 subtleCa = (p * (0.0018 + edgeMask * 0.0035) + u_caDir * (0.0012 + u_impulse * 0.006)) * globalFactor;
  vec3 c2 = vec3(
    texture(u_tex, clamp(uvCenter + subtleCa, 0.002, 0.998)).r,
    texture(u_tex, uvCenter).g,
    texture(u_tex, clamp(uvCenter - subtleCa, 0.002, 0.998)).b
  );
  vec3 photoCol = c2;

  // Cursor & wave-originated circular ripples (no chromatic aberration from the scroll wave itself)
  if (totalWake > 0.005) {
    vec2 caAxis = length(totalDir) > 0.001 ? normalize(totalDir) : vec2(1.0, 0.0);
    float wakeAmt = min(1.0, totalWake);
    vec2 caShiftCursor = caAxis * (0.014 * wakeAmt);
    float rCol = texture(u_tex, clamp(uvCenter + caShiftCursor, 0.002, 0.998)).r;
    float bCol = texture(u_tex, clamp(uvCenter - caShiftCursor, 0.002, 0.998)).b;
    vec3 wakeCol = vec3(rCol, photoCol.g, bCol);

    vec2 micro = caAxis * (0.0045 * wakeAmt);
    vec3 softCol = (
      wakeCol +
      texture(u_tex, clamp(uvCenter + micro, 0.002, 0.998)).rgb +
      texture(u_tex, clamp(uvCenter - micro, 0.002, 0.998)).rgb
    ) / 3.0;
    wakeCol = mix(wakeCol, softCol, 0.28 * wakeAmt);
    photoCol = mix(photoCol, wakeCol, smoothstep(0.03, 0.13, totalWake));
  }

  // Strong Polaroid + panoramic analog film color grade:
  // Deep lifted matte blacks, vintage saturation fade, warm cream highlights, teal shadows & vignette
  float luma = dot(photoCol, vec3(0.299, 0.587, 0.114));
  vec3 graded = smoothstep(vec3(0.03), vec3(0.96), photoCol);
  graded = mix(photoCol, graded, 0.62);
  graded = mix(vec3(luma), graded, 0.84);
  vec3 shadowTint = vec3(-0.034, 0.020, 0.046) * (1.0 - smoothstep(0.0, 0.55, luma));
  vec3 highlightTint = vec3(0.065, 0.036, -0.048) * smoothstep(0.38, 1.0, luma);
  graded = graded * 0.86 + vec3(0.068, 0.062, 0.072) + shadowTint + highlightTint;
  // Panoramic wide-angle horizontal light falloff + classic Polaroid corner vignette
  float horizFalloff = 1.0 - pow(abs(uvCenter.x - 0.5) * 2.0, 2.0) * 0.22;
  float vig = (1.0 - dot(uvCenter - 0.5, uvCenter - 0.5) * 0.34) * horizFalloff;
  float grain = (fract(sin(dot(v_px, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.038;
  photoCol = clamp(graded * vig + grain, 0.0, 1.0);

  // White Polaroid paper frame with subtle paper texture, outer hairline & inner cutout shadow
  float paperGrain = (fract(sin(dot(v_px * 0.7, vec2(91.3, 47.2))) * 29431.7) - 0.5) * 0.012;
  vec3 frameCol = vec3(0.976, 0.970, 0.956) + paperGrain;
  float outerStroke = smoothstep(-0.035, 0.0, wobbledSdf);
  frameCol *= mix(1.0, 0.89, outerStroke);
  float innerRecess = smoothstep(-0.025, 0.012, min(min(photoUv.x, 1.0 - photoUv.x), min(photoUv.y, 1.0 - photoUv.y)));
  frameCol *= mix(0.92, 1.0, innerRecess);

  vec3 finalCol = mix(frameCol, photoCol, inPhoto);

  // Subtle water-surface sheen strictly on the outer border
  float iridPhase = r * 4.5 + atan(p.y, p.x) * 2.0 + u_time * 0.8 + u_phase;
  vec3 irid = 0.5 + 0.5 * cos(iridPhase + vec3(0.0, 2.1, 4.2));
  finalCol = mix(finalCol, finalCol * 0.96 + irid * 0.14, edgeMask * (0.08 + u_impulse * 0.14));

  outColor = vec4(finalCol * edgeAlpha, edgeAlpha);
}`;

const TANK_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_quad;
uniform vec2 u_res;
out vec2 v_px;
void main() {
  v_px = (a_quad * 0.5 + 0.5) * u_res;
  v_px.y = u_res.y - v_px.y;
  gl_Position = vec4(a_quad, 0.0, 1.0);
}`;

const TANK_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_px;
uniform vec2 u_res;
uniform vec4 u_ripples[${MAX_RIPPLES}];     // x, y, dirX, dirY
uniform vec4 u_rippleState[${MAX_RIPPLES}]; // strength, radius, age, initSpeed
uniform int u_rippleCount;
uniform vec4 u_scrollWaves[${MAX_SCROLL_WAVES}]; // amp, dirY, phase, frontY
uniform int u_scrollWaveCount;
uniform float u_time;
uniform float u_isDark;
uniform int u_pass; // 0 = inner base wall (under cards), 1 = outer glass rim & waves (over cards)
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

vec3 singleWaveBand(vec2 px, vec4 w, out float outAlpha) {
  if (w.x <= 0.005) {
    outAlpha = 0.0;
    return vec3(0.0);
  }
  float bend = sin(px.x * 0.014 + w.z * w.y) * 16.0;
  float dist = (px.y - w.w) + bend;
  float env = min(1.4, w.x);
  // Thin, crisp achromatic water wave crest
  float crest = exp(-pow(dist / 8.5, 2.0));
  outAlpha = crest * env * 0.30;
  return vec3(0.88, 0.95, 1.0);
}

void main() {
  vec2 halfBox = u_res * 0.5;
  vec2 p = v_px - halfBox;
  float cornerR = u_res.x < 640.0 ? 64.0 : 96.0;
  vec2 dVec = abs(p) - (halfBox - vec2(cornerR));
  float sdf = length(max(dVec, 0.0)) + min(max(dVec.x, dVec.y), 0.0) - cornerR;
  if (sdf > 0.0) discard;

  float dIn = -sdf;
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // Pass 0: Sloped inner glass wall, inner base border & organic glass bottom texture (drawn UNDER the cards)
  if (u_pass == 0) {
    if (dIn >= 14.0) {
      // Underwater ripples & scroll waves refract the bottom of the container
      vec2 totalPush = vec2(0.0);
      vec2 totalDir = vec2(0.0);
      float totalWake = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i >= u_rippleCount) break;
        vec4 rip = u_ripples[i];
        vec4 st = u_rippleState[i];
        vec2 toFrag = v_px - rip.xy;
        float d2 = dot(toFrag, toFrag);
        float sig = st.y;
        float maxRing = 26.0 + st.w * 52.0;
        float ringWidth = 3.6 + st.w * 3.0;
        float cutoff = max(sig * 3.0, maxRing + ringWidth * 3.0);
        if (d2 < cutoff * cutoff) {
          float dist = sqrt(d2);
          float g = exp(-d2 / (2.0 * sig * sig)) * st.x;
          float ringFront = min(maxRing, st.z * (42.0 + st.w * 55.0));
          float ringSig = sig * (1.35 + st.w * 0.9);
          float ringEnv = exp(-d2 / (2.0 * ringSig * ringSig)) * st.x;
          float ring = exp(-pow((dist - ringFront) / ringWidth, 2.0)) * ringEnv;
          vec2 radialDir = dist > 0.5 ? toFrag / dist : rip.zw;

          totalPush += rip.zw * (g * 15.0) + radialDir * (ring * 13.0);
          totalDir += (rip.zw * g + radialDir * ring);
          totalWake = max(totalWake, max(g, ring * 0.95));
        }
      }
      for (int i = 0; i < ${MAX_SCROLL_WAVES}; i++) {
        if (i >= u_scrollWaveCount) break;
        vec4 sw = u_scrollWaves[i];
        if (sw.x <= 0.005) continue;
        float bend = sin(v_px.x * 0.014 + sw.z) * 16.0;
        float d = (v_px.y - sw.w) + bend;
        float w = exp(-(d * d) / (2.0 * 16.0 * 16.0)) * sw.x;
        float rip = sin(d * 0.12 - sw.z * sw.y) * 0.65 + 0.35;
        vec2 dir = vec2(sin(v_px.x * 0.016 + sw.z) * 0.35, sw.y);
        totalPush += dir * (w * (48.0 + 42.0 * rip));
      }

      float rippleEdgeAtten = smoothstep(14.0, 34.0, dIn);
      vec2 basePx = v_px - totalPush * (1.15 * rippleEdgeAtten);
      vec2 pRip = basePx - halfBox;
      vec2 dVecRip = abs(pRip) - (halfBox - vec2(cornerR));
      float dInRip = -(length(max(dVecRip, 0.0)) + min(max(dVecRip.x, dVecRip.y), 0.0) - cornerR);

      vec2 normP = normalize(pRip + vec2(0.0001));
      float lightBias = clamp(-normP.x * 0.35 - normP.y * 0.45, -0.5, 0.5);
      float ang = atan(pRip.y, pRip.x);
      vec2 perimVec = vec2(cos(ang), sin(ang)) * 6.0 + basePx * 0.018;
      float warp = (fbm(perimVec * 1.3) - 0.5) * 1.4 + (vnoise(perimVec * 4.2) - 0.5) * 0.6;
      float dW = dInRip + warp;

      float streakWhite = smoothstep(0.28, 0.76, fbm(perimVec * 2.1 + vec2(1.7, 3.1)));
      float streakDark = smoothstep(0.34, 0.80, fbm(perimVec * 1.8 + vec2(7.3, 2.4)));
      float clearZone = smoothstep(0.62, 0.92, fbm(perimVec * 1.1 + vec2(4.2, 8.9)));
      float blurSpread = mix(1.05, 2.2, fbm(perimVec * 1.6 + vec2(9.1, 5.2)));

      // Sloped inner wall & prominent glass base edge (14..66px)
      float wallZone = smoothstep(14.0, 20.0, dIn) * smoothstep(68.0, 52.0, dInRip);
      float outerBaseDark = exp(-pow((dW - 38.0) / (4.5 * blurSpread * 0.65), 2.0));
      float innerBevelDark = exp(-pow((dW - 44.5) / (2.6 * blurSpread * 0.55), 2.0));
      float innerBevelLight = exp(-pow((dW - 50.0) / (2.5 * blurSpread * 0.52), 2.0));
      float innerFloorRim = exp(-pow((dW - 56.5) / (3.4 * blurSpread * 0.6), 2.0));

      vec3 wallBaseTint = mix(vec3(0.90, 0.93, 0.94), vec3(0.06, 0.14, 0.26), u_isDark);
      vec3 wallDarkTint = mix(vec3(0.46, 0.52, 0.54), vec3(0.02, 0.06, 0.14), u_isDark);
      vec3 wallRimTint = mix(vec3(0.64, 0.70, 0.72), vec3(0.11, 0.25, 0.44), u_isDark);
      vec3 wallHighlightTint = mix(vec3(1.0, 1.0, 1.0), vec3(0.54, 0.80, 1.0), u_isDark);

      vec3 wallCol = mix(wallBaseTint, wallDarkTint, (outerBaseDark * 0.45 + innerBevelDark * 0.85) * (0.48 + 0.42 * streakDark - lightBias * 0.16));
      wallCol = mix(wallCol, wallRimTint, innerFloorRim * 0.55);
      wallCol = mix(wallCol, wallHighlightTint, clamp(innerBevelLight * (0.85 + 0.35 * streakWhite) + streakWhite * wallZone * 0.25, 0.0, 1.0));
      float wallAlpha = wallZone * (0.22 + outerBaseDark * 0.28 + innerBevelDark * 0.52 + innerBevelLight * 0.56 + innerFloorRim * 0.24) * mix(1.0, 0.65, clearZone);

      // Organic glass bottom texture inside the dish (refracted by underwater ripples)
      float baseMask = smoothstep(42.0, 58.0, dInRip);
      float baseFbm = fbm(basePx * 0.0085 + vec2(2.3, 5.7));
      float baseDetail = fbm(basePx * 0.024 + vec2(8.1, 1.4));
      float diagSheen = smoothstep(0.28, 0.78, sin((basePx.x * 0.004 + basePx.y * 0.006) + baseFbm * 2.8) * 0.5 + 0.5);
      float whiteHighlight = smoothstep(0.45, 0.85, baseFbm * 0.6 + diagSheen * 0.55);
      vec3 baseDark = mix(vec3(0.66, 0.72, 0.74), vec3(0.02, 0.05, 0.12), u_isDark);
      vec3 baseMid = mix(vec3(0.90, 0.93, 0.94), vec3(0.04, 0.10, 0.20), u_isDark);
      vec3 baseLight = mix(vec3(1.0, 1.0, 1.0), vec3(0.05, 0.12, 0.24), u_isDark);
      vec3 baseCol = mix(baseMid, baseDark, smoothstep(0.42, 0.82, baseFbm) * 0.55 + smoothstep(0.52, 0.88, baseDetail) * 0.28);
      baseCol = mix(baseCol, baseLight, whiteHighlight * mix(0.78, 0.25, u_isDark));
      float baseAlpha = baseMask * mix(0.10 + baseFbm * 0.08 + whiteHighlight * 0.16, 0.08 + baseFbm * 0.05, u_isDark);

      // Subtle underwater ripple caustic shimmer on the bottom of the container
      if (totalWake > 0.01) {
        float wakeAmt = min(1.0, totalWake) * rippleEdgeAtten;
        vec3 causticTint = mix(vec3(0.96, 0.99, 1.0), vec3(0.58, 0.84, 1.0), u_isDark);
        baseCol = mix(baseCol, causticTint, wakeAmt * 0.45);
        baseAlpha = max(baseAlpha, baseMask * wakeAmt * mix(0.20, 0.34, u_isDark));
      }

      col = mix(baseCol * baseAlpha, wallCol * wallAlpha, smoothstep(0.04, 0.30, wallAlpha));
      alpha = clamp(max(wallAlpha, baseAlpha), 0.0, mix(0.85, 0.92, u_isDark));
    }
    if (alpha <= 0.002) discard;
    outColor = vec4(col, alpha);
    return;
  }

  // Pass 1: Scroll waves + outer glass rim (drawn OVER the cards)
  if (dIn > 16.0 && u_scrollWaveCount > 0) {
    float maskIn = smoothstep(16.0, 38.0, dIn);
    for (int i = 0; i < ${MAX_SCROLL_WAVES}; i++) {
      if (i >= u_scrollWaveCount) break;
      float wAlpha = 0.0;
      vec3 wCol = singleWaveBand(v_px, u_scrollWaves[i], wAlpha);
      col += wCol * wAlpha * maskIn;
      alpha = max(alpha, wAlpha * maskIn);
    }
  }

  if (dIn < 22.0) {
    vec2 normP = normalize(p + vec2(0.0001));
    float lightBias = clamp(-normP.x * 0.35 - normP.y * 0.45, -0.5, 0.5);
    float ang = atan(p.y, p.x);
    vec2 perimVec = vec2(cos(ang), sin(ang)) * 6.0 + v_px * 0.018;
    // Keep dW exact (unwarped) so parallel white strokes are perfectly straight & round
    float dW = dIn;

    float streakWhite = smoothstep(0.32, 0.78, fbm(perimVec * 2.1 + vec2(1.7, 3.1)));
    float streakDark = smoothstep(0.38, 0.82, fbm(perimVec * 1.8 + vec2(7.3, 2.4)));
    float clearZone = smoothstep(0.55, 0.88, fbm(perimVec * 1.1 + vec2(4.2, 8.9)));
    float blurSpread = mix(1.2, 3.4, fbm(perimVec * 1.6 + vec2(9.1, 5.2)));

    float rimMask = smoothstep(23.0, 15.0, dIn);
    float outerEdge = smoothstep(2.4, 0.0, dIn);
    float band1 = exp(-pow((dW - 2.8) / (0.95 * blurSpread * 0.55), 2.0));
    float band2 = exp(-pow((dW - 6.2) / (1.3 * blurSpread * 0.65), 2.0));
    float band3 = exp(-pow((dW - 9.8) / (1.15 * blurSpread * 0.6), 2.0));
    float band4 = exp(-pow((dW - 13.6) / (1.3 * blurSpread * 0.65), 2.0));
    float band5 = exp(-pow((dW - 16.8) / (0.95 * blurSpread * 0.55), 2.0));

    float whiteParallel = clamp(band1 * 1.05 + band3 * 1.05 + band5 * 0.95, 0.0, 1.0);
    vec3 glassBase = mix(vec3(0.86, 0.89, 0.89), vec3(0.11, 0.24, 0.44), u_isDark);
    vec3 glassDark = mix(vec3(0.20, 0.25, 0.25), vec3(0.03, 0.09, 0.20), u_isDark);
    vec3 glassMid = mix(vec3(0.52, 0.58, 0.57), vec3(0.18, 0.39, 0.66), u_isDark);
    vec3 glassWhite = mix(vec3(1.0, 1.0, 1.0), vec3(0.56, 0.82, 1.0), u_isDark);

    vec3 rimCol = mix(glassBase, glassMid, (band2 * 0.8 + band4 * 0.65) * (0.45 + 0.65 * streakDark));
    rimCol = mix(rimCol, glassWhite, whiteParallel * (0.68 + 0.32 * streakWhite));
    rimCol = mix(rimCol, glassDark, outerEdge * (0.55 + 0.45 * streakDark));
    rimCol += mix(vec3(0.05, 0.06, 0.06), vec3(0.06, 0.10, 0.14), u_isDark) * lightBias;

    float rimActivity = mix(1.0, 0.55, clearZone);
    float rimAlpha = rimMask * rimActivity * clamp(0.36 + outerEdge * 0.55 + band2 * 0.38 * streakDark + whiteParallel * 0.72, 0.0, 0.96);

    col = mix(col, rimCol * rimAlpha, rimAlpha);
    alpha = max(alpha, rimAlpha);
  }

  if (alpha <= 0.002) discard;
  outColor = vec4(col, alpha);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

type SimBubble = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  halfW: number;
  halfH: number;
  angle: number;
  angVel: number;
  caX: number;
  caY: number;
  impulse: number;
  phase: number;
  lastRippleX: number;
  lastRippleY: number;
};

export default function FloatingPhotographs({
  id = "floating-photographs",
}: {
  id?: string;
}) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    const tvs = compileShader(gl, gl.VERTEX_SHADER, TANK_VERT_SRC);
    const tfs = compileShader(gl, gl.FRAGMENT_SHADER, TANK_FRAG_SRC);
    let tankProg: WebGLProgram | null = null;
    if (tvs && tfs) {
      const tp = gl.createProgram();
      if (tp) {
        gl.attachShader(tp, tvs);
        gl.attachShader(tp, tfs);
        gl.linkProgram(tp);
        if (gl.getProgramParameter(tp, gl.LINK_STATUS)) {
          tankProg = tp;
        } else {
          gl.deleteProgram(tp);
        }
      }
      gl.deleteShader(tvs);
      gl.deleteShader(tfs);
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const textures: (WebGLTexture | null)[] = BUBBLE_PHOTOS.map(() => null);
    const texAspects: number[] = BUBBLE_PHOTOS.map(() => 1);
    const images: HTMLImageElement[] = [];

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = section.clientWidth || window.innerWidth;
    let height = section.clientHeight || Math.round(window.innerHeight * 0.8);
    const isMobile = () => width < 640;

    const UNIFORM_DESKTOP_SIZE = 138;
    const UNIFORM_MOBILE_SIZE = 72; // 20% smaller than previous mobile sizing
    const MAX_IDLE_ANGLE = Math.PI / 6; // +/- 30 degrees max when free-floating
    const MAX_GRAB_ANGLE = MAX_IDLE_ANGLE; // keep rotation within +/- 30 degrees even while grabbed

    const computeHalfSize = (idx: number) => {
      const areaSide = isMobile() ? UNIFORM_MOBILE_SIZE : UNIFORM_DESKTOP_SIZE;
      // Preserve natural photo aspect inside the Polaroid cutout (0.87w x 0.745h)
      const aspect = Math.max(0.45, Math.min(2.2, (texAspects[idx] || 1) * 0.856));
      return {
        halfW: Math.round(areaSide * Math.sqrt(aspect)),
        halfH: Math.round(areaSide / Math.sqrt(aspect)),
      };
    };

    const getRotatedBounds = (halfW: number, halfH: number, angle: number) => {
      const c = Math.abs(Math.cos(angle));
      const s = Math.abs(Math.sin(angle));
      return {
        extX: halfW * c + halfH * s,
        extY: halfW * s + halfH * c,
      };
    };

    const clampPos = (x: number, y: number, halfW: number, halfH: number, angle: number) => {
      const pad = 24;
      const { extX, extY } = getRotatedBounds(halfW, halfH, angle);
      const minX = Math.min(width * 0.5, extX + pad);
      const maxX = Math.max(width * 0.5, width - extX - pad);
      const minY = Math.min(height * 0.5, extY + pad);
      const maxY = Math.max(height * 0.5, height - extY - pad);
      let nx = Math.max(minX, Math.min(maxX, x));
      let ny = Math.max(minY, Math.min(maxY, y));

      // Also restrict all 4 rotated corners inside the rounded glass dish corners
      const cornerR = isMobile() ? 64 : 96;
      const maxCornerDist = Math.max(8, cornerR - pad);
      const innerHalfW = Math.max(0, width * 0.5 - cornerR);
      const innerHalfH = Math.max(0, height * 0.5 - cornerR);
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const signs: [number, number][] = [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ];
      for (let k = 0; k < 4; k++) {
        const lx = signs[k][0] * halfW;
        const ly = signs[k][1] * halfH;
        const cx = nx + (lx * c - ly * s);
        const cy = ny + (lx * s + ly * c);
        const px = cx - width * 0.5;
        const py = cy - height * 0.5;
        if (Math.abs(px) > innerHalfW && Math.abs(py) > innerHalfH) {
          const arcX = (px >= 0 ? 1 : -1) * innerHalfW;
          const arcY = (py >= 0 ? 1 : -1) * innerHalfH;
          const dx = px - arcX;
          const dy = py - arcY;
          const dist = Math.hypot(dx, dy);
          if (dist > maxCornerDist && dist > 0.001) {
            const push = dist - maxCornerDist;
            nx -= (dx / dist) * push;
            ny -= (dy / dist) * push;
          }
        }
      }
      return { x: nx, y: ny };
    };

    const bubbles: SimBubble[] = BUBBLE_PHOTOS.map((_, idx) => {
      const phase = (idx / BUBBLE_PHOTOS.length) * Math.PI * 2 + Math.random() * 0.4;
      const { halfW, halfH } = computeHalfSize(idx);
      const cols = 4;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = ((col + 0.5) / cols) * width + (idx % 2 === 0 ? -18 : 18);
      const y = ((row + 0.5) / 2) * height + (idx % 2 === 0 ? 14 : -14);
      const moveAngle = idx * 1.35 + 0.5;
      const speed = 30 + (idx % 3) * 12;
      const initRot = (Math.random() - 0.5) * (MAX_IDLE_ANGLE * 1.4);
      const clamped = clampPos(x, y, halfW, halfH, initRot);
      return {
        x: clamped.x,
        y: clamped.y,
        vx: Math.cos(moveAngle) * speed,
        vy: Math.sin(moveAngle) * speed,
        halfW,
        halfH,
        angle: initRot,
        angVel: (Math.random() - 0.5) * 0.14,
        caX: 0.7,
        caY: -0.7,
        impulse: 0.18,
        phase,
        lastRippleX: clamped.x,
        lastRippleY: clamped.y,
      };
    });

    BUBBLE_PHOTOS.forEach((photo, idx) => {
      const img = new window.Image();
      img.decoding = "async";
      img.onload = () => {
        const tex = gl.createTexture();
        if (!tex) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        textures[idx] = tex;
        texAspects[idx] = img.naturalWidth / Math.max(1, img.naturalHeight);
        const { halfW, halfH } = computeHalfSize(idx);
        bubbles[idx].halfW = halfW;
        bubbles[idx].halfH = halfH;
        const clamped = clampPos(bubbles[idx].x, bubbles[idx].y, halfW, halfH, bubbles[idx].angle);
        bubbles[idx].x = clamped.x;
        bubbles[idx].y = clamped.y;
      };
      img.src = photo.src;
      images.push(img);
    });

    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
      speed: 0,
      lastX: -9999,
      lastY: -9999,
      spawnX: -9999,
      spawnY: -9999,
      lastTime: performance.now(),
    };
    const ripples: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      dirX: number;
      dirY: number;
      strength: number;
      initSpeed: number;
      radius: number;
      age: number;
    }[] = [];
    const rippleVec4 = new Float32Array(MAX_RIPPLES * 4);
    const rippleStateVec4 = new Float32Array(MAX_RIPPLES * 4);
    let draggedIndex: number | null = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let grabLocalX = 0;
    let grabLocalY = 0;
    let dragTargetX = 0;
    let dragTargetY = 0;
    let lastGrabPtrX = 0;
    let lastGrabPtrY = 0;

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uCenter = gl.getUniformLocation(prog, "u_center");
    const uHalfSize = gl.getUniformLocation(prog, "u_halfSize");
    const uAngle = gl.getUniformLocation(prog, "u_angle");
    const uImpulse = gl.getUniformLocation(prog, "u_impulse");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uPhase = gl.getUniformLocation(prog, "u_phase");
    const uTex = gl.getUniformLocation(prog, "u_tex");
    const uCaDir = gl.getUniformLocation(prog, "u_caDir");
    const uRipples = gl.getUniformLocation(prog, "u_ripples");
    const uRippleState = gl.getUniformLocation(prog, "u_rippleState");
    const uRippleCount = gl.getUniformLocation(prog, "u_rippleCount");
    const uScrollWaves = gl.getUniformLocation(prog, "u_scrollWaves");
    const uScrollWaveCount = gl.getUniformLocation(prog, "u_scrollWaveCount");
    const tRes = tankProg ? gl.getUniformLocation(tankProg, "u_res") : null;
    const tRipples = tankProg ? gl.getUniformLocation(tankProg, "u_ripples") : null;
    const tRippleState = tankProg ? gl.getUniformLocation(tankProg, "u_rippleState") : null;
    const tRippleCount = tankProg ? gl.getUniformLocation(tankProg, "u_rippleCount") : null;
    const tScrollWaves = tankProg ? gl.getUniformLocation(tankProg, "u_scrollWaves") : null;
    const tScrollWaveCount = tankProg ? gl.getUniformLocation(tankProg, "u_scrollWaveCount") : null;
    const tTime = tankProg ? gl.getUniformLocation(tankProg, "u_time") : null;
    const tIsDark = tankProg ? gl.getUniformLocation(tankProg, "u_isDark") : null;
    const tPass = tankProg ? gl.getUniformLocation(tankProg, "u_pass") : null;

    let isDarkMode = document.documentElement.classList.contains("dark");
    const themeObserver = new MutationObserver(() => {
      isDarkMode = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const scrollWaveList: {
      amp: number;
      dirY: number;
      phase: number;
      frontY: number;
      bursted: boolean;
    }[] = [];
    const scrollWaveVec4 = new Float32Array(MAX_SCROLL_WAVES * 4);
    const scrollMeta = {
      lastY: typeof window !== "undefined" ? window.scrollY : 0,
      lastTime: performance.now(),
      lastSpawnTime: 0,
      lastSoundTime: 0,
      prevSign: 0,
      oscScore: 0,
    };

    const emitPhotoRipple = (
      px: number,
      py: number,
      vx: number,
      vy: number,
      strength: number,
    ) => {
      const spd = Math.hypot(vx, vy);
      if (spd < 1) return;
      if (ripples.length >= MAX_RIPPLES) ripples.shift();
      const dirX = vx / spd;
      const dirY = vy / spd;
      const clampedStrength = Math.min(1.15, Math.max(0.18, strength));
      ripples.push({
        x: px,
        y: py,
        vx: dirX * Math.min(340, spd * 0.45),
        vy: dirY * Math.min(340, spd * 0.45),
        dirX,
        dirY,
        strength: clampedStrength,
        initSpeed: clampedStrength * (0.7 + Math.random() * 0.5),
        radius: 11 + Math.random() * 9,
        age: 0,
      });
    };

    const spawnWallRipples = (wallY: number, reboundDirY: number, waveAmp: number) => {
      const count = 6 + Math.floor(Math.random() * 5); // 6 to 10 random ripples
      const usableW = Math.max(80, width - 64);
      for (let k = 0; k < count; k++) {
        if (ripples.length >= MAX_RIPPLES) ripples.shift();
        const rx = 32 + Math.random() * usableW;
        const ry = Math.max(28, Math.min(height - 28, wallY + reboundDirY * (8 + Math.random() * 28)));
        const angle = (reboundDirY > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (Math.random() - 0.5) * 1.1;
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        const randSize = 0.35 + Math.random() * 0.9;
        const strength = Math.min(1.2, Math.max(0.25, waveAmp * (0.55 + Math.random() * 0.6)));
        ripples.push({
          x: rx,
          y: ry,
          vx: dirX * (55 + Math.random() * 140) * strength,
          vy: dirY * (55 + Math.random() * 140) * strength,
          dirX,
          dirY,
          strength,
          initSpeed: strength * randSize,
          radius: 10 + Math.random() * 18,
          age: 0,
        });
      }
    };

    const handleResize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = section.clientWidth || window.innerWidth;
      height = section.clientHeight || Math.round(window.innerHeight * 0.8);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);

      // Reverse stacking order so the first photo renders on top
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const { halfW, halfH } = computeHalfSize(i);
        bubbles[i].halfW = halfW;
        bubbles[i].halfH = halfH;
        const clamped = clampPos(bubbles[i].x, bubbles[i].y, halfW, halfH, bubbles[i].angle);
        bubbles[i].x = clamped.x;
        bubbles[i].y = clamped.y;
      }
    };

    const draw = (tSec: number) => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);

      const count = Math.min(MAX_RIPPLES, ripples.length);
      for (let i = 0; i < count; i++) {
        const r = ripples[i];
        rippleVec4[i * 4 + 0] = r.x;
        rippleVec4[i * 4 + 1] = r.y;
        rippleVec4[i * 4 + 2] = r.dirX;
        rippleVec4[i * 4 + 3] = r.dirY;
        rippleStateVec4[i * 4 + 0] = r.strength;
        rippleStateVec4[i * 4 + 1] = r.radius;
        rippleStateVec4[i * 4 + 2] = r.age;
        rippleStateVec4[i * 4 + 3] = r.initSpeed;
      }

      const swCount = Math.min(MAX_SCROLL_WAVES, scrollWaveList.length);
      for (let i = 0; i < swCount; i++) {
        const sw = scrollWaveList[i];
        scrollWaveVec4[i * 4 + 0] = sw.amp;
        scrollWaveVec4[i * 4 + 1] = sw.dirY;
        scrollWaveVec4[i * 4 + 2] = sw.phase;
        scrollWaveVec4[i * 4 + 3] = sw.frontY;
      }

      if (tankProg) {
        gl.useProgram(tankProg);
        gl.uniform2f(tRes, width, height);
        if (count > 0) {
          gl.uniform4fv(tRipples, rippleVec4);
          gl.uniform4fv(tRippleState, rippleStateVec4);
        }
        gl.uniform1i(tRippleCount, count);
        if (swCount > 0) {
          gl.uniform4fv(tScrollWaves, scrollWaveVec4);
        }
        gl.uniform1i(tScrollWaveCount, swCount);
        gl.uniform1f(tTime, tSec);
        gl.uniform1f(tIsDark, isDarkMode ? 1.0 : 0.0);
        gl.uniform1i(tPass, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      gl.useProgram(prog);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, tSec);
      gl.uniform1i(uTex, 0);
      if (count > 0) {
        gl.uniform4fv(uRipples, rippleVec4);
        gl.uniform4fv(uRippleState, rippleStateVec4);
      }

      gl.uniform1i(uRippleCount, count);
      if (swCount > 0) {
        gl.uniform4fv(uScrollWaves, scrollWaveVec4);
      }
      gl.uniform1i(uScrollWaveCount, swCount);

      // Reverse stacking order so the first photo renders on top
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const tex = textures[i];
        if (!tex) continue;
        const b = bubbles[i];
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform2f(uCenter, b.x, b.y);
        gl.uniform2f(uHalfSize, b.halfW, b.halfH);
        gl.uniform1f(uAngle, b.angle);
        gl.uniform2f(uCaDir, b.caX, b.caY);
        gl.uniform1f(uImpulse, b.impulse);
        gl.uniform1f(uPhase, b.phase);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      if (tankProg) {
        gl.useProgram(tankProg);
        gl.uniform2f(tRes, width, height);
        gl.uniform1i(tRippleCount, 0);
        if (swCount > 0) {
          gl.uniform4fv(tScrollWaves, scrollWaveVec4);
        }
        gl.uniform1i(tScrollWaveCount, swCount);
        gl.uniform1f(tTime, tSec);
        gl.uniform1f(tIsDark, isDarkMode ? 1.0 : 0.0);
        gl.uniform1i(tPass, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    };

    let rafId = 0;
    let isVisible = true;
    let lastTime = performance.now();

    const step = (now: number) => {
      if (!isVisible || document.hidden) {
        rafId = 0;
        return;
      }
      const dt = reduceMotion ? 0 : Math.min(0.035, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      const tSec = now / 1000;

      const velDrag = Math.pow(0.92, dt * 60);
      const strengthDecay = Math.pow(0.972, dt * 60);
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vx *= velDrag;
        r.vy *= velDrag;
        r.age += dt;
        r.radius = Math.min(26, r.radius + dt * 9);
        r.strength *= strengthDecay;
        if (r.strength < 0.012) {
          ripples.splice(i, 1);
        }
      }
      pointer.speed *= Math.pow(0.92, dt * 60);
      if (pointer.speed < 0.005) pointer.speed = 0;

      // Update multiple thin scroll waves (speed scales with amplitude so slow scrolls stay gentle)
      for (let i = scrollWaveList.length - 1; i >= 0; i--) {
        const sw = scrollWaveList[i];
        sw.phase += dt * (4.0 + sw.amp * 4.5);
        const distLeft = sw.dirY < 0
          ? Math.max(0, sw.frontY - 26)
          : Math.max(0, height - 26 - sw.frontY);
        const slowFactor = Math.min(1, Math.max(0.16, distLeft / Math.max(120, height * 0.38)));
        sw.frontY += sw.dirY * (110 + sw.amp * 420) * slowFactor * dt;
        sw.amp *= Math.pow(0.972, dt * 60);

        if (!sw.bursted && ((sw.dirY < 0 && sw.frontY <= 36) || (sw.dirY > 0 && sw.frontY >= height - 36))) {
          sw.bursted = true;
          spawnWallRipples(sw.dirY < 0 ? 30 : height - 30, -sw.dirY, sw.amp);
          if (now - scrollMeta.lastSoundTime > 120) {
            waterAudio.triggerWaterWave(sw.amp * 0.75);
            scrollMeta.lastSoundTime = now;
          }
        }
        if (sw.frontY < -120 || sw.frontY > height + 120 || sw.amp < 0.005) {
          scrollWaveList.splice(i, 1);
        }
      }
      scrollMeta.oscScore *= Math.pow(0.94, dt * 60);

      if (!reduceMotion) {
        // Reverse stacking order so the first photo renders on top
      for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i];

          if (draggedIndex === i) {
            // Smooth, 5x gentler drag movement toward cursor target
            const dragEase = Math.min(1, dt * 6.5);
            const prevX = b.x;
            const prevY = b.y;
            const clamped = clampPos(dragTargetX, dragTargetY, b.halfW, b.halfH, b.angle);
            b.x += (clamped.x - b.x) * dragEase;
            b.y += (clamped.y - b.y) * dragEase;
            b.vx = ((b.x - prevX) / Math.max(0.004, dt)) * 0.22;
            b.vy = ((b.y - prevY) / Math.max(0.004, dt)) * 0.22;

            b.angle += b.angVel * dt;
            b.angVel *= Math.pow(0.91, dt * 60);
            if (b.angle > MAX_GRAB_ANGLE) {
              b.angle = MAX_GRAB_ANGLE;
              b.angVel = Math.min(0, b.angVel);
            } else if (b.angle < -MAX_GRAB_ANGLE) {
              b.angle = -MAX_GRAB_ANGLE;
              b.angVel = Math.max(0, b.angVel);
            }
            const finalClamped = clampPos(b.x, b.y, b.halfW, b.halfH, b.angle);
            b.x = finalClamped.x;
            b.y = finalClamped.y;
            b.impulse = Math.min(1, b.impulse + dt * 2.0);
            const dragDist = Math.hypot(b.x - b.lastRippleX, b.y - b.lastRippleY);
            if (dragDist >= 16) {
              const pSpeed = Math.hypot(b.vx, b.vy);
              const edgeX = b.x + (Math.random() - 0.5) * b.halfW * 0.9;
              const edgeY = b.y + (Math.random() - 0.5) * b.halfH * 0.9;
              emitPhotoRipple(edgeX, edgeY, b.vx, b.vy, Math.min(1.0, 0.25 + pSpeed / 260));
              b.lastRippleX = b.x;
              b.lastRippleY = b.y;
              if (pSpeed > 90 && now - scrollMeta.lastSoundTime > 160) {
                waterAudio.triggerWaterWave(Math.min(0.65, pSpeed / 420));
                scrollMeta.lastSoundTime = now;
              }
            }
            continue;
          }

          b.vx += Math.sin(tSec * 0.7 + b.phase) * 14 * dt;
          b.vy += Math.cos(tSec * 0.6 + b.phase * 1.3) * 14 * dt;

          // Free-floating rotation: smoothly return under +/-30 deg when released, otherwise drift within +/-30 deg
          if (Math.abs(b.angle) > MAX_IDLE_ANGLE) {
            const targetAngle = Math.max(-MAX_IDLE_ANGLE, Math.min(MAX_IDLE_ANGLE, b.angle));
            b.angle += (targetAngle - b.angle) * Math.min(1, dt * 4.5);
            b.angVel *= Math.pow(0.88, dt * 60);
          } else {
            b.angVel += (Math.sin(tSec * 0.42 + b.phase * 1.7) * 0.16 - b.angle * 0.25) * dt;
            b.angVel *= Math.pow(0.985, dt * 60);
            b.angVel = Math.max(-0.35, Math.min(0.35, b.angVel));
            b.angle += b.angVel * dt;
            if (b.angle > MAX_IDLE_ANGLE) {
              b.angle = MAX_IDLE_ANGLE;
              b.angVel = -Math.abs(b.angVel) * 0.5;
            } else if (b.angle < -MAX_IDLE_ANGLE) {
              b.angle = -MAX_IDLE_ANGLE;
              b.angVel = Math.abs(b.angVel) * 0.5;
            }
          }

          if (pointer.active) {
            const dx = b.x - pointer.x;
            const dy = b.y - pointer.y;
            const dist = Math.hypot(dx, dy);
            const pushRadius = Math.max(b.halfW, b.halfH) + 16 + pointer.speed * 32.5;
            if (dist > 0.5 && dist < pushRadius) {
              const strength = (1 - dist / pushRadius) * 440;
              b.vx += (dx / dist) * strength * dt;
              b.vy += (dy / dist) * strength * dt;
              b.angVel += ((dx * -pointer.y + dy * pointer.x) * 0.00015) * dt;
              b.impulse = Math.min(1, b.impulse + (1 - dist / pushRadius) * 0.22);
            }
          }

          const speed = Math.hypot(b.vx, b.vy);
          if (speed > 280) {
            b.vx = (b.vx / speed) * 280;
            b.vy = (b.vy / speed) * 280;
          } else if (speed < 20) {
            b.vx *= 1.02;
            b.vy *= 1.02;
          }
          b.vx *= Math.pow(0.985, dt * 60);
          b.vy *= Math.pow(0.985, dt * 60);

          b.x += b.vx * dt;
          b.y += b.vy * dt;

          // Moving photos shed subtle trailing water ripples
          const moveDist = Math.hypot(b.x - b.lastRippleX, b.y - b.lastRippleY);
          const curSpeed = Math.hypot(b.vx, b.vy);
          if (curSpeed > 52 && moveDist >= 34) {
            emitPhotoRipple(
              b.x + (Math.random() - 0.5) * b.halfW * 0.7,
              b.y + (Math.random() - 0.5) * b.halfH * 0.7,
              b.vx,
              b.vy,
              Math.min(0.75, curSpeed / 240),
            );
            b.lastRippleX = b.x;
            b.lastRippleY = b.y;
          }

          // Keep Polaroid prints strictly inside the outer glass dish walls (including rounded corners)
          const pad = 24;
          const { extX, extY } = getRotatedBounds(b.halfW, b.halfH, b.angle);
          const minX = Math.min(width * 0.5, extX + pad);
          const maxX = Math.max(width * 0.5, width - extX - pad);
          const minY = Math.min(height * 0.5, extY + pad);
          const maxY = Math.max(height * 0.5, height - extY - pad);
          if (b.x < minX) {
            b.x = minX;
            b.vx = Math.abs(b.vx) * 0.92;
            b.angVel += (Math.random() - 0.5) * 0.15;
            b.impulse = Math.min(1, b.impulse + 0.45);
          } else if (b.x > maxX) {
            b.x = maxX;
            b.vx = -Math.abs(b.vx) * 0.92;
            b.angVel += (Math.random() - 0.5) * 0.15;
            b.impulse = Math.min(1, b.impulse + 0.45);
          }
          if (b.y < minY) {
            b.y = minY;
            b.vy = Math.abs(b.vy) * 0.92;
            b.angVel += (Math.random() - 0.5) * 0.15;
            b.impulse = Math.min(1, b.impulse + 0.45);
          } else if (b.y > maxY) {
            b.y = maxY;
            b.vy = -Math.abs(b.vy) * 0.92;
            b.angVel += (Math.random() - 0.5) * 0.15;
            b.impulse = Math.min(1, b.impulse + 0.45);
          }
          const cornerClamped = clampPos(b.x, b.y, b.halfW, b.halfH, b.angle);
          if (cornerClamped.x !== b.x || cornerClamped.y !== b.y) {
            const pushX = cornerClamped.x - b.x;
            const pushY = cornerClamped.y - b.y;
            const pLen = Math.hypot(pushX, pushY) || 1;
            const nx = pushX / pLen;
            const ny = pushY / pLen;
            b.x = cornerClamped.x;
            b.y = cornerClamped.y;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.85 * vn * nx;
              b.vy -= 1.85 * vn * ny;
            }
          }

          if (speed > 2) {
            b.caX += (b.vx / speed - b.caX) * Math.min(1, dt * 8);
            b.caY += (b.vy / speed - b.caY) * Math.min(1, dt * 8);
          }
          b.impulse = Math.max(0.08, b.impulse - dt * 0.75);
        }

        // Gentle tendency to separate so cards don't stay stacked, while still allowing overlap in tight space
        // Reverse stacking order so the first photo renders on top
      for (let i = bubbles.length - 1; i >= 0; i--) {
          for (let j = i + 1; j < bubbles.length; j++) {
            const a = bubbles[i];
            const b = bubbles[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const isGrabPair = draggedIndex === i || draggedIndex === j;
            const cushion = isGrabPair ? 16 : 6;
            const overlapX = a.halfW + b.halfW + cushion - Math.abs(dx);
            const overlapY = a.halfH + b.halfH + cushion - Math.abs(dy);
            if (overlapX > 0 && overlapY > 0) {
              const sepLen = Math.hypot(dx, dy);
              const rx = sepLen > 1 ? dx / sepLen : Math.cos(a.phase);
              const ry = sepLen > 1 ? dy / sepLen : Math.sin(a.phase);
              const overlapRatio = Math.min(1.5, Math.min(overlapX, overlapY) / Math.max(40, Math.min(a.halfW, a.halfH)));

              if (isGrabPair) {
                const other = draggedIndex === i ? b : a;
                const sign = draggedIndex === i ? 1 : -1;
                const smoothEase = Math.min(0.18, dt * 5.5);
                other.x += rx * sign * Math.min(overlapX, overlapY) * smoothEase;
                other.y += ry * sign * Math.min(overlapX, overlapY) * smoothEase;
                const pushAccel = 360 * (0.4 + overlapRatio);
                other.vx += rx * sign * pushAccel * dt;
                other.vy += ry * sign * pushAccel * dt;
                other.impulse = Math.min(1, other.impulse + dt * 1.1);
                other.caX = rx * sign;
                other.caY = ry * sign;
              } else {
                // Soft repulsion force: cards can overlap when crowded, but naturally drift apart
                const softAccel = 110 * (0.25 + overlapRatio);
                a.vx -= rx * softAccel * dt;
                a.vy -= ry * softAccel * dt;
                b.vx += rx * softAccel * dt;
                b.vy += ry * softAccel * dt;
              }
            }
          }
        }
      }

      draw(tSec);
      rafId = requestAnimationFrame(step);
    };

    const start = () => {
      if (rafId === 0 && isVisible && !document.hidden) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(step);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = section.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const now = performance.now();
      if (pointer.active && pointer.lastX > -9000) {
        const dx = lx - pointer.lastX;
        const dy = ly - pointer.lastY;
        const dist = Math.hypot(dx, dy);
        const spawnDist = Math.hypot(lx - pointer.spawnX, ly - pointer.spawnY);
        if (dist > 1.5 && spawnDist >= 10) {
          const dtMove = Math.max(0.004, (now - pointer.lastTime) / 1000);
          const speedPx = Math.min(1800, dist / dtMove);
          const dirX = dx / dist;
          const dirY = dy / dist;
          const normSpeed = Math.min(1.25, speedPx / 700);
          if (ripples.length >= MAX_RIPPLES) {
            ripples.shift();
          }
          const initStrength = Math.max(0.22, normSpeed);
          ripples.push({
            x: lx,
            y: ly,
            vx: dirX * Math.min(520, speedPx * 0.38),
            vy: dirY * Math.min(520, speedPx * 0.38),
            dirX,
            dirY,
            strength: initStrength,
            initSpeed: initStrength,
            radius: 12 + Math.min(6, normSpeed * 4),
            age: 0,
          });
          pointer.spawnX = lx;
          pointer.spawnY = ly;
          pointer.speed = Math.max(pointer.speed, normSpeed);
        }
      } else {
        pointer.spawnX = lx;
        pointer.spawnY = ly;
      }
      pointer.lastX = lx;
      pointer.lastY = ly;
      pointer.lastTime = now;
      pointer.x = lx;
      pointer.y = ly;
      pointer.active = true;

      if (draggedIndex !== null) {
        const b = bubbles[draggedIndex];
        const moveDx = lx - lastGrabPtrX;
        const moveDy = ly - lastGrabPtrY;
        lastGrabPtrX = lx;
        lastGrabPtrY = ly;

        // 5x gentler rigid-body torque from lever arm when grabbed
        const c = Math.cos(b.angle);
        const s = Math.sin(b.angle);
        const leverX = grabLocalX * c - grabLocalY * s;
        const leverY = grabLocalX * s + grabLocalY * c;
        const inertia = Math.max(800, (b.halfW * b.halfW + b.halfH * b.halfH) * 0.28);
        const torque = leverX * moveDy - leverY * moveDx;
        const dAngVel = (torque / inertia) * 5.6;
        b.angVel = Math.max(-2.0, Math.min(2.0, b.angVel + dAngVel));
        b.angle = Math.max(-MAX_GRAB_ANGLE, Math.min(MAX_GRAB_ANGLE, b.angle + (torque / inertia) * 0.13));

        // Update smooth drag target for step() to ease toward
        const nc = Math.cos(b.angle);
        const ns = Math.sin(b.angle);
        const newLeverX = grabLocalX * nc - grabLocalY * ns;
        const newLeverY = grabLocalX * ns + grabLocalY * nc;
        dragTargetX = Number.isFinite(newLeverX) ? lx - newLeverX : lx + dragOffsetX;
        dragTargetY = Number.isFinite(newLeverY) ? ly - newLeverY : ly + dragOffsetY;
      }
    };

    const findPhotoAt = (lx: number, ly: number) => {
      // Match reversed draw order (index 0 is on top)
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        const dx = lx - b.x;
        const dy = ly - b.y;
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        const localX = dx * c - dy * s;
        const localY = dx * s + dy * c;
        if (Math.abs(localX) <= b.halfW && Math.abs(localY) <= b.halfH) {
          return i;
        }
      }
      return -1;
    };

    let touchGrabbingPhoto = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        touchGrabbingPhoto = false;
        return;
      }
      const t = e.touches[0];
      const rect = section.getBoundingClientRect();
      const lx = t.clientX - rect.left;
      const ly = t.clientY - rect.top;
      touchGrabbingPhoto = findPhotoAt(lx, ly) !== -1;
      if (touchGrabbingPhoto) {
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (touchGrabbingPhoto || draggedIndex !== null) {
        e.preventDefault();
      }
    };

    const onTouchEnd = () => {
      touchGrabbingPhoto = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = section.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const hitIdx = findPhotoAt(lx, ly);
      if (hitIdx !== -1) {
        const b = bubbles[hitIdx];
        draggedIndex = hitIdx;
        dragOffsetX = b.x - lx;
        dragOffsetY = b.y - ly;
        const dx = lx - b.x;
        const dy = ly - b.y;
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        grabLocalX = dx * c - dy * s;
        grabLocalY = dx * s + dy * c;
        dragTargetX = b.x;
        dragTargetY = b.y;
        lastGrabPtrX = lx;
        lastGrabPtrY = ly;
        try {
          section.setPointerCapture(e.pointerId);
        } catch {
          // ignore if pointer capture is unsupported
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggedIndex !== null) {
        draggedIndex = null;
        if (section.hasPointerCapture(e.pointerId)) {
          section.releasePointerCapture(e.pointerId);
        }
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) start();
      },
      { threshold: 0.01 },
    );
    observer.observe(section);

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(section);

    handleResize();
    start();

    const onWindowScroll = () => {
      if (!isVisible || reduceMotion) {
        scrollMeta.lastY = window.scrollY;
        return;
      }
      const now = performance.now();
      const curY = window.scrollY;
      const dy = curY - scrollMeta.lastY;
      const dtScroll = Math.max(0.008, (now - scrollMeta.lastTime) / 1000);
      scrollMeta.lastY = curY;
      scrollMeta.lastTime = now;

      if (Math.abs(dy) < 0.5) return;
      const sign = dy > 0 ? 1 : -1;
      const flipped = scrollMeta.prevSign !== 0 && sign !== scrollMeta.prevSign;
      if (flipped) {
        scrollMeta.oscScore = Math.min(4.0, scrollMeta.oscScore + 0.85);
      }
      scrollMeta.prevSign = sign;

      const speedPx = Math.abs(dy) / dtScroll;
      const rawIntensity = Math.min(1.4, speedPx / 1150);
      const shakeBoost = 1 + Math.min(1.0, scrollMeta.oscScore * 0.35);
      const effectiveIntensity = Math.min(2.0, rawIntensity * shakeBoost);
      const waveDirY = sign > 0 ? -1 : 1;
      const isSlowScroll = speedPx < 480 && scrollMeta.oscScore < 0.6;
      const sameDirExists = scrollWaveList.some((w) => w.dirY === waveDirY && w.amp > 0.05);

      // Slow scroll: keep only one mild wave; fast scroll or shake: emit wave train
      if (
        (!isSlowScroll && (flipped || now - scrollMeta.lastSpawnTime >= 95)) ||
        !sameDirExists
      ) {
        if (scrollWaveList.length >= MAX_SCROLL_WAVES) {
          scrollWaveList.shift();
        }
        scrollWaveList.push({
          amp: Math.max(isSlowScroll ? 0.12 : 0.25, effectiveIntensity),
          dirY: waveDirY,
          phase: Math.random() * Math.PI * 2,
          frontY: waveDirY < 0 ? height + 16 : -16,
          bursted: false,
        });
        scrollMeta.lastSpawnTime = now;
        if (now - scrollMeta.lastSoundTime > 110) {
          waterAudio.triggerWaterWave(effectiveIntensity);
          scrollMeta.lastSoundTime = now;
        }
      } else {
        const latest = scrollWaveList.findLast((w) => w.dirY === waveDirY);
        if (latest) {
          latest.amp = Math.min(2.0, Math.max(latest.amp, effectiveIntensity));
        }
      }

      const oppositeDir = -sign;
      const cardImpulse = (Math.abs(dy) * 0.55 + speedPx * 0.085) * shakeBoost;
      // Reverse stacking order so the first photo renders on top
      for (let i = bubbles.length - 1; i >= 0; i--) {
        if (draggedIndex === i) continue;
        const b = bubbles[i];
        const phaseOffset = 0.85 + 0.3 * Math.sin(b.phase);
        b.vy += oppositeDir * Math.min(360, cardImpulse) * phaseOffset * 0.45;
        b.vx += Math.sin(b.phase * 2.1 + now * 0.005) * Math.min(80, cardImpulse * 0.18);
        b.angVel += Math.cos(b.phase * 1.3) * Math.min(0.65, effectiveIntensity * 0.35);
        b.impulse = Math.min(1, b.impulse + effectiveIntensity * 0.35);
      }
    };

    window.addEventListener("scroll", onWindowScroll, { passive: true });
    section.addEventListener("touchstart", onTouchStart, { passive: false });
    section.addEventListener("touchmove", onTouchMove, { passive: false });
    section.addEventListener("touchend", onTouchEnd, { passive: true });
    section.addEventListener("touchcancel", onTouchEnd, { passive: true });
    section.addEventListener("pointermove", onPointerMove);
    section.addEventListener("pointerdown", onPointerDown);
    section.addEventListener("pointerup", onPointerUp);
    section.addEventListener("pointercancel", onPointerUp);
    section.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("scroll", onWindowScroll);
      section.removeEventListener("touchstart", onTouchStart);
      section.removeEventListener("touchmove", onTouchMove);
      section.removeEventListener("touchend", onTouchEnd);
      section.removeEventListener("touchcancel", onTouchEnd);
      section.removeEventListener("pointermove", onPointerMove);
      section.removeEventListener("pointerdown", onPointerDown);
      section.removeEventListener("pointerup", onPointerUp);
      section.removeEventListener("pointercancel", onPointerUp);
      section.removeEventListener("pointerleave", onPointerLeave);
      textures.forEach((t) => {
        if (t) gl.deleteTexture(t);
      });
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      if (tankProg) gl.deleteProgram(tankProg);
    };
  }, []);

  return (
    <section
      id={id}
      aria-label="Floating photo gallery"
      className="py-12 sm:py-16 px-6"
    >
      <div className="mx-auto max-w-6xl">
        {/* Programmatic borosilicate Pyrex glass dish water container */}
        <div
          ref={sectionRef}
          onContextMenu={(e) => e.preventDefault()}
          className="relative h-[68vh] min-h-[460px] max-h-[760px] w-full overflow-hidden rounded-[64px] sm:rounded-[96px] bg-gradient-to-b from-white/95 via-slate-50/75 to-white/90 dark:from-[#040d1a]/95 dark:via-[#020813]/98 dark:to-[#041022]/95 shadow-[12px_20px_44px_-12px_rgba(15,23,42,0.16),4px_8px_18px_-6px_rgba(15,23,42,0.08),inset_0_0_24px_rgba(148,163,184,0.18)] dark:shadow-[12px_20px_44px_-12px_rgba(0,0,0,0.88),inset_0_0_28px_rgba(56,189,248,0.10)] select-none"
        >
          <canvas
            ref={canvasRef}
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
            className="block h-full w-full cursor-grab active:cursor-grabbing touch-pan-y select-none"
          />
        </div>
      </div>
    </section>
  );
}
