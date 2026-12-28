import { getStrengthTierFact } from '../../shared/atlas/strengthFacts';
import stoneTexture from '../assets/stone.webp';
import { band, regions, regionKeys, type Region, type Summary, type Period } from '../../shared/atlas/data';
import { releaseCanvasMemory } from '../../shared/atlas/renderLifecycle';
import { dashboardData, localDay, REGIONS_EN } from '../components/progress/dashboardData';
import { getStrengthTierMaterial, getStrengthTierMeta } from './standards';
import { localizeTierLabel } from '../i18n';
import type { Exercise, WorkoutLog } from '../types/training';
import type { StoneTheme } from '../components/ui/StoneAppBackground';

export type ShareFormat = 'story' | 'post';
export interface ShareCardData {
  title: string;
  subtitle: string;
  stats: { label: string; value: string }[];
  performance?: string;
  streakWeeks?: number;
  back?: boolean;
  thermal?: boolean;
  highlights?: boolean;
  atlas: Summary;
  female: boolean;
  tier: number;
  ratedGroups: number;
  language: 'de' | 'en';
  period: Period | 'workout';
  days?: number;
  stone: StoneTheme;
}

const palette: Record<StoneTheme, { dark: string; rock: string; accent: string }> = {
  graphite: { dark: '#111215', rock: '#34363b', accent: '#c4d2e4' },
  blue: { dark: '#101322', rock: '#293955', accent: '#97b9ff' },
  beige: { dark: '#181612', rock: '#4d4034', accent: '#e8caa2' },
  rose: { dark: '#20181d', rock: '#513c43', accent: '#e7b6c8' },
};

export const shareBrand = 'OMUS';

export function shareFileName(format: ShareFormat) {
  return `${shareBrand.toLowerCase()}-${format}.png`;
}

export function shareDimensions(format: ShareFormat) {
  return { width: 1080, height: format === 'story' ? 1920 : 1350 };
}

/** Workout cards use only the completed workout and catalog-backed muscle IDs. */
export function workoutShareAtlas(log: WorkoutLog, exercises: Map<string, Exercise>): Summary {
  return dashboardData([log], exercises, localDay(log.finishedAt), 'all').summary;
}

/** The mesh uses regionKeys order; dashboard rows are sorted by volume. */
export function shareHeatmap(summary: Summary, period: ShareCardData['period'], days?: number) {
  const rows = new Map(summary.rows.map(row => [row.id, row]));
  return {
    levels: regionKeys.map(id => {
      const sets = rows.get(id)?.sets ?? 0;
      return period === 'workout' ? (sets > 0 ? Math.min(4, Math.max(2, Math.ceil(sets / 4))) : 0) : band(sets, period, days);
    }),
    secondary: regionKeys.map(id => {
      const row = rows.get(id);
      return row && row.sets === 0 && row.involved > 0 ? 1 : 0;
    }),
  };
}

export function shareClassification(tier: number, ratedGroups: number, language: 'de' | 'en'): string | undefined {
  if (tier < 2 || ratedGroups < 3) return undefined;
  const label = language === 'en' ? 'OMUS strength standard' : 'OMUS-Kraftstandard';
  return label + ' · ' + getStrengthTierFact(tier, language).badge;
}

export async function renderShareAtlas(data: ShareCardData): Promise<HTMLCanvasElement> {
  const { renderAtlas } = await import('../../shared/atlas/atlasRenderer');
  const canvas = document.createElement('canvas');
  canvas.dataset.stone = data.stone;
  // Fixed backing dimensions ensure this export does not depend on the displayed atlas or its animation.
  canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:400px;height:560px;pointer-events:none';
  document.body.appendChild(canvas);
  let failed = false;
  let engine: ReturnType<typeof renderAtlas> | undefined;
  try {
    engine = renderAtlas(canvas, data.female, () => { failed = true; });
    const { levels, secondary } = shareHeatmap(data.atlas, data.period, data.days);
    if (data.thermal !== false) engine.paint(levels, 'still', secondary, 'volume');
    engine.setPrestige(data.tier);
    const snapshot = await engine.snapshot(900, 1080, data.back);
    if (failed) throw new Error('The atlas could not render the share image');
    return snapshot;
  } finally {
    engine?.dispose(true);
    canvas.remove();
  }
}

