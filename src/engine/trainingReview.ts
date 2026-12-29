import {
  regions,
  summarize,
  atlasEntry,
  type AtlasSession,
  type Region,
  type Summary,
} from '../../shared/atlas/data';
import {
  bestWorkingSet,
  dateLabel,
  dayNumber,
  localDay,
  REGIONS_EN,
} from '../components/progress/dashboardData';
import { localizeExerciseName } from '../i18n';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  TrainingBlock,
  TrainingPlan,
  WeightUnit,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import {
  isRegularStrengthSession,
  plateauHistory,
  validPerformance,
  withSessionMode,
  type HistoryEntry,
} from './exerciseHistory';
import {
  calculateE1Rm,
  evaluateExercisePlateau,
  formatWeight,
  PLATEAU_SESSIONS,
} from './progression';
import { computeWeeklySchedule, getMondayOfWeek, toLocalDateKey } from './schedule';
import {
  isLimitForTarget,
  isPrimaryWorking,
  summarizeRir,
  workingEntry,
} from './setDetails';
import {
  blockFocusLabel,
  blockGoalLabel,
  blockPhaseLabel,
  computePlannedWeeklyFocusVolume,
  evaluateBlockProgress,
  getLogsForBlock,
  isStrengthWorkoutLog,
  muscleGroupToBlockFocus,
} from './trainingBlock';
import { formatLocalizedNumber, type MassUnit } from './weightUnits';

export type ReviewScope = 'week' | 'month' | 'block';
export type EpistemicKind = 'observation' | 'estimate' | 'suggestion';
export type DataQuality = 'empty' | 'limited' | 'solid';
export type TrendDirection = 'rising' | 'steady' | 'falling';
export type OverallProgressStatus =
  | 'insufficient'
  | 'rising'
  | 'steady'
  | 'falling'
  | 'mixed';

export interface ReviewWindow {
  startKey: string;
  endKey: string;
  startDay: number;
  endDay: number;
  elapsedDays: number;
  nominalDays: number;
  isInProgress: boolean;
  label: string;
}

export interface ExerciseTrendItem {
  exerciseId: string;
  exerciseName: string;
  direction: TrendDirection;
  comparisonBasis: 'vs_previous_period' | 'within_period';
  contextConfidence: 'exact' | 'legacy';
  isTimeBased: boolean;
  weightUnit: WeightUnit;
  previousBest: { weightKg: number; reps: number; e1Rm: number; dateKey: string };
  currentBest: { weightKg: number; reps: number; e1Rm: number; dateKey: string };
  e1RmDeltaPct: number | null;
  repsDelta: number;
  rirDelta: number | null;
  summaryText: string;
  isPrInPeriod: boolean;
}

export interface AdherenceSummary {
  /** Planned strength sessions for the full nominal period (week/month/block), or null if no plan target exists. */
  plannedNominal: number | null;
  /** Planned strength sessions elapsed up to today inside an in-progress period, or same as plannedNominal. */
  plannedToDate: number | null;
  plannedIsEstimate: boolean;
  startedMidPeriod: boolean;
  completedStrengthSessions: number;
  planMatchedSessions: number;
  otherPlanOrImportedSessions: number;
  cardioOnlySessions: number;
  partialSessions: number;
  reducedModeCounts: {
    lowSleep: number;
    express: number;
    comeback: number;
    deload: number;
  };
  workSetsCompleted: number;
  workSetsPlanned: number | null;
  setCompletionPct: number | null;
  adherencePctToDate: number | null;
  previousCompletedStrengthSessions: number;
  previousWorkSetsCompleted: number;
  missedTemplateTitles: string[];
}

export interface MuscleVolumeRow {
  region: Region;
  label: string;
  directSets: number;
  secondarySets: number;
  effectiveSets: number;
  previousEffectiveSets: number;
  deltaEffectiveSets: number;
}

export interface BlockPriorityStatus {
  focus: ReturnType<typeof muscleGroupToBlockFocus>;
  label: string;
  actualEffectivePerWeek: number;
  plannedEffectivePerWeek: number;
  actualEffectiveTotal: number;
}

export interface PlateauItem {
  exerciseId: string;
  exerciseName: string;
  sessionsCount: number;
  lastSetLabel: string;
  limitSharePct: number;
  avgRir: number | null;
  note: string;
}

export interface DeviationExplanation {
  id: string;
  epistemic: 'observation' | 'estimate';
  text: string;
}

export interface ReviewAction {
  id: string;
  epistemic: 'suggestion';
  title: string;
  detail: string;
  kind: 'open_exercise' | 'open_plan' | 'open_block' | 'choose_low_sleep' | 'info';
  actionLabel?: string;
  exerciseId?: string;
}

export interface BlockContextSummary {
  blockId: string;
  name: string;
  status: TrainingBlock['status'];
  goalLabel: string;
  phase: TrainingBlock['currentPhase'];
  phaseLabel: string;
  completedSessions: number;
  targetSessions: number;
  deloadCompletedSessions: number;
  deloadTargetSessions: number;
  isDeloadActive: boolean;
  priorityStatuses: BlockPriorityStatus[];
}

export interface DataBasisSummary {
  currentRangeLabel: string;
  baselineRangeLabel: string | null;
  regularStrengthSessions: number;
  reducedModeSessions: number;
  partialSessions: number;
  otherPlanOrImportedSessions: number;
  cardioOnlySessions: number;
  comparableExercises: number;
  nonComparableExercises: number;
  legacyContextComparisons: number;
  prCountInPeriod: number;
  bodyMetricsVisible: boolean;
}

export interface TrainingReviewReport {
  scope: ReviewScope;
  availableScopes: ReviewScope[];
  dataQuality: DataQuality;
  currentWindow: ReviewWindow;
  baselineWindow: ReviewWindow | null;
  headline: string;
  headlineEpistemic: EpistemicKind;
  summaryText: string;
  limitedDataNotice?: string;
  progress: {
    status: OverallProgressStatus;
    comparableCount: number;
    nonComparableCount: number;
    risingCount: number;
    steadyCount: number;
    fallingCount: number;
    medianE1RmChangePct: number | null;
    comparisonBasis: 'vs_previous_period' | 'within_period' | 'mixed' | 'none';
    prCount: number;
    prExerciseIds: string[];
    exercises: ExerciseTrendItem[];
  };
  adherence: AdherenceSummary;
  volume: {
    totalDirectSets: number;
    totalEffectiveSets: number;
    previousTotalEffectiveSets: number;
    topRegions: MuscleVolumeRow[];
    allRegions: MuscleVolumeRow[];
  };
  plateaus: PlateauItem[];
  explanations: DeviationExplanation[];
  actions: ReviewAction[];
  blockContext: BlockContextSummary | null;
  bodyContextNote: string | null;
  dataBasis: DataBasisSummary;
}

export interface BuildTrainingReviewInput {
  logs: readonly WorkoutLog[];
  exercises: ReadonlyMap<string, Exercise>;
  templates: readonly WorkoutTemplate[];
  settings: AppSettings;
  activePlan?: TrainingPlan | null;
  bodyMetrics?: readonly BodyMetric[];
  hideBodyMetrics?: boolean;
  scope?: ReviewScope;
  now?: Date;
  userBodyweightKg?: number;
  lang?: 'de' | 'en';
  massUnit?: MassUnit;
}

function regionLabel(r: Region, lang: 'de' | 'en'): string {
  return lang === 'en' ? REGIONS_EN[r] : regions[r];
}

function addLocalDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta, 12, 0, 0, 0);
}

function monthNameLabel(year: number, monthIndex: number, lang: 'de' | 'en'): string {
  return new Date(year, monthIndex, 1, 12, 0, 0, 0).toLocaleDateString(
    lang === 'en' ? 'en-US' : 'de-DE',
    { month: 'long', year: 'numeric' },
  );
}

function formatRangeShort(startDay: number, endDay: number, lang: 'de' | 'en'): string {
  if (startDay === endDay) return dateLabel(startDay, lang);
  return `${dateLabel(startDay, lang)} – ${dateLabel(endDay, lang)}`;
}

export function getLocalWeekWindows(now: Date, lang: 'de' | 'en'): {
  current: ReviewWindow;
  baseline: ReviewWindow;
} {
  const en = lang === 'en';
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  const monday = getMondayOfWeek(todayLocal);
  const mondayKey = toLocalDateKey(monday);
  const todayKey = toLocalDateKey(todayLocal);
  const startDay = dayNumber(mondayKey);
  const endDay = dayNumber(todayKey);
  const elapsedDays = Math.max(1, endDay - startDay + 1);

  const prevMonday = addLocalDays(monday, -7);
  const prevSunday = addLocalDays(monday, -1);
  const prevStartKey = toLocalDateKey(prevMonday);
  const prevEndKey = toLocalDateKey(prevSunday);
  const prevStartDay = dayNumber(prevStartKey);
  const prevEndDay = dayNumber(prevEndKey);

  return {
    current: {
      startKey: mondayKey,
      endKey: todayKey,
      startDay,
      endDay,
      elapsedDays,
      nominalDays: 7,
      isInProgress: elapsedDays < 7,
      label: en ? 'This week' : 'Diese Woche',
    },
    baseline: {
      startKey: prevStartKey,
      endKey: prevEndKey,
      startDay: prevStartDay,
      endDay: prevEndDay,
      elapsedDays: 7,
      nominalDays: 7,
      isInProgress: false,
      label: en ? 'Last week' : 'Vorwoche',
    },
  };
}

