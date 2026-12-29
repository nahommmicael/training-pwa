import { usePro, PRO_DEBUG_ENABLED } from '../../engine/storekit/ProProvider';
import { ProBadge } from '../ui/OMUSProPaywall';
import { useTabValue } from '../../engine/navigation';
import { useWeightData } from '../WeightProvider';
import { saveBodyMetric } from '../../db/saveBodyMetric';
import { calculateE1Rm } from '../../engine/progression';
import { HealthFusionCard } from './HealthFusionCard';
import { TrainingReviewCard } from './TrainingReviewCard';
import type { PreviewHealthMode } from '../../config/previewFlags';
import { ShareCardSheet } from '../ui/ShareCardSheet';
import { loadStoneTheme } from '../ui/StoneAppBackground';
import {
  countFollowUpWorkouts,
  dismissTierHighlightRecord,
  parseTierHighlight,
  tierHighlightStorageKey,
  visibleTierHighlight,
  TIER_HIGHLIGHT_TTL_MS,
  type StoredTierHighlight,
} from '../../engine/tierHighlight';
import { persistAppPreference } from '../../db/sqliteStorage';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Activity,
  Award,
  ChevronDown,
  ChevronRight,
  Check,
  Eye,
  EyeOff,
  Info,
  Minus,
  Plus,
  SlidersHorizontal,
  Share2,
  TrendingUp,
  X,
} from 'lucide-react';
import { MuscleAtlas, dayText } from '../../../shared/atlas/MuscleAtlas';
import { AtlasContext, type AtlasOptions } from '../../../shared/atlas/ui';
import type { Period } from '../../../shared/atlas/data';
import { db } from '../../db/database';
import {
  appendExerciseSlotToTemplate,
  recommendTemplateForExercise,
} from '../../db/planSync';
import { markLocalStateDirty } from '../../cloud/syncEngine';
import { hapticNotification, hapticSelection } from '../../engine/nativeBridge';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { getCardioMachineName } from '../../engine/cardio';
import { computeWeeklySchedule } from '../../engine/schedule';
import {
  calculateMuscleGroupLevels,
  calculateSinceDayOneGains,
  calculateWeeklyStreak,
  getStrengthTierFact,
  getStrengthTierMaterial,
  getStrengthTierMeta,
} from '../../engine/standards';
import { haptics } from '../../engine/haptics';
import { getLatestUserBodyweightKg } from '../../engine/workoutActions';
import {
  CIRCUMFERENCE_META,
  CIRCUMFERENCE_ORDER,
  type AppSettings,
  type BodyMetric,
  type CircumferenceKey,
  type Exercise,
  type TrainingPlan,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import {
  bestWorkingSet,
  dashboardData,
  measurements,
  weeklyInsightsList,
  formatTonnage,
  localDay,
  dateLabel,
  dayNumber,
  muscleReadiness,
  symmetry,
} from './dashboardData';
import {
  getMeasureLabel,
  localizeExerciseByName,
  localizeExerciseName,
  localizeTemplateText,
  localizeTierLabel,
  useI18n,
} from '../../i18n';
import './dashboard.css';

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <ModalSheet open title={title} onClose={onClose}>
      <div className="progress-modern detail">{children}</div>
    </ModalSheet>
  );
}

type Options = AtlasOptions & {
  period?: Period;
  hidden?: boolean;
};

export function preferences(key: string): Options {
  try {
    const o = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      flat: o.flat === true,
      ...(typeof o.female === 'boolean' ? { female: o.female } : {}),
      hidden: o.hidden === true,
      period: [7, 28, 90, 'all'].includes(o.period) ? o.period : 28,
    };
  } catch {
    return {};
  }
}

type Props = {
  settings: AppSettings;
  logs: WorkoutLog[];
  metrics: BodyMetric[];
  exercises: Map<string, Exercise>;
  templates: WorkoutTemplate[];
  showStrength: (id: string) => void;
  showHistory: () => void;
  forcedFemale?: boolean;
  previewReadOnly?: boolean;
  recompInsight?: { title: string; detail: string };
  female?: boolean;
  bodyForm?: 'male' | 'female' | 'neutral';
  forcedPrestigeTier?: number | null;
  prestigeWaveTrigger?: number;
  forcedAtlasMode?: 'volume' | 'recovery';
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
  healthPreviewMode?: PreviewHealthMode;
  healthLogs?: WorkoutLog[];
  healthMetrics?: BodyMetric[];
  activePlan?: TrainingPlan | null;
  atlasPaused?: boolean;
  onOpenPlanVolume?: () => void;
  onOpenPlan?: () => void;
  onOpenBlockInPlan?: () => void;
  onChooseLowSleep?: () => void;
};

const periods = [7, 28, 90, 'all'] as const;

type BodyPoint = { day: number; date: string; value: number; trend?: number };

function MarqueeText({ text }: { text: string }) {
  const outerRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const delta = Math.ceil(inner.scrollWidth - outer.clientWidth);
      setOverflow(delta > 2 ? delta + 10 : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(measure);
    obs.observe(outer);
    obs.observe(inner);
    return () => obs.disconnect();
  }, [text]);

  const duration = Math.max(6.5, Math.min(12.5, 4.5 + overflow / 22));
  const style =
    overflow > 0
      ? ({
          '--marquee-shift': `-${overflow}px`,
          '--marquee-duration': `${duration.toFixed(1)}s`,
        } as CSSProperties)
      : undefined;

  return (
    <span
      ref={outerRef}
      className={`marquee-box${overflow > 0 ? ' is-overflowing' : ''}`}
      style={style}
    >
      <span ref={innerRef} className="marquee-track">
        {text}
      </span>
    </span>
  );
}

