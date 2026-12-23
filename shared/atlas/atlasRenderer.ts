import * as T from 'three';
import maleAtlasUrl from './male-atlas.bin?url';
import femaleAtlasUrl from './female-atlas.bin?url';
import { classifyAtlasPoint, decodeAtlasMesh } from './maleAtlasMesh';
import { regionKeys, type Region } from './data';

// Normalized heat targets for smooth blackbody thermal heatmap:
// 0 = cool matte stone, 0.15 = subtle secondary warmth,
// 1 = deep ember red (0.34), 2 = thermal orange (0.58), 3 = solar amber (0.80), 4 = white-gold peak (1.0)
const HEAT_BY_LEVEL = [0, 0.34, 0.58, 0.8, 1.0] as const;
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

const cachedBuffers: Partial<Record<'male' | 'female', Promise<ArrayBuffer>>> = {};
function loadAtlasBuffer(female: boolean) {
  const key = female ? 'female' : 'male';
  if (!cachedBuffers[key]) {
    cachedBuffers[key] = fetch(female ? femaleAtlasUrl : maleAtlasUrl).then((res) => {
      if (!res.ok) throw Error(`Failed to load ${key} 3D mesh`);
      return res.arrayBuffer();
    });
  }
  return cachedBuffers[key]!;
}

const HEATMAP_GLSL_HELPERS = `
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
`;

