import { fatigueOrder, hasAxialLoad } from '../components/onboarding/coachPlan';
import { computeIntervalTotalMinutes, type PlannedCardioBlock } from './cardio';
import { isWorking } from './setDetails';
import type {
  ActiveExerciseState,
  ActiveSet,
  ActiveWorkout,
  Exercise,
  MuscleGroup,
  SessionMode,
  TemplateSlot,
  WorkoutLog,
  WorkoutTemplate,
  WorkoutTimingSummary,
} from '../types/training';

// ── Shared Baseline Constants ────────────────────────────────────────────────

const MAX_HISTORY_AGE_DAYS = 180;
const RECENCY_HALF_LIFE_DAYS = 45;
const MIN_SAMPLES_TO_ADAPT = 3;
const PERSONALIZED_SAMPLE_THRESHOLD = 6;
const SHRINKAGE_PRIOR_K = 4;
const MAX_PERSONAL_WEIGHT = 0.85;
const MIN_VALID_WORKING_SETS = 4;
const MIN_COMPLETION_RATIO = 0.65;
const MIN_PLAUSIBLE_DURATION_SEC = 5 * 60;
const MAX_PLAUSIBLE_DURATION_SEC = 3 * 60 * 60;
const MIN_PACE_RATIO_HARD = 0.55;
const MAX_PACE_RATIO_HARD = 1.85;
const MIN_PACE_RATIO_WINSOR = 0.65;
const MAX_PACE_RATIO_WINSOR = 1.55;
const MIN_FINAL_PACE_FACTOR = 0.72;
const MAX_FINAL_PACE_FACTOR = 1.40;
const IDLE_GAP_THRESHOLD_SEC = 8 * 60; // 8 minutes between sets indicates interruption

export interface ResolvedSlotTiming {
  slotId?: string;
  primaryExerciseId: string;
  targetSets: number;
  minReps?: number;
  maxReps?: number;
  restSeconds: number;
  warmupEnabled: boolean;
  supersetWithNext?: boolean;
}

export type EstimateConfidence = 'baseline' | 'learning' | 'personalized';

export interface PersonalPaceCalibration {
  paceFactor: number;
  spreadRatio: number;
  sampleCount: number;
  sameTemplateCount: number;
  excludedOutlierCount: number;
  confidence: EstimateConfidence;
}

export interface PersonalDurationEstimate {
  /** Unadjusted rule-based baseline estimate (matches estimateWorkoutMinutes). */
  baselineMinutes: number;
  /** Personal point estimate in minutes (strength scaled by paceFactor + exact cardio). */
  estimatedMinutes: number;
  /** Lower bound of plausible duration range in minutes. */
  minMinutes: number;
  /** Upper bound of plausible duration range in minutes. */
  maxMinutes: number;
  /** Unscaled baseline strength minutes (without cardio). */
  baselineStrengthMinutes: number;
  /** Exact planned cardio minutes (never scaled by strength pace). */
  cardioMinutes: number;
  paceFactor: number;
  sampleCount: number;
  sameTemplateCount: number;
  excludedOutlierCount: number;
  confidence: EstimateConfidence;
}

export interface SessionTimeBudgetConfig {
  targetMinutes: number;
  prioritySlotIds?: string[];
  keepCardio?: boolean;
  allowSupersets?: boolean;
}

export interface ResolvedBudgetSlot {
  slot: TemplateSlot;
  originalTargetSets: number;
  targetSets: number;
  originalRestSeconds: number;
  restSeconds: number;
  warmupEnabled: boolean;
  supersetWithNext: boolean;
  isPinned: boolean;
  restCompressed: boolean;
  supersetAdded: boolean;
  setsTrimmed: number;
  warmupTrimmed: boolean;
}

export interface OmittedBudgetSlot {
  slot: TemplateSlot;
  reason: 'accessory' | 'time';
}

export interface BudgetSuggestion {
  id: 'omit_cardio' | 'raise_budget' | 'release_priorities' | 'enable_supersets';
  label: string;
  savedMinutes?: number;
  suggestedBudgetMinutes?: number;
}

export interface TimeBudgetPlan {
  budgetMinutes: number;
  baseSessionMode: SessionMode;
  fitsBudget: boolean;
  shortfallMinutes: number;
  minFeasibleMinutes: number;
  estimate: PersonalDurationEstimate;
  originalEstimate: PersonalDurationEstimate;
  slots: ResolvedBudgetSlot[];
  omittedSlots: OmittedBudgetSlot[];
  cardioBlocks: PlannedCardioBlock[];
  cardioOmitted: boolean;
  summaryChanges: string[];
  conflictReason?: string;
  suggestions: BudgetSuggestion[];
}

export interface ActiveRemainingEstimate {
  elapsedMinutes: number;
  remainingMinutes: number;
  remainingMin: number;
  remainingMax: number;
  projectedTotalMinutes: number;
  projectedEndAt: number;
  remainingWorkSets: number;
  remainingCardioMinutes: number;
  paceFactor: number;
  budgetTargetMinutes?: number;
  overBudgetMinutes: number;
}

export interface InWorkoutExerciseAdjustment {
  slotId: string;
  exerciseId: string;
  action: 'trim_sets' | 'skip_exercise' | 'trim_rest' | 'pair_superset';
  fromSets: number;
  toSets: number;
  fromRestSec: number;
  toRestSec: number;
  supersetWithNext?: boolean;
}

export interface InWorkoutAdjustmentPreview {
  targetRemainingMinutes: number;
  currentRemaining: ActiveRemainingEstimate;
  projectedRemainingMinutes: number;
  projectedRemainingMin: number;
  projectedRemainingMax: number;
  savedMinutes: number;
  fitsTarget: boolean;
  shortfallMinutes: number;
  omitUncompletedCardio: boolean;
  adjustments: InWorkoutExerciseAdjustment[];
  summaryChanges: string[];
  conflictReason?: string;
}

// ── Shared Baseline Duration Helpers ─────────────────────────────────────────

export function computePlannedCardioMinutes(
  cardioBlocks?: readonly PlannedCardioBlock[],
): number {
  return (cardioBlocks ?? []).reduce(
    (sum, block) =>
      sum +
      (block.mode === 'intervals' && block.intervals
        ? computeIntervalTotalMinutes(block.intervals)
        : Math.max(0, block.targetMinutes || 0)),
    0,
  );
}

/**
 * Computes exact unrounded strength minutes from already-resolved slots.
 * Uses the single shared formula behind `estimateWorkoutMinutes`.
 */
export function computeResolvedStrengthMinutes(
  items: readonly ResolvedSlotTiming[],
  options: {
    express?: boolean;
    includeBaseOverhead?: boolean;
    exercisesMap?: ReadonlyMap<string, Exercise>;
  } = {},
): number {
  const active = items.filter((item) => item.targetSets > 0);
  if (active.length === 0) return 0;

  const { express = false, includeBaseOverhead = true, exercisesMap } = options;
  let minutes = includeBaseOverhead ? (express ? 2 : 7) : 0;
  let warmups = 0;

  for (const [index, item] of active.entries()) {
    const exercise = exercisesMap?.get(item.primaryExerciseId);
    if (item.warmupEnabled) {
      minutes += express ? 1.5 : warmups === 0 ? 4 : 2.5;
      warmups++;
    }
    const repetitions = ((item.minReps ?? 8) + (item.maxReps ?? 12)) / 2;
    const setSeconds = exercise?.isTimeBased
      ? repetitions + 15
      : Math.max(45, repetitions * 3 + 15);
    const unilateralFactor = exercise?.isUnilateral ? 1.4 : 1;
    minutes += (item.targetSets * setSeconds * unilateralFactor) / 60;

    // Between-set rest; supersets alternate stations and overlap part of the pause.
    minutes +=
      (Math.max(0, item.targetSets - 1) * item.restSeconds) /
      60 *
      (item.supersetWithNext ? 0.65 : 1);

    if (index < active.length - 1) {
      minutes += item.supersetWithNext
        ? 0.5
        : Math.max(item.restSeconds / 60, express ? 1 : 2.25);
    }
  }
  return minutes;
}

/**
 * Formats a duration estimate as a calm human-readable range (e.g. "42–50 Min." or "~45 Min.").
 */