export function getLocalMonthWindows(now: Date, lang: 'de' | 'en'): {
  current: ReviewWindow;
  baseline: ReviewWindow;
} {
  const y = now.getFullYear();
  const m = now.getMonth();
  const todayLocal = new Date(y, m, now.getDate(), 12, 0, 0, 0);
  const monthStart = new Date(y, m, 1, 12, 0, 0, 0);
  const monthNominalDays = new Date(y, m + 1, 0, 12, 0, 0, 0).getDate();
  const startKey = toLocalDateKey(monthStart);
  const endKey = toLocalDateKey(todayLocal);
  const startDay = dayNumber(startKey);
  const endDay = dayNumber(endKey);
  const elapsedDays = Math.max(1, endDay - startDay + 1);

  const prevMonthStart = new Date(y, m - 1, 1, 12, 0, 0, 0);
  const prevMonthEnd = new Date(y, m, 0, 12, 0, 0, 0);
  const prevStartKey = toLocalDateKey(prevMonthStart);
  const prevEndKey = toLocalDateKey(prevMonthEnd);
  const prevStartDay = dayNumber(prevStartKey);
  const prevEndDay = dayNumber(prevEndKey);
  const prevDays = prevEndDay - prevStartDay + 1;

  return {
    current: {
      startKey,
      endKey,
      startDay,
      endDay,
      elapsedDays,
      nominalDays: monthNominalDays,
      isInProgress: elapsedDays < monthNominalDays,
      label: monthNameLabel(y, m, lang),
    },
    baseline: {
      startKey: prevStartKey,
      endKey: prevEndKey,
      startDay: prevStartDay,
      endDay: prevEndDay,
      elapsedDays: prevDays,
      nominalDays: prevDays,
      isInProgress: false,
      label: monthNameLabel(prevMonthStart.getFullYear(), prevMonthStart.getMonth(), lang),
    },
  };
}

function selectRelevantBlock(activePlan?: TrainingPlan | null): TrainingBlock | null {
  if (!activePlan) return null;
  if (activePlan.activeBlock && activePlan.activeBlock.status === 'active') {
    return activePlan.activeBlock;
  }
  const history = activePlan.blockHistory ?? [];
  if (history.length === 0) return null;
  return [...history].sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))[0] ?? null;
}

function toAtlasSessions(
  logs: readonly WorkoutLog[],
  exercises: ReadonlyMap<string, Exercise>,
): AtlasSession[] {
  return logs
    .filter(isStrengthWorkoutLog)
    .map((log) => ({
      day: localDay(log.finishedAt),
      entries: log.entries
        .map(workingEntry)
        .filter((e) => e.sets.length > 0)
        .map((e) => {
          const ex = exercises.get(e.exerciseId);
          return atlasEntry({
            name: e.exerciseName, exerciseId: e.exerciseId, sets: e.sets.length,
            exercise: ex, fallbackPrimary: ex ? undefined : e.primaryMuscle,
          });
        }),
    }));
}

function isContextComparable(
  a: HistoryEntry,
  b: HistoryEntry,
  exercise?: Exercise,
): { comparable: boolean; confidence: 'exact' | 'legacy' } {
  if (a.exerciseId !== b.exerciseId) return { comparable: false, confidence: 'exact' };
  const varA = a.variantId ?? 'default';
  const varB = b.variantId ?? 'default';
  if (varA !== varB) return { comparable: false, confidence: 'exact' };

  const unitA = a.weightUnit ?? exercise?.weightUnit ?? 'total';
  const unitB = b.weightUnit ?? exercise?.weightUnit ?? 'total';
  if (unitA !== unitB) return { comparable: false, confidence: 'exact' };

  const timeA = a.isTimeBased ?? !!exercise?.isTimeBased;
  const timeB = b.isTimeBased ?? !!exercise?.isTimeBased;
  if (timeA !== timeB) return { comparable: false, confidence: 'exact' };

  const aSets = workingEntry(a).sets.filter(validPerformance);
  const bSets = workingEntry(b).sets.filter(validPerformance);
  if (!aSets.length || !bSets.length) return { comparable: false, confidence: 'exact' };

  const hasRangeA = a.minReps !== undefined && a.maxReps !== undefined;
  const hasRangeB = b.minReps !== undefined && b.maxReps !== undefined;
  const hasExactVariant = Boolean(a.variantId && b.variantId);

  if (hasRangeA && hasRangeB) {
    const overlap =
      Math.min(a.maxReps!, b.maxReps!) - Math.max(a.minReps!, b.minReps!) + 1;
    const wider =
      Math.max(a.maxReps! - a.minReps!, b.maxReps! - b.minReps!) + 1;
    if (overlap * 2 < wider) {
      return { comparable: false, confidence: 'exact' };
    }
    return { comparable: true, confidence: hasExactVariant ? 'exact' : 'legacy' };
  }

  if (hasRangeA && !hasRangeB) {
    const inRange = bSets.some((s) => s.reps >= a.minReps! && s.reps <= a.maxReps!);
    return { comparable: inRange, confidence: 'legacy' };
  }
  if (!hasRangeA && hasRangeB) {
    const inRange = aSets.some((s) => s.reps >= b.minReps! && s.reps <= b.maxReps!);
    return { comparable: inRange, confidence: 'legacy' };
  }

  // Both legacy entries without explicit rep ranges: require similar performed rep band.
  const bestA = bestWorkingSet(a, exercise) ?? aSets[0];
  const bestB = bestWorkingSet(b, exercise) ?? bSets[0];
  if (timeA) {
    return { comparable: bestA.weightKg === bestB.weightKg, confidence: 'legacy' };
  }
  const repGap = Math.abs(bestA.reps - bestB.reps);
  return { comparable: repGap <= 4, confidence: 'legacy' };
}

function evaluateEntryPerformance(
  entry: HistoryEntry,
  exercise: Exercise | undefined,
  userBodyweightKg: number,
) {
  const valid = workingEntry(entry).sets.filter(validPerformance);
  const primary = valid.filter(isPrimaryWorking);
  const sets = primary.length > 0 ? primary : valid;
  const weightUnit = entry.weightUnit ?? exercise?.weightUnit ?? 'total';
  const isTimeBased = entry.isTimeBased ?? !!exercise?.isTimeBased;

  let bestSet = sets[0];
  if (isTimeBased) {
    bestSet = sets.reduce((best, s) => (s.reps > best.reps ? s : best), sets[0]);
  } else {
    bestSet =
      bestWorkingSet({ ...entry, sets }, exercise) ??
      sets[0];
  }

  const bestE1Rm = isTimeBased
    ? 0
    : Math.max(
        0,
        ...sets.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit,
            userBodyweightKg,
            bodyweightFactor: exercise?.bodyweightFactor,
            isTimeBased,
          }),
        ),
      );
  const totalReps = sets.reduce((sum, s) => sum + s.reps, 0);
  const rirSummary = summarizeRir(sets);
  return {
    sets,
    bestSet,
    bestE1Rm,
    totalReps,
    avgRir: rirSummary?.avgRir ?? null,
    weightUnit,
    isTimeBased,
  };
}

function classifyPairDirection(params: {
  prev: ReturnType<typeof evaluateEntryPerformance>;
  curr: ReturnType<typeof evaluateEntryPerformance>;
}): {
  direction: TrendDirection;
  e1RmDeltaPct: number | null;
  repsDelta: number;
  rirDelta: number | null;
} {
  const { prev, curr } = params;
  const repsDelta = curr.bestSet.reps - prev.bestSet.reps;
  const rirDelta =
    curr.avgRir !== null && prev.avgRir !== null
      ? Math.round((curr.avgRir - prev.avgRir) * 10) / 10
      : null;

  if (curr.isTimeBased) {
    const pct = prev.bestSet.reps > 0 ? (repsDelta / prev.bestSet.reps) * 100 : 0;
    const direction: TrendDirection =
      repsDelta >= 3 || pct >= 5
        ? 'rising'
        : repsDelta <= -3 || pct <= -5
          ? 'falling'
          : 'steady';
    return { direction, e1RmDeltaPct: null, repsDelta, rirDelta };
  }

  const e1RmDeltaPct =
    prev.bestE1Rm > 0
      ? Math.round(((curr.bestE1Rm - prev.bestE1Rm) / prev.bestE1Rm) * 1000) / 10
      : 0;

  const isAssisted = curr.weightUnit === 'assisted';
  const loadBetter = isAssisted
    ? curr.bestSet.weightKg < prev.bestSet.weightKg
    : curr.bestSet.weightKg > prev.bestSet.weightKg;
  const sameLoad = Math.abs(curr.bestSet.weightKg - prev.bestSet.weightKg) < 1e-6;

  let direction: TrendDirection = 'steady';
  if (
    e1RmDeltaPct >= 2.0 ||
    (sameLoad && repsDelta > 0) ||
    (loadBetter && repsDelta >= 0) ||
    (sameLoad && curr.totalReps >= prev.totalReps && rirDelta !== null && rirDelta >= 0.5)
  ) {
    direction = 'rising';
  } else if (
    (e1RmDeltaPct <= -2.0 && !(rirDelta !== null && rirDelta >= 1.0)) ||
    (sameLoad && repsDelta <= -2 && !(rirDelta !== null && rirDelta >= 1.0))
  ) {
    direction = 'falling';
  }

  return { direction, e1RmDeltaPct, repsDelta, rirDelta };
}

function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(raw * 10) / 10;
}

function countPlannedWeekdaysInRange(
  startDay: number,
  endDay: number,
  trainingWeekdays: readonly number[],
): number {
  if (endDay < startDay || trainingWeekdays.length === 0) return 0;
  const active = new Set(trainingWeekdays);
  let count = 0;
  for (let d = startDay; d <= endDay; d++) {
    const weekday = new Date(d * 86_400_000).getUTCDay();
    if (active.has(weekday)) count++;
  }
  return count;
}

