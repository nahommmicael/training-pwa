import * as T from 'three';
import { regionKeys, type Region } from '../state/progress';

// Cross sections from crown to sole in model units (y: 0..180, centered at y - 90).
// Anatomical volume lives in the smooth base body shells; sculpted muscle panels sit
// flush in low-to-medium relief with crisp darkened anatomical creases.
type Section = [height: number, center: number, width: number, depth: number, z: number];
type Arc = [height: number, startDegrees: number, endDegrees: number];
type Profile = {
  pU?: number;
  pV?: number;
  peakV?: number;
  finish?: number;
  cols?: number;
};
type ContourFn = (theta: number, y: number, w: number, d: number) => [dw: number, dd: number];

function sample(rows: number[][], y: number, k: number) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] > y) i++;
  const a = rows[i][k],
    b = rows[i + 1][k],
    l = rows[i - 1]?.[k] ?? a,
    r = rows[i + 2]?.[k] ?? b;
  const t = T.MathUtils.clamp((rows[i][0] - y) / (rows[i][0] - rows[i + 1][0]), 0, 1);
  return a + 0.5 * t * (b - l + t * (2 * l - 5 * a + 4 * b - r + t * (3 * (a - b) + r - l)));
}

function gauss(x: number, center: number, width: number) {
  const n = (x - center) / width;
  return Math.exp(-n * n);
}

