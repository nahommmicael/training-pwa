import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
  TrendingUp,
  X,
} from 'lucide-react';
import { MuscleAtlas, dayText } from '../../../shared/atlas/MuscleAtlas';
import { AtlasContext, type AtlasOptions } from '../../../shared/atlas/ui';
import type { Period } from '../../../shared/atlas/data';
import { db } from '../../db/database';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { getCardioMachineName } from '../../engine/cardio';
import { computeWeeklySchedule, toLocalDateKey } from '../../engine/schedule';
import {
  calculateMuscleGroupLevels,
  calculateWeeklyStreak,
  getStrengthTierFact,
} from '../../engine/standards';
import { formatWeight } from '../../engine/progression';
import { haptics } from '../../engine/haptics';
import { getLatestUserBodyweightKg } from '../../engine/workoutActions';
import {
  CIRCUMFERENCE_META,
  CIRCUMFERENCE_ORDER,
  type AppSettings,
  type BodyMetric,
  type CircumferenceKey,
  type Exercise,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import {
  dashboardData,
  measurements,
  weeklyInsightsList,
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
  female?: boolean;
  bodyForm?: 'male' | 'female' | 'neutral';
  forcedPrestigeTier?: number | null;
  prestigeWaveTrigger?: number;
  forcedAtlasMode?: 'volume' | 'recovery';
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
};

const periods = [7, 28, 90, 'all'] as const;
const fmt = (n: number) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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

function BodyPlot({ points, unit }: { points: BodyPoint[]; unit: 'kg' | 'cm' }) {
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
          {dateLabel(points[midIdx].day)}
        </text>
      )}
      <text x={rightX} y="122" textAnchor="end">
        {dateLabel(last.day)}
      </text>
    </svg>
  );
}

const TIER_HIGHLIGHT_TTL_MS = 2 * 60 * 60 * 1000;
const TIER_MATERIALS_DE = ['Basalt', 'Quarz', 'Bronze', 'Silber', 'Gold'];
const TIER_MATERIALS_EN = ['Basalt', 'Quartz', 'Bronze', 'Silver', 'Gold'];
const TIER_ACCENTS = ['#8e95a0', '#b6c2d4', '#cf9f72', '#d6e0ef', '#e8c97a'];

const CIRCUMFERENCE_TIPS_EN: Record<CircumferenceKey, string> = {
  waist: 'Relaxed at navel height',
  hip: 'Widest point around glutes',
  chest: 'Relaxed at mid-chest level',
  arm: 'Mid upper arm (same side)',
  thigh: 'Mid thigh (same side)',
  shoulder: 'Around widest shoulder point',
};

type StoredTierHighlight = { tier: number; at: number };

function tierHighlightKey(profile: string | number): string {
  return `atlas-prestige-highlight:${profile}`;
}