function textFit(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, width: number, weight = 600) {
  let fontSize = size;
  ctx.font = `${weight} ${fontSize}px -apple-system, BlinkMacSystemFont, Arial, sans-serif`;
  while (ctx.measureText(text).width > width && fontSize > 25) {
    fontSize -= 2;
    ctx.font = `${weight} ${fontSize}px -apple-system, BlinkMacSystemFont, Arial, sans-serif`;
  }
  ctx.fillText(text, x, y, width);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

const posterior = new Set<Region>(['lats', 'upper_back', 'lower_back', 'traps', 'rear_delts', 'triceps', 'glutes', 'hamstrings', 'calves']);

export function shareFacts(data: ShareCardData): string[] {
  if (data.highlights === false) return [];
  const en = data.language === 'en';
  const ranked = data.atlas.rows.filter(row => row.sets > 0).sort((a, b) => b.sets - a.sets);
  const focus = ranked.find(row => posterior.has(row.id) === !!data.back) ?? ranked[0];
  const facts: string[] = [];
  if (focus) facts.push(`${en ? 'Focus' : 'Fokus'}: ${(en ? REGIONS_EN : regions)[focus.id]}`);
  if (data.performance) facts.push(data.performance);
  if (data.streakWeeks && data.streakWeeks >= 2) {
    facts.push(en ? `${data.streakWeeks}-week streak` : `${data.streakWeeks} Wo. Serie`);
  }
  return facts;
}

/** All compositing is local; retain the true 3D snapshot to reuse across export ratios. */
export async function buildShareCard(data: ShareCardData, format: ShareFormat, snapshot?: HTMLCanvasElement, showClassification = false) {
  const [atlas, texture] = await Promise.all([snapshot ?? renderShareAtlas(data), loadImage(stoneTexture)]);
  const { width, height } = shareDimensions(format);
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const ctx = output.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const mood = palette[data.stone];
  const margin = 84;
  const inner = width - margin * 2;
  const story = format === 'story';
  const position = story ? 210 : 92;
  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, mood.rock);
  background.addColorStop(.52, mood.dark);
  background.addColorStop(1, '#060709');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = .20;
  ctx.globalCompositeOperation = 'soft-light';
  const scale = Math.max(width / texture.width, height / texture.height);
  ctx.drawImage(texture, (width - texture.width * scale) / 2, (height - texture.height * scale) / 2, texture.width * scale, texture.height * scale);
  ctx.restore();

  const facts = shareFacts(data);
  const statsY = height - (story ? 255 : 205);
  const atlasTop = position + 132;
  const imageH = statsY - atlasTop - (facts.length ? 94 : 44);
  const imageW = imageH * atlas.width / atlas.height;
  const atlasX = (width - imageW) / 2;

  // Soft full-figure vertical atmospheric backlight separating head, torso, and legs cleanly from the dark stone
  const figureCenterY = atlasTop + imageH * 0.50;
  ctx.save();
  ctx.translate(width / 2, figureCenterY);
  ctx.scale(0.86, 1.38);
  const fullBacklight = ctx.createRadialGradient(0, 0, width * 0.05, 0, 0, width * 0.52);
  fullBacklight.addColorStop(0, 'rgba(255, 248, 238, 0.075)');
  fullBacklight.addColorStop(0.55, 'rgba(255, 248, 238, 0.028)');
  fullBacklight.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = fullBacklight;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const vignette = ctx.createRadialGradient(width / 2, height * 0.46, width * 0.28, width / 2, height * 0.48, width * 0.94);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.30)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = mood.accent;
  const subtitle = data.thermal === false
    ? `${data.subtitle.split(' · ')[0]} · ${data.language === 'en' ? 'Sculpture' : 'Skulptur'}`
    : data.subtitle;
  textFit(ctx, subtitle, margin, position, 30, inner * .48, 500);
  const tier = getStrengthTierMeta(data.tier);
  const materialName = getStrengthTierMaterial(tier.index, data.language);
  const tierLine = `${materialName} · ${localizeTierLabel(tier.label, data.language)}`;
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = tier.color;
  textFit(ctx, tierLine, width - margin, position, 31, inner * 0.48, 600);
  const tierTextWidth = Math.min(ctx.measureText(tierLine).width, inner * 0.48);
  const dotX = width - margin - tierTextWidth - 18;
  const dotY = position - 10;
  ctx.shadowColor = `rgba(${tier.auraRgb}, 0.55)`;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const classification = showClassification && shareClassification(tier.index, data.ratedGroups, data.language);
  if (classification) {
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(246, 245, 242, 0.72)';
    textFit(ctx, classification, width - margin, position + 36, 24, inner * 0.54, 500);
    ctx.restore();
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6f5f2';
  textFit(ctx, data.title, margin, position + (classification ? 118 : 108), 80, inner, 700);

  // Soft elliptical floor shadow anchoring the feet in space
  const feetY = atlasTop + imageH * 0.935;
  const shadowRx = Math.max(120, imageW * 0.24);
  ctx.save();
  ctx.translate(width / 2, feetY);
  ctx.scale(1, 0.21);
  const floorShadow = ctx.createRadialGradient(0, 0, shadowRx * 0.08, 0, 0, shadowRx);
  floorShadow.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  floorShadow.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  floorShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorShadow;
  ctx.beginPath();
  ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(atlas, atlasX, atlasTop, imageW, imageH);
  ctx.restore();

  if (facts.length) {
    ctx.save();
    ctx.fillStyle = mood.accent;
    ctx.textAlign = 'center';
    ctx.font = '500 27px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
    // Drop whole facts on narrow cards. Keep a long PR readable on its own.
    while (facts.length > 1 && ctx.measureText(facts.join('  ·  ')).width > inner) {
      if (facts.length === 2 && facts[1].startsWith('PR:')) facts.shift();
      else facts.pop();
    }
    textFit(ctx, facts.join('  ·  '), width / 2, statsY - 65, 30, inner, 500);
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(255,255,255,.16)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(margin, statsY - 28); ctx.lineTo(width - margin, statsY - 28); ctx.stroke();
  const colWidth = inner / Math.max(data.stats.length, 1);
  data.stats.forEach((stat, index) => {
    const x = margin + index * colWidth;
    ctx.fillStyle = '#f6f5f2';
    textFit(ctx, stat.value, x, statsY + 46, 54, colWidth - 20, 650);
    ctx.fillStyle = '#b2b1ad';
    textFit(ctx, stat.label, x, statsY + 86, 27, colWidth - 20, 500);
  });
  ctx.fillStyle = mood.accent;
  ctx.textAlign = 'center';
  textFit(ctx, shareBrand.split('').join(' '), width / 2, height - (story ? 58 : 40), 24, inner, 500);
  const blob = await new Promise<Blob>((resolve, reject) =>
    output.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('PNG export failed'))),
      'image/png',
    ),
  );
  // Immediately release the ~8 MB 1080×1920 2D canvas backing store on iOS WKWebView
  releaseCanvasMemory(output);
  return { blob, snapshot: atlas };
}