export function formatDurationRange(
  minMinutes: number,
  maxMinutes: number,
  lang: 'de' | 'en' = 'de',
): string {
  const unit = lang === 'en' ? 'min' : 'Min.';
  const lo = Math.max(1, Math.round(minMinutes));
  const hi = Math.max(lo, Math.round(maxMinutes));
  if (hi - lo <= 1) return `~${Math.round((lo + hi) / 2)} ${unit}`;
  return `${lo}–${hi} ${unit}`;
}

// ── Muscle Overlap & Priority Helpers ────────────────────────────────────────

function muscleRegion(m?: MuscleGroup): string {
  if (!m) return 'other';
  switch (m) {
    case 'chest':
    case 'chest_upper':
      return 'chest';
    case 'lats':
    case 'upper_back':
      return 'back';
    case 'front_delts':
    case 'side_delts':
    case 'rear_delts':
      return 'shoulders';
    case 'biceps':
      return 'biceps';
    case 'triceps':
      return 'triceps';
    case 'quads':
      return 'quads';
    case 'hamstrings':
      return 'hamstrings';
    case 'glutes':
    case 'adductors':
      return 'glutes';
    case 'calves':
      return 'calves';
    case 'abs':
      return 'abs';
    default:
      return m;
  }
}

export function isCompoundSlot(
  slot: Pick<TemplateSlot, 'primaryExerciseId' | 'warmupEnabled' | 'restSeconds'>,
  exercisesMap?: ReadonlyMap<string, Exercise>,
): boolean {
  const f = fatigueOrder(slot.primaryExerciseId);
  if (f === 0) {
    const ex = exercisesMap?.get(slot.primaryExerciseId);
    // Custom exercises default to fatigueOrder 0; check rest/warmup as tie-breaker if unknown
    if (ex && ex.isCustom) {
      return Boolean(slot.warmupEnabled) || slot.restSeconds >= 105;
    }
    return true;
  }
  return false;
}

export function canPairAsSuperset(
  aId: string,
  bId: string,
  exercisesMap?: ReadonlyMap<string, Exercise>,
): boolean {
  if (aId === bId) return false;
  // Never superset two heavy axial-loading exercises together
  if (hasAxialLoad(aId) && hasAxialLoad(bId)) return false;
  const exA = exercisesMap?.get(aId);
  const exB = exercisesMap?.get(bId);
  if (!exA || !exB) return false;
  // Never pair exercises targeting the same primary region
  if (muscleRegion(exA.primaryMuscle) === muscleRegion(exB.primaryMuscle)) return false;
  // Avoid pairing if A's primary muscle is B's primary or heavy synergist overlap on identical compounds
  const aPrimary = exA.primaryMuscle;
  const bPrimary = exB.primaryMuscle;
  if (exA.secondaryMuscles.includes(bPrimary) && exB.secondaryMuscles.includes(aPrimary)) {
    return false;
  }
  // Avoid pairing heavy push + triceps or heavy pull + biceps (causes premature local fatigue)
  if (
    (muscleRegion(aPrimary) === 'chest' && bPrimary === 'triceps') ||
    (muscleRegion(bPrimary) === 'chest' && aPrimary === 'triceps') ||
    (muscleRegion(aPrimary) === 'back' && bPrimary === 'biceps') ||
    (muscleRegion(bPrimary) === 'back' && aPrimary === 'biceps')
  ) {
    return false;
  }
  return true;
}

// ── Workout Timing Extraction (Minimal Local Metadata for New Logs) ──────────

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function weightedMedian(items: Array<{ value: number; weight: number }>): number {
  if (items.length === 0) return 1;
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const totalWeight = sorted.reduce((sum, x) => sum + x.weight, 0);
  if (totalWeight <= 0) return sorted[Math.floor(sorted.length / 2)].value;
  let acc = 0;
  const half = totalWeight / 2;
  for (const item of sorted) {
    acc += item.weight;
    if (acc >= half) return item.value;
  }
  return sorted[sorted.length - 1].value;
}

/**
 * Extracts minimal local timing diagnostics when finishing an active workout.
 * Older logs lack this field and are never backfilled synthetically.
 */