function Sparkline({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 4) return null;
  const step = Math.max(1, Math.floor(points.length / 18));
  const pts = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const vals = pts.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const range = Math.max(0.4, hi - lo);
  const poly = pts
    .map((p, i) => {
      const x = (i / (pts.length - 1)) * 100;
      const y = 24 - ((p.value - lo) / range) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg className="body-spark" viewBox="0 0 100 28" aria-hidden="true">
      <polyline
        points={poly}
        fill="none"
        stroke="var(--action)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BodyPlot({ points, unit }: { points: BodyPoint[]; unit: 'kg' | 'lbs' | 'cm' }) {
  const { numberText, language } = useI18n();
  const fmt = (n: number) => numberText(n, 1, 1);
  const showRawDots = points[0].trend !== undefined && points.length <= 35;
  const allVals = showRawDots
    ? points.flatMap((p) => [p.value, p.trend!])
    : points.map((p) => p.trend ?? p.value);
  const low = Math.min(...allVals);
  const high = Math.max(...allVals);
  const pad = unit === 'kg' ? 0.3 : 0.4;
  const min = Math.floor((low - pad) * 2) / 2;
  const max = Math.ceil((high + pad) * 2) / 2;
  const spanY = Math.max(0.5, max - min);
  const ticks = [max, Math.round(((max + min) / 2) * 10) / 10, min];
  const topY = 14;
  const botY = 104;
  const leftX = 40;
  const rightX = 328;
  const y = (n: number) => topY + ((botY - topY) * (max - n)) / spanY;
  const spanX = Math.max(1, points.at(-1)!.day - points[0].day);
  const x = (day: number) => leftX + ((rightX - leftX) * (day - points[0].day)) / spanX;
  const line = points
    .map((p) => `${x(p.day).toFixed(1)},${y(p.trend ?? p.value).toFixed(1)}`)
    .join(' ');
  const midIdx = Math.floor((points.length - 1) / 2);
  const gradId = `main-body-grad-${unit}`;
  const last = points.at(-1)!;
  return (
    <svg className="progress-plot" viewBox="0 0 340 128" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--action)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="var(--action)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((n) => (
        <g key={n}>
          <text x={leftX - 7} y={y(n) + 3.5} textAnchor="end">
            {fmt(n)}
          </text>
          <path
            d={`M${leftX} ${y(n).toFixed(1)}H${rightX}`}
            stroke="var(--line)"
            strokeWidth="0.75"
            strokeDasharray="2 3"
            opacity="0.65"
          />
        </g>
      ))}
      <polygon points={`${leftX},${botY} ${line} ${rightX},${botY}`} fill={`url(#${gradId})`} />
      {showRawDots &&
        points.map((p) => (
          <circle
            key={'raw-' + p.day}
            cx={x(p.day)}
            cy={y(p.value)}
            r="1.4"
            fill="var(--secondary)"
            opacity="0.38"
          />
        ))}
      <polyline
        points={line}
        fill="none"
        stroke="var(--action)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.length <= 14 &&
        points.slice(0, -1).map((p) => (
          <circle
            key={p.day}
            cx={x(p.day)}
            cy={y(p.trend ?? p.value)}
            r="2.2"
            fill="#151517"
            stroke="var(--action)"
            strokeWidth="1.5"
          />
        ))}
      <circle
        cx={x(last.day)}
        cy={y(last.trend ?? last.value)}
        r="6.5"
        fill="var(--action)"
        opacity="0.18"
      />
      <circle
        cx={x(last.day)}
        cy={y(last.trend ?? last.value)}
        r="3.2"
        fill="#151517"
        stroke="var(--action)"
        strokeWidth="1.8"
      />
      <text x={leftX} y="122" textAnchor="start">
        {dateLabel(points[0].day)}
      </text>
      {points.length > 2 && (
        <text x={x(points[midIdx].day)} y="122" textAnchor="middle">
          {dateLabel(points[midIdx].day, language)}
        </text>
      )}
      <text x={rightX} y="122" textAnchor="end">
        {dateLabel(last.day, language)}
      </text>
    </svg>
  );
}

const CIRCUMFERENCE_TIPS_EN: Record<CircumferenceKey, string> = {
  waist: 'Relaxed at navel height',
  hip: 'Widest point around glutes',
  chest: 'Relaxed at mid-chest level',
  arm: 'Mid upper arm (same side)',
  thigh: 'Mid thigh (same side)',
  shoulder: 'Around widest shoulder point',
};

function readTierHighlight(profile: string | number): StoredTierHighlight | null {
  try {
    const raw = localStorage.getItem(tierHighlightStorageKey(profile));
    if (!raw) return null;
    return parseTierHighlight(JSON.parse(raw));
  } catch {
    return null;
  }
}