function computePrIdsInWindow(
  allChronologicalLogs: readonly WorkoutLog[],
  windowLogIds: ReadonlySet<string>,
  exercises: ReadonlyMap<string, Exercise>,
  userBodyweightKg: number,
): Set<string> {
  const bestPrior = new Map<string, number>();
  const prIds = new Set<string>();
  for (const log of allChronologicalLogs) {
    const entries = log.entries.map(workingEntry).filter((e) => e.sets.length > 0);
    for (const entry of entries) {
      const ex = exercises.get(entry.exerciseId);
      if (!ex || ex.isTimeBased) continue;
      const e1 =
        entry.bestE1Rm > 0
          ? entry.bestE1Rm
          : Math.max(
              0,
              ...entry.sets.map((s) =>
                calculateE1Rm(s.weightKg, s.reps, {
                  weightUnit: entry.weightUnit ?? ex.weightUnit,
                  userBodyweightKg,
                  bodyweightFactor: ex.bodyweightFactor,
                }),
              ),
            );
      if (e1 <= 0) continue;
      const prior = bestPrior.get(entry.exerciseId);
      if (prior !== undefined && e1 > prior && windowLogIds.has(log.id)) {
        prIds.add(entry.exerciseId);
      }
    }
    for (const entry of entries) {
      const ex = exercises.get(entry.exerciseId);
      if (!ex || ex.isTimeBased) continue;
      const e1 =
        entry.bestE1Rm > 0
          ? entry.bestE1Rm
          : Math.max(
              0,
              ...entry.sets.map((s) =>
                calculateE1Rm(s.weightKg, s.reps, {
                  weightUnit: entry.weightUnit ?? ex.weightUnit,
                  userBodyweightKg,
                  bodyweightFactor: ex.bodyweightFactor,
                }),
              ),
            );
      if (e1 > 0) {
        bestPrior.set(entry.exerciseId, Math.max(e1, bestPrior.get(entry.exerciseId) ?? 0));
      }
    }
  }
  return prIds;
}

function logWorkSetsCount(log: WorkoutLog): number {
  return log.entries.reduce((sum, e) => sum + workingEntry(e).sets.length, 0);
}

function plannedSetsForLog(
  log: WorkoutLog,
  templateById: ReadonlyMap<string, WorkoutTemplate>,
  activePlanId?: string,
): number | null {
  if (typeof log.plannedSets === 'number' && Number.isFinite(log.plannedSets) && log.plannedSets > 0) {
    return log.plannedSets;
  }
  const fromEntries = log.entries.reduce(
    (sum, e) => sum + (typeof e.plannedWorkSets === 'number' && e.plannedWorkSets > 0 ? e.plannedWorkSets : 0),
    0,
  );
  if (fromEntries > 0 && log.entries.every((e) => typeof e.plannedWorkSets === 'number' && e.plannedWorkSets > 0)) {
    return fromEntries;
  }
  if (!log.planId || !activePlanId || log.planId === activePlanId) {
    const tpl = templateById.get(log.templateId);
    if (tpl) {
      const tplSets = tpl.slots.reduce((s, slot) => s + Math.max(0, slot.targetSets || 0), 0);
      if (tplSets > 0) return tplSets;
    }
  }
  return null;
}

function isLogInActivePlan(
  log: WorkoutLog,
  templateIds: ReadonlySet<string>,
  activePlanId?: string,
): boolean {
  if (activePlanId && log.planId) {
    return log.planId === activePlanId;
  }
  return templateIds.has(log.templateId);
}

function isReducedModeLog(log: WorkoutLog): boolean {
  return Boolean(
    log.lowSleepMode ||
      log.comebackMode ||
      log.deloadMode ||
      log.sessionMode === 'low_sleep' ||
      log.sessionMode === 'express',
  );
}

