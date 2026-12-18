import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Moon,
  Play,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatWeight } from '../../engine/progression';
import { calculateRolling7DayWeight, calculateWaistDelta } from '../../engine/recomp';
import {
  computeWeeklySchedule,
  formatGermanFullDate,
} from '../../engine/schedule';
import { calculateWeeklyStreak } from '../../engine/standards';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  SessionMode,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ActivityRing } from '../ui/ActivityRing';

interface DesignLabV3ViewProps {
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  settings: AppSettings;
  onExitLab: () => void;
}

type LabTab = 'training' | 'progress' | 'plan';
type GlassStyleId = 'fluted' | 'liquid' | 'antique' | 'etched';

const GLASS_PRESETS: Array<{
  id: GlassStyleId;
  label: string;
  desc: string;
  defaultBlur: number;
  defaultDim: number;
  defaultRefraction: number;
}> = [
  {
    id: 'fluted',
    label: 'Riffelglas',
    desc: 'Vertikale Architektur-Glaszylinder mit gerichteter Lichtbrechung (wie V3)',
    defaultBlur: 2,
    defaultDim: 58,
    defaultRefraction: 26,
  },
  {
    id: 'liquid',
    label: 'Liquid Lens',
    desc: 'Weiche, dicke Kristallglas-Wölbung – biegt die Marmorader beim Scrollen flüssig',
    defaultBlur: 3,
    defaultDim: 56,
    defaultRefraction: 34,
  },
  {
    id: 'antique',
    label: 'Antikglas',
    desc: 'Organisch gegossenes Wellenglas mit lebendiger Verzerrung beim Scrollen',
    defaultBlur: 2,
    defaultDim: 60,
    defaultRefraction: 28,
  },
  {
    id: 'etched',
    label: 'Matt-Kristall',
    desc: 'Fein geätztes Satin-Rauchglas (wie mattiertes Apple Pro-Glas auf der Rückseite)',
    defaultBlur: 8,
    defaultDim: 64,
    defaultRefraction: 12,
  },
];

/**
 * True on iPhone/iPad (all iOS browsers use WebKit) and macOS Safari;
 * False on Desktop Chrome / Electron preview where native `backdrop-filter: url(#svg)` works cleanly.
 */
function detectWebKitWithoutSvgBackdrop(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMacSafari =
    /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
  return isIOS || isMacSafari;
}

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

interface BaseMarbleData {
  url: string;
  width: number;
  height: number;
  dpr: number;
  pixels: Uint8ClampedArray;
}

/**
 * Generates an Apple-grade, authentic metamorphic dark marble stone texture (Inigo Quilez
 * double domain-warped geological strata) once on mount.
 */
