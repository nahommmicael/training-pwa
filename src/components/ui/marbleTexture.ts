// Shared V3 marble texture generator for the isolated lab and main app.

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, octaves = 5): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

/**
 * Generates an Apple-grade, authentic metamorphic dark marble stone texture (Inigo Quilez
 * double domain-warped geological strata):
 * - Soft, deep charcoal/obsidian stone clouds (not flat void + electric lightning bolt!)
 * - Natural asymmetric mineral seams in muted platinum-smoke & subtle warm champagne-quartz
 *   that organically taper into the stone without overloading the screen.
 */
export function generateCrispMarbleUrl(
  vw: number,
  vh: number,
  metal: [number, number, number],
  secondaryMetal?: [number, number, number],
): { stone: string; shimmer: string } {
  const dpr = Math.min(2, window.devicePixelRatio || 2);
  const w = Math.max(380, Math.round(Math.min(vw, 600) * dpr));
  const h = Math.max(680, Math.round(vh * dpr));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const shimmerCanvas = document.createElement('canvas');
  shimmerCanvas.width = w;
  shimmerCanvas.height = h;
  const shimmerCtx = shimmerCanvas.getContext('2d')!;
  const shimmerData = shimmerCtx.createImageData(w, h);
  const shimmerPixels = shimmerData.data;

  const aspect = h / w;

  for (let py = 0; py < h; py++) {
    const ny = (py / h) * aspect;
    const vNorm = py / h;
    for (let px = 0; px < w; px++) {
      const nx = px / w;

      // Rotated gentle geological flow coordinates (flowing softly bottom-left -> top-right)
      const u = nx * 1.45 + ny * 0.75;
      const v = -nx * 0.65 + ny * 1.25;

      // Pass 1 & Pass 2 Domain Warping -> authentic folded metamorphic stone clouds
      const qx = fbm(u * 1.35 + 0.4, v * 1.35 + 0.9, 4);
      const qy = fbm(u * 1.35 + 5.2, v * 1.35 + 1.3, 4);

      const rx = fbm(u * 1.5 + 2.4 * qx + 1.7, v * 1.5 + 2.4 * qy + 9.2, 5);
      const ry = fbm(u * 1.5 + 2.4 * qx + 8.3, v * 1.5 + 2.4 * qy + 2.8, 5);

      const strata = fbm(u * 1.4 + 2.1 * rx, v * 1.4 + 2.1 * ry, 5);
      const microStone = fbm(nx * 18, ny * 18, 3);

      // Near-black charcoal stone with smoky gray folds, matching the reference's depth.
      const cloudShade = Math.max(0, Math.min(1, (strata - 0.29) * 2.75));
      const foldShade = Math.pow(cloudShade, 1.15);
      let r = 4 + foldShade * 64 + microStone * 1.2;
      let g = 5 + foldShade * 66 + microStone * 1.2;
      let b = 8 + foldShade * 71 + microStone * 1.5;

      // Regional calm mask: keeps center restful and lets natural stone seams emerge gently
      const regionMask =
        0.35 +
        0.65 *
          Math.max(
            0,
            Math.min(1, Math.sin(nx * 2.6 + vNorm * 2.1) * 0.5 + 0.55),
          );

      // 2. Soft smoky quartz strata shelf (asymmetric geological fold, NOT a glowing lightning line!)
      const foldField = strata * 0.68 + rx * 0.32;
      const d1 = foldField - 0.545;
      // Asymmetric falloff: crisp mineral edge on one side, soft cloudy bleed on the other
      const asymmetricShelf =
        d1 > 0
          ? Math.exp(-d1 * 28) * Math.min(1, d1 * 190)
          : Math.exp(d1 * 75) * 0.5;

      // Second calm delicate mineral seam in a neighboring stratum
      const d2 = rx * 0.6 + qy * 0.4 - 0.585;
      const fineSeam =
        Math.exp(-Math.abs(d2) * 155) *
        Math.max(0, Math.min(1, (strata - 0.38) * 3.2)) *
        0.52;

      // Internal natural stone breaks so seams taper and breathe organically
      const seamBreak = Math.pow(
        Math.max(0, fbm(u * 6.5 + 3.1, v * 6.5 + 7.4, 4)),
        1.15,
      );

      const veinStrength =
        Math.min(1, (asymmetricShelf * 0.85 + fineSeam) * (0.35 + 0.95 * seamBreak)) *
        regionMask;

      // Muted architectural palette: cool platinum-slate with subtle warm champagne-travertine pockets
      const warmHint = Math.max(
        0,
        Math.min(1, (qy - 0.47) * 3.2),
      );
      const spectralMix = secondaryMetal
        ? Math.max(0, Math.min(1, (qx * 0.55 + qy * 0.45 - 0.38) * 2.8))
        : 0;
      const hueR = metal[0] * (1 - spectralMix) + (secondaryMetal?.[0] ?? metal[0]) * spectralMix;
      const hueG = metal[1] * (1 - spectralMix) + (secondaryMetal?.[1] ?? metal[1]) * spectralMix;
      const hueB = metal[2] * (1 - spectralMix) + (secondaryMetal?.[2] ?? metal[2]) * spectralMix;
      const vr = hueR * (0.82 + warmHint * 0.18);
      const vg = hueG * (0.82 + warmHint * 0.18);
      const vb = hueB * (0.82 + warmHint * 0.18);

      // Fine metallic seams follow the geological folds; sparse soft caustics bloom nearby.
      const glowField = fbm(u * 1.8 + 3.8 * rx, v * 1.8 + 3.8 * ry, 4);
      const glow = Math.pow(Math.max(0, (glowField - 0.57) * 1.8), 2.8) * regionMask;
      const veinCore = Math.exp(-Math.abs(d1) * 520) * (0.14 + seamBreak * 0.86) * regionMask;
      const veinShoulder = Math.exp(-Math.abs(d1) * 62) * seamBreak * regionMask;
      const shimmerStrength = Math.min(1, veinStrength * 0.12 + glow * 0.42 + veinShoulder * 0.32 + veinCore);

      // Narrow reflective edge plus occasional bright mineral flecks, kept on an independent layer.
      const glint = Math.pow(veinCore, 1.25) * (0.28 + seamBreak * 0.72);
      const highlightR = Math.min(255, vr + glint * (255 - vr) * 0.98);
      const highlightG = Math.min(255, vg + glint * (247 - vg) * 0.88);
      const highlightB = Math.min(255, vb + glint * (226 - vb) * 0.62);

      // Subtle Apple studio top-to-bottom vignette for calm depth
      const vignette = 1 - Math.pow(Math.hypot(nx - 0.5, vNorm - 0.42) * 0.78, 2) * 0.28;
      const idx = (py * w + px) * 4;
      data[idx] = Math.min(255, Math.max(0, r * vignette));
      data[idx + 1] = Math.min(255, Math.max(0, g * vignette));
      data[idx + 2] = Math.min(255, Math.max(0, b * vignette));
      data[idx + 3] = 255;
      shimmerPixels[idx] = highlightR;
      shimmerPixels[idx + 1] = highlightG;
      shimmerPixels[idx + 2] = highlightB;
      shimmerPixels[idx + 3] = Math.round(Math.min(1, shimmerStrength * vignette) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  shimmerCtx.putImageData(shimmerData, 0, 0);
  return {
    stone: canvas.toDataURL('image/png'),
    shimmer: shimmerCanvas.toDataURL('image/png'),
  };
}

