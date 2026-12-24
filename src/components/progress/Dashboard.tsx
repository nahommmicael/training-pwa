import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Award,
  ChevronDown,
  ChevronRight,
  Check,
  Eye,
  EyeOff,
  Minus,
  Plus,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { MuscleAtlas, dayText } from '../../../shared/atlas/MuscleAtlas';
import { AtlasContext, type AtlasOptions } from '../../../shared/atlas/ui';
import type { Period } from '../../../shared/atlas/data';
import { db } from '../../db/database';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { computeWeeklySchedule, toLocalDateKey } from '../../engine/schedule';
import { calculateWeeklyStreak } from '../../engine/standards';
import { formatWeight } from '../../engine/progression';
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
  weeklyInsight,
  localDay,
  dateLabel,
  dayNumber,
} from './dashboardData';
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

function preferences(key: string): Options {
  try {
    const o = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      flat: o.flat === true,
      female: o.female === true,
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
};

const periods = [7, 28, 90, 'all'] as const;
const label = (n: Period) => (n === 'all' ? 'Alle' : n + ' Tage');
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

export default function Dashboard({
  settings,
  logs,
  metrics,
  exercises,
  templates,
  showStrength,
  showHistory,
  forcedFemale,
}: Props) {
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
  const [sheet, open] = useState<'period' | 'weeks' | 'body' | 'measures' | null>(null);
  const [bodyTab, setBodyTab] = useState<'weight' | CircumferenceKey>('weight');
  const [padMeasure, setPadMeasure] = useState<CircumferenceKey | null>(null);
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

  const {
    record,
    recent,
    summary,
    previous,
    liftDetails,
    weeks,
    totalSessions,
    days,
    trainingDays,
  } = useMemo(
    () => dashboardData(logs, exercises, today, period),
    [logs, exercises, today, period],
  );
  const { weight, byMeasure } = useMemo(
    () => measurements(metrics, today, period),
    [metrics, today, period],
  );
  const goal = useMemo(
    () => computeWeeklySchedule({ ...settings, templates, logs }).weekTarget,
    [settings, templates, logs, today],
  );
  const streak = useMemo(() => calculateWeeklyStreak(logs).streakWeeks, [logs, today]);

  const completedThisWeek = weeks[0]?.count ?? 0;
  const weekSets = weeks[0]?.sets ?? 0;
  const goalReached = goal > 0 && completedThisWeek >= goal;
  const insight = useMemo(
    () =>
      weeklyInsight({
        recent,
        summary,
        goal,
        completedThisWeek,
        weekSets,
        period,
        totalSessions,
        today,
      }),
    [recent, summary, goal, completedThisWeek, weekSets, period, totalSessions, today],
  );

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

  const saveCircumference = async (mKey: CircumferenceKey, val: number) => {
    if (isDemo || val <= 0) return;
    const todayKey = toLocalDateKey(new Date());
    const existing = metrics.find((m) => m.date === todayKey);
    const patch: Partial<BodyMetric> =
      mKey === 'waist'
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
          {dateLabel(start)} – {dateLabel(today)} · {dayText(trainingDays)}
        </small>
        <button type="button" className="range" onClick={() => open('period')}>
          {label(period)} <ChevronDown size={16} />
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
              {goalReached ? 'Ziel erreicht' : goal > 0 ? 'Wochenziel' : 'Diese Woche'}
            </strong>
            <small>
              {streak > 0
                ? `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} Serie`
                : 'Wochenverlauf'}{' '}
              <ChevronRight size={14} />
            </small>
          </span>
        </button>

        <p className="week-insight">{insight}</p>

        {record && (
          <button
            type="button"
            className="progress-highlight"
            aria-label={`Rekord: ${record.exerciseName}, ${formatWeight(record.sets[0].weightKg)} kg × ${record.sets[0].reps}`}
            onClick={() => showStrength(record.exerciseId)}
          >
            <Award size={16} className="best" aria-hidden="true" />
            <MarqueeText text={record.exerciseName.replace(/ am Gerät$/, '')} />
            <span className="record-value best">
              {formatWeight(record.sets[0].weightKg)} kg × {record.sets[0].reps}
            </span>
            <ChevronRight size={16} />
          </button>
        )}
      </section>

      {/* 3D Muscle Atlas (shared CC0 male/female + Thermal Heatmap + Balance Capsule) */}
      <AtlasContext.Provider
        value={{
          flat: options.flat,
          female: forcedFemale ?? options.female,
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
        />
      </AtlasContext.Provider>

      {/* Strength Progression */}
      <section className="panel apple-surface data-panel">
        <h2>Kraftentwicklung</h2>
        <small>Erster Arbeitssatz je Übung · zuletzt erfasst</small>
        {!visibleLifts.length && (
          <p className="dash-note">Noch keine vergleichbaren Übungen im Zeitraum.</p>
        )}
        {visibleLifts.map((item) => {
          const lastSet = item.entry.sets[0];
          const unit = exercises.get(item.entry.exerciseId)?.weightUnit;
          const unitHint =
            unit === 'assisted'
              ? ' · Unterstützung'
              : unit === 'per_hand'
                ? ' · Je Hand'
                : unit === 'bodyweight_plus'
                  ? ' · Zusatzgewicht'
                  : '';
          return (
            <button
              type="button"
              className="lift-line"
              key={item.entry.exerciseId}
              onClick={() => showStrength(item.entry.exerciseId)}
            >
              <span>
                {item.entry.exerciseName}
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
            {more ? 'Weniger anzeigen' : `Alle ${liftDetails.length} Übungen anzeigen`}
          </button>
        )}
      </section>

      {/* Body Values (weight + customizable gender-neutral circumferences) */}
      <section className="panel apple-surface data-panel">
        <div className="between">
          <h2>Körperwerte</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!isDemo && !options.hidden && (
              <button
                type="button"
                className="text"
                onClick={() => open('measures')}
                aria-label="Maße wählen"
              >
                <SlidersHorizontal size={15} />
                Maße
              </button>
            )}
            <button
              type="button"
              className="text"
              aria-label={options.hidden ? 'Körperwerte einblenden' : 'Körperwerte ausblenden'}
              aria-expanded={!options.hidden}
              onClick={() => update({ hidden: !options.hidden })}
            >
              {options.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
              {options.hidden ? 'Anzeigen' : 'Ausblenden'}
            </button>
          </div>
        </div>
        {options.hidden ? (
          <small>Ausgeblendet</small>
        ) : hasAnyMetrics || !isDemo ? (
          <>
            <small>
              {hasAnyMetrics
                ? `Stand ${Number.isFinite(latestMetricDay) ? dateLabel(latestMetricDay) : dateLabel(today)} · Tippe für Verlauf`
                : 'Tippe auf ein Maß, um den ersten Wert einzutragen.'}
            </small>
            <div className="checkins">
              <button
                type="button"
                className="checkin-card"
                disabled={!weightPoints.length}
                onClick={() => {
                  setBodyTab('weight');
                  open('body');
                }}
              >
                <span className="checkin-head">
                  <small>Gewicht · 7-Tage-Ø</small>
                  {weightPoints.length > 0 && <ChevronRight size={14} />}
                </span>
                <strong>
                  {weightPoints.length ? `${fmt(weightPoints.at(-1)!.trend!)} kg` : '–'}
                </strong>
                <Sparkline
                  points={weightPoints.map((p) => ({ date: p.date, value: p.trend ?? p.value }))}
                />
                <small>
                  {weightDelta !== null ? (
                    <>{renderDelta(weightDelta)} kg zur Vorwoche</>
                  ) : weightPoints.length ? (
                    'Noch kein Wochenvergleich'
                  ) : (
                    'Keine Messung'
                  )}
                </small>
              </button>

              {activeMeasures.map((mKey) => {
                const pts = measurePoints[mKey];
                const meta = CIRCUMFERENCE_META[mKey];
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
                      <small>{meta.shortLabel}</small>
                      <ChevronRight size={14} />
                    </span>
                    <strong>{pts.length ? `${fmt(pts.at(-1)!.value)} cm` : '–'}</strong>
                    <small>
                      {delta !== null ? (
                        <>
                          {renderDelta(delta)} cm seit {dateLabel(pts[0].day)}
                        </>
                      ) : pts.length ? (
                        `Stand ${dateLabel(pts.at(-1)!.day)}`
                      ) : (
                        'Alle 2–4 Wo.'
                      )}
                    </small>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <small>Keine Messungen im Zeitraum.</small>
        )}
      </section>

      <button type="button" className="text history-link" onClick={showHistory}>
        Zur gesamten Historie <ChevronRight size={16} />
      </button>

      {/* Period Picker Sheet */}
      {sheet === 'period' && (
        <Sheet title="Zeitraum" onClose={close}>
          <p>
            Gilt für Atlas, Rekorde, Übungsauswahl und Körperwerte. Das Wochenziel bleibt aktuell.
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
                <span>{n === 'all' ? 'Gesamtverlauf (Alle)' : `Letzte ${n} Tage`}</span>
                {n === period && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {/* Weeks History Sheet */}
      {sheet === 'weeks' && (
        <Sheet title="Wochenverlauf" onClose={close}>
          <small>
            {streak > 0
              ? `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} Serie · `
              : ''}
            {totalSessions} Einheiten gesamt. Das Wochenziel gilt für die laufende Woche.
          </small>
          <div className="list">
            {weeks.map((w, i) => (
              <div className="row" key={w.start}>
                <span>
                  {i ? `${dateLabel(w.start)} – ${dateLabel(w.start + 6)}` : 'Diese Woche'}
                  <small>{w.sets === 1 ? '1 Satz' : `${w.sets} Sätze`}</small>
                </span>
                <b>
                  {w.count}
                  {!i && goal > 0 ? ` / ${goal}` : ''} Einh.
                </b>
              </div>
            ))}
          </div>
          <button type="button" className="primary" onClick={close}>
            Fertig
          </button>
        </Sheet>
      )}

      {/* Configure Optional Circumference Measures */}
      {sheet === 'measures' && (
        <Sheet title="Maße wählen" onClose={close}>
          <p>
            Aktiviere nur die Umfänge, die du wirklich alle 2–4 Wochen messen willst. Das erste
            gewählte Maß erscheint auch im Check-In auf der Startseite.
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
                    {meta.label}
                    <small>{meta.tip}</small>
                  </span>
                  {active && <Check size={18} />}
                </button>
              );
            })}
          </div>
          <button type="button" className="primary" onClick={close}>
            Fertig
          </button>
        </Sheet>
      )}

      {/* Body Values Detail Sheet (Apple Health SVG Chart) */}
      {sheet === 'body' && (
        <Sheet title="Körperwerte" onClose={close}>
          <small>
            {period === 'all' ? 'Gesamtverlauf' : `Letzte ${period} Tage`} ·{' '}
            {activeBodyPoints.length === 1 ? '1 Messung' : `${activeBodyPoints.length} Messungen`}
          </small>
          <div
            className="plot-pick"
            role="group"
            aria-label="Messwert"
            style={{ flexWrap: 'wrap' }}
          >
            <button
              type="button"
              aria-pressed={bodyTab === 'weight'}
              onClick={() => setBodyTab('weight')}
            >
              Gewicht
            </button>
            {activeMeasures.map((mKey) => (
              <button
                key={mKey}
                type="button"
                aria-pressed={bodyTab === mKey}
                onClick={() => setBodyTab(mKey)}
              >
                {CIRCUMFERENCE_META[mKey].shortLabel}
              </button>
            ))}
          </div>
          {bodyTab !== 'weight' && (
            <small className="plot-footnote">
              Messhinweis: {CIRCUMFERENCE_META[bodyTab].tip}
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
                  {activeBodyUnit} seit {dateLabel(activeBodyFirst.day)}
                  {bodyTab === 'weight' ? ' (7-Tage-Ø)' : ''}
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
                    ? 'Linie: gleitender 7-Tage-Durchschnitt · Punkte: Einzelmessungen.'
                    : 'Gleitender 7-Tage-Durchschnitt (glättet tägliche Schwankungen).'}
                </small>
              )}
            </div>
          ) : (
            <p className="dash-note">
              Für eine Kurve brauchst du mindestens zwei Messungen im Zeitraum.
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
              Wert heute eintragen
            </button>
          )}
          {activeBodyPoints.length > 0 && (
            <div className="list">
              {[...activeBodyPoints]
                .reverse()
                .slice(0, 14)
                .map((p) => (
                  <div className="row" key={p.date}>
                    <span>{new Date(p.date + 'T12:00:00').toLocaleDateString('de-DE')}</span>
                    <b>
                      {fmt(p.value)} {activeBodyUnit}
                    </b>
                  </div>
                ))}
            </div>
          )}
          <button type="button" className="primary" onClick={close}>
            Fertig
          </button>
        </Sheet>
      )}

      <NumberPadSheet
        open={padMeasure !== null}
        title={
          padMeasure
            ? `${CIRCUMFERENCE_META[padMeasure].label} (${CIRCUMFERENCE_META[padMeasure].tip})`
            : ''
        }
        unitLabel="cm"
        initialValue={
          padMeasure ? measurePoints[padMeasure].at(-1)?.value ?? 85 : 85
        }
        quickAdds={[0.5, 1, 2]}
        onConfirm={(val) => {
          if (padMeasure) void saveCircumference(padMeasure, val);
        }}
        onClose={() => setPadMeasure(null)}
      />
    </div>
  );
}