export function renderAtlas(canvas: HTMLCanvasElement, female: boolean, fallback: () => void) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw Error('WebGL2 unavailable');
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22, 1, 10, 1400);
  camera.position.set(0, 3, 535);
  camera.lookAt(0, 0, 0);

  const zoneCount = regionKeys.length + 1;
  const heats = new Array<number>(zoneCount).fill(0);
  const initialTint = readStoneTint(canvas);

  const mat = new T.ShaderMaterial({
    uniforms: {
      heats: { value: heats },
      time: { value: 2.5 },
      baseTint: { value: new T.Vector3(...initialTint) },
    },
    vertexShader: `
 attribute vec3 muscleIdx;
 attribute vec3 muscleWt;
 uniform float heats[${zoneCount}];
 uniform float time;
 varying vec3 normalV;
 varying float vHeat;
 varying float vCoverage;
 vec2 zone(float idx, float weight) {
  float heat = heats[int(idx + 0.5)];
  float reveal = smoothstep(0.10, 0.72, time - idx * 0.024);
  float mask = weight * reveal * step(0.01, heat);
  return vec2(heat * mask, mask);
 }
 void main(){
  normalV = normalMatrix * normal;
  // Coverage softens the contour. The hue inside it represents the set band.
  vec2 field = zone(muscleIdx.x,muscleWt.x) + zone(muscleIdx.y,muscleWt.y) + zone(muscleIdx.z,muscleWt.z);
  vHeat = field.x;
  vCoverage = field.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
 }`,
    fragmentShader: `
 uniform vec3 baseTint;
 varying vec3 normalV;
 varying float vHeat;
 varying float vCoverage;
 ${HEATMAP_GLSL_HELPERS}
 void main(){
  vec3 n = normalize(normalV);

  // Architectural gallery studio lighting — brings out every real sculpted muscle contour
  vec3 keyDir = normalize(vec3(-0.34, 0.64, 0.69));
  vec3 fillDir = normalize(vec3(0.68, 0.24, 0.42));
  vec3 rimDir = normalize(vec3(0.15, 0.55, -0.82));

  float keyWrap = clamp((dot(n, keyDir) + 0.26) / 1.26, 0.0, 1.0);
  float fillWrap = clamp((dot(n, fillDir) + 0.16) / 1.16, 0.0, 1.0);
  float hemi = 0.5 + 0.5 * n.y;
  float facing = clamp(n.z, 0.0, 1.0);
  float fresnel = pow(1.0 - facing, 2.3);

  // Velvety edge darkening for sculptural 3D depth on a single seamless body
  float edgeDepth = mix(0.48, 1.0, pow(facing, 0.48));
  float sculptLight = (0.14 + 0.78 * pow(keyWrap, 1.18) + 0.15 * fillWrap + 0.08 * hemi) * edgeDepth;

  // Matte architectural clay base with a subtle undertone from the active stone theme
  vec3 clayAlbedo = baseTint;
  vec3 surface = clayAlbedo * sculptLight;

  // Subtle sculpted studio highlight & delicate silhouette rim aligned to clay tone
  vec3 halfVec = normalize(keyDir + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(n, halfVec)), 18.0);
  surface += mix(vec3(0.66, 0.69, 0.74), baseTint * 2.2, 0.35) * spec * 0.10;
  float backRim = pow(max(0.0, dot(n, rimDir)), 2.0);
  surface += mix(vec3(0.38, 0.41, 0.46), baseTint * 1.45, 0.45) * (fresnel * 0.14 + backRim * 0.08);

  // Seamless continuous Thermal Heatmap glow radiating smoothly through the sculpted body
  if (vCoverage > 0.02) {
   float h = vHeat / vCoverage;
   vec3 heatCol = thermalColor(h);

   // Smooth organic transition from matte charcoal sculpture into thermal warmth
   float tintMask = smoothstep(0.02, 0.86, vCoverage) * mix(0.62, 1.0, smoothstep(0.15,0.34,h));
   vec3 heatedDiffuse = mix(clayAlbedo, heatCol * 0.78, tintMask * 0.94) * (sculptLight * 1.15);

   // True self-luminous inner thermal glow (visible even on the shadow side when rotating!)
   float glowStrength = smoothstep(0.05, 1.0, h);
   float glowMask = 0.56 + 0.44 * keyWrap;
   vec3 innerEmissive = heatCol * (0.16 + 0.52 * pow(glowStrength, 1.18)) * glowMask * tintMask;

   // Warm thermal Fresnel rim halo around active muscle volumes
   vec3 thermalRim = heatCol * fresnel * (0.18 + 0.48 * glowStrength) * tintMask;

   // Subtle silky warm specular sheen on active heated muscles
   vec3 warmSpec = mix(heatCol, vec3(1.0, 0.96, 0.88), 0.55) * spec * (0.08 + 0.12 * glowStrength) * tintMask;

   surface = mix(surface, heatedDiffuse + innerEmissive + thermalRim + warmSpec, tintMask);
  }

  // Soft filmic tone curve for rich luxury glow without harsh clipping
  surface = surface / (1.0 + surface * 0.28);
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
      request();
    })
    .catch(() => {
      if (!disposed) fallback();
    });

  let frame = 0,
    touched = false,
    angle = 0,
    target = angle,
    start = -3000,
    pixelLimit = 2,
    slow = 0;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const revealDuration = 0.78 + zoneCount * 0.024;

  const draw = () => {
    const now = performance.now();
    const travel = Math.abs(target - angle);
    // A quarter turn should take the same time at 30, 60 and 120 Hz.
    const ms = timeLast ? Math.min(90, now - timeLast) : 16.67;
    angle =
      motion.matches || travel < 0.0025
        ? target
        : angle + (target - angle) * (1 - Math.exp(-ms / 72));
    const t = Math.max(0, Math.min(1, (now - start) / (1000 * revealDuration)));
    const hint = touched || motion.matches ? 0 : 0.21 * Math.sin(Math.PI * t) ** 2;
    if (model) model.rotation.y = angle + hint;
    mat.uniforms.time.value = motion.matches ? 3 : Math.max(0, (now - start) / 1000);
    renderer.render(scene, camera);
    const moving = angle !== target || mat.uniforms.time.value < revealDuration;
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
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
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
        request();
      })
    : null;
  if (stoneHost && stoneObserver) {
    stoneObserver.observe(stoneHost, { attributes: true, attributeFilter: ['data-stone'] });
  }
  resize();
  canvas.addEventListener('webglcontextlost', fallback);

  return {
    paint(levels: number[], phase: string, secondary?: number[]) {
      levels.forEach((v, i) => {
        const idx = i + 1;
        if (v > 0) heats[idx] = HEAT_BY_LEVEL[v] ?? 0.34;
        else if (secondary?.[i]) heats[idx] = SUB_HEAT;
        else heats[idx] = 0;
      });
      start = phase === 'waiting' ? Infinity : phase === 'playing' ? performance.now() : -3000;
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
      canvas.removeEventListener('webglcontextlost', fallback);
      cancelAnimationFrame(frame);
      model?.geometry.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}
