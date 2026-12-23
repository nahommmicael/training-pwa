import { useEffect, useRef, useState } from 'react';
import type * as ThreeNS from 'three';
import {
  MILESTONE_META,
  MascotAvatar,
  type MascotKind,
  type MascotMood,
  type MilestoneTier,
} from './Mascot';
import {
  createDynamicFoxTail,
  createFoxPartMaterial,
  getFoxSculptGeometries,
  type BasaltShaderUniforms,
  type DynamicTailMesh,
} from './foxSculpt';

export type FoxDemoAction =
  | 'walk_circle_settle'
  | 'walk_left_amazed'
  | 'walk_edge_peek_down'
  | 'play_bow_stretch'
  | 'curious_tilt';

interface Mascot3DProps {
  kind: Exclude<MascotKind, 'off'>;
  mood: MascotMood;
  tier: MilestoneTier;
  size?: number;
  width?: number;
  height?: number;
  interactive?: boolean;
  goalReached?: boolean;
  actionSignal?: { id: number; action: FoxDemoAction } | null;
  onTap?: () => void;
}

const METAL_HEX: Record<MilestoneTier, number> = {
  base: 0x626670,
  bronze: 0xd59668,
  silver: 0xe0e6f0,
  gold: 0xe8c876,
  platinum: 0xd6f0fa,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

function createBasaltTextures(THREE: typeof ThreeNS) {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const img = bCtx.createImageData(size, size);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < img.data.length; i += 4) {
    const fine = rand() * 38;
    const speck = rand() > 0.92 ? 32 : rand() < 0.08 ? -26 : 0;
    const v = Math.max(0, Math.min(255, Math.round(128 + fine - 19 + speck)));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  bCtx.putImageData(img, 0, 0);

  const basaltBump = new THREE.CanvasTexture(bumpCanvas);
  basaltBump.wrapS = THREE.RepeatWrapping;
  basaltBump.wrapT = THREE.RepeatWrapping;
  basaltBump.repeat.set(3.5, 3.5);

  const brushCanvas = document.createElement('canvas');
  brushCanvas.width = 128;
  brushCanvas.height = 128;
  const mCtx = brushCanvas.getContext('2d')!;
  mCtx.fillStyle = '#808080';
  mCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const shade = Math.round(112 + rand() * 32);
    mCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    mCtx.fillRect(0, y, 128, 1);
  }
  const metalBump = new THREE.CanvasTexture(brushCanvas);
  metalBump.wrapS = THREE.RepeatWrapping;
  metalBump.wrapT = THREE.RepeatWrapping;
  metalBump.repeat.set(2, 4);

  return { basaltBump, metalBump };
}

function createStudioEnv(THREE: typeof ThreeNS, renderer: ThreeNS.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x111318);

  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 7),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  keyPanel.position.set(-2.6, 4.6, 3.6);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 9),
    new THREE.MeshBasicMaterial({ color: 0xf8f0e6, side: THREE.DoubleSide }),
  );
  rimPanel.position.set(4.5, 1.8, -1.6);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const leftBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 5.5),
    new THREE.MeshBasicMaterial({ color: 0xc9d4e8, side: THREE.DoubleSide }),
  );
  leftBounce.position.set(-4.2, -0.2, 2.6);
  leftBounce.lookAt(0, -0.3, 0);
  envScene.add(leftBounce);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((obj) => {
    const mesh = obj as ThreeNS.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) (mesh.material as ThreeNS.Material).dispose();
  });
  return envRT;
}

type EyeExpression = 'open' | 'amazed' | 'happy' | 'rest' | 'sleepy';

interface ArticulatedEyeRig {
  group: ThreeNS.Group;
  setExpression: (expr: EyeExpression, blinkScaleY: number, amazeScale: number) => void;
}

// High-contrast, super-cute soulful eyes with satin mineral rim + dual Pixar studio catchlights!
function buildArticulatedEyes(
  THREE: typeof ThreeNS,
  xSpread: number,
  y: number,
  z: number,
  glowing: boolean,
): ArticulatedEyeRig {
  const group = new THREE.Group();

  const eyeMat = glowing
    ? new THREE.MeshStandardMaterial({
        color: 0xfff0dd,
        emissive: 0xffd2a1,
        emissiveIntensity: 1.75,
        roughness: 0.22,
        metalness: 0.05,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x0b0c10,
        roughness: 0.1,
        metalness: 0.18,
        envMapIntensity: 1.5,
      });

  // Subtle warm-slate mineral rim behind each dark eye so eyes NEVER disappear into dark stone!
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x525660,
    roughness: 0.65,
    metalness: 0.15,
  });

  // Expressive smiling/resting arc material (slightly brighter satin sheen so closed smiles pop clearly)
  const arcMat = glowing
    ? eyeMat
    : new THREE.MeshStandardMaterial({
        color: 0xd8dee9,
        emissive: 0x8b93a4,
        emissiveIntensity: 0.22,
        roughness: 0.32,
        metalness: 0.35,
      });

  const mainCatchMat = new THREE.MeshBasicMaterial({
    color: 0xfffcf5,
    transparent: true,
    opacity: glowing ? 0 : 0.94,
  });
  const subCatchMat = new THREE.MeshBasicMaterial({
    color: 0xe4ecff,
    transparent: true,
    opacity: glowing ? 0 : 0.72,
  });

  const pillGeo = new THREE.CapsuleGeometry(0.039, 0.054, 12, 20);
  const rimGeo = new THREE.CapsuleGeometry(0.045, 0.058, 10, 18);
  const catchBigGeo = new THREE.SphereGeometry(0.0135, 12, 10);
  const catchSmallGeo = new THREE.SphereGeometry(0.0068, 8, 8);
  const arcGeo = new THREE.TorusGeometry(0.052, 0.0145, 10, 24, Math.PI);
  const sleepGeo = new THREE.CapsuleGeometry(0.014, 0.068, 6, 12);

  const makeSide = (side: -1 | 1) => {
    const slot = new THREE.Group();
    slot.position.set(side * xSpread, y, z);
    slot.rotation.y = side * 0.23;

    const open = new THREE.Group();
    if (!glowing) {
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.z = -0.006;
      rim.scale.set(1, 1, 0.55);
      open.add(rim);
    }
    const pill = new THREE.Mesh(pillGeo, eyeMat);
    pill.scale.set(1, 1, 0.72);
    open.add(pill);

    if (!glowing) {
      const catch1 = new THREE.Mesh(catchBigGeo, mainCatchMat);
      catch1.position.set(-0.012, 0.021, 0.026);
      const catch2 = new THREE.Mesh(catchSmallGeo, subCatchMat);
      catch2.position.set(0.013, -0.018, 0.025);
      open.add(catch1, catch2);
    }

    const happy = new THREE.Mesh(arcGeo, arcMat);
    happy.position.y = -0.01;
    happy.visible = false;

    const rest = new THREE.Mesh(arcGeo, arcMat);
    rest.rotation.z = Math.PI;
    rest.position.y = 0.012;
    rest.visible = false;

    const sleep = new THREE.Mesh(sleepGeo, arcMat);
    sleep.rotation.z = Math.PI / 2;
    sleep.visible = false;

    slot.add(open, happy, rest, sleep);
    group.add(slot);
    return { open, happy, rest, sleep };
  };

  const L = makeSide(-1);
  const R = makeSide(1);

  return {
    group,
    setExpression(expr, blinkScaleY, amazeScale) {
      const showOpen = expr === 'open' || expr === 'amazed';
      L.open.visible = showOpen;
      R.open.visible = showOpen;
      L.happy.visible = expr === 'happy';
      R.happy.visible = expr === 'happy';
      L.rest.visible = expr === 'rest';
      R.rest.visible = expr === 'rest';
      L.sleep.visible = expr === 'sleepy';
      R.sleep.visible = expr === 'sleepy';

      if (showOpen) {
        const sx = 1 + (amazeScale - 1) * 0.9;
        const sy = Math.max(0.07, blinkScaleY * amazeScale);
        L.open.scale.set(sx, sy, 1);
        R.open.scale.set(sx, sy, 1);
      } else if (expr === 'sleepy') {
        L.sleep.scale.set(1, Math.max(0.35, blinkScaleY), 1);
        R.sleep.scale.set(1, Math.max(0.35, blinkScaleY), 1);
      }
    },
  };
}

