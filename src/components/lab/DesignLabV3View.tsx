import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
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
import {
  estimateWorkoutMinutes,
  resolveSlotForSessionMode,
} from '../../engine/workoutActions';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  SessionMode,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ActivityRing } from '../ui/ActivityRing';
import { generateCrispMarbleUrl } from '../ui/marbleTexture';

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
type FitnessLevelId = 'base' | 'bronze' | 'silver' | 'gold' | 'platinum';

const FITNESS_LEVELS: Array<{
  id: FitnessLevelId;
  label: string;
  rgb: [number, number, number];
  secondaryRgb?: [number, number, number];
}> = [
  { id: 'base', label: 'Basis', rgb: [242, 242, 247] },
  { id: 'bronze', label: 'Bronze', rgb: [196, 106, 66] },
  { id: 'silver', label: 'Silber', rgb: [98, 216, 245] },
  { id: 'gold', label: 'Gold', rgb: [232, 174, 76] },
  { id: 'platinum', label: 'Platin', rgb: [76, 213, 255], secondaryRgb: [183, 142, 255] },
];

const GLASS_PRESETS: Array<{
  id: GlassStyleId;
  label: string;
  desc: string;
  defaultBlur: number;
  defaultDim: number;
  defaultRefraction: number;
}> = [
  {
    id: 'antique',
    label: 'Antikglas',
    desc: 'Organisch gegossenes Wellenglas mit lebendiger Verzerrung',
    defaultBlur: 2,
    defaultDim: 81,
    defaultRefraction: 32,
  },
];

/**
 * Real-time GPU-composited Glass Card:
 * Uses native `backdrop-filter: url(#lab-active-glass)` (0ms scroll lag, live refraction of the fixed
 * marble background!) + controllable dark dimming layer + crisp cylindrical rib ridges for Riffelglas.
 */
const OpticalGlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  glassStyle: GlassStyleId;
  blurPx: number;
  dimPct: number;
  ribWidthPx: number;
}> = ({ children, className = '', glassStyle, blurPx, dimPct, ribWidthPx }) => {
  const dimAlpha = Math.max(0.1, Math.min(0.92, dimPct / 100));

  return (
    <div
      className={`relative overflow-hidden border border-white/[0.08] shadow-[0_20px_48px_rgba(0,0,0,0.62)] ${className}`}
      style={{
        backgroundColor: `rgba(8, 8, 11, ${dimAlpha})`,
        // Safari fallback first, then live SVG optical refraction + blur pipeline for Chromium/Webview
        WebkitBackdropFilter: `blur(${blurPx}px) saturate(130%)`,
        backdropFilter: `url(#lab-active-glass) saturate(130%)`,
      }}
    >
      {/* Physical 3D cylindrical glass grooves for Riffelglas (no top glare!) */}
      {glassStyle === 'fluted' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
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
      )}

      {/* Subtle crisp dark seam lines for Riffelglas so the vertical ribs stay razor-sharp even at high blur */}
      {glassStyle === 'fluted' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-75"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg,
              rgba(255,255,255,0.045) 0px,
              rgba(255,255,255,0) 1px,
              rgba(0,0,0,0) ${Math.max(2, ribWidthPx - 1)}px,
              rgba(0,0,0,0.36) ${ribWidthPx}px
            )`,
          }}
        />
      )}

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

  const [labTab, setLabTab] = useState<LabTab>('training');
  const [animClass, setAnimClass] = useState<string>('');
  const [sessionMode, setSessionMode] = useState<SessionMode>('normal');
  const [controlsOpen, setControlsOpen] = useState(true);
  const [previewExercisesOpen, setPreviewExercisesOpen] = useState(false);

  const [glassStyle] = useState<GlassStyleId>('antique');
  const [blurPx, setBlurPx] = useState<number>(2);
  const [dimPct, setDimPct] = useState<number>(81);
  const [refractionScale, setRefractionScale] = useState<number>(32);
  const [ribWidthPx, setRibWidthPx] = useState<number>(9);
  const [bgMarbleOpacity, setBgMarbleOpacity] = useState<number>(55);
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevelId>('base');

  const [previewTemplateIdx, setPreviewTemplateIdx] = useState<number | null>(null);
  const [marbleLayers, setMarbleLayers] = useState<{ stone: string; shimmer: string } | null>(null);

  useEffect(() => {
    const level = FITNESS_LEVELS.find((item) => item.id === fitnessLevel) ?? FITNESS_LEVELS[0];
    setMarbleLayers(
      generateCrispMarbleUrl(window.innerWidth, window.innerHeight, level.rgb, level.secondaryRgb),
    );
  }, [fitnessLevel]);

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

  const templateSlots = useMemo(
    () => activeTemplate?.slots ?? [],
    [activeTemplate],
  );

  const realisticMinutes = useMemo(
    () => estimateWorkoutMinutes(templateSlots, sessionMode),
    [templateSlots, sessionMode],
  );

  // Compute live SVG filter parameters per chosen glass mode
  const fluteFreqX = (1 / Math.max(4, ribWidthPx * 1.45)).toFixed(4);
  const currentPreset = GLASS_PRESETS.find((p) => p.id === glassStyle)!;

  return (
    <div className="relative min-h-dvh bg-[#040406] text-white overflow-x-hidden">
      {/* Native GPU-Composited SVG Backdrop Refraction Filter (0ms scroll lag!) */}
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        className="pointer-events-none fixed opacity-0"
      >
        <defs>
          <filter
            id="lab-active-glass"
            x="-12%"
            y="-12%"
            width="124%"
            height="124%"
            colorInterpolationFilters="sRGB"
          >
            {glassStyle === 'fluted' && (
              <>
                {/* Straight vertical cylindrical columns (high X freq, near-zero Y freq) */}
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
                {/* Anisotropic vertical caustic stretch (sharp horizontal X, vertical needle streak Y + user blur!) */}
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
                {/* Smooth wide curved crystal lens */}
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
                {/* Handmade wavy architectural cast glass */}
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
                {/* Fine frosted micro-crystal matte glass */}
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

      {/* IMPORTANT: Animation clears after finishing (no `both` fill-mode) so no `transform` ever breaks backdrop-filter! */}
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

      {/* Stationary Fixed Background Marble Layer (completely independent of scrolling!) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center"
      >
        {marbleLayers && (
          <img
            src={marbleLayers.stone}
            alt=""
            className="h-full w-full object-cover select-none"
            style={{ opacity: bgMarbleOpacity / 100 }}
          />
        )}
        {marbleLayers && (
          <img
            src={marbleLayers.shimmer}
            alt=""
            className="absolute inset-0 h-full w-full object-cover select-none"
          />
        )}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[1] h-[260px] bg-gradient-to-b from-[#040406]/75 via-[#040406]/40 to-transparent"
      />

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
            GLAS-LABOR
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
            {/* 4 Glass Material Switcher Pills */}
            <div className="space-y-1.5">
              <div className="rounded-full bg-black/60 p-1">
                {GLASS_PRESETS.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex h-7 items-center rounded-full bg-white px-4 text-[11px] font-semibold text-black"
                  >
                    {p.label}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-ink-secondary px-1">
                {currentPreset.desc}
              </p>
            </div>

            <div className="space-y-1.5 border-t border-white/[0.07] pt-2">
              <p className="px-1 text-[12px] font-medium text-white">Level-Akzent im Marmor</p>
              <div className="grid grid-cols-5 gap-1 rounded-full bg-black/50 p-1">
                {FITNESS_LEVELS.map((level) => (
                  <button
                    key={level.id}
                    type="button"
                    onClick={() => setFitnessLevel(level.id)}
                    aria-pressed={fitnessLevel === level.id}
                    className={`h-8 rounded-full text-[10px] font-semibold transition-colors ${
                      fitnessLevel === level.id ? 'bg-white text-black' : 'text-ink-secondary active:text-white'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="mr-1 inline-block h-2 w-2 rounded-full"
                      style={{
                        background: level.secondaryRgb
                          ? `linear-gradient(135deg, rgb(${level.rgb.join(',')}), rgb(${level.secondaryRgb.join(',')}))`
                          : `rgb(${level.rgb.join(',')})`,
                      }}
                    />
                    {level.label}
                  </button>
                ))}
              </div>
              <p className="px-1 text-[11px] text-ink-secondary">Die Metallfarbe liegt nur in wenigen Adern; der Stein bleibt rauchgrau.</p>
            </div>

            {/* Sliders: Blur, Card Dimming, Refraction, Rib Width / Marble Brightness */}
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
            </div>
          </div>
        )}
      </div>

      {/* Main Content (clears animClass onAnimationEnd so no transform persists!) */}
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
              </div>

              <ActivityRing
                completed={weekCount}
                target={Math.max(1, schedule.weekTarget)}
                size={60}
              />
            </header>

            <OpticalGlassCard
              className="rounded-[24px] p-4 space-y-3.5"
              glassStyle={glassStyle}
              blurPx={blurPx}
              dimPct={dimPct}
              ribWidthPx={ribWidthPx}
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

                      <div
                        className={`my-1 flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums ${
                          day.status === 'completed'
                            ? 'bg-accent-green/15 text-accent-green'
                            : day.isToday
                              ? 'border border-white/45 bg-white/[0.08] text-white'
                              : day.status === 'planned'
                                ? 'bg-white/[0.08] text-white/90'
                                : 'text-ink-secondary'
                        }`}
                      >
                        {day.dayOfMonth}
                      </div>
                      <span className={`min-h-[14px] text-[9px] font-semibold tabular-nums ${
                        day.status === 'completed'
                          ? 'text-accent-green'
                          : day.status === 'planned'
                            ? 'text-accent-blue'
                            : shortCode
                              ? 'text-ink-secondary'
                              : 'text-transparent'
                      }`}>
                        {shortCode ?? '·'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-white/[0.08] pt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-white">
                    {schedule.headline.replace('Heute fällig', 'Heute dran')}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                    {schedule.subline.replace(/\s*\([^)]*\)\.?$/, '')}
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
                className="rounded-[28px] p-4 space-y-4"
                glassStyle={glassStyle}
                blurPx={blurPx}
                dimPct={dimPct}
                ribWidthPx={ribWidthPx}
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
                  <p className="text-[14px] text-white/70">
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
                  {(previewExercisesOpen ? templateSlots : templateSlots.slice(0, 3)).map((slot, idx) => {
                    const ex = exercisesMap.get(slot.primaryExerciseId);
                    const { targetSets: setsCount } = resolveSlotForSessionMode(
                      slot,
                      sessionMode,
                    );

                    return (
                      <div
                        key={slot.slotId}
                        className="py-2.5 flex items-center justify-between gap-2 text-[13px]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-4 text-[12px] font-medium text-ink-secondary tabular-nums">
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

                {templateSlots.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setPreviewExercisesOpen((open) => !open)}
                    aria-expanded={previewExercisesOpen}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 text-[13px] font-medium text-white/85 active:bg-white/[0.1]"
                  >
                    {previewExercisesOpen
                      ? 'Weniger anzeigen'
                      : `Weitere ${templateSlots.length - 3} Übungen anzeigen`}
                    {previewExercisesOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}

                <div className="space-y-1.5">
                  <div>
                    <p className="text-[13px] font-semibold text-white/90">Trainingsmodus</p>
                    <p className="text-[11px] text-white/65">Passt Satzanzahl und Pausen an.</p>
                  </div>
                  <div className="grid grid-cols-3 rounded-full bg-black/60 p-1">
                  <button
                    type="button"
                    onClick={() => setSessionMode('normal')}
                    className={`h-8 rounded-full text-[12px] font-semibold transition-colors ${
                      sessionMode === 'normal'
                        ? 'bg-white/[0.12] text-white'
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
                        ? 'bg-white/[0.12] text-white'
                        : 'text-ink-secondary'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    Express
                  </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={cycleTemplateWithMotion}
                  className="w-full h-[54px] rounded-full border border-white/25 bg-gradient-to-b from-[#45474E] to-[#393B42] text-[16px] font-semibold text-white flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_5px_16px_rgba(0,0,0,0.32)] active:scale-[0.98] transition-transform"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Training starten
                </button>
              </OpticalGlassCard>
            )}

            <OpticalGlassCard
              className="rounded-[24px] p-4 space-y-2.5"
              glassStyle={glassStyle}
              blurPx={blurPx}
              dimPct={dimPct}
              ribWidthPx={ribWidthPx}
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
              className="rounded-[26px] p-5 space-y-3"
              glassStyle={glassStyle}
              blurPx={blurPx}
              dimPct={dimPct}
              ribWidthPx={ribWidthPx}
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
              className="rounded-[26px] p-5 space-y-3"
              glassStyle={glassStyle}
              blurPx={blurPx}
              dimPct={dimPct}
              ribWidthPx={ribWidthPx}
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
