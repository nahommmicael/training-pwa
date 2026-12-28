import { galleryMaps, gallerySurface } from './gallery';
import * as T from 'three';
import maleAtlasUrl from './male-atlas.bin?url';
import femaleAtlasUrl from './female-atlas.bin?url';
import { classifyAtlasPoint, decodeAtlasMesh } from './maleAtlasMesh';
import { SingleModelCache } from './singleModelCache';
import { regionKeys, type Region } from './data';
import {
  clampWebGLPixelRatio,
  createRenderOnDemandController,
  releaseCanvasMemory,
} from './renderLifecycle';

// Normalized heat targets for smooth blackbody thermal heatmap:
// 0 = cool matte stone, 0.15 = subtle secondary warmth,
// 1 = ember (0.34), 2 = copper (0.58), 3 = amber (0.80), 4 = peak (1.0)
const HEAT_BY_LEVEL = [0, 0.34, 0.58, 0.8, 1.0] as const;
// Recovery nutzt bewusst eigene, von 0 verschiedene Stützwerte, damit Stufe 0
// („Belegt“, Kupfer) gerendert wird und NICHT über step(0.01, heat) auf grauen
// Basalt zurückfällt. Die Farben selbst kommen aus recoveryColor().
const RECOVER_BY_LEVEL = [0.12, 0.32, 0.52, 0.72, 0.92] as const;
const SUB_HEAT = 0.14;
const ATLAS_SCALE = 92;

// Linear light multipliers. Keep the basalt albedo neutral across themes.
const LIGHT_BY_STONE: Record<string, [number, number, number]> = {
  graphite: [0.96, 0.99, 1.04],
  beige: [1.13, 1.00, 0.85],
  rose: [1.12, 0.93, 0.98],
  blue: [0.83, 0.96, 1.18],
};

function readStoneTint(el: HTMLElement): [number, number, number] {
  const stone = el.closest('[data-stone]')?.getAttribute('data-stone') ?? 'graphite';
  return LIGHT_BY_STONE[stone] ?? LIGHT_BY_STONE.graphite;
}

function readRecBlue(el: HTMLElement): number {
  return el.closest('[data-stone]')?.getAttribute('data-stone') === 'blue' ? 1 : 0;
}

const atlasCache = new SingleModelCache<boolean, T.BufferGeometry>(async (female, signal) => {
  const response = await fetch(female ? femaleAtlasUrl : maleAtlasUrl, { signal });
  if (!response.ok) throw Error(`Failed to load ${female ? 'female' : 'male'} 3D mesh`);
  const buffer = await response.arrayBuffer();
  if (signal.aborted) throw new DOMException('Stale atlas request', 'AbortError');
  return decodeAtlasMesh(buffer, female);
}, geometry => {
  geometry.dispose();
  // A stale resolved promise can outlive a canvas. Drop its CPU array references as well as GPU resources.
  for (const attribute of Object.keys(geometry.attributes)) geometry.deleteAttribute(attribute);
  geometry.setIndex(null);
});

export function clearAtlasBufferCache(): void {
  atlasCache.clear();
}