interface CompanionRig {
  root: ThreeNS.Group;
  worldMover: ThreeNS.Group;
  torsoGroup: ThreeNS.Group;
  headPivot: ThreeNS.Group | null;
  leftEarPivot: ThreeNS.Group | null;
  rightEarPivot: ThreeNS.Group | null;
  legs: {
    fl: ThreeNS.Mesh;
    fr: ThreeNS.Mesh;
    bl: ThreeNS.Mesh;
    br: ThreeNS.Mesh;
  } | null;
  tail: DynamicTailMesh | null;
  eyes: ArticulatedEyeRig;
  motes: ThreeNS.Group;
  sharedGeos: Set<ThreeNS.BufferGeometry>;
  inlayUniforms: BasaltShaderUniforms | null;
  metalMat: ThreeNS.MeshStandardMaterial | null;
}

function buildLivingFoxRig(
  THREE: typeof ThreeNS,
  basaltBump: ThreeNS.Texture,
  tier: MilestoneTier,
): CompanionRig {
  const root = new THREE.Group();
  const worldMover = new THREE.Group();
  root.add(worldMover);

  const geos = getFoxSculptGeometries(THREE);
  const sharedGeos = new Set<ThreeNS.BufferGeometry>([
    geos.torso,
    geos.head,
    geos.ear,
    geos.leg,
  ]);

  const sharedUniforms: BasaltShaderUniforms = {
    uStage: { value: MILESTONE_META[tier].stage },
    uMetalColor: { value: new THREE.Color(METAL_HEX[tier]) },
    uGleam: { value: 0 },
  };

  const stoneOnlyMat = createFoxPartMaterial(THREE, basaltBump, 'stone_only', sharedUniforms);
  const earMat = createFoxPartMaterial(THREE, basaltBump, 'ear', sharedUniforms);
  const tailMat = createFoxPartMaterial(THREE, basaltBump, 'tail', sharedUniforms);

  // Articulated Torso (upright when seated, pitches forward onto 4 paws when walking!)
  const torsoGroup = new THREE.Group();
  worldMover.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(geos.torso, stoneOnlyMat);
  torsoGroup.add(torsoMesh);

  // Articulated Head + cute tiny sculpted button nose + concave leaf ears + soulful eyes
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.29, 0.05);
  torsoGroup.add(headPivot);

  const headMesh = new THREE.Mesh(geos.head, stoneOnlyMat);
  headPivot.add(headMesh);

  // Adorable tiny satin-basalt button nose tip
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    roughness: 0.38,
    metalness: 0.12,
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), noseMat);
  nose.scale.set(1.28, 0.82, 0.85);
  nose.position.set(0, -0.078, 0.448);
  headPivot.add(nose);

  const leftEarPivot = new THREE.Group();
  leftEarPivot.position.set(-0.245, 0.26, -0.01);
  leftEarPivot.rotation.set(0.08, 0.14, 0.25);
  leftEarPivot.add(new THREE.Mesh(geos.ear, earMat));
  headPivot.add(leftEarPivot);

  const rightEarPivot = new THREE.Group();
  rightEarPivot.position.set(0.245, 0.26, -0.01);
  rightEarPivot.rotation.set(0.08, -0.14, -0.25);
  const rightEarMesh = new THREE.Mesh(geos.ear, earMat);
  rightEarMesh.scale.x = -1;
  rightEarPivot.add(rightEarMesh);
  headPivot.add(rightEarPivot);

  const eyes = buildArticulatedEyes(THREE, 0.162, -0.036, 0.398, false);
  headPivot.add(eyes.group);

  // 4 adorable stubby basalt paws (parented in worldMover space for rock-solid floor contact!)
  const fl = new THREE.Mesh(geos.leg, stoneOnlyMat);
  const fr = new THREE.Mesh(geos.leg, stoneOnlyMat);
  const bl = new THREE.Mesh(geos.leg, stoneOnlyMat);
  const br = new THREE.Mesh(geos.leg, stoneOnlyMat);
  worldMover.add(fl, fr, bl, br);

  // Dynamic Spline Tail (curls tightly around seated base <-> uncurls & wags while walking!)
  const tail = createDynamicFoxTail(THREE, tailMat);
  worldMover.add(tail.mesh);

  // Subtle orbiting milestone motes
  const motes = new THREE.Group();
  const moteGeo = new THREE.OctahedronGeometry(0.032, 0);
  const moteMat = new THREE.MeshStandardMaterial({
    color: METAL_HEX[tier],
    emissive: METAL_HEX[tier],
    emissiveIntensity: 0.65,
    metalness: 0.9,
    roughness: 0.18,
  });
  for (const [mx, my, mz] of [
    [0.76, 0.56, 0.2],
    [-0.74, 0.62, 0.12],
    [0.54, -0.38, 0.48],
  ] as const) {
    const m = new THREE.Mesh(moteGeo, moteMat);
    m.position.set(mx, my, mz);
    motes.add(m);
  }
  motes.visible = false;
  worldMover.add(motes);

  return {
    root,
    worldMover,
    torsoGroup,
    headPivot,
    leftEarPivot,
    rightEarPivot,
    legs: { fl, fr, bl, br },
    tail,
    eyes,
    motes,
    sharedGeos,
    inlayUniforms: sharedUniforms,
    metalMat: moteMat,
  };
}