export function sculpt(female: boolean) {
  const pos: number[] = [],
    indices: number[] = [],
    channels: number[] = [],
    sheen: number[] = [];
  const f = Number(female);

  function shell(
    rows: Section[],
    sign: number,
    segments = 52,
    body = true,
    contour?: ContourFn,
  ) {
    function panel(
      id: Region | null,
      height: number,
      arcs: Arc[],
      mirror = sign,
      base = false,
      profile?: Profile,
    ) {
      const offset = pos.length / 3;
      const cols = base ? segments : (profile?.cols ?? 20);
      const steps = base ? rows.length * 4 : Math.max(18, arcs.length * 6);
      const channel = id ? regionKeys.indexOf(id) + 1 : 0;
      const pU = profile?.pU ?? 0.34;
      const pV = profile?.pV ?? 0.38;
      const peakV = profile?.peakV ?? 0.5;
      const finishFlag = base ? 0 : (profile?.finish ?? 1);

      for (let j = 0; j <= steps; j++) {
        const v = j / steps;
        const path = base ? rows : arcs;
        const slot = v * (path.length - 1);
        const k = Math.min(path.length - 2, Math.floor(slot));
        const y = T.MathUtils.lerp(path[k][0], path[k + 1][0], slot - k);
        const x = sample(rows, y, 1),
          wBase = sample(rows, y, 2),
          dBase = sample(rows, y, 3),
          z = sample(rows, y, 4);
        const a = sample(arcs, y, 1),
          b = sample(arcs, y, 2);

        const vWarp =
          peakV === 0.5
            ? v
            : v < peakV
              ? 0.5 * (v / peakV)
              : 0.5 + 0.5 * ((v - peakV) / (1 - peakV));
        const envV = base ? 0 : Math.pow(Math.max(0, Math.sin(Math.PI * vWarp)), pV);

        for (let i = 0; i <= cols; i++) {
          const u = i / cols;
          const theta = T.MathUtils.degToRad(a + (b - a) * u);
          const envU = base ? 0 : Math.pow(Math.max(0, Math.sin(Math.PI * u)), pU);
          const bevel = base ? 0 : envU * envV;

          let w = wBase;
          let d = dBase;
          if (contour) {
            const [dw, dd] = contour(theta, y, wBase, dBase);
            w = Math.max(0.05, wBase + dw);
            d = Math.max(0.05, dBase + dd);
          }

          const raise = base ? 0 : 0.045 + height * bevel;
          pos.push(
            mirror * (x + (w + raise) * Math.sin(theta)),
            y - 90,
            z + (d + raise) * Math.cos(theta),
          );
          channels.push(channel);
          sheen.push(finishFlag, bevel, v);

          if (i && j) {
            const q = offset + j * (cols + 1) + i;
            const p = q - cols - 1;
            if (mirror > 0) indices.push(p - 1, q - 1, p, p, q - 1, q);
            else indices.push(p - 1, p, q - 1, p, q, q - 1);
          }
        }
      }
    }

    if (body) {
      panel(
        null,
        0,
        [
          [rows[0][0], -180, 180],
          [rows.at(-1)![0], -180, 180],
        ],
        sign,
        true,
      );
    }

    return (id: Region | null, height: number, arcs: Arc[], profile?: Profile) =>
      panel(id, height, arcs, sign, false, profile);
  }

  // 1. Sculpted Head — sleek architectural proportions matching reference sculpture
  const headContour: ContourFn = (theta, y) => {
    const absDeg = Math.abs(T.MathUtils.radToDeg(theta));
    const jawTaper = gauss(y, 162.5, 3.4) * gauss(absDeg, 44, 24) * -0.4;
    const brow = gauss(y, 171.8, 1.8) * gauss(absDeg, 0, 36) * 0.32;
    const occiput = gauss(y, 171.2, 4.2) * gauss(absDeg, 180, 46) * 0.4;
    const ear = gauss(y, 168.4, 2.0) * gauss(absDeg, 94, 9.5) * 0.78;
    return [jawTaper + ear, brow + occiput];
  };

  shell(
    [
      [180, 0, 0.12, 0.15, -0.5],
      [179.0, 0, 3.7, 4.5, -0.5],
      [176.6, 0, 6.55, 7.85, -0.35],
      [173.0, 0, 7.45, 8.85, 0.0],
      [168.8, 0, 7.1, 8.55, 0.3],
      [164.8, 0, 6.25, 7.8, 0.6],
      [161.4, 0, 4.9, 6.75, 0.95],
      [158.6, 0, 3.2, 5.05, 1.25],
      [157.2, 0, 1.4, 2.7, 1.3],
      [156.7, 0, 0.1, 0.15, 1.1],
    ],
    1,
    52,
    true,
    headContour,
  );

  // 2. Athletic Male Torso — natural S-curve & ribcage volume baked into base shell
  const torso: Section[] = [
    [164.8, 0, 5.5 - 0.8 * f, 5.45, -0.75],
    [157.8, 0, 5.95 - 0.8 * f, 6.05, -0.85],
    [152.8, 0, 8.4 - 1.1 * f, 7.15, -0.75],
    [148.5, 0, 16.8 - 2.0 * f, 9.25, -0.2],
    [144.2, 0, 21.0 - 2.4 * f, 11.0, 0.25],
    [137.5, 0, 20.1 - 2.3 * f, 12.15, 0.6],
    [130.0, 0, 18.0 - 2.2 * f, 11.1, 0.45],
    [120.5, 0, 15.1 - 2.6 * f, 9.6, 0.35],
    [113.0, 0, 14.3 - 2.4 * f, 9.25, 0.25],
    [106.0, 0, 15.0 + 0.9 * f, 9.85, -0.15],
    [99.2, 0, 15.8 + 1.8 * f, 10.65, -0.65],
    [93.2, 0, 13.8 + 1.1 * f, 9.2, -0.1],
    [88.6, 0, 4.3, 5.1, 0.65],
    [87.4, 0, 0.1, 0.1, 0.65],
  ];

  const torsoContour: ContourFn = (theta, y) => {
    const absDeg = Math.abs(T.MathUtils.radToDeg(theta));
    // Deep, clean central spinal furrow on back
    const spineBand = y > 96 && y < 155 ? Math.sin(T.MathUtils.clamp((y - 96) / 59, 0, 1) * Math.PI) : 0;
    const spineDip = -1.55 * spineBand * gauss(absDeg, 180, 13);
    // Clean sternal valley between pecs
    const sternumDip = -0.6 * gauss(y, 138, 7.5) * gauss(absDeg, 0, 12);
    // Upper ribcage / pec-shelf natural projection baked smoothly into base
    const pecShelf = 0.7 * gauss(y, 138, 6.5) * gauss(absDeg, 28, 28);
    // Natural glute-top sacral contour
    const sacrumDip = -0.6 * gauss(y, 99, 5.5) * gauss(absDeg, 180, 16);
    return [0.45 * gauss(y, 140, 7.0) * gauss(absDeg, 56, 22), spineDip + sternumDip + pecShelf + sacrumDip];
  };

  for (const s of [-1, 1]) {
    const t = shell(torso, s, 60, s > 0, torsoContour);

    // Subtle sternocleidomastoid V-neck tendons & clavicle ridge (neutral clay)
    t(
      null,
      0.42,
      [
        [160.2, 58, 78],
        [154.8, 30, 54],
        [149.6, 6, 24],
        [147.8, 2, 14],
      ],
      { pU: 0.48, pV: 0.48, finish: 0.72, cols: 12 },
    );
    t(
      null,
      0.38,
      [
        [149.2, 8, 22],
        [148.4, 16, 64],
        [147.2, 46, 80],
      ],
      { pU: 0.46, pV: 0.46, finish: 0.65, cols: 12 },
    );

    // TRAPS: Smooth sloping neck-to-shoulder trapezius ridge + upper-back diamond hood
    t(
      'traps',
      0.85 - 0.2 * f,
      [
        [156.8, 66, 156],
        [152.2, 36, 168],
        [148.0, 20, 132],
        [146.0, 44, 102],
      ],
      { pU: 0.38, pV: 0.42, peakV: 0.48 },
    );
    t(
      'traps',
      0.95 - 0.2 * f,
      [
        [155.5, 144, 178.5],
        [148.2, 126, 178.5],
        [140.5, 144, 178.5],
        [133.0, 165, 178.5],
        [128.0, 173, 179.0],
      ],
      { pU: 0.36, pV: 0.4, peakV: 0.42 },
    );

    // CHEST: Sleek, iconic broad shield pectorals integrated cleanly into ribcage
    t(
      'chest',
      1.35 + 1.05 * f,
      [
        [147.2, 14, 48],
        [144.6, 1.8, 62],
        [139.2, 1.5, 74],
        [133.5, 2.2, 66],
        [130.4, 9, 50],
        [129.2, 20, 36],
      ],
      { pU: 0.3, pV: 0.34, peakV: 0.56, cols: 24 },
    );

    // ABS: Tightly fitted sculptural six-pack + sleek tapered lower-ab V
    const abRows: [top: number, bottom: number, outer: number, height: number][] = [
      [129.6, 122.9, 24.0, 0.85],
      [122.7, 115.7, 25.0, 0.9],
      [115.5, 108.3, 24.2, 0.85],
    ];
    for (const [top, bot, out, h] of abRows) {
      t(
        'abs',
        h - 0.4 * f,
        [
          [top, 4.0, out - 4.0],
          [top - 1.1, 1.6, out],
          [(top + bot) * 0.5, 1.4, out + 0.8],
          [bot + 1.1, 1.8, out - 0.8],
          [bot, 4.8, out - 4.8],
        ],
        { pU: 0.34, pV: 0.36, cols: 18 },
      );
    }
    t(
      'abs',
      0.78 - 0.35 * f,
      [
        [108.1, 3.2, 22.0],
        [104.2, 1.6, 22.8],
        [99.0, 1.8, 18.5],
        [94.2, 2.4, 12.2],
        [91.4, 3.8, 7.8],
      ],
      { pU: 0.38, pV: 0.42, peakV: 0.38, cols: 18 },
    );

    // OBLIQUES (+ Serratus upper transition): Flush athletic flank wrapping waist into V-line
    t(
      'obliques',
      0.62 - 0.15 * f,
      [
        [132.8, 56, 78],
        [128.0, 36, 80],
        [123.4, 27, 72],
        [120.2, 32, 56],
      ],
      { pU: 0.38, pV: 0.42 },
    );
    t(
      'obliques',
      0.82 - 0.22 * f,
      [
        [124.4, 44, 88],
        [117.5, 25.2, 92],
        [110.0, 24.5, 92],
        [102.5, 22.5, 86],
        [96.0, 15.0, 58],
        [91.4, 10.0, 26],
      ],
      { pU: 0.36, pV: 0.4, peakV: 0.52, cols: 22 },
    );

    // UPPER BACK: Broad sculpted scapular plates (infraspinatus/rhomboids/teres)
    t(
      'upper_back',
      1.05 - 0.15 * f,
      [
        [147.2, 110, 138],
        [141.5, 98, 155],
        [135.2, 102, 165],
        [129.2, 120, 168],
        [125.0, 142, 160],
      ],
      { pU: 0.34, pV: 0.36, peakV: 0.48, cols: 22 },
    );

    // LATS: Wide V-taper wings wrapping smoothly from side flank around the mid-back
    t(
      'lats',
      1.15 - 0.2 * f,
      [
        [138.8, 76, 108],
        [131.0, 72, 144],
        [123.2, 80, 160],
        [115.2, 90, 158],
        [107.8, 112, 154],
        [103.5, 130, 148],
      ],
      { pU: 0.34, pV: 0.38, peakV: 0.42, cols: 22 },
    );

    // LOWER BACK: Iconic sculpted vertical leaf/diamond erector columns (reference back view!)
    t(
      'lower_back',
      0.95 - 0.15 * f,
      [
        [129.8, 168, 178.5],
        [122.0, 156, 178.5],
        [114.0, 150, 178.5],
        [106.2, 156, 178.0],
        [100.0, 167, 177.2],
      ],
      { pU: 0.34, pV: 0.38, peakV: 0.52, cols: 18 },
    );

    // 3. Arms — tucked close & natural like reference image, full muscular taper
    const shoulder = 19.9 - 2.8 * f;
    const armRows: Section[] = [
      [147.6 - f, shoulder - 0.8, 0.4, 0.4, -0.25],
      [145.6, shoulder - 0.2, 4.9, 5.5, -0.25],
      [140.4, shoulder + 0.9, 6.8 - 0.9 * f, 7.5 - 0.9 * f, -0.25],
      [132.4, shoulder + 2.1, 5.8 - 0.8 * f, 6.4 - 0.8 * f, -0.35],
      [124.2, shoulder + 3.1, 5.75 - 0.8 * f, 6.45 - 0.8 * f, -0.5],
      [113.2, shoulder + 4.3, 4.45 - 0.5 * f, 4.75 - 0.4 * f, -0.75],
      [105.5, shoulder + 5.2, 5.05 - 0.6 * f, 5.25 - 0.5 * f, -0.25],
      [97.0, shoulder + 6.2, 3.95 - 0.4 * f, 4.2 - 0.3 * f, 0.35],
      [87.2, shoulder + 7.2, 2.55 - 0.2 * f, 3.25, 0.85],
      [83.6, shoulder + 7.5, 2.2, 3.9, 1.05],
      [79.0, shoulder + 7.7, 1.85, 3.8, 1.15],
      [77.4, shoulder + 7.6, 0.25, 0.5, 1.15],
    ];
    const arm = shell(armRows, s, 40);

    // Cohesive 3-head Deltoid cap wrapping smoothly over the shoulder
    arm(
      'front_delts',
      0.9 - 0.18 * f,
      [
        [146.8, -42, 40],
        [141.5, -72, 54],
        [135.2, -48, 42],
        [130.0, -4, 30],
      ],
      { pU: 0.34, pV: 0.36, peakV: 0.42 },
    );
    arm(
      'side_delts',
      1.05 - 0.2 * f,
      [
        [147.2 - f, 42, 122],
        [141.5, 44, 132],
        [135.0, 36, 128],
        [128.2, 64, 100],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.44, cols: 22 },
    );
    arm(
      'rear_delts',
      0.9 - 0.18 * f,
      [
        [146.4, 114, 188],
        [141.2, 120, 232],
        [135.5, 120, 214],
        [130.2, 136, 174],
      ],
      { pU: 0.34, pV: 0.38, peakV: 0.42 },
    );

    // Biceps — full, wide coverage on anterior upper arm
    arm(
      'biceps',
      1.05 - 0.22 * f,
      [
        [135.2, -48, 22],
        [128.8, -64, 54],
        [121.2, -58, 56],
        [115.6, -36, 36],
        [111.8, -10, 14],
      ],
      { pU: 0.34, pV: 0.38, peakV: 0.52, cols: 22 },
    );

    // Triceps — flush sculpted long & lateral heads covering posterior arm cleanly
    arm(
      'triceps',
      0.95 - 0.18 * f,
      [
        [135.0, 148, 210],
        [126.5, 124, 240],
        [119.2, 134, 226],
        [112.8, 164, 198],
      ],
      { pU: 0.34, pV: 0.38, peakV: 0.44 },
    );
    arm(
      'triceps',
      1.0 - 0.2 * f,
      [
        [133.0, 96, 138],
        [125.0, 60, 132],
        [117.2, 68, 142],
        [112.8, 104, 136],
      ],
      { pU: 0.34, pV: 0.36, peakV: 0.46 },
    );

    // FOREARMS — full brachioradialis, extensor & flexor wrap
    arm(
      'forearms',
      0.82 - 0.18 * f,
      [
        [115.2, 14, 70],
        [107.0, -18, 92],
        [97.2, 6, 78],
        [88.0, 28, 58],
      ],
      { pU: 0.36, pV: 0.4, peakV: 0.34, cols: 20 },
    );
    arm(
      'forearms',
      0.76 - 0.15 * f,
      [
        [113.2, 88, 152],
        [105.0, 82, 194],
        [95.2, 88, 174],
        [88.0, 100, 142],
      ],
      { pU: 0.38, pV: 0.42, peakV: 0.34 },
    );
    arm(
      'forearms',
      0.68 - 0.15 * f,
      [
        [111.8, -96, -38],
        [104.0, -112, -8],
        [94.8, -86, -12],
        [88.0, -52, -16],
      ],
      { pU: 0.38, pV: 0.42, peakV: 0.36 },
    );

    // 4. Sculpted Cohesive Relaxed Hands (graceful closed silhouette + tucked thumb)
    const handX = shoulder + 7.6;
    const handContour: ContourFn = (theta, y) => {
      const deg = T.MathUtils.radToDeg(theta);
      const tipBand = y < 78.5 ? Math.sin(T.MathUtils.clamp((78.5 - y) / 9.5, 0, 1) * Math.PI) : 0;
      const palmCup = -0.32 * tipBand * gauss(deg, -90, 40);
      return [palmCup, 0];
    };
    shell(
      [
        [86.0, handX - 0.3, 2.2, 3.25, 0.9],
        [83.0, handX, 2.05, 3.85, 1.1],
        [79.0, handX + 0.1, 1.75, 3.9, 1.15],
        [75.4, handX - 0.25, 1.45, 3.55, 1.0],
        [71.8, handX - 0.9, 1.12, 2.65, 0.8],
        [69.4, handX - 1.4, 0.75, 1.6, 0.6],
        [68.4, handX - 1.55, 0.12, 0.2, 0.5],
      ],
      s,
      24,
      true,
      handContour,
    );
    shell(
      [
        [84.2, handX - 0.5, 1.05, 1.15, 2.65],
        [81.0, handX - 1.15, 1.25, 1.4, 3.9],
        [77.8, handX - 1.8, 1.0, 1.1, 4.6],
        [75.4, handX - 2.15, 0.72, 0.78, 4.75],
        [74.5, handX - 2.25, 0.1, 0.1, 4.7],
      ],
      s,
      16,
    );

    // 5. Athletic Legs — natural glute/quad/calf profile baked smoothly into base shell!
    const hip = 8.45 + 1.0 * f;
    const legRows: Section[] = [
      [104.8, hip, 0.2, 0.3, -0.75],
      [101.0, hip, 6.4 + 0.8 * f, 8.6, -0.9],
      [95.4, hip + 0.1, 8.6 + 0.45 * f, 10.9, -1.15],
      [87.4, hip + 0.4, 8.85 + 0.4 * f, 10.9, -0.65],
      [78.0, hip + 0.9, 8.6, 10.1, 0.25],
      [68.0, hip + 1.5, 7.55, 8.75, 0.45],
      [57.2, hip + 2.1, 5.75, 6.45, 0.4],
      [51.8, hip + 2.25, 5.4, 6.1, 0.55],
      [46.8, hip + 2.35, 4.95, 5.55, 0.1],
      [38.2, hip + 2.65, 6.0, 7.35, -1.85],
      [30.8, hip + 2.85, 5.65, 6.85, -2.3],
      [21.0, hip + 3.15, 3.9, 4.8, -2.3],
      [12.2, hip + 3.4, 2.85, 3.7, -2.35],
      [7.2, hip + 3.55, 3.45, 4.75, -2.15],
      [2.2, hip + 3.6, 2.9, 3.85, -1.95],
      [1.0, hip + 3.6, 0.1, 0.1, -1.8],
    ];
    const leg = shell(legRows, s, 44);

    // GLUTES: Sleek, round athletic contour flush on pelvis (NO bubble shelf!)
    leg(
      'glutes',
      1.35 + 0.2 * f,
      [
        [104.2, 108, 184],
        [99.8, 72, 232],
        [93.8, 74, 240],
        [86.8, 100, 234],
        [83.2, 134, 212],
        [81.8, 160, 190],
      ],
      { pU: 0.3, pV: 0.34, peakV: 0.54, cols: 24 },
    );

    // ADDUCTORS: Tucked cleanly along the inner upper thigh (NO protruding front crotch strip!)
    leg(
      'adductors',
      0.7,
      [
        [93.5, -88, -48],
        [83.5, -124, -40],
        [72.5, -104, -46],
        [62.5, -78, -58],
      ],
      { pU: 0.36, pV: 0.4 },
    );

    // QUADS: Broad, tightly nestled heads covering the entire front & outer thigh cleanly
    leg(
      'quads',
      1.0 - 0.1 * f,
      [
        [98.6, -16, 22],
        [93.0, -24, 30],
        [85.2, -28, 36],
        [75.2, -24, 32],
        [64.2, -16, 18],
        [56.5, -5, 10],
      ],
      { pU: 0.3, pV: 0.34, peakV: 0.46, cols: 22 },
    );
    leg(
      'quads',
      0.95 - 0.08 * f,
      [
        [97.2, 36, 82],
        [85.8, 28, 112],
        [71.2, 22, 98],
        [61.2, 14, 70],
        [53.8, 22, 42],
      ],
      { pU: 0.3, pV: 0.34, peakV: 0.48, cols: 22 },
    );
    leg(
      'quads',
      0.9 - 0.1 * f,
      [
        [79.2, -46, -20],
        [67.5, -60, -10],
        [57.2, -60, -4],
        [52.8, -36, -14],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.62, cols: 20 },
    );

    // HAMSTRINGS: Broad, flush dual posterior thigh heads
    leg(
      'hamstrings',
      0.9,
      [
        [86.8, 102, 134],
        [80.8, 98, 174],
        [67.2, 82, 168],
        [53.4, 98, 126],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.48 },
    );
    leg(
      'hamstrings',
      0.95,
      [
        [84.5, 170, 228],
        [73.8, 164, 256],
        [64.2, 152, 244],
        [53.4, 206, 232],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.48 },
    );

    // Subtle anatomical kneecap (patella) & anterior shin crest (neutral clay)
    leg(
      null,
      0.55,
      [
        [54.2, -22, 22],
        [50.8, -34, 34],
        [46.8, -12, 12],
      ],
      { pU: 0.42, pV: 0.42, finish: 0.72, cols: 16 },
    );
    leg(
      null,
      0.5,
      [
        [46.5, 10, 68],
        [35.2, 8, 66],
        [17.0, 6, 22],
      ],
      { pU: 0.42, pV: 0.42, finish: 0.66, cols: 16 },
    );

    // CALVES: Flush diamond gastrocnemius heads + smooth lower soleus taper (NO fin!)
    leg(
      'calves',
      0.95,
      [
        [47.2, 126, 174],
        [38.8, 82, 178],
        [31.5, 96, 174],
        [22.2, 138, 160],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.42 },
    );
    leg(
      'calves',
      1.05,
      [
        [47.2, 184, 236],
        [37.2, 176, 276],
        [29.8, 184, 264],
        [21.2, 198, 226],
      ],
      { pU: 0.32, pV: 0.36, peakV: 0.42 },
    );
    leg(
      'calves',
      0.55,
      [
        [27.8, 130, 230],
        [20.5, 142, 218],
        [14.0, 164, 196],
      ],
      { pU: 0.42, pV: 0.44, cols: 16 },
    );

    // Sculpted Athletic Foot
    shell(
      [
        [11.5, hip + 3.5, 2.4, 3.0, -2.0],
        [7.2, hip + 3.9, 3.3, 6.2, 0.5],
        [4.2, hip + 4.5, 4.05, 9.6, 3.8],
        [1.4, hip + 4.7, 4.15, 10.4, 4.4],
        [0.0, hip + 4.7, 3.45, 9.6, 4.2],
      ],
      s,
      28,
    );
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('zone', new T.Float32BufferAttribute(channels, 1));
  geo.setAttribute('finish', new T.Float32BufferAttribute(sheen, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
