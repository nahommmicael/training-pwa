import * as T from 'three';
import { regionKeys, type Region } from './data';

const REGION_INDEX = Object.fromEntries(regionKeys.map((k, i) => [k, i + 1])) as Record<
  Region,
  number
>;

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smooth super-ellipsoidal Gaussian lobe in symmetric body coordinates. */
function lobe(
  ax: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  power = 2.2,
) {
  const dx = Math.abs((ax - cx) / rx);
  const dy = Math.abs((y - cy) / ry);
  const dz = rz > 0 ? Math.abs((z - cz) / rz) : 0;
  const d = Math.pow(dx, power) + Math.pow(dy, power) + Math.pow(dz, power);
  return Math.exp(-d * 1.35);
}

/**
 * Evaluates smooth organic membership weights (0..1) for all 18 anatomical muscle groups
 * on the CC0 Athletic Male & Female Base Meshes (y in [-0.95, +0.95], facing +z, mirrored on x).
 */
export function evaluateMuscleWeights(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  out: Float32Array,
  female = false,
) {
  out.fill(0);
  const ax = Math.abs(x);
  const anx = x < 0 ? -nx : nx; // outward lateral normal (> 0 points away from midline)

  // Clean anatomical separation between torso and A-pose arms (measured on male-atlas.bin & female-atlas.bin)
  const armDivider = female
    ? 0.155 + Math.max(0, 0.42 - y) * 0.38
    : 0.186 + Math.max(0, 0.42 - y) * 0.34;
  const armSide = smoothstep(armDivider - 0.024, armDivider + 0.024, ax);
  const armHeight = female
    ? smoothstep(-0.07, 0.0, y) * smoothstep(0.61, 0.53, y)
    : smoothstep(-0.08, -0.01, y) * smoothstep(0.63, 0.54, y);
  const isArm = armSide * armHeight;
  const isTorso = female
    ? (1 - isArm) * smoothstep(0.05, 0.13, y) * smoothstep(0.69, 0.62, y)
    : (1 - isArm) * smoothstep(-0.04, 0.03, y) * smoothstep(0.71, 0.64, y);
  const isLeg = female
    ? (1 - isArm) * smoothstep(0.16, 0.08, y) * smoothstep(-0.84, -0.76, y)
    : (1 - isArm) * smoothstep(0.11, 0.02, y) * smoothstep(-0.84, -0.76, y);

  // Arm longitudinal coordinate from shoulder (0.0) -> elbow (~0.29) -> wrist (~0.53)
  const armT = female
    ? (ax - 0.19) * 0.418 + (0.52 - y) * 0.908
    : (ax - 0.23) * 0.4472 + (0.51 - y) * 0.8944;

  const front = smoothstep(-0.1, 0.38, nz);
  const strictFront = smoothstep(0.05, 0.48, nz);
  const back = smoothstep(0.1, -0.38, nz);
  const strictBack = smoothstep(-0.05, -0.48, nz);
  const outer = smoothstep(-0.05, 0.45, anx);
  const inner = smoothstep(0.05, -0.35, anx);

  const set = (id: Region, w: number) => {
    const i = REGION_INDEX[id] - 1;
    if (w > out[i]) out[i] = w;
  };

  // --- UPPER TORSO & CORE ---
  if (isTorso > 0.001) {
    if (female) {
      // Chest: athletic upper front torso
      set(
        'chest',
        isTorso *
          front *
          smoothstep(0.03, 0.085, z) *
          lobe(ax, y, z, 0.072, 0.475, 0.125, 0.099, 0.079, 0.14, 2.1),
      );

      // Traps: upper neck-shoulder ridge + upper back trapezius hood
      const trapRidge =
        isTorso *
        smoothstep(0.54, 0.585, y) *
        smoothstep(0.68, 0.635, y) *
        lobe(ax, y, z, 0.085, 0.59, -0.03, 0.085, 0.055, 0.12, 2.0) *
        smoothstep(-0.2, 0.35, ny - nz * 0.35);
      const trapBack =
        isTorso *
        back *
        smoothstep(-0.04, -0.09, z) *
        lobe(ax, y, z, 0.04, 0.54, -0.12, 0.075, 0.1, 0.11, 2.0);
      set('traps', Math.max(trapRidge, trapBack));

      // Upper back: scapular / rhomboid / infraspinatus region
      set(
        'upper_back',
        isTorso *
          strictBack *
          smoothstep(-0.04, -0.09, z) *
          lobe(ax, y, z, 0.105, 0.47, -0.125, 0.085, 0.088, 0.11, 2.2),
      );

      // Lats: mid-back taper sweeping around lateral ribcage
      set(
        'lats',
        isTorso *
          smoothstep(0.28, -0.18, nz) *
          smoothstep(0.02, -0.045, z) *
          lobe(ax, y, z, 0.118, 0.34, -0.08, 0.075, 0.115, 0.11, 2.2),
      );

      // Lower back: vertical erector spinae columns above glutes
      set(
        'lower_back',
        isTorso *
          strictBack *
          smoothstep(-0.03, -0.07, z) *
          lobe(ax, y, z, 0.042, 0.215, -0.085, 0.062, 0.095, 0.095, 2.2),
      );

      // Abs: sculpted central rectus abdominis
      set(
        'abs',
        isTorso *
          strictFront *
          smoothstep(0.04, 0.085, z) *
          lobe(ax, y, z, 0.028, 0.245, 0.11, 0.055, 0.145, 0.1, 2.5),
      );

      // Obliques: lateral waist & core
      set(
        'obliques',
        isTorso *
          smoothstep(-0.35, 0.15, nz) *
          smoothstep(-0.04, 0.015, z) *
          lobe(ax, y, z, 0.115, 0.235, 0.035, 0.055, 0.135, 0.095, 2.3),
      );
    } else {
      // Chest: broad sculpted pectorals across upper front torso
      set(
        'chest',
        isTorso *
          front *
          smoothstep(0.02, 0.075, z) *
          lobe(ax, y, z, 0.087, 0.472, 0.105, 0.115, 0.082, 0.14, 2.1),
      );

      // Traps: upper neck-shoulder ridge (front/top/back) + upper back trapezius hood
      const trapRidge =
        isTorso *
        smoothstep(0.555, 0.6, y) *
        smoothstep(0.7, 0.655, y) *
        lobe(ax, y, z, 0.105, 0.61, -0.02, 0.095, 0.055, 0.12, 2.0) *
        smoothstep(-0.2, 0.35, ny - nz * 0.35);
      const trapBack =
        isTorso *
        back *
        smoothstep(-0.03, -0.08, z) *
        lobe(ax, y, z, 0.045, 0.545, -0.105, 0.082, 0.11, 0.11, 2.0);
      set('traps', Math.max(trapRidge, trapBack));

      // Upper back: scapular / rhomboid / infraspinatus region
      set(
        'upper_back',
        isTorso *
          strictBack *
          smoothstep(-0.04, -0.09, z) *
          lobe(ax, y, z, 0.125, 0.47, -0.12, 0.092, 0.092, 0.11, 2.2),
      );

      // Lats: V-taper mid-back sweeping around lateral ribcage
      set(
        'lats',
        isTorso *
          smoothstep(0.28, -0.18, nz) *
          smoothstep(0.03, -0.04, z) *
          lobe(ax, y, z, 0.145, 0.31, -0.075, 0.082, 0.125, 0.11, 2.2),
      );

      // Lower back: vertical erector spinae columns above glutes
      set(
        'lower_back',
        isTorso *
          strictBack *
          smoothstep(-0.035, -0.08, z) *
          lobe(ax, y, z, 0.048, 0.135, -0.095, 0.068, 0.115, 0.095, 2.2),
      );

      // Abs: sculpted central rectus abdominis (six-pack + lower abs)
      set(
        'abs',
        isTorso *
          strictFront *
          smoothstep(0.04, 0.09, z) *
          lobe(ax, y, z, 0.034, 0.21, 0.105, 0.064, 0.175, 0.1, 2.6),
      );

      // Obliques (+ serratus transition): lateral core waist & lower V-line
      set(
        'obliques',
        isTorso *
          smoothstep(-0.35, 0.15, nz) *
          smoothstep(-0.045, 0.015, z) *
          lobe(ax, y, z, 0.142, 0.205, 0.035, 0.062, 0.165, 0.095, 2.3),
      );
    }
  }

  // --- SHOULDERS & ARMS ---
  if (isArm > 0.001) {
    const deltBand = smoothstep(-0.07, 0.0, armT) * smoothstep(0.165, 0.105, armT);
    const upperArmBand = smoothstep(0.095, 0.145, armT) * smoothstep(0.295, 0.24, armT);
    const forearmBand = smoothstep(0.28, 0.335, armT) * smoothstep(0.54, 0.48, armT);
    const az = female ? z + 0.042 : z;

    // Deltoids: smooth anterior / lateral / posterior wrap over shoulder cap
    set(
      'front_delts',
      isArm * deltBand * smoothstep(-0.08, 0.42, nz) * smoothstep(-0.015, 0.04, az),
    );
    set(
      'side_delts',
      isArm *
        deltBand *
        smoothstep(0.12, 0.55, anx + ny * 0.4) *
        smoothstep(0.09, 0.02, Math.abs(az + 0.01)),
    );
    set(
      'rear_delts',
      isArm * deltBand * smoothstep(0.05, -0.45, nz) * smoothstep(-0.01, -0.065, az),
    );

    // Biceps & Triceps along upper arm
    set(
      'biceps',
      isArm * upperArmBand * smoothstep(-0.15, 0.28, nz) * smoothstep(-0.035, 0.015, az),
    );
    set(
      'triceps',
      isArm * upperArmBand * smoothstep(0.08, -0.38, nz) * smoothstep(0.015, -0.035, az),
    );

    // Forearms: full 360° muscular wrap stopping cleanly at the wrist
    set('forearms', isArm * forearmBand);
  }

  // --- HIPS & LEGS ---
  if (isLeg > 0.001) {
    if (female) {
      // Glutes: full anatomical female glute sweep peaking around y=0.02, z=-0.15
      set(
        'glutes',
        isLeg *
          smoothstep(0.15, -0.22, nz) *
          smoothstep(-0.01, -0.055, z) *
          lobe(ax, y, z, 0.095, 0.015, -0.135, 0.118, 0.125, 0.125, 2.3),
      );

      // Quads: anterior & outer thigh tapering cleanly above knee
      set(
        'quads',
        isLeg *
          smoothstep(-0.2, 0.25, nz + anx * 0.35) *
          smoothstep(-0.035, 0.01, z) *
          lobe(ax, y, z, 0.125, -0.23, 0.05, 0.088, 0.205, 0.115, 2.4),
      );

      // Adductors: inner upper thigh
      set(
        'adductors',
        isLeg *
          inner *
          smoothstep(0.115, 0.06, ax) *
          lobe(ax, y, z, 0.055, -0.22, 0.0, 0.052, 0.12, 0.085, 2.2),
      );

      // Hamstrings: posterior thigh below glutes & above back of knee
      set(
        'hamstrings',
        isLeg *
          strictBack *
          smoothstep(-0.015, -0.055, z) *
          lobe(ax, y, z, 0.12, -0.295, -0.085, 0.085, 0.135, 0.105, 2.4),
      );

      // Calves: posterior lower leg (gastrocnemius + soleus)
      set(
        'calves',
        isLeg *
          smoothstep(0.15, -0.22, nz) *
          smoothstep(-0.025, -0.065, z) *
          lobe(ax, y, z, 0.155, -0.58, -0.12, 0.082, 0.15, 0.1, 2.3),
      );
    } else {
      // Glutes: full rounded upper-to-lower glute sweep (centered at real posterior depth cz=-0.12)
      set(
        'glutes',
        isLeg *
          smoothstep(0.15, -0.22, nz) *
          smoothstep(-0.01, -0.05, z) *
          lobe(ax, y, z, 0.105, -0.075, -0.12, 0.12, 0.125, 0.125, 2.3),
      );

      // Quads: full upper-to-lower anterior & outer thigh tapering cleanly above knee
      set(
        'quads',
        isLeg *
          smoothstep(-0.2, 0.25, nz + anx * 0.35) *
          smoothstep(-0.04, 0.01, z) *
          lobe(ax, y, z, 0.145, -0.23, 0.055, 0.095, 0.215, 0.12, 2.4),
      );

      // Adductors: inner upper thigh
      set(
        'adductors',
        isLeg *
          inner *
          smoothstep(0.115, 0.06, ax) *
          lobe(ax, y, z, 0.055, -0.225, 0.0, 0.052, 0.125, 0.085, 2.2),
      );

      // Hamstrings: posterior thigh below glutes & above back of knee
      set(
        'hamstrings',
        isLeg *
          strictBack *
          smoothstep(-0.015, -0.055, z) *
          lobe(ax, y, z, 0.132, -0.315, -0.085, 0.09, 0.135, 0.105, 2.4),
      );

      // Calves: posterior lower leg (gastrocnemius + soleus) centered on calf belly
      set(
        'calves',
        isLeg *
          smoothstep(0.15, -0.22, nz) *
          smoothstep(-0.025, -0.065, z) *
          lobe(ax, y, z, 0.16, -0.585, -0.115, 0.085, 0.15, 0.1, 2.3),
      );
    }
  }

  // Slight boost to lateral outer hip glute medius continuity
  if (isLeg > 0.001 && outer > 0.25 && y > (female ? -0.08 : -0.14) && y < (female ? 0.12 : 0.04)) {
    set(
      'glutes',
      isLeg *
        outer *
        lobe(
          ax,
          y,
          z,
          female ? 0.185 : 0.19,
          female ? 0.02 : -0.05,
          -0.025,
          0.058,
          0.088,
          0.075,
          2.0,
        ) *
        0.85,
    );
  }
}