function buildSimpleCompanionRig(
  THREE: typeof ThreeNS,
  kind: 'stone' | 'orb',
  basaltBump: ThreeNS.Texture,
  metalBump: ThreeNS.Texture,
  tier: MilestoneTier,
): CompanionRig {
  const root = new THREE.Group();
  const worldMover = new THREE.Group();
  const torsoGroup = new THREE.Group();
  root.add(worldMover);
  worldMover.add(torsoGroup);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x35373d,
    roughness: 0.87,
    metalness: 0.05,
    bumpMap: basaltBump,
    bumpScale: 0.016,
    envMapIntensity: 0.6,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: METAL_HEX[tier],
    roughness: tier === 'base' ? 0.55 : 0.21,
    metalness: tier === 'base' ? 0.55 : 0.94,
    bumpMap: metalBump,
    bumpScale: 0.006,
    envMapIntensity: 1.45,
  });
  const stage = MILESTONE_META[tier].stage;
  let eyes: ArticulatedEyeRig;

  if (kind === 'stone') {
    const sphereWrap = new THREE.Group();
    sphereWrap.position.y = 0.06;
    sphereWrap.scale.set(1.0, 0.94, 0.96);
    sphereWrap.add(new THREE.Mesh(new THREE.SphereGeometry(0.78, 48, 36), stoneMat));

    if (stage === 1) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.778, 0.016, 16, 72), metalMat);
      ring.rotation.x = Math.PI / 2 - 0.16;
      ring.position.y = -0.1;
      sphereWrap.add(ring);
    } else if (stage === 2) {
      const pts: ThreeNS.Vector2[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const phi = -0.155 + t * 0.31;
        const r = 0.78 + Math.sin(t * Math.PI) * 0.016;
        pts.push(new THREE.Vector2(Math.cos(phi) * r, Math.sin(phi) * r));
      }
      const sash = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), metalMat);
      sash.rotation.set(0.16, 0, 0.34);
      sash.position.y = -0.06;
      sphereWrap.add(sash);
    }
    torsoGroup.add(sphereWrap);

    const footGeo = new THREE.SphereGeometry(0.2, 24, 18);
    for (const sx of [-0.32, 0.32]) {
      const foot = new THREE.Mesh(footGeo, stoneMat);
      foot.scale.set(1.12, 0.76, 1.12);
      foot.position.set(sx, -0.64, 0.24);
      torsoGroup.add(foot);
    }
    eyes = buildArticulatedEyes(THREE, 0.19, 0.12, 0.74, false);
    torsoGroup.add(eyes.group);
  } else {
    torsoGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.74, 48, 36), stoneMat));
    const podOuter = new THREE.CylinderGeometry(0.21, 0.23, 0.11, 32);
    const podCap = new THREE.CylinderGeometry(0.15, 0.15, 0.13, 24);
    const podRing = new THREE.TorusGeometry(0.165, 0.018, 12, 32);
    for (const side of [-1, 1] as const) {
      const pod = new THREE.Group();
      pod.position.set(side * 0.72, 0, 0);
      const outer = new THREE.Mesh(podOuter, metalMat);
      outer.rotation.z = Math.PI / 2;
      const cap = new THREE.Mesh(podCap, stoneMat);
      cap.rotation.z = Math.PI / 2;
      const ring = new THREE.Mesh(podRing, metalMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * 0.055;
      pod.add(outer, cap, ring);
      torsoGroup.add(pod);
    }
    if (stage === 1) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.615, 0.016, 16, 72), metalMat);
      halo.position.z = 0.412;
      torsoGroup.add(halo);
    } else if (stage === 2) {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.625, 0.048, 20, 72), metalMat);
      crown.position.z = 0.402;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.752, 0.044, 16, 48, Math.PI), metalMat);
      torsoGroup.add(crown, arch);
    }
    eyes = buildArticulatedEyes(THREE, 0.18, 0.02, 0.725, true);
    torsoGroup.add(eyes.group);
  }

  const motes = new THREE.Group();
  motes.visible = false;
  worldMover.add(motes);

  return {
    root,
    worldMover,
    torsoGroup,
    headPivot: null,
    leftEarPivot: null,
    rightEarPivot: null,
    legs: null,
    tail: null,
    eyes,
    motes,
    sharedGeos: new Set(),
    inlayUniforms: null,
    metalMat,
  };
}

type BehaviorKind =
  | 'idle'
  | 'walk_circle_settle'
  | 'walk_left_amazed'
  | 'walk_edge_peek_down'
  | 'play_bow_stretch'
  | 'curious_tilt'
  | 'tap_surprised';

