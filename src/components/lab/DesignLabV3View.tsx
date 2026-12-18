import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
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

/**
 * Shared Fixed SVG Marble Artwork (0 crisscross lines!):
 * One bold, natural diagonal mineral master vein sweeping from bottom-left to top-right
 * in cool platinum/silver-grey with a subtle champagne-sand shimmer segment,
 * plus ultra-faint parallel geological wisps.
 */
const MarbleStoneArtwork: React.FC<{ intensity: number }> = ({ intensity }) => (
  <svg
    viewBox="0 0 430 932"
    preserveAspectRatio="xMidYMid slice"
    className="h-full w-full select-none pointer-events-none"
    style={{ opacity: intensity }}
  >
    <defs>
      {/* Subtle organic mineral roughness for the master vein */}
      <filter id="lab-mineral-edge" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.018 0.024"
          numOctaves="4"
          seed="11"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="26"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>

      {/* Platinum -> subtle Champagne -> Platinum gradient along the main vein */}
      <linearGradient id="lab-vein-main" x1="8%" y1="88%" x2="94%" y2="12%">
        <stop offset="0%" stopColor="#8E939E" stopOpacity="0.18" />
        <stop offset="26%" stopColor="#D6DAE2" stopOpacity="0.62" />
        <stop offset="48%" stopColor="#D8C39E" stopOpacity="0.52" />
        <stop offset="72%" stopColor="#CFD4DC" stopOpacity="0.58" />
        <stop offset="100%" stopColor="#7C828D" stopOpacity="0.15" />
      </linearGradient>

      {/* Soft ambient mineral halo around the main vein */}
      <linearGradient id="lab-vein-halo" x1="5%" y1="90%" x2="95%" y2="10%">
        <stop offset="0%" stopColor="#6E737D" stopOpacity="0.05" />
        <stop offset="45%" stopColor="#C7B28E" stopOpacity="0.16" />
        <stop offset="75%" stopColor="#9DA3AE" stopOpacity="0.14" />
        <stop offset="100%" stopColor="#5C6069" stopOpacity="0.04" />
      </linearGradient>
    </defs>

    {/* Deep obsidian stone base */}
    <rect width="430" height="932" fill="#040406" />

    {/* Very soft cool top-right ambient studio wash (no blobs, no glare) */}
    <radialGradient id="lab-ambient-top" cx="78%" cy="10%" r="65%">
      <stop offset="0%" stopColor="#1A1D24" stopOpacity="0.55" />
      <stop offset="100%" stopColor="#040406" stopOpacity="0" />
    </radialGradient>
    <rect width="430" height="932" fill="url(#lab-ambient-top)" />

    <g filter="url(#lab-mineral-edge)">
      {/* Broad soft mineral halo behind the main diagonal vein */}
      <path
        d="M -35 760 C 65 655, 130 560, 218 452 C 295 358, 360 250, 465 135"
        fill="none"
        stroke="url(#lab-vein-halo)"
        strokeWidth="44"
        strokeLinecap="round"
        style={{ filter: 'blur(10px)' }}
      />

      {/* Secondary soft quartz bed right along the master vein */}
      <path
        d="M -30 756 C 72 650, 135 556, 222 448 C 300 352, 362 246, 462 132"
        fill="none"
        stroke="url(#lab-vein-main)"
        strokeWidth="13"
        strokeLinecap="round"
        opacity="0.42"
        style={{ filter: 'blur(2.5px)' }}
      />

      {/* Crisp primary diagonal platinum/champagne mineral core */}
      <path
        d="M -28 754 C 74 648, 136 553, 224 446 C 302 350, 364 244, 460 130"
        fill="none"
        stroke="url(#lab-vein-main)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />

      {/* Fine parallel branching mineral filament (flows WITH the main vein, never crosses!) */}
      <path
        d="M 110 582 C 165 528, 210 482, 276 410 C 325 356, 372 285, 442 198"
        fill="none"
        stroke="#DCDEE4"
        strokeOpacity="0.34"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M -18 712 C 48 640, 102 586, 168 502"
        fill="none"
        stroke="#D7C39F"
        strokeOpacity="0.28"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Ultra-subtle distant parallel wisp near top-left (barely visible depth) */}
      <path
        d="M -20 310 C 60 238, 128 175, 225 78"
        fill="none"
        stroke="#9EA4B0"
        strokeOpacity="0.13"
        strokeWidth="2.2"
        strokeLinecap="round"
        style={{ filter: 'blur(1.2px)' }}
      />

      {/* Ultra-subtle distant parallel wisp near bottom-right */}
      <path
        d="M 190 890 C 275 802, 345 726, 455 612"
        fill="none"
        stroke="#C9B592"
        strokeOpacity="0.12"
        strokeWidth="2"
        strokeLinecap="round"
        style={{ filter: 'blur(1.5px)' }}
      />
    </g>
  </svg>
);

