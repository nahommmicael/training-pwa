import { HistorySwipe, confirmedLog } from './HistorySwipe';
import { haptics } from '../../engine/haptics';
import { strengthReference } from '../../engine/strengthReference';
import Dexie from 'dexie';
import { flushSQLiteWriteQueue, getActiveSQLiteDriver } from '../../db/sqliteStorage';
import { hasAccess } from '../../engine/releaseAccess';
import { usePro } from '../../engine/storekit/ProProvider';
import { useTabValue } from '../../engine/navigation';
import { isWorking, setCaption } from '../../engine/setDetails';
import type { LoggedSet } from '../../types/training';
import { useWeightData } from '../WeightProvider';
import { saveBodyMetric } from '../../db/saveBodyMetric';
import { PREVIEW_SANDBOX_ENABLED, type PreviewHealthMode } from '../../config/previewFlags';
import { MotionDisclosure } from '../ui/MotionDisclosure';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { resolveAtlasBodyForm, type AtlasBodyForm } from '../../../shared/atlas/bodyModel';
import {
  Activity,
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { blockPhaseLabel, evaluateBlockProgress } from '../../engine/trainingBlock';
import { db } from '../../db/database';
import {
  calculateE1Rm,
  calibrateStartWeight,
  evaluateExercisePlateau,
} from '../../engine/progression';
import {
  calculateRolling7DayWeight,
  calculateWaistDelta,
  evaluateRecompStatus,
} from '../../engine/recomp';
import {
  formatCardioBrief,
  formatCardioMetricsInline,
  getCardioMachineName,
} from '../../engine/cardio';
import { rankExercisesBySearch } from '../../engine/exerciseSearch';
import {
  calculateMuscleGroupLevels,
  evaluateStrengthLevel,
} from '../../engine/standards';
import {
  computeSetVolumeKg,
  getHistoryForExercise,
  getLatestUserBodyweightKg,
} from '../../engine/workoutActions';
import {
  type BodyMetric, type AppSettings,
  type Exercise,
  type TrainingPlan,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import {
  StrengthTierBar,
  StrengthTierPill,
} from '../ui/StrengthTierBar';

import { bestWorkingSet, profileRows } from './dashboardData';
import {
  HISTORY_SHEET_CHUNK_SIZE,
  INLINE_HISTORY_LIMIT,
  computeScrollTargetTop,
  consumeStrengthFocusJump,
  createStrengthFocusJump,
  filterStrengthSeriesByRange,
  getInlineHistorySlice,
  groupSessionsByMonth,
  shouldShowChartRangeControl,
  shouldShowIndividualChartDots,
  type StrengthChartRange,
} from './exerciseHistory';
import { hapticSelection } from '../../engine/nativeBridge';
import { buildDemoProfile, type DemoProfileKind } from './demoProfiles';
import {
  getMuscleLabel,
  localizeExerciseName,
  localizeTemplateText,
  localizeTierLabel,
  useI18n,
} from '../../i18n';
import { getAppScrollContainer, scrollAppToTop } from '../../engine/scroll';
const Dashboard = React.lazy(() => import('./Dashboard'));
interface ProgressViewProps {
  settings: AppSettings;
  includeLegacy: boolean;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  exercises: Exercise[];
  exercisesMap: Map<string, Exercise>;
  templates: WorkoutTemplate[];
  forcedPrestigeTier?: number | null;
  prestigeWaveTrigger?: number;
  veinIntensity?: number;
  surfaceRoughness?: number;
  surfaceContrast?: number;
  demoMode?: DemoProfileKind;
  onChangeDemoMode?: (mode: DemoProfileKind) => void;
  bodyForm: AtlasBodyForm;
  forcedBodyModel?: 'male' | 'female';
  forcedAtlasMode?: 'volume' | 'recovery';
  overrideLogs?: WorkoutLog[] | null;
  healthPreviewMode?: PreviewHealthMode;
  activePlan?: TrainingPlan | null;
  atlasPaused?: boolean;
  onOpenPlanVolume?: () => void;
  onOpenPlan?: () => void;
  onOpenBlockInPlan?: () => void;
  onChooseLowSleep?: () => void;
}

type Segment = 'overview' | 'strength' | 'history';

const SEGMENTS: Array<[Segment, string]> = [
  ['overview', 'Überblick'],
  ['strength', 'Kraft'],
  ['history', 'Historie'],
];

export const ProgressView: React.FC<ProgressViewProps> = ({
  logs: allLogs,
  bodyMetrics: allMetrics,
  settings,
  includeLegacy,
  exercises,
  exercisesMap,
  templates,
  forcedPrestigeTier = null,
  prestigeWaveTrigger = 0,
  veinIntensity = 0.25,
  surfaceRoughness = 0.5,
  surfaceContrast = 1.0,
  demoMode: controlledDemoMode,
  onChangeDemoMode,
  bodyForm,
  forcedBodyModel,
  forcedAtlasMode,
  overrideLogs = null,
  healthPreviewMode,
  activePlan,
  atlasPaused,
  onOpenPlanVolume,
  onOpenPlan,
  onOpenBlockInPlan,
  onChooseLowSleep,
}) => {
  const { m, language, locale, massUnit, weightText: formatWeight, displayWeight } = useI18n();
  const isEn = language === 'en';
  const formatDate = (tsOrDate: number | string) => {
    const d =
      typeof tsOrDate === 'number' ? new Date(tsOrDate) : new Date(tsOrDate + 'T12:00:00');
    return d.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  };
  const segments: Array<[Segment, string]> =
    language === 'en'
      ? [
          ['overview', 'Overview'],
          ['strength', 'Strength'],
          ['history', 'History'],
        ]
      : SEGMENTS;
  const profile = settings.activeProfileId;
  const logs = useMemo(
    () => profileRows(allLogs, profile, includeLegacy),
    [allLogs, profile, includeLegacy],
  );
  const bodyMetrics = useMemo(
    () => profileRows(allMetrics, profile, includeLegacy),
    [allMetrics, profile, includeLegacy],
  );
  const pro = usePro();
  const [requestedSegment, setSegment] = useTabValue<Segment>('segment', 'overview');
  const segment = hasAccess(pro.isPro, 'analysis') ? requestedSegment : 'history';
  const [historyPeriod, setHistoryPeriod] = useTabValue<7 | 28 | 90 | 'all'>('historyPeriod', 'all');
  const [localDemoMode, setLocalDemoMode] = useState<DemoProfileKind>('real');
  const demoMode = PREVIEW_SANDBOX_ENABLED ? controlledDemoMode ?? localDemoMode : 'real';
  const setDemoMode = onChangeDemoMode ?? setLocalDemoMode;
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const demoData = useMemo(
    () => (!PREVIEW_SANDBOX_ENABLED || demoMode === 'real' ? null : buildDemoProfile(demoMode, exercisesMap)),
    [demoMode, exercisesMap],
  );
  const isPreviewReadOnly = demoMode !== 'real' || overrideLogs !== null;
  const activeLogs = overrideLogs !== null ? overrideLogs : demoData ? demoData.logs : logs;
  const activeMetrics = demoData ? demoData.metrics : bodyMetrics;
  const calibrationBodyForm = resolveAtlasBodyForm(bodyForm, forcedBodyModel, demoMode);
  const isFemaleScale = calibrationBodyForm === 'female';
  const filteredHistoryLogs = useMemo(() => {
    const base = [...activeLogs].sort((a, b) => b.finishedAt - a.finishedAt);
    if (historyPeriod === 'all') return base;
    const cutoff = Date.now() - historyPeriod * 86400000;
    return base.filter((l) => l.finishedAt >= cutoff);
  }, [activeLogs, historyPeriod]);
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );
  const [dayFilter, setDayFilter] = useTabValue<string>('dayFilter', sortedTemplates[0]?.id ?? 'all');
  useEffect(() => {
    if (!sortedTemplates.some((t) => t.id === dayFilter) && dayFilter !== 'all') {
      setDayFilter(sortedTemplates[0]?.id ?? 'all');
    }
  }, [sortedTemplates, dayFilter]);
  const [selectedExerciseId, setSelectedExerciseId] = useTabValue<string>('selectedExerciseId', 'incline_chest_press');
  const [pendingFocusExerciseId, setPendingFocusExerciseId] = useTabValue<string | null>('pendingFocusExerciseId', null);
  const [highlightedExerciseId, setHighlightedExerciseId] = useState<string | null>(null);
  const exerciseRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const highlightTimerRef = useRef<number | null>(null);
  const [historySheetExerciseId, setHistorySheetExerciseId] = useState<string | null>(null);
  const [historySheetLimit, setHistorySheetLimit] = useState<number>(HISTORY_SHEET_CHUNK_SIZE);
  const [strengthQuery, setStrengthQuery] = useTabValue<string>('strengthQuery', '');
  const [swipedId, setSwipedId] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  useEffect(() => { setSwipedId(undefined); }, [segment, historyPeriod, demoMode]);
  const [deleteId, confirmDelete] = useState<string>();
  const [selectedLog, setSelectedLog] = useState<WorkoutLog | null>(null);
  const [metricPad, setMetricPad] = useState<'weight' | 'waist' | null>(null);
  const [editSetState, setEditSetState] = useState<{
    logId: string;
    entryIdx: number;
    setIdx: number;
    field: 'weight' | 'reps';
    value: number;
    title: string;
  } | null>(null);

  const segmentIndex = SEGMENTS.findIndex(([id]) => id === segment);

  const weights = useWeightData(activeMetrics, isPreviewReadOnly);
  const userBw = weights.latest && weights.latest.weightKg > 35
    ? weights.latest.weightKg
    : getLatestUserBodyweightKg(activeMetrics, calibrationBodyForm);
  const weightStats = useMemo(() => calculateRolling7DayWeight(weights.chart), [weights.chart]);
  const waistStats = useMemo(() => calculateWaistDelta(activeMetrics), [activeMetrics]);
  const muscleRankings = useMemo(
    () => calculateMuscleGroupLevels(activeLogs, exercises, userBw, isFemaleScale, calibrationBodyForm),
    [activeLogs, exercises, userBw, isFemaleScale, calibrationBodyForm],
  );
  const overallStrengthTrendPct = useMemo(() => {
    const pcts: number[] = [];
    for (const ex of exercises) {
      const hist = getHistoryForExercise(ex.id, activeLogs);
      if (hist.length >= 2) {
        const latest = hist[0].bestE1Rm;
        const first = hist[hist.length - 1].bestE1Rm;
        if (first > 0) {
          pcts.push(((latest - first) / first) * 100);
        }
      }
    }
    if (pcts.length === 0) return null;
    return pcts.reduce((a, b) => a + b, 0) / pcts.length;
  }, [exercises, activeLogs]);

  const recompEval = useMemo(
    () =>
      evaluateRecompStatus({
        weightDeltaKg: weightStats.weeklyDeltaKg,
        waistDeltaCm: waistStats.deltaCm,
        strengthTrendPct: overallStrengthTrendPct,
        lang: language,
        displayUnit: massUnit,
      }),
    [weightStats.weeklyDeltaKg, waistStats.deltaCm, overallStrengthTrendPct, language, massUnit],
  );

  // Day-filtered exercises for zero-dropdown Kraft view (exercises with logged data first on "All")
  const filteredExercises = useMemo(() => {
    if (dayFilter === 'all') {
      return rankExercisesBySearch(
        exercises,
        strengthQuery,
        (e) => localizeExerciseName(e.id, e.name, language),
        (e) => getMuscleLabel(e.primaryMuscle, language),
        (a, b) => {
          const aHas = getHistoryForExercise(a.id, activeLogs).length > 0 ? 1 : 0;
          const bHas = getHistoryForExercise(b.id, activeLogs).length > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
          return localizeExerciseName(a.id, a.name, language).localeCompare(
            localizeExerciseName(b.id, b.name, language),
          );
        },
      );
    }
    const tpl = sortedTemplates.find((t) => t.id === dayFilter);
    if (!tpl) return exercises;
    const list: Exercise[] = [];
    for (const slot of tpl.slots) {
      const ex = exercisesMap.get(slot.primaryExerciseId);
      if (ex && !list.some((x) => x.id === ex.id)) list.push(ex);
    }
    return list;
  }, [dayFilter, sortedTemplates, exercisesMap, exercises, strengthQuery, activeLogs, language]);

  // One-shot smooth scroll + focus impulse when jumping from a Dashboard PR/lift into Kraft.
  useEffect(() => {
    if (segment !== 'strength' || !pendingFocusExerciseId) return;
    const { targetExerciseId, nextPendingFocusExerciseId } = consumeStrengthFocusJump({
      segment,
      pendingFocusExerciseId,
      visibleExerciseIds: filteredExercises.map((e) => e.id),
    });
    if (!targetExerciseId) {
      setPendingFocusExerciseId(nextPendingFocusExerciseId);
      return;
    }

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        setPendingFocusExerciseId(nextPendingFocusExerciseId);

        const el = exerciseRowRefs.current.get(targetExerciseId);
        if (!el) return;
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const scroller = getAppScrollContainer();
        const computedMarginTop = parseFloat(getComputedStyle(el).scrollMarginTop);
        const offsetPx =
          Number.isFinite(computedMarginTop) && computedMarginTop > 0
            ? computedMarginTop
            : 24;

        if (scroller) {
          const elRect = el.getBoundingClientRect();
          const scrollerRect = scroller.getBoundingClientRect();
          const top = computeScrollTargetTop({
            elementTop: elRect.top,
            containerTop: scrollerRect.top,
            containerScrollTop: scroller.scrollTop,
            offsetPx,
          });
          scroller.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
        } else {
          el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        }

        hapticSelection();
        setHighlightedExerciseId(targetExerciseId);
        if (highlightTimerRef.current !== null) {
          window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
          setHighlightedExerciseId((curr) => (curr === targetExerciseId ? null : curr));
          highlightTimerRef.current = null;
        }, 1250);
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [segment, pendingFocusExerciseId, filteredExercises]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const activeExercise = selectedExerciseId
    ? filteredExercises.find((e) => e.id === selectedExerciseId) ??
      exercisesMap.get(selectedExerciseId)
    : undefined;

  const exerciseStrengthSeries = useMemo(() => {
    if (!activeExercise) return [];
    const chronological = [...activeLogs]
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .flatMap((log) =>
        log.entries
          .filter((e) => e.exerciseId === activeExercise.id && e.sets.some(isWorking))
          .map((entry) => ({
            date: log.finishedAt,
            entry,
            maxWeight:
              activeExercise.weightUnit === 'assisted'
                ? Math.min(...entry.sets.filter(isWorking).map((s) => s.weightKg))
                : Math.max(...entry.sets.filter(isWorking).map((s) => s.weightKg)),
            bestE1Rm:
              entry.bestE1Rm ||
              Math.max(
                ...entry.sets.filter(isWorking).map((s) =>
                  calculateE1Rm(s.weightKg, s.reps, {
                    weightUnit: activeExercise.weightUnit,
                    userBodyweightKg: userBw,
                    bodyweightFactor: activeExercise.bodyweightFactor,
                    isTimeBased: activeExercise.isTimeBased,
                  }),
                ),
              ),
          })),
      );
    return chronological;
  }, [activeExercise, activeLogs, userBw]);

  const historySheetExercise = historySheetExerciseId
    ? exercisesMap.get(historySheetExerciseId)
    : undefined;

  const historySheetSeries = useMemo(() => {
    if (!historySheetExercise) return [];
    if (activeExercise && activeExercise.id === historySheetExercise.id) {
      return exerciseStrengthSeries;
    }
    return [...activeLogs]
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .flatMap((log) =>
        log.entries
          .filter((e) => e.exerciseId === historySheetExercise.id && e.sets.some(isWorking))
          .map((entry) => ({
            date: log.finishedAt,
            entry,
            maxWeight:
              historySheetExercise.weightUnit === 'assisted'
                ? Math.min(...entry.sets.filter(isWorking).map((s) => s.weightKg))
                : Math.max(...entry.sets.filter(isWorking).map((s) => s.weightKg)),
            bestE1Rm:
              entry.bestE1Rm ||
              Math.max(
                ...entry.sets.filter(isWorking).map((s) =>
                  calculateE1Rm(s.weightKg, s.reps, {
                    weightUnit: historySheetExercise.weightUnit,
                    userBodyweightKg: userBw,
                    bodyweightFactor: historySheetExercise.bodyweightFactor,
                    isTimeBased: historySheetExercise.isTimeBased,
                  }),
                ),
              ),
          })),
      );
  }, [historySheetExercise, activeExercise, exerciseStrengthSeries, activeLogs, userBw]);

  const activeExerciseHistoryNewest = useMemo(
    () => (activeExercise ? getHistoryForExercise(activeExercise.id, activeLogs) : []),
    [activeExercise, activeLogs],
  );
  const activePlateau = useMemo(
    () =>
      activeExercise?.isTimeBased
        ? { isPlateau: false, sessionsCount: 0, scope: 'same_context' as const }
        : evaluateExercisePlateau(
            activeExerciseHistoryNewest,
            activeExercise?.weightUnit ?? 'total',
            userBw,
            { bodyweightFactor: activeExercise?.bodyweightFactor },
          ),
    [activeExerciseHistoryNewest, activeExercise, userBw],
  );

  const saveMetricToday = async (field: 'weight' | 'waist', val: number) => {
    if (isPreviewReadOnly) return;
    await saveBodyMetric(settings.activeProfileId, field, val, weights.write);
  };

  const handleEditLoggedSet = async (val: number) => {
    if (!pro.isPro || isPreviewReadOnly || !editSetState) return;
    const targetLog = logs.find((l) => l.id === editSetState.logId);
    if (!targetLog) return;

    const updatedEntries = targetLog.entries.map((entry, eIdx) => {
      if (eIdx !== editSetState.entryIdx) return entry;
      const ex = exercisesMap.get(entry.exerciseId);
      const updatedSets = entry.sets.map((s, sIdx) => {
        if (sIdx !== editSetState.setIdx) return s;
        return editSetState.field === 'weight'
          ? { ...s, weightKg: val }
          : { ...s, reps: Math.max(1, Math.round(val)) };
      });
      const bestE1Rm = Math.max(
        0,
        ...updatedSets.filter(isWorking).map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: ex?.weightUnit,
            userBodyweightKg: userBw,
            bodyweightFactor: ex?.bodyweightFactor,
            isTimeBased: ex?.isTimeBased,
          }),
        ),
      );
      return { ...entry, sets: updatedSets, bestE1Rm };
    });

    let totalVolumeKg = 0;
    let totalSets = 0;
    for (const entry of updatedEntries) {
      const ex = exercisesMap.get(entry.exerciseId);
      for (const s of entry.sets.filter(isWorking)) {
        totalVolumeKg += computeSetVolumeKg({
          weightKg: s.weightKg,
          reps: s.reps,
          exercise: ex,
          userBodyweightKg: userBw,
        });
        totalSets += 1;
      }
    }

    const updatedLog: WorkoutLog = {
      ...targetLog,
      entries: updatedEntries,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalSets,
    };
    await db.workoutLogs.put(updatedLog);
    setSelectedLog(updatedLog);
  };

  const handleDeleteLog = async (logId: string) => {
    if (isPreviewReadOnly || !hasAccess(pro.isPro, 'delete')) return;
    if (deleting || !confirmedLog(deleteId, logId)) return;
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await db.transaction('rw', db.workoutLogs, async () => {
        const driver = getActiveSQLiteDriver();
        if (driver) {
          // Confirm the native commit before dropping the live row. The mirror hook is idempotent.
          await Dexie.waitFor(flushSQLiteWriteQueue(driver));
          await Dexie.waitFor(driver.writeBatch({ ops: [{ table: 'workoutLogs', op: 'delete', key: logId }] }));
        }
        await db.workoutLogs.delete(logId);
      });
      setSelectedLog(null);
      confirmDelete(undefined);
    } catch { setDeleteFailed(true); }
    finally { setDeleting(false); }
  };

  return (
    <div className="app-tab-page mx-auto max-w-md px-4 pt-safe pb-28 space-y-3">
      <header data-motion-header className="flex items-center justify-between gap-2 pt-1 cascade-1">
        <h1 className="text-[32px] font-bold tracking-[-0.04em] text-white leading-tight">
          {language === 'en' ? 'Progress' : 'Fortschritt'}
        </h1>
        {PREVIEW_SANDBOX_ENABLED && (
        <button
          type="button"
          aria-haspopup="dialog"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.06] px-3 text-[12px] font-medium text-white active:opacity-75"
          onClick={() => setViewMenuOpen(true)}
        >
          <span>
            {demoMode === 'male'
              ? language === 'en'
                ? 'Demo · Male'
                : 'Demo · Mann'
              : demoMode === 'female'
                ? language === 'en'
                  ? 'Demo · Female'
                  : 'Demo · Frau'
                : language === 'en' ? 'View' : 'Ansicht'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
        </button>
        )}
      </header>

      {/* Labor-Style Sliding Pill Segmented Control */}
      <SlidingSegmentedControl
        index={segmentIndex}
        count={3}
        label="Verlauf"
        role="group"
        className="relative grid grid-cols-3 rounded-full border border-white/[0.09] bg-black/55 p-1 cascade-1"
        pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-[#23262e] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
        pillStyle={{
}}>
        {segments.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={segment === id}
            onClick={() => hasAccess(pro.isPro, id === 'history' ? 'history' : 'analysis') ? setSegment(id) : pro.openPaywall()}
            className={`relative z-10 min-h-11 rounded-full text-[13px] font-semibold transition-colors ${
              segment === id ? 'text-white' : 'text-ink-secondary'
            }`}
          >
            {label}
          </button>
        ))}
      </SlidingSegmentedControl>

      {segment === 'overview' && (
        <React.Suspense fallback={<p role="status">{isEn ? 'Loading overview…' : 'Übersicht lädt …'}</p>}>
          <Dashboard
            previewReadOnly={isPreviewReadOnly}
            recompInsight={{ title: recompEval.title, detail: recompEval.detail }}
            logs={activeLogs}
            metrics={activeMetrics}
            healthLogs={logs}
            healthMetrics={bodyMetrics}
            healthPreviewMode={PREVIEW_SANDBOX_ENABLED ? healthPreviewMode : 'off'}
            activePlan={activePlan}
            atlasPaused={atlasPaused}
            onOpenPlanVolume={!isPreviewReadOnly ? onOpenPlanVolume : undefined}
            onOpenPlan={onOpenPlan}
            onOpenBlockInPlan={onOpenBlockInPlan}
            onChooseLowSleep={onChooseLowSleep}
            exercises={exercisesMap}
            templates={sortedTemplates}
            settings={settings}
            forcedFemale={
              forcedBodyModel === 'female'
                ? true
                : forcedBodyModel === 'male'
                  ? false
                  : demoMode === 'female'
                    ? true
                    : demoMode === 'male'
                      ? false
                      : undefined
            }
            female={isFemaleScale}
            bodyForm={calibrationBodyForm}
            forcedPrestigeTier={forcedPrestigeTier}
            prestigeWaveTrigger={prestigeWaveTrigger}
            veinIntensity={veinIntensity}
            surfaceRoughness={surfaceRoughness}
            surfaceContrast={surfaceContrast}
            forcedAtlasMode={forcedAtlasMode}
            showStrength={(id) => {
              const jump = createStrengthFocusJump(id);
              setDayFilter(jump.dayFilter);
              setStrengthQuery(jump.strengthQuery);
              setSelectedExerciseId(jump.selectedExerciseId);
              setPendingFocusExerciseId(jump.pendingFocusExerciseId);
              setSegment(jump.segment);
              scrollAppToTop('auto');
            }}
            showHistory={() => {
              setSegment('history');
              scrollAppToTop('auto');
            }}
          />
          {!isPreviewReadOnly &&
            onOpenBlockInPlan &&
            activePlan?.activeBlock?.status === 'active' &&
            (() => {
              const blk = activePlan.activeBlock;
              const prog = evaluateBlockProgress({
                block: blk,
                logs: activeLogs,
                profileId: activePlan.profileId,
              });
              return (
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    onOpenBlockInPlan();
                  }}
                  className="apple-surface w-full rounded-[22px] px-4 py-3 min-h-11 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Layers
                      className="h-4 w-4 shrink-0"
                      style={{
                        color:
                          blk.currentPhase === 'deload' ? '#FF9F0A' : 'var(--app-action)',
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-semibold text-white truncate">
                        {blk.name}
                      </span>
                      <span className="block text-[11.5px] text-ink-secondary tabular-nums">
                        {blockPhaseLabel(blk.currentPhase, language)} ·{' '}
                        {blk.currentPhase === 'deload'
                          ? `${prog.deloadCompletedSessions}/${prog.deloadTargetSessions}`
                          : `${prog.completedSessions}/${prog.targetSessions}`}{' '}
                        {isEn ? 'sessions' : 'Einheiten'}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                </button>
              );
            })()}
        </React.Suspense>
      )}
      {/* SEGMENT 1: OVERVIEW */}
      {segment === 'strength' && (
        <div className="space-y-4 animate-view-in">
          {!isPreviewReadOnly && !weights.latest && (
            <button type="button" className="min-h-11 w-full flex items-center justify-between gap-2 text-[13px] text-ink-secondary tabular-nums"
              onClick={() => setMetricPad('weight')}>
              <span>{isEn ? 'Reference weight' : 'Richtwert'} · {formatWeight(userBw)} {massUnit}</span>
              <span className="text-[var(--app-action)]">{isEn ? 'Add weight' : 'Gewicht eintragen'} ›</span>
            </button>
          )}
          {/* Kompakte Kraft-Übersicht */}
          {muscleRankings.ratedGroupsCount > 0 && (
            <section className="apple-surface rounded-[24px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium" style={{ color: 'var(--app-action)' }}>
                    {isEn ? 'Overall strength' : 'Gesamt-Kraftlevel'}
                  </p>
                  <p className="mt-1 text-[20px] font-bold text-white">
                    {localizeTierLabel(muscleRankings.overallTier.label, language)} ·{' '}
                    <span
                      className="tabular-nums"
                      style={{
                        color: 'color-mix(in srgb, var(--app-action) 65%, white)',
                        textShadow: '0 0 18px rgba(var(--app-action-rgb), 0.32)',
                      }}
                    >
                      Score {Math.round(muscleRankings.overallPct)}/100
                    </span>
                  </p>
                </div>
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'rgba(var(--app-action-rgb), 0.12)' }}
                >
                  <Trophy
                    className="h-5 w-5"
                    style={{ color: 'var(--app-action)' }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-x-2.5 gap-y-2.5">
                {muscleRankings.groups.map((g) => {
                  const enLabels: Record<string, string> = {
                    chest: 'Chest',
                    back: 'Back',
                    shoulders: 'Shoulders',
                    arms: 'Arms',
                    legs_glutes: 'Legs & Glutes',
                    core_calves: 'Core & Calves',
                  };
                  return (
                    <div key={g.id} className="space-y-1">
                      <span className="block truncate text-[11px] text-ink-secondary">
                        {isEn ? (enLabels[g.id] ?? g.label) : g.label}
                      </span>
                      <div className="h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                        {g.hasData && (
                          <div
                            className="h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={{
                              width: `${Math.max(6, g.progressPct)}%`,
                              background:
                                'linear-gradient(90deg, var(--app-action), color-mix(in srgb, var(--app-action) 65%, white))',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {sortedTemplates.map((tpl) => {
              const isSelected = dayFilter === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setDayFilter(tpl.id);
                    const firstSlot = tpl.slots[0]?.primaryExerciseId;
                    if (firstSlot) setSelectedExerciseId(firstSlot);
                  }}
                  className={`h-8 px-3.5 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                    isSelected ? 'bg-white text-black' : 'bg-[#18181B] text-ink-secondary'
                  }`}
                >
                  {localizeTemplateText(tpl.code, language)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`h-8 px-3.5 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                dayFilter === 'all' ? 'bg-white text-black' : 'bg-[#18181B] text-ink-secondary'
              }`}
            >
              {isEn ? 'All' : 'Alle'}
            </button>
          </div>

          {dayFilter === 'all' && (
            <input
              type="search"
              value={strengthQuery}
              onChange={(e) => setStrengthQuery(e.target.value)}
              placeholder={isEn ? 'Search exercise…' : 'Übung suchen…'}
              className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
            />
          )}

          {/* Apple Inset-Grouped Accordion List — tapping any exercise opens its strength details inline! */}
          <section className="apple-surface rounded-[24px] divide-y divide-white/[0.06] overflow-hidden cascade-1">
            {filteredExercises.map((ex) => {
              const hist = getHistoryForExercise(ex.id, activeLogs);
              const latest = hist[0];
              const isSelected = activeExercise?.id === ex.id;
              const bestSet = latest ? (bestWorkingSet(latest, ex) ?? latest.sets[0]) : undefined;
              const refWeight = bestSet
                ? bestSet.weightKg
                : calibrateStartWeight({
                    defaultStartKg: ex.defaultStartKg,
                    stepKg: ex.stepKg,
                    weightUnit: ex.weightUnit,
                    userBodyweightKg: userBw,
                    female: isFemaleScale,
                    bodyForm: calibrationBodyForm,
                    primaryMuscle: ex.primaryMuscle,
                  });
              const lvl = evaluateStrengthLevel({
                exercise: ex,
                weightKg: refWeight,
                reps: bestSet?.reps ?? 8,
                e1RmOverride: latest?.bestE1Rm,
                userBodyweightKg: userBw,
                female: isFemaleScale,
                bodyForm: calibrationBodyForm,
                lang: language,
                displayUnit: massUnit,
              });
              const reference = latest && bestSet ? strengthReference(ex.id, calibrationBodyForm, lvl.e1Rm, weights.latest?.weightKg) : undefined;
              const exSeries = isSelected ? exerciseStrengthSeries : [];
              const exPlateau = isSelected ? activePlateau.isPlateau : false;

              return (
                <div
                  key={ex.id}
                  ref={(node) => {
                    if (node) exerciseRowRefs.current.set(ex.id, node);
                    else exerciseRowRefs.current.delete(ex.id);
                  }}
                  data-strength-exercise-id={ex.id}
                  className={`scroll-mt-[calc(env(safe-area-inset-top,0px)+24px)] transition-shadow ${
                    highlightedExerciseId === ex.id ? 'omus-focus-pulse' : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() =>
                      setSelectedExerciseId(isSelected ? '' : ex.id)
                    }
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-white/[0.07]' : 'active:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-white [overflow-wrap:anywhere]">
                        {localizeExerciseName(ex.id, ex.name, language)}
                      </p>
                      <p className="text-[12px] text-ink-secondary tabular-nums mt-0.5">
                        {latest && bestSet
                          ? ex.isTimeBased
                            ? `${isEn ? 'Latest' : 'Aktuell'}: ${
                                bestSet.weightKg > 0
                                  ? `${formatWeight(bestSet.weightKg)} ${massUnit} × `
                                  : ''
                              }${bestSet.reps} ${isEn ? 'sec' : 'Sek.'}`
                            : `${isEn ? 'Latest' : 'Aktuell'}: ${formatWeight(bestSet.weightKg)} ${massUnit} × ${bestSet.reps}`
                          : refWeight > 0
                            ? `${isEn ? 'Start weight' : 'Startwert'}: ${formatWeight(refWeight)} ${massUnit}`
                            : m.workout.bodyweight}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {latest && !ex.isTimeBased ? (
                        <StrengthTierPill tier={lvl.tier} />
                      ) : (
                        <span className="rounded-full bg-white/[0.045] border border-white/[0.09] px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                          {ex.isTimeBased ? (isEn ? 'Time' : 'Zeit') : 'Start'}
                        </span>
                      )}
                      <ChevronRight
                        className={`h-4 w-4 transition-transform ${
                          isSelected ? 'text-white rotate-90' : 'text-ink-tertiary'
                        }`}
                      />
                    </div>
                  </button>

                  <MotionDisclosure open={isSelected}>
                    <div className="bg-black/30 px-4 pb-4 pt-3 space-y-3 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-medium text-ink-secondary">
                          {getMuscleLabel(ex.primaryMuscle, language)}
                        </p>
                        <TrendingUp
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--app-action)' }}
                        />
                      </div>

                      <div className="rounded-2xl bg-black/45 p-3 space-y-1">
                        <StrengthTierBar level={lvl} />
                        {reference !== undefined && <div className="pt-2">
                          <p className="text-sm font-semibold tabular-nums">{reference >= 80
                            ? `Top ≈ ${100 - reference} %`
                            : `${isEn ? 'Stronger than' : 'Stärker als'} ≈ ${reference} %`}</p>
                          <p className="text-xs text-ink-secondary">{isEn
                            ? 'Estimate from Strength Level lifter standards for this lift, relative to body weight. Capped at the top 5%.'
                            : 'Schätzung nach Strength Level für diese Übung bei Krafttrainierenden, relativ zum Körpergewicht. Obergrenze ist Top 5 %.'}</p>
                        </div>}
                        {exSeries.length === 0 && (
                          <p className="text-[11px] text-ink-tertiary pt-1">
                            {isEn
                              ? 'Preview based on your starting weight. Shows your real strength tier after your first session.'
                              : 'Vorschau mit deinem Startwert. Nach dem ersten Training siehst du hier deine echte Einstufung.'}
                          </p>
                        )}
                      </div>

                      {exPlateau && (
                        <div className="rounded-2xl bg-status-warn/12 px-3.5 py-2.5 text-[12px] text-status-warn flex items-center gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          {isEn
                            ? `${activePlateau.sessionsCount} regular sessions in the same context without load or rep gain.`
                            : `${activePlateau.sessionsCount} reguläre Einheiten im selben Kontext ohne Kraft- oder Wdh.-Plus.`}
                        </div>
                      )}

                      {exSeries.length > 0 && (
                        <>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="rounded-2xl bg-black/45 p-3">
                              <p className="text-[11px] text-ink-secondary">
                                {isEn ? 'Best e1RM (Epley)' : 'Bestes e1RM (Epley)'}
                              </p>
                              <p className="mt-1 text-[19px] font-semibold text-accent-green tabular-nums">
                                {formatWeight(
                                  Math.max(...exSeries.map((p) => p.bestE1Rm)),
                                )}{' '}
                                {massUnit}
                              </p>
                            </div>
                            <div className="rounded-2xl bg-black/45 p-3">
                              <p className="text-[11px] text-ink-secondary">
                                {ex.weightUnit === 'assisted'
                                  ? isEn
                                    ? 'Lowest assist'
                                    : 'Niedrigste Hilfe'
                                  : isEn
                                    ? 'Top weight'
                                    : 'Höchstes Gewicht'}
                              </p>
                              <p className="mt-1 text-[19px] font-semibold text-white tabular-nums">
                                {formatWeight(
                                  ex.weightUnit === 'assisted'
                                    ? Math.min(...exSeries.map((p) => p.maxWeight))
                                    : Math.max(...exSeries.map((p) => p.maxWeight)),
                                )}{' '}
                                {ex.weightUnit === 'assisted'
                                  ? m.workout.kgAssist.replace('kg', massUnit)
                                  : ex.weightUnit === 'per_hand'
                                    ? `${massUnit}/H`
                                    : massUnit}
                              </p>
                            </div>
                          </div>

                          {exSeries.length >= 2 && !ex.isTimeBased && (
                            <StrengthE1RmChart
                              key={ex.id}
                              points={exSeries}
                              isEn={isEn}
                            />
                          )}

                          {(() => {
                            const inlineSlice = getInlineHistorySlice(
                              exSeries,
                              INLINE_HISTORY_LIMIT,
                            );
                            const hasExplicitPr = exSeries.some((p) => Boolean(p.entry.isPr));
                            const peakE1Rm = Math.max(0, ...exSeries.map((p) => p.bestE1Rm));
                            return (
                              <div className="pt-1">
                                <div className="divide-y divide-white/[0.06]">
                                  {inlineSlice.items.map((item, idx) => {
                                    const showPr =
                                      Boolean(item.entry.isPr) ||
                                      (!hasExplicitPr &&
                                        !ex.isTimeBased &&
                                        exSeries.length >= 2 &&
                                        peakE1Rm > 0 &&
                                        item.bestE1Rm === peakE1Rm);
                                    return (
                                      <ExerciseHistoryRow
                                        key={`${item.date}_${idx}`}
                                        dateText={formatDate(item.date)}
                                        sets={item.entry.sets}
                                        isTimeBased={Boolean(ex.isTimeBased)}
                                        isPr={showPr}
                                        isEn={isEn}
                                        formatWeight={formatWeight}
                                      />
                                    );
                                  })}
                                </div>
                                {inlineSlice.hasMore && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHistorySheetLimit(HISTORY_SHEET_CHUNK_SIZE);
                                      setHistorySheetExerciseId(ex.id);
                                    }}
                                    className="mt-2 w-full min-h-11 rounded-2xl bg-white/[0.055] border border-white/[0.08] px-3.5 flex items-center justify-between text-[13px] font-semibold text-white active:opacity-75 transition-opacity"
                                  >
                                    <span>
                                      {isEn
                                        ? `Show all ${inlineSlice.totalCount} sessions`
                                        : `Alle ${inlineSlice.totalCount} Einheiten anzeigen`}
                                    </span>
                                    <ChevronRight className="h-4 w-4 text-ink-secondary shrink-0" />
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>
                  </MotionDisclosure>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* SEGMENT 3: HISTORY */}
      {segment === 'history' && (
        <div className="space-y-3 animate-view-in">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full border border-white/[0.08] bg-black/45 p-0.5">
              {(
                [
                  [7, isEn ? '7d' : '7 T.'],
                  [28, isEn ? '28d' : '28 T.'],
                  [90, isEn ? '90d' : '90 T.'],
                  ['all', isEn ? 'All' : 'Alle'],
                ] as const
              ).map(([p, lbl]) => {
                const active = historyPeriod === p;
                return (
                  <button
                    key={String(p)}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setHistoryPeriod(p)}
                    className={`min-h-8 rounded-full px-3 text-[12px] font-semibold transition-colors ${
                      active ? 'bg-white/[0.14] text-white' : 'text-ink-secondary'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <span className="text-[12px] text-ink-secondary tabular-nums">
              {filteredHistoryLogs.length} {isEn ? 'sess.' : 'Einh.'}
            </span>
          </div>

          {filteredHistoryLogs.length === 0 ? (
            <div className="apple-surface rounded-[24px] p-8 text-center space-y-1.5">
              <Calendar className="h-6 w-6 text-ink-tertiary mx-auto" />
              <p className="text-[15px] font-medium text-white">
                {isEn ? 'No sessions in this range' : 'Keine Einheiten im Zeitraum'}
              </p>
              <p className="text-[13px] text-ink-secondary">
                {isEn
                  ? 'Choose a wider range or start a workout.'
                  : 'Wähle einen größeren Zeitraum oder starte ein Training.'}
              </p>
            </div>
          ) : (
            <div className="apple-surface rounded-[24px] divide-y divide-white/[0.06] overflow-hidden">
              {filteredHistoryLogs.map((log) => (
                <HistorySwipe key={log.id} en={isEn} disabled={isPreviewReadOnly} open={swipedId === log.id}
                  onOpen={open => setSwipedId(open ? log.id : undefined)}
                  onConfirm={() => {
                    haptics.detent();
                    setSwipedId(undefined);
                    setDeleteFailed(false);
                    confirmDelete(log.id);
                  }}>
                <button
                  type="button"
                  onClick={() => {
                    confirmDelete(undefined);
                    setSelectedLog(log);
                  }}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left active:bg-white/[0.05] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] text-ink-secondary tabular-nums">
                      {formatDate(log.finishedAt)} ·{' '}
                      {Math.max(1, Math.round(log.durationSec / 60))} {m.common.minShort}
                    </p>
                    <p className="mt-0.5 text-[15px] font-semibold text-white truncate">
                      {localizeTemplateText(log.templateTitle, language)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-secondary tabular-nums">
                      {(() => {
                        const cEntries = log.cardioEntries ?? [];
                        const cMins = cEntries.reduce((s, c) => s + c.durationMinutes, 0);
                        const cLoad = cEntries.reduce((s, c) => s + c.estimatedLoad, 0);
                        if (log.totalSets === 0 && cEntries.length > 0) {
                          const firstName = getCardioMachineName(cEntries[0].machineId, language);
                          return `${firstName} · ${cMins} ${m.common.minShort} · ≈ ${cLoad}`;
                        }
                        const cardioSuffix =
                          cMins > 0 ? ` · ${cMins} ${m.common.minShort} Cardio` : '';
                        return `${log.totalSets} ${
                          log.totalSets === 1 ? m.common.setSingular : m.common.setPlural
                        } · ${Math.round(displayWeight(log.totalVolumeKg)).toLocaleString(locale)} ${massUnit} ${
                          m.summary.volume
                        }${cardioSuffix}`;
                      })()}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                </button>
                </HistorySwipe>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dedicated Exercise Long-Term History Sheet */}
      <ModalSheet
        open={pro.isPro && historySheetExercise !== undefined}
        onClose={() => setHistorySheetExerciseId(null)}
        title={
          historySheetExercise
            ? localizeExerciseName(
                historySheetExercise.id,
                historySheetExercise.name,
                language,
              )
            : ''
        }
        subtitle={
          historySheetExercise
            ? getMuscleLabel(historySheetExercise.primaryMuscle, language)
            : undefined
        }
      >
        {historySheetExercise && (() => {
          const newestFirst = [...historySheetSeries].reverse();
          const visibleRows = newestFirst.slice(0, historySheetLimit);
          const remaining = Math.max(0, newestFirst.length - visibleRows.length);
          const monthGroups = groupSessionsByMonth(visibleRows, locale);
          const hasExplicitPr = historySheetSeries.some((p) => Boolean(p.entry.isPr));
          const peakE1Rm = Math.max(0, ...historySheetSeries.map((p) => p.bestE1Rm));
          const topWeight =
            historySheetSeries.length > 0
              ? historySheetExercise.weightUnit === 'assisted'
                ? Math.min(...historySheetSeries.map((p) => p.maxWeight))
                : Math.max(...historySheetSeries.map((p) => p.maxWeight))
              : 0;
          const topSeconds = historySheetExercise.isTimeBased
            ? Math.max(
                0,
                ...historySheetSeries.flatMap((p) => p.entry.sets.filter(isWorking).map((s) => s.reps)),
              )
            : 0;

          return (
            <div className="space-y-4 pb-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white/[0.05] border border-white/[0.07] p-2.5">
                  <p className="text-[10.5px] text-ink-secondary">
                    {isEn ? 'Sessions' : 'Einheiten'}
                  </p>
                  <p className="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
                    {historySheetSeries.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/[0.05] border border-white/[0.07] p-2.5">
                  <p className="text-[10.5px] text-ink-secondary">
                    {historySheetExercise.isTimeBased
                      ? isEn
                        ? 'Best hold'
                        : 'Bestzeit'
                      : isEn
                        ? 'Best e1RM'
                        : 'Bestes e1RM'}
                  </p>
                  <p className="mt-0.5 text-[16px] font-semibold text-accent-green tabular-nums">
                    {historySheetExercise.isTimeBased
                      ? `${topSeconds} ${isEn ? 'sec' : 'Sek.'}`
                      : `${formatWeight(peakE1Rm)} ${massUnit}`}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/[0.05] border border-white/[0.07] p-2.5">
                  <p className="text-[10.5px] text-ink-secondary">
                    {historySheetExercise.weightUnit === 'assisted'
                      ? isEn
                        ? 'Min assist'
                        : 'Min. Hilfe'
                      : isEn
                        ? 'Top weight'
                        : 'Höchstgewicht'}
                  </p>
                  <p className="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
                    {formatWeight(topWeight)}{' '}
                    {historySheetExercise.weightUnit === 'per_hand'
                      ? `${massUnit}/H`
                      : massUnit}
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                {monthGroups.map((group) => (
                  <section key={group.key} className="space-y-1.5">
                    <h3 className="px-1 text-[11px] font-semibold tracking-[0.08em] text-ink-secondary uppercase">
                      {group.label}
                    </h3>
                    <div className="rounded-2xl bg-white/[0.045] border border-white/[0.07] px-3.5 divide-y divide-white/[0.06]">
                      {group.items.map((item, idx) => {
                        const showPr =
                          Boolean(item.entry.isPr) ||
                          (!hasExplicitPr &&
                            !historySheetExercise.isTimeBased &&
                            historySheetSeries.length >= 2 &&
                            peakE1Rm > 0 &&
                            item.bestE1Rm === peakE1Rm);
                        return (
                          <ExerciseHistoryRow
                            key={`${group.key}_${item.date}_${idx}`}
                            dateText={formatDate(item.date)}
                            sets={item.entry.sets}
                            isTimeBased={Boolean(historySheetExercise.isTimeBased)}
                            isPr={showPr}
                            isEn={isEn}
                            formatWeight={formatWeight}
                          />
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>

              {remaining > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setHistorySheetLimit((prev) => prev + HISTORY_SHEET_CHUNK_SIZE)
                  }
                  className="w-full min-h-11 rounded-full bg-white/[0.07] border border-white/[0.09] text-[13px] font-semibold text-white active:opacity-75 transition-opacity"
                >
                  {isEn
                    ? `Load older (${remaining} remaining)`
                    : `Ältere laden (noch ${remaining})`}
                </button>
              )}
            </div>
          );
        })()}
      </ModalSheet>

      {!selectedLog && !isPreviewReadOnly && deleteId && activeLogs.filter(log => log.id === deleteId).map(log =>
        <ModalSheet key={log.id} open title={isEn ? 'Delete workout?' : 'Training löschen?'}
          subtitle={localizeTemplateText(log.templateTitle, language) + ' · ' + formatDate(log.finishedAt)}
          onClose={() => { if (!deleting) confirmDelete(undefined); }}>
          <div className="space-y-2 pb-3">
            <p className="text-sm text-ink-secondary">{isEn ? 'This permanently deletes the workout and its sets.' : 'Die Einheit und alle zugehörigen Sätze werden endgültig gelöscht.'}</p>
            {deleteFailed && <p role="alert">{isEn ? 'Deletion failed.' : 'Löschen fehlgeschlagen.'}</p>}
            <button type="button" disabled={deleting} className="w-full min-h-12 rounded-full bg-[#a93636] text-white font-semibold" onClick={() => void handleDeleteLog(log.id)}>{isEn ? 'Delete' : 'Löschen'}</button>
            <button type="button" disabled={deleting} className="w-full min-h-12" onClick={() => confirmDelete(undefined)}>{m.common.cancel}</button>
          </div>
        </ModalSheet>)}
      {/* Workout Log Detail & Edit Sheet */}
      <ModalSheet
        open={selectedLog !== null}
        onClose={() => { confirmDelete(undefined); setSelectedLog(null); }}
        title={selectedLog ? localizeTemplateText(selectedLog.templateTitle, language) : ''}
        subtitle={
          selectedLog
            ? `${formatDate(selectedLog.finishedAt)} · ${selectedLog.totalSets} ${
                selectedLog.totalSets === 1 ? m.common.setSingular : m.common.setPlural
              } · ${
                isPreviewReadOnly
                  ? isEn
                    ? 'Preview mode'
                    : 'Vorschau-Modus'
                  : !pro.isPro ? (isEn ? 'Read only' : 'Lesemodus') : isEn
                    ? 'Tap to edit'
                    : 'Tippen zum Bearbeiten'
              }`
            : undefined
        }
      >
        {selectedLog && (
          <div className="space-y-3 pb-3">
            {isPreviewReadOnly && (
              <div
                role="status"
                className="rounded-2xl bg-white/[0.04] border border-white/[0.09] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-ink-secondary"
              >
                <span className="font-semibold text-white/90">
                  {isEn ? 'Preview mode' : 'Vorschau-Modus'}
                </span>
                <span>
                  {isEn
                    ? 'Sample history is read-only'
                    : 'Beispieldaten schreibgeschützt'}
                </span>
              </div>
            )}
            {selectedLog.entries.map((entry, eIdx) => {
              const entryEx = exercisesMap.get(entry.exerciseId);
              const setRepUnit = entryEx?.isTimeBased
                ? isEn
                  ? 'sec'
                  : 'Sek.'
                : m.common.repsShort;
              return (
              <div
                key={`${entry.exerciseId}_${eIdx}`}
                className="rounded-2xl bg-white/[0.06] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-white">
                    {localizeExerciseName(entry.exerciseId, entry.exerciseName, language)}
                  </p>
                  {entry.isPr && (
                    <span className="rounded-full bg-accent-green/15 px-2 py-0.5 text-[10px] font-semibold text-accent-green">
                      PR
                    </span>
                  )}
                </div>
                <div className="space-y-1.5">
                  {entry.sets.map((s, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex items-center justify-between text-[13px] rounded-xl bg-black/40 px-3 py-2"
                    >
                      <span className="text-ink-secondary tabular-nums">
                        {m.workout.setLabel} {sIdx + 1}
                        {setCaption(s, isEn) && <small className="block text-[var(--app-action)]">{setCaption(s, isEn)}</small>}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!pro.isPro || isPreviewReadOnly}
                          onClick={() => {
                            if (isPreviewReadOnly) return;
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'weight',
                              value: s.weightKg,
                              title: `${localizeExerciseName(entry.exerciseId, entry.exerciseName, language)} · ${m.workout.setLabel} ${sIdx + 1}`,
                            });
                          }}
                          className="rounded-lg bg-white/[0.09] px-2.5 py-1 font-medium text-white tabular-nums disabled:opacity-60 disabled:cursor-default"
                        >
                          {formatWeight(s.weightKg)} {massUnit}
                        </button>
                        <span className="text-ink-tertiary">×</span>
                        <button
                          type="button"
                          disabled={!pro.isPro || isPreviewReadOnly}
                          onClick={() => {
                            if (isPreviewReadOnly) return;
                            setEditSetState({
                              logId: selectedLog.id,
                              entryIdx: eIdx,
                              setIdx: sIdx,
                              field: 'reps',
                              value: s.reps,
                              title: `${setRepUnit} · ${m.workout.setLabel} ${sIdx + 1}`,
                            });
                          }}
                          className="rounded-lg bg-white/[0.09] px-2.5 py-1 font-medium text-white tabular-nums disabled:opacity-60 disabled:cursor-default"
                        >
                          {s.reps} {setRepUnit}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              );
            })}

            {selectedLog.cardioEntries && selectedLog.cardioEntries.length > 0 && (
              <div className="rounded-2xl bg-white/[0.045] border border-white/[0.08] p-3 space-y-2">
                <p className="text-[12px] font-semibold text-ink-secondary inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                  {isEn ? 'Cardio · separate from strength' : 'Cardio · getrennt vom Kraft-Volumen'}
                </p>
                {selectedLog.cardioEntries.map((ce) => {
                  const details = formatCardioMetricsInline(ce.metrics, language);
                  return (
                    <div
                      key={ce.id}
                      className="rounded-xl bg-black/40 px-3 py-2 flex items-center justify-between gap-2 text-[13px]"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">
                          {formatCardioBrief(ce, language)}
                        </p>
                        {details && (
                          <p className="text-[11.5px] text-ink-secondary truncate">{details}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                        ≈ {ce.estimatedLoad}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {deleteFailed && deleteId === selectedLog.id && <p role="alert">{isEn ? 'Deletion failed.' : 'Löschen fehlgeschlagen.'}</p>}
            {!isPreviewReadOnly && deleteId === selectedLog.id ? (
              <div className="space-y-2 text-center">
                <p>
                  {isEn
                    ? 'Permanently delete this session and all its sets?'
                    : 'Diese Einheit und alle zugehörigen Sätze endgültig löschen?'}
                </p>
                <button
                  className="h-12 w-full rounded-full bg-white/10 text-accent-red"
                  onClick={() => handleDeleteLog(selectedLog.id)}
                >
                  {isEn ? 'Delete permanently' : 'Endgültig löschen'}
                </button>
                <button className="h-12 w-full" onClick={() => confirmDelete(undefined)}>
                  {m.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isPreviewReadOnly}
                onClick={() => {
                  if (isPreviewReadOnly) return;
                  setDeleteFailed(false);
                  confirmDelete(selectedLog.id);
                }}
                className="w-full h-12 rounded-full bg-white/[0.08] text-[14px] font-medium text-accent-red flex items-center justify-center gap-2 disabled:opacity-35 disabled:pointer-events-none"
              >
                <Trash2 className="h-4 w-4" />
                {isEn ? 'Delete workout entry' : 'Eintrag aus Historie löschen'}
              </button>
            )}
          </div>
        )}
      </ModalSheet>

      <NumberPadSheet
        open={pro.isPro && metricPad !== null}
        title={
          metricPad === 'weight'
            ? isEn
              ? `Morning weight (${massUnit})`
              : `Morgengewicht (${massUnit})`
            : isEn
              ? 'Waist (cm)'
              : 'Bauchumfang (cm)'
        }
        unitLabel={metricPad === 'weight' ? 'kg' : 'cm'}
        initialValue={
          metricPad === 'weight'
            ? (weightStats.latestRawKg ?? userBw)
            : (waistStats.latestWaistCm ?? 85)
        }
        quickAdds={metricPad === 'weight' ? [0.1, 0.5, 1] : [0.5, 1, 2]}
        onConfirm={(v) => {
          if (metricPad) void saveMetricToday(metricPad, v);
        }}
        onClose={() => setMetricPad(null)}
      />

      <NumberPadSheet
        open={pro.isPro && editSetState !== null}
        title={editSetState?.title ?? ''}
        unitLabel={editSetState?.field === 'weight' ? 'kg' : m.common.repsShort}
        initialValue={editSetState?.value ?? 0}
        allowDecimal={editSetState?.field === 'weight'}
        quickAdds={editSetState?.field === 'weight' ? [1.25, 2.5, 5] : [1, 2, 5]}
        onConfirm={(v) => void handleEditLoggedSet(v)}
        onClose={() => setEditSetState(null)}
      />

      {PREVIEW_SANDBOX_ENABLED && <ModalSheet
        open={viewMenuOpen}
        title="Ansicht & Testprofile"
        subtitle="Testprofile zeigen realistischen 8-Wochen-Fortschritt nur als Vorschau – deine echten Daten bleiben unberührt."
        onClose={() => setViewMenuOpen(false)}
      >
        <div className="space-y-4 pb-2">
          <div className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-secondary">
              Datenquelle
            </p>
            {(
              [
                {
                  id: 'real',
                  title: 'Echte Daten',
                  sub: 'Deine gespeicherten Trainings & Körperwerte',
                },
                {
                  id: 'male',
                  title: 'Testprofil · Männlich',
                  sub: '8 Wochen Torso/Limbs · Steigerungen, Rekord, Plateau & 3D-Modell Mann',
                },
                {
                  id: 'female',
                  title: 'Testprofil · Weiblich',
                  sub: '8 Wochen Lower/Upper · Gesäß-Fokus, Rekord & 3D-Modell Frau',
                },
              ] as const
            ).map((opt) => {
              const active = demoMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDemoMode(opt.id);
                    setViewMenuOpen(false);
                  }}
                  className={`w-full rounded-2xl p-3.5 text-left flex items-center justify-between gap-3 transition-colors border ${
                    active
                      ? 'border-white/20 bg-white/[0.10]'
                      : 'border-white/[0.06] bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-white">{opt.title}</p>
                    <p className="text-[12px] text-ink-secondary leading-snug mt-0.5">{opt.sub}</p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-white" />}
                </button>
              );
            })}
          </div>

        </div>
      </ModalSheet>}
    </div>
  );
};

const ExerciseHistoryRow: React.FC<{
  dateText: string;
  sets: LoggedSet[];
  isTimeBased: boolean;
  isPr: boolean;
  isEn: boolean;
  formatWeight: (kg: number) => string;
}> = ({ dateText, sets, isTimeBased, isPr, isEn, formatWeight }) => {
  const secUnit = isEn ? 'sec' : 'Sek.';
  const formatSetToken = (set: { weightKg: number; reps: number }) => {
    if (isTimeBased) {
      return set.weightKg > 0
        ? `${formatWeight(set.weightKg)}×${set.reps} ${secUnit}`
        : `${set.reps} ${secUnit}`;
    }
    return `${formatWeight(set.weightKg)}×${set.reps}`;
  };

  const compactSingleLine = sets.length <= 3 && !sets.some(s => setCaption(s, isEn));

  return (
    <div className="py-2.5 flex items-start justify-between gap-3 text-[13px]">
      <div className="shrink-0 flex items-center gap-1.5 pt-[1px]">
        <span className="text-ink-secondary tabular-nums whitespace-nowrap">
          {dateText}
        </span>
        {isPr && (
          <span className="rounded-full bg-accent-green/15 px-1.5 py-[1px] text-[10px] font-semibold tracking-wide text-accent-green">
            PR
          </span>
        )}
      </div>
      {compactSingleLine ? (
        <div className="min-w-0 text-right text-white tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
          {sets.map((set, index) => (
            <React.Fragment key={index}>
              {index > 0 && <span className="text-ink-tertiary"> · </span>}
              <span>{formatSetToken(set)}</span>
            </React.Fragment>
          ))}
        </div>
      ) : (
        <div className="min-w-0 flex flex-wrap justify-end gap-x-2 gap-y-1 text-right text-white tabular-nums">
          {sets.map((set, index) => (
            <span
              key={index}
              className="inline-block max-w-full rounded-md bg-white/[0.05] px-1.5 py-[1px] text-[12px]"
            >
              {setCaption(set, isEn) && <span className="text-[var(--app-action)]">{setCaption(set, isEn)} · </span>}{formatSetToken(set)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

const StrengthE1RmChart: React.FC<{
  points: Array<{ date: number; bestE1Rm: number }>;
  isEn?: boolean;
}> = ({ points, isEn = false }) => {
  const showRangeControl = shouldShowChartRangeControl(points);
  const [range, setRange] = useState<StrengthChartRange>('all');

  const visiblePoints = useMemo(
    () => (showRangeControl ? filterStrengthSeriesByRange(points, range) : points),
    [points, range, showRangeControl],
  );

  const width = 320;
  const height = 110;
  const pad = 14;

  const ranges: Array<[StrengthChartRange, string]> = [
    ['3m', '3M'],
    ['1y', isEn ? '1Y' : '1J'],
    ['all', isEn ? 'All' : 'Alle'],
  ];

  const hasChart = visiblePoints.length >= 2;
  const showDots = shouldShowIndividualChartDots(visiblePoints.length);

  let path = '';
  let areaPath = '';
  let peakPt: { x: number; y: number } | null = null;
  let lastPt: { x: number; y: number } | null = null;
  let coords: Array<{ date: number; x: number; y: number }> = [];

  if (hasChart) {
    const vals = visiblePoints.map((p) => p.bestE1Rm);
    const minVal = Math.min(...vals) * 0.96;
    const maxVal = Math.max(...vals) * 1.04;
    const span = Math.max(1, maxVal - minVal);

    const firstDay = visiblePoints[0].date;
    const lastDay = visiblePoints[visiblePoints.length - 1].date;
    const daySpan = Math.max(1, lastDay - firstDay);
    const toX = (day: number) =>
      pad + ((day - firstDay) / daySpan) * (width - pad * 2);
    const toY = (v: number) =>
      height - pad - ((v - minVal) / span) * (height - pad * 2);

    coords = visiblePoints.map((p) => ({
      date: p.date,
      x: toX(p.date),
      y: toY(p.bestE1Rm),
    }));

    path = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const baseY = (height - pad).toFixed(1);
    areaPath = `${path} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;

    let peakIdx = 0;
    for (let i = 1; i < visiblePoints.length; i++) {
      if (visiblePoints[i].bestE1Rm >= visiblePoints[peakIdx].bestE1Rm) {
        peakIdx = i;
      }
    }
    peakPt = coords[peakIdx];
    lastPt = coords[coords.length - 1];
  }

  return (
    <div className="rounded-2xl bg-black/45 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
        <span className="truncate">
          {isEn ? 'Estimated 1RM trend' : 'Geschätztes 1RM'}
        </span>
        {showRangeControl ? (
          <div
            className="inline-flex items-center rounded-full bg-white/[0.06] border border-white/[0.08] p-0.5 shrink-0"
            role="group"
            aria-label={isEn ? 'Chart time range' : 'Diagramm-Zeitraum'}
          >
            {ranges.map(([id, label]) => {
              const active = range === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRange(id)}
                  className={`min-h-6 rounded-full px-2 text-[10.5px] font-semibold transition-colors ${
                    active
                      ? 'bg-white/[0.16] text-white'
                      : 'text-ink-secondary'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="tabular-nums shrink-0">
            {visiblePoints.length}{' '}
            {isEn
              ? visiblePoints.length === 1
                ? 'session'
                : 'sessions'
              : visiblePoints.length === 1
                ? 'Einheit'
                : 'Einheiten'}
          </span>
        )}
      </div>

      {hasChart ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full max-w-full h-auto max-h-28"
        >
          <defs>
            <linearGradient id="e1rmAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#30D158" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#30D158" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#e1rmAreaGrad)" />
          <path
            d={path}
            fill="none"
            stroke="#30D158"
            strokeWidth={showDots ? '2.4' : '2.1'}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {showDots
            ? coords.map((c, idx) => (
                <circle
                  key={`${c.date}_${idx}`}
                  cx={c.x}
                  cy={c.y}
                  r="3.0"
                  fill="#30D158"
                />
              ))
            : (
                <>
                  {peakPt && (
                    <circle
                      cx={peakPt.x}
                      cy={peakPt.y}
                      r="3.2"
                      fill="#151517"
                      stroke="#30D158"
                      strokeWidth="1.8"
                    />
                  )}
                  {lastPt && (
                    <>
                      <circle cx={lastPt.x} cy={lastPt.y} r="5.5" fill="#30D158" opacity="0.2" />
                      <circle cx={lastPt.x} cy={lastPt.y} r="3.0" fill="#30D158" />
                    </>
                  )}
                </>
              )}
        </svg>
      ) : (
        <p className="py-5 text-center text-[12px] text-ink-secondary">
          {isEn
            ? 'Fewer than 2 sessions in this range.'
            : 'Weniger als 2 Einheiten in diesem Zeitraum.'}
        </p>
      )}
    </div>
  );
};