export default function Dashboard({
  settings,
  logs,
  metrics,
  exercises,
  templates,
  showStrength,
  showHistory,
  forcedFemale,
  previewReadOnly = false,
  recompInsight,
  female,
  bodyForm,
  forcedPrestigeTier = null,
  prestigeWaveTrigger = 0,
  forcedAtlasMode,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
  healthPreviewMode, healthLogs, healthMetrics, activePlan, onOpenPlan, onOpenBlockInPlan, onChooseLowSleep, atlasPaused, onOpenPlanVolume,
}: Props) {
  const { m, language, locale, massUnit, weightText: formatWeight, numberText, displayWeight } = useI18n();
  const isEn = language === 'en';
  const fmt = (n: number) => numberText(n, 1, 1);
  const periodLabel = (n: Period) =>
    n === 'all' ? (isEn ? 'All' : 'Alle') : isEn ? `${n} days` : `${n} Tage`;
  const profile = settings.activeProfileId ?? 'local';
  const key = 'progress-options:' + profile;
  const [options, setOptions] = useState(() => preferences(key));
  const period = options.period ?? 28;
  const update = useCallback(
    (patch: Options) => {
      setOptions((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* Session only */
        }
        return next;
      });
    },
    [key],
  );
  const [sheet, open] = useState<'period' | 'weeks' | 'body' | 'measures' | 'symmetry' | null>(null);
  const [bodyTab, setBodyTab] = useState<'weight' | CircumferenceKey>('weight');
  const [padMeasure, setPadMeasure] = useState<'weight' | CircumferenceKey | null>(null);
  const close = () => open(null);
  const [more, expand] = useTabValue<boolean>('more', false);
  const [today, setToday] = useState(() => localDay(Date.now()));
  const isDemo = previewReadOnly || forcedFemale !== undefined;
  const activeMeasures: CircumferenceKey[] =
    settings.trackedMeasures && settings.trackedMeasures.length > 0
      ? settings.trackedMeasures
      : isDemo
        ? forcedFemale
          ? ['waist', 'hip', 'thigh']
          : ['waist', 'chest', 'arm']
        : ['waist'];
  useEffect(() => {
    const refresh = () => setToday(localDay(Date.now()));
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const [atlasList, setAtlasList] = useTabValue<boolean>('atlasList', false);
  const pro = usePro();
  const [requestedAtlasMode, setAtlasMode] = useTabValue<'volume' | 'recovery'>('atlasMode', forcedAtlasMode ?? 'volume');
  useEffect(() => {
    if (forcedAtlasMode) setAtlasMode(forcedAtlasMode);
  }, [forcedAtlasMode]);
  const canViewRecovery = pro.isPro || (PRO_DEBUG_ENABLED && pro.override === 'auto' && forcedAtlasMode === 'recovery');
  const atlasMode = canViewRecovery ? requestedAtlasMode : 'volume';
  const isFemale = forcedFemale ?? female ?? options.female ?? false;
  const atlasContextValue = useMemo(
    () => ({
      flat: options.flat,
      female: isFemale,
      updateProgress: update,
      Sheet,
    }),
    [options.flat, isFemale, update],
  );
  const userBw = useMemo(
    () => getLatestUserBodyweightKg(metrics, bodyForm ?? isFemale),
    [metrics, isFemale, bodyForm],
  );
  const strengthLevels = useMemo(() => calculateMuscleGroupLevels(logs, [...exercises.values()], userBw, isFemale, bodyForm), [logs, exercises, userBw, isFemale, bodyForm]);
  const computedPrestigeTier = strengthLevels.ratedGroupsCount === 0 ? 0 : strengthLevels.overallTier.index;
  const [tierHighlight, setTierHighlight] = useState<StoredTierHighlight | null>(() =>
    readTierHighlight(profile),
  );

  useEffect(() => {
    setTierHighlight(readTierHighlight(profile));
    const onHighlight = (e: Event) => {
      const detail = (e as CustomEvent<{ profile?: string; tier?: number; at?: number; source?: string }>).detail;
      if (!detail || (detail.profile != null && String(detail.profile) !== String(profile))) return;
      setTierHighlight(parseTierHighlight(detail) ?? readTierHighlight(profile));
    };
    window.addEventListener('atlas-tier-highlight', onHighlight);
    return () => window.removeEventListener('atlas-tier-highlight', onHighlight);
  }, [profile]);

  useEffect(() => {
    if (!tierHighlight || tierHighlight.dismissedAt !== undefined || isDemo || forcedPrestigeTier != null) return;
    const remaining = TIER_HIGHLIGHT_TTL_MS - (Date.now() - tierHighlight.at);
    const storageKey = tierHighlightStorageKey(profile);
    if (remaining <= 0) {
      setTierHighlight(null);
      try {
        localStorage.removeItem(storageKey);
        void persistAppPreference(storageKey, null);
      } catch {
        /* ignore */
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setTierHighlight(null);
      try {
        localStorage.removeItem(storageKey);
        void persistAppPreference(storageKey, null);
      } catch {
        /* ignore */
      }
    }, Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [tierHighlight, profile, isDemo, forcedPrestigeTier]);

  const followUpWorkouts = useMemo(
    () => (tierHighlight ? countFollowUpWorkouts(logs, tierHighlight.at) : 0),
    [logs, tierHighlight],
  );

  // Preview data can never publish or display a real achievement.
  const realTierView = !isDemo && forcedPrestigeTier == null;
  useEffect(() => {
    if (!realTierView || !tierHighlight) return;
    // Keep dismissed records persisted so they never reappear on restart;
    // only clear mismatched/downgraded records.
    if (tierHighlight.dismissedAt !== undefined) return;
    if (
      visibleTierHighlight(tierHighlight, computedPrestigeTier, false, {
        now: Date.now(),
        followUpWorkouts,
      })
    ) {
      return;
    }
    const dismissed = dismissTierHighlightRecord(tierHighlight);
    setTierHighlight(dismissed);
    const storageKey = tierHighlightStorageKey(profile);
    try {
      const serialized = JSON.stringify(dismissed);
      localStorage.setItem(storageKey, serialized);
      void persistAppPreference(storageKey, serialized);
    } catch {
      /* ignore */
    }
  }, [realTierView, tierHighlight, computedPrestigeTier, followUpWorkouts, profile]);

  const dismissTierHighlight = () => {
    hapticSelection();
    if (!tierHighlight) return;
    const dismissed = dismissTierHighlightRecord(tierHighlight);
    setTierHighlight(dismissed);
    const storageKey = tierHighlightStorageKey(profile);
    try {
      const serialized = JSON.stringify(dismissed);
      localStorage.setItem(storageKey, serialized);
      void persistAppPreference(storageKey, serialized);
    } catch {
      /* ignore */
    }
  };

  const effectivePrestigeTier =
    forcedPrestigeTier != null ? forcedPrestigeTier : computedPrestigeTier;
  const effectivePrestigeWaveKey = prestigeWaveTrigger ?? 0;
  const {
    record,
    recent,
    summary,
    previous,
    cardioSummary,
    liftDetails,
    weeks,
    totalSessions,
    days,
    trainingDays,
  } = useMemo(
    () => dashboardData(logs, exercises, today, period, language, massUnit, userBw),
    [logs, exercises, today, period, language, massUnit, userBw],
  );
  // Symmetrie & Erholung immer auf einem 28-Tage-Fenster berechnen.
  const summary28 = useMemo(
    () => (period === 28 ? summary : dashboardData(logs, exercises, today, 28, language).summary),
    [period, summary, logs, exercises, today, language],
  );
  const bodySymmetry = useMemo(() => symmetry(summary28), [summary28]);
  const readiness = useMemo(
    () =>
      muscleReadiness(
        logs,
        exercises,
        Date.now(),
        bodyForm ?? (forcedFemale === true ? 'female' : forcedFemale === false ? 'male' : undefined),
      ),
    [logs, exercises, bodyForm, forcedFemale],
  );
  const weights = useWeightData(metrics, isDemo);
  const { weight, byMeasure } = useMemo(
    () => measurements(metrics, today, period, weights.chart),
    [metrics, today, period, weights.chart],
  );
  const goal = useMemo(
    () => computeWeeklySchedule({ ...settings, templates, logs }).weekTarget,
    [settings, templates, logs, today],
  );
  const streakTarget = Math.max(1, Math.min(3, goal > 0 ? goal : 3));
  const streak = useMemo(
    () => calculateWeeklyStreak(logs, Date.now(), streakTarget).streakWeeks,
    [logs, today, streakTarget],
  );

  const completedThisWeek = weeks[0]?.count ?? 0;
  const weekSets = weeks[0]?.sets ?? 0;
  const goalReached = goal > 0 && completedThisWeek >= goal;
  const [shareOpen, setShareOpen] = useState(false);
  const openShare = () => pro.isPro ? setShareOpen(true) : pro.openPaywall('share');
  useEffect(() => { if (!pro.isPro) setShareOpen(false); }, [pro.isPro]);
  const [factStep, setFactStep] = useState(0);
  const insights = useMemo(
    () =>
      weeklyInsightsList({
        recent,
        summary,
        goal,
        completedThisWeek,
        weekSets,
        period,
        totalSessions,
        today,
        lang: language,
        massUnit,
      }),
    [recent, summary, goal, completedThisWeek, weekSets, period, totalSessions, today, language, massUnit],
  );
  const insight = insights[factStep % insights.length];
  const showTierHighlight =
    tierHighlight &&
    visibleTierHighlight(tierHighlight, computedPrestigeTier, !realTierView, {
      now: Date.now(),
      followUpWorkouts,
    });

  const weightPoints: BodyPoint[] = useMemo(
    () =>
      weight.points.map((p) => ({
        day: dayNumber(p.date),
        date: p.date,
        value: p.rawKg,
        trend: p.avg7dKg,
      })),
    [weight.points],
  );
  const measurePoints = useMemo(() => {
    const out = {} as Record<CircumferenceKey, BodyPoint[]>;
    for (const key of CIRCUMFERENCE_ORDER) {
      out[key] = (byMeasure[key] ?? []).map((p) => ({
        day: dayNumber(p.date),
        date: p.date,
        value: p.value,
      }));
    }
    return out;
  }, [byMeasure]);

  const weightDelta = weight.weeklyDeltaKg;
  const latestMetricDay = Math.max(
    weightPoints.at(-1)?.day ?? -Infinity,
    ...activeMeasures.map((k) => measurePoints[k].at(-1)?.day ?? -Infinity),
  );
  const hasAnyMetrics =
    weightPoints.length > 0 || activeMeasures.some((k) => measurePoints[k].length > 0);

  const start =
    period === 'all'
      ? Math.min(
          today,
          recent[0]?.day ?? today,
          weightPoints[0]?.day ?? today,
          ...activeMeasures.map((k) => measurePoints[k][0]?.day ?? today),
        )
      : today - period + 1;

  const activeBodyPoints = bodyTab === 'weight'
    ? weightPoints.map(p => ({ ...p, value: displayWeight(p.value), trend: p.trend === undefined ? undefined : displayWeight(p.trend) }))
    : measurePoints[bodyTab];
  const activeBodyUnit = bodyTab === 'weight' ? massUnit : 'cm';
  const activeBodyLatest = activeBodyPoints.at(-1);
  const activeBodyFirst = activeBodyPoints[0];
  const activeBodyDelta =
    activeBodyLatest && activeBodyFirst
      ? Math.round(
          ((activeBodyLatest.trend ?? activeBodyLatest.value) -
            (activeBodyFirst.trend ?? activeBodyFirst.value)) *
            10,
        ) / 10
      : null;

  const toggleMeasure = async (mKey: CircumferenceKey) => {
    if (isDemo) return;
    const current =
      settings.trackedMeasures && settings.trackedMeasures.length > 0
        ? settings.trackedMeasures
        : ['waist'];
    const exists = current.includes(mKey);
    const next: CircumferenceKey[] = exists
      ? current.length > 1
        ? (current.filter((k) => k !== mKey) as CircumferenceKey[])
        : (current as CircumferenceKey[])
      : ([...current, mKey] as CircumferenceKey[]);
    await db.settings.update('app', { trackedMeasures: next });
  };

  const saveMetricValue = async (mKey: 'weight' | CircumferenceKey, val: number) => {
    if (isDemo) return;
    await saveBodyMetric(settings.activeProfileId, mKey, val, weights.write);
  };

  const catalogExercisesList = useMemo(
    () => [...exercises.values()].filter((ex) => !ex.isArchived),
    [exercises],
  );
  const handleAtlasRotateSnap = useCallback(() => haptics.atlasSnap(), []);
  const handleAtlasRegionSelect = useCallback(() => haptics.regionDetent(), []);
  const handleAtlasFormatExerciseName = useCallback(
    (name: string) => localizeExerciseByName(name, language),
    [language],
  );
  const handleAtlasFormatExerciseById = useCallback(
    (id: string, fallbackName: string) => localizeExerciseName(id, fallbackName, language),
    [language],
  );
  const handleAtlasFormatTemplateLabel = useCallback(
    (label: string) => localizeTemplateText(label, language),
    [language],
  );
  const handleRecommendTemplateId = useCallback(
    (exercise: Exercise) => recommendTemplateForExercise(templates, exercises, exercise),
    [templates, exercises],
  );
  const handleAddAtlasExerciseToTemplate = useCallback(
    async (templateId: string, exerciseId: string) => {
      if (isDemo) return { added: false, reason: 'preview' };
      const res = await appendExerciseSlotToTemplate(templateId, exerciseId);
      if (res.added) {
        markLocalStateDirty();
        void hapticNotification('success');
      }
      return res;
    },
    [isDemo],
  );

  const milestones = useMemo(() => calculateSinceDayOneGains(logs, exercises, userBw), [logs, exercises, userBw]);
  const totalLiftedKg = logs.reduce((sum, log) => sum + log.totalVolumeKg, 0);
  const visibleLifts = more || liftDetails.length <= 3 ? liftDetails : liftDetails.slice(0, 3);

  const renderDelta = (n: number) => {
    const rounded = Math.round(n * 10) / 10;
    return (
      <span className="body-delta">
        {rounded > 0 ? '↗ +' : rounded < 0 ? '↘ ' : '→ '}
        {fmt(rounded || 0)}
      </span>
    );
  };

  return (
    <div className="progress-modern">
      <div className="between dashboard-period">
        <small>
          {dateLabel(start, language)} – {dateLabel(today, language)} ·{' '}
          {isEn
            ? `${trainingDays} ${trainingDays === 1 ? 'training day' : 'training days'}`
            : dayText(trainingDays)}
        </small>
        <button type="button" className="range" onClick={() => open('period')}>
          {periodLabel(period)} <ChevronDown size={16} />
        </button>
      </div>

      {/* Compact Hero Card (Labor style: Ring + Goal + Streak link + Record row) */}
      <section className="panel apple-surface week-progress">
        <button
          type="button"
          className="week-open"
          onClick={() => open('weeks')}
        >
          {goal > 0 ? (
            <ActivityRing completed={completedThisWeek} target={goal} size={42} />
          ) : (
            <strong className="kpi-count">{completedThisWeek}</strong>
          )}
          <span>
            <strong>
              {goalReached
                ? isEn
                  ? 'Goal reached'
                  : 'Ziel erreicht'
                : goal > 0
                  ? m.home.weekGoal
                  : isEn
                    ? 'This week'
                    : 'Diese Woche'}
            </strong>
            <small>
              {streak > 0
                ? isEn
                  ? `${streak} ${streak === 1 ? 'week' : 'weeks'} streak`
                  : `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} Serie`
                : isEn
                  ? 'Weekly history'
                  : 'Wochenverlauf'}{' '}
              <ChevronRight size={14} />
            </small>
          </span>
        </button>

        {/* 12-week consistency strip (minimal dots/bars) */}
        {totalSessions > 0 && (
          <div className="consistency-strip" aria-label={isEn ? 'Last 12 weeks' : 'Letzte 12 Wochen'}>
            <div className="consistency-bars">
              {[...weeks]
                .reverse()
                .map((w) => {
                  const state = w.count >= goal && goal > 0 ? 'hit' : w.count > 0 ? 'partial' : 'empty';
                  return <span key={w.start} className="week-dot" data-state={state} title={`${w.count} ${isEn ? 'sess.' : 'Einh.'}`} />;
                })}
            </div>

          </div>
        )}

        {record && (() => {
          const bestRecSet = bestWorkingSet(record, exercises.get(record.exerciseId)) ?? record.sets[0];
          return (
            <button
              type="button"
              className="progress-highlight"
              aria-label={`${isEn ? 'Record' : 'Rekord'}: ${localizeExerciseName(record.exerciseId, record.exerciseName, language)}, ${formatWeight(bestRecSet.weightKg)} ${massUnit} × ${bestRecSet.reps}`}
              onClick={() => showStrength(record.exerciseId)}
            >
              <Award size={16} className="best" aria-hidden="true" />
              <MarqueeText
                text={localizeExerciseName(
                  record.exerciseId,
                  record.exerciseName,
                  language,
                ).replace(/ am Gerät$/, '')}
              />
              <span className="record-value best">
                {formatWeight(bestRecSet.weightKg)} {massUnit} × {bestRecSet.reps}
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })()}

        {insights.length > 1 ? (
          <button
            type="button"
            className="week-insight week-insight-btn"
            onClick={() => {
              setFactStep((s) => s + 1);
            }}
            aria-label={`${insight}. ${isEn ? 'Show next training stat' : 'Nächsten Trainingsfakt anzeigen'}`}
          >
            {insight}
          </button>
        ) : (
          <p className="week-insight">{insight}</p>
        )}
      </section>

      {/* Temporärer Fitness-Level-Meilenstein direkt nach echtem Aufstieg */}
      {showTierHighlight && (() => {
        const tierMeta = getStrengthTierMeta(showTierHighlight.tier);
        const matName = getStrengthTierMaterial(showTierHighlight.tier, isEn ? 'en' : 'de');
        const rankLabel = localizeTierLabel(tierMeta.label, language);
        const fact = getStrengthTierFact(showTierHighlight.tier, isEn ? 'en' : 'de');
        return (
          <section
            className="panel apple-surface tier-milestone-card"
            role="status"
            style={{
              backgroundImage: `linear-gradient(115deg, rgba(${tierMeta.auraRgb}, 0.12), transparent 68%)`,
              borderColor: `rgba(${tierMeta.auraRgb}, 0.28)`,
            }}
          >
            <div className="tier-highlight-row">
              <div className="tier-highlight-copy">
                <span className="tier-highlight-title" style={{ color: tierMeta.color }}>
                  <i
                    aria-hidden="true"
                    style={{
                      background: tierMeta.color,
                      boxShadow: `0 0 8px rgba(${tierMeta.auraRgb}, 0.72)`,
                    }}
                  />
                  {isEn ? `New strength tier · ${matName}` : `Neues Kraftlevel · ${matName}`}
                </span>
                <strong className="tier-highlight-rank">
                  {rankLabel}
                  <span aria-hidden="true"> · </span>
                  <span style={{ color: tierMeta.color }}>{fact.badge}</span>
                </strong>
                <small>{fact.headline}</small>
                <div className="tier-highlight-actions">
                  <button
                    type="button"
                    className="tier-highlight-share"
                    style={{ color: tierMeta.color }}
                    onClick={() => {
                      hapticSelection();
                      openShare();
                    }}
                  >
                    <Share2 size={13} aria-hidden="true" />
                    <span>{isEn ? 'Share milestone' : 'Meilenstein teilen'}</span>
                    {!pro.isPro && <ProBadge />}
                    <ChevronRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="tier-highlight-close"
                aria-label={isEn ? 'Dismiss milestone notice' : 'Meilenstein-Hinweis ausblenden'}
                onClick={dismissTierHighlight}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </section>
        );
      })()}

      {/* Atlas-Modus-Umschalter (ruhiger 2er-Pill) */}
      <div className="atlas-mode-switch" role="group" aria-label={isEn ? 'Atlas mode' : 'Atlas-Modus'}>
        {(['volume', 'recovery'] as const).map((mKey) => (
          <button
            key={mKey}
            type="button"
            aria-pressed={atlasMode === mKey}
            onClick={() => mKey === 'recovery' && !canViewRecovery ? pro.openPaywall('recovery') : setAtlasMode(mKey)}
          >
            {mKey === 'volume'
              ? isEn
                ? 'Volume'
                : 'Volumen'
              : isEn
                ? 'Recovery'
                : 'Erholung'}
            {mKey === 'recovery' && !canViewRecovery && <span className="ml-1"><ProBadge /></span>}
          </button>
        ))}
      </div>

      {/* 3D Muscle Atlas (shared CC0 male/female + Thermal Heatmap + Balance Capsule) */}
      <AtlasContext.Provider value={atlasContextValue}>
        <MuscleAtlas
          initialList={atlasList} onListChange={setAtlasList}
          profile={profile}
          summary={summary}
          paused={atlasPaused}
          onOpenPlanVolume={onOpenPlanVolume}
          previous={previous}
          period={period}
          days={days}
          lang={language}
          mode={atlasMode}
          readiness={readiness}
          prestigeTier={effectivePrestigeTier}
          prestigeWaveKey={effectivePrestigeWaveKey}
          veinIntensity={veinIntensity}
          surfaceRoughness={surfaceRoughness}
          surfaceContrast={surfaceContrast}
          onRotateSnap={handleAtlasRotateSnap}
          onRegionSelect={handleAtlasRegionSelect}
          onNeighborSelect={() => haptics.selection()}
          formatExerciseName={handleAtlasFormatExerciseName}
          formatExerciseById={handleAtlasFormatExerciseById}
          formatTemplateLabel={handleAtlasFormatTemplateLabel}
          catalogExercises={catalogExercisesList}
          templates={templates}
          previewReadOnly={isDemo}
          getRecommendedTemplateId={handleRecommendTemplateId}
          onAddExerciseToTemplate={handleAddAtlasExerciseToTemplate}
        />
      </AtlasContext.Provider>

      <TrainingReviewCard
        logs={logs}
        exercises={exercises}
        templates={templates}
        settings={settings}
        activePlan={isDemo ? null : activePlan}
        bodyMetrics={metrics}
        hideBodyMetrics={options.hidden === true}
        userBodyweightKg={userBw}
        previewReadOnly={isDemo}
        onOpenExercise={showStrength}
        onOpenPlan={onOpenPlan}
        onOpenBlockInPlan={onOpenBlockInPlan}
        onChooseLowSleep={onChooseLowSleep}
      />

      <HealthFusionCard key={profile} profile={profile} logs={healthLogs ?? logs} metrics={healthMetrics ?? metrics}
        exercises={exercises} creatineStartDate={settings.creatineStartDate} hidden={options.hidden === true}
        previewMode={healthPreviewMode} onChooseLowSleep={onChooseLowSleep} />

      {/* Symmetry check card (28-tage fractional balance) */}
      {pro.isPro ? <section className="panel apple-surface symmetry-card">
        <div className="symmetry-header">
          <div>
            <h2>{isEn ? 'Symmetry check' : 'Symmetrie-Check'}</h2>
            <small>{isEn ? 'Last 28 days' : 'Letzte 28 Tage'}</small>
          </div>
          <button type="button" className="symmetry-info text"
            aria-label={isEn ? 'About symmetry check' : 'Informationen zum Symmetrie-Check'}
            aria-haspopup="dialog" aria-expanded={sheet === 'symmetry'}
            onClick={() => open('symmetry')}>
            <Info size={19} aria-hidden="true" />
          </button>
        </div>
        {(bodySymmetry.push + bodySymmetry.pull > 0) && (
          <div className="symmetry-row">
            <div className="symmetry-labels">
              <span>{isEn ? 'Push' : 'Drücken'} <strong>{bodySymmetry.pushPct} %</strong></span>
              <span>{isEn ? 'Pull' : 'Ziehen'} <strong>{bodySymmetry.pullPct} %</strong></span>
            </div>
            <div className="symmetry-track" aria-hidden="true">
              <i style={{ flexGrow: bodySymmetry.pushPct, flexBasis: 0 }} />
              <i style={{ flexGrow: bodySymmetry.pullPct, flexBasis: 0 }} />
            </div>
          </div>
        )}
        {(bodySymmetry.quad + bodySymmetry.ham > 0) && (
          <div className="symmetry-row">
            <div className="symmetry-labels">
              <span>{isEn ? 'Quads' : 'Quadrizeps'} <strong>{bodySymmetry.quadPct} %</strong></span>
              <span>{isEn ? 'Hamstrings' : 'Beinbeuger'} <strong>{bodySymmetry.hamPct} %</strong></span>
            </div>
            <div className="symmetry-track" aria-hidden="true">
              <i style={{ flexGrow: bodySymmetry.quadPct, flexBasis: 0 }} />
              <i style={{ flexGrow: bodySymmetry.hamPct, flexBasis: 0 }} />
            </div>
          </div>
        )}
        {bodySymmetry.push + bodySymmetry.pull >= 6 && bodySymmetry.pushPullStatus === null && (
          <small>{isEn ? 'Pushing and pulling are balanced.' : 'Drücken und Ziehen sind ausgewogen.'}</small>
        )}
        {bodySymmetry.push + bodySymmetry.pull + bodySymmetry.quad + bodySymmetry.ham === 0 && (
          <small>{isEn ? 'No training data yet.' : 'Noch keine Trainingsdaten.'}</small>
        )}
        {bodySymmetry.pushPullStatus === 'push' && (
          <small>
            {isEn
              ? 'Noticeably more load on pushing than pulling.'
              : 'Spürbar mehr Fokus auf Drücken als auf Ziehen.'}
          </small>
        )}
        {bodySymmetry.pushPullStatus === 'pull' && (
          <small>
            {isEn
              ? 'Noticeably more load on pulling than pushing.'
              : 'Spürbar mehr Fokus auf Ziehen als auf Drücken.'}
          </small>
        )}
        {bodySymmetry.quadHamStatus === 'quad' && (
          <small>
            {isEn
              ? 'Front thighs (quads) get much more work than hamstrings.'
              : 'Beinvorderseite deutlich stärker belastet als Beinbeuger.'}
          </small>
        )}
        {bodySymmetry.quadHamStatus === 'ham' && (
          <small>
            {isEn
              ? 'Hamstrings get much more work than front thighs (quads).'
              : 'Beinbeuger deutlich stärker belastet als Beinvorderseite.'}
          </small>
        )}
      </section> : <section className="panel apple-surface symmetry-card">
        <div className="symmetry-header"><div><h2>{isEn ? 'Symmetry check' : 'Symmetrie-Check'}</h2><small>{isEn ? 'Compare push, pull and leg volume' : 'Druck-, Zug- und Beinvolumen vergleichen'}</small></div><ProBadge /></div>
        <button type="button" className="text min-h-11 flex items-center justify-between w-full" onClick={() => pro.openPaywall('symmetry')}>{isEn ? 'Explore analysis' : 'Analyse entdecken'} <ChevronRight size={16} /></button>
      </section>}

      {/* Quiet Cardio Summary Card (separate from strength volume & symmetry) */}
      {cardioSummary.totalMinutes > 0 && (
        <section className="panel apple-surface symmetry-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, margin: 0 }}>
              <Activity size={16} style={{ color: 'var(--app-action)' }} aria-hidden="true" />
              Cardio
            </h2>
            <small style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
              {cardioSummary.sessionsCount} {isEn ? (cardioSummary.sessionsCount === 1 ? 'session' : 'sessions') : (cardioSummary.sessionsCount === 1 ? 'Einheit' : 'Einheiten')}
            </small>
          </div>
          <small>
            {isEn
              ? 'Separate from strength volume and PRs. Load is an estimate based on duration, effort, and machine.'
              : 'Getrennt von Kraft-Volumen und PRs. Belastung ist eine Näherung aus Dauer, Gefühl und Gerät.'}
          </small>
          <div className="symmetry-labels" style={{ marginTop: 4 }}>
            <span>
              {isEn ? 'Time' : 'Dauer'}{' '}
              <strong>
                {cardioSummary.totalMinutes} {isEn ? 'min' : 'Min.'}
              </strong>
            </span>
            <span>
              {isEn ? 'Est. load' : '≈ Belastung'}{' '}
              <strong>≈ {cardioSummary.totalEstimatedLoad}</strong>
            </span>
          </div>
          {cardioSummary.topMachineId && (
            <small>
              {isEn ? 'Most used' : 'Häufigstes Gerät'}:{' '}
              {getCardioMachineName(cardioSummary.topMachineId, language)}
            </small>
          )}
        </section>
      )}

      {/* Strength Progression */}
      <section className="panel apple-surface data-panel">
        <h2>{isEn ? 'Strength progression' : 'Kraftentwicklung'}</h2>
        <small>
          {isEn
            ? 'Best working set per exercise · most recent session'
            : 'Stärkster Arbeitssatz je Übung · letzte Einheit'}
        </small>
        {!visibleLifts.length && (
          <p className="dash-note">
            {isEn
              ? 'No comparable exercises in this range yet.'
              : 'Noch keine vergleichbaren Übungen im Zeitraum.'}
          </p>
        )}
        {visibleLifts.map((item) => {
          const ex = exercises.get(item.entry.exerciseId);
          const lastSet = bestWorkingSet(item.entry, ex) ?? item.entry.sets[0];
          const unit = ex?.weightUnit;
          const unitHint =
            unit === 'assisted'
              ? isEn
                ? ' · Assisted'
                : ' · Unterstützung'
              : unit === 'per_hand'
                ? isEn
                  ? ' · Per hand'
                  : ' · Je Hand'
                : unit === 'bodyweight_plus'
                  ? isEn
                    ? ' · Added load'
                    : ' · Zusatzgewicht'
                  : '';
          return (
            <button
              type="button"
              className="lift-line"
              key={item.entry.exerciseId}
              onClick={() => showStrength(item.entry.exerciseId)}
            >
              <span>
                {localizeExerciseName(
                  item.entry.exerciseId,
                  item.entry.exerciseName,
                  language,
                )}
                <small>
                  {item.prev
                    ? `${formatWeight(item.prev.weightKg)} ${massUnit} × ${item.prev.reps} → `
                    : ''}
                  {formatWeight(lastSet.weightKg)} {massUnit} × {lastSet.reps}
                  {unitHint}
                </small>
              </span>
              <span
                className={
                  'lift-delta ' +
                  (item.deltaKind === 'record'
                    ? 'best'
                    : item.deltaKind === 'plateau'
                      ? 'plateau'
                      : item.deltaKind === 'up'
                        ? 'up'
                        : item.deltaKind === 'down'
                          ? 'down'
                          : '')
                }
              >
                {item.deltaKind === 'record' ? (
                  <Award size={15} aria-label="Rekord" />
                ) : item.deltaKind === 'plateau' ? (
                  <Minus size={14} aria-label="Plateau" />
                ) : item.deltaKind === 'up' ? (
                  <TrendingUp size={15} />
                ) : null}
                {item.deltaLabel}
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })}
        {liftDetails.length > 3 && (
          <button
            type="button"
            className="text lifts-toggle"
            aria-expanded={more}
            onClick={() => expand(!more)}
          >
            {more
              ? m.home.showLess
              : isEn
                ? `Show all ${liftDetails.length} exercises`
                : `Alle ${liftDetails.length} Übungen anzeigen`}
          </button>
        )}
      </section>

      {/* Body Values (weight + customizable gender-neutral circumferences) */}
      <section className="panel apple-surface data-panel">
        <div className="between">
          <h2>{isEn ? 'Body metrics' : 'Körperwerte'}</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!isDemo && !options.hidden && (
              <button
                type="button"
                className="text"
                onClick={() => open('measures')}
                aria-label={isEn ? 'Choose measures' : 'Maße wählen'}
              >
                <SlidersHorizontal size={15} />
                {isEn ? 'Measures' : 'Maße'}
              </button>
            )}
            <button
              type="button"
              className="text"
              aria-label={
                options.hidden
                  ? isEn
                    ? 'Show body metrics'
                    : 'Körperwerte einblenden'
                  : isEn
                    ? 'Hide body metrics'
                    : 'Körperwerte ausblenden'
              }
              aria-expanded={!options.hidden}
              onClick={() => update({ hidden: !options.hidden })}
            >
              {options.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
              {options.hidden ? (isEn ? 'Show' : 'Anzeigen') : m.common.hide}
            </button>
          </div>
        </div>
        {options.hidden ? (
          <small>{isEn ? 'Hidden' : 'Ausgeblendet'}</small>
        ) : hasAnyMetrics || !isDemo ? (
          <>
            <small>
              {hasAnyMetrics
                ? isEn
                  ? `Updated ${Number.isFinite(latestMetricDay) ? dateLabel(latestMetricDay, language) : dateLabel(today, language)} · Tap for chart`
                  : `Stand ${Number.isFinite(latestMetricDay) ? dateLabel(latestMetricDay, language) : dateLabel(today, language)} · Tippe für Verlauf`
                : isEn
                  ? 'Tap a metric to log your first entry.'
                  : 'Tippe auf ein Maß, um den ersten Wert einzutragen.'}
            </small>
            {weights.label && <small className="block tabular-nums">{weights.label}</small>}
            <div className="checkins">
              <button
                type="button"
                className="checkin-card"
                disabled={isDemo && !weightPoints.length}
                onClick={() => {
                  if (!weightPoints.length && !isDemo) {
                    setPadMeasure('weight');
                  } else {
                    setBodyTab('weight');
                    open('body');
                  }
                }}
              >
                <span className="checkin-head">
                  <small className="whitespace-nowrap">
                    {isEn ? 'Weight (7d Ø)' : 'Gewicht (7T-Ø)'}
                  </small>
                  <ChevronRight size={14} />
                </span>
                <strong>
                  {weightPoints.length ? `${fmt(displayWeight(weightPoints.at(-1)!.trend!))} ${massUnit}` : '–'}
                </strong>
                <Sparkline
                  points={weightPoints.map((p) => ({ date: p.date, value: p.trend ?? p.value }))}
                />
                <small>
                  {weightDelta !== null ? (
                    <>
                      {renderDelta(displayWeight(weightDelta))} {massUnit} {isEn ? 'vs. prev week' : 'zur Vorwoche'}
                    </>
                  ) : weightPoints.length ? (
                    isEn ? 'No weekly comparison yet' : 'Noch kein Wochenvergleich'
                  ) : (
                    isEn ? 'No entry' : 'Keine Messung'
                  )}
                </small>
              </button>

              {activeMeasures.map((mKey) => {
                const pts = measurePoints[mKey];
                const delta = pts.length > 1 ? pts.at(-1)!.value - pts[0].value : null;
                return (
                  <button
                    key={mKey}
                    type="button"
                    className="checkin-card"
                    onClick={() => {
                      if (!pts.length && !isDemo) {
                        setPadMeasure(mKey);
                      } else {
                        setBodyTab(mKey);
                        open('body');
                      }
                    }}
                  >
                    <span className="checkin-head">
                      <small>{getMeasureLabel(mKey, language)}</small>
                      <ChevronRight size={14} />
                    </span>
                    <strong>{pts.length ? `${fmt(pts.at(-1)!.value)} cm` : '–'}</strong>
                    <small>
                      {delta !== null ? (
                        <>
                          {renderDelta(delta)} cm {isEn ? 'since' : 'seit'} {dateLabel(pts[0].day, language)}
                        </>
                      ) : pts.length ? (
                        `${isEn ? 'As of' : 'Stand'} ${dateLabel(pts.at(-1)!.day, language)}`
                      ) : (
                        isEn ? 'Every 2–4 wks' : 'Alle 2–4 Wo.'
                      )}
                    </small>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <small>{isEn ? 'No measurements in range.' : 'Keine Messungen im Zeitraum.'}</small>
        )}
      </section>

      <button type="button" className="text history-link" onClick={showHistory}>
        {isEn ? 'Full workout history' : 'Zur gesamten Historie'} <ChevronRight size={16} />
      </button>

      <section className="panel apple-surface milestone-card">
        <div className="between">
          <h2>{isEn ? 'Since day one' : 'Seit Tag 1'}</h2>
          <button type="button" className="text" aria-label={isEn ? 'Share progress' : 'Fortschritt teilen'} onClick={openShare}><Share2 size={16}/> {isEn ? 'Share' : 'Teilen'} {!pro.isPro && <ProBadge />}</button>
        </div>
        <div className="milestone-metrics">
          <div><small>{isEn ? 'Workouts' : 'Einheiten gesamt'}</small><strong>{milestones.totalWorkouts}</strong></div>
          <div><small>{isEn ? 'Total lifted' : 'Bewegtes Gewicht'}</small><strong>{Math.round(displayWeight(totalLiftedKg)).toLocaleString(locale)} {massUnit}</strong></div>
        </div>
        {milestones.topGains.length > 0 ? <div className="milestone-gains">{milestones.topGains.map(g => (
          <div key={g.exerciseId} className="row"><span>{localizeExerciseName(g.exerciseId, g.exerciseName, language)}</span><strong>{g.isAssisted ? '−' : '+'}{formatWeight(g.deltaWeightKg)} {massUnit} · +{numberText(g.gainPct, 0)} %</strong></div>
        ))}</div> : <small>{isEn ? 'Your biggest improvements will appear here as you train.' : 'Hier erscheinen deine stärksten Kraftsprünge mit weiteren Einheiten.'}</small>}
        {recompInsight && <div className="milestone-note"><small>{isEn ? 'Body trend' : 'Körperentwicklung'}</small><p className="text-[13px] text-white">{recompInsight.title}</p><small>{recompInsight.detail}</small></div>}
      </section>

      {pro.isPro && shareOpen && (() => {
        const shareSets = recent.reduce((sum, item) => sum + item.log.totalSets, 0);
        const totalKg = recent.reduce((sum, item) => sum + Math.max(0, item.log.totalVolumeKg || 0), 0);
        const shareVolume = Math.round(displayWeight(totalKg));
        const exercise = record && exercises.get(record.exerciseId);
        const prSet = record?.sets.find(set => calculateE1Rm(set.weightKg, set.reps, exercise) === record.bestE1Rm);
        const average = totalKg > 0 && recent.length
          ? `Ø ${formatTonnage(totalKg / recent.length, language, massUnit)} / ${isEn ? 'workout' : 'Einheit'}`
          : undefined;
        return (
          <ShareCardSheet open onClose={() => setShareOpen(false)} data={{
            title: period === 'all' ? (isEn ? 'Since day one' : 'Seit Tag 1') : (isEn ? 'Progress' : 'Fortschritt'),
            subtitle: period === 'all' ? (isEn ? 'All time · Muscle volume' : 'Gesamt · Muskelvolumen') : (isEn ? `Last ${period} days · Muscle volume` : `Letzte ${period} Tage · Muskelvolumen`),
            stats: [
              { label: recent.length === 1 ? (isEn ? 'Workout' : 'Einheit') : (isEn ? 'Workouts' : 'Einheiten'), value: String(recent.length) },
              { label: shareSets === 1 ? (isEn ? 'Working set' : 'Arbeitssatz') : (isEn ? 'Working sets' : 'Arbeitssätze'), value: String(shareSets) },
              { label: isEn ? 'Lifted' : 'Volumen', value: `${shareVolume.toLocaleString(locale)} ${massUnit}` },
            ],
            performance: record
              ? `PR: ${localizeExerciseName(record.exerciseId, record.exerciseName, language)}${prSet?.weightKg ? ` ${formatWeight(prSet.weightKg)} ${massUnit}` : ''}`
              : average,
            streakWeeks: streak,
            atlas: summary, period, days, language, ratedGroups: (isDemo || forcedPrestigeTier != null) ? (effectivePrestigeTier >= 2 ? Math.max(3, strengthLevels.ratedGroupsCount) : 0) : strengthLevels.ratedGroupsCount,
            female: isFemale, tier: effectivePrestigeTier, stone: loadStoneTheme(),
          }} />
        );
      })()}

      {pro.isPro && sheet === 'symmetry' && (
        <Sheet title={isEn ? 'Symmetry check' : 'Symmetrie-Check'} onClose={close}>
          <p className="text-[14px] leading-relaxed text-ink-secondary pb-3">
            {isEn
              ? 'The last 28 days show the balance between front and back muscles. Assisting muscles count half (e.g. triceps on presses).'
              : 'Die letzten 28 Tage zeigen das Gleichgewicht von Vorder- und Rückseite. Hilfsmuskeln zählen halb mit (z. B. Trizeps beim Drücken).'}
          </p>
        </Sheet>
      )}

      {/* Period Picker Sheet */}
      {sheet === 'period' && (
        <Sheet title={isEn ? 'Time range' : 'Zeitraum'} onClose={close}>
          <p>
            {isEn
              ? 'Applies to Muscle Atlas, records, exercises, and body metrics. Your weekly goal stays current.'
              : 'Gilt für Atlas, Rekorde, Übungsauswahl und Körperwerte. Das Wochenziel bleibt aktuell.'}
          </p>
          <div className="list">
            {periods.map((n) => (
              <button
                type="button"
                key={n}
                className="row"
                aria-pressed={period === n}
                onClick={() => {
                  update({ period: n });
                  expand(false);
                  close();
                }}
              >
                <span>
                  {n === 'all'
                    ? isEn
                      ? 'All time'
                      : 'Gesamtverlauf (Alle)'
                    : isEn
                      ? `Last ${n} days`
                      : `Letzte ${n} Tage`}
                </span>
                {n === period && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {/* Weeks History Sheet */}
      {sheet === 'weeks' && (
        <Sheet title={isEn ? 'Weekly history' : 'Wochenverlauf'} onClose={close}>
          <small>
            {streak > 0
              ? isEn
                ? `${streak} ${streak === 1 ? 'week' : 'weeks'} streak · `
                : `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} Serie · `
              : ''}
            {isEn
              ? `${totalSessions} sessions total. Weekly goal applies to the current week.`
              : `${totalSessions} Einheiten gesamt. Das Wochenziel gilt für die laufende Woche.`}
          </small>
          <div className="list">
            {weeks.map((w, i) => (
              <div className="row" key={w.start}>
                <span>
                  {i
                    ? `${dateLabel(w.start, language)} – ${dateLabel(w.start + 6, language)}`
                    : isEn
                      ? 'This week'
                      : 'Diese Woche'}
                  <small>
                    {w.sets === 1
                      ? `1 ${m.common.setSingular}`
                      : `${w.sets} ${m.common.setPlural}`}
                  </small>
                </span>
                <b>
                  {w.count}
                  {!i && goal > 0 ? ` / ${goal}` : ''} {isEn ? 'sess.' : 'Einh.'}
                </b>
              </div>
            ))}
          </div>
          <button type="button" className="primary" onClick={close}>
            {m.common.done}
          </button>
        </Sheet>
      )}

      {/* Configure Optional Circumference Measures */}
      {sheet === 'measures' && (
        <Sheet title={isEn ? 'Choose measures' : 'Maße wählen'} onClose={close}>
          <p>
            {isEn
              ? 'Enable only the circumferences you actually want to measure every 2–4 weeks. The first selected appears on the Home check-in.'
              : 'Aktiviere nur die Umfänge, die du wirklich alle 2–4 Wochen messen willst. Das erste gewählte Maß erscheint auch im Check-In auf der Startseite.'}
          </p>
          <div className="list">
            {CIRCUMFERENCE_ORDER.map((mKey) => {
              const meta = CIRCUMFERENCE_META[mKey];
              const active = activeMeasures.includes(mKey);
              return (
                <button
                  key={mKey}
                  type="button"
                  className="row"
                  aria-pressed={active}
                  onClick={() => void toggleMeasure(mKey)}
                >
                  <span>
                    {getMeasureLabel(mKey, language)}
                    <small>{isEn ? CIRCUMFERENCE_TIPS_EN[mKey] : meta.tip}</small>
                  </span>
                  {active && <Check size={18} />}
                </button>
              );
            })}
          </div>
          <button type="button" className="primary" onClick={close}>
            {m.common.done}
          </button>
        </Sheet>
      )}

      {/* Body Values Detail Sheet (Apple Health SVG Chart) */}
      {sheet === 'body' && (
        <Sheet title={isEn ? 'Body metrics' : 'Körperwerte'} onClose={close}>
          <small>
            {period === 'all'
              ? isEn
                ? 'All time'
                : 'Gesamtverlauf'
              : isEn
                ? `Last ${period} days`
                : `Letzte ${period} Tage`}{' '}
            ·{' '}
            {activeBodyPoints.length === 1
              ? isEn
                ? '1 entry'
                : '1 Messung'
              : isEn
                ? `${activeBodyPoints.length} entries`
                : `${activeBodyPoints.length} Messungen`}
          </small>
          <div
            className="plot-pick"
            role="group"
            aria-label={isEn ? 'Metric' : 'Messwert'}
            style={{ flexWrap: 'wrap' }}
          >
            <button
              type="button"
              aria-pressed={bodyTab === 'weight'}
              onClick={() => setBodyTab('weight')}
            >
              {m.home.weight}
            </button>
            {activeMeasures.map((mKey) => (
              <button
                key={mKey}
                type="button"
                aria-pressed={bodyTab === mKey}
                onClick={() => setBodyTab(mKey)}
              >
                {getMeasureLabel(mKey, language)}
              </button>
            ))}
          </div>
          {bodyTab !== 'weight' && (
            <small className="plot-footnote">
              {isEn
                ? `Tip: ${CIRCUMFERENCE_TIPS_EN[bodyTab]}`
                : `Messhinweis: ${CIRCUMFERENCE_META[bodyTab].tip}`}
            </small>
          )}
          {activeBodyLatest && (
            <div className="body-detail-summary">
              <h3>
                {fmt(activeBodyLatest.trend ?? activeBodyLatest.value)} {activeBodyUnit}
              </h3>
              {activeBodyDelta !== null && activeBodyPoints.length > 1 && (
                <small>
                  {activeBodyDelta > 0 ? `+${fmt(activeBodyDelta)}` : fmt(activeBodyDelta)}{' '}
                  {activeBodyUnit} {isEn ? 'since' : 'seit'} {dateLabel(activeBodyFirst.day, language)}
                  {bodyTab === 'weight' ? ` (${m.home.sevenDayAvg})` : ''}
                </small>
              )}
            </div>
          )}
          {activeBodyPoints.length > 1 ? (
            <div className="graph-card">
              <BodyPlot points={activeBodyPoints} unit={activeBodyUnit} />
              {bodyTab === 'weight' && (
                <small className="plot-footnote">
                  {activeBodyPoints.length <= 35
                    ? isEn
                      ? 'Line: rolling 7-day average · Dots: individual entries.'
                      : 'Linie: gleitender 7-Tage-Durchschnitt · Punkte: Einzelmessungen.'
                    : isEn
                      ? 'Rolling 7-day average (smooths daily fluctuations).'
                      : 'Gleitender 7-Tage-Durchschnitt (glättet tägliche Schwankungen).'}
                </small>
              )}
            </div>
          ) : (
            <p className="dash-note">
              {isEn
                ? 'At least two entries in this range are needed for a chart.'
                : 'Für eine Kurve brauchst du mindestens zwei Messungen im Zeitraum.'}
            </p>
          )}
          {!isDemo && bodyTab !== 'weight' && (
            <button
              type="button"
              className="secondary"
              style={{
                width: '100%',
                minHeight: 44,
                borderRadius: 99,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: 'rgba(255,255,255,0.08)',
                fontWeight: 600,
              }}
              onClick={() => setPadMeasure(bodyTab)}
            >
              <Plus size={16} />
              {isEn ? 'Log value today' : 'Wert heute eintragen'}
            </button>
          )}
          {activeBodyPoints.length > 0 && (
            <div className="list">
              {[...activeBodyPoints]
                .reverse()
                .slice(0, 14)
                .map((p) => (
                  <div className="row" key={p.date}>
                    <span>{new Date(p.date + 'T12:00:00').toLocaleDateString(locale)}</span>
                    <b>
                      {fmt(p.value)} {activeBodyUnit}
                    </b>
                  </div>
                ))}
            </div>
          )}
          <button type="button" className="primary" onClick={close}>
            {m.common.done}
          </button>
        </Sheet>
      )}

      <NumberPadSheet
        open={padMeasure !== null}
        title={
          padMeasure === 'weight'
            ? m.home.weight
            : padMeasure
              ? isEn
                ? `${getMeasureLabel(padMeasure, language)} (${CIRCUMFERENCE_TIPS_EN[padMeasure]})`
                : `${CIRCUMFERENCE_META[padMeasure].label} (${CIRCUMFERENCE_META[padMeasure].tip})`
              : ''
        }
        unitLabel={padMeasure === 'weight' ? 'kg' : 'cm'}
        initialValue={
          padMeasure === 'weight'
            ? weightPoints.at(-1)?.value ?? 75
            : padMeasure
              ? measurePoints[padMeasure].at(-1)?.value ?? 85
              : 85
        }
        quickAdds={[0.5, 1, 2]}
        onConfirm={(val) => {
          if (padMeasure) void saveMetricValue(padMeasure, val);
        }}
        onClose={() => setPadMeasure(null)}
      />
    </div>
  );
}
