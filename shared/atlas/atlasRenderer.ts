import * as T from 'three';
import maleAtlasUrl from './male-atlas.bin?url';
import femaleAtlasUrl from './female-atlas.bin?url';
import { classifyAtlasPoint, decodeAtlasMesh } from './maleAtlasMesh';
import { regionKeys, type Region } from './data';

// Normalized heat targets for smooth blackbody thermal heatmap:
// 0 = cool matte stone, 0.15 = subtle secondary warmth,
// 1 = deep ember red (0.34), 2 = thermal orange (0.58), 3 = solar amber (0.80), 4 = white-gold peak (1.0)
const HEAT_BY_LEVEL = [0, 0.34, 0.58, 0.8, 1.0] as const;
// Recovery nutzt bewusst eigene, von 0 verschiedene Stützwerte, damit Stufe 0
// („Belegt“, Kupfer) gerendert wird und NICHT über step(0.01, heat) auf grauen
// Basalt zurückfällt. Die Farben selbst kommen aus recoveryColor().
const RECOVER_BY_LEVEL = [0.12, 0.32, 0.52, 0.72, 0.92] as const;
const SUB_HEAT = 0.14;
const ATLAS_SCALE = 92;

// Subtle darker architectural clay base tints per stone theme (maximizes heatmap contrast)
const CLAY_BY_STONE: Record<string, [number, number, number]> = {
  graphite: [0.195, 0.205, 0.228],
  beige: [0.242, 0.214, 0.188],
  rose: [0.236, 0.194, 0.21],
  blue: [0.188, 0.208, 0.252],
};

function readStoneTint(el: HTMLElement): [number, number, number] {
  const stone = el.closest('[data-stone]')?.getAttribute('data-stone') ?? 'graphite';
  return CLAY_BY_STONE[stone] ?? CLAY_BY_STONE.graphite;
}

function readRecBlue(el: HTMLElement): number {
  return el.closest('[data-stone]')?.getAttribute('data-stone') === 'blue' ? 1 : 0;
}

const cachedBuffers: Partial<Record<'male' | 'female', Promise<ArrayBuffer>>> = {};
function loadAtlasBuffer(female: boolean) {
  const key = female ? 'female' : 'male';
  if (!cachedBuffers[key]) {
    cachedBuffers[key] = fetch(female ? femaleAtlasUrl : maleAtlasUrl)
      .then((res) => {
        if (!res.ok) throw Error(`Failed to load ${key} 3D mesh`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        delete cachedBuffers[key];
        throw err;
      });
  }
  return cachedBuffers[key]!;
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
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

// Smooth physical blackbody / thermal heatmap ramp:
// Cool stone -> Deep Ember Red -> Vibrant Thermal Orange -> Solar Amber -> White-Hot Gold Peak
vec3 thermalColor(float h) {
  vec3 c1 = vec3(0.84, 0.18, 0.12); // Tier 1: rich ember red
  vec3 c2 = vec3(1.00, 0.44, 0.10); // Tier 2: vivid thermal orange
  vec3 c3 = vec3(1.00, 0.72, 0.18); // Tier 3: glowing solar amber
  vec3 c4 = vec3(1.00, 0.90, 0.48); // Tier 4: luminous white-gold peak
  vec3 col = mix(c1, c2, smoothstep(0.18, 0.52, h));
  col = mix(col, c3, smoothstep(0.50, 0.80, h));
  col = mix(col, c4, smoothstep(0.78, 1.00, h));
  return col;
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
      if (ctx) return ctx;
    } catch {
      /* try next */
    }
  }
  return null;
}

export function preloadAtlasBuffer(female: boolean): void {
  try {
    void loadAtlasBuffer(female).catch(() => {
      /* silent preload */
    });
  } catch {
    /* silent preload */
  }
}