/** Returns the dominant muscle region at a 3D hit point on the CC0 mesh, or undefined on neutral areas (head/hands/feet). */
export function classifyAtlasPoint(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  female = false,
): Region | undefined {
  const weights = new Float32Array(regionKeys.length);
  evaluateMuscleWeights(x, y, z, nx, ny, nz, weights, female);
  let bestIdx = -1;
  let bestW = 0.16;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] > bestW) {
      bestW = weights[i];
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? regionKeys[bestIdx] : undefined;
}

export function classifyMalePoint(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): Region | undefined {
  return classifyAtlasPoint(x, y, z, nx, ny, nz, false);
}

/**
 * Decodes a quantized mobile binary (male-atlas.bin / female-atlas.bin) into a Three.js BufferGeometry
 * enriched with smooth top-3 per-vertex muscle indices (`muscleIdx`) & weights (`muscleWt`).
 */
export function decodeAtlasMesh(buffer: ArrayBuffer, female = false): T.BufferGeometry {
  const view = new DataView(buffer);
  const vertCount = view.getUint32(0, true);
  const idxCount = view.getUint32(4, true);
  const min = [view.getFloat32(8, true), view.getFloat32(12, true), view.getFloat32(16, true)];
  const max = [view.getFloat32(20, true), view.getFloat32(24, true), view.getFloat32(28, true)];

  const headerBytes = 32;
  const qPos = new Int16Array(buffer, headerBytes, vertCount * 3);
  const qIdx = new Uint16Array(buffer, headerBytes + vertCount * 3 * 2, idxCount);

  const positions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    for (let k = 0; k < 3; k++) {
      const u = (qPos[i * 3 + k] + 32767) / 65534;
      positions[i * 3 + k] = min[k] + u * (max[k] - min[k]);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setIndex(new T.BufferAttribute(new Uint16Array(qIdx), 1));
  geo.computeVertexNormals();

  const normals = geo.getAttribute('normal') as T.BufferAttribute;
  // Soften sharp normal changes at the mesh’s clothing seams without moving the surface.
  const neighbors = new Float32Array(vertCount * 3);
  const degree = new Uint16Array(vertCount);
  for (let pass = 0; pass < (female ? 1 : 6); pass++) {
    neighbors.fill(0);
    for (let i = 0; i < idxCount; i++) {
      const a = qIdx[i],
        b = qIdx[i % 3 === 2 ? i - 2 : i + 1];
      if (!pass) degree[a]++;
      for (let k = 0; k < 3; k++) neighbors[a * 3 + k] += normals.array[b * 3 + k];
    }
    const normal = new T.Vector3();
    for (let i = 0; i < vertCount; i++) {
      if (!degree[i]) continue;
      // The hem is denser than its surroundings. Blend only the narrow band on extra passes.
      const y = positions[i * 3 + 1];
      if (pass && (y < -0.29 || y > -0.18 || Math.abs(positions[i * 3]) > 0.25)) continue;
      normal.fromArray(neighbors, 3 * i).multiplyScalar(0.65 / degree[i]);
      normal
        .set(
          normal.x + 0.35 * normals.getX(i),
          normal.y + 0.35 * normals.getY(i),
          normal.z + 0.35 * normals.getZ(i),
        )
        .normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
  }
  // Signed normal variation along each edge approximates local cavity shading.
  // Bake before upload so the effect is independent of viewport and rotation.
  const cavity = new Float32Array(vertCount);
  const delta = new T.Vector3(), dn = new T.Vector3(), temp = new T.Vector3();
  for (let i = 0; i < idxCount; i++) {
    const a = qIdx[i], b = qIdx[i % 3 === 2 ? i - 2 : i + 1];
    delta.fromArray(positions, a * 3).sub(temp.fromArray(positions, b * 3));
    dn.fromBufferAttribute(normals, a).sub(temp.fromBufferAttribute(normals, b));
    cavity[a] -= dn.dot(delta) / Math.max(0.00004, delta.lengthSq());
  }
  for (let i = 0; i < vertCount; i++) {
    cavity[i] = 1 - 0.63 * smoothstep(0, 24, cavity[i] / Math.max(1, degree[i]));
  }
  geo.setAttribute('occlusion', new T.BufferAttribute(cavity, 1));

  const muscleIdx = new Float32Array(vertCount * 3);
  const muscleWt = new Float32Array(vertCount * 3);
  const scratch = new Float32Array(regionKeys.length);

  for (let v = 0; v < vertCount; v++) {
    const px = positions[v * 3];
    const py = positions[v * 3 + 1];
    const pz = positions[v * 3 + 2];
    const nx = normals.getX(v);
    const ny = normals.getY(v);
    const nz = normals.getZ(v);

    evaluateMuscleWeights(px, py, pz, nx, ny, nz, scratch, female);

    // Keep top 3 contributing muscles per vertex for silky-smooth organic heatmap blending
    let i0 = 0,
      i1 = 0,
      i2 = 0;
    let w0 = 0,
      w1 = 0,
      w2 = 0;
    for (let m = 0; m < scratch.length; m++) {
      const w = scratch[m];
      if (w < 0.015) continue;
      if (w > w0) {
        i2 = i1;
        w2 = w1;
        i1 = i0;
        w1 = w0;
        i0 = m + 1;
        w0 = w;
      } else if (w > w1) {
        i2 = i1;
        w2 = w1;
        i1 = m + 1;
        w1 = w;
      } else if (w > w2) {
        i2 = m + 1;
        w2 = w;
      }
    }

    // Normalize softly if overlapping lobes exceed 1.0 so seams stay seamless and never spike
    const sum = w0 + w1 + w2;
    const scale = sum > 1 ? 1 / sum : 1;
    muscleIdx[v * 3] = i0;
    muscleIdx[v * 3 + 1] = i1;
    muscleIdx[v * 3 + 2] = i2;
    muscleWt[v * 3] = w0 * scale;
    muscleWt[v * 3 + 1] = w1 * scale;
    muscleWt[v * 3 + 2] = w2 * scale;
  }

  geo.setAttribute('muscleIdx', new T.Float32BufferAttribute(muscleIdx, 3));
  geo.setAttribute('muscleWt', new T.Float32BufferAttribute(muscleWt, 3));
  return geo;
}

export function decodeMaleAtlas(buffer: ArrayBuffer): T.BufferGeometry {
  return decodeAtlasMesh(buffer, false);
}