export function buildTrainingReview(input: BuildTrainingReviewInput): TrainingReviewReport {
  const {
    logs,
    exercises,
    templates,
    settings,
    activePlan,
    bodyMetrics = [],
    hideBodyMetrics = false,
    now = new Date(),
    userBodyweightKg = 80,
    lang = 'de',
    massUnit = 'kg',
  } = input;
  const en = lang === 'en';
  const nowMs = now.getTime();
  const todayKey = toLocalDateKey(now);
  const todayDay = dayNumber(todayKey);

  const relevantBlock = selectRelevantBlock(activePlan);
  const availableScopes: ReviewScope[] = relevantBlock
    ? ['week', 'month', 'block']
    : ['week', 'month'];
  const requestedScope = input.scope ?? 'week';
  const scope: ReviewScope = availableScopes.includes(requestedScope) ? requestedScope : 'week';

  const chronologicalLogs = [...logs]
    .filter((l) => localDay(l.finishedAt) <= todayDay)
    .sort((a, b) => a.finishedAt - b.finishedAt);

  const templateById = new Map(templates.map((t) => [t.id, t]));
  const templateIds = new Set(templates.map((t) => t.id));
  const activePlanId = activePlan?.id;

  // 1. Resolve current & baseline windows and their logs
  let currentWindow: ReviewWindow;
  let baselineWindow: ReviewWindow | null = null;
  let currentAllLogs: WorkoutLog[] = [];
  let baselineAllLogs: WorkoutLog[] = [];
  let blockContext: BlockContextSummary | null = null;

  if (scope === 'week') {
    const w = getLocalWeekWindows(now, lang);
    currentWindow = w.current;
    baselineWindow = w.baseline;
    currentAllLogs = chronologicalLogs.filter((l) => {
      const d = localDay(l.finishedAt);
      return d >= currentWindow.startDay && d <= currentWindow.endDay;
    });
    baselineAllLogs = chronologicalLogs.filter((l) => {
      const d = localDay(l.finishedAt);
      return d >= baselineWindow!.startDay && d <= baselineWindow!.endDay;
    });
  } else if (scope === 'month') {
    const m = getLocalMonthWindows(now, lang);
    currentWindow = m.current;
    baselineWindow = m.baseline;
    currentAllLogs = chronologicalLogs.filter((l) => {
      const d = localDay(l.finishedAt);
      return d >= currentWindow.startDay && d <= currentWindow.endDay;
    });
    baselineAllLogs = chronologicalLogs.filter((l) => {
      const d = localDay(l.finishedAt);
      return d >= baselineWindow!.startDay && d <= baselineWindow!.endDay;
    });
  } else {
    // Block scope
    const blk = relevantBlock!;
    const prog = evaluateBlockProgress({
      block: blk,
      logs: chronologicalLogs,
      profileId: activePlan?.profileId ?? settings.activeProfileId,
      nowMs,
    });
    const startKey = blk.startedDateKey || toLocalDateKey(new Date(blk.startedAt));
    const endKey = blk.endedDateKey ?? todayKey;
    const startDay = dayNumber(startKey);
    const endDay = Math.min(todayDay, dayNumber(endKey));
    const elapsedDays = Math.max(1, endDay - startDay + 1);
    const nominalDays = Math.max(elapsedDays, blk.plannedWeeks * 7);

    currentWindow = {
      startKey,
      endKey,
      startDay,
      endDay,
      elapsedDays,
      nominalDays,
      isInProgress: blk.status === 'active',
      label: blk.name,
    };

    const blockStrengthLogs = getLogsForBlock(
      blk,
      chronologicalLogs,
      activePlan?.profileId ?? settings.activeProfileId,
    );
    const blockCardioLogs = chronologicalLogs.filter((l) => {
      if (l.templateId !== 'cardio_standalone') return false;
      const d = localDay(l.finishedAt);
      return d >= startDay && d <= endDay;
    });
    currentAllLogs = [...blockStrengthLogs, ...blockCardioLogs].sort(
      (a, b) => a.finishedAt - b.finishedAt,
    );

    // Baseline: pre-block window of matching span (at least 14d, up to 56d) before block start
    const preSpanDays = Math.max(14, Math.min(56, elapsedDays));
    const preEndDay = startDay - 1;
    const preStartDay = preEndDay - preSpanDays + 1;
    const preStartDate = addLocalDays(new Date(`${startKey}T12:00:00`), -preSpanDays);
    const preEndDate = addLocalDays(new Date(`${startKey}T12:00:00`), -1);
    baselineAllLogs = chronologicalLogs.filter((l) => {
      const d = localDay(l.finishedAt);
      return d >= preStartDay && d <= preEndDay && l.finishedAt < blk.startedAt;
    });
    if (baselineAllLogs.length > 0) {
      baselineWindow = {
        startKey: toLocalDateKey(preStartDate),
        endKey: toLocalDateKey(preEndDate),
        startDay: preStartDay,
        endDay: preEndDay,
        elapsedDays: preSpanDays,
        nominalDays: preSpanDays,
        isInProgress: false,
        label: en ? 'Before block' : 'Vor Blockstart',
      };
    }

    // Planned vs actual fractional volume for priority muscles
    const plannedFocus = computePlannedWeeklyFocusVolume({
      units: activePlan?.units ?? templates,
      exercisesMap: exercises,
      sessionsPerWeek: blk.sessionsPerCycle,
    });
    const actualFocusTotals = new Map<ReturnType<typeof muscleGroupToBlockFocus>, number>();
    for (const log of prog.workingLogs) {
      for (const entry of log.entries.map(workingEntry)) {
        if (!entry.sets.length) continue;
        const ex = exercises.get(entry.exerciseId);
        const primary = muscleGroupToBlockFocus(ex?.primaryMuscle ?? entry.primaryMuscle);
        actualFocusTotals.set(primary, (actualFocusTotals.get(primary) ?? 0) + entry.sets.length);
        const seenSec = new Set([primary]);
        for (const sec of ex?.secondaryMuscles ?? []) {
          const f = muscleGroupToBlockFocus(sec);
          if (seenSec.has(f)) continue;
          seenSec.add(f);
          actualFocusTotals.set(f, (actualFocusTotals.get(f) ?? 0) + entry.sets.length * 0.5);
        }
      }
    }
    const weeksSpan = Math.max(1, elapsedDays / 7);
    const priorityStatuses: BlockPriorityStatus[] = blk.priorityMuscles.map((focus) => {
      const total = Math.round((actualFocusTotals.get(focus) ?? 0) * 10) / 10;
      const perWeek = Math.round((total / weeksSpan) * 10) / 10;
      return {
        focus,
        label: blockFocusLabel(focus, lang),
        actualEffectivePerWeek: perWeek,
        plannedEffectivePerWeek: plannedFocus[focus]?.fractional ?? 0,
        actualEffectiveTotal: total,
      };
    });

    blockContext = {
      blockId: blk.id,
      name: blk.name,
      status: blk.status,
      goalLabel: blockGoalLabel(blk.goal, lang),
      phase: blk.currentPhase,
      phaseLabel: blockPhaseLabel(blk.currentPhase, lang),
      completedSessions: prog.completedSessions,
      targetSessions: prog.targetSessions,
      deloadCompletedSessions: prog.deloadCompletedSessions,
      deloadTargetSessions: prog.deloadTargetSessions,
      isDeloadActive: blk.status === 'active' && blk.currentPhase === 'deload',
      priorityStatuses,
    };
  }

  const currentStrengthLogs = currentAllLogs.filter(isStrengthWorkoutLog);
  const baselineStrengthLogs = baselineAllLogs.filter(isStrengthWorkoutLog);
  const cardioOnlySessions = currentAllLogs.filter(
    (l) => l.templateId === 'cardio_standalone',
  ).length;

  // 2. Adherence & plan vs. actual separation
  const schedule = computeWeeklySchedule({
    ...settings,
    templates: [...templates],
    logs: chronologicalLogs,
    now,
  });
  const weekTarget = schedule.weekTarget;
  const planStartDay = settings.planStartDateKey ? dayNumber(settings.planStartDateKey) : null;
  const startedMidPeriod =
    planStartDay !== null &&
    planStartDay > currentWindow.startDay &&
    planStartDay <= currentWindow.endDay;

  let plannedNominal: number | null = null;
  let plannedToDate: number | null = null;
  let plannedIsEstimate = false;

  if (scope === 'block' && blockContext) {
    plannedNominal = blockContext.isDeloadActive
      ? blockContext.deloadTargetSessions
      : blockContext.targetSessions;
    plannedToDate = plannedNominal;
  } else if (scope === 'week') {
    plannedNominal = weekTarget > 0 ? weekTarget : null;
    if (plannedNominal !== null) {
      const effectiveStart = startedMidPeriod && planStartDay ? planStartDay : currentWindow.startDay;
      if (settings.weeklyOverride?.weekKey === currentWindow.startKey) {
        plannedToDate = settings.weeklyOverride.activeDates.filter(
          (k) => dayNumber(k) >= effectiveStart && dayNumber(k) <= currentWindow.endDay,
        ).length;
      } else if (settings.trainingWeekdays && settings.trainingWeekdays.length > 0) {
        plannedToDate = Math.min(
          plannedNominal,
          countPlannedWeekdaysInRange(effectiveStart, currentWindow.endDay, settings.trainingWeekdays),
        );
      } else {
        const effElapsed = Math.max(1, currentWindow.endDay - effectiveStart + 1);
        plannedToDate = Math.min(
          plannedNominal,
          Math.max(1, Math.round((plannedNominal * effElapsed) / 7)),
        );
        plannedIsEstimate = true;
      }
    }
  } else if (scope === 'month') {
    if (weekTarget > 0) {
      const monthEndDay = currentWindow.startDay + currentWindow.nominalDays - 1;
      const effectiveStart = startedMidPeriod && planStartDay ? planStartDay : currentWindow.startDay;
      if (settings.trainingWeekdays && settings.trainingWeekdays.length > 0) {
        plannedNominal = countPlannedWeekdaysInRange(
          effectiveStart,
          monthEndDay,
          settings.trainingWeekdays,
        );
        plannedToDate = countPlannedWeekdaysInRange(
          effectiveStart,
          currentWindow.endDay,
          settings.trainingWeekdays,
        );
        plannedIsEstimate = startedMidPeriod;
      } else {
        const effNominalDays = Math.max(1, monthEndDay - effectiveStart + 1);
        const effElapsedDays = Math.max(1, currentWindow.endDay - effectiveStart + 1);
        plannedNominal = Math.max(1, Math.round((weekTarget * effNominalDays) / 7));
        plannedToDate = Math.min(
          plannedNominal,
          Math.max(1, Math.round((weekTarget * effElapsedDays) / 7)),
        );
        plannedIsEstimate = true;
      }
    }
  }

  let planMatchedSessions = 0;
  let otherPlanOrImportedSessions = 0;
  let partialSessions = 0;
  const reducedModeCounts = { lowSleep: 0, express: 0, comeback: 0, deload: 0 };
  let workSetsCompleted = 0;
  let workSetsWithKnownPlan = 0;
  let workSetsPlannedAccum = 0;
  let logsWithKnownPlan = 0;

  for (const log of currentStrengthLogs) {
    if (isLogInActivePlan(log, templateIds, activePlanId)) {
      planMatchedSessions++;
    } else {
      otherPlanOrImportedSessions++;
    }
    const actualSets = logWorkSetsCount(log);
    workSetsCompleted += actualSets;
    const expectedSets = plannedSetsForLog(log, templateById, activePlanId);
    if (expectedSets !== null) {
      logsWithKnownPlan++;
      workSetsWithKnownPlan += actualSets;
      workSetsPlannedAccum += expectedSets;
    }
    const isPartial =
      log.isPartial === true ||
      (expectedSets !== null && actualSets < expectedSets);
    if (isPartial) partialSessions++;

    if (log.deloadMode || log.blockPhase === 'deload') reducedModeCounts.deload++;
    else if (log.comebackMode) reducedModeCounts.comeback++;
    else if (log.lowSleepMode || log.sessionMode === 'low_sleep') reducedModeCounts.lowSleep++;
    else if (log.sessionMode === 'express') reducedModeCounts.express++;
  }

  const previousWorkSetsCompleted = baselineStrengthLogs.reduce(
    (sum, l) => sum + logWorkSetsCount(l),
    0,
  );
  const workSetsPlanned = logsWithKnownPlan > 0 ? workSetsPlannedAccum : null;
  const setCompletionPct =
    workSetsPlanned && workSetsPlanned > 0
      ? Math.round((workSetsWithKnownPlan / workSetsPlanned) * 100)
      : null;

  const countedForAdherence =
    scope === 'block' && blockContext
      ? blockContext.isDeloadActive
        ? blockContext.deloadCompletedSessions
        : blockContext.completedSessions
      : planMatchedSessions > 0 || otherPlanOrImportedSessions === 0
        ? planMatchedSessions
        : currentStrengthLogs.length;

  const adherencePctToDate =
    plannedToDate && plannedToDate > 0
      ? Math.min(200, Math.round((countedForAdherence / plannedToDate) * 100))
      : null;

  // Missed templates in current window (only meaningful when >= 1 session happened & period has >= 4 days elapsed)
  const completedTemplateIds = new Set(currentStrengthLogs.map((l) => l.templateId));
  const missedTemplateTitles =
    templates.length > 0 && currentWindow.elapsedDays >= 4 && currentStrengthLogs.length > 0
      ? templates
          .filter((t) => !completedTemplateIds.has(t.id))
          .map((t) => t.title)
          .slice(0, 2)
      : [];

  // 3. PRs in current window (recomputed cleanly from chronological history)
  const currentLogIdSet = new Set(currentStrengthLogs.map((l) => l.id));
  const prIds = computePrIdsInWindow(
    chronologicalLogs,
    currentLogIdSet,
    exercises,
    userBodyweightKg,
  );

  // 4. Comparable strength progress across exercises
  const currentRegularByEx = new Map<string, Array<{ dateKey: string; entry: HistoryEntry }>>();
  const baselineRegularByEx = new Map<string, Array<{ dateKey: string; entry: HistoryEntry }>>();
  const allCurrentExIds = new Set<string>();

  for (const log of currentStrengthLogs) {
    const dk = toLocalDateKey(new Date(log.finishedAt));
    for (const raw of log.entries) {
      const we = workingEntry(raw);
      if (!we.sets.some(validPerformance)) continue;
      allCurrentExIds.add(we.exerciseId);
      const enriched = withSessionMode(we, log);
      if (!isRegularStrengthSession(enriched)) continue;
      const list = currentRegularByEx.get(we.exerciseId) ?? [];
      list.push({ dateKey: dk, entry: enriched });
      currentRegularByEx.set(we.exerciseId, list);
    }
  }

  for (const log of baselineStrengthLogs) {
    const dk = toLocalDateKey(new Date(log.finishedAt));
    for (const raw of log.entries) {
      const we = workingEntry(raw);
      if (!we.sets.some(validPerformance)) continue;
      const enriched = withSessionMode(we, log);
      if (!isRegularStrengthSession(enriched)) continue;
      const list = baselineRegularByEx.get(we.exerciseId) ?? [];
      list.push({ dateKey: dk, entry: enriched });
      baselineRegularByEx.set(we.exerciseId, list);
    }
  }

  const trendItems: ExerciseTrendItem[] = [];
  let nonComparableCount = 0;
  let legacyContextComparisons = 0;
  let vsPreviousCount = 0;
  let withinPeriodCount = 0;

  for (const exId of allCurrentExIds) {
    const ex = exercises.get(exId);
    const currList = currentRegularByEx.get(exId) ?? [];
    if (currList.length === 0) {
      nonComparableCount++;
      continue;
    }
    const latestCurr = currList[currList.length - 1];
    const baseList = baselineRegularByEx.get(exId) ?? [];

    // Prefer newest comparable regular session in baseline window
    let matchedPrev: { dateKey: string; entry: HistoryEntry } | undefined;
    let confidence: 'exact' | 'legacy' = 'exact';
    let basis: 'vs_previous_period' | 'within_period' = 'vs_previous_period';

    for (let i = baseList.length - 1; i >= 0; i--) {
      const cmp = isContextComparable(latestCurr.entry, baseList[i].entry, ex);
      if (cmp.comparable) {
        matchedPrev = baseList[i];
        confidence = cmp.confidence;
        basis = 'vs_previous_period';
        break;
      }
    }

    // Fallback: if no comparable baseline session exists, check earliest comparable session inside current period
    if (!matchedPrev && currList.length >= 2) {
      for (let i = 0; i < currList.length - 1; i++) {
        if (currList[i].entry.logId && currList[i].entry.logId === latestCurr.entry.logId) {
          continue;
        }
        const cmp = isContextComparable(latestCurr.entry, currList[i].entry, ex);
        if (cmp.comparable) {
          matchedPrev = currList[i];
          confidence = cmp.confidence;
          basis = 'within_period';
          break;
        }
      }
    }

    if (!matchedPrev) {
      nonComparableCount++;
      continue;
    }

    if (confidence === 'legacy') legacyContextComparisons++;
    if (basis === 'vs_previous_period') vsPreviousCount++;
    else withinPeriodCount++;

    const prevPerf = evaluateEntryPerformance(matchedPrev.entry, ex, userBodyweightKg);
    const currPerf = evaluateEntryPerformance(latestCurr.entry, ex, userBodyweightKg);
    const { direction, e1RmDeltaPct, repsDelta, rirDelta } = classifyPairDirection({
      prev: prevPerf,
      curr: currPerf,
    });

    const localizedName = localizeExerciseName(
      exId,
      ex?.name ?? latestCurr.entry.exerciseName,
      lang,
    );

    const fmtSet = (s: { weightKg: number; reps: number }) =>
      currPerf.isTimeBased
        ? `${s.reps} ${en ? 'sec' : 'Sek.'}`
        : `${formatWeight(s.weightKg, massUnit, lang)} ${massUnit} × ${s.reps}`;

    const summaryText = `${fmtSet(prevPerf.bestSet)} → ${fmtSet(currPerf.bestSet)}`;

    trendItems.push({
      exerciseId: exId,
      exerciseName: localizedName,
      direction,
      comparisonBasis: basis,
      contextConfidence: confidence,
      isTimeBased: currPerf.isTimeBased,
      weightUnit: currPerf.weightUnit,
      previousBest: {
        weightKg: prevPerf.bestSet.weightKg,
        reps: prevPerf.bestSet.reps,
        e1Rm: prevPerf.bestE1Rm,
        dateKey: matchedPrev.dateKey,
      },
      currentBest: {
        weightKg: currPerf.bestSet.weightKg,
        reps: currPerf.bestSet.reps,
        e1Rm: currPerf.bestE1Rm,
        dateKey: latestCurr.dateKey,
      },
      e1RmDeltaPct,
      repsDelta,
      rirDelta,
      summaryText,
      isPrInPeriod: prIds.has(exId),
    });
  }

  // Sort trend items: falling or PRs/biggest absolute changes first for immediate decision relevance
  trendItems.sort((a, b) => {
    const score = (x: ExerciseTrendItem) =>
      (x.direction === 'falling' ? 1000 : x.isPrInPeriod ? 500 : x.direction === 'rising' ? 200 : 0) +
      Math.abs(x.e1RmDeltaPct ?? x.repsDelta * 2);
    return score(b) - score(a);
  });

  const risingCount = trendItems.filter((t) => t.direction === 'rising').length;
  const steadyCount = trendItems.filter((t) => t.direction === 'steady').length;
  const fallingCount = trendItems.filter((t) => t.direction === 'falling').length;
  const e1RmChanges = trendItems
    .filter((t) => !t.isTimeBased && t.e1RmDeltaPct !== null)
    .map((t) => t.e1RmDeltaPct!);
  const medianE1RmChangePct = median(e1RmChanges);

  const comparisonBasis: TrainingReviewReport['progress']['comparisonBasis'] =
    trendItems.length === 0
      ? 'none'
      : vsPreviousCount > 0 && withinPeriodCount > 0
        ? 'mixed'
        : vsPreviousCount > 0
          ? 'vs_previous_period'
          : 'within_period';

  let progressStatus: OverallProgressStatus = 'insufficient';
  if (trendItems.length >= 2) {
    if (
      risingCount > fallingCount &&
      ((medianE1RmChangePct !== null && medianE1RmChangePct >= 1.5) ||
        risingCount >= Math.ceil(trendItems.length * 0.5))
    ) {
      progressStatus = 'rising';
    } else if (
      fallingCount > risingCount &&
      ((medianE1RmChangePct !== null && medianE1RmChangePct <= -1.5) ||
        fallingCount >= Math.ceil(trendItems.length * 0.5))
    ) {
      progressStatus = 'falling';
    } else if (risingCount > 0 && fallingCount > 0) {
      progressStatus = 'mixed';
    } else {
      progressStatus = 'steady';
    }
  }

  // 5. Muscle volume (consistent with shared/atlas/data.ts 1.0x primary + 0.5x secondary)
  const currentAtlasSummary: Summary = summarize(toAtlasSessions(currentStrengthLogs, exercises));
  const baselineAtlasSummary: Summary = summarize(toAtlasSessions(baselineStrengthLogs, exercises));
  const prevByRegion = new Map(baselineAtlasSummary.rows.map((r) => [r.id, r]));

  const allVolumeRegions: MuscleVolumeRow[] = currentAtlasSummary.rows
    .map((row) => {
      const prevRow = prevByRegion.get(row.id);
      const prevEff = prevRow?.effectiveSets ?? 0;
      return {
        region: row.id,
        label: regionLabel(row.id, lang),
        directSets: row.sets,
        secondarySets: row.involved,
        effectiveSets: row.effectiveSets,
        previousEffectiveSets: prevEff,
        deltaEffectiveSets: Math.round((row.effectiveSets - prevEff) * 10) / 10,
      };
    })
    .filter((r) => r.effectiveSets > 0 || r.previousEffectiveSets > 0)
    .sort((a, b) => b.effectiveSets - a.effectiveSets || Math.abs(b.deltaEffectiveSets) - Math.abs(a.deltaEffectiveSets));

  const totalEffectiveSets =
    Math.round(currentAtlasSummary.rows.reduce((s, r) => s + r.effectiveSets, 0) * 10) / 10;
  const previousTotalEffectiveSets =
    Math.round(baselineAtlasSummary.rows.reduce((s, r) => s + r.effectiveSets, 0) * 10) / 10;

  // 6. Stagnation / Plateaus (strictly consistent with evaluateExercisePlateau)
  const fullHistoryByEx = new Map<string, HistoryEntry[]>();
  for (let i = chronologicalLogs.length - 1; i >= 0; i--) {
    const log = chronologicalLogs[i];
    if (!isStrengthWorkoutLog(log)) continue;
    for (const raw of log.entries) {
      const we = workingEntry(raw);
      if (!we.sets.some(validPerformance)) continue;
      const list = fullHistoryByEx.get(we.exerciseId) ?? [];
      list.push(withSessionMode(we, log));
      fullHistoryByEx.set(we.exerciseId, list);
    }
  }

  // Evaluate exercises trained in current window (or last 42 days if week just started with 0 sessions)
  const plateauCandidates = new Set<string>(allCurrentExIds);
  if (plateauCandidates.size === 0 && chronologicalLogs.length > 0) {
    const recentCutoff = todayDay - 42;
    for (const log of chronologicalLogs) {
      if (localDay(log.finishedAt) < recentCutoff) continue;
      for (const e of log.entries) {
        if (workingEntry(e).sets.length > 0) plateauCandidates.add(e.exerciseId);
      }
    }
  }

  const plateaus: PlateauItem[] = [];
  for (const exId of plateauCandidates) {
    const ex = exercises.get(exId);
    if (!ex || ex.isTimeBased) continue;
    const hist = fullHistoryByEx.get(exId) ?? [];
    if (hist.length < PLATEAU_SESSIONS) continue;
    const assessment = evaluateExercisePlateau(hist, ex.weightUnit, userBodyweightKg, {
      bodyweightFactor: ex.bodyweightFactor,
    });
    if (!assessment.isPlateau) continue;

    const comparablePlateau = plateauHistory(hist.map(workingEntry));
    const recentSlice = comparablePlateau.slice(0, assessment.sessionsCount);
    const allSets = recentSlice.flatMap((h) => {
      const valid = workingEntry(h).sets.filter(validPerformance);
      const primary = valid.filter(isPrimaryWorking);
      return primary.length > 0 ? primary : valid;
    });
    let limitCount = 0;
    for (const h of recentSlice) {
      const valid = workingEntry(h).sets.filter(validPerformance);
      const primary = valid.filter(isPrimaryWorking);
      const setsToCheck = primary.length > 0 ? primary : valid;
      for (const s of setsToCheck) {
        if (isLimitForTarget(s, h.targetRir)) limitCount++;
      }
    }
    const limitSharePct = allSets.length > 0 ? Math.round((limitCount / allSets.length) * 100) : 0;
    const rirSum = summarizeRir(allSets);
    const latestRegular = recentSlice[0];
    const latestSet = latestRegular
      ? bestWorkingSet(latestRegular, ex) ?? latestRegular.sets[0]
      : undefined;
    const lastSetLabel = latestSet
      ? `${formatWeight(latestSet.weightKg, massUnit, lang)} ${massUnit} × ${latestSet.reps}`
      : '–';

    const note =
      limitSharePct >= 40
        ? en
          ? `Unchanged for ${assessment.sessionsCount} regular sessions with frequent limit sets (${limitSharePct}%).`
          : `Seit ${assessment.sessionsCount} regulären Einheiten unverändert, häufig am Limit (${limitSharePct} %).`
        : rirSum && rirSum.avgRir >= 2.5
          ? en
            ? `Unchanged for ${assessment.sessionsCount} regular sessions with reserve (avg RIR ${formatLocalizedNumber(rirSum.avgRir, lang, 1, 1)}).`
            : `Seit ${assessment.sessionsCount} regulären Einheiten unverändert bei spürbarer Reserve (Ø RIR ${formatLocalizedNumber(rirSum.avgRir, lang, 1, 1)}).`
          : en
            ? `No load, rep, e1RM or RIR increase across ${assessment.sessionsCount} comparable regular sessions.`
            : `Seit ${assessment.sessionsCount} vergleichbaren regulären Einheiten ohne Plus bei Last, Wdh., e1RM oder RIR.`;

    plateaus.push({
      exerciseId: exId,
      exerciseName: localizeExerciseName(exId, ex.name, lang),
      sessionsCount: assessment.sessionsCount,
      lastSetLabel,
      limitSharePct,
      avgRir: rirSum?.avgRir ?? null,
      note,
    });
  }
  plateaus.sort((a, b) => b.sessionsCount - a.sessionsCount || b.limitSharePct - a.limitSharePct);

  // 7. Fatigue observation in current period (strictly observed limit share, never causal claim)
  const currentRegularLogs = currentStrengthLogs.filter((l) => !isReducedModeLog(l));
  const currentAllWorkingSets = currentStrengthLogs.flatMap((l) =>
    l.entries.flatMap((e) =>
      workingEntry(e).sets.map((s) => ({ set: s, targetRir: e.targetRir })),
    ),
  );
  const limitWorkingSets = currentAllWorkingSets.filter(({ set, targetRir }) =>
    isLimitForTarget(set, targetRir),
  ).length;
  const periodLimitShare =
    currentAllWorkingSets.length > 0
      ? limitWorkingSets / currentAllWorkingSets.length
      : 0;
  const highLimitLoadObserved =
    currentAllWorkingSets.length >= 6 && periodLimitShare >= 0.4;

  // 8. Data quality classification
  const totalReducedCount =
    reducedModeCounts.lowSleep +
    reducedModeCounts.express +
    reducedModeCounts.comeback +
    reducedModeCounts.deload;

  const dataQuality: DataQuality =
    chronologicalLogs.length === 0
      ? 'empty'
      : currentStrengthLogs.length === 0 ||
          (trendItems.length < 2 && currentRegularLogs.length < 2)
        ? 'limited'
        : 'solid';

  // 9. Deviation explanations (strictly observed values, no causal fabrication)
  const explanations: DeviationExplanation[] = [];

  if (currentWindow.isInProgress && scope !== 'block') {
    explanations.push({
      id: 'period_in_progress',
      epistemic: 'observation',
      text: en
        ? `${currentWindow.label} is still in progress (day ${currentWindow.elapsedDays} of ${currentWindow.nominalDays}). Raw totals are not yet directly comparable to the full previous period.`
        : `${currentWindow.label} läuft noch (Tag ${currentWindow.elapsedDays} von ${currentWindow.nominalDays}). Rohsummen sind erst zum Ende direkt mit dem vollen Vorzeitraum vergleichbar.`,
    });
  }

  if (startedMidPeriod) {
    explanations.push({
      id: 'started_mid_period',
      epistemic: 'observation',
      text: en
        ? 'Your current plan started during this period; planned sessions only count from that start date.'
        : 'Dein aktueller Plan begann erst innerhalb dieses Zeitraums; geplante Einheiten zählen erst ab diesem Startdatum.',
    });
  }

  if (blockContext?.isDeloadActive) {
    explanations.push({
      id: 'block_deload_active',
      epistemic: 'observation',
      text: en
        ? `Recovery phase active in "${blockContext.name}" (${blockContext.deloadCompletedSessions}/${blockContext.deloadTargetSessions} sessions): lower volume and loads are intentional and excluded from strength comparisons.`
        : `Erholungsphase in „${blockContext.name}“ aktiv (${blockContext.deloadCompletedSessions}/${blockContext.deloadTargetSessions} Einheiten): geringeres Volumen und leichtere Lasten sind geplant und aus dem Kraftvergleich ausgeklammert.`,
    });
  }

  if (totalReducedCount > 0) {
    const parts: string[] = [];
    if (reducedModeCounts.lowSleep > 0) {
      parts.push(`${reducedModeCounts.lowSleep}× ${en ? 'Low sleep' : 'Wenig Schlaf'}`);
    }
    if (reducedModeCounts.express > 0) {
      parts.push(`${reducedModeCounts.express}× Express`);
    }
    if (reducedModeCounts.comeback > 0) {
      parts.push(`${reducedModeCounts.comeback}× ${en ? 'Comeback' : 'Wiedereinstieg'}`);
    }
    if (reducedModeCounts.deload > 0) {
      parts.push(`${reducedModeCounts.deload}× Deload`);
    }
    explanations.push({
      id: 'reduced_modes',
      epistemic: 'observation',
      text: en
        ? `${totalReducedCount} of ${currentStrengthLogs.length} sessions used reduced modes (${parts.join(', ')}) and are excluded from comparable strength trends.`
        : `${totalReducedCount} von ${currentStrengthLogs.length} Einheiten liefen in reduzierten Modi (${parts.join(', ')}) und fließen nicht als Leistungsabfall in den Kraftvergleich ein.`,
    });
  }

  if (partialSessions > 0) {
    explanations.push({
      id: 'partial_sessions',
      epistemic: 'observation',
      text: en
        ? `${partialSessions} ${partialSessions === 1 ? 'session was' : 'sessions were'} partial (fewer working sets completed than planned).`
        : `${partialSessions} ${partialSessions === 1 ? 'Einheit war ein Teil-Workout' : 'Einheiten waren Teil-Workouts'} (weniger Arbeitssätze als geplant abgeschlossen).`,
    });
  }

  if (otherPlanOrImportedSessions > 0) {
    explanations.push({
      id: 'other_plan_or_import',
      epistemic: 'observation',
      text: en
        ? `${otherPlanOrImportedSessions} ${otherPlanOrImportedSessions === 1 ? 'session came' : 'sessions came'} from a different plan or imported history and are listed separately from current plan units.`
        : `${otherPlanOrImportedSessions} ${otherPlanOrImportedSessions === 1 ? 'Einheit stammt' : 'Einheiten stammen'} aus einem anderen Plan oder Import und werden getrennt von aktuellen Planeinheiten gezählt.`,
    });
  }

  if (nonComparableCount > 0 && currentStrengthLogs.length > 0) {
    explanations.push({
      id: 'non_comparable_exercises',
      epistemic: 'observation',
      text: en
        ? `${nonComparableCount} ${nonComparableCount === 1 ? 'exercise had' : 'exercises had'} no comparable match (changed equipment, rep range, reduced mode, or only 1 regular session) and ${nonComparableCount === 1 ? 'was' : 'were'} left out of the trend.`
        : `${nonComparableCount} ${nonComparableCount === 1 ? 'Übung hatte' : 'Übungen hatten'} keinen passenden Vergleich (Geräte- oder Wdh.-Wechsel, reduzierter Modus oder nur 1 reguläre Einheit) und bleiben außerhalb des Trends.`,
    });
  }

  if (legacyContextComparisons > 0) {
    explanations.push({
      id: 'legacy_context',
      epistemic: 'estimate',
      text: en
        ? `${legacyContextComparisons} ${legacyContextComparisons === 1 ? 'comparison uses' : 'comparisons use'} older or imported entries without full device/rep-range metadata; matched conservatively by performed reps.`
        : `${legacyContextComparisons} ${legacyContextComparisons === 1 ? 'Vergleich nutzt' : 'Vergleiche nutzen'} ältere oder importierte Einträge ohne vollständige Geräte-/Wdh.-Metadaten und orientiert sich konservativ an den absolvierten Wdh.`,
    });
  }

  if (highLimitLoadObserved && !blockContext?.isDeloadActive) {
    const pct = Math.round(periodLimitShare * 100);
    explanations.push({
      id: 'high_limit_share',
      epistemic: 'observation',
      text: en
        ? `${pct}% of recorded working sets were rated at the limit (${limitWorkingSets} of ${currentAllWorkingSets.length} sets).`
        : `${pct} % der erfassten Arbeitssätze lagen am Limit (${limitWorkingSets} von ${currentAllWorkingSets.length} Sätzen).`,
    });
  }

  // Optional parallel body observation (strictly non-causal, strictly omitted when hidden)
  let bodyContextNote: string | null = null;
  if (!hideBodyMetrics && bodyMetrics.length > 0) {
    const dedupByDay = (startDay: number, endDay: number): number[] => {
      const byDate = new Map<string, number>();
      const sorted = [...bodyMetrics]
        .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 0)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            (a.weightMeasuredAt ?? a.createdAt) - (b.weightMeasuredAt ?? b.createdAt),
        );
      for (const m of sorted) {
        const d = dayNumber(m.date);
        if (d >= startDay && d <= endDay) byDate.set(m.date, m.weightKg!);
      }
      return [...byDate.values()];
    };
    const periodWeights = dedupByDay(currentWindow.startDay, currentWindow.endDay);
    const baseWeights = baselineWindow
      ? dedupByDay(baselineWindow.startDay, baselineWindow.endDay)
      : [];
    if (periodWeights.length >= 2 && baseWeights.length >= 2) {
      const avgCurr =
        periodWeights.reduce((s, w) => s + w, 0) / periodWeights.length;
      const avgBase =
        baseWeights.reduce((s, w) => s + w, 0) / baseWeights.length;
      const diffKg = Math.round((avgCurr - avgBase) * 10) / 10;
      if (Math.abs(diffKg) >= 0.4) {
        const sign = diffKg > 0 ? '+' : '−';
        bodyContextNote = en
          ? `Observed alongside training: average recorded body weight changed by ${sign}${formatWeight(Math.abs(diffKg), massUnit, lang)} ${massUnit} (${periodWeights.length} vs. ${baseWeights.length} days). Weight shifts alone do not establish fat or muscle change.`
          : `Parallel beobachtet: Das erfasste Durchschnittsgewicht veränderte sich um ${sign}${formatWeight(Math.abs(diffKg), massUnit, lang)} ${massUnit} (${periodWeights.length} vs. ${baseWeights.length} Tage). Allein daraus lässt sich kein Fett- oder Muskelanteil ableiten.`;
      }
    }
  }

  // 10. Headline, summary & limited-data notice
  let headline: string;
  let headlineEpistemic: EpistemicKind = 'observation';
  let summaryText: string;
  let limitedDataNotice: string | undefined;

  if (dataQuality === 'empty') {
    headline = en ? 'No training data yet' : 'Noch keine Trainingsdaten';
    headlineEpistemic = 'observation';
    summaryText = en
      ? 'After your first regular workouts, comparable progress, plan adherence, and stagnation checks will appear here locally.'
      : 'Nach deinen ersten regulären Einheiten erscheinen hier lokal berechnete Fortschritte, Planumsetzung und Plateau-Hinweise.';
    limitedDataNotice = en
      ? 'At least two comparable regular sessions per exercise are needed before a trend can be evaluated.'
      : 'Für einen belastbaren Trend braucht es mindestens zwei vergleichbare reguläre Einheiten pro Übung.';
  } else if (currentStrengthLogs.length === 0) {
    headline =
      scope === 'week'
        ? en
          ? 'No strength session yet this week'
          : 'Diese Woche noch keine Krafteinheit'
        : scope === 'month'
          ? en
            ? `No strength session yet in ${currentWindow.label}`
            : `Im ${currentWindow.label} noch keine Krafteinheit`
          : en
            ? 'No strength session in this block yet'
            : 'In diesem Block noch keine Krafteinheit';
    headlineEpistemic = 'observation';
    summaryText =
      baselineStrengthLogs.length > 0
        ? en
          ? `${baselineStrengthLogs.length} strength ${baselineStrengthLogs.length === 1 ? 'session was' : 'sessions were'} logged in the prior period (${baselineWindow?.label}).`
          : `Im Vorzeitraum (${baselineWindow?.label}) ${baselineStrengthLogs.length === 1 ? 'wurde 1 Krafteinheit' : `wurden ${baselineStrengthLogs.length} Krafteinheiten`} erfasst.`
        : en
          ? 'Complete a workout in this period to build a direct comparison.'
          : 'Schließe eine Einheit in diesem Zeitraum ab, um einen direkten Vergleich aufzubauen.';
    limitedDataNotice = en
      ? 'Limited data in the selected period — no trend calculated.'
      : 'Im gewählten Zeitraum liegen noch keine Krafteinheiten für einen Trendvergleich vor.';
  } else if (progressStatus === 'insufficient') {
    headline = en
      ? 'Limited comparison data so far'
      : 'Begrenzte Vergleichsbasis';
    headlineEpistemic = 'observation';
    summaryText = en
      ? `${currentStrengthLogs.length} strength ${currentStrengthLogs.length === 1 ? 'session' : 'sessions'} logged (${workSetsCompleted} working sets), with ${trendItems.length} comparable exercise ${trendItems.length === 1 ? 'pair' : 'pairs'} so far.`
      : `${currentStrengthLogs.length} ${currentStrengthLogs.length === 1 ? 'Krafteinheit' : 'Krafteinheiten'} erfasst (${workSetsCompleted} Arbeitssätze), bisher ${trendItems.length} vergleichbare ${trendItems.length === 1 ? 'Übungspaarung' : 'Übungspaarungen'}.`;
    limitedDataNotice = en
      ? 'At least 2 comparable exercises across regular sessions (same device & rep range) are required for an overall trend.'
      : 'Für eine belastbare Trendaussage braucht es mindestens 2 vergleichbare Übungen aus regulären Einheiten (gleiches Gerät & Wdh.-Bereich).';
  } else if (progressStatus === 'rising') {
    headline = en
      ? `Progress across ${risingCount} of ${trendItems.length} comparable exercises`
      : `Fortschritt bei ${risingCount} von ${trendItems.length} vergleichbaren Übungen`;
    headlineEpistemic = medianE1RmChangePct !== null ? 'estimate' : 'observation';
    const pctPart =
      medianE1RmChangePct !== null
        ? en
          ? ` Median estimated e1RM ${medianE1RmChangePct > 0 ? '+' : ''}${formatLocalizedNumber(medianE1RmChangePct, lang, 1, 1)}%.`
          : ` Geschätzte e1RM im Median ${medianE1RmChangePct > 0 ? '+' : ''}${formatLocalizedNumber(medianE1RmChangePct, lang, 1, 1)} %.`
        : '';
    summaryText =
      (comparisonBasis === 'within_period'
        ? en
          ? 'Compared within the current period (no prior baseline for these exercises).'
          : 'Vergleich innerhalb des aktuellen Zeitraums (kein Vorzeitraum für diese Übungen).'
        : en
          ? `Compared against matching regular sessions from ${baselineWindow?.label ?? 'prior history'}.`
          : `Verglichen mit passenden regulären Einheiten aus ${baselineWindow?.label ?? 'der Vorhistorie'}.`) +
      pctPart;
  } else if (progressStatus === 'falling') {
    headline = en
      ? `Lower output on ${fallingCount} of ${trendItems.length} comparable exercises`
      : `Rückgang bei ${fallingCount} von ${trendItems.length} vergleichbaren Übungen`;
    headlineEpistemic = medianE1RmChangePct !== null ? 'estimate' : 'observation';
    const pctPart =
      medianE1RmChangePct !== null
        ? en
          ? ` Median estimated e1RM ${formatLocalizedNumber(medianE1RmChangePct, lang, 1, 1)}%.`
          : ` Geschätzte e1RM im Median ${formatLocalizedNumber(medianE1RmChangePct, lang, 1, 1)} %.`
        : '';
    summaryText =
      (highLimitLoadObserved
        ? en
          ? 'Observed alongside a high share of limit sets — single dips can still reflect normal day-to-day variation.'
          : 'Gleichzeitig lag ein hoher Anteil der Sätze am Limit — einzelne Abweichungen können auch normale Tagesschwankungen sein.'
        : en
          ? 'Observed across regular sessions in the same context; check fatigue, sleep, or session load before changing your plan.'
          : 'Beobachtet in regulären Einheiten im selben Kontext; prüfe Belastung und Tagesform, bevor du den Plan änderst.') +
      pctPart;
  } else if (progressStatus === 'mixed') {
    headline = en
      ? `Mixed progress (${risingCount} up, ${fallingCount} down)`
      : `Gemischtes Bild (${risingCount} steigend, ${fallingCount} fallend)`;
    headlineEpistemic = 'estimate';
    summaryText = en
      ? `${risingCount} comparable exercises moved up, ${steadyCount} held steady, and ${fallingCount} dipped — look at individual lifts below.`
      : `${risingCount} vergleichbare Übungen legten zu, ${steadyCount} blieben konstant und ${fallingCount} lagen niedriger — Details stehen je Übung bereit.`;
  } else {
    headline = en
      ? `Steady performance across ${trendItems.length} comparable exercises`
      : `Konstante Leistung bei ${trendItems.length} vergleichbaren Übungen`;
    headlineEpistemic = 'observation';
    summaryText =
      plateaus.length > 0
        ? en
          ? `${plateaus.length} ${plateaus.length === 1 ? 'exercise has' : 'exercises have'} stayed unchanged for at least ${PLATEAU_SESSIONS} regular sessions.`
          : `${plateaus.length} ${plateaus.length === 1 ? 'Übung stagniert' : 'Übungen stagnieren'} seit mindestens ${PLATEAU_SESSIONS} regulären Einheiten.`
        : en
          ? 'Loads and reps stayed within ±2% of prior comparable sessions.'
          : 'Lasten und Wiederholungen lagen innerhalb von ±2 % zum Vergleichsstand.';
  }

  // 11. Concrete, prioritized next-step suggestions (max 2, strictly labeled as suggestion)
  const actions: ReviewAction[] = [];

  if (dataQuality === 'empty') {
    actions.push({
      id: 'start_baseline',
      epistemic: 'suggestion',
      title: en ? 'Build a clean comparison base' : 'Vergleichsbasis aufbauen',
      detail: en
        ? 'Log 2–3 regular workouts on your plan so OMUS can compare identical exercises, devices, and rep ranges.'
        : 'Erfasse 2–3 reguläre Einheiten nach Plan, damit OMUS identische Übungen, Geräte und Wdh.-Bereiche vergleichen kann.',
      kind: 'open_plan',
      actionLabel: en ? 'Review plan' : 'Plan ansehen',
    });
  } else {
    // Priority 1: Fatigue / Deload consideration when high limit share + falling lifts
    if (highLimitLoadObserved && fallingCount >= 2 && !blockContext?.isDeloadActive) {
      actions.push({
        id: 'consider_lighter_session',
        epistemic: 'suggestion',
        title: en ? 'Consider a lighter next session' : 'Ruhigere nächste Einheit erwägen',
        detail: en
          ? `${fallingCount} comparable exercises dipped while ${Math.round(periodLimitShare * 100)}% of sets hit the limit. A lighter session or recovery cycle may help restore quality.`
          : `${fallingCount} vergleichbare Übungen lagen niedriger, während ${Math.round(periodLimitShare * 100)} % der Sätze am Limit waren. Eine ruhigere Einheit oder Entlastung kann helfen.`,
        kind: blockContext ? 'open_block' : 'choose_low_sleep',
        actionLabel: blockContext
          ? en
            ? 'Open block'
            : 'Block prüfen'
          : en
            ? 'Low-sleep mode'
            : 'Wenig Schlaf wählen',
      });
    }

    // Priority 2: Top plateau exercise
    if (plateaus.length > 0 && actions.length < 2) {
      const topPlateau = plateaus[0];
      const suggestionCopy =
        topPlateau.limitSharePct >= 40
          ? en
            ? `Unchanged for ${topPlateau.sessionsCount} regular sessions with frequent limit sets. Review rest time, exercise order, or an alternative in your plan.`
            : `Seit ${topPlateau.sessionsCount} regulären Einheiten unverändert und oft am Limit. Prüfe Pausenzeit, Übungsreihenfolge oder eine Alternative im Plan.`
          : en
            ? `Unchanged for ${topPlateau.sessionsCount} regular sessions (${topPlateau.lastSetLabel}). Next session, aim for +1 clean rep or review progression settings.`
            : `Seit ${topPlateau.sessionsCount} regulären Einheiten unverändert (${topPlateau.lastSetLabel}). Peile beim nächsten Mal +1 saubere Wdh. an oder prüfe die Progression.`;
      actions.push({
        id: `plateau_${topPlateau.exerciseId}`,
        epistemic: 'suggestion',
        title: en
          ? `Review plateau: ${topPlateau.exerciseName}`
          : `Stagnation prüfen: ${topPlateau.exerciseName}`,
        detail: suggestionCopy,
        kind: 'open_exercise',
        actionLabel: en ? 'Open exercise' : 'Übung öffnen',
        exerciseId: topPlateau.exerciseId,
      });
    }

    // Priority 3: Adherence or frequent partial sessions (only if period has progressed enough and not in deload)
    const adherenceLow =
      !blockContext?.isDeloadActive &&
      plannedToDate !== null &&
      plannedToDate >= 2 &&
      adherencePctToDate !== null &&
      adherencePctToDate < 70 &&
      currentWindow.elapsedDays >= 4;
    const manyPartials =
      !blockContext?.isDeloadActive &&
      partialSessions >= 2 &&
      currentStrengthLogs.length >= 2;

    if ((adherenceLow || manyPartials) && actions.length < 2) {
      actions.push({
        id: 'review_plan_fit',
        epistemic: 'suggestion',
        title: manyPartials
          ? en
            ? 'Check session length in your plan'
            : 'Einheitsumfang im Plan prüfen'
          : en
            ? 'Check weekly target & schedule'
            : 'Wochenziel und Planrhythmus prüfen',
        detail: manyPartials
          ? en
            ? `${partialSessions} partial workouts were logged. Adjusting target sets or using a session time budget may make full completion easier.`
            : `${partialSessions} Teil-Workouts wurden erfasst. Ein etwas kompakterer Satzumfang oder das Zeitbudget kann vollständige Einheiten erleichtern.`
          : en
            ? `${countedForAdherence} of ${plannedToDate} planned sessions completed so far${missedTemplateTitles.length ? ` (open: ${missedTemplateTitles.join(', ')})` : ''}. Check whether your weekly target still fits your routine.`
            : `Bisher ${countedForAdherence} von ${plannedToDate} geplanten Einheiten absolviert${missedTemplateTitles.length ? ` (offen: ${missedTemplateTitles.join(', ')})` : ''}. Prüfe, ob das Wochenziel zu deinem Alltag passt.`,
        kind: 'open_plan',
        actionLabel: en ? 'Open plan' : 'Zum Plan',
      });
    }

    // Priority 4: Active block priority check if behind target volume
    if (
      blockContext &&
      !blockContext.isDeloadActive &&
      blockContext.completedSessions >= 3 &&
      actions.length < 2
    ) {
      const laggingPriority = blockContext.priorityStatuses.find(
        (p) => p.plannedEffectivePerWeek >= 4 && p.actualEffectivePerWeek < p.plannedEffectivePerWeek * 0.7,
      );
      if (laggingPriority) {
        actions.push({
          id: `block_priority_${laggingPriority.focus}`,
          epistemic: 'suggestion',
          title: en
            ? `Block focus ${laggingPriority.label} below plan`
            : `Blockfokus ${laggingPriority.label} unter Plan`,
          detail: en
            ? `Observed ~${formatLocalizedNumber(laggingPriority.actualEffectivePerWeek, lang, 1, 1)} effective sets/wk vs. ${formatLocalizedNumber(laggingPriority.plannedEffectivePerWeek, lang, 1, 1)} planned (incl. 0.5× secondary). Check block progress or missed workouts.`
            : `Beobachtet ~${formatLocalizedNumber(laggingPriority.actualEffectivePerWeek, lang, 1, 1)} eff. Sätze/Wo. gegenüber ${formatLocalizedNumber(laggingPriority.plannedEffectivePerWeek, lang, 1, 1)} geplant (inkl. 0,5× Nebenbelastung). Prüfe Blockstand oder offene Einheiten.`,
          kind: 'open_block',
          actionLabel: en ? 'Open block' : 'Block öffnen',
        });
      }
    }

    // Priority 5: Calm reinforcement when steady/rising and no issues
    if (actions.length === 0) {
      if (progressStatus === 'rising' && trendItems[0]) {
        actions.push({
          id: 'keep_course',
          epistemic: 'suggestion',
          title: en ? 'Keep the current plan steady' : 'Kurs ruhig beibehalten',
          detail: en
            ? `Comparable lifts are trending upward${prIds.size > 0 ? ` (${prIds.size} new ${prIds.size === 1 ? 'PR' : 'PRs'})` : ''}. No plan changes needed right now.`
            : `Vergleichbare Übungen entwickeln sich positiv${prIds.size > 0 ? ` (${prIds.size} ${prIds.size === 1 ? 'neuer Rekord' : 'neue Rekorde'})` : ''}. Aktuell besteht kein Änderungsbedarf am Plan.`,
          kind: 'open_exercise',
          actionLabel: en ? `View ${trendItems[0].exerciseName}` : `${trendItems[0].exerciseName} ansehen`,
          exerciseId: trendItems[0].exerciseId,
        });
      } else {
        actions.push({
          id: 'collect_more_comparable',
          epistemic: 'suggestion',
          title: en ? 'Continue logging comparable sessions' : 'Weitere vergleichbare Einheiten sammeln',
          detail: en
            ? 'Keep equipment variants and rep ranges consistent across regular sessions so trends become clearer.'
            : 'Halte Gerätevariante und Wdh.-Bereich in regulären Einheiten stabil, damit Trends noch klarer sichtbar werden.',
          kind: 'open_plan',
          actionLabel: en ? 'Open plan' : 'Zum Plan',
        });
      }
    }
  }

  return {
    scope,
    availableScopes,
    dataQuality,
    currentWindow,
    baselineWindow,
    headline,
    headlineEpistemic,
    summaryText,
    limitedDataNotice,
    progress: {
      status: progressStatus,
      comparableCount: trendItems.length,
      nonComparableCount,
      risingCount,
      steadyCount,
      fallingCount,
      medianE1RmChangePct,
      comparisonBasis,
      prCount: prIds.size,
      prExerciseIds: [...prIds],
      exercises: trendItems,
    },
    adherence: {
      plannedNominal,
      plannedToDate,
      plannedIsEstimate,
      startedMidPeriod,
      completedStrengthSessions: currentStrengthLogs.length,
      planMatchedSessions,
      otherPlanOrImportedSessions,
      cardioOnlySessions,
      partialSessions,
      reducedModeCounts,
      workSetsCompleted,
      workSetsPlanned,
      setCompletionPct,
      adherencePctToDate,
      previousCompletedStrengthSessions: baselineStrengthLogs.length,
      previousWorkSetsCompleted,
      missedTemplateTitles,
    },
    volume: {
      totalDirectSets: currentAtlasSummary.total,
      totalEffectiveSets,
      previousTotalEffectiveSets,
      topRegions: allVolumeRegions.slice(0, 5),
      allRegions: allVolumeRegions,
    },
    plateaus,
    explanations,
    actions: actions.slice(0, 2),
    blockContext,
    bodyContextNote,
    dataBasis: {
      currentRangeLabel: formatRangeShort(currentWindow.startDay, currentWindow.endDay, lang),
      baselineRangeLabel: baselineWindow
        ? formatRangeShort(baselineWindow.startDay, baselineWindow.endDay, lang)
        : null,
      regularStrengthSessions: currentRegularLogs.length,
      reducedModeSessions: totalReducedCount,
      partialSessions,
      otherPlanOrImportedSessions,
      cardioOnlySessions,
      comparableExercises: trendItems.length,
      nonComparableExercises: nonComparableCount,
      legacyContextComparisons,
      prCountInPeriod: prIds.size,
      bodyMetricsVisible: !hideBodyMetrics,
    },
  };
}