export function Mascot3D({
  kind,
  mood,
  tier,
  size = 128,
  width,
  height,
  interactive = true,
  goalReached = true,
  actionSignal = null,
  onTap,
}: Mascot3DProps) {
  const w = width ?? size;
  const h = height ?? size;

  const hostRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;

  const livePropsRef = useRef({ mood, tier, goalReached });
  livePropsRef.current = { mood, tier, goalReached };

  const rigRef = useRef<CompanionRig | null>(null);
  const triggerBehaviorRef = useRef<((b: BehaviorKind) => void) | null>(null);
  const gleamPulseRef = useRef(0);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig?.inlayUniforms) return;
    rig.inlayUniforms.uStage.value = MILESTONE_META[tier].stage;
    rig.inlayUniforms.uMetalColor.value.setHex(METAL_HEX[tier]);
    if (rig.metalMat) {
      rig.metalMat.color.setHex(METAL_HEX[tier]);
      rig.metalMat.emissive.setHex(METAL_HEX[tier]);
    }
    gleamPulseRef.current = 1;
  }, [tier]);

  useEffect(() => {
    if (actionSignal && triggerBehaviorRef.current) {
      triggerBehaviorRef.current(actionSignal.action);
    }
  }, [actionSignal]);

  const rebuildTierKey = kind === 'fox' ? 'shader' : tier;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let rafId = 0;
    let visible = true;
    let docVisible = !document.hidden;
    let cleanupFn: (() => void) | null = null;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const aspect = w / Math.max(1, h);
    // Give the Fox a cozy right-of-center home perch on wide stages so he has room to trot left toward 3/3!
    const homeX = kind === 'fox' && aspect > 1.15 ? 0.24 : 0.0;

    void import('three')
      .then((THREE) => {
        if (cancelled || !host) return;

        let renderer: ThreeNS.WebGLRenderer;
        try {
          renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            powerPreference: 'default',
          });
        } catch {
          setFallback(true);
          return;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.24;
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        const canvas = renderer.domElement;
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        canvas.style.display = 'block';
        canvas.style.touchAction = interactive ? 'none' : 'auto';
        host.innerHTML = '';
        host.appendChild(canvas);

        const scene = new THREE.Scene();
        const envRT = createStudioEnv(THREE, renderer);
        scene.environment = envRT.texture;

        const camera = new THREE.PerspectiveCamera(31, aspect, 0.1, 25);
        camera.position.set(0, 0.18, 4.55);
        camera.lookAt(0, -0.04, 0);

        // Warm gallery lighting tuned to match the powdery matte basalt reference image
        const ambient = new THREE.AmbientLight(0xe4e8f2, 0.56);
        const keyLight = new THREE.DirectionalLight(0xfff8ef, 1.85);
        keyLight.position.set(-2.6, 3.9, 3.9);
        const rimLight = new THREE.DirectionalLight(0xf2f6ff, 1.35);
        rimLight.position.set(3.5, 2.0, -2.3);
        const fillLight = new THREE.DirectionalLight(0xd2dbf0, 0.65);
        fillLight.position.set(-3.2, -0.2, 2.2);
        scene.add(ambient, keyLight, rimLight, fillLight);

        const { basaltBump, metalBump } = createBasaltTextures(THREE);
        const currentTier = livePropsRef.current.tier;
        const rig =
          kind === 'fox'
            ? buildLivingFoxRig(THREE, basaltBump, currentTier)
            : buildSimpleCompanionRig(
                THREE,
                kind === 'stone' ? 'stone' : 'orb',
                basaltBump,
                metalBump,
                currentTier,
              );
        rigRef.current = rig;
        scene.add(rig.root);

        // Soft contact shadow that follows the Fox around his habitat!
        const shadowCanvas = document.createElement('canvas');
        shadowCanvas.width = 64;
        shadowCanvas.height = 64;
        const sCtx = shadowCanvas.getContext('2d')!;
        const sGrad = sCtx.createRadialGradient(32, 32, 6, 32, 32, 30);
        sGrad.addColorStop(0, 'rgba(0,0,0,0.52)');
        sGrad.addColorStop(1, 'rgba(0,0,0,0)');
        sCtx.fillStyle = sGrad;
        sCtx.fillRect(0, 0, 64, 64);
        const shadowTex = new THREE.CanvasTexture(shadowCanvas);
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.4, 1.4),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = -0.75;
        scene.add(shadowPlane);

        const drag = {
          active: false,
          moved: false,
          startX: 0,
          startY: 0,
          lastX: 0,
          lastY: 0,
          targetYaw: 0,
          targetPitch: 0,
          yaw: 0,
          pitch: 0,
          spinBoost: 0,
          lastTapAt: 0,
          tapCycle: 0,
        };

        const brain = {
          behavior: 'idle' as BehaviorKind,
          t: 0,
          duration: 0,
          nextBehaviorIn: 2.4, // Show first lively moment soon after opening Dashboard!
          tiltDir: 1,
          autoIdx: 0,
          walkPhase: 0,
          wagPhase: 0,
          blinkTimer: 1.4 + Math.random() * 2.0,
          blinkPhase: 0,
          doubleBlinkPending: false,
          earTwitchTimer: 2.6 + Math.random() * 2.5,
          earTwitchSide: 1 as -1 | 1,
          earTwitchPhase: 0,
        };

        const pose = {
          posX: homeX,
          posZ: 0,
          facingYaw: kind === 'fox' ? 0.16 : 0,
          sitBlend: 1, // 1 = seated with curled tail, 0 = standing on 4 paws with free tail
          stretchBlend: 0, // 1 = cute play-bow front stretch!
          headYaw: kind === 'fox' ? -0.08 : 0,
          headPitch: 0,
          headRoll: 0,
          earLPerk: 0,
          earRPerk: 0,
          amazeScale: 1,
        };

        const triggerBehavior = (b: BehaviorKind) => {
          brain.behavior = b;
          brain.t = 0;
          if (b === 'walk_left_amazed') {
            brain.duration = 5.4;
            gleamPulseRef.current = 0.9;
          } else if (b === 'walk_circle_settle') {
            brain.duration = 5.2;
          } else if (b === 'walk_edge_peek_down') {
            brain.duration = 4.6;
          } else if (b === 'play_bow_stretch') {
            brain.duration = 2.7;
            gleamPulseRef.current = 0.85;
          } else if (b === 'curious_tilt') {
            brain.duration = 2.2;
            brain.tiltDir = Math.random() > 0.5 ? 1 : -1;
          } else if (b === 'tap_surprised') {
            brain.duration = 1.9;
            gleamPulseRef.current = 1.0;
          } else {
            brain.duration = 0;
          }
          // Calm 6–9.5s resting interval after each active sequence so he feels peaceful & natural
          brain.nextBehaviorIn = 6.2 + Math.random() * 3.2;
          ensureLoop();
        };
        triggerBehaviorRef.current = triggerBehavior;

        let prevTime = performance.now();
        let elapsed = 0;

        const renderFrame = (now: number) => {
          if (cancelled) return;
          if (!visible || !docVisible) {
            rafId = 0;
            return;
          }

          const dt = Math.min(0.05, (now - prevTime) / 1000);
          prevTime = now;
          elapsed += dt;

          const { mood: curMood, goalReached: curGoal } = livePropsRef.current;

          rig.motes.visible = curMood === 'celebrate';
          if (rig.motes.visible && !reducedMotion) {
            rig.motes.rotation.y = elapsed * 0.85;
            rig.motes.position.y = Math.sin(elapsed * 2.2) * 0.035;
          }

          if (gleamPulseRef.current > 0.001) {
            gleamPulseRef.current = Math.max(0, gleamPulseRef.current - dt * 1.3);
          }
          if (rig.inlayUniforms) {
            rig.inlayUniforms.uGleam.value = Math.sin(gleamPulseRef.current * Math.PI);
          }

          // Autonomous habitat choreography scheduler
          if (!reducedMotion && !drag.active && kind === 'fox') {
            if (brain.behavior !== 'idle') {
              brain.t += dt;
              if (brain.t >= brain.duration) {
                brain.behavior = 'idle';
                brain.t = 0;
              }
            } else if (curMood !== 'rest' && curMood !== 'sleepy') {
              brain.nextBehaviorIn -= dt;
              if (brain.nextBehaviorIn <= 0) {
                const routine: BehaviorKind[] = curGoal
                  ? [
                      'walk_left_amazed',
                      'curious_tilt',
                      'walk_circle_settle',
                      'walk_edge_peek_down',
                      'play_bow_stretch',
                    ]
                  : [
                      'walk_circle_settle',
                      'walk_edge_peek_down',
                      'curious_tilt',
                      'walk_left_amazed',
                      'play_bow_stretch',
                    ];
                const pick = routine[brain.autoIdx % routine.length];
                brain.autoIdx++;
                triggerBehavior(pick);
              }
            }
          }

          // Default seated target state
          let targetX = homeX;
          let targetZ = 0;
          let targetYaw = kind === 'fox' ? 0.16 : 0;
          let targetSit = 1.0;
          let targetStretch = 0.0;
          let walkSpeed = 0.0;
          let wagRate = 2.2;
          let targetHeadYaw = kind === 'fox' ? -0.1 : 0;
          let targetHeadPitch = 0;
          let targetHeadRoll = 0;
          let targetEarL = 0;
          let targetEarR = 0;
          let targetAmaze = 1.0;
          let expr: EyeExpression =
            curMood === 'proud' || curMood === 'celebrate'
              ? 'happy'
              : curMood === 'rest'
                ? 'rest'
                : curMood === 'sleepy'
                  ? 'sleepy'
                  : 'open';

          if (curMood === 'rest') {
            targetHeadPitch = 0.09;
            targetEarL = -0.14;
            targetEarR = -0.14;
          } else if (curMood === 'sleepy') {
            targetHeadPitch = 0.12;
            targetHeadRoll = Math.sin(elapsed * 0.8) * 0.07;
            targetEarL = -0.1;
            targetEarR = -0.1;
          } else if (curMood === 'proud') {
            targetHeadPitch = -0.05;
            targetEarL = 0.06;
            targetEarR = 0.06;
          }

          // ==================================================================
          // Active "Living in the Box" Choreographies
          // ==================================================================
          if (!drag.active && brain.behavior !== 'idle' && kind === 'fox') {
            const bt = brain.t;
            const leftInspectX = aspect > 1.15 ? -0.58 : -0.34;

            if (brain.behavior === 'walk_left_amazed') {
              // 1) Stand up -> 2) Trot left to 3/3 Einheiten -> 3) Look up & marvel! -> 4) Trot home & sit
              if (bt < 0.6) {
                targetSit = 1 - smoothstep(0.0, 0.55, bt);
                targetYaw = lerpAngle(0.16, -1.35, smoothstep(0.1, 0.6, bt));
                targetEarL = 0.12;
                targetEarR = 0.12;
              } else if (bt < 1.85) {
                const p = smoothstep(0.6, 1.85, bt);
                targetSit = 0;
                targetX = homeX + (leftInspectX - homeX) * p;
                targetZ = Math.sin(p * Math.PI) * 0.12;
                targetYaw = -1.35;
                walkSpeed = 13.5;
                wagRate = 5.5;
                targetHeadYaw = 0.15;
              } else if (bt < 3.45) {
                // Stopped next to 3/3 Einheiten -> looks up-left and STAUNT!
                targetSit = 0;
                targetX = leftInspectX;
                targetYaw = -0.65;
                targetHeadYaw = -0.36;
                const nod = bt > 2.45 ? Math.sin((bt - 2.45) * 13.0) * 0.09 : 0;
                targetHeadPitch = -0.24 + nod;
                targetHeadRoll = 0.11;
                targetEarL = 0.22;
                targetEarR = 0.22;
                targetAmaze = 1.36;
                wagRate = 8.5; // Excited tail wag!
                expr = 'amazed';
              } else if (bt < 4.65) {
                // Turns right and trots happily back to his resting spot
                const p = smoothstep(3.45, 4.65, bt);
                targetSit = 0;
                targetX = leftInspectX + (homeX - leftInspectX) * p;
                targetZ = Math.sin(p * Math.PI) * 0.12;
                targetYaw = 1.35;
                walkSpeed = 13.5;
                wagRate = 6.0;
                expr = 'happy';
              } else {
                // Turns toward viewer, sits down, and curls tail around base
                const p = smoothstep(4.65, 5.3, bt);
                targetSit = p;
                targetX = homeX;
                targetYaw = lerpAngle(1.35, 0.16, p);
                expr = 'happy';
              }
            } else if (brain.behavior === 'walk_circle_settle') {
              // Stands up, uncurls tail, trots a cozy full 360° circle, then curls back down!
              const rx = aspect > 1.15 ? 0.34 : 0.24;
              const rz = 0.22;
              if (bt < 0.65) {
                targetSit = 1 - smoothstep(0.0, 0.6, bt);
                targetYaw = lerpAngle(0.16, -Math.PI * 0.5, smoothstep(0.1, 0.65, bt));
              } else if (bt < 4.15) {
                const p = (bt - 0.65) / 3.5;
                const ang = p * Math.PI * 2;
                targetSit = 0;
                // Circle starting & ending smoothly at (homeX, 0)
                targetX = homeX - Math.sin(ang) * rx;
                targetZ = (1 - Math.cos(ang)) * rz - rz * 0.35;
                // Tangent direction along the circle
                const dx = -Math.cos(ang) * rx;
                const dz = Math.sin(ang) * rz;
                targetYaw = Math.atan2(dx, dz);
                targetHeadYaw = -0.18; // Looks slightly inward into his cozy turn
                walkSpeed = 13.0;
                wagRate = 5.2;
                expr = p > 0.78 ? 'happy' : 'open';
              } else {
                const p = smoothstep(4.15, 5.05, bt);
                targetSit = p;
                targetX = homeX;
                targetZ = 0;
                targetYaw = lerpAngle(-Math.PI * 0.5, 0.16, p);
                targetHeadPitch = 0.05 * (1 - p);
                expr = 'happy';
              }
            } else if (brain.behavior === 'walk_edge_peek_down') {
              // Stands up, trots forward to bottom card border & peeks down at Muskelverteilung!
              const peekX = aspect > 1.15 ? -0.04 : 0;
              const peekZ = 0.34;
              if (bt < 0.55) {
                targetSit = 1 - smoothstep(0, 0.5, bt);
              } else if (bt < 1.45) {
                const p = smoothstep(0.55, 1.45, bt);
                targetSit = 0;
                targetX = homeX + (peekX - homeX) * p;
                targetZ = peekZ * p;
                targetYaw = Math.atan2(peekX - homeX, peekZ);
                walkSpeed = 12.5;
                wagRate = 5.0;
              } else if (bt < 2.95) {
                // Peeking right over the bottom edge at the muscle bars!
                targetSit = 0;
                targetX = peekX;
                targetZ = peekZ;
                targetYaw = 0;
                targetStretch = 0.32; // Dips front shoulders slightly to peer down!
                const scan = Math.sin((bt - 1.45) * 3.2) * 0.16;
                targetHeadYaw = scan;
                targetHeadPitch = 0.42;
                targetEarL = 0.16;
                targetEarR = 0.16;
                targetAmaze = 1.28;
                wagRate = 6.5;
                expr = 'amazed';
              } else if (bt < 3.9) {
                const p = smoothstep(2.95, 3.9, bt);
                targetSit = 0;
                targetX = peekX + (homeX - peekX) * p;
                targetZ = peekZ * (1 - p);
                targetYaw = Math.atan2(homeX - peekX, -peekZ);
                walkSpeed = 12.5;
              } else {
                const p = smoothstep(3.9, 4.55, bt);
                targetSit = p;
                targetX = homeX;
                targetYaw = lerpAngle(Math.PI, 0.16, p);
                expr = 'happy';
              }
            } else if (brain.behavior === 'play_bow_stretch') {
              // Adorable puppy/fox play-bow stretch + happy tail wag!
              if (bt < 0.5) {
                targetSit = 1 - smoothstep(0, 0.45, bt);
              } else if (bt < 1.95) {
                targetSit = 0;
                targetStretch = Math.sin(smoothstep(0.5, 0.9, bt) * (Math.PI * 0.5));
                if (bt > 1.55) targetStretch *= 1 - smoothstep(1.55, 1.95, bt);
                targetYaw = 0.12;
                targetHeadPitch = -0.18;
                targetEarL = 0.12;
                targetEarR = 0.12;
                wagRate = 10.5;
                expr = 'happy';
              } else {
                targetSit = smoothstep(1.95, 2.6, bt);
                expr = 'happy';
              }
            } else if (brain.behavior === 'curious_tilt') {
              targetHeadRoll = brain.tiltDir * 0.23;
              targetHeadYaw = -0.06 + brain.tiltDir * 0.08;
              targetEarL = brain.tiltDir > 0 ? 0.16 : -0.04;
              targetEarR = brain.tiltDir < 0 ? 0.16 : -0.04;
              expr = 'open';
            } else if (brain.behavior === 'tap_surprised') {
              if (bt < 0.95) {
                targetHeadPitch = -0.1;
                targetHeadRoll = 0.15;
                targetEarL = 0.22;
                targetEarR = 0.22;
                targetAmaze = 1.38;
                expr = 'amazed';
              } else {
                targetHeadRoll = 0.06;
                expr = 'happy';
              }
            }
          }

          if (drag.active) {
            targetEarL = -0.1;
            targetEarR = -0.1;
            expr = 'happy';
          }

          // Advance walk cycle & tail wag phase
          if (walkSpeed > 0.1) {
            brain.walkPhase += dt * walkSpeed;
          }
          brain.wagPhase += dt * wagRate;

          // Spontaneous realistic single-ear twitch
          let twitchL = 0;
          let twitchR = 0;
          if (!reducedMotion && kind === 'fox') {
            brain.earTwitchTimer -= dt;
            if (brain.earTwitchTimer <= 0 && brain.earTwitchPhase === 0) {
              brain.earTwitchPhase = 0.001;
              brain.earTwitchSide = Math.random() > 0.5 ? 1 : -1;
            }
            if (brain.earTwitchPhase > 0) {
              brain.earTwitchPhase += dt * 7.5;
              const flick = Math.sin(Math.min(Math.PI, brain.earTwitchPhase * Math.PI)) * 0.16;
              if (brain.earTwitchSide < 0) twitchL = flick;
              else twitchR = flick;
              if (brain.earTwitchPhase >= 1) {
                brain.earTwitchPhase = 0;
                brain.earTwitchTimer = 3.0 + Math.random() * 3.8;
              }
            }
          }

          // Natural blinking + double-blink
          let blinkScaleY = 1;
          if (!reducedMotion && (expr === 'open' || expr === 'sleepy')) {
            brain.blinkTimer -= dt;
            if (brain.blinkTimer <= 0 && brain.blinkPhase === 0) {
              brain.blinkPhase = 0.001;
              brain.doubleBlinkPending = !brain.doubleBlinkPending && Math.random() < 0.3;
            }
            if (brain.blinkPhase > 0) {
              brain.blinkPhase += dt * 6.5;
              blinkScaleY = Math.max(0.06, Math.abs(Math.cos(Math.min(Math.PI, brain.blinkPhase * Math.PI))));
              if (brain.blinkPhase >= 1) {
                brain.blinkPhase = 0;
                blinkScaleY = 1;
                brain.blinkTimer = brain.doubleBlinkPending ? 0.13 : 2.4 + Math.random() * 2.8;
              }
            }
          }

          // Smooth exponential interpolation of pose & kinematics
          const posSmooth = 1 - Math.pow(0.0008, dt);
          const rotSmooth = 1 - Math.pow(0.0012, dt);
          const fastSmooth = 1 - Math.pow(0.0001, dt);

          pose.posX += (targetX - pose.posX) * posSmooth;
          pose.posZ += (targetZ - pose.posZ) * posSmooth;
          pose.facingYaw = lerpAngle(pose.facingYaw, targetYaw, rotSmooth);
          pose.sitBlend += (targetSit - pose.sitBlend) * rotSmooth;
          pose.stretchBlend += (targetStretch - pose.stretchBlend) * rotSmooth;
          pose.headYaw += (targetHeadYaw - pose.headYaw) * rotSmooth;
          pose.headPitch += (targetHeadPitch - pose.headPitch) * rotSmooth;
          pose.headRoll += (targetHeadRoll - pose.headRoll) * rotSmooth;
          pose.earLPerk += (targetEarL - pose.earLPerk) * fastSmooth;
          pose.earRPerk += (targetEarR - pose.earRPerk) * fastSmooth;
          pose.amazeScale += (targetAmaze - pose.amazeScale) * fastSmooth;

          // User drag spring return + double-tap 360° spin
          if (!drag.active) {
            drag.targetYaw *= Math.pow(0.03, dt);
            drag.targetPitch *= Math.pow(0.03, dt);
          }
          drag.yaw += (drag.targetYaw - drag.yaw) * fastSmooth;
          drag.pitch += (drag.targetPitch - drag.pitch) * fastSmooth;
          if (drag.spinBoost > 0.005) {
            const step = drag.spinBoost * Math.min(1, dt * 6.0);
            drag.yaw += step;
            drag.spinBoost -= step;
          } else {
            drag.spinBoost = 0;
          }

          // Apply Quadruped Kinematics vs Seated Sculpture Pose
          const standAmt = 1 - pose.sitBlend;
          const walkAmp = walkSpeed > 0.1 ? standAmt : 0;
          const walkBob = Math.abs(Math.sin(brain.walkPhase)) * 0.034 * walkAmp;

          const breathSpeed = curMood === 'rest' || curMood === 'sleepy' ? 1.45 : 2.1;
          const breath = reducedMotion ? 0 : Math.sin(elapsed * breathSpeed);
          const breathY = 1 + breath * 0.014;
          const breathXZ = 1 / Math.sqrt(breathY);
          const orbHover = kind === 'orb' && !reducedMotion ? Math.sin(elapsed * 2.1) * 0.05 : 0;

          rig.worldMover.position.set(pose.posX, orbHover, pose.posZ);
          rig.worldMover.rotation.set(drag.pitch, pose.facingYaw + drag.yaw, 0);

          const torsoPitch = standAmt * 0.78 + pose.stretchBlend * 0.28;
          const torsoY = -0.14 * standAmt - 0.07 * pose.stretchBlend + walkBob;
          const torsoZ = 0.06 * standAmt;
          const torsoSwayZ = Math.sin(brain.walkPhase) * 0.045 * walkAmp;

          rig.torsoGroup.position.set(0, torsoY, torsoZ);
          rig.torsoGroup.rotation.set(torsoPitch, 0, torsoSwayZ);
          rig.torsoGroup.scale.set(breathXZ, breathY, breathXZ);

          if (rig.headPivot) {
            const idleHeadSway = reducedMotion ? 0 : Math.sin(elapsed * 0.9) * 0.028;
            // Counter-pitch head when torso pitches forward on 4 paws so Fox looks straight ahead!
            const headCounterPitch = -torsoPitch * 0.88;
            rig.headPivot.rotation.set(
              headCounterPitch + pose.headPitch + breath * 0.014 - walkBob * 0.5,
              pose.headYaw + idleHeadSway,
              pose.headRoll,
            );
          }

          if (rig.leftEarPivot && rig.rightEarPivot) {
            const walkEarBounce = Math.sin(brain.walkPhase * 2) * 0.04 * walkAmp;
            rig.leftEarPivot.rotation.z = 0.25 - pose.earLPerk - twitchL + walkEarBounce;
            rig.rightEarPivot.rotation.z = -0.25 + pose.earRPerk + twitchR - walkEarBounce;
          }

          // Animate 4 adorable stubby paws (tucked when seated, stepping trot cycle when standing/walking!)
          if (rig.legs) {
            const pA = brain.walkPhase;
            const pB = brain.walkPhase + Math.PI;
            const liftFL = Math.max(0, Math.cos(pA)) * 0.095 * walkAmp;
            const liftFR = Math.max(0, Math.cos(pB)) * 0.095 * walkAmp;
            const liftBL = Math.max(0, Math.cos(pB)) * 0.085 * walkAmp;
            const liftBR = Math.max(0, Math.cos(pA)) * 0.085 * walkAmp;

            const stretchZ = pose.stretchBlend * 0.15;
            const stretchRot = -pose.stretchBlend * 0.52;

            rig.legs.fl.position.set(-0.145, -0.475 + liftFL - pose.stretchBlend * 0.03, 0.165 + stretchZ);
            rig.legs.fr.position.set(0.145, -0.475 + liftFR - pose.stretchBlend * 0.03, 0.165 + stretchZ);
            rig.legs.fl.rotation.x = -Math.sin(pA) * 0.48 * walkAmp + stretchRot;
            rig.legs.fr.rotation.x = -Math.sin(pB) * 0.48 * walkAmp + stretchRot;

            const backZ = -0.09 * pose.sitBlend - 0.19 * standAmt;
            const backScale = 0.72 * pose.sitBlend + 1.0 * standAmt;
            rig.legs.bl.position.set(-0.155, -0.475 + liftBL, backZ);
            rig.legs.br.position.set(0.155, -0.475 + liftBR, backZ);
            rig.legs.bl.scale.setScalar(backScale);
            rig.legs.br.scale.setScalar(backScale);
            rig.legs.bl.rotation.x = -Math.sin(pB) * 0.44 * walkAmp;
            rig.legs.br.rotation.x = -Math.sin(pA) * 0.44 * walkAmp;
          }

          // Update dynamic curling / wagging spline tail
          if (rig.tail) {
            rig.tail.update(pose.sitBlend, brain.wagPhase, walkBob);
          }

          rig.eyes.setExpression(expr, blinkScaleY, pose.amazeScale);

          shadowPlane.position.x = pose.posX;
          shadowPlane.position.z = pose.posZ;
          const shadowWidth = 1.0 + standAmt * 0.16;
          shadowPlane.scale.set(shadowWidth, 1.0 + standAmt * 0.22, 1);

          renderer.render(scene, camera);

          if (!reducedMotion || drag.active || Math.abs(drag.yaw) > 0.005 || gleamPulseRef.current > 0) {
            rafId = window.requestAnimationFrame(renderFrame);
          } else {
            rafId = 0;
          }
        };

        const ensureLoop = () => {
          if (!rafId && visible && docVisible && !cancelled) {
            prevTime = performance.now();
            rafId = window.requestAnimationFrame(renderFrame);
          }
        };

        ensureLoop();

        const onVisChange = () => {
          docVisible = !document.hidden;
          if (docVisible) ensureLoop();
        };
        document.addEventListener('visibilitychange', onVisChange);

        const io = new IntersectionObserver(
          (entries) => {
            visible = entries[0]?.isIntersecting ?? true;
            if (visible) ensureLoop();
          },
          { threshold: 0.05 },
        );
        io.observe(host);

        const onPointerDown = (e: PointerEvent) => {
          if (!interactive) return;
          drag.active = true;
          drag.moved = false;
          drag.startX = drag.lastX = e.clientX;
          drag.startY = drag.lastY = e.clientY;
          canvas.setPointerCapture(e.pointerId);
          ensureLoop();
        };
        const onPointerMove = (e: PointerEvent) => {
          if (!drag.active) return;
          const dx = e.clientX - drag.lastX;
          const dy = e.clientY - drag.lastY;
          drag.lastX = e.clientX;
          drag.lastY = e.clientY;
          if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
            drag.moved = true;
          }
          drag.targetYaw = Math.max(-1.35, Math.min(1.35, drag.targetYaw + dx * 0.022));
          drag.targetPitch = Math.max(-0.48, Math.min(0.48, drag.targetPitch + dy * 0.018));
          ensureLoop();
        };
        const onPointerEnd = (e: PointerEvent) => {
          if (!drag.active) return;
          drag.active = false;
          if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
          if (!drag.moved) {
            const now = performance.now();
            const isDouble = now - drag.lastTapAt < 320;
            drag.lastTapAt = now;
            if (isDouble) {
              drag.spinBoost += Math.PI * 2;
              triggerBehavior('play_bow_stretch');
            } else {
              const tapReactions: BehaviorKind[] = [
                'play_bow_stretch',
                'walk_left_amazed',
                'walk_circle_settle',
                'walk_edge_peek_down',
                'tap_surprised',
              ];
              triggerBehavior(tapReactions[drag.tapCycle % tapReactions.length]);
              drag.tapCycle++;
            }
            onTapRef.current?.();
          }
          ensureLoop();
        };

        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', onPointerEnd);
        canvas.addEventListener('pointercancel', onPointerEnd);

        cleanupFn = () => {
          window.cancelAnimationFrame(rafId);
          rigRef.current = null;
          triggerBehaviorRef.current = null;
          document.removeEventListener('visibilitychange', onVisChange);
          io.disconnect();
          canvas.removeEventListener('pointerdown', onPointerDown);
          canvas.removeEventListener('pointermove', onPointerMove);
          canvas.removeEventListener('pointerup', onPointerEnd);
          canvas.removeEventListener('pointercancel', onPointerEnd);

          scene.traverse((obj) => {
            const mesh = obj as ThreeNS.Mesh;
            if (mesh.geometry && !rig.sharedGeos.has(mesh.geometry)) {
              mesh.geometry.dispose();
            }
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m) => m.dispose());
            } else if (mesh.material) {
              mesh.material.dispose();
            }
          });
          basaltBump.dispose();
          metalBump.dispose();
          shadowTex.dispose();
          envRT.dispose();
          renderer.dispose();
          if (canvas.parentElement === host) host.removeChild(canvas);
        };
      })
      .catch(() => {
        if (!cancelled) setFallback(true);
      });

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, [kind, rebuildTierKey, w, h, interactive]);

  if (fallback) {
    return <MascotAvatar kind={kind} mood={mood} tier={tier} size={Math.min(w, h)} />;
  }

  return (
    <div
      ref={hostRef}
      className="mascot-3d-host"
      style={{ width: w, height: h }}
      role="img"
      aria-label="Lebendiger 3D-Fuchs-Begleiter"
    />
  );
}