function generateBaseMarble(vw: number, vh: number, isWebKit: boolean): BaseMarbleData {
  const dpr = Math.min(isWebKit ? 1.6 : 2, window.devicePixelRatio || 2);
  const w = Math.max(360, Math.round(Math.min(vw, 600) * dpr));
  const h = Math.max(660, Math.round(vh * dpr));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const aspect = h / w;

  for (let py = 0; py < h; py++) {
    const ny = (py / h) * aspect;
    const vNorm = py / h;
    for (let px = 0; px < w; px++) {
      const nx = px / w;

      const u = nx * 1.45 + ny * 0.75;
      const v = -nx * 0.65 + ny * 1.25;

      const qx = fbm(u * 1.35 + 0.4, v * 1.35 + 0.9, 4);
      const qy = fbm(u * 1.35 + 5.2, v * 1.35 + 1.3, 4);

      const rx = fbm(u * 1.5 + 2.4 * qx + 1.7, v * 1.5 + 2.4 * qy + 9.2, 5);
      const ry = fbm(u * 1.5 + 2.4 * qx + 8.3, v * 1.5 + 2.4 * qy + 2.8, 5);

      const strata = fbm(u * 1.4 + 2.1 * rx, v * 1.4 + 2.1 * ry, 5);
      const microStone = fbm(nx * 18, ny * 18, 3);

      const cloudShade = Math.pow(Math.max(0, strata), 1.45);
      let r = 5 + cloudShade * 18 + microStone * 2.2;
      let g = 5 + cloudShade * 18.5 + microStone * 2.2;
      let b = 7 + cloudShade * 21 + microStone * 2.6;

      const regionMask =
        0.35 +
        0.65 *
          Math.max(
            0,
            Math.min(1, Math.sin(nx * 2.6 + vNorm * 2.1) * 0.5 + 0.55),
          );

      const foldField = strata * 0.68 + rx * 0.32;
      const d1 = foldField - 0.545;
      const asymmetricShelf =
        d1 > 0
          ? Math.exp(-d1 * 28) * Math.min(1, d1 * 190)
          : Math.exp(d1 * 75) * 0.5;

      const d2 = rx * 0.6 + qy * 0.4 - 0.585;
      const fineSeam =
        Math.exp(-Math.abs(d2) * 95) *
        Math.max(0, Math.min(1, (strata - 0.38) * 3.2)) *
        0.52;

      const seamBreak = Math.pow(
        Math.max(0, fbm(u * 6.5 + 3.1, v * 6.5 + 7.4, 4)),
        1.15,
      );

      const veinStrength =
        Math.min(1, (asymmetricShelf * 0.85 + fineSeam) * (0.35 + 0.95 * seamBreak)) *
        regionMask;

      const warmHint = Math.max(0, Math.min(1, (qy - 0.47) * 3.2));
      const vr = 128 + warmHint * 36;
      const vg = 131 + warmHint * 20;
      const vb = 139 - warmHint * 18;

      r = r * (1 - veinStrength * 0.72) + vr * veinStrength * 0.72;
      g = g * (1 - veinStrength * 0.72) + vg * veinStrength * 0.72;
      b = b * (1 - veinStrength * 0.72) + vb * veinStrength * 0.72;

      const vignette =
        1 - Math.pow(Math.hypot(nx - 0.5, vNorm - 0.42) * 0.78, 2) * 0.28;
      const idx = (py * w + px) * 4;
      data[idx] = Math.min(255, Math.max(0, r * vignette));
      data[idx + 1] = Math.min(255, Math.max(0, g * vignette));
      data[idx + 2] = Math.min(255, Math.max(0, b * vignette));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    url: canvas.toDataURL('image/jpeg', 0.94),
    width: w,
    height: h,
    dpr,
    pixels: new Uint8ClampedArray(data),
  };
}

/**
 * Pure Canvas Refraction Engine specifically for iPhone / WebKit
 * (since iOS WebKit ignores SVG filters inside CSS `backdrop-filter`).
 * Produces zero edge bleed and zero coordinate shift!
 */
export function renderWebKitRefractedMarble(
  base: BaseMarbleData,
  glassStyle: GlassStyleId,
  blurPx: number,
  refractionScale: number,
  ribWidthPx: number,
): string {
  const { width: w, height: h, dpr, pixels: src } = base;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d')!;
  const outImg = ctx.createImageData(w, h);
  const dst = outImg.data;

  const scalePx = refractionScale * dpr;
  const ribDevPx = Math.max(5, ribWidthPx * dpr);

  // Step 1: Zero-bias centered optical pixel displacement
  for (let py = 0; py < h; py++) {
    const ny = py / h;
    for (let px = 0; px < w; px++) {
      const nx = px / w;
      let dx = 0;
      let dy = 0;

      if (glassStyle === 'fluted') {
        const ribIdx = Math.floor(px / ribDevPx);
        const phase = (px % ribDevPx) / ribDevPx; // 0..1 across cylinder
        dx = Math.sin((phase - 0.5) * Math.PI) * scalePx * 0.42 + (ribIdx % 2 === 0 ? 1.5 : -1.5) * dpr;
        dy = Math.cos(phase * Math.PI * 2) * scalePx * 0.35;
      } else if (glassStyle === 'liquid') {
        dx = (fbm(nx * 2.2 + 1.1, ny * 2.8 + 3.4, 2) - 0.5) * scalePx * 2.8;
        dy = (fbm(nx * 2.2 + 7.3, ny * 2.8 + 1.9, 2) - 0.5) * scalePx * 2.8;
      } else if (glassStyle === 'antique') {
        dx = (fbm(nx * 6.5 + 2.2, ny * 8.5 + 4.1, 3) - 0.5) * scalePx * 2.1;
        dy = (fbm(nx * 6.5 + 8.7, ny * 8.5 + 0.8, 3) - 0.5) * scalePx * 2.1;
      } else {
        // etched crystal grain
        dx = (hash2d(px * 0.7, py * 0.7) - 0.5) * scalePx * 0.85;
        dy = (hash2d(py * 0.7 + 19, px * 0.7 + 7) - 0.5) * scalePx * 0.85;
      }

      const sx = Math.min(w - 1, Math.max(0, Math.round(px + dx)));
      const sy = Math.min(h - 1, Math.max(0, Math.round(py + dy)));
      const sIdx = (sy * w + sx) * 4;
      const dIdx = (py * w + px) * 4;
      dst[dIdx] = src[sIdx];
      dst[dIdx + 1] = src[sIdx + 1];
      dst[dIdx + 2] = src[sIdx + 2];
      dst[dIdx + 3] = 255;
    }
  }

  // Step 2: Fast separable anisotropic blur (for fluted: vertical caustic streak + user blur!)
  const rx = Math.max(
    0,
    Math.round((glassStyle === 'fluted' ? blurPx * 0.45 : blurPx) * dpr),
  );
  const ry = Math.max(
    0,
    Math.round(
      (glassStyle === 'fluted'
        ? blurPx + refractionScale * 0.45
        : blurPx) * dpr,
    ),
  );

  if (rx > 0 || ry > 0) {
    const tmp = new Uint8ClampedArray(dst);
    // Horizontal pass
    if (rx > 0) {
      const span = rx * 2 + 1;
      for (let py = 0; py < h; py++) {
        const rowOff = py * w;
        for (let px = 0; px < w; px++) {
          let sr = 0;
          let sg = 0;
          let sb = 0;
          for (let k = -rx; k <= rx; k++) {
            const cx = Math.min(w - 1, Math.max(0, px + k));
            const i = (rowOff + cx) * 4;
            sr += dst[i];
            sg += dst[i + 1];
            sb += dst[i + 2];
          }
          const o = (rowOff + px) * 4;
          tmp[o] = sr / span;
          tmp[o + 1] = sg / span;
          tmp[o + 2] = sb / span;
        }
      }
    }
    // Vertical pass
    if (ry > 0) {
      const srcBuf = rx > 0 ? tmp : new Uint8ClampedArray(dst);
      const span = ry * 2 + 1;
      for (let px = 0; px < w; px++) {
        for (let py = 0; py < h; py++) {
          let sr = 0;
          let sg = 0;
          let sb = 0;
          for (let k = -ry; k <= ry; k++) {
            const cy = Math.min(h - 1, Math.max(0, py + k));
            const i = (cy * w + px) * 4;
            sr += srcBuf[i];
            sg += srcBuf[i + 1];
            sb += srcBuf[i + 2];
          }
          const o = (py * w + px) * 4;
          dst[o] = sr / span;
          dst[o + 1] = sg / span;
          dst[o + 2] = sb / span;
        }
      }
    } else if (rx > 0) {
      dst.set(tmp);
    }
  }

  ctx.putImageData(outImg, 0, 0);
  return outCanvas.toDataURL('image/jpeg', 0.92);
}

/**
 * iOS 1:1 Engine: Renders the EXACT same SVG filter chain as the PC `backdrop-filter`
 * (feTurbulence + feDisplacementMap + feGaussianBlur + saturate 130%) inside an SVG image.
 * WebKit fully supports SVG filters inside SVG images, so the result matches Chrome 1:1.
 */
function buildWebKitSvgRefractionUrl(opts: {
  marbleUrl: string;
  vw: number;
  vh: number;
  bgMarbleOpacity: number;
  glassStyle: GlassStyleId;
  blurPx: number;
  refractionScale: number;
  ribWidthPx: number;
}): string {
  const { marbleUrl, vw, vh, bgMarbleOpacity, glassStyle, blurPx, refractionScale, ribWidthPx } = opts;
  const fluteFreqX = (1 / Math.max(4, ribWidthPx * 1.45)).toFixed(4);
  let prims = '';
  if (glassStyle === 'fluted') {
    prims = `<feTurbulence type="fractalNoise" baseFrequency="${fluteFreqX} 0.00004" numOctaves="1" seed="4" result="ribs"/><feDisplacementMap in="SourceGraphic" in2="ribs" scale="${refractionScale}" xChannelSelector="R" yChannelSelector="G" result="refracted"/><feGaussianBlur in="refracted" stdDeviation="${(blurPx * 0.45).toFixed(2)} ${(blurPx + refractionScale * 0.62).toFixed(2)}" result="blurred"/>`;
  } else if (glassStyle === 'liquid') {
    prims = `<feTurbulence type="fractalNoise" baseFrequency="0.0045 0.0065" numOctaves="1" seed="9" result="wave"/><feGaussianBlur in="wave" stdDeviation="6" result="smoothWave"/><feDisplacementMap in="SourceGraphic" in2="smoothWave" scale="${refractionScale * 1.5}" xChannelSelector="R" yChannelSelector="G" result="refracted"/><feGaussianBlur in="refracted" stdDeviation="${blurPx}" result="blurred"/>`;
  } else if (glassStyle === 'antique') {
    prims = `<feTurbulence type="fractalNoise" baseFrequency="0.014 0.019" numOctaves="2" seed="12" result="cast"/><feGaussianBlur in="cast" stdDeviation="3.2" result="smoothCast"/><feDisplacementMap in="SourceGraphic" in2="smoothCast" scale="${refractionScale * 1.25}" xChannelSelector="R" yChannelSelector="G" result="refracted"/><feGaussianBlur in="refracted" stdDeviation="${blurPx}" result="blurred"/>`;
  } else {
    prims = `<feTurbulence type="fractalNoise" baseFrequency="0.45 0.45" numOctaves="2" seed="3" result="grain"/><feDisplacementMap in="SourceGraphic" in2="grain" scale="${refractionScale * 0.5}" xChannelSelector="R" yChannelSelector="G" result="refracted"/><feGaussianBlur in="refracted" stdDeviation="${blurPx}" result="blurred"/>`;
  }
  prims += `<feColorMatrix in="blurred" type="saturate" values="1.3"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}"><defs><filter id="g" filterUnits="userSpaceOnUse" x="0" y="0" width="${vw}" height="${vh}" color-interpolation-filters="sRGB">${prims}</filter></defs><g filter="url(#g)"><rect width="${vw}" height="${vh}" fill="#040406"/><image href="${marbleUrl}" xlink:href="${marbleUrl}" x="0" y="0" width="${vw}" height="${vh}" preserveAspectRatio="xMidYMid slice" opacity="${bgMarbleOpacity / 100}"/></g></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}

/**
 * Best-of-Both-Worlds Optical Glass Card:
 * - On Desktop Chrome / Electron: Uses native `overflow: hidden` + `backdrop-filter: url(#lab-active-glass)`
 *   (100% hard-clipped inside rounded borders, zero top/bottom edge bleed, live GPU refraction!).
 * - On iPhone / iOS Safari: Uses clean pre-refracted `<canvas>` image clipped via `clip-path: inset(0 round R)`
 *   on a fixed viewport layer (real distortion on iPhone with zero SVG filter edge bleed!).
 */
const OpticalGlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  radiusPx?: number;
  isWebKitFallback: boolean;
  webkitRefractedUrl: string;
  bgMarbleOpacity: number;
  glassStyle: GlassStyleId;
  blurPx: number;
  dimPct: number;
  ribWidthPx: number;
}> = ({
  children,
  className = '',
  radiusPx = 24,
  isWebKitFallback,
  webkitRefractedUrl,
  bgMarbleOpacity,
  glassStyle,
  blurPx,
  dimPct,
  ribWidthPx,
}) => {
  const dimAlpha = Math.max(0.1, Math.min(0.92, dimPct / 100));

  const flutedOverlays = glassStyle === 'fluted' && (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          backgroundImage: `repeating-linear-gradient(90deg,
            rgba(255,255,255,0.09) 0px,
            rgba(255,255,255,0.03) ${Math.max(1, Math.round(ribWidthPx * 0.25))}px,
            rgba(0,0,0,0.04) ${Math.max(2, Math.round(ribWidthPx * 0.65))}px,
            rgba(0,0,0,0.42) ${Math.max(3, ribWidthPx - 1)}px,
            rgba(255,255,255,0.07) ${ribWidthPx}px
          )`,
          mixBlendMode: 'overlay',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] opacity-75"
        style={{
          backgroundImage: `repeating-linear-gradient(90deg,
            rgba(255,255,255,0.045) 0px,
            rgba(255,255,255,0) 1px,
            rgba(0,0,0,0) ${Math.max(2, ribWidthPx - 1)}px,
            rgba(0,0,0,0.36) ${ribWidthPx}px
          )`,
        }}
      />
    </>
  );

  // iPhone / iOS Safari Path:
  // Note: iOS WebKit ignores `clip-path` on `position: fixed` descendants!
  // Using `overflow: hidden` + `position: absolute` synced synchronously in `scroll`
  // guarantees 100% hard-clipped rounded borders with zero bleed outside the card!
  const cardRef = useRef<HTMLDivElement | null>(null);
  const innerImgWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isWebKitFallback) return;

    const syncOffset = () => {
      const card = cardRef.current;
      const wrap = innerImgWrapRef.current;
      if (!card || !wrap) return;
      const rect = card.getBoundingClientRect();
      wrap.style.width = `${window.innerWidth}px`;
      wrap.style.height = `${window.innerHeight}px`;
      wrap.style.transform = `translate3d(${-rect.left}px, ${-rect.top}px, 0)`;
    };

    syncOffset();
    window.addEventListener('scroll', syncOffset, { passive: true });
    window.addEventListener('touchmove', syncOffset, { passive: true });
    window.addEventListener('resize', syncOffset);
    return () => {
      window.removeEventListener('scroll', syncOffset);
      window.removeEventListener('touchmove', syncOffset);
      window.removeEventListener('resize', syncOffset);
    };
  }, [isWebKitFallback, webkitRefractedUrl]);

  if (isWebKitFallback) {
    return (
      <div
        ref={cardRef}
        className={`relative overflow-hidden border border-white/[0.08] shadow-[0_20px_48px_rgba(0,0,0,0.62)] ${className}`}
        style={{
          borderRadius: `${radiusPx}px`,
          isolation: 'isolate',
          // Classic WebKit GPU layer mask fix so `translate3d` children strictly respect `border-radius`
          WebkitMaskImage: '-webkit-radial-gradient(white, black)',
        }}
      >
        {webkitRefractedUrl && (
          <div
            ref={innerImgWrapRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-0 bg-[#040406] will-change-transform"
          >
            <img
              src={webkitRefractedUrl}
              alt=""
              data-opacity={bgMarbleOpacity}
              className="block h-full w-full select-none"
            />
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{ backgroundColor: `rgba(8, 8, 11, ${dimAlpha})` }}
        />

        {flutedOverlays}

        <div className="relative z-10">{children}</div>
      </div>
    );
  }

  // Desktop Chrome / Localhost Path: Pure `overflow: hidden` + `backdrop-filter: url(#lab-active-glass)` (zero edge bleed!)
  return (
    <div
      className={`relative overflow-hidden border border-white/[0.08] shadow-[0_20px_48px_rgba(0,0,0,0.62)] ${className}`}
      style={{
        borderRadius: `${radiusPx}px`,
        backgroundColor: `rgba(8, 8, 11, ${dimAlpha})`,
        WebkitBackdropFilter: `blur(${blurPx}px) saturate(130%)`,
        backdropFilter: `url(#lab-active-glass) saturate(130%)`,
      }}
    >
      {flutedOverlays}
      <div className="relative z-10">{children}</div>
    </div>
  );
};

export const DesignLabV3View: React.FC<DesignLabV3ViewProps> = ({
  templates,
  exercisesMap,
  logs,
  bodyMetrics,
  settings,
  onExitLab,
}) => {
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );

  const isWebKitFallback = useMemo(() => detectWebKitWithoutSvgBackdrop(), []);

  const [labTab, setLabTab] = useState<LabTab>('training');
  const [animClass, setAnimClass] = useState<string>('');
  const [sessionMode, setSessionMode] = useState<SessionMode>('normal');
  const [controlsOpen, setControlsOpen] = useState(true);

  const [glassStyle, setGlassStyle] = useState<GlassStyleId>('fluted');
  const [blurPx, setBlurPx] = useState<number>(2);
  const [dimPct, setDimPct] = useState<number>(58);
  const [refractionScale, setRefractionScale] = useState<number>(26);
  const [ribWidthPx, setRibWidthPx] = useState<number>(9);
  const [bgMarbleOpacity, setBgMarbleOpacity] = useState<number>(85);

  const [previewTemplateIdx, setPreviewTemplateIdx] = useState<number | null>(null);
  const [marbleUrl, setMarbleUrl] = useState<string>('');
  const [webkitRefractedUrl, setWebkitRefractedUrl] = useState<string>('');
  const [copiedValues, setCopiedValues] = useState(false);

  const baseMarbleRef = useRef<BaseMarbleData | null>(null);

  useEffect(() => {
    const base = generateBaseMarble(
      window.innerWidth,
      window.innerHeight,
      isWebKitFallback,
    );
    baseMarbleRef.current = base;
    setMarbleUrl(base.url);
  }, [isWebKitFallback]);

  useEffect(() => {
    if (!isWebKitFallback || !marbleUrl) return;
    let createdUrl = '';
    const timer = window.setTimeout(() => {
      createdUrl = buildWebKitSvgRefractionUrl({
        marbleUrl,
        vw: window.innerWidth,
        vh: window.innerHeight,
        bgMarbleOpacity,
        glassStyle,
        blurPx,
        refractionScale,
        ribWidthPx,
      });
      setWebkitRefractedUrl(createdUrl);
    }, 120);
    return () => {
      window.clearTimeout(timer);
      if (createdUrl) {
        const old = createdUrl;
        window.setTimeout(() => URL.revokeObjectURL(old), 2000);
      }
    };
  }, [isWebKitFallback, marbleUrl, bgMarbleOpacity, glassStyle, blurPx, refractionScale, ribWidthPx]);

  const selectGlassPreset = (id: GlassStyleId) => {
    const preset = GLASS_PRESETS.find((p) => p.id === id);
    setGlassStyle(id);
    if (preset) {
      setBlurPx(preset.defaultBlur);
      setDimPct(preset.defaultDim);
      setRefractionScale(preset.defaultRefraction);
    }
  };

  const copyCurrentSettings = async () => {
    const summary = `${glassStyle} | Blur ${blurPx}px | Dimmung ${dimPct}% | Verzerrung ${refractionScale}${
      glassStyle === 'fluted' ? ` | Rillen ${ribWidthPx}px` : ''
    } | Marmor ${bgMarbleOpacity}%`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedValues(true);
      setTimeout(() => setCopiedValues(false), 1800);
    } catch {
      // Ignore
    }
  };

  const now = useMemo(() => new Date(), []);
  const todayFullDate = useMemo(() => formatGermanFullDate(now), [now]);

  const schedule = useMemo(
    () =>
      computeWeeklySchedule({
        now,
        logs,
        templates: sortedTemplates,
        nextTemplateId: settings.nextTemplateId,
        templateQueue: settings.templateQueue,
        hasCustomQueue: settings.hasCustomQueue,
        weeklyOverride: settings.weeklyOverride,
        postponedDates: settings.postponedDates,
        forcedTrainingDates: settings.forcedTrainingDates,
        trainingWeekdays: settings.trainingWeekdays,
        planStartDateKey: settings.planStartDateKey,
      }),
    [now, logs, sortedTemplates, settings],
  );

  const activeTemplate = useMemo(() => {
    if (previewTemplateIdx !== null && sortedTemplates[previewTemplateIdx]) {
      return sortedTemplates[previewTemplateIdx];
    }
    const id =
      schedule.dueTemplate?.id ??
      schedule.nextUpcomingTemplate?.id ??
      schedule.templateQueue[0] ??
      settings.nextTemplateId;
    return sortedTemplates.find((t) => t.id === id) ?? sortedTemplates[0] ?? null;
  }, [previewTemplateIdx, schedule, settings.nextTemplateId, sortedTemplates]);

  const streakStats = useMemo(() => calculateWeeklyStreak(logs), [logs]);
  const weekCount = streakStats.currentWeekCount;
  const weightSummary = useMemo(
    () => calculateRolling7DayWeight(bodyMetrics),
    [bodyMetrics],
  );
  const waistSummary = useMemo(
    () => calculateWaistDelta(bodyMetrics),
    [bodyMetrics],
  );

  const triggerKineticTransition = (dir: 'right' | 'left') => {
    setAnimClass(dir === 'right' ? 'lab-kinetic-right' : 'lab-kinetic-left');
  };

  const switchLabTab = (next: LabTab) => {
    if (next === labTab) return;
    const order: LabTab[] = ['training', 'progress', 'plan'];
    const dir = order.indexOf(next) > order.indexOf(labTab) ? 'right' : 'left';
    setLabTab(next);
    triggerKineticTransition(dir);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const cycleTemplateWithMotion = () => {
    if (sortedTemplates.length === 0) return;
    const curIdx = sortedTemplates.findIndex((t) => t.id === activeTemplate?.id);
    const nextIdx = (curIdx + 1) % sortedTemplates.length;
    setPreviewTemplateIdx(nextIdx);
    triggerKineticTransition('right');
  };

  const filteredSlots = useMemo(
    () =>
      (activeTemplate?.slots ?? []).filter(
        (s) => s.primaryExerciseId !== 'reverse_pec_deck',
      ),
    [activeTemplate],
  );

  const realisticMinutes = useMemo(() => {
    let mins = 0;
    for (const s of filteredSlots) {
      const sets =
        sessionMode === 'low_sleep'
          ? Math.max(1, s.targetSets - 1)
          : sessionMode === 'express'
            ? s.warmupEnabled
              ? Math.min(3, s.targetSets)
              : Math.max(2, s.targetSets - 1)
            : s.targetSets;
      const restMin = (sessionMode === 'express' ? 70 : s.restSeconds) / 60;
      const workAndSetup = (s.warmupEnabled ? 3.5 : 2.0) + sets * 0.85;
      mins += workAndSetup + Math.max(0, sets - 1) * restMin;
    }
    return Math.round(mins / 5) * 5;
  }, [filteredSlots, sessionMode]);

  const fluteFreqX = (1 / Math.max(4, ribWidthPx * 1.45)).toFixed(4);
  const currentPreset = GLASS_PRESETS.find((p) => p.id === glassStyle)!;

  const sharedCardProps = {
    isWebKitFallback,
    webkitRefractedUrl,
    bgMarbleOpacity,
    glassStyle,
    blurPx,
    dimPct,
    ribWidthPx,
  };

  return (
    <div className="relative min-h-dvh bg-[#040406] text-white overflow-x-hidden">
      {/* Desktop Chrome / Electron SVG Backdrop Filter (strictly clipped inside `overflow: hidden` cards!) */}
      {!isWebKitFallback && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          className="pointer-events-none fixed opacity-0"
        >
          <defs>
            <filter
              id="lab-active-glass"
              x="0%"
              y="0%"
              width="100%"
              height="100%"
              colorInterpolationFilters="sRGB"
            >
              {glassStyle === 'fluted' && (
                <>
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency={`${fluteFreqX} 0.00004`}
                    numOctaves={1}
                    seed={4}
                    result="ribs"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="ribs"
                    scale={refractionScale}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="refracted"
                  />
                  <feGaussianBlur
                    in="refracted"
                    stdDeviation={`${(blurPx * 0.45).toFixed(2)} ${(
                      blurPx +
                      refractionScale * 0.62
                    ).toFixed(2)}`}
                  />
                </>
              )}

              {glassStyle === 'liquid' && (
                <>
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.0045 0.0065"
                    numOctaves={1}
                    seed={9}
                    result="wave"
                  />
                  <feGaussianBlur in="wave" stdDeviation="6" result="smoothWave" />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="smoothWave"
                    scale={refractionScale * 1.5}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="refracted"
                  />
                  <feGaussianBlur in="refracted" stdDeviation={blurPx} />
                </>
              )}

              {glassStyle === 'antique' && (
                <>
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.014 0.019"
                    numOctaves={2}
                    seed={12}
                    result="cast"
                  />
                  <feGaussianBlur in="cast" stdDeviation="3.2" result="smoothCast" />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="smoothCast"
                    scale={refractionScale * 1.25}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="refracted"
                  />
                  <feGaussianBlur in="refracted" stdDeviation={blurPx} />
                </>
              )}

              {glassStyle === 'etched' && (
                <>
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.45 0.45"
                    numOctaves={2}
                    seed={3}
                    result="grain"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="grain"
                    scale={refractionScale * 0.5}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="refracted"
                  />
                  <feGaussianBlur in="refracted" stdDeviation={blurPx} />
                </>
              )}
            </filter>
          </defs>
        </svg>
      )}

      <style>{`
        @keyframes labKineticInRight {
          0% {
            opacity: 0.25;
            transform: translate3d(22px, 0, 0) scaleX(1.035) skewX(-1deg);
          }
          100% {
            opacity: 1;
            transform: none;
          }
        }
        @keyframes labKineticInLeft {
          0% {
            opacity: 0.25;
            transform: translate3d(-22px, 0, 0) scaleX(1.035) skewX(1deg);
          }
          100% {
            opacity: 1;
            transform: none;
          }
        }
        .lab-kinetic-right {
          animation: labKineticInRight 260ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .lab-kinetic-left {
          animation: labKineticInLeft 260ms cubic-bezier(0.22, 1, 0.36, 1);
        }
      `}</style>

      {/* Stationary Fixed Background Marble Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center"
      >
        {marbleUrl && (
          <img
            src={marbleUrl}
            alt=""
            className="h-full w-full object-cover select-none"
            style={{ opacity: bgMarbleOpacity / 100 }}
          />
        )}
      </div>

      {/* Top Lab Bar + Full Live Glass & Fine-Tuning Panel */}
      <div className="relative z-20 mx-auto max-w-md px-4 pt-safe">
        <div className="mt-1 flex items-center justify-between gap-2 rounded-full border border-white/[0.08] bg-black/75 backdrop-blur-md px-2.5 py-1.5">
          <button
            type="button"
            onClick={onExitLab}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.09] px-3 py-1 text-[12px] font-medium text-white active:bg-white/[0.16]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Haupt-App
          </button>

          <span className="text-[11px] font-semibold tracking-wide text-ink-secondary">
            GLAS-LABOR · v6
          </span>

          <button
            type="button"
            onClick={() => setControlsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              controlsOpen
                ? 'bg-white text-black'
                : 'bg-white/[0.09] text-white'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            Feintuning
          </button>
        </div>

        {controlsOpen && (
          <div className="mt-2 rounded-2xl border border-white/[0.09] bg-[#101014]/92 backdrop-blur-xl p-3.5 space-y-3">
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1 rounded-full bg-black/60 p-1">
                {GLASS_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectGlassPreset(p.id)}
                    className={`h-7 rounded-full text-[11px] font-semibold transition-colors ${
                      glassStyle === p.id
                        ? 'bg-white text-black'
                        : 'text-ink-secondary active:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-ink-secondary px-1">
                {currentPreset.desc}
              </p>
            </div>

            <div className="space-y-2 pt-1 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2.5">
                <span className="w-28 text-[12px] text-ink-secondary">
                  Glas-Blur
                </span>
                <input
                  type="range"
                  min={0}
                  max={22}
                  step={0.5}
                  value={blurPx}
                  onChange={(e) => setBlurPx(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="w-10 text-right text-[11px] font-semibold tabular-nums">
                  {blurPx}px
                </span>
              </div>

              <div className="flex items-center justify-between gap-2.5">
                <span className="w-28 text-[12px] text-ink-secondary">
                  Karten-Dimmung
                </span>
                <input
                  type="range"
                  min={15}
                  max={90}
                  step={3}
                  value={dimPct}
                  onChange={(e) => setDimPct(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="w-10 text-right text-[11px] font-semibold tabular-nums">
                  {dimPct}%
                </span>
              </div>

              <div className="flex items-center justify-between gap-2.5">
                <span className="w-28 text-[12px] text-ink-secondary">
                  Verzerrung
                </span>
                <input
                  type="range"
                  min={0}
                  max={55}
                  step={2}
                  value={refractionScale}
                  onChange={(e) => setRefractionScale(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="w-10 text-right text-[11px] font-semibold tabular-nums">
                  {refractionScale}
                </span>
              </div>

              {glassStyle === 'fluted' && (
                <div className="flex items-center justify-between gap-2.5">
                  <span className="w-28 text-[12px] text-ink-secondary">
                    Rillen-Breite
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={18}
                    step={1}
                    value={ribWidthPx}
                    onChange={(e) => setRibWidthPx(Number(e.target.value))}
                    className="flex-1 accent-white"
                  />
                  <span className="w-10 text-right text-[11px] font-semibold tabular-nums">
                    {ribWidthPx}px
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2.5">
                <span className="w-28 text-[12px] text-ink-secondary">
                  Marmor-Helligkeit
                </span>
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={5}
                  value={bgMarbleOpacity}
                  onChange={(e) => setBgMarbleOpacity(Number(e.target.value))}
                  className="flex-1 accent-white"
                />
                <span className="w-10 text-right text-[11px] font-semibold tabular-nums">
                  {bgMarbleOpacity}%
                </span>
              </div>

              <button
                type="button"
                onClick={() => void copyCurrentSettings()}
                className="mt-1 w-full h-8 rounded-full bg-white/[0.08] text-[11px] font-medium text-white flex items-center justify-center gap-1.5 active:bg-white/[0.16]"
              >
                <Copy className="h-3 w-3 text-ink-secondary" />
                {copiedValues ? 'Werte kopiert!' : 'Aktuelle Werte kopieren'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main
        onAnimationEnd={() => setAnimClass('')}
        className={`relative z-10 mx-auto max-w-md px-4 pt-3 pb-36 space-y-4 ${animClass}`}
      >
        {labTab === 'training' && (
          <>
            <header className="pt-1 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink-secondary capitalize">
                  {todayFullDate}
                </p>
                <h1 className="text-[34px] font-bold tracking-tight text-white leading-tight">
                  Training
                </h1>
                <p className="mt-0.5 text-[12px] text-ink-secondary tabular-nums">
                  {schedule.weekTarget < 4
                    ? `Startwoche · ${schedule.weekTarget} ${
                        schedule.weekTarget === 1 ? 'Einheit' : 'Einheiten'
                      } geplant`
                    : `${weekCount}/${schedule.weekTarget} diese Woche erledigt`}
                </p>
              </div>

              <ActivityRing
                completed={weekCount}
                target={Math.max(1, schedule.weekTarget)}
                size={60}
              />
            </header>

            <OpticalGlassCard
              className="p-4 space-y-3.5"
              radiusPx={24}
              {...sharedCardProps}
            >
              <div className="grid grid-cols-7 gap-1">
                {schedule.days.map((day) => {
                  const shortCode = day.templateCode
                    ? day.templateCode
                        .replace('TORSO ', 'T')
                        .replace('LIMBS ', 'L')
                    : null;

                  return (
                    <div
                      key={day.dateKey}
                      className={`flex flex-col items-center py-1.5 rounded-2xl ${
                        day.isToday ? 'bg-white/[0.08]' : ''
                      }`}
                    >
                      <span
                        className={`text-[11px] font-medium ${
                          day.isToday ? 'text-white' : 'text-ink-secondary'
                        }`}
                      >
                        {day.shortLabel}
                      </span>

                      <div className="my-1.5 flex h-7 w-7 items-center justify-center rounded-full">
                        {day.status === 'completed' ? (
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-green text-black">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </div>
                        ) : day.status === 'due_today' ? (
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[9px] font-bold text-black tabular-nums">
                            {shortCode ?? day.dayOfMonth}
                          </div>
                        ) : day.status === 'planned' ? (
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.11] text-[9px] font-semibold text-white/85 tabular-nums">
                            {shortCode ?? day.dayOfMonth}
                          </div>
                        ) : (
                          <span className="text-[12px] font-medium text-ink-tertiary tabular-nums">
                            {day.dayOfMonth}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-white/[0.08] pt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-white">
                    {schedule.headline}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                    {schedule.subline}
                  </p>
                </div>

                <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-black/45 border border-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
                  Woche planen
                </span>
              </div>
            </OpticalGlassCard>

            {activeTemplate && (
              <OpticalGlassCard
                className="p-4 space-y-4"
                radiusPx={28}
                {...sharedCardProps}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[12px] text-ink-secondary tabular-nums">
                      <span className="font-semibold text-white/90">
                        An der Reihe
                      </span>
                      <span>·</span>
                      <span>~{realisticMinutes} Min.</span>
                    </div>
                    <h2 className="mt-1.5 text-[24px] font-bold tracking-tight text-white">
                      {activeTemplate.code}
                    </h2>
                    <p className="text-[14px] text-ink-secondary">
                      {activeTemplate.title}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={cycleTemplateWithMotion}
                    className="flex items-center gap-1 rounded-full bg-black/45 border border-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white active:bg-white/[0.15]"
                  >
                    Wechseln
                    <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
                  </button>
                </div>

                <div className="divide-y divide-white/[0.08]">
                  {filteredSlots.map((slot, idx) => {
                    const ex = exercisesMap.get(slot.primaryExerciseId);
                    const setsCount =
                      sessionMode === 'low_sleep'
                        ? Math.max(1, slot.targetSets - 1)
                        : sessionMode === 'express'
                          ? slot.warmupEnabled
                            ? Math.min(3, slot.targetSets)
                            : Math.max(2, slot.targetSets - 1)
                          : slot.targetSets;

                    return (
                      <div
                        key={slot.slotId}
                        className="py-2.5 flex items-center justify-between gap-2 text-[13px]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-4 text-[12px] font-medium text-ink-tertiary tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="text-white/95 truncate">
                            {ex?.name ?? slot.primaryExerciseId}
                          </span>
                        </div>
                        <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                          {setsCount} × {slot.minReps}–{slot.maxReps}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 rounded-full bg-black/60 p-1">
                  <button
                    type="button"
                    onClick={() => setSessionMode('normal')}
                    className={`h-8 rounded-full text-[12px] font-semibold transition-colors ${
                      sessionMode === 'normal'
                        ? 'bg-[#2C2C30] text-white'
                        : 'text-ink-secondary'
                    }`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setSessionMode('low_sleep')}
                    className={`h-8 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                      sessionMode === 'low_sleep'
                        ? 'bg-accent-amber/20 text-accent-amber'
                        : 'text-ink-secondary'
                    }`}
                  >
                    <Moon className="h-3 w-3" />
                    Wenig Schlaf
                  </button>
                  <button
                    type="button"
                    onClick={() => setSessionMode('express')}
                    className={`h-8 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                      sessionMode === 'express'
                        ? 'bg-white/15 text-white'
                        : 'text-ink-secondary'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    Express
                  </button>
                </div>

                <button
                  type="button"
                  onClick={cycleTemplateWithMotion}
                  className="w-full h-[54px] rounded-full bg-white text-[16px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Training starten
                </button>
              </OpticalGlassCard>
            )}

            <OpticalGlassCard
              className="p-4 space-y-2.5"
              radiusPx={24}
              {...sharedCardProps}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-ink-secondary" />
                  <h3 className="text-[16px] font-semibold text-white">
                    Körper-Check-In
                  </h3>
                </div>
                <span className="text-[12px] text-ink-secondary tabular-nums">
                  7-Tage-Ø {formatWeight(weightSummary.current7dAvg ?? 80)} kg
                </span>
              </div>

              <div className="divide-y divide-white/[0.08]">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-[14px] text-ink-secondary">
                    Gewicht heute
                  </span>
                  <span className="text-[16px] font-semibold text-white tabular-nums">
                    {weightSummary.latestRawKg
                      ? `${formatWeight(weightSummary.latestRawKg)} kg`
                      : '80 kg'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-[14px] text-ink-secondary">
                    Bauchumfang (alle 14 T.)
                  </span>
                  <span className="text-[16px] font-semibold text-white tabular-nums">
                    {waistSummary.latestWaistCm
                      ? `${formatWeight(waistSummary.latestWaistCm)} cm`
                      : 'Eintragen'}
                  </span>
                </div>
              </div>
            </OpticalGlassCard>
          </>
        )}

        {labTab === 'progress' && (
          <div className="space-y-4">
            <header className="pt-1">
              <p className="text-[13px] font-medium text-ink-secondary">
                Kinetic Motion Vorschau
              </p>
              <h1 className="text-[34px] font-bold tracking-tight text-white">
                Verlauf
              </h1>
            </header>
            <OpticalGlassCard
              className="p-5 space-y-3"
              radiusPx={26}
              {...sharedCardProps}
            >
              <p className="text-[15px] font-semibold text-white">
                Live-Lichtbrechung beim Scrollen
              </p>
              <p className="text-[13px] leading-relaxed text-ink-secondary">
                Wechsle oben im Feintuning zwischen Riffelglas, Liquid Lens, Antikglas und Matt-Kristall.
              </p>
            </OpticalGlassCard>
          </div>
        )}

        {labTab === 'plan' && (
          <div className="space-y-4">
            <header className="pt-1">
              <p className="text-[13px] font-medium text-ink-secondary">
                Design-Labor
              </p>
              <h1 className="text-[34px] font-bold tracking-tight text-white">
                Plan & Daten
              </h1>
            </header>
            <OpticalGlassCard
              className="p-5 space-y-3"
              radiusPx={26}
              {...sharedCardProps}
            >
              <p className="text-[15px] font-semibold text-white">
                Deine Haupt-App ist unverändert
              </p>
              <p className="text-[13px] leading-relaxed text-ink-secondary">
                Tippe oben links auf „Haupt-App“, um jederzeit zurückzukehren.
              </p>
            </OpticalGlassCard>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/[0.08] bg-[#08080A]/85 backdrop-blur-xl pb-safe">
        <div className="mx-auto max-w-md grid grid-cols-3 h-[56px]">
          {(
            [
              { id: 'training', label: 'Training' },
              { id: 'progress', label: 'Verlauf' },
              { id: 'plan', label: 'Plan & Daten' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchLabTab(item.id)}
              className={`flex items-center justify-center text-[13px] font-semibold transition-colors ${
                labTab === item.id ? 'text-white' : 'text-ink-secondary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
};