function readTierHighlight(profile: string | number): StoredTierHighlight | null {
  try {
    const raw = localStorage.getItem(tierHighlightKey(profile));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTierHighlight>;
    if (
      typeof parsed.tier !== 'number' ||
      !Number.isFinite(parsed.tier) ||
      parsed.tier < 1 ||
      typeof parsed.at !== 'number' ||
      !Number.isFinite(parsed.at)
    ) {
      return null;
    }
    if (Date.now() - parsed.at >= TIER_HIGHLIGHT_TTL_MS) {
      localStorage.removeItem(tierHighlightKey(profile));
      return null;
    }
    return { tier: Math.min(4, Math.max(1, Math.round(parsed.tier))), at: parsed.at };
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
  female,
  bodyForm,
  forcedPrestigeTier = null,
  prestigeWaveTrigger = 0,
  forcedAtlasMode,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
}: Props) {
  const { m, language, locale } = useI18n();
  const isEn = language === 'en';
  const periodLabel = (n: Period) =>
    n === 'all' ? (isEn ? 'All' : 'Alle') : isEn ? `${n} days` : `${n} Tage`;
  const profile = settings.activeProfileId ?? 'local';
  const key = 'progress-options:' + profile;
  const [options, setOptions] = useState(() => preferences(key));
  const period = options.period ?? 28;
  function update(patch: Options) {
    const next = { ...options, ...patch };
    setOptions(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Session only */
    }
  }
  const [sheet, open] = useState<'period' | 'weeks' | 'body' | 'measures' | 'symmetry' | null>(null);
  const [bodyTab, setBodyTab] = useState<'weight' | CircumferenceKey>('weight');
  const [padMeasure, setPadMeasure] = useState<'weight' | CircumferenceKey | null>(null);
  const close = () => open(null);
  const [more, expand] = useState(false);
  const [today, setToday] = useState(() => localDay(Date.now()));
  const isDemo = forcedFemale !== undefined;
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

  const [atlasMode, setAtlasMode] = useState<'volume' | 'recovery'>(forcedAtlasMode ?? 'volume');
  useEffect(() => {
    if (forcedAtlasMode) setAtlasMode(forcedAtlasMode);
  }, [forcedAtlasMode]);
  const isFemale = forcedFemale ?? female ?? options.female ?? false;
  const userBw = useMemo(
    () => getLatestUserBodyweightKg(metrics, isFemale),
    [metrics, isFemale],
  );
  const computedPrestigeTier = useMemo(() => {
    const levels = calculateMuscleGroupLevels(logs, [...exercises.values()], userBw, isFemale);
    return levels.ratedGroupsCount === 0 ? 0 : levels.overallTier.index;
  }, [logs, exercises, userBw, isFemale]);
  const [autoWaveKey, setAutoWaveKey] = useState(0);
  const [tierHighlight, setTierHighlight] = useState<StoredTierHighlight | null>(() =>
    readTierHighlight(profile),
  );

  useEffect(() => {
    setTierHighlight(readTierHighlight(profile));
    const onHighlight = (e: Event) => {
      const detail = (e as CustomEvent<{ profile?: string; tier?: number; at?: number }>).detail;
      if (!detail || (detail.profile != null && String(detail.profile) !== String(profile))) return;
      if (typeof detail.tier === 'number' && typeof detail.at === 'number') {
        setTierHighlight({
          tier: Math.min(4, Math.max(1, Math.round(detail.tier))),
          at: detail.at,
        });
      } else {
        setTierHighlight(readTierHighlight(profile));
      }
    };
    window.addEventListener('atlas-tier-highlight', onHighlight);
    return () => window.removeEventListener('atlas-tier-highlight', onHighlight);
  }, [profile]);

  useEffect(() => {
    if (!tierHighlight) return;
    const remaining = TIER_HIGHLIGHT_TTL_MS - (Date.now() - tierHighlight.at);
    if (remaining <= 0) {
      setTierHighlight(null);
      try {
        localStorage.removeItem(tierHighlightKey(profile));
      } catch {
        /* ignore */
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setTierHighlight(null);
      try {
        localStorage.removeItem(tierHighlightKey(profile));
      } catch {
        /* ignore */
      }
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [tierHighlight, profile]);

  useEffect(() => {
    if (isDemo || forcedPrestigeTier != null) return;
    const storageKey = `atlas-prestige-tier:${profile}`;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        const prev = Number(raw);
        if (Number.isFinite(prev) && computedPrestigeTier > prev) {
          setAutoWaveKey((k) => k + 1);
          const nextHl: StoredTierHighlight = {
            tier: Math.min(4, Math.max(1, Math.round(computedPrestigeTier))),
            at: Date.now(),
          };
          localStorage.setItem(tierHighlightKey(profile), JSON.stringify(nextHl));
          setTierHighlight(nextHl);
        }
      }
      localStorage.setItem(storageKey, String(computedPrestigeTier));
    } catch {
      /* ignore */
    }
  }, [profile, computedPrestigeTier, isDemo, forcedPrestigeTier]);

  const dismissTierHighlight = () => {
    setTierHighlight(null);
    try {
      localStorage.removeItem(tierHighlightKey(profile));
    } catch {
      /* ignore */
    }
  };

  const effectivePrestigeTier =
    forcedPrestigeTier != null ? forcedPrestigeTier : computedPrestigeTier;
  const effectivePrestigeWaveKey = (prestigeWaveTrigger ?? 0) + autoWaveKey;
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
    () => dashboardData(logs, exercises, today, period, language),
    [logs, exercises, today, period, language],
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
  const { weight, byMeasure } = useMemo(
    () => measurements(metrics, today, period),
    [metrics, today, period],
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
      }),
    [recent, summary, goal, completedThisWeek, weekSets, period, totalSessions, today, language],
  );
  const insightOffset = period === 'all' ? 3 : period === 90 ? 2 : period === 28 ? 1 : 0;
  const insight = insights[(Math.abs(today) + insightOffset + factStep) % insights.length];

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

  const activeBodyPoints = bodyTab === 'weight' ? weightPoints : measurePoints[bodyTab];
  const activeBodyUnit = bodyTab === 'weight' ? 'kg' : 'cm';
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
    await db.settings.put({ ...settings, trackedMeasures: next });
  };

  const saveMetricValue = async (mKey: 'weight' | CircumferenceKey, val: number) => {
    if (isDemo || val <= 0) return;
    const todayKey = toLocalDateKey(new Date());
    const existing = metrics.find((m) => m.date === todayKey);
    const patch: Partial<BodyMetric> =
      mKey === 'weight'
        ? { weightKg: val }
        : mKey === 'waist'
          ? { waistCm: val }
          : { extraMeasures: { ...existing?.extraMeasures, [mKey]: val } };
    const updated: BodyMetric = existing
      ? { ...existing, ...patch }
      : {
          id: `bm_${todayKey}_${Date.now()}`,
          profileId: settings.activeProfileId,
          date: todayKey,
          ...patch,
          createdAt: Date.now(),
        };
    await db.bodyMetrics.put(updated);
  };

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
      <div className="between">
        <small>
          {dateLabel(start)} – {dateLabel(today)} ·{' '}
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
            <ActivityRing completed={completedThisWeek} target={goal} size={52} />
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

        {insights.length > 1 ? (
          <button
            type="button"
            className="week-insight week-insight-btn"
            onClick={() => {
              setFactStep((s) => s + 1);
            }}
            aria-label={isEn ? 'Show next training stat' : 'Nächsten Trainingsfakt anzeigen'}
          >
            {insight}
          </button>
        ) : (
          <p className="week-insight">{insight}</p>
        )}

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
            <div className="consistency-axis">
              <span>{dateLabel(weeks[weeks.length - 1].start)}</span>
              <span>{dateLabel(weeks[0].start)}</span>
            </div>
          </div>
        )}

        {tierHighlight && (() => {
          const matName = (isEn ? TIER_MATERIALS_EN : TIER_MATERIALS_DE)[tierHighlight.tier];
          const accent = TIER_ACCENTS[tierHighlight.tier];
          const fact = getStrengthTierFact(tierHighlight.tier, isEn ? 'en' : 'de');
          return (
            <div className="tier-highlight-row" role="status">
              <div className="tier-highlight-copy">
                <span className="tier-highlight-title" style={{ color: accent }}>
                  <i
                    aria-hidden="true"
                    style={{ background: accent, boxShadow: `0 0 8px ${accent}99` }}
                  />
                  {isEn ? `New strength tier · ${matName}` : `Neues Kraftlevel · ${matName}`}
                </span>
                <small>{fact.headline}</small>
              </div>
              <button
                type="button"
                className="tier-highlight-close"
                aria-label={isEn ? 'Dismiss notice' : 'Hinweis ausblenden'}
                onClick={dismissTierHighlight}
              >
                <X size={14} />
              </button>
            </div>
          );
        })()}

        {record && (
          <button
            type="button"
            className="progress-highlight"
            aria-label={`${isEn ? 'Record' : 'Rekord'}: ${localizeExerciseName(record.exerciseId, record.exerciseName, language)}, ${formatWeight(record.sets[0].weightKg)} kg × ${record.sets[0].reps}`}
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
              {formatWeight(record.sets[0].weightKg)} kg × {record.sets[0].reps}
            </span>
            <ChevronRight size={16} />
          </button>
        )}
      </section>

      {/* Atlas-Modus-Umschalter (ruhiger 2er-Pill) */}
      <div className="atlas-mode-switch" role="group" aria-label={isEn ? 'Atlas mode' : 'Atlas-Modus'}>
        {(['volume', 'recovery'] as const).map((mKey) => (
          <button
            key={mKey}
            type="button"
            aria-pressed={atlasMode === mKey}
            onClick={() => setAtlasMode(mKey)}
          >
            {mKey === 'volume'
              ? isEn
                ? 'Volume'
                : 'Volumen'
              : isEn
                ? 'Recovery'
                : 'Erholung'}
          </button>
        ))}
      </div>

      {/* 3D Muscle Atlas (shared CC0 male/female + Thermal Heatmap + Balance Capsule) */}
      <AtlasContext.Provider
        value={{
          flat: options.flat,
          female: isFemale,
          updateProgress: update,
          Sheet,
        }}
      >
        <MuscleAtlas
          profile={profile}
          summary={summary}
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
          onRotateSnap={() => haptics.atlasSnap()}
          onRegionSelect={() => haptics.detent()}
          formatExerciseName={(name) => localizeExerciseByName(name, language)}
        />
      </AtlasContext.Provider>

      {/* Symmetry check card (28-tage fractional balance) */}
      <section className="panel apple-surface symmetry-card">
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
      </section>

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
          const lastSet = item.entry.sets[0];
          const unit = exercises.get(item.entry.exerciseId)?.weightUnit;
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
                    ? `${formatWeight(item.prev.weightKg)} kg × ${item.prev.reps} → `
                    : ''}
                  {formatWeight(lastSet.weightKg)} kg × {lastSet.reps}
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
                  ? `Updated ${Number.isFinite(latestMetricDay) ? dateLabel(latestMetricDay) : dateLabel(today)} · Tap for chart`
                  : `Stand ${Number.isFinite(latestMetricDay) ? dateLabel(latestMetricDay) : dateLabel(today)} · Tippe für Verlauf`
                : isEn
                  ? 'Tap a metric to log your first entry.'
                  : 'Tippe auf ein Maß, um den ersten Wert einzutragen.'}
            </small>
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
                  {weightPoints.length ? `${fmt(weightPoints.at(-1)!.trend!)} kg` : '–'}
                </strong>
                <Sparkline
                  points={weightPoints.map((p) => ({ date: p.date, value: p.trend ?? p.value }))}
                />
                <small>
                  {weightDelta !== null ? (
                    <>
                      {renderDelta(weightDelta)} kg {isEn ? 'vs. prev week' : 'zur Vorwoche'}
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
                          {renderDelta(delta)} cm {isEn ? 'since' : 'seit'} {dateLabel(pts[0].day)}
                        </>
                      ) : pts.length ? (
                        `${isEn ? 'As of' : 'Stand'} ${dateLabel(pts.at(-1)!.day)}`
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

      {sheet === 'symmetry' && (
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
                    ? `${dateLabel(w.start)} – ${dateLabel(w.start + 6)}`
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
                  {activeBodyUnit} {isEn ? 'since' : 'seit'} {dateLabel(activeBodyFirst.day)}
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
