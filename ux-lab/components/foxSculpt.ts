import type * as ThreeNS from 'three';

type SdfFn = (x: number, y: number, z: number) => number;
type AoFn = (x: number, y: number, z: number) => number;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function sdEllipsoid(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number {
  const px = x - cx;
  const py = y - cy;
  const pz = z - cz;
  const k0 = Math.hypot(px / rx, py / ry, pz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  return (k0 * (k0 - 1)) / k1;
}

function sdRoundCone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;

  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const y = pax * bax + pay * pay * 0 + pay * bay + paz * baz;
  const z = y - l2;
  const cx = pax * l2 - bax * y;
  const cy = pay * l2 - bay * y;
  const cz = paz * l2 - baz * y;
  const x2 = cx * cx + cy * cy + cz * cz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// ============================================================================
// Surface Nets + Newton Surface Projection + Exact Analytical Normals
// ============================================================================

const EDGE_CORNERS: ReadonlyArray<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

const CORNER_OFFSETS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

function sdfGrad(sdf: SdfFn, x: number, y: number, z: number, eps = 0.0025): [number, number, number] {
  const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
  const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
  const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
  return [gx / (2 * eps), gy / (2 * eps), gz / (2 * eps)];
}

function extractSmoothSdfMesh(
  THREE: typeof ThreeNS,
  sdf: SdfFn,
  aoFn: AoFn,
  bounds: [number, number, number, number, number, number],
  res: number,
): ThreeNS.BufferGeometry {
  const [minX, maxX, minY, maxY, minZ, maxZ] = bounds;
  const nx = res;
  const ny = res;
  const nz = res;
  const sx = (maxX - minX) / nx;
  const sy = (maxY - minY) / ny;
  const sz = (maxZ - minZ) / nz;

  const strideY = nx + 1;
  const strideZ = (nx + 1) * (ny + 1);
  const vals = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));

  for (let z = 0; z <= nz; z++) {
    const pz = minZ + z * sz;
    for (let y = 0; y <= ny; y++) {
      const py = minY + y * sy;
      const base = z * strideZ + y * strideY;
      for (let x = 0; x <= nx; x++) {
        vals[base + x] = sdf(minX + x * sx, py, pz);
      }
    }
  }

  const cellStrideY = nx;
  const cellStrideZ = nx * ny;
  const cellToVert = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];

  const cornerVals = new Float32Array(8);
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const v = vals[(z + oz) * strideZ + (y + oy) * strideY + (x + ox)];
          cornerVals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let ax = 0;
        let ay = 0;
        let az = 0;
        let count = 0;
        for (let e = 0; e < 12; e++) {
          const [c0, c1] = EDGE_CORNERS[e];
          const v0 = cornerVals[c0];
          const v1 = cornerVals[c1];
          if ((v0 < 0) === (v1 < 0)) continue;
          const t = v0 / (v0 - v1);
          const [x0, y0, z0] = CORNER_OFFSETS[c0];
          const [x1, y1, z1] = CORNER_OFFSETS[c1];
          ax += x0 + (x1 - x0) * t;
          ay += y0 + (y1 - y0) * t;
          az += z0 + (z1 - z0) * t;
          count++;
        }

        if (count === 0) continue;
        let vx = minX + (x + ax / count) * sx;
        let vy = minY + (y + ay / count) * sy;
        let vz = minZ + (z + az / count) * sz;

        for (let iter = 0; iter < 2; iter++) {
          const f = sdf(vx, vy, vz);
          const [gx, gy, gz] = sdfGrad(sdf, vx, vy, vz);
          const g2 = gx * gx + gy * gy + gz * gz;
          if (g2 > 1e-8) {
            const step = clamp(f / g2, -sx * 0.65, sx * 0.65);
            vx -= gx * step;
            vy -= gy * step;
            vz -= gz * step;
          }
        }

        const vid = positions.length / 3;
        positions.push(vx, vy, vz);
        cellToVert[z * cellStrideZ + y * cellStrideY + x] = vid;
      }
    }
  }

  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (!flip) {
      indices.push(a, b, c, a, c, d);
    } else {
      indices.push(a, c, b, a, d, c);
    }
  };

  for (let z = 1; z < nz; z++) {
    for (let y = 1; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const v0 = vals[z * strideZ + y * strideY + x];
        const v1 = vals[z * strideZ + y * strideY + (x + 1)];
        if ((v0 < 0) !== (v1 < 0)) {
          const c00 = cellToVert[(z - 1) * cellStrideZ + (y - 1) * cellStrideY + x];
          const c10 = cellToVert[(z - 1) * cellStrideZ + y * cellStrideY + x];
          const c11 = cellToVert[z * cellStrideZ + y * cellStrideY + x];
          const c01 = cellToVert[z * cellStrideZ + (y - 1) * cellStrideY + x];
          pushQuad(c00, c10, c11, c01, v0 >= 0);
        }
      }
    }
  }
  for (let z = 1; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 1; x < nx; x++) {
        const v0 = vals[z * strideZ + y * strideY + x];
        const v1 = vals[z * strideZ + (y + 1) * strideY + x];
        if ((v0 < 0) !== (v1 < 0)) {
          const c00 = cellToVert[(z - 1) * cellStrideZ + y * cellStrideY + (x - 1)];
          const c10 = cellToVert[z * cellStrideZ + y * cellStrideY + (x - 1)];
          const c11 = cellToVert[z * cellStrideZ + y * cellStrideY + x];
          const c01 = cellToVert[(z - 1) * cellStrideZ + y * cellStrideY + x];
          pushQuad(c00, c10, c11, c01, v0 >= 0);
        }
      }
    }
  }
  for (let z = 0; z < nz; z++) {
    for (let y = 1; y < ny; y++) {
      for (let x = 1; x < nx; x++) {
        const v0 = vals[z * strideZ + y * strideY + x];
        const v1 = vals[(z + 1) * strideZ + y * strideY + x];
        if ((v0 < 0) !== (v1 < 0)) {
          const c00 = cellToVert[z * cellStrideZ + (y - 1) * cellStrideY + (x - 1)];
          const c10 = cellToVert[z * cellStrideZ + (y - 1) * cellStrideY + x];
          const c11 = cellToVert[z * cellStrideZ + y * cellStrideY + x];
          const c01 = cellToVert[z * cellStrideZ + y * cellStrideY + (x - 1)];
          pushQuad(c00, c10, c11, c01, v0 >= 0);
        }
      }
    }
  }

  const vertCount = positions.length / 3;
  const acc = new Float32Array(positions.length);
  const deg = new Uint16Array(vertCount);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      acc[u * 3] += positions[v * 3];
      acc[u * 3 + 1] += positions[v * 3 + 1];
      acc[u * 3 + 2] += positions[v * 3 + 2];
      deg[u]++;
      acc[v * 3] += positions[u * 3];
      acc[v * 3 + 1] += positions[u * 3 + 1];
      acc[v * 3 + 2] += positions[u * 3 + 2];
      deg[v]++;
    }
  }

  const posArr = new Float32Array(positions.length);
  const normArr = new Float32Array(positions.length);
  const uvArr = new Float32Array(vertCount * 2);
  const aoArr = new Float32Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    let vx = positions[i * 3];
    let vy = positions[i * 3 + 1];
    let vz = positions[i * 3 + 2];

    if (deg[i] > 0) {
      vx = vx * 0.62 + (acc[i * 3] / deg[i]) * 0.38;
      vy = vy * 0.62 + (acc[i * 3 + 1] / deg[i]) * 0.38;
      vz = vz * 0.62 + (acc[i * 3 + 2] / deg[i]) * 0.38;

      const f = sdf(vx, vy, vz);
      const [gx, gy, gz] = sdfGrad(sdf, vx, vy, vz);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 1e-8) {
        const step = clamp(f / g2, -sx * 0.5, sx * 0.5);
        vx -= gx * step;
        vy -= gy * step;
        vz -= gz * step;
      }
    }

    posArr[i * 3] = vx;
    posArr[i * 3 + 1] = vy;
    posArr[i * 3 + 2] = vz;

    const [gx, gy, gz] = sdfGrad(sdf, vx, vy, vz, 0.003);
    const gl = Math.hypot(gx, gy, gz) || 1;
    normArr[i * 3] = gx / gl;
    normArr[i * 3 + 1] = gy / gl;
    normArr[i * 3 + 2] = gz / gl;

    uvArr[i * 2] = 0.5 + Math.atan2(vx, vz) / (Math.PI * 2);
    uvArr[i * 2 + 1] = 0.5 + vy * 0.65;
    aoArr[i] = aoFn(vx, vy, vz);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('aAo', new THREE.BufferAttribute(aoArr, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

// ============================================================================
// Cute Chibi-Fox SDF Parts (Plump Torso, Baby-Schema Head, Concave Leaf Ears)
// ============================================================================

// Articulated Torso (works both upright-seated AND pitched-forward on 4 cute paws!)
function foxTorsoSdf(x: number, y: number, z: number): number {
  // Plump rounded haunches (flat-soft bottom when seated, round rear when standing!)
  const hips = sdEllipsoid(x, y, z, 0.0, -0.44, -0.04, 0.38, 0.32, 0.36);
  // Smooth continuous pear-chest tapering gently up into wider neck collar (no harsh neck pinch!)
  const spine = sdRoundCone(x, y, z, 0.0, -0.42, -0.03, 0.0, 0.08, 0.03, 0.35, 0.27);
  // Soft puffed-out front chest
  const chest = sdEllipsoid(x, y, z, 0.0, -0.15, 0.09, 0.29, 0.27, 0.26);
  // Smooth ball-joint dome overlapping inside the lower head
  const collar = sdCapsule(x, y, z, 0.0, 0.05, 0.03, 0.0, 0.23, 0.04, 0.235);

  let d = smin(hips, spine, 0.14);
  d = smin(d, chest, 0.14);
  d = smin(d, collar, 0.1);

  // Soft flat-bevelled seated base
  d = smax(d, -0.73 - y, 0.07);
  return d;
}

function foxTorsoAo(_x: number, y: number): number {
  const bottomAo = clamp((y + 0.74) * 3.2, 0.78, 1.0);
  const topCollarAo = y > 0.14 ? clamp(1.0 - (y - 0.14) * 1.1, 0.84, 1.0) : 1.0;
  return bottomAo * topCollarAo;
}

// Super-cute "Kindchenschema" Fox Head (big smooth forehead, plush lower cheeks, tiny button snout, NO dark eye-bags!)
function foxHeadSdf(x: number, y: number, z: number): number {
  const forehead = sdEllipsoid(x, y, z, 0.0, 0.08, -0.01, 0.43, 0.37, 0.39);
  // Plush wide lower baby-fox cheeks
  const cheekL = sdEllipsoid(x, y, z, -0.19, -0.055, 0.06, 0.3, 0.235, 0.285);
  const cheekR = sdEllipsoid(x, y, z, 0.19, -0.055, 0.06, 0.3, 0.235, 0.285);
  // Adorable tiny soft muzzle + button nose ridge
  const muzzle = sdEllipsoid(x, y, z, 0.0, -0.085, 0.295, 0.165, 0.12, 0.165);
  // Smooth fuller chin blending seamlessly over the torso collar
  const chin = sdEllipsoid(x, y, z, 0.0, -0.155, 0.04, 0.31, 0.17, 0.28);

  let d = smin(forehead, cheekL, 0.14);
  d = smin(d, cheekR, 0.14);
  d = smin(d, muzzle, 0.11);
  d = smin(d, chin, 0.12);

  // Very subtle shallow dimple (not deep dark sockets!) so eyes sit naturally flush
  const dimpleL = sdEllipsoid(x, y, z, -0.162, -0.038, 0.405, 0.048, 0.062, 0.025);
  const dimpleR = sdEllipsoid(x, y, z, 0.162, -0.038, 0.405, 0.048, 0.062, 0.025);
  d = smax(d, -dimpleL, 0.018);
  d = smax(d, -dimpleR, 0.018);

  return d;
}

function foxHeadAo(_x: number, y: number): number {
  return y < -0.15 ? clamp(1.0 + (y + 0.15) * 1.1, 0.84, 1.0) : 1.0;
}

// Broad, leaf-curved, concave sculpted Fox Ear (matches reference photo!)
function foxEarSdf(x: number, y: number, z: number): number {
  const zCurve = z - y * y * 0.13;
  const outer = sdRoundCone(x, y, zCurve * 1.45, 0.0, -0.06, 0.0, 0.01, 0.36, 0.02, 0.215, 0.042);
  const base = sdEllipsoid(x, y, z, 0.0, -0.06, -0.01, 0.2, 0.12, 0.15);
  let d = smin(outer, base, 0.065);

  const hollow = sdRoundCone(
    x,
    y,
    (zCurve - 0.082) * 1.55,
    0.0,
    0.015,
    0.0,
    0.008,
    0.295,
    0.0,
    0.145,
    0.022,
  );
  d = smax(d, -hollow, 0.026);
  return d;
}

function foxEarAo(_x: number, y: number, z: number): number {
  return z > 0.04 && y > 0.0 ? 0.88 : 1.0;
}

// Cute stubby rounded paw+leg (top at local y=0 hip/shoulder joint, paw pad at y=-0.26)
function foxLegSdf(x: number, y: number, z: number): number {
  const limb = sdRoundCone(x, y, z, 0, 0, 0, 0, -0.2, 0.015, 0.105, 0.092);
  const paw = sdEllipsoid(x, y, z, 0, -0.215, 0.038, 0.106, 0.072, 0.122);
  let d = smin(limb, paw, 0.055);
  d = smax(d, -0.275 - y, 0.025);
  return d;
}

export interface FoxSculptGeometries {
  torso: ThreeNS.BufferGeometry;
  head: ThreeNS.BufferGeometry;
  ear: ThreeNS.BufferGeometry;
  leg: ThreeNS.BufferGeometry;
}

let cachedGeometries: FoxSculptGeometries | null = null;

export function getFoxSculptGeometries(THREE: typeof ThreeNS): FoxSculptGeometries {
  if (cachedGeometries) return cachedGeometries;

  const torso = extractSmoothSdfMesh(
    THREE,
    foxTorsoSdf,
    foxTorsoAo,
    [-0.5, 0.5, -0.8, 0.34, -0.5, 0.48],
    38,
  );
  const head = extractSmoothSdfMesh(
    THREE,
    foxHeadSdf,
    foxHeadAo,
    [-0.56, 0.56, -0.36, 0.52, -0.48, 0.54],
    40,
  );
  const ear = extractSmoothSdfMesh(
    THREE,
    foxEarSdf,
    foxEarAo,
    [-0.28, 0.28, -0.18, 0.44, -0.22, 0.24],
    30,
  );
  const leg = extractSmoothSdfMesh(
    THREE,
    foxLegSdf,
    () => 0.94,
    [-0.18, 0.18, -0.32, 0.14, -0.18, 0.22],
    20,
  );

  cachedGeometries = { torso, head, ear, leg };
  return cachedGeometries;
}

// ============================================================================
// Pre-allocated Zero-GC Dynamic Articulated Spline Tail (Curled <-> Free Wagging!)
// ============================================================================

export interface DynamicTailMesh {
  mesh: ThreeNS.Mesh;
  geometry: ThreeNS.BufferGeometry;
  /** sitBlend: 1 = curled snugly around seated base; 0 = uncurled standing/walking tail */
  update: (sitBlend: number, wagAngle: number, walkBob: number) => void;
}

export function createDynamicFoxTail(
  THREE: typeof ThreeNS,
  material: ThreeNS.Material,
): DynamicTailMesh {
  const rings = 28;
  const radial = 18;
  const vertCount = (rings + 1) * (radial + 1);

  const posArr = new Float32Array(vertCount * 3);
  const normArr = new Float32Array(vertCount * 3);
  const uvArr = new Float32Array(vertCount * 2);
  const aoArr = new Float32Array(vertCount);
  const indices: number[] = [];

  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    for (let j = 0; j <= radial; j++) {
      const v = j / radial;
      const idx = i * (radial + 1) + j;
      uvArr[idx * 2] = u;
      uvArr[idx * 2 + 1] = v;
      aoArr[idx] = 0.94;
    }
  }

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = (i + 1) * (radial + 1) + j;
      const c = (i + 1) * (radial + 1) + (j + 1);
      const d = i * (radial + 1) + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  const normAttr = new THREE.BufferAttribute(normArr, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  normAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', normAttr);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geometry.setAttribute('aAo', new THREE.BufferAttribute(aoArr, 1));
  geometry.setIndex(indices);

  // Pre-allocated curve points & scratch vectors (zero allocations per frame!)
  const ctrl = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const curve = new THREE.CatmullRomCurve3(ctrl);
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 1, 0);
  const sideVec = new THREE.Vector3();
  const binorm = new THREE.Vector3();

  // Seated curled checkpoints (sweeps from back-left hip snugly across front base to front-right!)
  const seatedPts: ReadonlyArray<[number, number, number]> = [
    [-0.12, -0.52, -0.26],
    [-0.43, -0.56, 0.04],
    [-0.15, -0.61, 0.36],
    [0.19, -0.64, 0.37],
    [0.39, -0.67, 0.21],
  ];

  const update = (sitBlend: number, wagAngle: number, walkBob: number) => {
    const s = clamp(sitBlend, 0, 1);
    const w = 1 - s;

    // Standing/walking fluffy S-curve tail streaming behind & wagging dynamically
    const wag1 = Math.sin(wagAngle) * 0.16;
    const wag2 = Math.sin(wagAngle - 0.55) * 0.32;
    const wag3 = Math.sin(wagAngle - 1.05) * 0.44;

    const standPts: Array<[number, number, number]> = [
      [0.0, -0.22 + walkBob * 0.4, -0.32],
      [wag1 * 0.5, -0.13 + walkBob * 0.5, -0.56],
      [wag1, 0.03 + walkBob * 0.7, -0.82],
      [wag2, 0.2 + walkBob * 0.8, -1.03],
      [wag3, 0.31 + walkBob * 0.9, -1.18],
    ];

    for (let k = 0; k < 5; k++) {
      ctrl[k].set(
        seatedPts[k][0] * s + standPts[k][0] * w,
        seatedPts[k][1] * s + standPts[k][1] * w,
        seatedPts[k][2] * s + standPts[k][2] * w,
      );
    }

    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      curve.getPoint(u, pt);
      curve.getTangent(u, tan);

      // Plush fox-tail thickness profile: tapers at root and smoothly rounds to a soft tip
      const rootTaper = Math.sin(Math.min(1, u * 3.4) * (Math.PI * 0.5));
      const tipTaper = u > 0.55 ? Math.cos(((u - 0.55) / 0.45) * (Math.PI * 0.5)) : 1.0;
      const radius = (0.04 + 0.175 * rootTaper * tipTaper) * (0.95 + 0.08 * w);

      sideVec.crossVectors(upRef, tan);
      if (sideVec.lengthSq() < 1e-5) sideVec.set(1, 0, 0);
      sideVec.normalize();
      binorm.crossVectors(tan, sideVec).normalize();

      for (let j = 0; j <= radial; j++) {
        const theta = (j / radial) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // theta = 0 points radially outward/sideVec, theta = PI/2 points upward/binorm
        const nx = sideVec.x * cosT + binorm.x * sinT;
        const ny = sideVec.y * cosT + binorm.y * sinT;
        const nz = sideVec.z * cosT + binorm.z * sinT;

        let px = pt.x + nx * radius;
        let py = pt.y + ny * radius;
        let pz = pt.z + nz * radius;

        // Keep bottom softly flattened on the floor when seated
        if (s > 0.05 && py < -0.74 * s - 0.9 * w) {
          py = -0.74 * s - 0.9 * w;
        }

        const idx = (i * (radial + 1) + j) * 3;
        posArr[idx] = px;
        posArr[idx + 1] = py;
        posArr[idx + 2] = pz;

        normArr[idx] = nx;
        normArr[idx + 1] = ny;
        normArr[idx + 2] = nz;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    geometry.computeBoundingSphere();
  };

  update(1, 0, 0);
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, geometry, update };
}

// ============================================================================
// Powdery Mineral Basalt + Artifact-Free Pixel-Sharp Brushed-Metal Inlay Shader
// ============================================================================

export interface BasaltShaderUniforms {
  uStage: { value: number };
  uMetalColor: { value: ThreeNS.Color };
  uGleam: { value: number };
}

export type FoxPartKind = 'stone_only' | 'ear' | 'tail';

export function createFoxPartMaterial(
  THREE: typeof ThreeNS,
  basaltBump: ThreeNS.Texture,
  partKind: FoxPartKind,
  sharedUniforms: BasaltShaderUniforms,
): ThreeNS.MeshStandardMaterial {
  const partCode = partKind === 'ear' ? 1.0 : partKind === 'tail' ? 2.0 : 0.0;

  const material = new THREE.MeshStandardMaterial({
    // Powdery warm-charcoal basalt (matches reference image — NOT rubbery pitch-black!)
    color: 0x36383e,
    roughness: 0.87,
    metalness: 0.05,
    bumpMap: basaltBump,
    bumpScale: 0.015,
    envMapIntensity: 0.92,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStage = sharedUniforms.uStage;
    shader.uniforms.uMetalColor = sharedUniforms.uMetalColor;
    shader.uniforms.uGleam = sharedUniforms.uGleam;
    shader.uniforms.uPart = { value: partCode };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aAo;
        varying float vAo;
        varying vec3 vObjPos;
        varying vec2 vParamUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vAo = aAo;
        vObjPos = position;
        vParamUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStage;
        uniform vec3 uMetalColor;
        uniform float uGleam;
        uniform float uPart;
        varying float vAo;
        varying vec3 vObjPos;
        varying vec2 vParamUv;

        // Smooth 3D mineral dust hash (zero seam speckles!)
        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        // Exact per-pixel signed distance to metal inlay (< 0 = brushed metal, > 0 = matte basalt)
        float evalInlayDist() {
          if (uStage < 0.5 || uPart < 0.5) return 1.0;

          // EAR INLAY (evaluated smoothly per-pixel in local ear space -> zero polygon artifacts!)
          if (uPart < 1.5) {
            if (vObjPos.z < 0.02 || vObjPos.y < -0.005) return 1.0;
            // Normalized teardrop coordinate of the carved inner ear hollow
            float tY = clamp((vObjPos.y - 0.01) / 0.30, 0.0, 1.0);
            float halfW = mix(0.135, 0.024, pow(tY, 0.92));
            float radial = abs(vObjPos.x) / max(0.012, halfW);
            if (uStage < 1.5) {
              // Stage 1 (Bronze/Silber): razor-crisp metallic rim tracing the ear hollow border
              return max(abs(radial - 0.94) - 0.13, tY - 0.98);
            } else {
              // Stage 2 (Gold/Platin): full gleaming brushed-metal inner ear hollow + rim
              return max(radial - 1.06, tY - 0.99);
            }
          }

          // DYNAMIC SPLINE TAIL INLAY (evaluated cleanly in parametric tube UV -> zero artifacts even while wagging!)
          float u = vParamUv.x;
          float ang = vParamUv.y * 6.2831853;
          // Outer-upper ridge of the curled/free tail lies around ang = 0.55 rad
          float dAng = atan(sin(ang - 0.55), cos(ang - 0.55));
          float endFade = max(0.08 - u, u - 0.94);

          if (uStage < 1.5) {
            // Stage 1 (Bronze/Silber): liquid-smooth metallic pinstripe sweeping along the tail ridge!
            return max(abs(dAng) - 0.11, endFade);
          } else {
            // Stage 2 (Gold/Platin): wide sculpted brushed-metal outer sheath tapering sleekly to the tip!
            float halfSpan = mix(1.25, 0.35, smoothstep(0.15, 0.95, u));
            return max(abs(dAng) - halfSpan, max(0.10 - u, u - 0.96));
          }
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float inD = evalInlayDist();
          float aa = max(fwidth(inD), 0.008);
          float metalMask = (uStage > 0.5 && uPart > 0.5) ? (1.0 - smoothstep(-aa, aa, inD)) : 0.0;
          float seam = (uStage > 0.5 && uPart > 0.5) ? (1.0 - smoothstep(0.0, aa * 2.8, abs(inD))) : 0.0;

          // Powdery mineral basalt dust speckles (fine warm-gray micro-mineral texture like reference photo)
          float g1 = hash31(floor(vObjPos * 155.0));
          float g2 = hash31(floor(vObjPos * 310.0 + 17.3));
          float dust = (g1 * 0.6 + g2 * 0.4);
          float mineralSpeck = step(0.86, g2) * 0.12;
          vec3 stoneCol = diffuseColor.rgb * (0.90 + dust * 0.18 + mineralSpeck) * mix(0.82, 1.0, vAo);

          // Anisotropic brushed metal sheen + subtle milestone gleam sweep
          float brush = 0.95 + 0.05 * sin((vObjPos.y + vParamUv.x) * 210.0);
          float gleamWave = uGleam * (0.55 + 0.45 * sin(vParamUv.x * 8.0 - uGleam * 6.0));
          vec3 metalCol = uMetalColor * brush * (1.0 + gleamWave * 0.32);

          diffuseColor.rgb = mix(stoneCol, metalCol, metalMask);
          diffuseColor.rgb *= (1.0 - seam * 0.28);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float _d = evalInlayDist();
          float _aa = max(fwidth(_d), 0.008);
          float _m = (uStage > 0.5 && uPart > 0.5) ? (1.0 - smoothstep(-_aa, _aa, _d)) : 0.0;
          roughnessFactor = mix(0.87, 0.20, _m);
        }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        {
          float _d = evalInlayDist();
          float _aa = max(fwidth(_d), 0.008);
          float _m = (uStage > 0.5 && uPart > 0.5) ? (1.0 - smoothstep(-_aa, _aa, _d)) : 0.0;
          metalnessFactor = mix(0.05, 0.94, _m);
        }`,
      );
  };
  material.customProgramCacheKey = () => `fox-basalt-v2-${partKind}`;

  return material;
}