/** Verifies compiled shader programs so iOS WKWebView never silently renders an empty canvas. */
function hasShaderCompileFailure(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
): boolean {
  try {
    renderer.compile(scene, camera);
    const programs = renderer.info.programs;
    if (Array.isArray(programs)) {
      for (const prog of programs) {
        const diag = (prog as { diagnostics?: { runnable?: boolean } }).diagnostics;
        if (diag && diag.runnable === false) return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

const HEATMAP_GLSL_HELPERS = `
uniform highp sampler3D mineral;
uniform sampler2D gallery;
uniform float surfaceRoughness;
uniform float surfaceContrast;
uniform float studioShare;

float vnoise3(vec3 x) {
  return texture(mineral, (x + 0.5) / 64.).r;
}

vec3 hash33(vec3 p) {
  // Integer cell hash avoids platform-dependent sin() rounding on thin veins.
  uvec3 cell = uvec3(ivec3(p));
  cell = cell * 1664525u + 1013904223u;
  cell ^= cell.yzx * cell.zxy;
  cell ^= cell >> 16u;
  cell *= 2246822519u;
  return vec3(cell >> 8u) / 16777216.;
}

// Full 3x3x3 3D Voronoi edge distance (F2 - F1): 100% seamless across every axis
// (including y = 0 between upper & lower body — zero hard cuts or grid discontinuities).
float voronoiEdge3(vec3 x) {
  vec3 n = floor(x);
  vec3 f = fract(x);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int k = -1; k <= 1; k++) {
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = hash33(n + g) * 0.80 + 0.10;
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
  }
  return sqrt(f2) - sqrt(f1);
}

// Shared prestige material finish: Atelier Sculpture
// Refined stone substance (Basalt -> Obsidian) + seamless, calligraphic micro-veins
// (fwidth-normalized to ~0.9-1.2px hairlines with natural tapering & metallic grazing glint).
// Progression order: 0 Basalt -> 1 Jade -> 2 Bronze -> 3 Silber -> 4 Gold.
vec3 applyPrestigeFinish(
  vec3 surface,
  vec3 vObjPos,
  vec3 grainN,
  vec3 keyDir,
  vec3 rimDir,
  float stoneFine,
  float keyWrap,
  float facing,
  float fresnel,
  float roughSpec,
  float backRim,
  float activeTier,
  float heatDamp,
  float veinIntensity,
  float targetTier,
  float tierPulse,
  float rimMask
) {
  if (activeTier <= 0.5 && tierPulse <= 0.0) return surface;

  // 1. Progressive stone refinement: matte raw basalt -> deeper, richer satin obsidian
  float tierDepth = smoothstep(0.8, 4.0, activeTier) * heatDamp;
  vec3 refinedStone = pow(max(surface, vec3(0.0)), vec3(1.14)) * mix(0.94, 0.80, tierDepth);
  surface = mix(surface, refinedStone, tierDepth * 0.72);

  // 2. Calm anatomical zones: keep face/head, hands/wrists, and feet clean
  float headClear = 1.0 - smoothstep(0.55, 0.66, vObjPos.y);
  float footClear = smoothstep(-0.82, -0.68, vObjPos.y);
  float handClear = 1.0 - smoothstep(0.30, 0.39, abs(vObjPos.x)) * (1. - smoothstep(0.06, 0.22, vObjPos.y));
  float calmZone = headClear * footClear * handClear;

  // 3. Seamless 2-octave domain-warped 3D Voronoi -> selective, organic geological veins (no uniform spiderweb)
  vec3 warpCoarse = vec3(
    vnoise3(vObjPos * 3.0 + vec3(1.3, 4.7, 2.9)) - 0.5,
    vnoise3(vObjPos * 3.0 + vec3(5.8, 1.2, 6.4)) - 0.5,
    vnoise3(vObjPos * 3.0 + vec3(9.1, 3.6, 0.8)) - 0.5
  ) * 0.38;
  vec3 warpFine = vec3(
    vnoise3(vObjPos * 8.2 + vec3(3.1, 7.4, 2.2)) - 0.5,
    vnoise3(vObjPos * 8.2 + vec3(8.2, 2.5, 5.1)) - 0.5,
    vnoise3(vObjPos * 8.2 + vec3(4.6, 9.3, 1.4)) - 0.5
  ) * 0.095;
  float crackPrimary = voronoiEdge3(vObjPos * 3.05 + warpCoarse + warpFine);

  // Balanced asymmetric geological vein strata centered across BOTH legs & arms (never one empty side, never a spiderweb)
  float bandWarp = (vnoise3(vObjPos * 2.5 + vec3(3.7, 1.5, 6.2)) - 0.5) * 0.34;
  // Primary diagonal stratum: left arm/shoulder (-0.22,+0.18) -> torso -> right thigh & calf (+0.12,-0.45)
  float diagMain = abs(vObjPos.y + vObjPos.x * 1.75 + 0.20 + bandWarp);
  float bandMain = 1.0 - smoothstep(0.12, 0.42, diagMain);
  // Secondary quieter counter-stratum: left thigh (-0.12,-0.42) -> right waist -> right arm (+0.24,+0.14)
  float diagSub = abs(vObjPos.y - vObjPos.x * 1.55 + 0.23 - bandWarp * 0.85);
  float bandSub = (1.0 - smoothstep(0.10, 0.38, diagSub)) * 0.88;
  float zoneFlow = clamp(max(bandMain, bandSub) + 0.16 * vnoise3(vObjPos * 3.1 + vec3(1.9, 6.3, 4.1)), 0.0, 1.0);
  // Organic along-vein swell & fade (gentle enough that right leg & right arm keep crisp, refined accents)
  float fadeAlong = smoothstep(0.16, 0.74, vnoise3(vObjPos * 3.9 + vec3(5.1, 3.4, 2.7)));
  float taper = smoothstep(0.16, 0.76, vnoise3(vObjPos * 4.6 + vec3(6.2, 1.9, 8.4)));
  float presence = smoothstep(0.22, 0.82, zoneFlow) * mix(0.22, 1.0, pow(fadeAlong, 1.15));
  float widthVar = mix(0.56, 1.08, taper);

  float fw1 = clamp(fwidth(crackPrimary), 0.008, 0.023);
  float pxDist = crackPrimary / fw1;
  float hairPrimary =
    (1. - smoothstep(0.26 * widthVar, 1.32 * widthVar, pxDist)) *
    (1. - smoothstep(0.007, 0.033, crackPrimary)) *
    presence *
    mix(0.14, 1.0, taper);
  float crackMask = clamp(hairPrimary, 0.0, 1.0) * calmZone;

  // Delicate recessed micro-bevel (~1.8px) matching vein presence so faded segments leave zero ghost lines
  float bevel =
    (1. - smoothstep(0.82 * widthVar, 1.95 * widthVar, pxDist)) *
    (1. - smoothstep(0.014, 0.052, crackPrimary)) *
    presence *
    calmZone;
  float recessedLip = bevel * (1.0 - crackMask);

  // 4. Light-dependent metallic glint (catches key light on left and crisp rim gleam along the right shadow contour)
  vec3 halfKey = normalize(keyDir + vec3(0.0, 0.0, 1.0));
  vec3 halfRim = normalize(rimDir + vec3(0.0, 0.0, 1.0));
  float specKey = pow(max(0.0, dot(grainN, halfKey)), 22.0);
  float specRim = pow(max(0.0, dot(grainN, halfRim)), 10.0);
  float rimCatch = max(0.0, dot(grainN, rimDir));
  float glint = clamp(specKey * 0.92 + specRim * 1.05 + rimCatch * 0.36 + fresnel * 0.58, 0.0, 1.45);
  float veinTone = (0.70 + 0.34 * keyWrap + 0.28 * rimCatch + 1.02 * glint) * mix(0.86, 1.16, stoneFine);
  float sharpRim = pow(max(0.0, 1.0 - facing), 3.1) * rimMask;

  // Subtle upward bounce light from the precision pedestal ring onto lower calves/ankles
  float pedestalBounce = (1. - smoothstep(-0.94, -0.56, vObjPos.y)) * (1. - smoothstep(-0.55, 0.15, grainN.y)) * 0.16 * mix(0.12, 1.0, rimMask);

  // Under active heatmap muscles, veins recede almost completely so data stays 100% legible
  float veinDamp = heatDamp * heatDamp;
  float veinGain = clamp(veinIntensity, 0.0, 1.0) * 1.485;
  float baseLip = recessedLip * min(veinGain, 1.0);

  // Per-tier calibration at default veinIntensity = 0.35:
  // Jade 50%, Bronze 65%, Silber 50%, Gold 50%
  float sJade = 0.50 / 0.35;
  float sBronze = 0.65 / 0.35;
  float sSilver = 0.50 / 0.35;
  float sGold = 0.50 / 0.35;

  // Stufe 1 (Durchschnitt · Jade): gedecktes Museums-Jade in dunklem Basalt (klar abgegrenzt zu Silber)
  float w1 = smoothstep(0.5, 1.0, activeTier) * (1.0 - smoothstep(1.5, 2.0, activeTier));
  float vMask1 = clamp(crackMask * veinGain * sJade, 0.0, 1.0);
  float vLip1 = clamp(baseLip * sJade, 0.0, 1.0);
  vec3 jadeBright = vec3(0.47, 0.71, 0.63);
  vec3 jadeDeep = vec3(0.21, 0.39, 0.34);
  surface = mix(surface, surface * 0.68, vLip1 * 0.42 * w1 * veinDamp);
  vec3 jadeVein = mix(jadeDeep, jadeBright, clamp(0.28 + glint * 0.72, 0.0, 1.0)) * veinTone;
  surface = mix(surface, jadeVein, clamp(vMask1 * (0.48 + 0.30 * clamp(glint, 0.0, 1.0)), 0.0, 1.0) * w1 * veinDamp);
  surface += jadeBright * vMask1 * (0.06 + 0.16 * glint) * w1 * veinDamp;
  surface += jadeBright * (
    pow(max(0.0, stoneFine), 6.0) * keyWrap * 0.045 * heatDamp +
    sharpRim * 0.10 * heatDamp +
    pedestalBounce * 0.28 * heatDamp
  ) * w1;

  // Stufe 2 (Fortg. · Bronze): warmer, edler Basalt mit feinen Champagner-Bronze-Adern
  float w2 = smoothstep(1.5, 2.0, activeTier) * (1.0 - smoothstep(2.5, 3.0, activeTier));
  float vMask2 = clamp(crackMask * veinGain * sBronze, 0.0, 1.0);
  float vLip2 = clamp(baseLip * sBronze, 0.0, 1.0);
  vec3 bronzeBright = vec3(0.92, 0.71, 0.46);
  vec3 bronzeDeep = vec3(0.60, 0.42, 0.24);
  surface = mix(surface, surface * 0.62, vLip2 * 0.50 * w2 * veinDamp);
  vec3 bronzeVein = mix(bronzeDeep, bronzeBright, clamp(0.26 + glint * 0.74, 0.0, 1.0)) * veinTone;
  surface = mix(surface, bronzeVein, clamp(vMask2 * (0.50 + 0.34 * clamp(glint, 0.0, 1.0)), 0.0, 1.0) * w2 * veinDamp);
  surface += bronzeBright * vMask2 * (0.10 + 0.26 * glint) * w2 * veinDamp;
  surface += bronzeBright * (sharpRim * 0.12 + roughSpec * 0.045 + pedestalBounce * 0.32) * w2 * heatDamp;

  // Stufe 3 (Athletisch · Silber): tieferes Anthrazit, kühles Platin-Streiflicht & feine Silberadern
  float w3 = smoothstep(2.5, 3.0, activeTier) * (1.0 - smoothstep(3.5, 4.0, activeTier));
  float vMask3 = clamp(crackMask * veinGain * sSilver, 0.0, 1.0);
  float vLip3 = clamp(baseLip * sSilver, 0.0, 1.0);
  vec3 silverBright = vec3(0.93, 0.96, 1.00);
  vec3 silverDeep = vec3(0.62, 0.70, 0.80);
  surface = mix(surface, surface * 0.56, vLip3 * 0.58 * w3 * veinDamp);
  vec3 silverVein = mix(silverDeep, silverBright, clamp(0.28 + glint * 0.72, 0.0, 1.0)) * (veinTone * 1.04);
  surface = mix(surface, silverVein, clamp(vMask3 * (0.56 + 0.34 * clamp(glint, 0.0, 1.0)), 0.0, 1.0) * w3 * veinDamp);
  surface += silverBright * vMask3 * (0.12 + 0.30 * glint) * w3 * veinDamp;
  surface += silverBright * (sharpRim * 0.15 + backRim * 0.06 + roughSpec * 0.055 + pedestalBounce * 0.40) * w3 * heatDamp;

  // Stufe 4 (Elite · Gold): samtiger Obsidian, hauchfeine Champagner-Goldadern mit Glanz
  float w4 = smoothstep(3.5, 4.0, activeTier);
  float vMask4 = clamp(crackMask * veinGain * sGold, 0.0, 1.0);
  float vLip4 = clamp(baseLip * sGold, 0.0, 1.0);
  vec3 goldBright = vec3(1.00, 0.87, 0.48);
  vec3 goldDeep = vec3(0.75, 0.57, 0.24);
  surface = mix(surface, surface * 0.50, vLip4 * 0.64 * w4 * veinDamp);
  vec3 goldVein = mix(goldDeep, goldBright, clamp(0.30 + glint * 0.70, 0.0, 1.0)) * (veinTone * 1.12);
  surface = mix(surface, goldVein, clamp(vMask4 * (0.64 + 0.32 * clamp(glint, 0.0, 1.0)), 0.0, 1.0) * w4 * veinDamp);
  surface += goldBright * vMask4 * (0.16 + 0.38 * glint) * w4 * veinDamp;
  surface += goldBright * (sharpRim * 0.16 + backRim * 0.075 + specKey * 0.07 + pedestalBounce * 0.46) * w4 * heatDamp;

  // Illuminate only the existing mineral veins. No height-dependent band or extra noise pass.
  float pulseMask = clamp(crackMask * 2.8, 0.0, 1.0) * tierPulse;
  vec3 pulseMineral = targetTier > 3.5 ? goldBright : targetTier > 2.5 ? silverBright :
                      targetTier > 1.5 ? bronzeBright : targetTier > 0.5 ? jadeBright : vec3(0.55);
  surface = mix(surface, pulseMineral * 1.35, pulseMask * 0.88);
  surface += pulseMineral * pulseMask * 0.55;

  return surface;
}

// Linear-light emission at the secondary and four volume stops. Keep the
// studio reflection and let the stone's grain break up the warm core.
vec3 ember(vec3 surface, float h, float coverage, float key, float facing, float rock) {
  vec3 emberColor = mix(vec3(0.090, 0.021, 0.016), vec3(0.31, 0.052, 0.033), smoothstep(0.14, 0.34, h));
  emberColor = mix(emberColor, vec3(0.50, 0.148, 0.044), smoothstep(0.34, 0.58, h));
  emberColor = mix(emberColor, vec3(0.60, 0.270, 0.064), smoothstep(0.58, 0.80, h));
  emberColor = mix(emberColor, vec3(0.70, 0.465, 0.175), smoothstep(0.80, 1.0, h));
  float mask = smoothstep(0.015, 1., coverage);
  float glow = mask * (0.62 + 0.38 * mask) * smoothstep(0.0, 0.14, h);
  float relief = (0.45 + 0.32 * key + 0.23 * facing) * rock * mix(0.35, 1.0, vOcclusion);
  return surface * (1. - 0.24 * mask) + emberColor * glow * relief;
}

// Ruhige, matte Erholungs-/Readiness-Palette. Deutlich gedämpfter als thermalColor,
// damit ein komplett ausgeruhter Körper edel statt grell wirkt.
vec3 recoveryColor(float h) {
  vec3 c0 = vec3(0.659, 0.357, 0.235); // Stufe 0: Belegt (Kupfer)
  vec3 c1 = vec3(0.788, 0.561, 0.322); // Stufe 1: Müde
  vec3 c2 = vec3(0.467, 0.502, 0.541); // Stufe 2: Regenerierend
  vec3 c3 = mix(vec3(0.373, 0.612, 0.549), vec3(0.310, 0.659, 0.529), recBlue); // Stufe 3: Bereit
  vec3 c4 = mix(vec3(0.561, 0.839, 0.741), vec3(0.525, 0.851, 0.659), recBlue); // Stufe 4: Frisch
  vec3 col = mix(c0, c1, smoothstep(0.08, 0.30, h));
  col = mix(col, c2, smoothstep(0.30, 0.50, h));
  col = mix(col, c3, smoothstep(0.50, 0.70, h));
  col = mix(col, c4, smoothstep(0.70, 0.95, h));
  return col;
}
`;

/** WebGL2 zuerst, dann WebGL1 — ohne Performance-Caveat-Ablehnung (Android-Mittelklasse-GPUs). */
export function acquireWebGLContext(
  canvas: HTMLCanvasElement,
): WebGL2RenderingContext | WebGLRenderingContext | null {
  const attrs: WebGLContextAttributes = {
    alpha: true,
    antialias: true,
    powerPreference: 'default',
    failIfMajorPerformanceCaveat: false,
  };
  for (const kind of ['webgl2', 'webgl'] as const) {
    try {
      const ctx = canvas.getContext(kind, attrs) as
        | WebGL2RenderingContext
        | WebGLRenderingContext
        | null;
      if (ctx && !ctx.isContextLost()) return ctx;
    } catch {
      /* try next */
    }
  }
  return null;
}

function disposeWebGLRenderer(
  renderer: T.WebGLRenderer,
  releaseContext = false,
  canvas?: HTMLCanvasElement,
): void {
  try {
    renderer.renderLists?.dispose();
    renderer.dispose();
    if (releaseContext) renderer.forceContextLoss();
  } catch {
    /* ignore */
  }
  if (releaseContext) releaseCanvasMemory(canvas);
}

/** Fetch and decode the selected mesh once; no renderer or second model is retained. */
export function preloadAtlasBuffer(female: boolean): Promise<void> {
  return atlasCache.preload(female).then(() => undefined).catch(() => undefined);
}

export interface PreparedOnboardingReveal {
  start(): void;
  dispose(): void;
}

/** Prepare geometry, shaders and the first paint in the actual reveal canvas before activation. */
export function renderOnboardingReveal(
  canvas: HTMLCanvasElement,
  female: boolean,
  onFirstFrame: () => void,
  onFailure: () => void,
): PreparedOnboardingReveal {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => motion.matches;

  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  try {
    gl = acquireWebGLContext(canvas);
  } catch {
    gl = null;
  }
  if (!gl) {
    onFailure();
    return { start() {}, dispose() {} };
  }

  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true });
  } catch {
    onFailure();
    return { start() {}, dispose() {} };
  }

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22, 1, 10, 1600);
  // Generous full-body framing (+8-9% breathing room top & bottom)
  camera.position.set(0, 4, 710);
  camera.lookAt(0, -4, 0);

  const zoneCount = regionKeys.length + 1;
  // Realistic balanced thermal levels (1..4) across the 18 anatomical muscle groups
  const revealLevels = regionKeys.map((_, i) => {
    const pattern = [4, 3, 3, 2, 2, 3, 4, 2, 2, 3, 1, 2, 1, 4, 3, 3, 2, 2];
    return female ? (i === 13 || i === 14 ? 4 : pattern[i % pattern.length]) : pattern[i % pattern.length];
  });
  const revealTargets = new Array<number>(zoneCount).fill(0);
  revealLevels.forEach((lvl, i) => {
    revealTargets[i + 1] = HEAT_BY_LEVEL[lvl] ?? 0.34;
  });

  const initialTint = readStoneTint(canvas);
  const maps = galleryMaps();
  const mat = new T.ShaderMaterial({
    uniforms: {
      ...maps.uniforms,
      surfaceRoughness: { value: 0.5 },
      surfaceContrast: { value: 1.0 },
      studioShare: { value: 0.0 },
      baseTint: { value: new T.Vector3(...initialTint) },
      waveProgress: { value: reduced() ? 0.72 : 0 },
      staticMode: { value: reduced() ? 1 : 0 },
      recBlue: { value: readRecBlue(canvas) },
      targetHeats: { value: revealTargets },
    },
    vertexShader: `
 attribute float occlusion;
 attribute vec3 muscleIdx;
 attribute vec3 muscleWt;
 uniform float targetHeats[${zoneCount}];
 uniform float waveProgress;
 uniform float staticMode;
 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vHeat;
 varying float vCoverage;

 vec2 zoneReveal(float idx, float weight) {
  int i = int(clamp(floor(idx + 0.5), 0.0, ${zoneCount - 1}.0));
  float targetH = targetHeats[i];
  // Silky overlapping per-muscle thermal bloom (scaled for calm 4.9s hold)
  float delay = (idx - 1.0) * 0.012;
  float lin = staticMode > 0.5 ? 1.0 : clamp((waveProgress - delay) / 0.44, 0.0, 1.0);
  float grow = lin * lin * (3.0 - 2.0 * lin);
  float smoothGrow = grow * grow * (3.0 - 2.0 * grow);
  // Hold the glowing atlas steadily, then settle gently near the end
  float tail = staticMode > 0.5 ? 0.88 : (1.0 - smoothstep(0.86, 1.0, waveProgress) * 0.22);
  float h = targetH * smoothGrow * tail;
  float mask = weight * step(0.01, targetH) * smoothGrow * tail;
  return vec2(h * mask, mask);
 }

 void main(){
  vOcclusion = occlusion;
  normalV = normalMatrix * normal;
  vObjPos = position;
  vec2 field = zoneReveal(muscleIdx.x, muscleWt.x)
             + zoneReveal(muscleIdx.y, muscleWt.y)
             + zoneReveal(muscleIdx.z, muscleWt.z);
  vHeat = field.x;
  vCoverage = field.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
 }`,
    fragmentShader: `
 uniform vec3 baseTint;
 uniform float recBlue;
 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vHeat;
 varying float vCoverage;
 ${HEATMAP_GLSL_HELPERS}
 void main(){
  ${gallerySurface}
  surface = surface / (1.0 + surface * 0.24);

  // Real per-muscle thermal heatmap glow (identical to in-app Muscle Atlas)
  if (vCoverage > 0.015) {
    surface = ember(surface, vHeat / vCoverage, vCoverage, keyWrap, facing, stoneTex);
  }

  gl_FragColor = vec4(surface, 1.0);
  #include <colorspace_fragment>
 }`,
  });

  const durationMs = 4900;
  let model: T.Mesh | null = null;
  let disposed = false;
  let finished = false;
  let requested = false;
  let prepared = false;
  let firstFrameSent = false;
  let frame = 0;
  let startTs = 0;

  const finishOnce = () => {
    if (finished || disposed) return;
    finished = true;
    onFailure();
  };

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    // 2x DPR cap keeps edges crisp while rendering 2.25x fewer fragment pixels than 3x for silky 60/120Hz
    renderer.setPixelRatio(clampWebGLPixelRatio(window.devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (reduced() && model) {
      try {
        renderer.render(scene, camera);
      } catch {
        finishOnce();
      }
    }
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const onContextLost = (e: Event) => {
    e.preventDefault();
    finishOnce();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const draw = (now: number) => {
    if (disposed || reduced()) return;
    if (!startTs) {
      startTs = now;
    }
    const elapsed = Math.max(0, now - startTs);
    const t = Math.min(1, elapsed / durationMs);
    // Quintic smoothstep: accelerates gently from stillness instead of snapping on frame 1
    const smooth = t * t * t * (t * (t * 6 - 15) + 10);

    camera.position.set(0, 4 * (1 - smooth), 710 + (748 - 710) * smooth);
    camera.lookAt(0, -4, 0);

    if (model) {
      model.rotation.y = -0.3 + (0.16 - -0.3) * smooth;
    }
    mat.uniforms.waveProgress.value = t;
    try {
      renderer.render(scene, camera);
    } catch {
      finishOnce();
      return;
    }

    if (t >= 1) return;
    frame = requestAnimationFrame(draw);
  };

  const begin = () => {
    if (!requested || !prepared || firstFrameSent || disposed || finished || !model) return;
    // This canvas is the same context that compiled and uploaded the mesh on the style screen.
    try {
      mat.uniforms.staticMode.value = reduced() ? 1 : 0;
      mat.uniforms.waveProgress.value = reduced() ? 0.72 : 0;
      if (reduced()) {
        model.rotation.y = 0.08;
        camera.position.set(0, 0, 748);
        camera.lookAt(0, -4, 0);
      }
      renderer.render(scene, camera);
      firstFrameSent = true;
      onFirstFrame();
    } catch { finishOnce(); return; }
    if (!reduced()) {
      startTs = 0;
      frame = requestAnimationFrame(draw);
    }
  };
  const lease = atlasCache.acquire(female, () => {
    if (model) scene.remove(model);
    model = null;
    prepared = false;
    cancelAnimationFrame(frame);
    finishOnce();
  });
  lease.promise.then(geo => {
    if (disposed || finished) return;
    const mesh = new T.Mesh(geo, mat);
    mesh.scale.setScalar(ATLAS_SCALE);
    mesh.rotation.y = reduced() ? 0.08 : -0.3;
    model = mesh;
    scene.add(mesh);
    if (hasShaderCompileFailure(renderer, scene, camera)) { finishOnce(); return; }
    if (reduced()) {
      camera.position.set(0, 0, 748);
      camera.lookAt(0, -4, 0);
    }
    // compile alone does not upload vertex buffers; perform a real, hidden first render.
    renderer.render(scene, camera);
    prepared = true;
    begin();
  }).catch(() => finishOnce());

  return {
    start() { requested = true; begin(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      cancelAnimationFrame(frame);
      lease.release();
      model = null;
      maps.dispose();
      mat.dispose();
      scene.clear();
      disposeWebGLRenderer(renderer, true, canvas);
    },
  };
}

export function renderTierUpgradeReveal(
  canvas: HTMLCanvasElement,
  female: boolean,
  fromTier: number,
  toTier: number,
  onDone: () => void,
  onPulse?: () => void,
): { dispose(): void } {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = acquireWebGLContext(canvas);
  if (!gl) {
    onDone();
    return { dispose() {} };
  }
  let renderer: T.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true });
  } catch {
    onDone();
    return { dispose() {} };
  }

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22, 1, 10, 2000);
  // Calm gallery framing matching OnboardingRevealOverlay: generous breathing room around the silhouette
  camera.position.set(0, 4, 710);
  camera.lookAt(0, -4, 0);

  const initialTint = readStoneTint(canvas);
  const clampedFrom = Math.max(0, Math.min(4, Math.round(fromTier)));
  const clampedTo = Math.max(0, Math.min(4, Math.round(toTier)));

  const maps = galleryMaps();
  const mat = new T.ShaderMaterial({
    uniforms: {
      ...maps.uniforms,
      surfaceRoughness: { value: 0.5 },
      surfaceContrast: { value: 1.0 },
      studioShare: { value: 0.0 },
      baseTint: { value: new T.Vector3(...initialTint) },
      recBlue: { value: readRecBlue(canvas) },
      prevPrestige: { value: clampedFrom },
      prestige: { value: clampedTo },
      prestigeWave: { value: reduced ? 1.0 : 0.0 },
    },
    vertexShader: `
 attribute float occlusion;
 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 void main(){
  vOcclusion = occlusion;
  normalV = normalMatrix * normal;
  vObjPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
 }`,
    fragmentShader: `
 uniform vec3 baseTint;
 uniform float recBlue;
 uniform float prevPrestige;
 uniform float prestige;
 uniform float prestigeWave;
 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 ${HEATMAP_GLSL_HELPERS}
 void main(){
  ${gallerySurface}
  float pulse = smoothstep(0.0, 0.20, prestigeWave) * (1.0 - smoothstep(0.28, 0.90, prestigeWave));
  float activeTier = mix(prevPrestige, prestige, smoothstep(0.12, 0.54, prestigeWave));
  surface = applyPrestigeFinish(
    surface, vObjPos, grainN, keyDir, rimDir,
    stoneFine, keyWrap, facing, fresnel, roughSpec, backRim,
    activeTier, 1.0, 0.25, prestige, pulse, 1.0
  );

  surface = surface / (1.0 + surface * 0.24);
  gl_FragColor = vec4(surface, 1.0);
  #include <colorspace_fragment>
 }`,
  });

  const DURATION_MS = 5400;
  let model: T.Mesh | null = null;
  let disposed = false;
  let finished = false;
  let frame = 0;
  let startTs = 0;
  let pulseStarted = false;
  let reducedTimer = 0;

  const finishOnce = () => {
    if (finished || disposed) return;
    finished = true;
    onDone();
  };

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(clampWebGLPixelRatio(window.devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (reduced && model) {
      try {
        renderer.render(scene, camera);
      } catch {
        finishOnce();
      }
    }
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const onContextLost = (e: Event) => {
    e.preventDefault();
    finishOnce();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const draw = (now: number) => {
    if (disposed) return;
    if (!startTs) startTs = now;
    const t = Math.min(1, Math.max(0, (now - startTs) / DURATION_MS));
    if (!pulseStarted && t >= 0.135) {
      pulseStarted = true;
      onPulse?.();
    }
    const smooth = t * t * t * (t * (t * 6 - 15) + 10);
    mat.uniforms.prestigeWave.value = t;
    camera.position.set(0, 4 * (1 - smooth), 710 + (748 - 710) * smooth);
    camera.lookAt(0, -4, 0);
    if (model) {
      model.rotation.y = -0.18 + (0.16 - -0.18) * smooth;
    }
    try {
      renderer.render(scene, camera);
    } catch {
      finishOnce();
      return;
    }
    if (t >= 1) {
      finishOnce();
      return;
    }
    frame = requestAnimationFrame(draw);
  };

  const lease = atlasCache.acquire(female, () => {
    if (model) scene.remove(model);
    model = null;
    cancelAnimationFrame(frame);
    finishOnce();
  });
  lease.promise
    .then((geo) => {
      if (disposed) return;
      const mesh = new T.Mesh(geo, mat);
      mesh.scale.setScalar(ATLAS_SCALE);
      mesh.rotation.y = reduced ? 0.08 : -0.22;
      model = mesh;
      scene.add(mesh);
      if (hasShaderCompileFailure(renderer, scene, camera)) {
        finishOnce();
        return;
      }
      if (reduced) {
        try {
          renderer.render(scene, camera);
        } catch {
          finishOnce();
          return;
        }
        onPulse?.();
        reducedTimer = window.setTimeout(finishOnce, 3200);
        return;
      }
      startTs = 0;
      frame = requestAnimationFrame(draw);
    })
    .catch(() => finishOnce());

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.clearTimeout(reducedTimer);
      cancelAnimationFrame(frame);
      lease.release();
      model = null;
      maps.dispose();
      mat.dispose();
      scene.clear();
      disposeWebGLRenderer(renderer, true, canvas);
    },
  };
}

export function renderAtlas(
  canvas: HTMLCanvasElement,
  female: boolean,
  fallback: () => void,
  onNeedRecreate?: () => void,
) {
  const gl = acquireWebGLContext(canvas);
  if (!gl) throw Error('WebGL unavailable');
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22, 1, 10, 1400);
  camera.position.set(0, 3, 535);
  camera.lookAt(0, 0, 0);

  const zoneCount = regionKeys.length + 1;
  const volHeats = new Array<number>(zoneCount).fill(0);
  const targetVolHeats = new Array<number>(zoneCount).fill(0);
  const recHeats = new Array<number>(zoneCount).fill(0);
  const targetRecHeats = new Array<number>(zoneCount).fill(0);
  const initialTint = readStoneTint(canvas);
  const targetTint = new T.Vector3(...initialTint);

  const maps = galleryMaps();
  const mat = new T.ShaderMaterial({
    uniforms: {
      ...maps.uniforms,
      surfaceRoughness: { value: 0.5 },
      surfaceContrast: { value: 1.0 },
      studioShare: { value: 0.0 },
      selectedZone: { value: -1 },
      volHeats: { value: volHeats },
      recHeats: { value: recHeats },
      time: { value: 2.5 },
      baseTint: { value: new T.Vector3(...initialTint) },
      mode: { value: 0 },
      recBlue: { value: readRecBlue(canvas) },
      prestige: { value: 0 },
      prevPrestige: { value: 0 },
      prestigeWave: { value: -1.0 },
      veinIntensity: { value: 0.25 },

    },
    vertexShader: `
 uniform float selectedZone;
 varying float vSelection;
 attribute float occlusion;
 attribute vec3 muscleIdx;
 attribute vec3 muscleWt;
 uniform float volHeats[${zoneCount}];
 uniform float recHeats[${zoneCount}];
 uniform float time;
 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vVolHeat;
 varying float vVolCoverage;
 varying float vRecHeat;
 varying float vRecCoverage;
 vec2 zoneVol(float idx, float weight) {
  int i = int(clamp(floor(idx + 0.5), 0.0, ${zoneCount - 1}.0));
  float heat = volHeats[i];
  float reveal = smoothstep(0.10, 0.72, time - idx * 0.024);
  float mask = weight * reveal * step(0.01, heat);
  return vec2(heat * mask, mask);
 }
 vec2 zoneRec(float idx, float weight) {
  int i = int(clamp(floor(idx + 0.5), 0.0, ${zoneCount - 1}.0));
  float heat = recHeats[i];
  float reveal = smoothstep(0.10, 0.72, time - idx * 0.024);
  float mask = weight * reveal * step(0.01, heat);
  return vec2(heat * mask, mask);
 }
 void main(){
  vSelection = dot(muscleWt, 1.0 - step(vec3(0.5), abs(muscleIdx - selectedZone)));
  vOcclusion = occlusion;
  normalV = normalMatrix * normal;
  vObjPos = position;
  // Separate volume & recovery fields prevent red flashes when crossfading back from recovery.
  vec2 volField = zoneVol(muscleIdx.x,muscleWt.x) + zoneVol(muscleIdx.y,muscleWt.y) + zoneVol(muscleIdx.z,muscleWt.z);
  vec2 recField = zoneRec(muscleIdx.x,muscleWt.x) + zoneRec(muscleIdx.y,muscleWt.y) + zoneRec(muscleIdx.z,muscleWt.z);
  vVolHeat = volField.x;
  vVolCoverage = volField.y;
  vRecHeat = recField.x;
  vRecCoverage = recField.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
 }`,
    fragmentShader: `
 varying float vSelection;
 uniform vec3 baseTint;
 uniform float mode;
 uniform float recBlue;
 uniform float prestige;
 uniform float prevPrestige;
 uniform float prestigeWave;
 uniform float veinIntensity;

 varying float vOcclusion;
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vVolHeat;
 varying float vVolCoverage;
 varying float vRecHeat;
 varying float vRecCoverage;
 ${HEATMAP_GLSL_HELPERS}
 vec3 applyRecovery(vec3 baseSurface, float h, float cov, float keyWrap, float facing, float fresnel) {
  vec3 heatCol = recoveryColor(h);
  float glowStrength = smoothstep(0.04, 1.0, h);
  float haloMask = smoothstep(0.015, 0.90, cov);
  float coreMask = pow(max(0.0, smoothstep(0.08, 1.0, cov)), 1.35);
  float sculptLift = 0.68 + 0.32 * keyWrap;
  vec3 subsurfaceTint = heatCol * (0.18 + 0.18 * glowStrength) * haloMask * sculptLift;
  vec3 innerEmissive = heatCol * (0.18 + 0.36 * pow(max(0.0, glowStrength), 1.05)) * coreMask * (0.76 + 0.24 * facing);
  vec3 thermalRim = heatCol * fresnel * (0.14 + 0.28 * glowStrength) * haloMask;
  vec3 outCol = mix(baseSurface, baseSurface * 0.82 + subsurfaceTint, haloMask * 0.62) + innerEmissive + thermalRim;
  return outCol / (1.0 + max(outCol - 0.90, 0.0) * 0.4);
 }

 void main(){
  ${gallerySurface}
  // 5-Stufen-Skulptur: feinere, sanft metallische Adern im Share-Card-Modus (keine harten weißen Linien)
  float pulse = prestigeWave < 0.0 ? 0.0 : smoothstep(0.0, 0.20, prestigeWave) * (1.0 - smoothstep(0.28, 0.90, prestigeWave));
  float activeTier = prestigeWave < 0.0 ? prestige : mix(prevPrestige, prestige, smoothstep(0.12, 0.54, prestigeWave));
  float heatDamp = 1.0 - smoothstep(0.04, 0.55, mix(vVolCoverage, vRecCoverage, mode)) * 0.80;
  float prestigeRimMask = mix(1.0, rightContour * 0.48, isStudio);
  float effectiveVein = mix(veinIntensity, 0.145, isStudio);

  surface = applyPrestigeFinish(
    surface, vObjPos, grainN, keyDir, rimDir,
    stoneFine, keyWrap, facing, mix(fresnel, fresnel * 0.38, isStudio), roughSpec, backRim,
    activeTier, heatDamp, effectiveVein, prestige, pulse, prestigeRimMask
  );

  // Soft contrast curve on the dark basalt base (keeps sculpted stone identical)
  surface = surface / (1.0 + surface * mix(0.24, 0.18, isStudio));

  // Radiant inner-ember Heatmap Glow / Calm Recovery Surface with clean mode crossfade
  vec3 thermalSurf = surface;
  if (vVolCoverage > 0.015) {
   thermalSurf = ember(surface, vVolHeat / vVolCoverage, vVolCoverage, keyWrap, facing, stoneTex);
  }
  vec3 recoverySurf = surface;
  if (vRecCoverage > 0.015) {
   recoverySurf = applyRecovery(surface, vRecHeat / vRecCoverage, vRecCoverage, keyWrap, facing, fresnel);
  }
  surface = mix(thermalSurf, recoverySurf, mode) + vec3(0.14) * vSelection;

  gl_FragColor = vec4(surface, 1.0);
  #include <colorspace_fragment>
 }`,
  });

  let model: T.Mesh | null = null;
  let disposed = false;
  let evicted = false;

  const lease = atlasCache.acquire(female, () => {
    evicted = true;
    if (model) scene.remove(model);
    model = null;
  });
  lease.promise
    .then((geo) => {
      if (disposed || evicted) return;
      const mesh = new T.Mesh(geo, mat);
      mesh.scale.setScalar(ATLAS_SCALE);
      mesh.rotation.y = angle;
      model = mesh;
      scene.add(mesh);
      if (hasShaderCompileFailure(renderer, scene, camera)) {
        fallback();
        return;
      }
      request();
    })
    .catch(() => {
      if (!disposed && !evicted) fallback();
    });

  let touched = false,
    angle = 0,
    target = angle,
    targetMode = 0,
    hasPaintedVol = false,
    hasPaintedRec = false,
    prestigeWaveStart = -1,
    ctxPaused = false,
    lostTimer = 0,
    start = -3000,
    pixelLimit = 2,
    slow = 0,
    timeLast = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const revealDuration = 0.78 + zoneCount * 0.024;
  const PRESTIGE_WAVE_MS = 1500;

  const drawFrame = (): boolean => {
    if (disposed || ctxPaused || document.hidden) {
      timeLast = 0;
      return false;
    }
    const now = performance.now();
    const travel = Math.abs(target - angle);
    // A quarter turn should take the same time at 30, 60 and 120 Hz.
    const ms = timeLast ? Math.min(90, now - timeLast) : 16.67;
    angle =
      motion.matches || travel < 0.0025
        ? target
        : angle + (target - angle) * (1 - Math.exp(-ms / 72));
    if (model) model.rotation.y = angle;

    // Smooth crossfade for separate volHeats/recHeats & mode (Volumen <-> Erholung / Zeitraum)
    const blend = motion.matches ? 1 : 1 - Math.exp(-ms / 110);
    const tint = mat.uniforms.baseTint.value;
    const lightMoving = tint.distanceToSquared(targetTint) > 0.000001;
    tint.lerp(targetTint, lightMoving ? blend : 1);
    let heatsSettled = true;
    for (let i = 0; i < zoneCount; i++) {
      const vDiff = targetVolHeats[i] - volHeats[i];
      if (Math.abs(vDiff) < 0.002 || blend >= 1) {
        volHeats[i] = targetVolHeats[i];
      } else {
        volHeats[i] += vDiff * blend;
        heatsSettled = false;
      }
      const rDiff = targetRecHeats[i] - recHeats[i];
      if (Math.abs(rDiff) < 0.002 || blend >= 1) {
        recHeats[i] = targetRecHeats[i];
      } else {
        recHeats[i] += rDiff * blend;
        heatsSettled = false;
      }
    }
    const modeDiff = targetMode - mat.uniforms.mode.value;
    let modeSettled = true;
    if (Math.abs(modeDiff) < 0.002 || blend >= 1) {
      mat.uniforms.mode.value = targetMode;
    } else {
      mat.uniforms.mode.value += modeDiff * blend;
      modeSettled = false;
    }

    // Prestige Aufstiegs-Welle (0.0 -> 1.0 über 1,5 s)
    let waveActive = false;
    if (prestigeWaveStart >= 0) {
      if (motion.matches) {
        prestigeWaveStart = -1;
        mat.uniforms.prestigeWave.value = -1.0;
        mat.uniforms.prevPrestige.value = mat.uniforms.prestige.value;
      } else {
        const wp = (now - prestigeWaveStart) / PRESTIGE_WAVE_MS;
        if (wp >= 1) {
          prestigeWaveStart = -1;
          mat.uniforms.prestigeWave.value = -1.0;
          mat.uniforms.prevPrestige.value = mat.uniforms.prestige.value;
        } else {
          mat.uniforms.prestigeWave.value = Math.max(0, wp);
          waveActive = true;
        }
      }
    }

    mat.uniforms.time.value = motion.matches ? 3 : Math.max(0, (now - start) / 1000);
    if (gl.isContextLost()) {
      ctxPaused = true;
      lifecycle.handleContextLost();
      timeLast = 0;
      return false;
    }
    try {
      renderer.render(scene, camera);
    } catch {
      if (gl.isContextLost()) {
        ctxPaused = true;
        lifecycle.handleContextLost();
        timeLast = 0;
        return false;
      }
      fallback();
      return false;
    }
    const moving =
      angle !== target ||
      lightMoving ||
      !heatsSettled ||
      !modeSettled ||
      waveActive ||
      mat.uniforms.time.value < revealDuration;
    if (moving && !motion.matches && Number.isFinite(start)) {
      // Ignore >450ms pauses caused by iOS Control Center / Notification shade / scroll gestures,
      // and adapt DPR gently instead of killing the 3D view.
      const dt = timeLast ? now - timeLast : 0;
      if (dt > 130 && dt < 450 && !document.hidden) slow++;
      else if (dt > 0 && dt <= 60) slow = 0;
      if (slow >= 8 && pixelLimit > 1.25 && window.devicePixelRatio > 1) {
        pixelLimit = 1.25;
        slow = 0;
        resize();
      }
    }
    const keepGoing = moving && Number.isFinite(start);
    timeLast = keepGoing ? now : 0;
    return keepGoing;
  };

  const lifecycle = createRenderOnDemandController({
    onFrame: drawFrame,
    isHidden: () => typeof document !== 'undefined' && Boolean(document.hidden),
  });

  function request() {
    lifecycle.invalidate();
  }

  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(clampWebGLPixelRatio(window.devicePixelRatio, pixelLimit));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    request();
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const stoneHost = canvas.closest('[data-stone]');
  const stoneObserver = stoneHost
    ? new MutationObserver(() => {
        const [r, g, b] = readStoneTint(canvas);
        targetTint.set(r, g, b);
        mat.uniforms.recBlue.value = readRecBlue(canvas);
        request();
      })
    : null;
  if (stoneHost && stoneObserver) {
    stoneObserver.observe(stoneHost, { attributes: true, attributeFilter: ['data-stone'] });
  }
  resize();
  const scheduleRecreateIfStillLost = (delayMs: number) => {
    window.clearTimeout(lostTimer);
    lostTimer = window.setTimeout(() => {
      if (disposed || document.hidden) return;
      if (gl.isContextLost() || ctxPaused) {
        if (onNeedRecreate) onNeedRecreate();
        else fallback();
      }
    }, delayMs);
  };
  const onContextLost = (e: Event) => {
    e.preventDefault();
    ctxPaused = true;
    lifecycle.handleContextLost();
    timeLast = 0;
    // Do not kill the canvas while backgrounded on iOS WKWebView; wait for foreground/restore.
    if (!document.hidden) {
      scheduleRecreateIfStillLost(1400);
    }
  };
  const onContextRestored = () => {
    window.clearTimeout(lostTimer);
    ctxPaused = false;
    mat.needsUpdate = true;
    lifecycle.handleContextRestored();
    resize();
  };
  const onVisibility = () => {
    if (document.hidden) {
      window.clearTimeout(lostTimer);
      lifecycle.handleVisibilityChange(true);
      timeLast = 0;
      return;
    }
    lifecycle.handleVisibilityChange(false);
    if (gl.isContextLost() || ctxPaused) {
      scheduleRecreateIfStillLost(500);
      return;
    }
    resize();
  };
  const onPageHide = () => {
    window.clearTimeout(lostTimer);
    lifecycle.handleVisibilityChange(true);
    timeLast = 0;
  };
  const onPageShow = () => {
    if (!document.hidden) {
      lifecycle.handleVisibilityChange(false);
      resize();
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  return {
    paint(
      levels: number[],
      phase: string,
      secondary?: number[],
      mode?: 'volume' | 'recovery',
      decayFactors?: number[],
      highlighted?: Region,
    ) {
      targetMode = mode === 'recovery' ? 1 : 0;
      const isRecovery = mode === 'recovery';
      mat.uniforms.selectedZone.value = highlighted ? regionKeys.indexOf(highlighted) + 1 : -1;
      levels.forEach((v, i) => {
        const idx = i + 1;
        if (isRecovery) {
          targetRecHeats[idx] = RECOVER_BY_LEVEL[v] ?? 0.12;
        } else if (v > 0) {
          const decay = Math.max(0.18, decayFactors?.[i] ?? 1);
          targetVolHeats[idx] = (HEAT_BY_LEVEL[v] ?? 0.34) * decay;
        } else if (secondary?.[i]) {
          targetVolHeats[idx] = SUB_HEAT;
        } else {
          targetVolHeats[idx] = 0;
        }
      });
      if (isRecovery) {
        if (!hasPaintedRec || motion.matches) {
          hasPaintedRec = true;
          for (let i = 0; i < zoneCount; i++) recHeats[i] = targetRecHeats[i];
          if (!hasPaintedVol || motion.matches) mat.uniforms.mode.value = targetMode;
        }
      } else {
        if (!hasPaintedVol || motion.matches) {
          hasPaintedVol = true;
          for (let i = 0; i < zoneCount; i++) volHeats[i] = targetVolHeats[i];
          if (!hasPaintedRec || motion.matches) mat.uniforms.mode.value = targetMode;
        }
      }
      start = phase === 'waiting' ? Infinity : phase === 'playing' ? performance.now() : -3000;
      request();
    },
    setPrestige(tier: number, triggerWave = false) {
      const clamped = Math.max(0, Math.min(4, Math.round(tier)));
      const prev = mat.uniforms.prestige.value as number;
      mat.uniforms.prestige.value = clamped;
      if (triggerWave && !motion.matches) {
        mat.uniforms.prevPrestige.value = prev;
        mat.uniforms.prestigeWave.value = 0;
        prestigeWaveStart = performance.now();
      } else {
        mat.uniforms.prevPrestige.value = clamped;
        mat.uniforms.prestigeWave.value = -1.0;
        prestigeWaveStart = -1;
      }
      request();
    },
    setVeinIntensity(intensity: number) {
      mat.uniforms.veinIntensity.value = Math.max(0, Math.min(1, intensity));
      request();
    },
    setSurface(roughness: number, contrast: number) {
      mat.uniforms.surfaceRoughness.value = Math.max(0, Math.min(1, roughness));
      mat.uniforms.surfaceContrast.value = Math.max(0, Math.min(1, contrast));
      request();
    },
    rotate(dx: number) {
      if (!touched && model) angle = target = model.rotation.y;
      touched = true;
      target += dx;
      if (motion.matches) angle = target;
      request();
    },
    step(dir: number) {
      touched = true;
      target = dir
        ? ((Math.round(target / (Math.PI / 2)) + dir) * Math.PI) / 2
        : Math.round(angle / (2 * Math.PI)) * Math.PI * 2;
      request();
    },
    /** High-craft museum studio snapshot: WebGL2 MSAA (samples: 4) or 2x supersampling + straight-alpha unpremultiplication. */
    async snapshot(width: number, height: number, back = false): Promise<HTMLCanvasElement> {
      await lease.promise;
      if (disposed || !model || gl.isContextLost()) throw new Error('Atlas snapshot unavailable');
      const msaaSamples = renderer.capabilities.isWebGL2
        ? Math.min(4, renderer.capabilities.maxSamples || 4)
        : 0;
      const useMsaa = msaaSamples >= 2;
      const renderW = useMsaa ? width : width * 2;
      const renderH = useMsaa ? height : height * 2;
      const targetTexture = new T.WebGLRenderTarget(renderW, renderH, {
        depthBuffer: true,
        ...(useMsaa ? { samples: msaaSamples } : {}),
      });
      targetTexture.texture.colorSpace = T.SRGBColorSpace;
      const previousTarget = renderer.getRenderTarget();
      const previousClearColor = new T.Color();
      renderer.getClearColor(previousClearColor);
      const previousClearAlpha = renderer.getClearAlpha();
      const previousAspect = camera.aspect;
      const previousPosition = camera.position.clone();
      const previousRotation = model.rotation.y;
      try {
        camera.aspect = renderW / renderH;
        camera.position.set(0, 2, 540);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        model.rotation.y = -0.14 + (back ? Math.PI : 0);
        for (let i = 0; i < zoneCount; i++) volHeats[i] = targetVolHeats[i];
        mat.uniforms.mode.value = 0;
        mat.uniforms.time.value = 4;
        mat.uniforms.prestigeWave.value = -1;
        mat.uniforms.prevPrestige.value = mat.uniforms.prestige.value;
        mat.uniforms.studioShare.value = 1.0;

        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(targetTexture);
        renderer.clear(true, true, false);
        renderer.render(scene, camera);

        const pixels = new Uint8Array(renderW * renderH * 4);
        renderer.readRenderTargetPixels(targetTexture, 0, 0, renderW, renderH, pixels);

        const rawCanvas = document.createElement('canvas');
        rawCanvas.width = renderW;
        rawCanvas.height = renderH;
        const rawCtx = rawCanvas.getContext('2d');
        if (!rawCtx) throw new Error('Canvas 2D unavailable');
        const image = rawCtx.createImageData(renderW, renderH);
        const dst = image.data;
        let visible = 0;
        let lit = 0;
        for (let row = 0; row < renderH; row++) {
          const srcRow = (renderH - 1 - row) * renderW * 4;
          const dstRow = row * renderW * 4;
          for (let col = 0; col < renderW * 4; col += 4) {
            const a = pixels[srcRow + col + 3];
            let r = pixels[srcRow + col];
            let g = pixels[srcRow + col + 1];
            let b = pixels[srcRow + col + 2];
            // Unpremultiply anti-aliased silhouette pixels so Canvas 2D compositing has zero halo or dark seam.
            if (a > 0 && a < 255) {
              const inv = 255 / a;
              r = Math.min(255, Math.round(r * inv));
              g = Math.min(255, Math.round(g * inv));
              b = Math.min(255, Math.round(b * inv));
            }
            dst[dstRow + col] = r;
            dst[dstRow + col + 1] = g;
            dst[dstRow + col + 2] = b;
            dst[dstRow + col + 3] = a;
            if (a > 16) {
              visible++;
              if (Math.max(r, g, b) > 10) lit++;
            }
          }
        }
        if (visible < renderW * renderH * .005 || lit < renderW * renderH * .002) {
          throw new Error('Atlas snapshot returned an empty image');
        }
        rawCtx.putImageData(image, 0, 0);

        if (renderW === width && renderH === height) {
          return rawCanvas;
        }
        const output = document.createElement('canvas');
        output.width = width;
        output.height = height;
        const outCtx = output.getContext('2d');
        if (!outCtx) throw new Error('Canvas 2D unavailable');
        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';
        outCtx.drawImage(rawCanvas, 0, 0, width, height);
        releaseCanvasMemory(rawCanvas);
        return output;
      } finally {
        mat.uniforms.studioShare.value = 0.0;
        renderer.setClearColor(previousClearColor, previousClearAlpha);
        renderer.setRenderTarget(previousTarget);
        targetTexture.dispose();
        camera.aspect = previousAspect;
        camera.position.copy(previousPosition);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        model.rotation.y = previousRotation;
      }
    },
    hit(x: number, y: number): Region | undefined {
      if (!model) return undefined;
      const box = canvas.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2),
        camera,
      );
      const hit = ray.intersectObject(model)[0];
      if (!hit || !hit.face) return undefined;
      const localPt = model.worldToLocal(hit.point.clone());
      const n = hit.face.normal;
      return classifyAtlasPoint(localPt.x, localPt.y, localPt.z, n.x, n.y, n.z, female);
    },
    invalidate() {
      lifecycle.invalidate();
    },
    setPaused(paused: boolean) {
      lifecycle.setPaused(paused);
      if (paused) timeLast = 0;
    },
    dispose(releaseContext = false) {
      if (disposed) return;
      disposed = true;
      lifecycle.dispose();
      observer.disconnect();
      stoneObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.clearTimeout(lostTimer);
      lease.release();
      model = null;
      maps.dispose();
      mat.dispose();
      scene.clear();
      disposeWebGLRenderer(renderer, releaseContext, canvas);
    },
  };
}