/**
 * Optical Fluted Glass Card (100% iOS 16 Pro Safari/WebKit compatible):
 * Renders a viewport-aligned refracted layer inside each card that passes the stationary
 * diagonal marble vein through a real vertical fluted-rib refraction + dark smoked glass tint.
 * ZERO shiny top glare!
 */
const FlutedGlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  refractionPx: number;
  marbleOpacity: number;
}> = ({ children, className = '', refractionPx, marbleOpacity }) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const innerBgRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let rafId = 0;

    const syncViewportOffset = () => {
      const card = cardRef.current;
      const bg = innerBgRef.current;
      if (!card || !bg) return;
      const rect = card.getBoundingClientRect();
      bg.style.width = `${window.innerWidth}px`;
      bg.style.height = `${window.innerHeight}px`;
      bg.style.transform = `translate3d(${-rect.left}px, ${-rect.top}px, 0)`;
    };

    const onScrollOrResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncViewportOffset);
    };

    syncViewportOffset();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, []);

  return (
    <div
      ref={cardRef}
      className={`relative overflow-hidden border border-white/[0.06] bg-[#0B0B0E]/75 shadow-[0_18px_42px_rgba(0,0,0,0.55)] ${className}`}
    >
      {/* True Optical Fluted Refraction of the Stationary Background Marble */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          ref={innerBgRef}
          className="absolute top-0 left-0 will-change-transform"
          style={{
            filter:
              refractionPx > 0
                ? 'url(#lab-fluted-refraction) blur(2.2px)'
                : 'blur(3px)',
          }}
        >
          <MarbleStoneArtwork intensity={Math.min(1, marbleOpacity * 1.18)} />
        </div>

        {/* Smoked dark glass tint for 10/10 Apple typography legibility */}
        <div className="absolute inset-0 bg-[#0A0A0D]/68" />

        {/* Subtle vertical architectural fluted glass micro-grooves (no top glare!) */}
        <div
          className="absolute inset-0 opacity-[0.22]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(255,255,255,0.09) 0px, rgba(255,255,255,0.02) 3px, rgba(0,0,0,0.28) 7px, rgba(255,255,255,0.05) 11px)',
          }}
        />
      </div>

      {/* Crisp Foreground Content */}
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
  const [motionDirection, setMotionDirection] = useState<'right' | 'left'>('right');
  const [motionKey, setMotionKey] = useState(0);
  const [sessionMode, setSessionMode] = useState<SessionMode>('normal');
  const [controlsOpen, setControlsOpen] = useState(false);
  const [refractionScale, setRefractionScale] = useState<number>(16);
  const [marbleOpacity, setMarbleOpacity] = useState<number>(0.58);
  const [previewTemplateIdx, setPreviewTemplateIdx] = useState<number | null>(null);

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

  // Build horizontal periodic vertical-rib displacement map data URI for true fluted refraction
  const flutedMapDataUri = useMemo(() => {
    // 12px vertical rib cycle: smooth optical cylinder normal map in Red channel
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12">
      <defs>
        <linearGradient id="rib" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="rgb(28,128,128)"/>
          <stop offset="50%" stop-color="rgb(228,128,128)"/>
          <stop offset="100%" stop-color="rgb(28,128,128)"/>
        </linearGradient>
      </defs>
      <rect width="12" height="12" fill="url(#rib)"/>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, []);

  const switchLabTab = (next: LabTab) => {
    if (next === labTab) return;
    const order: LabTab[] = ['training', 'progress', 'plan'];
    setMotionDirection(
      order.indexOf(next) > order.indexOf(labTab) ? 'right' : 'left',
    );
    setLabTab(next);
    setMotionKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const cycleTemplateWithMotion = () => {
    if (sortedTemplates.length === 0) return;
    const curIdx = sortedTemplates.findIndex((t) => t.id === activeTemplate?.id);
    const nextIdx = (curIdx + 1) % sortedTemplates.length;
    setMotionDirection('right');
    setPreviewTemplateIdx(nextIdx);
    setMotionKey((k) => k + 1);
  };

  // Realistic 8-12 min/exercise estimation preview (excluding Reverse Butterfly!)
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

  return (
    <div className="relative min-h-dvh text-white overflow-x-hidden">
      {/* Hidden SVG Filter Definition for True Vertical Fluted Glass Refraction */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed h-0 w-0 opacity-0"
      >
        <defs>
          <filter
            id="lab-fluted-refraction"
            x="-5%"
            y="-5%"
            width="110%"
            height="110%"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={flutedMapDataUri}
              x="0"
              y="0"
              width="12"
              height="12"
              result="ribTile"
            />
            <feTile in="ribTile" result="ribPattern" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="ribPattern"
              scale={refractionScale}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      {/* Kinetic Directional Stretch + Motion-Smear Keyframes (isolated to Lab) */}
      <style>{`
        @keyframes labKineticInRight {
          0% {
            opacity: 0;
            transform: translate3d(26px, 0, 0) scaleX(1.045) scaleY(0.988) skewX(-1.4deg);
            filter: blur(5px);
          }
          55% {
            opacity: 1;
            transform: translate3d(-2px, 0, 0) scaleX(0.996) scaleY(1.002) skewX(0.2deg);
            filter: blur(0px);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scaleX(1) scaleY(1) skewX(0deg);
            filter: blur(0px);
          }
        }
        @keyframes labKineticInLeft {
          0% {
            opacity: 0;
            transform: translate3d(-26px, 0, 0) scaleX(1.045) scaleY(0.988) skewX(1.4deg);
            filter: blur(5px);
          }
          55% {
            opacity: 1;
            transform: translate3d(2px, 0, 0) scaleX(0.996) scaleY(1.002) skewX(-0.2deg);
            filter: blur(0px);
          }
          100% {
            opacity: 1;
            transform: translate3d(0, 0, 0) scaleX(1) scaleY(1) skewX(0deg);
            filter: blur(0px);
          }
        }
        .lab-kinetic-right {
          animation: labKineticInRight 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
          transform-origin: left center;
        }
        .lab-kinetic-left {
          animation: labKineticInLeft 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
          transform-origin: right center;
        }
      `}</style>

      {/* Fixed Stationary Background Marble (never scrolls, so fluted glass refracts it live while scrolling!) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none"
      >
        <MarbleStoneArtwork intensity={marbleOpacity} />
      </div>

      {/* Discreet Lab Control Pill Bar at Top */}
      <div className="relative z-20 mx-auto max-w-md px-4 pt-safe">
        <div className="mt-1 flex items-center justify-between gap-2 rounded-full border border-white/[0.08] bg-black/65 backdrop-blur-md px-2.5 py-1.5">
          <button
            type="button"
            onClick={onExitLab}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.09] px-3 py-1 text-[12px] font-medium text-white active:bg-white/[0.16]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Haupt-App
          </button>

          <span className="text-[11px] font-semibold tracking-wide text-ink-secondary">
            V3 DESIGN-TEST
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

        {/* Live Optical Tuning Drawer for testing on iPhone */}
        {controlsOpen && (
          <div className="mt-2 rounded-2xl border border-white/[0.08] bg-[#111115]/90 backdrop-blur-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-ink-secondary">
                Riffelglas-Brechung
              </span>
              <input
                type="range"
                min={0}
                max={34}
                step={2}
                value={refractionScale}
                onChange={(e) => setRefractionScale(Number(e.target.value))}
                className="w-36 accent-white"
              />
              <span className="w-8 text-right text-[11px] font-semibold tabular-nums">
                {refractionScale}px
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-ink-secondary">
                Marmor-Intensität
              </span>
              <input
                type="range"
                min={25}
                max={100}
                step={5}
                value={Math.round(marbleOpacity * 100)}
                onChange={(e) => setMarbleOpacity(Number(e.target.value) / 100)}
                className="w-36 accent-white"
              />
              <span className="w-8 text-right text-[11px] font-semibold tabular-nums">
                {Math.round(marbleOpacity * 100)}%
              </span>
            </div>
            <p className="text-[11px] text-ink-tertiary">
              Scrolle hoch & runter, um die Lichtbrechung der Marmorader im Riffelglas live zu testen, oder tippe unten auf die Tabs für den Kinetic-Stretch-Übergang.
            </p>
          </div>
        )}
      </div>

      {/* Main Content with Kinetic Directional Stretch Transition */}
      <main
        key={motionKey}
        className={`relative z-10 mx-auto max-w-md px-4 pt-3 pb-32 space-y-4 ${
          motionDirection === 'right' ? 'lab-kinetic-right' : 'lab-kinetic-left'
        }`}
      >
        {labTab === 'training' && (
          <>
            {/* Exact Simple Apple Header (keeping our clean original ActivityRing!) */}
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

            {/* Card 1: 7-Day Strip on Optical Fluted Glass (no top glare!) */}
            <FlutedGlassCard
              className="rounded-[24px] p-4 space-y-3.5"
              refractionPx={refractionScale}
              marbleOpacity={marbleOpacity}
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

              <div className="border-t border-white/[0.07] pt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-white">
                    {schedule.headline}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                    {schedule.subline}
                  </p>
                </div>

                <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
                  Woche planen
                </span>
              </div>
            </FlutedGlassCard>

            {/* Card 2: Hero Workout Card on Optical Fluted Glass */}
            {activeTemplate && (
              <FlutedGlassCard
                className="rounded-[28px] p-4 space-y-4"
                refractionPx={refractionScale}
                marbleOpacity={marbleOpacity}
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
                    className="flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white active:bg-white/[0.15]"
                  >
                    Wechseln
                    <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
                  </button>
                </div>

                <div className="divide-y divide-white/[0.07]">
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

                {/* Segmented Mode Control */}
                <div className="grid grid-cols-3 rounded-full bg-black/50 p-1">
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

                {/* Clean Apple White CTA */}
                <button
                  type="button"
                  onClick={cycleTemplateWithMotion}
                  className="w-full h-[54px] rounded-full bg-white text-[16px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Training starten
                </button>
              </FlutedGlassCard>
            )}

            {/* Card 3: Körper-Check-In (extra scroll height so you can feel the marble refraction gliding behind the glass!) */}
            <FlutedGlassCard
              className="rounded-[24px] p-4 space-y-2.5"
              refractionPx={refractionScale}
              marbleOpacity={marbleOpacity}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-ink-secondary" />
                  <h3 className="text-[16px] font-semibold text-white">
                    Körper-Check-In
                  </h3>
                </div>
                <span className="text-[12px] text-ink-secondary tabular-nums">
                  7-Tage-Ø{' '}
                  {formatWeight(weightSummary.current7dAvg ?? 80)} kg
                </span>
              </div>

              <div className="divide-y divide-white/[0.07]">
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
            </FlutedGlassCard>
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
            <FlutedGlassCard
              className="rounded-[26px] p-5 space-y-3"
              refractionPx={refractionScale}
              marbleOpacity={marbleOpacity}
            >
              <p className="text-[15px] font-semibold text-white">
                Übergangs-Test (Directional Stretch)
              </p>
              <p className="text-[13px] leading-relaxed text-ink-secondary">
                Wechsle unten zwischen den Tabs oder tippe auf „Training“ auf „Wechseln“, um die gerichtete Feder-Bewegung und die Lichtbrechung der Marmorader zu spüren.
              </p>
            </FlutedGlassCard>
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
            <FlutedGlassCard
              className="rounded-[26px] p-5 space-y-3"
              refractionPx={refractionScale}
              marbleOpacity={marbleOpacity}
            >
              <p className="text-[15px] font-semibold text-white">
                Deine laufende Haupt-App ist unverändert
              </p>
              <p className="text-[13px] leading-relaxed text-ink-secondary">
                Tippe oben links auf „Haupt-App“, um jederzeit sofort zurück in deine normale Trainings-App zu wechseln.
              </p>
            </FlutedGlassCard>
          </div>
        )}
      </main>

      {/* Matching Frosted Tab Bar for testing tab transitions inside the Lab */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/[0.07] bg-[#08080A]/80 backdrop-blur-xl pb-safe">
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