export function extractWorkoutTimingSummary(params: {
  active: ActiveWorkout;
  finishedAt: number;
  exercisesMap: ReadonlyMap<string, Exercise>;
}): WorkoutTimingSummary | undefined {
  const { active, finishedAt, exercisesMap } = params;
  const durationSec = Math.max(60, Math.round((finishedAt - active.startedAt) / 1000));
  const completedCardioSec = (active.cardioEntries ?? [])
    .filter((c) => c.completed && c.durationMinutes > 0)
    .reduce((sum, c) => sum + Math.round(c.durationMinutes * 60), 0);

  // Build baseline strength minutes for what was ACTUALLY completed in this workout
  const completedSlots: ResolvedSlotTiming[] = [];
  const allCompletedTimestamps: number[] = [];
  const intraExerciseIntervals: number[] = [];
  let firstCompletedHadWarmup = false;

  for (const exState of active.exercises) {
    const doneWorkSets = exState.sets.filter((s) => s.completed && s.reps > 0 && isWorking(s));
    const checkedWarmupCount = Object.keys(exState.checkedWarmups ?? {}).length;
    if (doneWorkSets.length === 0) continue;

    if (completedSlots.length === 0 && (checkedWarmupCount > 0 || (exState.warmupEnabled && !exState.warmupDismissed))) {
      firstCompletedHadWarmup = true;
    }

    completedSlots.push({
      slotId: exState.planSlotId ?? exState.slotId,
      primaryExerciseId: exState.exerciseId,
      targetSets: doneWorkSets.length,
      minReps: exState.minReps,
      maxReps: exState.maxReps,
      restSeconds: exState.restSeconds,
      warmupEnabled: checkedWarmupCount > 0 || Boolean(exState.warmupEnabled && !exState.warmupDismissed),
      supersetWithNext: Boolean(exState.supersetWithNext),
    });

    const exTimestamps = doneWorkSets
      .map((s) => s.completedAt)
      .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= active.startedAt && t <= finishedAt)
      .sort((a, b) => a - b);

    for (const ts of exTimestamps) {
      allCompletedTimestamps.push(ts);
    }
    for (let i = 1; i < exTimestamps.length; i++) {
      const dtSec = Math.round((exTimestamps[i] - exTimestamps[i - 1]) / 1000);
      if (dtSec >= 20 && dtSec <= IDLE_GAP_THRESHOLD_SEC) {
        intraExerciseIntervals.push(dtSec);
      }
    }
  }

  if (completedSlots.length === 0 && !active.timeBudget) {
    return undefined;
  }

  const baselineStrengthRaw = computeResolvedStrengthMinutes(completedSlots, {
    express: active.sessionMode === 'express',
    includeBaseOverhead: true,
    exercisesMap,
  });
  const baselineStrengthMinutes =
    baselineStrengthRaw > 0 ? Math.round(baselineStrengthRaw * 10) / 10 : undefined;

  const summary: WorkoutTimingSummary = {};
  if (baselineStrengthMinutes !== undefined) {
    summary.baselineStrengthMinutes = baselineStrengthMinutes;
  }
  if (active.timeBudget?.targetMinutes) {
    summary.budgetMinutes = active.timeBudget.targetMinutes;
  }

  allCompletedTimestamps.sort((a, b) => a - b);
  if (allCompletedTimestamps.length >= 2) {
    let pauseGapSec = 0;

    // 1) Long delay between workout start and first completed set (allow generous warmup allowance)
    const startDelaySec = Math.max(0, Math.round((allCompletedTimestamps[0] - active.startedAt) / 1000));
    const startThresholdSec = firstCompletedHadWarmup ? 15 * 60 : 10 * 60;
    const startAllowedSec = firstCompletedHadWarmup ? 8 * 60 : 4 * 60;
    if (startDelaySec > startThresholdSec) {
      pauseGapSec += startDelaySec - startAllowedSec;
    }

    // 2) Long idle gaps between consecutive completed sets (> 8 min)
    for (let i = 1; i < allCompletedTimestamps.length; i++) {
      const gapSec = Math.round((allCompletedTimestamps[i] - allCompletedTimestamps[i - 1]) / 1000);
      if (gapSec > IDLE_GAP_THRESHOLD_SEC) {
        pauseGapSec += gapSec - 240; // preserve 4 min normal transition/rest credit
      }
    }

    // 3) Forgotten finish after last set (subtract any completed cardio first)
    const lastSetTs = allCompletedTimestamps[allCompletedTimestamps.length - 1];
    const tailGapSec = Math.max(0, Math.round((finishedAt - lastSetTs) / 1000) - completedCardioSec);
    if (tailGapSec > IDLE_GAP_THRESHOLD_SEC) {
      pauseGapSec += tailGapSec - 180;
    }

    summary.pauseGapSec = Math.max(0, Math.round(pauseGapSec));
    const activeStrengthSec = Math.max(
      60,
      durationSec - completedCardioSec - summary.pauseGapSec,
    );
    summary.activeStrengthSec = Math.round(activeStrengthSec);
  }

  if (intraExerciseIntervals.length > 0) {
    summary.medianSetIntervalSec = Math.round(median(intraExerciseIntervals));
    summary.countedSetIntervals = intraExerciseIntervals.length;
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

// ── Personal Pace Calibration from Comparable History ────────────────────────

function reconstructBaselineStrengthFromLegacyLog(
  log: WorkoutLog,
  templatesById: ReadonlyMap<string, WorkoutTemplate>,
  exercisesMap: ReadonlyMap<string, Exercise>,
): number {
  const tpl = templatesById.get(log.templateId);
  const slotBySlotId = new Map<string, TemplateSlot>();
  const slotByExId = new Map<string, TemplateSlot>();
  if (tpl) {
    for (const s of tpl.slots) {
      slotBySlotId.set(s.slotId, s);
      if (!slotByExId.has(s.primaryExerciseId)) {
        slotByExId.set(s.primaryExerciseId, s);
      }
    }
  }

  const express = log.sessionMode === 'express';
  const resolved: ResolvedSlotTiming[] = [];
  for (let i = 0; i < log.entries.length; i++) {
    const entry = log.entries[i];
    const workSets = entry.sets.filter((s) => isWorking(s) && s.reps > 0);
    if (workSets.length === 0) continue;

    const matchedSlot =
      (entry.slotId ? slotBySlotId.get(entry.slotId) : undefined) ??
      slotByExId.get(entry.exerciseId);
    const ex = exercisesMap.get(entry.exerciseId);
    const isCompound = fatigueOrder(entry.exerciseId) === 0;
    const baseRest = matchedSlot?.restSeconds ?? (isCompound ? 120 : 75);
    const restSeconds = express ? Math.min(baseRest, isCompound ? 60 : 45) : baseRest;
    const hasWarmupsLogged = entry.sets.some((s) => !isWorking(s));
    const warmupEnabled =
      hasWarmupsLogged ||
      (matchedSlot?.warmupEnabled ?? (i === 0 && isCompound)) && (!express || i === 0);

    const avgReps =
      workSets.reduce((sum, s) => sum + s.reps, 0) / workSets.length;

    resolved.push({
      slotId: entry.slotId,
      primaryExerciseId: entry.exerciseId,
      targetSets: workSets.length,
      minReps: entry.minReps ?? Math.round(avgReps),
      maxReps: entry.maxReps ?? Math.round(avgReps),
      restSeconds,
      warmupEnabled: ex?.isTimeBased ? false : warmupEnabled,
      supersetWithNext: Boolean(matchedSlot?.supersetWithNext),
    });
  }

  return computeResolvedStrengthMinutes(resolved, {
    express,
    includeBaseOverhead: true,
    exercisesMap,
  });
}

export function calibratePersonalPace(params: {
  logs: readonly WorkoutLog[];
  templates?: readonly WorkoutTemplate[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  targetTemplateId?: string;
  targetSessionMode?: SessionMode;
  profileId?: string;
  nowMs?: number;
}): PersonalPaceCalibration {
  const {
    logs,
    templates = [],
    exercisesMap,
    targetTemplateId,
    targetSessionMode = 'normal',
    profileId,
    nowMs = Date.now(),
  } = params;

  const templatesById = new Map<string, WorkoutTemplate>(templates.map((t) => [t.id, t]));
  const maxAgeMs = MAX_HISTORY_AGE_DAYS * 24 * 60 * 60 * 1000;

  const samples: Array<{ ratio: number; weight: number; sameTemplate: boolean }> = [];
  let excludedOutlierCount = 0;

  for (const log of logs) {
    // Profile isolation
    if (profileId && log.profileId && log.profileId !== profileId) continue;
    // Skip standalone cardio or empty logs
    if (log.templateId === 'cardio_standalone' || log.entries.length === 0) continue;
    // Skip stale or invalid future timestamps
    const ageMs = nowMs - log.finishedAt;
    if (!Number.isFinite(ageMs) || ageMs < -24 * 60 * 60 * 1000 || ageMs > maxAgeMs) continue;
    // Skip implausible raw durations
    if (
      !Number.isFinite(log.durationSec) ||
      log.durationSec < MIN_PLAUSIBLE_DURATION_SEC ||
      log.durationSec > MAX_PLAUSIBLE_DURATION_SEC
    ) {
      excludedOutlierCount++;
      continue;
    }

    // Count valid completed working sets
    const validWorkSets = log.entries.reduce(
      (sum, e) => sum + e.sets.filter((s) => isWorking(s) && s.reps > 0).length,
      0,
    );
    // Exclude heavily aborted sessions (skewed warmup/overhead ratio)
    if (log.plannedSets && log.plannedSets > 0 && validWorkSets / log.plannedSets < MIN_COMPLETION_RATIO) {
      excludedOutlierCount++;
      continue;
    }

    if (validWorkSets < MIN_VALID_WORKING_SETS) continue;

    // Reject sessions dominated by long interruptions when pause telemetry exists
    if (
      log.timing?.pauseGapSec !== undefined &&
      (log.timing.pauseGapSec > 25 * 60 || log.timing.pauseGapSec > log.durationSec * 0.35)
    ) {
      excludedOutlierCount++;
      continue;
    }

    const cardioSec = (log.cardioEntries ?? []).reduce(
      (sum, c) => sum + Math.max(0, c.durationMinutes || 0) * 60,
      0,
    );

    const observedStrengthSec =
      log.timing?.activeStrengthSec !== undefined && log.timing.activeStrengthSec >= 180
        ? log.timing.activeStrengthSec
        : log.durationSec - cardioSec;

    if (observedStrengthSec < 180) {
      excludedOutlierCount++;
      continue;
    }

    const baselineStrengthMin =
      log.timing?.baselineStrengthMinutes !== undefined && log.timing.baselineStrengthMinutes >= 4
        ? log.timing.baselineStrengthMinutes
        : reconstructBaselineStrengthFromLegacyLog(log, templatesById, exercisesMap);

    if (baselineStrengthMin < 4) continue;

    const rawRatio = observedStrengthSec / 60 / baselineStrengthMin;
    if (!Number.isFinite(rawRatio) || rawRatio < MIN_PACE_RATIO_HARD || rawRatio > MAX_PACE_RATIO_HARD) {
      excludedOutlierCount++;
      continue;
    }

    const winsorRatio = Math.max(MIN_PACE_RATIO_WINSOR, Math.min(MAX_PACE_RATIO_WINSOR, rawRatio));
    const ageDays = Math.max(0, ageMs / (24 * 60 * 60 * 1000));
    const recencyWeight = Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
    const sameTemplate = Boolean(targetTemplateId && log.templateId === targetTemplateId);
    const templateWeight = sameTemplate ? 1.5 : 1.0;
    const logMode: SessionMode =
      log.sessionMode ?? (log.lowSleepMode ? 'low_sleep' : 'normal');
    const modeWeight = logMode === targetSessionMode ? 1.2 : 0.9;
    const telemetryWeight = log.timing?.activeStrengthSec !== undefined ? 1.15 : 0.9;

    samples.push({
      ratio: winsorRatio,
      weight: recencyWeight * templateWeight * modeWeight * telemetryWeight,
      sameTemplate,
    });
  }

  const sampleCount = samples.length;
  const sameTemplateCount = samples.filter((s) => s.sameTemplate).length;

  if (sampleCount < MIN_SAMPLES_TO_ADAPT) {
    return {
      paceFactor: 1.0,
      spreadRatio: 0.10,
      sampleCount,
      sameTemplateCount,
      excludedOutlierCount,
      confidence: 'baseline',
    };
  }

  const rawMedian = weightedMedian(samples.map((s) => ({ value: s.ratio, weight: s.weight })));
  const sumW = samples.reduce((sum, s) => sum + s.weight, 0);
  const sumW2 = samples.reduce((sum, s) => sum + s.weight * s.weight, 0);
  const nEff = sumW2 > 0 ? Math.min(sampleCount, (sumW * sumW) / sumW2) : sampleCount;

  const alpha = Math.min(MAX_PERSONAL_WEIGHT, nEff / (nEff + SHRINKAGE_PRIOR_K));
  const shrunkFactor = 1.0 + alpha * (rawMedian - 1.0);
  const paceFactor = Math.max(
    MIN_FINAL_PACE_FACTOR,
    Math.min(MAX_FINAL_PACE_FACTOR, Math.round(shrunkFactor * 1000) / 1000),
  );

  // Robust spread via weighted MAD around personal median
  const absDevs = samples.map((s) => ({
    value: Math.abs(s.ratio - rawMedian),
    weight: s.weight,
  }));
  const wMad = weightedMedian(absDevs);
  const observedSpread = (wMad * 1.15) / Math.max(0.5, rawMedian);
  const blendedSpread = alpha * observedSpread + (1 - alpha) * 0.085;
  const spreadRatio = Math.max(0.05, Math.min(0.14, Math.round(blendedSpread * 1000) / 1000));

  return {
    paceFactor,
    spreadRatio,
    sampleCount,
    sameTemplateCount,
    excludedOutlierCount,
    confidence: sampleCount >= PERSONALIZED_SAMPLE_THRESHOLD ? 'personalized' : 'learning',
  };
}

export function buildPersonalDurationEstimate(params: {
  resolvedSlots: readonly ResolvedSlotTiming[];
  cardioBlocks?: readonly PlannedCardioBlock[];
  sessionMode?: SessionMode;
  exercisesMap: ReadonlyMap<string, Exercise>;
  calibration: PersonalPaceCalibration;
}): PersonalDurationEstimate {
  const {
    resolvedSlots,
    cardioBlocks,
    sessionMode = 'normal',
    exercisesMap,
    calibration,
  } = params;

  const cardioMinutes = computePlannedCardioMinutes(cardioBlocks);
  const activeSlots = resolvedSlots.filter((s) => s.targetSets > 0);
  if (activeSlots.length === 0) {
    const mins = Math.ceil(cardioMinutes);
    return {
      baselineMinutes: mins,
      estimatedMinutes: mins,
      minMinutes: mins,
      maxMinutes: mins,
      baselineStrengthMinutes: 0,
      cardioMinutes,
      paceFactor: calibration.paceFactor,
      sampleCount: calibration.sampleCount,
      sameTemplateCount: calibration.sameTemplateCount,
      excludedOutlierCount: calibration.excludedOutlierCount,
      confidence: calibration.confidence,
    };
  }

  const baselineStrengthRaw = computeResolvedStrengthMinutes(activeSlots, {
    express: sessionMode === 'express',
    includeBaseOverhead: true,
    exercisesMap,
  });
  const baselineMinutes = Math.max(5, Math.ceil(baselineStrengthRaw + cardioMinutes));

  const personalStrengthRaw = baselineStrengthRaw * calibration.paceFactor;
  const estimatedMinutes = Math.max(5, Math.round(personalStrengthRaw + cardioMinutes));

  // Ensure a believable minimum band on strength duration (at least ±2 min short, ±3 min standard)
  const rawHalfBand = personalStrengthRaw * calibration.spreadRatio;
  const minHalfBand = personalStrengthRaw >= 25 ? 3 : 2;
  const halfBand = Math.max(minHalfBand, Math.min(12, rawHalfBand));

  const minMinutes = Math.max(5, Math.floor(personalStrengthRaw - halfBand + cardioMinutes));
  const maxMinutes = Math.max(
    minMinutes,
    Math.ceil(personalStrengthRaw + halfBand + cardioMinutes),
  );

  return {
    baselineMinutes,
    estimatedMinutes: Math.max(minMinutes, Math.min(maxMinutes, estimatedMinutes)),
    minMinutes,
    maxMinutes,
    baselineStrengthMinutes: Math.round(baselineStrengthRaw * 10) / 10,
    cardioMinutes,
    paceFactor: calibration.paceFactor,
    sampleCount: calibration.sampleCount,
    sameTemplateCount: calibration.sameTemplateCount,
    excludedOutlierCount: calibration.excludedOutlierCount,
    confidence: calibration.confidence,
  };
}

// ── Session Time Budget Solver ───────────────────────────────────────────────

function slotPriorityScore(
  slot: TemplateSlot,
  index: number,
  pinnedIds: ReadonlySet<string>,
  exercisesMap?: ReadonlyMap<string, Exercise>,
): number {
  if (pinnedIds.has(slot.slotId)) return 1000 - index;
  const f = fatigueOrder(slot.primaryExerciseId);
  const compound = isCompoundSlot(slot, exercisesMap);
  if (compound && f === 0) return 500 - index * 5;
  if (f === 1) return 200 - index * 5;
  return 100 - index * 5;
}

/**
 * Computes a non-destructive single-session time budget plan.
 * Preserves user priorities and sensible inter-set rest before suggesting
 * optional set reductions, antagonist supersets, or omitting late accessories.
 */
export function solveTimeBudgetPlan(params: {
  template: WorkoutTemplate;
  budget: SessionTimeBudgetConfig;
  baseSessionMode: SessionMode;
  resolveSlot: (
    slot: Pick<TemplateSlot, 'targetSets' | 'restSeconds' | 'warmupEnabled'>,
    mode: SessionMode,
    ctx?: { index?: number; planTargetSets?: number[] },
  ) => { targetSets: number; restSeconds: number; warmupEnabled: boolean };
  exercisesMap: ReadonlyMap<string, Exercise>;
  calibration: PersonalPaceCalibration;
  lang?: 'de' | 'en';
}): TimeBudgetPlan {
  const {
    template,
    budget,
    baseSessionMode,
    resolveSlot,
    exercisesMap,
    calibration,
    lang = 'de',
  } = params;

  const isEn = lang === 'en';
  const targetMinutes = Math.max(10, Math.min(180, Math.round(budget.targetMinutes)));
  const pinnedIds = new Set(budget.prioritySlotIds ?? []);
  const keepCardio = budget.keepCardio ?? true;
  const allowSupersets = budget.allowSupersets ?? true;
  const planTargetSets = template.slots.map((s) => s.targetSets);

  const initialSlots: ResolvedBudgetSlot[] = template.slots.map((slot, index) => {
    const resolved = resolveSlot(slot, baseSessionMode, { index, planTargetSets });
    return {
      slot,
      originalTargetSets: resolved.targetSets,
      targetSets: resolved.targetSets,
      originalRestSeconds: resolved.restSeconds,
      restSeconds: resolved.restSeconds,
      warmupEnabled: resolved.warmupEnabled,
      supersetWithNext: Boolean(slot.supersetWithNext),
      isPinned: pinnedIds.has(slot.slotId),
      restCompressed: false,
      supersetAdded: false,
      setsTrimmed: 0,
      warmupTrimmed: false,
    };
  });

  const originalCardio = template.cardioBlocks ?? [];
  const toTiming = (list: readonly ResolvedBudgetSlot[]): ResolvedSlotTiming[] =>
    list.map((item) => ({
      slotId: item.slot.slotId,
      primaryExerciseId: item.slot.primaryExerciseId,
      targetSets: item.targetSets,
      minReps: item.slot.minReps,
      maxReps: item.slot.maxReps,
      restSeconds: item.restSeconds,
      warmupEnabled: item.warmupEnabled,
      supersetWithNext: item.supersetWithNext,
    }));

  const originalEstimate = buildPersonalDurationEstimate({
    resolvedSlots: toTiming(initialSlots),
    cardioBlocks: originalCardio,
    sessionMode: baseSessionMode,
    exercisesMap,
    calibration,
  });

  const working: ResolvedBudgetSlot[] = initialSlots.map((item) => ({ ...item }));
  const omittedSlots: OmittedBudgetSlot[] = [];
  const cardioOmitted = originalCardio.length > 0 && !keepCardio;
  const activeCardio = cardioOmitted ? [] : originalCardio;

  const currentEst = () =>
    buildPersonalDurationEstimate({
      resolvedSlots: toTiming(working),
      cardioBlocks: activeCardio,
      sessionMode: baseSessionMode,
      exercisesMap,
      calibration,
    });

  const overBudget = () => currentEst().estimatedMinutes > targetMinutes;

  const cleanDanglingSupersets = () => {
    for (let i = 0; i < working.length; i++) {
      if (i === working.length - 1) {
        working[i].supersetWithNext = false;
      }
    }
  };

  // Step 1: Trim redundant warmups on later slots (keep first exercise's warmup intact)
  if (overBudget()) {
    for (let i = working.length - 1; i >= 1 && overBudget(); i--) {
      if (working[i].warmupEnabled) {
        working[i].warmupEnabled = false;
        working[i].warmupTrimmed = true;
      }
    }
  }

  // Step 2: Suggest antagonist / non-overlapping supersets (saves time without hurting local muscle rest)
  if (overBudget() && allowSupersets) {
    for (let i = 0; i < working.length - 1 && overBudget(); i++) {
      if (working[i].supersetWithNext) continue;
      if (i > 0 && working[i - 1].supersetWithNext) continue;
      if (working[i + 1].supersetWithNext) continue;
      if (canPairAsSuperset(working[i].slot.primaryExerciseId, working[i + 1].slot.primaryExerciseId, exercisesMap)) {
        working[i].supersetWithNext = true;
        working[i].supersetAdded = true;
      }
    }
  }

  // Build priority ordering helper (lowest priority first for trimming)
  const indicesLowestPriorityFirst = () =>
    working
      .map((item, idx) => ({
        idx,
        score: slotPriorityScore(item.slot, idx, pinnedIds, exercisesMap),
      }))
      .sort((a, b) => a.score - b.score)
      .map((x) => x.idx);

  // Step 3a: Trim non-pinned isolations/core down to 2 sets, then 1 set
  if (overBudget()) {
    for (const floor of [2, 1]) {
      for (const idx of indicesLowestPriorityFirst()) {
        if (!overBudget()) break;
        const item = working[idx];
        if (item.isPinned || isCompoundSlot(item.slot, exercisesMap)) continue;
        while (item.targetSets > floor && overBudget()) {
          item.targetSets -= 1;
          item.setsTrimmed += 1;
        }
      }
    }
  }

  // Step 3b: Trim non-pinned secondary compounds down to 2 sets
  if (overBudget()) {
    for (const idx of indicesLowestPriorityFirst()) {
      if (!overBudget()) break;
      const item = working[idx];
      if (item.isPinned || !isCompoundSlot(item.slot, exercisesMap)) continue;
      while (item.targetSets > 2 && overBudget()) {
        item.targetSets -= 1;
        item.setsTrimmed += 1;
      }
    }
  }

  // Step 4: Moderate rest tightening while strictly preserving sports-science recovery floors
  // Pass A: compounds >= 120s, isolations >= 75s
  // Pass B: compounds >= 90s, isolations >= 60s (never crushed below recovery floors in normal/low_sleep)
  if (overBudget()) {
    const restPasses: Array<[number, number]> =
      baseSessionMode === 'express'
        ? [
            [60, 45],
          ]
        : [
            [120, 75],
            [90, 60],
          ];
    for (const [compoundFloor, isoFloor] of restPasses) {
      if (!overBudget()) break;
      for (const idx of indicesLowestPriorityFirst()) {
        if (!overBudget()) break;
        const item = working[idx];
        const compound = isCompoundSlot(item.slot, exercisesMap);
        const floor = compound ? compoundFloor : isoFloor;
        if (item.restSeconds > floor) {
          item.restSeconds = floor;
          if (item.restSeconds < item.originalRestSeconds * 0.75 && item.restSeconds < (compound ? 90 : 60)) {
            item.restCompressed = true;
          }
        }
      }
    }
  }

  // Step 5: Omit lowest-priority non-pinned accessory/isolation slots (keep at least 2 exercises or all pinned)
  if (overBudget()) {
    const minKeepCount = Math.max(2, pinnedIds.size);
    while (overBudget() && working.length > minKeepCount) {
      const candidates = indicesLowestPriorityFirst().filter((idx) => {
        const item = working[idx];
        return !item.isPinned && !isCompoundSlot(item.slot, exercisesMap);
      });
      if (candidates.length === 0) break;
      const removeIdx = candidates[0];
      const [removed] = working.splice(removeIdx, 1);
      if (removeIdx > 0 && working[removeIdx - 1]?.supersetWithNext) {
        working[removeIdx - 1].supersetWithNext = false;
      }
      cleanDanglingSupersets();
      omittedSlots.push({ slot: removed.slot, reason: 'accessory' });
    }
  }

  // Step 6: Trim remaining non-pinned compounds to 1 set, then pinned exercises down to 2 sets
  if (overBudget()) {
    for (const idx of indicesLowestPriorityFirst()) {
      if (!overBudget()) break;
      const item = working[idx];
      if (item.isPinned) continue;
      while (item.targetSets > 1 && overBudget()) {
        item.targetSets -= 1;
        item.setsTrimmed += 1;
      }
    }
  }
  if (overBudget()) {
    for (const idx of indicesLowestPriorityFirst()) {
      if (!overBudget()) break;
      const item = working[idx];
      if (!item.isPinned) continue;
      while (item.targetSets > 2 && overBudget()) {
        item.targetSets -= 1;
        item.setsTrimmed += 1;
      }
    }
  }

  // Step 7: If still over budget, omit non-pinned secondary compounds (never omit pinned, keep >= 1 exercise)
  if (overBudget()) {
    const minKeepCount = Math.max(1, pinnedIds.size);
    while (overBudget() && working.length > minKeepCount) {
      const candidates = indicesLowestPriorityFirst().filter((idx) => !working[idx].isPinned);
      if (candidates.length === 0) break;
      const removeIdx = candidates[0];
      const [removed] = working.splice(removeIdx, 1);
      if (removeIdx > 0 && working[removeIdx - 1]?.supersetWithNext) {
        working[removeIdx - 1].supersetWithNext = false;
      }
      cleanDanglingSupersets();
      omittedSlots.push({ slot: removed.slot, reason: 'time' });
    }
  }

  // Step 8: Last-resort pinned compound set trim (2 -> 1) only if still over budget
  if (overBudget()) {
    for (const idx of indicesLowestPriorityFirst()) {
      if (!overBudget()) break;
      const item = working[idx];
      if (item.targetSets > 1) {
        item.targetSets -= 1;
        item.setsTrimmed += 1;
      }
    }
  }

  cleanDanglingSupersets();
  const finalEstimate = currentEst();
  const fitsBudget = finalEstimate.estimatedMinutes <= targetMinutes;
  const shortfallMinutes = fitsBudget ? 0 : finalEstimate.estimatedMinutes - targetMinutes;
  const minFeasibleMinutes = finalEstimate.estimatedMinutes;

  // Build concise, honest summary of changes
  const summaryChanges: string[] = [];
  const totalSetsTrimmed = working.reduce((sum, item) => sum + item.setsTrimmed, 0);
  const addedSupersets = working.filter((item) => item.supersetAdded).length;
  const trimmedRests = working.filter((item) => item.restSeconds < item.originalRestSeconds).length;
  const trimmedWarmups = working.filter((item) => item.warmupTrimmed).length;

  if (cardioOmitted) {
    const cardioMin = Math.round(computePlannedCardioMinutes(originalCardio));
    summaryChanges.push(
      isEn
        ? `Cardio skipped today (-${cardioMin} min)`
        : `Cardio heute ausgelassen (-${cardioMin} Min.)`,
    );
  }
  if (addedSupersets > 0) {
    summaryChanges.push(
      isEn
        ? `${addedSupersets} ${addedSupersets === 1 ? 'superset' : 'supersets'} paired`
        : `${addedSupersets} ${addedSupersets === 1 ? 'Supersatz' : 'Supersätze'} für heute`,
    );
  }
  if (totalSetsTrimmed > 0) {
    summaryChanges.push(
      isEn
        ? `${totalSetsTrimmed} ${totalSetsTrimmed === 1 ? 'set' : 'sets'} trimmed`
        : `${totalSetsTrimmed} ${totalSetsTrimmed === 1 ? 'Satz' : 'Sätze'} gekürzt`,
    );
  }
  if (omittedSlots.length > 0) {
    summaryChanges.push(
      isEn
        ? `${omittedSlots.length} ${omittedSlots.length === 1 ? 'exercise' : 'exercises'} skipped today`
        : `${omittedSlots.length} ${omittedSlots.length === 1 ? 'Übung' : 'Übungen'} heute ausgelassen`,
    );
  }
  if (trimmedRests > 0) {
    summaryChanges.push(
      isEn
        ? 'Rests tightened (kept sensible)'
        : 'Pausen gestrafft (sinnvoll erhalten)',
    );
  }
  if (trimmedWarmups > 0 && summaryChanges.length < 3) {
    summaryChanges.push(
      isEn ? 'Later warm-ups trimmed' : 'Spätere Warm-ups verkürzt',
    );
  }
  if (summaryChanges.length === 0 && fitsBudget) {
    summaryChanges.push(
      isEn ? 'Fits your plan without cuts' : 'Passt ohne Kürzungen ins Zeitbudget',
    );
  }

  // Conflict explanation & actionable 1-tap alternatives when constraints can't fit
  let conflictReason: string | undefined;
  const suggestions: BudgetSuggestion[] = [];

  if (!fitsBudget) {
    const reasons: string[] = [];
    if (originalCardio.length > 0 && keepCardio) {
      const cMin = Math.round(computePlannedCardioMinutes(originalCardio));
      reasons.push(isEn ? `${cMin} min cardio` : `${cMin} Min. Cardio`);
      suggestions.push({
        id: 'omit_cardio',
        label: isEn ? `Skip cardio today (-${cMin} min)` : `Cardio heute weglassen (-${cMin} Min.)`,
        savedMinutes: cMin,
      });
    }
    if (pinnedIds.size > 0) {
      reasons.push(
        isEn
          ? `${pinnedIds.size} pinned priorities`
          : `${pinnedIds.size} fixierte Prioritäten`,
      );
      suggestions.push({
        id: 'release_priorities',
        label: isEn ? 'Relax priorities for today' : 'Prioritäten für heute lockern',
      });
    }
    if (!allowSupersets) {
      suggestions.push({
        id: 'enable_supersets',
        label: isEn ? 'Allow antagonist supersets' : 'Supersätze zulassen',
      });
    }
    const roundedTarget = Math.ceil(minFeasibleMinutes / 5) * 5;
    suggestions.push({
      id: 'raise_budget',
      label: isEn
        ? `Adjust budget to ${roundedTarget} min`
        : `Zeitbudget auf ${roundedTarget} Min. anheben`,
      suggestedBudgetMinutes: roundedTarget,
    });

    const reasonClause =
      reasons.length > 0
        ? isEn
          ? `With ${reasons.join(' and ')} and sensible rest`
          : `Mit ${reasons.join(' und ')} sowie sinnvollen Pausen`
        : isEn
          ? 'With sensible rest and your main lifts'
          : 'Mit sinnvollen Satzpausen und den Hauptübungen';

    conflictReason = isEn
      ? `${reasonClause}, at least ~${minFeasibleMinutes} min is realistic. Choose what to adjust or start anyway.`
      : `${reasonClause} sind mindestens ~${minFeasibleMinutes} Min. realistisch. Wähle eine Option oder starte bewusst so.`;
  }

  return {
    budgetMinutes: targetMinutes,
    baseSessionMode,
    fitsBudget,
    shortfallMinutes,
    minFeasibleMinutes,
    estimate: finalEstimate,
    originalEstimate,
    slots: working,
    omittedSlots,
    cardioBlocks: activeCardio,
    cardioOmitted,
    summaryChanges,
    conflictReason,
    suggestions,
  };
}

// ── Live In-Workout Remaining Duration & Non-Destructive Adaptation ──────────

function estimateLivePaceAdjustment(
  active: ActiveWorkout,
  basePaceFactor: number,
  nowMs: number,
): number {
  const ratios: number[] = [];
  for (const ex of active.exercises) {
    const doneTimes = ex.sets
      .filter((s) => s.completed && isWorking(s) && typeof s.completedAt === 'number')
      .map((s) => s.completedAt!)
      .filter((t) => t >= active.startedAt && t <= nowMs)
      .sort((a, b) => a - b);
    if (doneTimes.length < 2) continue;
    const expectedStepSec = Math.max(45, ex.restSeconds + 45);
    for (let i = 1; i < doneTimes.length; i++) {
      const dt = (doneTimes[i] - doneTimes[i - 1]) / 1000;
      if (dt >= 25 && dt <= IDLE_GAP_THRESHOLD_SEC) {
        ratios.push(Math.max(0.7, Math.min(1.4, dt / expectedStepSec)));
      }
    }
  }
  if (ratios.length < 4) return basePaceFactor;
  const liveMed = median(ratios);
  // Blend gently (max 30% live weight) so a single slow set never whipsaws the estimate
  const liveWeight = Math.min(0.3, ratios.length / 18);
  const blended = basePaceFactor * (1 - liveWeight) + liveMed * liveWeight;
  return Math.max(MIN_FINAL_PACE_FACTOR, Math.min(MAX_FINAL_PACE_FACTOR, blended));
}

function computeRemainingStrengthMinutesRaw(
  exercises: readonly ActiveExerciseState[],
  options: {
    express: boolean;
    exercisesMap: ReadonlyMap<string, Exercise>;
    activeRestRemainingSec: number;
  },
): { minutes: number; remainingWorkSets: number } {
  const { express, exercisesMap, activeRestRemainingSec } = options;
  const remainingSlots: ResolvedSlotTiming[] = [];
  let remainingWorkSets = 0;

  for (const ex of exercises) {
    const openWorkSets = ex.sets.filter((s) => !s.completed && isWorking(s)).length;
    if (openWorkSets <= 0) continue;
    remainingWorkSets += openWorkSets;

    const anyCompleted =
      ex.sets.some((s) => s.completed) || Object.keys(ex.checkedWarmups ?? {}).length > 0;
    const needsWarmup = Boolean(ex.warmupEnabled && !ex.warmupDismissed && !anyCompleted);

    remainingSlots.push({
      slotId: ex.slotId,
      primaryExerciseId: ex.exerciseId,
      targetSets: openWorkSets,
      minReps: ex.minReps,
      maxReps: ex.maxReps,
      restSeconds: ex.restSeconds,
      warmupEnabled: needsWarmup,
      supersetWithNext: Boolean(ex.supersetWithNext),
    });
  }

  if (remainingSlots.length === 0) {
    return { minutes: 0, remainingWorkSets: 0 };
  }

  let minutes = computeResolvedStrengthMinutes(remainingSlots, {
    express,
    includeBaseOverhead: false,
    exercisesMap,
  });

  // If a rest timer is currently running, include its actual remaining time
  if (activeRestRemainingSec > 0) {
    minutes += activeRestRemainingSec / 60;
  }

  return { minutes, remainingWorkSets };
}

export function estimateActiveRemainingDuration(params: {
  active: ActiveWorkout;
  exercisesMap: ReadonlyMap<string, Exercise>;
  calibration: PersonalPaceCalibration;
  nowMs?: number;
}): ActiveRemainingEstimate {
  const { active, exercisesMap, calibration, nowMs = Date.now() } = params;
  const elapsedMinutes = Math.max(0, Math.round((nowMs - active.startedAt) / 60000));
  const activeRestRemainingSec =
    active.restTimer && active.restTimer.endsAt > nowMs
      ? Math.round((active.restTimer.endsAt - nowMs) / 1000)
      : 0;

  const remainingCardioMinutes = (active.cardioEntries ?? [])
    .filter((c) => !c.completed && c.durationMinutes > 0)
    .reduce((sum, c) => sum + c.durationMinutes, 0);

  const { minutes: strengthRaw, remainingWorkSets } = computeRemainingStrengthMinutesRaw(
    active.exercises,
    {
      express: active.sessionMode === 'express',
      exercisesMap,
      activeRestRemainingSec,
    },
  );

  const effectivePace = estimateLivePaceAdjustment(active, calibration.paceFactor, nowMs);
  const personalStrengthRem = strengthRaw * effectivePace;
  const remainingMinutes =
    remainingWorkSets === 0 && remainingCardioMinutes === 0
      ? 0
      : Math.max(1, Math.round(personalStrengthRem + remainingCardioMinutes));

  const halfBand =
    remainingWorkSets === 0
      ? 0
      : Math.max(1, Math.min(8, Math.round(personalStrengthRem * calibration.spreadRatio)));
  const remainingMin = Math.max(
    remainingWorkSets === 0 && remainingCardioMinutes === 0 ? 0 : 1,
    Math.floor(personalStrengthRem - halfBand + remainingCardioMinutes),
  );
  const remainingMax = Math.max(
    remainingMin,
    Math.ceil(personalStrengthRem + halfBand + remainingCardioMinutes),
  );

  const projectedTotalMinutes = elapsedMinutes + remainingMinutes;
  const budgetTargetMinutes = active.timeBudget?.targetMinutes;
  const overBudgetMinutes =
    budgetTargetMinutes !== undefined
      ? Math.max(0, projectedTotalMinutes - budgetTargetMinutes)
      : 0;

  return {
    elapsedMinutes,
    remainingMinutes,
    remainingMin,
    remainingMax,
    projectedTotalMinutes,
    projectedEndAt: nowMs + remainingMinutes * 60_000,
    remainingWorkSets,
    remainingCardioMinutes,
    paceFactor: effectivePace,
    budgetTargetMinutes,
    overBudgetMinutes,
  };
}

/**
 * Generates a calm, non-destructive preview of possible adjustments for remaining uncompleted work.
 * NEVER touches completed sets or checked warmups.
 */
export function buildInWorkoutAdjustmentPreview(params: {
  active: ActiveWorkout;
  targetRemainingMinutes: number;
  exercisesMap: ReadonlyMap<string, Exercise>;
  calibration: PersonalPaceCalibration;
  nowMs?: number;
  lang?: 'de' | 'en';
}): InWorkoutAdjustmentPreview {
  const {
    active,
    targetRemainingMinutes,
    exercisesMap,
    calibration,
    nowMs = Date.now(),
    lang = 'de',
  } = params;

  const isEn = lang === 'en';
  const safeTarget = Math.max(5, Math.min(180, Math.round(targetRemainingMinutes)));
  const currentRemaining = estimateActiveRemainingDuration({
    active,
    exercisesMap,
    calibration,
    nowMs,
  });

  // Clone mutable working projections ONLY for open/uncompleted items
  interface WorkingEx {
    originalIdx: number;
    ex: ActiveExerciseState;
    completedCount: number;
    openCount: number;
    hasWarmupDone: boolean;
    targetOpenCount: number;
    restSeconds: number;
    supersetWithNext: boolean;
    skipped: boolean;
    isCompound: boolean;
    isCurrent: boolean;
  }

  const working: WorkingEx[] = active.exercises.map((ex, idx) => {
    const completedCount = ex.sets.filter((s) => s.completed).length;
    const openCount = ex.sets.filter((s) => !s.completed && isWorking(s)).length;
    const hasWarmupDone = Object.keys(ex.checkedWarmups ?? {}).length > 0;
    const isCompound = fatigueOrder(ex.exerciseId) === 0;
    return {
      originalIdx: idx,
      ex,
      completedCount,
      openCount,
      hasWarmupDone,
      targetOpenCount: openCount,
      restSeconds: ex.restSeconds,
      supersetWithNext: Boolean(ex.supersetWithNext),
      skipped: false,
      isCompound,
      isCurrent: idx === active.currentExerciseIndex,
    };
  });

  let omitUncompletedCardio = false;
  const activeRestRemainingSec =
    active.restTimer && active.restTimer.endsAt > nowMs
      ? Math.round((active.restTimer.endsAt - nowMs) / 1000)
      : 0;

  const estimateWorkingRemaining = () => {
    const simExercises: ActiveExerciseState[] = working
      .filter((w) => !w.skipped)
      .map((w) => {
        const doneSets = w.ex.sets.filter((s) => s.completed);
        const openSets = w.ex.sets.filter((s) => !s.completed);
        // Keep exact completed sets; truncate ONLY trailing uncompleted sets
        const keptOpen: ActiveSet[] = [];
        let workKept = 0;
        for (const s of openSets) {
          if (isWorking(s)) {
            if (workKept < w.targetOpenCount) {
              keptOpen.push(s);
              workKept++;
            }
          } else {
            keptOpen.push(s);
          }
        }
        return {
          ...w.ex,
          restSeconds: w.restSeconds,
          supersetWithNext: w.supersetWithNext,
          sets: [...doneSets, ...keptOpen],
        };
      });

    const { minutes: strengthRaw } = computeRemainingStrengthMinutesRaw(simExercises, {
      express: active.sessionMode === 'express',
      exercisesMap,
      activeRestRemainingSec,
    });
    const cardioRem = omitUncompletedCardio ? 0 : currentRemaining.remainingCardioMinutes;
    const personalStrength = strengthRaw * currentRemaining.paceFactor;
    const est = Math.max(
      0,
      Math.round(personalStrength + cardioRem),
    );
    const halfBand =
      personalStrength <= 0
        ? 0
        : Math.max(1, Math.min(8, Math.round(personalStrength * calibration.spreadRatio)));
    return {
      est,
      min: Math.max(0, Math.floor(personalStrength - halfBand + cardioRem)),
      max: Math.max(0, Math.ceil(personalStrength + halfBand + cardioRem)),
    };
  };

  const over = () => estimateWorkingRemaining().est > safeTarget;

  // Order remaining exercises from lowest priority (late isolations) to highest (current / compounds)
  const remainingBackToFront = [...working]
    .filter((w) => w.openCount > 0)
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? 1 : -1;
      if (a.isCompound !== b.isCompound) return a.isCompound ? 1 : -1;
      return b.originalIdx - a.originalIdx;
    });

  // Step 1: Trim uncompleted sets on non-compound remaining exercises (down to 1 open set)
  if (over()) {
    for (const floor of [2, 1]) {
      for (const w of remainingBackToFront) {
        if (!over()) break;
        if (w.isCompound) continue;
        while (w.completedCount + w.targetOpenCount > floor && w.targetOpenCount > 1 && over()) {
          w.targetOpenCount -= 1;
        }
      }
    }
  }

  // Step 2: Pair unstarted adjacent antagonist exercises as supersets
  if (over()) {
    for (let i = 0; i < working.length - 1 && over(); i++) {
      const a = working[i];
      const b = working[i + 1];
      if (a.skipped || b.skipped || a.targetOpenCount <= 0 || b.targetOpenCount <= 0) continue;
      if (a.completedCount > 0 || b.completedCount > 0) continue;
      if (a.supersetWithNext || b.supersetWithNext) continue;
      if (i > 0 && working[i - 1].supersetWithNext) continue;
      if (canPairAsSuperset(a.ex.exerciseId, b.ex.exerciseId, exercisesMap)) {
        a.supersetWithNext = true;
      }
    }
  }

  // Step 3: Trim uncompleted sets on remaining compounds down to 2 total sets
  if (over()) {
    for (const w of remainingBackToFront) {
      if (!over()) break;
      if (!w.isCompound) continue;
      while (w.completedCount + w.targetOpenCount > 2 && w.targetOpenCount > 1 && over()) {
        w.targetOpenCount -= 1;
      }
    }
  }

  // Step 4: Tighten rest on unstarted remaining exercises (compounds >= 90s, isolations >= 60s)
  if (over()) {
    for (const w of remainingBackToFront) {
      if (!over()) break;
      if (w.completedCount > 0) continue;
      const floor = w.isCompound ? 90 : 60;
      if (w.restSeconds > floor) {
        w.restSeconds = floor;
      }
    }
  }

  // Step 5: Skip unstarted late isolation exercises (0 completed sets, 0 checked warmups)
  if (over()) {
    for (const w of remainingBackToFront) {
      if (!over()) break;
      if (w.isCompound || w.completedCount > 0 || w.hasWarmupDone || w.isCurrent) continue;
      w.skipped = true;
      w.targetOpenCount = 0;
    }
  }

  // Step 6: Omit uncompleted cardio if still over target
  if (over() && currentRemaining.remainingCardioMinutes > 0) {
    omitUncompletedCardio = true;
  }

  // Step 7: Skip unstarted non-current compounds only if still over target
  if (over()) {
    for (const w of remainingBackToFront) {
      if (!over()) break;
      if (w.completedCount > 0 || w.hasWarmupDone || w.isCurrent) continue;
      w.skipped = true;
      w.targetOpenCount = 0;
    }
  }

  const finalRem = estimateWorkingRemaining();
  const adjustments: InWorkoutExerciseAdjustment[] = [];
  for (const w of working) {
    if (w.skipped) {
      adjustments.push({
        slotId: w.ex.slotId,
        exerciseId: w.ex.exerciseId,
        action: 'skip_exercise',
        fromSets: w.openCount,
        toSets: 0,
        fromRestSec: w.ex.restSeconds,
        toRestSec: w.restSeconds,
      });
    } else if (w.targetOpenCount < w.openCount) {
      adjustments.push({
        slotId: w.ex.slotId,
        exerciseId: w.ex.exerciseId,
        action: 'trim_sets',
        fromSets: w.completedCount + w.openCount,
        toSets: w.completedCount + w.targetOpenCount,
        fromRestSec: w.ex.restSeconds,
        toRestSec: w.restSeconds,
        supersetWithNext: w.supersetWithNext,
      });
    } else if (w.supersetWithNext && !w.ex.supersetWithNext) {
      adjustments.push({
        slotId: w.ex.slotId,
        exerciseId: w.ex.exerciseId,
        action: 'pair_superset',
        fromSets: w.completedCount + w.openCount,
        toSets: w.completedCount + w.targetOpenCount,
        fromRestSec: w.ex.restSeconds,
        toRestSec: w.restSeconds,
        supersetWithNext: true,
      });
    } else if (w.restSeconds < w.ex.restSeconds) {
      adjustments.push({
        slotId: w.ex.slotId,
        exerciseId: w.ex.exerciseId,
        action: 'trim_rest',
        fromSets: w.completedCount + w.openCount,
        toSets: w.completedCount + w.targetOpenCount,
        fromRestSec: w.ex.restSeconds,
        toRestSec: w.restSeconds,
      });
    }
  }

  const summaryChanges: string[] = [];
  const trimmedSetsCount = adjustments
    .filter((a) => a.action === 'trim_sets')
    .reduce((sum, a) => sum + (a.fromSets - a.toSets), 0);
  const skippedCount = adjustments.filter((a) => a.action === 'skip_exercise').length;
  const supersetCount = adjustments.filter((a) => a.action === 'pair_superset').length;
  const restCount = adjustments.filter((a) => a.action === 'trim_rest').length;

  if (trimmedSetsCount > 0) {
    summaryChanges.push(
      isEn
        ? `Trim ${trimmedSetsCount} open ${trimmedSetsCount === 1 ? 'set' : 'sets'}`
        : `${trimmedSetsCount} offene ${trimmedSetsCount === 1 ? 'Satz' : 'Sätze'} kürzen`,
    );
  }
  if (supersetCount > 0) {
    summaryChanges.push(
      isEn
        ? `Pair ${supersetCount} remaining ${supersetCount === 1 ? 'superset' : 'supersets'}`
        : `${supersetCount} offenen ${supersetCount === 1 ? 'Supersatz' : 'Supersätze'} bilden`,
    );
  }
  if (skippedCount > 0) {
    summaryChanges.push(
      isEn
        ? `Skip ${skippedCount} unstarted ${skippedCount === 1 ? 'exercise' : 'exercises'}`
        : `${skippedCount} noch nicht gestartete ${skippedCount === 1 ? 'Übung' : 'Übungen'} auslassen`,
    );
  }
  if (restCount > 0) {
    summaryChanges.push(
      isEn ? 'Tighten remaining rest sensibly' : 'Restliche Pausen sinnvoll straffen',
    );
  }
  if (omitUncompletedCardio) {
    summaryChanges.push(
      isEn
        ? `Skip planned cardio (-${Math.round(currentRemaining.remainingCardioMinutes)} min)`
        : `Offenes Cardio heute auslassen (-${Math.round(currentRemaining.remainingCardioMinutes)} Min.)`,
    );
  }

  const fitsTarget = finalRem.est <= safeTarget;
  const shortfallMinutes = fitsTarget ? 0 : finalRem.est - safeTarget;
  const conflictReason = !fitsTarget
    ? isEn
      ? `Remaining work needs at least ~${finalRem.est} min without cutting your active exercise.`
      : `Für die verbleibende Arbeit sind mindestens ~${finalRem.est} Min. realistisch.`
    : undefined;

  return {
    targetRemainingMinutes: safeTarget,
    currentRemaining,
    projectedRemainingMinutes: finalRem.est,
    projectedRemainingMin: finalRem.min,
    projectedRemainingMax: finalRem.max,
    savedMinutes: Math.max(0, currentRemaining.remainingMinutes - finalRem.est),
    fitsTarget,
    shortfallMinutes,
    omitUncompletedCardio,
    adjustments,
    summaryChanges,
    conflictReason,
  };
}