export function renderOnboardingReveal(
  canvas: HTMLCanvasElement,
  female: boolean,
  onDone: () => void,
): { dispose(): void } {
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  try {
    gl = acquireWebGLContext(canvas);
  } catch {
    gl = null;
  }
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
  const mat = new T.ShaderMaterial({
    uniforms: {
      baseTint: { value: new T.Vector3(...initialTint) },
      waveProgress: { value: reduced ? 0.72 : 0 },
      staticMode: { value: reduced ? 1 : 0 },
      recBlue: { value: readRecBlue(canvas) },
      targetHeats: { value: revealTargets },
    },
    vertexShader: `
 attribute vec3 muscleIdx;
 attribute vec3 muscleWt;
 uniform float targetHeats[${zoneCount}];
 uniform float waveProgress;
 uniform float staticMode;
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
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vHeat;
 varying float vCoverage;
 ${HEATMAP_GLSL_HELPERS}
 vec3 applyThermal(vec3 baseSurface, float h, float cov, float keyWrap, float facing, float fresnel) {
  vec3 heatCol = thermalColor(h);
  float glowStrength = smoothstep(0.04, 1.0, h);
  float haloMask = smoothstep(0.015, 0.90, cov) * mix(0.55, 1.0, smoothstep(0.12, 0.34, h));
  float coreMask = pow(max(0.0, smoothstep(0.08, 1.0, cov)), 1.35);
  float hotCore = coreMask * pow(max(0.0, glowStrength), 1.35);
  vec3 radiantCol = mix(heatCol, vec3(1.0, 0.95, 0.80), hotCore * 0.38);
  float sculptLift = 0.68 + 0.32 * keyWrap;
  vec3 subsurfaceTint = heatCol * (0.16 + 0.24 * glowStrength) * haloMask * sculptLift;
  vec3 innerEmissive = radiantCol * (0.28 + 0.72 * pow(max(0.0, glowStrength), 1.05)) * coreMask * (0.76 + 0.24 * facing);
  vec3 thermalRim = heatCol * fresnel * (0.24 + 0.56 * glowStrength) * haloMask;
  vec3 outCol = mix(baseSurface, baseSurface * 0.62 + subsurfaceTint, haloMask * 0.72) + innerEmissive + thermalRim;
  return outCol / (1.0 + max(outCol - 0.88, 0.0) * 0.45);
 }

 void main(){
  vec3 n = normalize(normalV);

  // Crisp carved-basalt mineral micro-texture tuned for locked 60/120fps on iOS
  float stoneMacro = vnoise3(vObjPos * 18.0);
  float stoneMid = vnoise3(vObjPos * 48.0 + vec3(4.1, 1.7, 2.9));
  float stoneFine = vnoise3(vObjPos * 135.0 + vec3(9.3, 5.2, 7.1));
  float mineralGrain = stoneMacro * 0.36 + stoneMid * 0.34 + stoneFine * 0.30;

  vec3 grainN = normalize(n + vec3(stoneFine - 0.5, stoneMid - 0.5, 0.0) * 0.13);

  // Crisp gallery key + architectural rim separation against dark obsidian
  vec3 keyDir = normalize(vec3(-0.46, 0.68, 0.56));
  vec3 fillDir = normalize(vec3(0.72, 0.16, 0.38));
  vec3 rimDir = normalize(vec3(0.22, 0.54, -0.81));

  float keyWrap = clamp((dot(grainN, keyDir) + 0.12) / 1.12, 0.0, 1.0);
  float fillWrap = clamp((dot(grainN, fillDir) + 0.08) / 1.08, 0.0, 1.0);
  float hemi = 0.5 + 0.5 * grainN.y;
  float facing = clamp(grainN.z, 0.0, 1.0);
  float fresnel = pow(max(0.0, 1.0 - facing), 2.6);

  float edgeDepth = mix(0.36, 1.0, pow(max(0.0, facing), 0.5));
  float sculptLight = (0.07 + 0.92 * pow(keyWrap, 1.26) + 0.11 * fillWrap + 0.06 * hemi) * edgeDepth;

  float grainShade = mix(0.80, 1.18, mineralGrain);
  vec3 basaltAlbedo = baseTint * 0.88 * grainShade;
  vec3 surface = basaltAlbedo * sculptLight;

  vec3 halfVec = normalize(keyDir + vec3(0.0, 0.0, 1.0));
  float roughSpec = pow(max(0.0, dot(grainN, halfVec)), 54.0);
  float micaFlecks = pow(max(0.0, stoneFine), 5.6) * keyWrap * 0.055;
  surface += mix(vec3(0.62, 0.66, 0.72), baseTint * 2.1, 0.38) * (roughSpec * 0.05 + micaFlecks);

  float backRim = pow(max(0.0, dot(grainN, rimDir)), 2.1);
  surface += mix(vec3(0.56, 0.60, 0.66), baseTint * 2.0, 0.44) * (fresnel * 0.30 + backRim * 0.17);

  surface = surface / (1.0 + surface * 0.24);

  // Real per-muscle thermal heatmap glow (identical to in-app Muscle Atlas)
  if (vCoverage > 0.015) {
    surface = applyThermal(surface, vHeat / vCoverage, vCoverage, keyWrap, facing, fresnel);
  }

  gl_FragColor = vec4(surface, 1.0);
  #include <colorspace_fragment>
 }`,
  });

  const DURATION_MS = 4900;
  let model: T.Mesh | null = null;
  let disposed = false;
  let finished = false;
  let frame = 0;
  let startTs = 0;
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
    // 2x DPR cap keeps edges crisp while rendering 2.25x fewer fragment pixels than 3x for silky 60/120Hz
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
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
    const elapsed = Math.max(0, now - startTs);
    const t = Math.min(1, elapsed / DURATION_MS);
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

    if (t >= 1) {
      finishOnce();
      return;
    }
    frame = requestAnimationFrame(draw);
  };

  loadAtlasBuffer(female)
    .then((buf) => {
      if (disposed) return;
      const geo = decodeAtlasMesh(buf, female);
      const mesh = new T.Mesh(geo, mat);
      mesh.scale.setScalar(ATLAS_SCALE);
      mesh.rotation.y = reduced ? 0.08 : -0.3;
      model = mesh;
      scene.add(mesh);

      if (hasShaderCompileFailure(renderer, scene, camera)) {
        finishOnce();
        return;
      }

      if (reduced) {
        camera.position.set(0, 0, 748);
        camera.lookAt(0, -4, 0);
        try {
          renderer.render(scene, camera);
        } catch {
          finishOnce();
          return;
        }
        reducedTimer = window.setTimeout(finishOnce, 3300);
        return;
      }

      // Reset startTs so frame 1 always begins cleanly at t = 0.0 after shader compile/upload
      startTs = 0;
      frame = requestAnimationFrame(draw);
    })
    .catch(() => {
      finishOnce();
    });

  return {
    dispose() {
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.clearTimeout(reducedTimer);
      cancelAnimationFrame(frame);
      model?.geometry.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}

export function renderAtlas(canvas: HTMLCanvasElement, female: boolean, fallback: () => void) {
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

  const mat = new T.ShaderMaterial({
    uniforms: {
      volHeats: { value: volHeats },
      recHeats: { value: recHeats },
      time: { value: 2.5 },
      baseTint: { value: new T.Vector3(...initialTint) },
      mode: { value: 0 },
      recBlue: { value: readRecBlue(canvas) },
      prestige: { value: 0 },
      prevPrestige: { value: 0 },
      prestigeWave: { value: -1.0 },
    },
    vertexShader: `
 attribute vec3 muscleIdx;
 attribute vec3 muscleWt;
 uniform float volHeats[${zoneCount}];
 uniform float recHeats[${zoneCount}];
 uniform float time;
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
 uniform vec3 baseTint;
 uniform float mode;
 uniform float recBlue;
 uniform float prestige;
 uniform float prevPrestige;
 uniform float prestigeWave;
 varying vec3 normalV;
 varying vec3 vObjPos;
 varying float vVolHeat;
 varying float vVolCoverage;
 varying float vRecHeat;
 varying float vRecCoverage;
 ${HEATMAP_GLSL_HELPERS}
 vec3 applyThermal(vec3 baseSurface, float h, float cov, float keyWrap, float facing, float fresnel) {
  vec3 heatCol = thermalColor(h);
  float glowStrength = smoothstep(0.04, 1.0, h);
  float haloMask = smoothstep(0.015, 0.90, cov) * mix(0.55, 1.0, smoothstep(0.12, 0.34, h));
  float coreMask = pow(smoothstep(0.08, 1.0, cov), 1.35);
  float hotCore = coreMask * pow(glowStrength, 1.35);
  vec3 radiantCol = mix(heatCol, vec3(1.0, 0.95, 0.80), hotCore * 0.38);
  float sculptLift = 0.68 + 0.32 * keyWrap;
  vec3 subsurfaceTint = heatCol * (0.16 + 0.24 * glowStrength) * haloMask * sculptLift;
  vec3 innerEmissive = radiantCol * (0.28 + 0.72 * pow(glowStrength, 1.05)) * coreMask * (0.76 + 0.24 * facing);
  vec3 thermalRim = heatCol * fresnel * (0.24 + 0.56 * glowStrength) * haloMask;
  vec3 outCol = mix(baseSurface, baseSurface * 0.62 + subsurfaceTint, haloMask * 0.72) + innerEmissive + thermalRim;
  return outCol / (1.0 + max(outCol - 0.88, 0.0) * 0.45);
 }

 vec3 applyRecovery(vec3 baseSurface, float h, float cov, float keyWrap, float facing, float fresnel) {
  vec3 heatCol = recoveryColor(h);
  float glowStrength = smoothstep(0.04, 1.0, h);
  float haloMask = smoothstep(0.015, 0.90, cov);
  float coreMask = pow(smoothstep(0.08, 1.0, cov), 1.35);
  float sculptLift = 0.68 + 0.32 * keyWrap;
  vec3 subsurfaceTint = heatCol * (0.18 + 0.18 * glowStrength) * haloMask * sculptLift;
  vec3 innerEmissive = heatCol * (0.18 + 0.36 * pow(glowStrength, 1.05)) * coreMask * (0.76 + 0.24 * facing);
  vec3 thermalRim = heatCol * fresnel * (0.14 + 0.28 * glowStrength) * haloMask;
  vec3 outCol = mix(baseSurface, baseSurface * 0.82 + subsurfaceTint, haloMask * 0.62) + innerEmissive + thermalRim;
  return outCol / (1.0 + max(outCol - 0.90, 0.0) * 0.4);
 }

 vec3 prestigeWaveTint(float tier) {
  if (tier >= 3.5) return vec3(0.95, 0.79, 0.42); // Kintsugi Gold
  if (tier >= 2.5) return vec3(0.84, 0.66, 0.48); // Bronze / Champagner
  if (tier >= 1.5) return vec3(0.76, 0.82, 0.90); // Silber / Platin
  return vec3(0.78, 0.82, 0.88);                  // Quarz
 }

 void main(){
  vec3 n = normalize(normalV);

  // 3D object-space honed basalt / mineral stone micro-texture (rotates naturally with body)
  float stoneMacro = vnoise3(vObjPos * 16.0);
  float stoneMid = vnoise3(vObjPos * 42.0 + vec3(4.1, 1.7, 2.9));
  float stoneFine = vnoise3(vObjPos * 115.0 + vec3(9.3, 5.2, 7.1));
  float mineralGrain = stoneMacro * 0.42 + stoneMid * 0.34 + stoneFine * 0.24;

  // Perturb normal slightly for tactile matte stone surface (eliminates smooth plastic feel)
  vec3 grainN = normalize(n + vec3(stoneFine - 0.5, stoneMid - 0.5, 0.0) * 0.09);

  // Sculptural gallery raking light — deeper shadows & crisp muscle contours
  vec3 keyDir = normalize(vec3(-0.46, 0.68, 0.56));
  vec3 fillDir = normalize(vec3(0.72, 0.16, 0.38));
  vec3 rimDir = normalize(vec3(0.22, 0.54, -0.81));

  float keyWrap = clamp((dot(grainN, keyDir) + 0.12) / 1.12, 0.0, 1.0);
  float fillWrap = clamp((dot(grainN, fillDir) + 0.08) / 1.08, 0.0, 1.0);
  float hemi = 0.5 + 0.5 * grainN.y;
  float facing = clamp(grainN.z, 0.0, 1.0);
  float fresnel = pow(max(0.0, 1.0 - facing), 2.75);

  // Deep sculptural contrast with velvety basalt shadow falloff
  float edgeDepth = mix(0.38, 1.0, pow(max(0.0, facing), 0.52));
  float sculptLight = (0.07 + 0.88 * pow(keyWrap, 1.28) + 0.11 * fillWrap + 0.06 * hemi) * edgeDepth;

  // Honed dark basalt stone albedo modulated by mineral grain & active theme undertone
  float grainShade = mix(0.84, 1.14, mineralGrain);
  vec3 basaltAlbedo = baseTint * 0.86 * grainShade;
  vec3 surface = basaltAlbedo * sculptLight;

  // Rough matte mineral grazing sheen (no wide plastic highlight!) + delicate quartz flecks
  vec3 halfVec = normalize(keyDir + vec3(0.0, 0.0, 1.0));
  float roughSpec = pow(max(0.0, dot(grainN, halfVec)), 46.0);
  float micaFlecks = pow(max(0.0, stoneFine), 6.0) * keyWrap * 0.04;
  surface += mix(vec3(0.58, 0.62, 0.68), baseTint * 2.1, 0.4) * (roughSpec * 0.035 + micaFlecks);

  // Crisp architectural rim light to separate dark stone cleanly from the glass card
  float backRim = pow(max(0.0, dot(grainN, rimDir)), 2.2);
  surface += mix(vec3(0.46, 0.50, 0.56), baseTint * 1.9, 0.48) * (fresnel * 0.22 + backRim * 0.11);

  // 5-Stufen-Skulptur-Prestige (dezent, matt-mineralisch, unter Heatmap gedämpft)
  float waveY = mix(-1.05, 1.05, clamp(prestigeWave, 0.0, 1.0));
  float activeTier = prestigeWave >= 0.0
    ? mix(prevPrestige, prestige, smoothstep(waveY + 0.09, waveY - 0.09, vObjPos.y))
    : prestige;
  float heatDamp = 1.0 - smoothstep(0.04, 0.55, mix(vVolCoverage, vRecCoverage, mode)) * 0.78;

  if (activeTier > 0.5) {
    // Stufe 1+: feiner kühler Quarz-Mikroschimmer auf Lichtkanten
    float qMask = smoothstep(0.5, 1.0, activeTier) * heatDamp;
    float qFlecks = pow(max(0.0, stoneFine), 5.2) * (0.45 + 0.55 * keyWrap);
    surface += vec3(0.76, 0.82, 0.90) * (qFlecks * 0.075 + fresnel * roughSpec * 0.09) * qMask;
  }

  if (activeTier > 1.5) {
    // Anisotrope, domain-gewarpte Marmor-/Kintsugi-Adern (keine geschlossenen Ringe / Netz-Optik)
    vec3 pFrac = vec3(
      vObjPos.x * 0.85 + vObjPos.y * 0.36,
      vObjPos.y * 0.34 - vObjPos.x * 0.16,
      vObjPos.z * 0.78
    );
    float fbmA =
      vnoise3(pFrac * 3.1 + vec3(1.4, 2.7, 0.9)) * 0.55 +
      vnoise3(pFrac * 6.8 + vec3(5.2, 1.3, 4.1)) * 0.30 +
      vnoise3(pFrac * 14.2 + vec3(2.8, 6.4, 7.3)) * 0.15;
    float fbmB =
      vnoise3(pFrac * 4.7 + vec3(8.3, 3.2, 2.5)) * 0.62 +
      vnoise3(pFrac * 11.4 + vec3(3.1, 7.6, 5.4)) * 0.38;

    // Gebrochene, schräg laufende Gesteinsrisse mit sanfter Organik-Maske (Adern laufen aus statt Ringe)
    float seamA = abs(sin((pFrac.x * 3.2 + pFrac.y * 1.9 + pFrac.z * 1.1) + fbmA * 4.6));
    float seamB = abs(sin((pFrac.x * -2.4 + pFrac.y * 3.6 - pFrac.z * 1.5) + fbmB * 5.2));
    float maskA = smoothstep(0.40, 0.74, vnoise3(vObjPos * 2.2 + vec3(3.7, 1.1, 5.3)));
    float maskB = smoothstep(0.46, 0.82, vnoise3(vObjPos * 2.9 + vec3(9.1, 4.2, 2.6)));

    float primaryCrack = smoothstep(0.055, 0.008, seamA) * maskA;
    float fineCrack = smoothstep(0.036, 0.005, seamB) * maskB * 0.62;
    float veinMask = clamp(primaryCrack + fineCrack, 0.0, 1.0);

    // Feine, richtungsabhängige Metallreflexion (wirkt gebürstet/eingelegt statt aufgemalt)
    float microBreak = mix(0.68, 1.18, stoneFine);
    float metalGlint = (0.34 + 0.56 * keyWrap + 0.38 * fresnel + pow(max(0.0, dot(grainN, halfVec)), 36.0) * 0.65) * microBreak;

    // Stufe 2: kühle, hauchfeine Silber-/Platin-Adern
    float w2 = smoothstep(1.5, 2.0, activeTier) * (1.0 - smoothstep(2.5, 3.0, activeTier));
    vec3 silverCol = vec3(0.78, 0.82, 0.88);
    surface += silverCol * veinMask * metalGlint * 0.22 * w2 * heatDamp;
    surface += silverCol * (fresnel * 0.06 + roughSpec * 0.04) * w2 * heatDamp;

    // Stufe 3: warme Bronze-/Champagner-Adern + satinierter Kantenreflex
    float w3 = smoothstep(2.5, 3.0, activeTier) * (1.0 - smoothstep(3.5, 4.0, activeTier));
    vec3 bronzeCol = vec3(0.84, 0.64, 0.44);
    surface += bronzeCol * veinMask * metalGlint * 0.30 * w3 * heatDamp;
    surface += bronzeCol * (fresnel * 0.09 + roughSpec * 0.06) * w3 * heatDamp;

    // Stufe 4: präzises Kintsugi-Gold (nur die edelsten Haarlinien + feiner goldener Rim-Schimmer)
    float w4 = smoothstep(3.5, 4.0, activeTier);
    vec3 goldCol = vec3(0.95, 0.78, 0.38);
    float goldCore = smoothstep(0.048, 0.005, seamA) * maskA + smoothstep(0.030, 0.004, seamB) * maskB * 0.55;
    float goldHalo = smoothstep(0.11, 0.015, seamA) * maskA * 0.22;
    surface += goldCol * clamp(goldCore, 0.0, 1.0) * (metalGlint * 0.42 + 0.08) * w4 * heatDamp;
    surface += vec3(0.72, 0.54, 0.24) * goldHalo * keyWrap * w4 * heatDamp;
    surface += goldCol * (fresnel * 0.13 + backRim * 0.07 + roughSpec * 0.07) * w4 * heatDamp;
  }

  // Soft contrast curve on the dark basalt base (keeps sculpted stone identical)
  surface = surface / (1.0 + surface * 0.24);

  // Radiant inner-ember Heatmap Glow / Calm Recovery Surface with clean mode crossfade
  vec3 thermalSurf = surface;
  if (vVolCoverage > 0.015) {
   thermalSurf = applyThermal(surface, vVolHeat / vVolCoverage, vVolCoverage, keyWrap, facing, fresnel);
  }
  vec3 recoverySurf = surface;
  if (vRecCoverage > 0.015) {
   recoverySurf = applyRecovery(surface, vRecHeat / vRecCoverage, vRecCoverage, keyWrap, facing, fresnel);
  }
  surface = mix(thermalSurf, recoverySurf, mode);

  // Einmalige metallische Aufstiegs-Welle von unten nach oben (d*d statt pow(neg, 2.0) für iOS Metal)
  if (prestigeWave >= 0.0 && prestigeWave <= 1.0) {
    float dyWave = (vObjPos.y - waveY) / 0.09;
    float waveBand = exp(-(dyWave * dyWave));
    float waveEnv = smoothstep(0.0, 0.12, prestigeWave) * (1.0 - smoothstep(0.84, 1.0, prestigeWave));
    vec3 wCol = prestigeWaveTint(prestige);
    surface += wCol * waveBand * waveEnv * (0.34 + 0.52 * fresnel + 0.25 * keyWrap);
  }

  gl_FragColor = vec4(surface, 1.0);
  #include <colorspace_fragment>
 }`,
  });

  let model: T.Mesh | null = null;
  let disposed = false;

  loadAtlasBuffer(female)
    .then((buf) => {
      if (disposed) return;
      const geo = decodeAtlasMesh(buf, female);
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
      if (!disposed) fallback();
    });

  let frame = 0,
    touched = false,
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
    slow = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const revealDuration = 0.78 + zoneCount * 0.024;
  const PRESTIGE_WAVE_MS = 1500;

  const draw = () => {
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
    try {
      renderer.render(scene, camera);
    } catch {
      fallback();
      return;
    }
    const moving =
      angle !== target ||
      !heatsSettled ||
      !modeSettled ||
      waveActive ||
      mat.uniforms.time.value < revealDuration;
    if (moving && !motion.matches && Number.isFinite(start)) {
      if (timeLast && now - timeLast > 90 && !document.hidden) slow++;
      else slow = 0;
      if (slow >= 4 && pixelLimit > 1 && window.devicePixelRatio > 1) {
        pixelLimit = 1;
        slow = 0;
        resize();
      }
      if (slow >= 6) {
        fallback();
        return;
      }
    }
    timeLast = moving && Number.isFinite(start) ? now : 0;
    frame = moving && Number.isFinite(start) ? requestAnimationFrame(draw) : 0;
  };

  let timeLast = 0;
  function request() {
    if (!frame && !disposed && !ctxPaused) frame = requestAnimationFrame(draw);
  }

  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(pixelLimit, window.devicePixelRatio));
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
        mat.uniforms.baseTint.value.set(r, g, b);
        mat.uniforms.recBlue.value = readRecBlue(canvas);
        request();
      })
    : null;
  if (stoneHost && stoneObserver) {
    stoneObserver.observe(stoneHost, { attributes: true, attributeFilter: ['data-stone'] });
  }
  resize();
  const onContextLost = (e: Event) => {
    e.preventDefault();
    ctxPaused = true;
    cancelAnimationFrame(frame);
    frame = 0;
    timeLast = 0;
    window.clearTimeout(lostTimer);
    lostTimer = window.setTimeout(() => {
      if (!disposed) fallback();
    }, 2500);
  };
  const onContextRestored = () => {
    window.clearTimeout(lostTimer);
    ctxPaused = false;
    mat.needsUpdate = true;
    resize();
    request();
  };
  const onVisibility = () => {
    if (document.hidden) return;
    resize();
    request();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    paint(
      levels: number[],
      phase: string,
      secondary?: number[],
      mode?: 'volume' | 'recovery',
      decayFactors?: number[],
    ) {
      targetMode = mode === 'recovery' ? 1 : 0;
      const isRecovery = mode === 'recovery';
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
    dispose() {
      disposed = true;
      observer.disconnect();
      stoneObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(lostTimer);
      cancelAnimationFrame(frame);
      model?.geometry.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}