/**
 * Applies an approved in-workout adjustment preview to an ActiveWorkout.
 * GUARANTEES that all completed sets and checked warmups remain strictly unchanged.
 */
export function applyInWorkoutAdjustment(
  active: ActiveWorkout,
  preview: InWorkoutAdjustmentPreview,
): ActiveWorkout {
  const bySlotId = new Map(preview.adjustments.map((a) => [a.slotId, a]));
  const currentSlotId = active.exercises[active.currentExerciseIndex]?.slotId;

  const nextExercises: ActiveExerciseState[] = [];
  for (const ex of active.exercises) {
    const adj = bySlotId.get(ex.slotId);
    if (!adj) {
      nextExercises.push(ex);
      continue;
    }
    const hasAnyCompleted =
      ex.sets.some((s) => s.completed) || Object.keys(ex.checkedWarmups ?? {}).length > 0;

    if (adj.action === 'skip_exercise') {
      // Safety invariant: NEVER drop an exercise that already has completed sets or checked warmups
      if (hasAnyCompleted) {
        nextExercises.push(ex);
      }
      continue;
    }

    let nextSets = ex.sets;
    if (adj.action === 'trim_sets') {
      const doneWorkCount = ex.sets.filter((s) => s.completed && isWorking(s)).length;
      const desiredOpenWork = Math.max(0, adj.toSets - doneWorkCount);
      let openWorkSeen = 0;
      nextSets = ex.sets.filter((s) => {
        if (s.completed) return true; // Hard invariant: NEVER remove completed sets
        if (!isWorking(s)) return true;
        if (openWorkSeen < desiredOpenWork) {
          openWorkSeen++;
          return true;
        }
        return false;
      });
    }

    const nextWorkCount = nextSets.filter(isWorking).length;
    nextExercises.push({
      ...ex,
      sets: nextSets,
      targetSets: nextWorkCount,
      plannedWorkSets: nextWorkCount,
      restSeconds: adj.toRestSec,
      supersetWithNext:
        adj.supersetWithNext !== undefined ? adj.supersetWithNext : ex.supersetWithNext,
    });
  }

  // Clean trailing dangling superset link
  if (nextExercises.length > 0) {
    const last = nextExercises[nextExercises.length - 1];
    if (last.supersetWithNext) {
      nextExercises[nextExercises.length - 1] = { ...last, supersetWithNext: false };
    }
  }

  const nextCardio = preview.omitUncompletedCardio
    ? (active.cardioEntries ?? []).filter((c) => c.completed)
    : active.cardioEntries;

  const preservedIdx = currentSlotId
    ? nextExercises.findIndex((e) => e.slotId === currentSlotId)
    : -1;
  const nextIdx =
    preservedIdx >= 0
      ? preservedIdx
      : Math.min(active.currentExerciseIndex, Math.max(0, nextExercises.length - 1));

  return {
    ...active,
    exercises: nextExercises,
    currentExerciseIndex: nextIdx,
    cardioEntries: nextCardio && nextCardio.length > 0 ? nextCardio : undefined,
    timeBudget: {
      ...active.timeBudget,
      targetMinutes: preview.currentRemaining.elapsedMinutes + preview.targetRemainingMinutes,
      includeCardio: !preview.omitUncompletedCardio,
    },
  };
}
