import { plateBase } from './plates';
import {
  getHistoryForExercise,
  isRegularStrengthSession,
  loadContext,
  plateauHistory,
  selectExerciseHistory,
  validPerformance,
  type HistoryEntry,
  type HistorySource,
} from './exerciseHistory';
import {
  isLimitForTarget,
  isPrimaryWorking,
  isWorking,
  numericRirOf,
  summarizeRir,
  workingEntry,
  type RirSummary,
} from './setDetails';
import type {
  Exercise,
  LoggedExerciseEntry,
  MuscleGroup,
  PlanProgressionDefaults,
  ProgressionConfig,
  ProgressionStrategy,
  SessionMode,
  SetDetails,
  WeightUnit,
  WorkoutLog,
} from '../types/training';
import { SEED_EXERCISES } from '../db/seedPlanV2';
import { displayStepKg, toDisplayWeight, toCanonicalWeight, formatDisplayWeight, type MassUnit } from './weightUnits';

export const DEFAULT_PROGRESSION_STRATEGY = 'double' as const;
export const PROGRESSION_STRATEGIES: readonly ProgressionStrategy[] = [
  'double',
  'linear_load',
  'linear_reps',
  'percent_1rm',
] as const;

export type ProgressionStatus =
  | 'first_time'
  | 'increase_weight'
  | 'decrease_weight'
  | 'micro_reps'
  | 'consolidate'
  | 'build_reps';

export type ProgressionDirection = 'start' | 'up' | 'hold' | 'down';

export type ProgressionReason =
  | 'partial'
  | 'limit'
  | 'mixed'
  | 'reduced'
  | 'reduced_today'
  | 'comeback'
  | 'block_deload'
  | 'fallback'
  | 'grid'
  | 'rir_hard'
  | 'rir_easy'
  | 'linear_hit'
  | 'linear_miss'
  | 'linear_deload'
  | 'rep_build_all'
  | 'percent_target'
  | 'percent_overreach'
  | 'percent_ready_bump'
  | 'strategy_fallback';

export interface ProgressionResult {
  status: ProgressionStatus;
  strategy: ProgressionStrategy;
  requestedStrategy?: ProgressionStrategy;
  direction: ProgressionDirection;
  reason?: ProgressionReason;
  suggestedWeightKg: number;
  suggestedReps: number;
  badgeText?: string;
  headline: string;
  lastSummary?: string;
  isPlateau: boolean;
  isLargeJump: boolean;
  targetRir?: number | null;
  targetPercent1Rm?: number;
  reference1RmKg?: number;
  reference1RmSource?: 'defined' | 'estimated';
  reference1RmUncertain?: boolean;
  rirSummary?: RirSummary;
}

export function sanitizeProgressionConfig(
  config?: ProgressionConfig | null,
): ProgressionConfig | undefined {
  if (!config) return undefined;
  const strategy =
    config.strategy && (PROGRESSION_STRATEGIES as readonly string[]).includes(config.strategy)
      ? config.strategy
      : undefined;
  const targetRir =
    config.targetRir === null
      ? null
      : typeof config.targetRir === 'number' && Number.isFinite(config.targetRir)
        ? Math.max(0, Math.min(4, Math.round(config.targetRir)))
        : undefined;
  const targetPercent1Rm =
    typeof config.targetPercent1Rm === 'number' && Number.isFinite(config.targetPercent1Rm)
      ? Math.round(Math.max(50, Math.min(95, config.targetPercent1Rm)) * 2) / 2
      : undefined;
  const reference1RmKg =
    typeof config.reference1RmKg === 'number' &&
    Number.isFinite(config.reference1RmKg) &&
    config.reference1RmKg > 0
      ? Math.round(Math.min(1500, config.reference1RmKg) * 100) / 100
      : undefined;

  if (
    strategy === undefined &&
    targetRir === undefined &&
    targetPercent1Rm === undefined &&
    reference1RmKg === undefined
  ) {
    return undefined;
  }
  return {
    ...(strategy !== undefined ? { strategy } : {}),
    ...(targetRir !== undefined ? { targetRir } : {}),
    ...(targetPercent1Rm !== undefined ? { targetPercent1Rm } : {}),
    ...(reference1RmKg !== undefined ? { reference1RmKg } : {}),
  };
}

export function resolveProgressionConfig(
  slotConfig?: ProgressionConfig | null,
  planDefaults?: PlanProgressionDefaults | null,
): ProgressionConfig {
  const cleanSlot = sanitizeProgressionConfig(slotConfig);
  const cleanPlan = sanitizeProgressionConfig(planDefaults);
  const strategy: ProgressionStrategy =
    cleanSlot?.strategy ?? cleanPlan?.strategy ?? DEFAULT_PROGRESSION_STRATEGY;
  const targetRir =
    cleanSlot && 'targetRir' in cleanSlot && cleanSlot.targetRir !== undefined
      ? cleanSlot.targetRir
      : cleanPlan?.targetRir ?? null;

  return {
    strategy,
    targetRir,
    ...(strategy === 'percent_1rm' && cleanSlot?.targetPercent1Rm !== undefined
      ? { targetPercent1Rm: cleanSlot.targetPercent1Rm }
      : {}),
    ...(strategy === 'percent_1rm' && cleanSlot?.reference1RmKg !== undefined
      ? { reference1RmKg: cleanSlot.reference1RmKg }
      : {}),
  };
}

export function isStrategyEligible(
  strategy: ProgressionStrategy,
  exercise: Pick<Exercise, 'weightUnit' | 'isTimeBased'>,
): boolean {
  if (strategy === 'double' || strategy === 'linear_reps') return true;
  if (strategy === 'linear_load') return !exercise.isTimeBased;
  if (strategy === 'percent_1rm') {
    return (
      !exercise.isTimeBased &&
      (exercise.weightUnit === 'total' || exercise.weightUnit === 'per_hand')
    );
  }
  return true;
}

export function resolveEffectiveStrategy(
  requested: ProgressionStrategy,
  exercise: Pick<Exercise, 'weightUnit' | 'isTimeBased'>,
): { strategy: ProgressionStrategy; fallbackFrom?: ProgressionStrategy } {
  if (isStrategyEligible(requested, exercise)) {
    return { strategy: requested };
  }
  return { strategy: DEFAULT_PROGRESSION_STRATEGY, fallbackFrom: requested };
}

/**
 * Epley (1985) extended by optional RIR per Helms & Zourdos (2016):
 * a set of R reps at RIR k corresponds to a (R + k)RM load.
 * Capped at `maxRepsCap` (default 15 for general e1RM, 12 for %1RM load derivation
 * where NSCA / prediction literature notes declining validity above 10-12 reps).
 */
export function calculateRirAdjustedE1Rm(
  weightKg: number,
  reps: number,
  rir?: number | null,
  options?: {
    weightUnit?: WeightUnit;
    userBodyweightKg?: number;
    bodyweightFactor?: number;
    isTimeBased?: boolean;
    maxRepsCap?: number;
  },
): number {
  if (reps <= 0 || options?.isTimeBased) return 0;
  const effectiveWeight = options?.weightUnit
    ? calculateEffectiveLoadKg({
        weightKg,
        weightUnit: options.weightUnit,
        userBodyweightKg: options.userBodyweightKg,
        bodyweightFactor: options.bodyweightFactor,
      })
    : weightKg;
  if (effectiveWeight <= 0) return 0;
  const safeRir =
    typeof rir === 'number' && Number.isFinite(rir)
      ? Math.max(0, Math.min(4, Math.round(rir)))
      : 0;
  const maxCap = options?.maxRepsCap ?? 15;
  const effectiveReps = Math.min(maxCap, reps + safeRir);
  if (effectiveReps <= 1) return Math.round(effectiveWeight * 10) / 10;
  return Math.round(effectiveWeight * (1 + effectiveReps / 30) * 10) / 10;
}

/**
 * Inverse Epley / Helms-Zourdos (2016) percentage derivation:
 * %1RM = 100 / (1 + (reps + RIR) / 30), clamped to [55%, 95%] in 0.5% steps.
 */
export function deriveTargetPercent1Rm(
  minReps: number,
  targetRir?: number | null,
): number {
  const safeReps = Number.isFinite(minReps) && minReps > 0 ? Math.round(minReps) : 8;
  const safeRir =
    typeof targetRir === 'number' && Number.isFinite(targetRir)
      ? Math.max(0, Math.min(4, Math.round(targetRir)))
      : 2;
  const effReps = Math.max(1, safeReps + safeRir);
  const raw = effReps <= 1 ? 100 : 100 / (1 + effReps / 30);
  const clamped = Math.max(55, Math.min(95, raw));
  return Math.round(clamped * 2) / 2;
}

export interface EstimatedReference1Rm {
  valueKg: number;
  source: 'estimated' | 'none';
  uncertain: boolean;
  basedOnRir: boolean;
}

/**
 * Estimates a current working 1RM from recent comparable history (preferring the
 * latest regular session and primary sets <= 12 reps so stale PRs or high-rep
 * endurance sets never prescribe unsafe loads).
 */
export function estimateReference1Rm(
  historyNewestFirst: LoggedExerciseEntry[],
  options?: {
    weightUnit?: WeightUnit;
    userBodyweightKg?: number;
    bodyweightFactor?: number;
    isTimeBased?: boolean;
    referenceOnly?: boolean;
  },
): EstimatedReference1Rm {
  if (options?.isTimeBased) {
    return { valueKg: 0, source: 'none', uncertain: true, basedOnRir: false };
  }
  const sessions = historyNewestFirst
    .map(workingEntry)
    .filter((e) => e.sets.some(validPerformance));
  const regular = sessions.filter(isRegularStrengthSession);
  const pool = (regular.length ? regular : sessions).slice(0, 3);
  if (!pool.length) {
    return { valueKg: 0, source: 'none', uncertain: true, basedOnRir: false };
  }

  // Anchor on the latest entry in the comparable pool to track current strength honestly.
  const anchor = pool[0];
  const valid = anchor.sets.filter(validPerformance);
  const primary = valid.filter(isPrimaryWorking);
  const sets = primary.length ? primary : valid;
  const reliableSets = sets.filter((s) => s.reps <= 12);
  const chosenSets = reliableSets.length ? reliableSets : sets;

  let best = 0;
  let bestReps = 0;
  let basedOnRir = false;
  for (const s of chosenSets) {
    const rir = numericRirOf(s);
    const e1 = calculateRirAdjustedE1Rm(s.weightKg, s.reps, rir, {
      ...options,
      maxRepsCap: 12,
    });
    if (e1 > best) {
      best = e1;
      bestReps = s.reps;
      basedOnRir = rir !== null;
    }
  }

  if (best <= 0) {
    return { valueKg: 0, source: 'none', uncertain: true, basedOnRir: false };
  }

  const uncertain =
    Boolean(options?.referenceOnly) ||
    !isRegularStrengthSession(anchor) ||
    bestReps > 12 ||
    (!basedOnRir && bestReps >= 10);

  return {
    valueKg: best,
    source: 'estimated',
    uncertain,
    basedOnRir,
  };
}

export interface WarmupSet {
  label: string;
  weightKg: number;
  reps: number;
}

export function roundToStep(value: number, step: number): number {
  if (step <= 0) return Math.round(value * 100) / 100;
  const inv = 1 / step;
  return Math.round(value * inv) / inv;
}

export function roundDumbbell(kg: number) {
  return Math.max(1, roundToStep(kg, kg <= 10 ? 1 : 2));
}

// Step to the next actual rack position even from a manually entered off-grid load.
export function stepDumbbell(kg: number, direction: 1 | -1) {
  if (direction > 0) return kg < 10 ? Math.floor(kg) + 1 : (Math.floor(kg / 2) + 1) * 2;
  return Math.max(1, kg <= 10 ? Math.ceil(kg) - 1 : (Math.ceil(kg / 2) - 1) * 2);
}

const catalogSteps = new Map(SEED_EXERCISES.map(ex => [ex.id, ex.stepKg]));
export function hasCustomWeightStep(ex: Exercise) {
  return ex.customWeightStep ?? (ex.isCustom === true || (catalogSteps.has(ex.id) && catalogSteps.get(ex.id) !== ex.stepKg));
}

export function equipmentBaseKg(exercise: Exercise, display: MassUnit = 'kg', female = false) {
  // A suggested bar in the calculator does not establish a minimum for an unknown machine.
  if (exercise.setup.plateBase?.[display] === undefined) return 0;
  return toCanonicalWeight(plateBase(exercise, display, female) ?? 0, display);
}

function equipmentStep(kg: number, unit: WeightUnit, stepKg: number, custom: boolean, display: MassUnit) {
  const nominal = unit === 'per_hand' && !custom ? (kg < 10 ? 1 : 2) : stepKg;
  return displayStepKg(nominal > 0 && Number.isFinite(nominal) ? nominal : 1, display);
}

export function roundWorkingWeight(kg: number, unit: WeightUnit, stepKg: number, custom = false, display: MassUnit = 'kg') {
  if (unit === 'per_hand' && !custom && display === 'kg') return roundDumbbell(kg);
  const step = equipmentStep(kg, unit, stepKg, custom, display);
  return Math.max(step, roundToStep(kg, step));
}

export function nextWorkingWeight(kg: number, direction: 1 | -1, unit: WeightUnit,
  stepKg: number, custom: boolean, display: MassUnit) {
  if (unit === 'per_hand' && !custom && display === 'kg') return stepDumbbell(kg, direction);
  const step = equipmentStep(kg, unit, stepKg, custom, display);
  if (display === 'kg') {
    const ticks = direction > 0 ? Math.floor(kg / step + 1e-8) + 1 : Math.ceil(kg / step - 1e-8) - 1;
    return Math.max(0, ticks * step);
  }
  const increment = toDisplayWeight(step, display);
  const load = Math.round(toDisplayWeight(kg, display) * 100) / 100;
  const ticks = direction > 0 ? Math.floor(load / increment + 1e-8) + 1 : Math.ceil(load / increment - 1e-8) - 1;
  return toCanonicalWeight(Math.max(0, ticks * increment), display);
}

export function liveIncrease(kg: number, next: number, unit: WeightUnit, bodyweight: number, factor?: number) {
  const effective = (weightKg: number) => calculateEffectiveLoadKg({ weightKg, weightUnit: unit, userBodyweightKg: bodyweight, bodyweightFactor: factor });
  const base = effective(kg);
  return base > 0 && effective(next) > base && effective(next) <= base * 1.15 + 1e-8;
}

export function formatWeight(kg: number, unit: MassUnit = 'kg', lang: 'de' | 'en' = 'de'): string {
  return formatDisplayWeight(kg, unit, lang);
}

const LOWER_BODY_MUSCLES = new Set<MuscleGroup>([
  'quads',
  'glutes',
  'hamstrings',
  'adductors',
  'calves',
  'abs',
]);

export type CalibrationProfile = 'male' | 'female' | 'neutral';

export function resolveCalibrationProfile(opts?: {
  bodyForm?: CalibrationProfile;
  female?: boolean;
}): CalibrationProfile {
  if (opts?.bodyForm === 'male' || opts?.bodyForm === 'female' || opts?.bodyForm === 'neutral') {
    return opts.bodyForm;
  }
  return opts?.female ? 'female' : 'male';
}

export function getReferenceBodyweightKg(profile: CalibrationProfile): number {
  if (profile === 'female') return 64;
  if (profile === 'neutral') return 72;
  return 80;
}

export function getStrengthScaleFactor(
  primaryMuscle: MuscleGroup | undefined,
  profile: CalibrationProfile,
): number {
  if (profile === 'male') return 1;
  if (profile === 'female') {
    return LOWER_BODY_MUSCLES.has(primaryMuscle ?? 'chest') ? 0.78 : 0.62;
  }
  // Neutral midpoint between male (1.0) and female (0.62 upper / 0.78 lower)
  return LOWER_BODY_MUSCLES.has(primaryMuscle ?? 'chest') ? 0.89 : 0.81;
}

export function calibrateInitialReps(
  minReps: number,
  maxReps: number,
  profile: CalibrationProfile,
  isTimeBased = false,
): number {
  const safeMin = Number.isFinite(minReps) && minReps > 0 ? Math.round(minReps) : 1;
  const safeMax = Number.isFinite(maxReps) && maxReps >= safeMin ? Math.round(maxReps) : safeMin;
  if (isTimeBased || safeMax <= safeMin || profile === 'male') {
    return safeMin;
  }
  if (profile === 'neutral') {
    return Math.min(safeMax, Math.max(safeMin, Math.round((safeMin + safeMax) / 2)));
  }
  return Math.min(safeMax, Math.max(safeMin, Math.round(safeMin + (safeMax - safeMin) * 0.6)));
}

function sexFactor(
  primaryMuscle: MuscleGroup | undefined,
  female: boolean,
  bodyForm?: CalibrationProfile,
): number {
  return getStrengthScaleFactor(primaryMuscle, resolveCalibrationProfile({ bodyForm, female }));
}

export function calculateEffectiveLoadKg(params: {
  weightKg: number;
  weightUnit?: WeightUnit;
  userBodyweightKg?: number;
  bodyweightFactor?: number;
}): number {
  const {
    weightKg,
    weightUnit = 'total',
    userBodyweightKg = 80,
    bodyweightFactor,
  } = params;

  if (weightUnit === 'assisted') {
    return Math.max(5, Math.round((userBodyweightKg - weightKg) * 10) / 10);
  }
  if (weightUnit === 'bodyweight_plus') {
    const base = userBodyweightKg * (bodyweightFactor ?? 0.35);
    return Math.round((base + Math.max(0, weightKg)) * 10) / 10;
  }
  return Math.max(0, weightKg);
}

export function calculateE1Rm(
  weightKg: number,
  reps: number,
  options?: {
    weightUnit?: WeightUnit;
    userBodyweightKg?: number;
    bodyweightFactor?: number;
    isTimeBased?: boolean;
  },
): number {
  if (reps <= 0 || options?.isTimeBased) return 0;
  // High-rep sets would unrealistically inflate the Epley estimate -> cap at 15.
  const cappedReps = Math.min(reps, 15);
  const effectiveWeight = options?.weightUnit
    ? calculateEffectiveLoadKg({
        weightKg,
        weightUnit: options.weightUnit,
        userBodyweightKg: options.userBodyweightKg,
        bodyweightFactor: options.bodyweightFactor,
      })
    : weightKg;

  if (effectiveWeight <= 0) return 0;
  if (reps === 1) return Math.round(effectiveWeight * 10) / 10;
  return Math.round(effectiveWeight * (1 + cappedReps / 30) * 10) / 10;
}

export function calibrateStartWeight(params: {
  defaultStartKg?: number;
  stepKg: number;
  displayUnit?: MassUnit;
  customWeightStep?: boolean;
  weightUnit: WeightUnit;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  primaryMuscle?: MuscleGroup;
}): number {
  const {
    defaultStartKg,
    stepKg,
    weightUnit,
    userBodyweightKg,
    female = false,
    bodyForm,
    primaryMuscle,
  } = params;

  const round = (kg: number) => roundWorkingWeight(kg, weightUnit, stepKg, params.customWeightStep, params.displayUnit);
  if (defaultStartKg === undefined || !Number.isFinite(defaultStartKg) || defaultStartKg <= 0) {
    return weightUnit === 'per_hand' ? round(1) : 0;
  }

  const profile = resolveCalibrationProfile({ bodyForm, female });
  const refBw = getReferenceBodyweightKg(profile);
  const safeBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : refBw;

  if (weightUnit === 'assisted') {
    // Assisted machines log the counterweight: more assistance = easier.
    // Female restarters need realistically more assistance; neutral sits at midpoint.
    const scale = profile === 'female' ? 1.25 : profile === 'neutral' ? 1.125 : safeBw / 80;
    return round(defaultStartKg * scale);
  }

  // Gentle bodyweight scaling anchored at 80 kg = 1.0x, plus profile-calibrated baseline.
  const bwFactor = 0.5 + 0.5 * (safeBw / 80);
  const factor = bwFactor * sexFactor(primaryMuscle, female, profile);
  return round(defaultStartKg * factor);
}

export { withSessionMode, isRegularStrengthSession } from './exerciseHistory';

export interface PlateauAssessment {
  isPlateau: boolean;
  sessionsCount: number;
  scope: 'same_context';
  suppressedByFixed1Rm?: boolean;
}

export function evaluateExercisePlateau(
  history: LoggedExerciseEntry[],
  weightUnit: WeightUnit = 'total',
  userBodyweightKg = 80,
  options?: { fixedReference1Rm?: boolean; bodyweightFactor?: number },
): PlateauAssessment {
  if (options?.fixedReference1Rm) {
    return {
      isPlateau: false,
      sessionsCount: 0,
      scope: 'same_context',
      suppressedByFixed1Rm: true,
    };
  }
  const comparable = plateauHistory(history.map(workingEntry));
  if (comparable[0]?.fixedReference1Rm) {
    return {
      isPlateau: false,
      sessionsCount: 0,
      scope: 'same_context',
      suppressedByFixed1Rm: true,
    };
  }

  const score = (entry: LoggedExerciseEntry) => {
    const valid = entry.sets.filter(validPerformance);
    const primary = valid.filter(isPrimaryWorking);
    const sets = primary.length > 0 ? primary : valid;
    const rirSum = summarizeRir(sets);
    const e1rm =
      sets.length > 0
        ? Math.max(
            0,
            ...sets.map((s) =>
              calculateE1Rm(s.weightKg, s.reps, {
                weightUnit,
                userBodyweightKg,
                bodyweightFactor: options?.bodyweightFactor,
              }),
            ),
          )
        : entry.bestE1Rm || 0;
    const totalReps = sets.reduce((sum, s) => sum + s.reps, 0);
    // For assisted machines, lower weightKg = harder!
    const bestLoad =
      sets.length === 0
        ? 0
        : weightUnit === 'assisted'
          ? -Math.min(...sets.map((s) => s.weightKg))
          : Math.max(0, ...sets.map((s) => s.weightKg));
    return { e1rm, totalReps, bestLoad, avgRir: rirSum?.avgRir ?? null };
  };

  let count = 0;
  let newer: ReturnType<typeof score> | undefined;
  for (const entry of comparable) {
    const older = score(entry);
    if (newer) {
      const loadImproved = newer.bestLoad > older.bestLoad;
      const e1rmImproved = newer.e1rm > older.e1rm;
      const repsImprovedAtSameLoad =
        newer.bestLoad === older.bestLoad && newer.totalReps > older.totalReps;
      // Same load & reps with clearly higher reserve (>= 0.5 RIR) is real strength progress.
      const rirImprovedAtSameWork =
        newer.bestLoad === older.bestLoad &&
        newer.totalReps === older.totalReps &&
        newer.avgRir !== null &&
        older.avgRir !== null &&
        newer.avgRir >= older.avgRir + 0.5;
      if (loadImproved || e1rmImproved || repsImprovedAtSameLoad || rirImprovedAtSameWork) {
        break;
      }
    }
    count++;
    newer = older;
  }
  return {
    isPlateau: count >= PLATEAU_SESSIONS,
    sessionsCount: count,
    scope: 'same_context',
  };
}

export function plateauRun(
  history: LoggedExerciseEntry[],
  weightUnit: WeightUnit = 'total',
  userBodyweightKg = 80,
  options?: { fixedReference1Rm?: boolean; bodyweightFactor?: number },
) {
  return evaluateExercisePlateau(history, weightUnit, userBodyweightKg, options).sessionsCount;
}

export const PLATEAU_SESSIONS = 3;

export function detectPlateau(
  history: LoggedExerciseEntry[],
  weightUnit: WeightUnit = 'total',
  userBodyweightKg = 80,
  options?: { fixedReference1Rm?: boolean; bodyweightFactor?: number },
) {
  return evaluateExercisePlateau(history, weightUnit, userBodyweightKg, options).isPlateau;
}

// Prefer repeated work at one load. For a tie, use the last actual adjustment.
export function referenceLoad(sets: LoggedExerciseEntry['sets']) {
  const counts = new Map<number, number>();
  let load = sets[0].weightKg;
  let highestCount = 0;
  for (const set of sets) {
    const key = Math.round(set.weightKg * 10000);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count >= highestCount) {
      highestCount = count;
      load = set.weightKg;
    }
  }
  return load;
}

export function computeProgressionTarget(params: {
  bodyweightFactor?: number;
  comebackMode?: boolean;
  deloadMode?: boolean;
  sessionMode?: SessionMode;
  referenceOnly?: boolean;
  baseKg?: number;
  progression?: ProgressionConfig;
  planProgressionDefaults?: PlanProgressionDefaults;
  historyNewestFirst: LoggedExerciseEntry[];
  targetSets: number;
  minReps: number;
  maxReps: number;
  stepKg: number;
  customWeightStep?: boolean;
  weightUnit: WeightUnit;
  defaultStartKg?: number;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  primaryMuscle?: MuscleGroup;
  isTimeBased?: boolean;
  lang?: 'de' | 'en';
  displayUnit?: MassUnit;
}): ProgressionResult {
  const {
    historyNewestFirst: history,
    targetSets,
    minReps,
    maxReps,
    stepKg,
    weightUnit,
    defaultStartKg,
    userBodyweightKg,
    female = false,
    bodyForm,
    primaryMuscle,
    isTimeBased = false,
    lang = 'de',
    displayUnit = 'kg',
  } = params;
  const isEn = lang === 'en';
  const resolvedConfig = resolveProgressionConfig(
    params.progression,
    params.planProgressionDefaults,
  );
  const requestedStrategy = resolvedConfig.strategy ?? DEFAULT_PROGRESSION_STRATEGY;
  const { strategy, fallbackFrom } = resolveEffectiveStrategy(requestedStrategy, {
    weightUnit,
    isTimeBased,
  });
  const targetRir = resolvedConfig.targetRir ?? null;
  const todayReduced =
    params.sessionMode === 'low_sleep' || params.sessionMode === 'express';

  const sessions = history.map(workingEntry).filter((e) => e.sets.some(validPerformance));
  const regular = sessions.filter(isRegularStrengthSession);
  const historyNewestFirst = regular.length ? regular : sessions;
  const weightText = (kg: number) => formatWeight(kg, displayUnit, lang);
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const refBw = getReferenceBodyweightKg(profile);
  const safeBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : refBw;
  const repWord = isTimeBased ? (isEn ? 'sec' : 'Sek.') : isEn ? 'reps' : 'Wdh.';
  const repRange = minReps === maxReps ? `${minReps}` : `${minReps}–${maxReps}`;

  const unitSuffix =
    weightUnit === 'per_hand'
      ? isEn
        ? ` ${displayUnit}/hand`
        : ` ${displayUnit}/Hand`
      : weightUnit === 'assisted'
        ? isEn
          ? ` ${displayUnit} assist`
          : ` ${displayUnit} Hilfe`
        : ` ${displayUnit}`;

  const rawValidHistory =
    historyNewestFirst.length > 0
      ? historyNewestFirst[0].sets.filter(validPerformance)
      : [];
  const primaryValidHistory = rawValidHistory.filter(isPrimaryWorking);
  const validHistory = primaryValidHistory.length > 0 ? primaryValidHistory : rawValidHistory;
  const onlyDropSets = primaryValidHistory.length === 0 && rawValidHistory.length > 0;
  const rirSummary = validHistory.length > 0 ? summarizeRir(validHistory) : undefined;

  const base = params.baseKg ?? 0;
  const custom = !!params.customWeightStep;
  const align = (kg: number) =>
    kg <= base
      ? base
      : base + roundWorkingWeight(kg - base, weightUnit, stepKg, custom, displayUnit);
  const step = (kg: number, direction: 1 | -1) =>
    base + nextWorkingWeight(Math.max(0, kg - base), direction, weightUnit, stepKg, custom, displayUnit);
  const effective = (kg: number) =>
    calculateEffectiveLoadKg({
      weightKg: kg,
      weightUnit,
      userBodyweightKg: safeBw,
      bodyweightFactor: params.bodyweightFactor,
    });

  const meta = {
    strategy,
    ...(fallbackFrom ? { requestedStrategy: fallbackFrom } : {}),
    ...(targetRir !== null ? { targetRir } : {}),
    ...(rirSummary ? { rirSummary } : {}),
  };

  const evaluateRirGate = (sets: typeof validHistory) => {
    const sum = summarizeRir(sets);
    if (!sum) return { tooHard: false, muchTooEasy: false };
    const tooHard = targetRir !== null && sum.minRir < targetRir;
    const enoughCoverage = sum.count >= Math.ceil(sets.length / 2);
    const muchTooEasy =
      targetRir !== null
        ? targetRir <= 2 && enoughCoverage && sum.minRir >= targetRir + 2
        : sum.count === sets.length && sum.minRir >= 4;
    return { tooHard, muchTooEasy };
  };

  // %1RM COLD START WITH DEFINED REFERENCE 1RM
  if (
    strategy === 'percent_1rm' &&
    resolvedConfig.reference1RmKg &&
    resolvedConfig.reference1RmKg > 0 &&
    (historyNewestFirst.length === 0 || validHistory.length === 0)
  ) {
    const pct =
      resolvedConfig.targetPercent1Rm ?? deriveTargetPercent1Rm(minReps, targetRir);
    const reducedCold = Boolean(params.comebackMode || params.deloadMode);
    const rawTarget =
      resolvedConfig.reference1RmKg * (pct / 100) * (reducedCold ? 0.9 : 1);
    const targetWeight = align(rawTarget);
    const pctText = `${formatWeight(pct, 'kg', lang)} % 1RM`;
    return {
      ...meta,
      status: reducedCold ? 'decrease_weight' : 'consolidate',
      direction: reducedCold ? 'down' : 'hold',
      reason: params.deloadMode
        ? 'block_deload'
        : params.comebackMode
          ? 'comeback'
          : 'percent_target',
      suggestedWeightKg: targetWeight,
      suggestedReps: minReps,
      badgeText: pctText,
      headline: isEn
        ? `Target today: ${weightText(targetWeight)}${unitSuffix} × ${repRange} (${pctText})`
        : `Ziel heute: ${weightText(targetWeight)}${unitSuffix} × ${repRange} (${pctText})`,
      isPlateau: false,
      isLargeJump: false,
      targetPercent1Rm: pct,
      reference1RmKg: resolvedConfig.reference1RmKg,
      reference1RmSource: 'defined',
      reference1RmUncertain: false,
    };
  }

  // COLD START (Day 1)
  if (historyNewestFirst.length === 0 || validHistory.length === 0) {
    const startKg = align(
      calibrateStartWeight({
        defaultStartKg,
        customWeightStep: params.customWeightStep,
        displayUnit,
        stepKg,
        weightUnit,
        userBodyweightKg: safeBw,
        female,
        bodyForm: profile,
        primaryMuscle,
      }),
    );
    const initialReps =
      bodyForm !== undefined
        ? calibrateInitialReps(minReps, maxReps, profile, isTimeBased)
        : minReps;

    if (weightUnit === 'bodyweight_plus') {
      if (startKg > 0) {
        return {
          ...meta,
          status: 'first_time',
          direction: 'start',
          ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
          suggestedWeightKg: startKg,
          suggestedReps: initialReps,
          badgeText: isEn ? 'Start weight' : 'Startwert',
          headline: isEn
            ? `Start at +${weightText(startKg)} ${displayUnit} added (or bodyweight) × ${repRange}`
            : `Startwert: +${weightText(startKg)} ${displayUnit} Zusatz (oder frei) × ${repRange}`,
          isPlateau: false,
          isLargeJump: false,
        };
      }
      return {
        ...meta,
        status: 'first_time',
        direction: 'start',
        ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
        suggestedWeightKg: 0,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Bodyweight' : 'Körpergewicht',
        headline: isEn
          ? `Bodyweight × ${repRange} ${repWord}`
          : `Körpergewicht (${weightText(safeBw)} ${displayUnit}) × ${repRange} ${repWord}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (weightUnit === 'assisted' && startKg > 0) {
      const eff = Math.max(5, Math.round(safeBw - startKg));
      return {
        ...meta,
        status: 'first_time',
        direction: 'start',
        ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
        suggestedWeightKg: startKg,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Start weight' : 'Startwert',
        headline: isEn
          ? `Start at ${weightText(startKg)} ${displayUnit} assist (≈ ${weightText(eff)} ${displayUnit} load) × ${repRange}`
          : `Startwert: ${weightText(startKg)} ${displayUnit} Hilfe (≈ ${weightText(eff)} ${displayUnit} Last) × ${repRange}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (startKg > 0) {
      return {
        ...meta,
        status: 'first_time',
        direction: 'start',
        ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
        suggestedWeightKg: startKg,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Start weight' : 'Startwert',
        headline: isEn
          ? `Start at ${weightText(startKg)}${unitSuffix} × ${repRange}`
          : `Startwert: ${weightText(startKg)}${unitSuffix} × ${repRange}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    return {
      ...meta,
      status: 'first_time',
      direction: 'start',
      ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
      suggestedWeightKg: 0,
      suggestedReps: minReps,
      headline: isEn
        ? `Pick a starting weight for ${repRange} ${repWord} (1–2 reps in reserve)`
        : `Startgewicht wählen (${repRange} ${repWord} mit 1–2 Wdh. Reserve)`,
      isPlateau: false,
      isLargeJump: false,
    };
  }

  const fixedReference1Rm =
    strategy === 'percent_1rm' &&
    Boolean(resolvedConfig.reference1RmKg && resolvedConfig.reference1RmKg > 0);
  const isPlateau = isTimeBased
    ? false
    : detectPlateau(historyNewestFirst, weightUnit, safeBw, {
        fixedReference1Rm,
        bodyweightFactor: params.bodyweightFactor,
      });

  const latest = historyNewestFirst[0];
  const requiredSets = Math.max(targetSets, latest.plannedWorkSets ?? 0);
  const load = referenceLoad(validHistory);
  const mixed = onlyDropSets || validHistory.some((s) => Math.abs(s.weightKg - load) > 0.0001);
  const hasLimit = validHistory.some((s) => isLimitForTarget(s, targetRir));
  const summary = validHistory
    .map((s) => weightText(s.weightKg) + '×' + s.reps + (isTimeBased ? 's' : ''))
    .join(' · ');
  const next = step(load, weightUnit === 'assisted' ? -1 : 1);
  const largeJump = effective(next) > effective(load) * 1.15 + 1e-8;
  const aligned = align(load);
  const conservative =
    effective(aligned) > effective(load) + 0.0001
      ? step(load, weightUnit === 'assisted' ? 1 : -1)
      : aligned;

  const hold = (
    reason: ProgressionResult['reason'],
    weight = conservative,
    direction: ProgressionDirection = 'hold',
  ): ProgressionResult => ({
    ...meta,
    status: 'consolidate',
    direction,
    reason,
    suggestedWeightKg: weight,
    suggestedReps: minReps,
    headline:
      (isEn ? 'Confirm' : 'Bestätigen') +
      ' · ' +
      (isTimeBased && !weight ? '' : weightText(weight) + unitSuffix + ' × ') +
      repRange +
      ' ' +
      repWord,
    lastSummary: summary,
    isPlateau: false,
    isLargeJump: largeJump,
  });

  const guardToday = (result: ProgressionResult): ProgressionResult => {
    if (!todayReduced) return result;
    const isIncrease =
      result.status === 'increase_weight' ||
      (result.direction === 'up' && effective(result.suggestedWeightKg) > effective(conservative) + 0.0001);
    if (!isIncrease) return result;
    return {
      ...result,
      status: 'consolidate',
      direction: 'hold',
      reason: 'reduced_today',
      suggestedWeightKg: conservative,
      suggestedReps: minReps,
      badgeText: undefined,
      headline:
        (isEn ? 'Hold today' : 'Heute halten') +
        ' · ' +
        weightText(conservative) +
        unitSuffix +
        ' × ' +
        repRange +
        ' ' +
        repWord,
    };
  };

  // %1RM STRATEGY (external loads: total / per_hand, non-timed)
  if (strategy === 'percent_1rm') {
    const pct =
      resolvedConfig.targetPercent1Rm ?? deriveTargetPercent1Rm(minReps, targetRir);
    const pctText = `${formatWeight(pct, 'kg', lang)} % 1RM`;
    const defined1Rm =
      resolvedConfig.reference1RmKg && resolvedConfig.reference1RmKg > 0
        ? resolvedConfig.reference1RmKg
        : undefined;
    const estimated = defined1Rm
      ? undefined
      : estimateReference1Rm(historyNewestFirst, {
          weightUnit,
          userBodyweightKg: safeBw,
          bodyweightFactor: params.bodyweightFactor,
          isTimeBased,
          referenceOnly: params.referenceOnly,
        });
    const ref1Rm = defined1Rm ?? estimated?.valueKg ?? 0;
    const refSource: 'defined' | 'estimated' = defined1Rm ? 'defined' : 'estimated';
    const refUncertain = defined1Rm ? false : (estimated?.uncertain ?? true);

    if (ref1Rm > 0) {
      const rirGate = evaluateRirGate(validHistory);
      const avgReps =
        validHistory.reduce((acc, s) => acc + s.reps, 0) / Math.max(1, validHistory.length);
      const pctMeta = {
        ...meta,
        targetPercent1Rm: pct,
        reference1RmKg: ref1Rm,
        reference1RmSource: refSource,
        reference1RmUncertain: refUncertain,
        lastSummary: summary,
        isPlateau,
        isLargeJump: false,
      };

      if (params.deloadMode) {
        const deloadWeight = align(ref1Rm * (pct / 100) * 0.9);
        return {
          ...pctMeta,
          status: 'consolidate',
          direction: 'down',
          reason: 'block_deload',
          suggestedWeightKg: deloadWeight,
          suggestedReps: minReps,
          badgeText: isEn ? 'Recovery' : 'Erholung',
          headline: isEn
            ? `Recovery · ${weightText(deloadWeight)}${unitSuffix} × ${repRange} (${pctText})`
            : `Erholung · ${weightText(deloadWeight)}${unitSuffix} × ${repRange} (${pctText})`,
          isPlateau: false,
        };
      }

      if (params.comebackMode) {
        const comebackWeight = align(ref1Rm * (pct / 100) * 0.9);
        return {
          ...pctMeta,
          status: 'consolidate',
          direction: 'down',
          reason: 'comeback',
          suggestedWeightKg: comebackWeight,
          suggestedReps: minReps,
          badgeText: pctText,
          headline: isEn
            ? `Return · ${weightText(comebackWeight)}${unitSuffix} × ${repRange} (${pctText})`
            : `Wiedereinstieg · ${weightText(comebackWeight)}${unitSuffix} × ${repRange} (${pctText})`,
          isPlateau: false,
        };
      }

      let targetWeight = align(ref1Rm * (pct / 100));
      let reason: ProgressionReason = 'percent_target';
      const hasRegularBaseline = isRegularStrengthSession(latest) && !params.referenceOnly;

      // Guardrail 1: estimated 1RM never jumps >15% above the last regular working load or over non-regular/imported references.
      if (refSource === 'estimated') {
        if (!hasRegularBaseline && targetWeight > conservative) {
          targetWeight = conservative;
          reason = !isRegularStrengthSession(latest) ? 'reduced' : 'fallback';
        } else if (
          hasRegularBaseline &&
          conservative > 0 &&
          effective(targetWeight) > effective(conservative) * 1.15 + 1e-8
        ) {
          const oneUp = step(conservative, 1);
          targetWeight =
            effective(oneUp) <= effective(conservative) * 1.15 + 1e-8
              ? oneUp
              : conservative;
        }
      }

      // Guardrail 2: previous session hit limit, under-performed minReps, or beat targetRir too hard -> never push higher.
      const strained = hasLimit || avgReps < minReps || rirGate.tooHard;
      if (hasRegularBaseline && strained) {
        if (avgReps < minReps - 1 && targetWeight >= conservative) {
          const lighter = Math.max(base, step(conservative, -1));
          return {
            ...pctMeta,
            status: lighter < conservative ? 'decrease_weight' : 'consolidate',
            direction: lighter < conservative ? 'down' : 'hold',
            reason: 'percent_overreach',
            suggestedWeightKg: lighter,
            suggestedReps: minReps,
            badgeText: pctText,
            headline: isEn
              ? `Ease load · ${weightText(lighter)}${unitSuffix} × ${repRange} (${pctText})`
              : `Last senken · ${weightText(lighter)}${unitSuffix} × ${repRange} (${pctText})`,
          };
        }
        if (targetWeight > conservative) {
          return {
            ...pctMeta,
            status: 'consolidate',
            direction: 'hold',
            reason: 'percent_overreach',
            suggestedWeightKg: conservative,
            suggestedReps: minReps,
            badgeText: pctText,
            headline: isEn
              ? `Hold · ${weightText(conservative)}${unitSuffix} × ${repRange} (${pctText})`
              : `Halten · ${weightText(conservative)}${unitSuffix} × ${repRange} (${pctText})`,
          };
        }
      }

      // Hint when a defined 1RM felt clearly light without overwriting the user's defined 1RM.
      if (
        refSource === 'defined' &&
        hasRegularBaseline &&
        !strained &&
        validHistory.length >= requiredSets &&
        !mixed &&
        load >= targetWeight - 0.0001 &&
        (validHistory.every((s) => s.reps >= maxReps + 1) ||
          (validHistory.every((s) => s.reps >= minReps) && rirGate.muchTooEasy))
      ) {
        reason = 'percent_ready_bump';
      }

      const direction: ProgressionDirection =
        hasRegularBaseline && targetWeight > conservative + 0.0001
          ? 'up'
          : hasRegularBaseline && targetWeight < conservative - 0.0001
            ? 'down'
            : 'hold';
      const status: ProgressionStatus =
        direction === 'up'
          ? 'increase_weight'
          : direction === 'down'
            ? 'decrease_weight'
            : 'consolidate';

      return guardToday({
        ...pctMeta,
        status,
        direction,
        reason,
        suggestedWeightKg: targetWeight,
        suggestedReps: minReps,
        badgeText: pctText,
        headline: isEn
          ? `Target today: ${weightText(targetWeight)}${unitSuffix} × ${repRange} (${pctText})`
          : `Ziel heute: ${weightText(targetWeight)}${unitSuffix} × ${repRange} (${pctText})`,
      });
    }
  }

  // COMMON SAFETY CHECKS FOR DOUBLE / LINEAR LOAD / LINEAR REPS
  if (params.deloadMode) {
    if (isTimeBased) {
      return {
        ...meta,
        status: 'consolidate',
        direction: 'hold',
        reason: 'block_deload',
        suggestedWeightKg: load,
        suggestedReps: minReps,
        badgeText: isEn ? 'Recovery' : 'Erholung',
        headline: isEn
          ? `Recovery · hold ${minReps} ${repWord} with reserve`
          : `Erholung · ${minReps} ${repWord} mit Reserve halten`,
        lastSummary: summary,
        isPlateau: false,
        isLargeJump: false,
      };
    }
    const deloadWeight =
      weightUnit === 'assisted'
        ? step(load, 1)
        : weightUnit === 'bodyweight_plus' && load <= 0
          ? 0
          : Math.max(base, Math.min(step(load, -1), align(load * 0.9)));
    const changed = Math.abs(deloadWeight - load) > 0.0001;
    return {
      ...meta,
      status: 'consolidate',
      direction: changed ? 'down' : 'hold',
      reason: 'block_deload',
      suggestedWeightKg: deloadWeight,
      suggestedReps: minReps,
      badgeText: isEn ? 'Recovery' : 'Erholung',
      headline:
        (isEn ? 'Recovery' : 'Erholung') +
        ' · ' +
        (weightUnit === 'bodyweight_plus' && deloadWeight <= 0
          ? isEn
            ? `Bodyweight × ${repRange} ${repWord}`
            : `Körpergewicht × ${repRange} ${repWord}`
          : `${weightText(deloadWeight)}${unitSuffix} × ${repRange} ${repWord}`),
      lastSummary: summary,
      isPlateau: false,
      isLargeJump: false,
    };
  }
  if (params.comebackMode && !isTimeBased) {
    const lighter =
      weightUnit === 'assisted'
        ? step(load, 1)
        : Math.min(conservative, align(load * 0.9));
    return hold('comeback', lighter, 'down');
  }
  if (!isRegularStrengthSession(latest)) return hold('reduced');
  if (validHistory.length < requiredSets) return hold('partial');

  // Linear Load allows a controlled deload even when a limit/failure occurred below minReps.
  const avgRepsAll =
    validHistory.reduce((acc, s) => acc + s.reps, 0) / Math.max(1, validHistory.length);
  const linearLoadDeloadCheck = () => {
    if (strategy !== 'linear_load' || isTimeBased || mixed || params.referenceOnly) return null;
    const relevantSets = validHistory.slice(0, requiredSets);
    const missedMin = relevantSets.some((s) => s.reps < minReps);
    if (!missedMin) return null;
    const severeMiss = avgRepsAll < minReps - 1 || (hasLimit && avgRepsAll < minReps);
    const prevEntry = historyNewestFirst[1];
    const prevSets = prevEntry
      ? (() => {
          const allPrev = prevEntry.sets.filter(validPerformance);
          const primPrev = allPrev.filter(isPrimaryWorking);
          return primPrev.length > 0 ? primPrev : allPrev;
        })()
      : [];
    const prevSameLoadMissed =
      prevEntry !== undefined &&
      isRegularStrengthSession(prevEntry) &&
      prevSets.length >= requiredSets &&
      Math.abs(referenceLoad(prevSets) - load) <= 0.0001 &&
      prevSets.slice(0, requiredSets).some((s) => s.reps < minReps);

    if (!severeMiss && !prevSameLoadMissed) return null;
    const lighter =
      weightUnit === 'assisted'
        ? step(load, 1)
        : Math.max(base, Math.min(step(load, -1), align(load * 0.9)));
    if (Math.abs(lighter - load) <= 0.0001) return null;
    const delta = Math.abs(lighter - load);
    return {
      ...meta,
      status: 'decrease_weight' as const,
      direction: 'down' as const,
      reason: 'linear_deload' as const,
      suggestedWeightKg: lighter,
      suggestedReps: minReps,
      badgeText:
        weightUnit === 'assisted'
          ? `+${weightText(delta)}${unitSuffix}`
          : `-${weightText(delta)} ${displayUnit}`,
      headline:
        weightUnit === 'assisted'
          ? isEn
            ? `Ease load: ${weightText(lighter)} ${displayUnit} assist × ${repRange}`
            : `Last senken: ${weightText(lighter)} ${displayUnit} Hilfe × ${repRange}`
          : isEn
            ? `Ease load: ${weightText(lighter)}${unitSuffix} × ${repRange}`
            : `Last senken: ${weightText(lighter)}${unitSuffix} × ${repRange}`,
      lastSummary: summary,
      isPlateau,
      isLargeJump: false,
    };
  };

  const deloadResult = linearLoadDeloadCheck();
  if (deloadResult) return deloadResult;

  if (hasLimit) return { ...hold('limit'), isPlateau };
  if (mixed) return hold('mixed');
  if (params.referenceOnly) return hold('fallback');
  if (Math.abs(aligned - load) > 0.0001) {
    const achieved =
      strategy === 'linear_load'
        ? validHistory.slice(0, requiredSets).every((s) => s.reps >= minReps)
        : validHistory[0].reps >= maxReps && validHistory.every((s) => s.reps >= minReps);
    return hold(
      'grid',
      achieved && !largeJump && weightUnit !== 'assisted' ? aligned : conservative,
    );
  }

  // TIME-BASED PROGRESSION (Double / Linear Reps / Fallback from linear_load or percent_1rm)
  if (isTimeBased) {
    const topWeight = load;
    const lowestSec = Math.min(...validHistory.map((s) => s.reps));
    const nextSec = Math.min(999, lowestSec + 5);
    const lastSummary = `${validHistory
      .map((s) =>
        s.weightKg > 0
          ? `${weightText(s.weightKg)}×${s.reps}s`
          : `${s.reps} ${repWord}`,
      )
      .join(' · ')}`;
    return {
      ...meta,
      status: 'build_reps',
      direction: 'hold',
      ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
      suggestedWeightKg: topWeight,
      suggestedReps: Math.max(minReps, nextSec),
      headline: isEn
        ? `Target today: hold ${Math.max(minReps, nextSec)} ${repWord} cleanly`
        : `Ziel heute: ${Math.max(minReps, nextSec)} ${repWord} sauber halten`,
      lastSummary,
      isPlateau: false,
      isLargeJump: false,
    };
  }

  const rirGate = evaluateRirGate(validHistory);
  const relevantSets = validHistory.slice(0, requiredSets);

  // LINEAR LOAD STRATEGY
  if (strategy === 'linear_load') {
    const allHitMin = relevantSets.every((s) => s.reps >= minReps);
    if (allHitMin) {
      if (rirGate.tooHard) {
        return { ...hold('rir_hard', load), isPlateau };
      }
      if (weightUnit === 'assisted' && load <= 0) {
        return {
          ...meta,
          status: 'build_reps',
          direction: 'hold',
          suggestedWeightKg: 0,
          suggestedReps: Math.max(minReps, maxReps),
          badgeText: isEn ? 'Free!' : 'Frei!',
          headline: isEn
            ? `0 ${displayUnit} assist mastered · build free reps`
            : `0 ${displayUnit} Hilfe geschafft · freie Wdh. ausbauen`,
          lastSummary: summary,
          isPlateau,
          isLargeJump: false,
        };
      }
      const guardReps = Math.max(minReps, maxReps) + 2;
      const needsGuard =
        largeJump &&
        (weightUnit === 'assisted'
          ? relevantSets.some((s) => s.reps < guardReps)
          : relevantSets[0].reps < guardReps);
      if (needsGuard) {
        return {
          ...meta,
          status: 'micro_reps',
          direction: 'hold',
          suggestedWeightKg: load,
          suggestedReps: Math.max(minReps, maxReps) + 1,
          badgeText: isEn ? 'Jump guard' : 'Sprung-Schutz',
          headline:
            weightUnit === 'assisted'
              ? isEn
                ? 'Build two extra reps before reducing assistance'
                : 'Erst zwei zusätzliche Wdh. vor weniger Hilfe'
              : isEn
                ? `Hit ${guardReps - 1}–${guardReps} reps first before +${weightText(next - load)} ${displayUnit}`
                : `Erst ${guardReps - 1}–${guardReps} Wdh. sichern vor +${weightText(next - load)} ${displayUnit}`,
          lastSummary: summary,
          isPlateau,
          isLargeJump: true,
        };
      }
      const delta = Math.abs(next - load);
      return guardToday({
        ...meta,
        status: 'increase_weight',
        direction: 'up',
        reason: 'linear_hit',
        suggestedWeightKg: next,
        suggestedReps: minReps,
        badgeText:
          weightUnit === 'assisted'
            ? `-${weightText(delta)}${unitSuffix}`
            : `+${weightText(delta)} ${displayUnit}`,
        headline:
          weightUnit === 'assisted'
            ? isEn
              ? `Target today: ${weightText(next)} ${displayUnit} assist × ${repRange}`
              : `Ziel heute: ${weightText(next)} ${displayUnit} Hilfe × ${repRange}`
            : isEn
              ? `Target today: ${weightText(next)}${unitSuffix} × ${repRange}`
              : `Ziel heute: ${weightText(next)}${unitSuffix} × ${repRange}`,
        lastSummary: summary,
        isPlateau,
        isLargeJump: largeJump,
      });
    }

    return {
      ...hold('linear_miss', load),
      isPlateau,
    };
  }

  // LINEAR REPS STRATEGY (build every work set to maxReps before adding load)
  if (strategy === 'linear_reps') {
    const allHitMax = relevantSets.every((s) => s.reps >= maxReps);
    const allHitMin = relevantSets.every((s) => s.reps >= minReps);
    const avgReps = avgRepsAll;

    if (avgReps < minReps) {
      return {
        ...meta,
        status: 'consolidate',
        direction: 'hold',
        suggestedWeightKg: load,
        suggestedReps: minReps,
        headline: isEn
          ? `Target today: ${weightText(load)}${unitSuffix} × min. ${minReps} clean reps`
          : `Ziel heute: ${weightText(load)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
        lastSummary: summary,
        isPlateau,
        isLargeJump: largeJump,
      };
    }

    const readyToLoad = allHitMax || (allHitMin && rirGate.muchTooEasy);
    if (readyToLoad) {
      if (rirGate.tooHard) {
        return { ...hold('rir_hard', load), isPlateau };
      }
      // Pure bodyweight (no added weight & no weighted default) continues building reps.
      if (weightUnit === 'bodyweight_plus' && load === 0 && !(defaultStartKg && defaultStartKg > 0)) {
        const nextRep = Math.min(99, Math.min(...relevantSets.map((s) => s.reps)) + 1);
        return {
          ...meta,
          status: 'build_reps',
          direction: 'hold',
          reason: 'rep_build_all',
          suggestedWeightKg: 0,
          suggestedReps: Math.max(maxReps, nextRep),
          headline: isEn
            ? `Target today: Bodyweight · build all sets toward ${Math.max(maxReps, nextRep)} reps`
            : `Ziel heute: Körpergewicht · alle Sätze auf ${Math.max(maxReps, nextRep)} Wdh. ausbauen`,
          lastSummary: summary,
          isPlateau,
          isLargeJump: false,
        };
      }
      if (weightUnit === 'assisted' && load <= 0) {
        return {
          ...meta,
          status: 'build_reps',
          direction: 'hold',
          suggestedWeightKg: 0,
          suggestedReps: maxReps,
          badgeText: isEn ? 'Free!' : 'Frei!',
          headline: isEn
            ? `0 ${displayUnit} assist mastered · build free reps`
            : `0 ${displayUnit} Hilfe geschafft · freie Wdh. ausbauen`,
          lastSummary: summary,
          isPlateau,
          isLargeJump: false,
        };
      }
      if (largeJump && relevantSets.some((s) => s.reps < maxReps + 2)) {
        return {
          ...meta,
          status: 'micro_reps',
          direction: 'hold',
          suggestedWeightKg: load,
          suggestedReps: maxReps + 1,
          badgeText: isEn ? 'Jump guard' : 'Sprung-Schutz',
          headline:
            weightUnit === 'assisted'
              ? isEn
                ? 'Build two extra reps before reducing assistance'
                : 'Erst zwei zusätzliche Wdh. vor weniger Hilfe'
              : isEn
                ? `Hit ${maxReps + 1}–${maxReps + 2} reps in all sets before +${weightText(next - load)} ${displayUnit}`
                : `Erst ${maxReps + 1}–${maxReps + 2} Wdh. in allen Sätzen vor +${weightText(next - load)} ${displayUnit}`,
          lastSummary: summary,
          isPlateau,
          isLargeJump: true,
        };
      }
      const delta = Math.abs(next - load);
      return guardToday({
        ...meta,
        status: 'increase_weight',
        direction: 'up',
        reason: allHitMax ? undefined : 'rir_easy',
        suggestedWeightKg: next,
        suggestedReps: minReps,
        badgeText:
          weightUnit === 'assisted'
            ? `-${weightText(delta)}${unitSuffix}`
            : `+${weightText(delta)} ${displayUnit}`,
        headline:
          weightUnit === 'assisted'
            ? isEn
              ? `Target today: ${weightText(next)} ${displayUnit} assist × ${repRange}`
              : `Ziel heute: ${weightText(next)} ${displayUnit} Hilfe × ${repRange}`
            : isEn
              ? `Target today: ${weightText(next)}${unitSuffix} × ${repRange}`
              : `Ziel heute: ${weightText(next)}${unitSuffix} × ${repRange}`,
        lastSummary: summary,
        isPlateau,
        isLargeJump: largeJump,
      });
    }

    const lowestRep = Math.min(...relevantSets.map((s) => s.reps));
    const nextRep = Math.max(minReps, Math.min(maxReps, lowestRep + 1));
    return {
      ...meta,
      status: 'build_reps',
      direction: 'hold',
      reason: 'rep_build_all',
      suggestedWeightKg: load,
      suggestedReps: nextRep,
      headline:
        load === 0 && weightUnit === 'bodyweight_plus'
          ? isEn
            ? `Target today: Bodyweight · build all sets toward ${maxReps} reps`
            : `Ziel heute: Körpergewicht · alle Sätze auf ${maxReps} Wdh. ausbauen`
          : isEn
            ? `Target today: ${weightText(load)}${unitSuffix} · build all sets toward ${maxReps} reps`
            : `Ziel heute: ${weightText(load)}${unitSuffix} · alle Sätze auf ${maxReps} Wdh. ausbauen`,
      lastSummary: summary,
      isPlateau,
      isLargeJump: largeJump,
    };
  }

  // DOUBLE PROGRESSION (Default) — Inverted Counterweight (Assisted Pull-Ups / Dips)
  if (weightUnit === 'assisted') {
    const bestAssistance = load;
    const lastSummary =
      bestAssistance === 0
        ? isEn
          ? `Last time: Free bodyweight (${weightText(safeBw)} ${displayUnit}) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
          : `Letztes Mal: Freies Körpergewicht (${weightText(safeBw)} ${displayUnit}) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
        : `${weightText(bestAssistance)}${unitSuffix} · ${validHistory
            .map((s) => s.reps)
            .join(' / ')}`;

    const allHitMax = relevantSets.every((s) => s.reps >= maxReps);
    const allHitMin = relevantSets.every((s) => s.reps >= minReps);

    if (allHitMax && rirGate.tooHard) {
      return { ...hold('rir_hard', bestAssistance), lastSummary, isPlateau };
    }

    if (allHitMax && largeJump && relevantSets.some((s) => s.reps < maxReps + 2)) {
      return {
        ...hold(undefined, bestAssistance),
        status: 'micro_reps',
        suggestedReps: maxReps + 1,
        lastSummary,
        headline: isEn
          ? 'Build two extra reps before reducing assistance'
          : 'Erst zwei zusätzliche Wdh. vor weniger Hilfe',
      };
    }

    if (allHitMax || (allHitMin && rirGate.muchTooEasy && !largeJump)) {
      if (bestAssistance <= 0) {
        return {
          ...meta,
          status: 'build_reps',
          direction: 'hold',
          suggestedWeightKg: 0,
          suggestedReps: maxReps,
          badgeText: isEn ? 'Free!' : 'Frei!',
          headline: isEn
            ? '0 ' + displayUnit + ' assist mastered · build free reps'
            : '0 ' + displayUnit + ' Hilfe geschafft · freie Wdh. ausbauen',
          lastSummary,
          isPlateau,
          isLargeJump: false,
        };
      }

      const nextAssistance = next;
      const nextEffLoad = Math.max(5, Math.round(safeBw - nextAssistance));
      return guardToday({
        ...meta,
        status: 'increase_weight',
        direction: 'up',
        ...(allHitMax ? {} : { reason: 'rir_easy' as const }),
        suggestedWeightKg: nextAssistance,
        suggestedReps: minReps,
        badgeText: `-${weightText(bestAssistance - nextAssistance)}${unitSuffix}`,
        headline:
          nextAssistance === 0
            ? isEn
              ? `Target today: 0 ${displayUnit} assist (Free bodyweight!) × ${repRange}`
              : `Ziel heute: 0 ${displayUnit} Hilfe (Freies Körpergewicht!) × ${repRange}`
            : isEn
              ? `Target today: ${weightText(nextAssistance)} ${displayUnit} assist (≈ ${weightText(nextEffLoad)} ${displayUnit} load) × ${repRange}`
              : `Ziel heute: ${weightText(nextAssistance)} ${displayUnit} Hilfe (≈ ${weightText(nextEffLoad)} ${displayUnit} Last) × ${repRange}`,
        lastSummary,
        isPlateau,
        isLargeJump: false,
      });
    }

    const lowestRep = Math.min(...relevantSets.map((s) => s.reps));
    return {
      ...meta,
      status: 'build_reps',
      direction: 'hold',
      ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
      suggestedWeightKg: bestAssistance,
      suggestedReps: Math.max(minReps, Math.min(maxReps, lowestRep + 1)),
      headline: isEn
        ? `Target today: ${weightText(bestAssistance)} ${displayUnit} assist · aim for +1–2 reps`
        : `Ziel heute: ${weightText(bestAssistance)} ${displayUnit} Hilfe · 1–2 Wdh. mehr anpeilen`,
      lastSummary,
      isPlateau,
      isLargeJump: false,
    };
  }

  // DOUBLE PROGRESSION (Default) — Standard & Bodyweight_plus
  const topWeight = load;
  const lastSummary = summary;
  const increment = next - topWeight;
  const isLargeJump = largeJump;
  const unlockThreshold = isLargeJump ? maxReps + 2 : maxReps;

  const topSet = validHistory[0];
  const otherSets = validHistory.slice(1);
  const topHitUnlock = topSet.reps >= unlockThreshold;
  const othersStayInRange = otherSets.every((s) => s.reps >= minReps);
  const allInRange = validHistory.every((s) => s.reps >= minReps);

  // Top set unlocks AND all remaining work sets stay in range -> increase (unless RIR was harder than target).
  if (topHitUnlock && othersStayInRange) {
    if (rirGate.tooHard) {
      return { ...hold('rir_hard', topWeight), isPlateau };
    }
    return guardToday({
      ...meta,
      status: 'increase_weight',
      direction: 'up',
      suggestedWeightKg: next,
      suggestedReps: minReps,
      badgeText: `+${weightText(increment)} ${displayUnit}`,
      headline: isEn
        ? `Target today: ${weightText(next)}${unitSuffix} × ${repRange}`
        : `Ziel heute: ${weightText(next)}${unitSuffix} × ${repRange}`,
      lastSummary,
      isPlateau,
      isLargeJump,
    });
  }

  // RIR clearly above target (plenty of reserve across working sets) unlocks early progression when step <= 15%.
  if (allInRange && rirGate.muchTooEasy && !isLargeJump) {
    return guardToday({
      ...meta,
      status: 'increase_weight',
      direction: 'up',
      reason: 'rir_easy',
      suggestedWeightKg: next,
      suggestedReps: minReps,
      badgeText: `+${weightText(increment)} ${displayUnit}`,
      headline: isEn
        ? `Target today: ${weightText(next)}${unitSuffix} × ${repRange}`
        : `Ziel heute: ${weightText(next)}${unitSuffix} × ${repRange}`,
      lastSummary,
      isPlateau,
      isLargeJump,
    });
  }

  // Large jump guard: top set hit max but not the extra unlock reps.
  if (isLargeJump && topSet.reps >= maxReps) {
    if (rirGate.tooHard) {
      return { ...hold('rir_hard', topWeight), isPlateau };
    }
    return {
      ...meta,
      status: 'micro_reps',
      direction: 'hold',
      suggestedWeightKg: topWeight,
      suggestedReps: maxReps + 1,
      badgeText: isEn ? 'Jump guard' : 'Sprung-Schutz',
      headline: isEn
        ? `Hit ${maxReps + 1}–${maxReps + 2} reps first before +${weightText(increment)} ${displayUnit}`
        : `Erst ${maxReps + 1}–${maxReps + 2} Wdh. sichern vor +${weightText(increment)} ${displayUnit}`,
      lastSummary,
      isPlateau,
      isLargeJump,
    };
  }

  if (avgRepsAll < minReps) {
    return {
      ...meta,
      status: 'consolidate',
      direction: 'hold',
      suggestedWeightKg: topWeight,
      suggestedReps: minReps,
      headline: isEn
        ? `Target today: ${weightText(topWeight)}${unitSuffix} × min. ${minReps} clean reps`
        : `Ziel heute: ${weightText(topWeight)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
      lastSummary,
      isPlateau,
      isLargeJump,
    };
  }

  const highestLastRep = Math.min(maxReps, Math.max(...validHistory.map((s) => s.reps)));
  const lowestLastRep = Math.min(...validHistory.map((s) => s.reps));
  const targetRep = Math.min(maxReps, lowestLastRep + 1);

  return {
    ...meta,
    status: 'build_reps',
    direction: 'hold',
    ...(fallbackFrom ? { reason: 'strategy_fallback' as const } : {}),
    suggestedWeightKg: topWeight,
    suggestedReps: Math.max(minReps, Math.min(highestLastRep, targetRep)),
    headline:
      topWeight === 0 && weightUnit === 'bodyweight_plus'
        ? isEn
          ? 'Target today: Bodyweight · aim for +1–2 reps'
          : 'Ziel heute: Körpergewicht · 1–2 Wdh. mehr anpeilen'
        : isEn
          ? `Target today: ${weightText(topWeight)}${unitSuffix} · aim for +1–2 reps`
          : `Ziel heute: ${weightText(topWeight)}${unitSuffix} · 1–2 Wdh. mehr anpeilen`,
    lastSummary,
    isPlateau,
    isLargeJump,
  };
}

export interface EvaluatedExerciseProgression {
  history: { entries: HistoryEntry[]; source: HistorySource };
  config: ProgressionConfig;
  progression: ProgressionResult;
}

/**
 * Single source of truth for workout creation, active workout coaching, swaps,
 * equipment-variant changes and today-missions analysis.
 */
export function evaluateExerciseProgression(params: {
  exercise: Exercise;
  logs: WorkoutLog[];
  slot: {
    slotId: string;
    targetSets: number;
    nominalTargetSets?: number;
    minReps: number;
    maxReps: number;
    progression?: ProgressionConfig;
  };
  planDefaults?: PlanProgressionDefaults;
  profileId?: string;
  planId?: string;
  templateId?: string;
  variantId?: string;
  sessionMode?: SessionMode;
  comebackMode?: boolean;
  deloadMode?: boolean;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  lang?: 'de' | 'en';
  displayUnit?: MassUnit;
}): EvaluatedExerciseProgression {
  const { exercise, logs, slot, planDefaults } = params;
  const ctx = loadContext(exercise);
  const variantId = params.variantId ?? ctx.variantId;
  const history = selectExerciseHistory(getHistoryForExercise(exercise.id, logs), {
    ...ctx,
    variantId,
    exerciseId: exercise.id,
    slotId: slot.slotId,
    minReps: slot.minReps,
    maxReps: slot.maxReps,
    profileId: params.profileId,
    planId: params.planId,
    templateId: params.templateId,
  });

  const config = resolveProgressionConfig(slot.progression, planDefaults);
  const progression = computeProgressionTarget({
    historyNewestFirst: history.entries,
    referenceOnly: history.source === 'legacy',
    comebackMode: params.comebackMode,
    deloadMode: params.deloadMode,
    sessionMode: params.sessionMode,
    progression: config,
    baseKg: equipmentBaseKg(exercise, params.displayUnit, params.female),
    bodyweightFactor: exercise.bodyweightFactor,
    targetSets: slot.nominalTargetSets ?? slot.targetSets,
    minReps: slot.minReps,
    maxReps: slot.maxReps,
    stepKg: exercise.stepKg,
    customWeightStep: hasCustomWeightStep(exercise),
    weightUnit: exercise.weightUnit,
    defaultStartKg: exercise.defaultStartKg,
    userBodyweightKg: params.userBodyweightKg,
    female: params.female,
    bodyForm: params.bodyForm,
    primaryMuscle: exercise.primaryMuscle,
    isTimeBased: exercise.isTimeBased,
    lang: params.lang,
    displayUnit: params.displayUnit,
  });

  return { history, config, progression };
}

/**
 * Biomechanically realistic warm-up calculator:
 * - Respects machine-specific minimum meaningful load (e.g. >= 50 kg on Leg Press for an 80 kg lifter!)
 * - Respects exact equipment stepKg (2 kg dumbbells, 5 kg leg press plates, 2.5 kg Technogym knob)
 * - Collapses to 0 or 1 warmup set when working weight is close to the machine's entry threshold
 * - Sex-scaled entry floors (female: ~62% upper / ~78% lower)
 */
export function calculateWarmupSets(
  workingWeightKg: number,
  stepKg: number,
  options?: {
    weightUnit?: WeightUnit;
    minWarmupKg?: number;
    displayUnit?: MassUnit;
    customWeightStep?: boolean;
    baseKg?: number;
    userBodyweightKg?: number;
    female?: boolean;
    bodyForm?: CalibrationProfile;
    primaryMuscle?: MuscleGroup;
  },
): WarmupSet[] {
  const weightUnit = options?.weightUnit ?? 'total';
  if (weightUnit === 'bodyweight_plus' || weightUnit === 'assisted') {
    return [];
  }

  const display = options?.displayUnit ?? 'kg';
  const base = options?.baseKg ?? 0;
  const safeStep = equipmentStep(workingWeightKg, weightUnit, stepKg, !!options?.customWeightStep, display);
  const round = (kg: number) => kg <= base ? base
    : base + roundWorkingWeight(kg - base, weightUnit, safeStep, options?.customWeightStep, display);
  const baseFloor = options?.minWarmupKg ?? (weightUnit === 'per_hand' ? 8 : 15);
  const sexFloor = round(
    baseFloor * sexFactor(options?.primaryMuscle, options?.female ?? false, options?.bodyForm),
  );
  const floorKg = Math.max(safeStep, sexFloor);

  // Do not show silly light warmup sets if working weight isn't clearly above the machine's entry floor
  if (workingWeightKg <= floorKg + safeStep) {
    return [];
  }

  const w1 = Math.max(
    floorKg,
    round(workingWeightKg * 0.55),
  );
  const w2 = round(workingWeightKg * 0.78);

  // If there isn't room for two distinct warmup steps (at least >1 step apart), prescribe 1 clean set
  if (
    workingWeightKg - w1 <= safeStep * 3 ||
    w2 - w1 <= safeStep ||
    w2 >= workingWeightKg - safeStep
  ) {
    return [{ label: 'Warm-up', weightKg: w1, reps: 8 }];
  }

  return [
    { label: 'Satz 1', weightKg: w1, reps: 8 },
    { label: 'Satz 2', weightKg: w2, reps: 4 },
  ];
}

/**
 * Reine Folgesatz-Gewichtslogik: Ausgangspunkt ist immer der gerade abgehakte
 * Satz (`completedSet.weightKg + deltaKg`), nicht das bisherige Gewicht des
 * jeweiligen Folgesatzes. Das neue Gewicht wird auf ALLE offenen Sätze nach
 * dem abgehakten angewandt (kein Abbruch nach dem ersten offenen Satz).
 */
export function applyFollowSetAdjustment<
  T extends SetDetails & {
    id: string;
    completed: boolean;
    manuallyEdited?: boolean;
    weightKg: number;
    reps?: number;
  },
>(params: {
  sets: T[];
  completedSetId: string;
  deltaKg: number;
  rir: 'too_easy' | 'limit';
  secondsStep?: number;
  allowIncrease?: (from: number, to: number) => boolean;
}): T[] {
  const { sets, completedSetId, deltaKg, rir } = params;
  const completedIdx = sets.findIndex((set) => set.id === completedSetId);
  if (completedIdx < 0) return sets;
  const completedSet = sets[completedIdx];
  if (!completedSet.completed || !isWorking(completedSet)) return sets;
  const nextWeight = Math.max(
    0,
    Math.round((completedSet.weightKg + deltaKg) * 1e6) / 1e6,
  );
  return sets.map((set, idx) => {
    if (set.id === completedSetId) return typeof set.rir === 'string'
      ? { ...set, rir, feedback: rir } : { ...set, feedback: rir };
    if (idx > completedIdx && !set.completed && !set.manuallyEdited && isWorking(set) && set.setType !== 'drop') {
      if (params.secondsStep) {
        return { ...set, reps: Math.min(999, (set.reps ?? 0) + params.secondsStep) };
      }
      if (params.allowIncrease && (!params.allowIncrease(completedSet.weightKg, nextWeight)
        || !params.allowIncrease(set.weightKg, nextWeight))) {
        return { ...set, reps: Math.min(999, (set.reps ?? 0) + 1) };
      }
      return { ...set, weightKg: nextWeight };
    }
    return set;
  });
}

const CHEST_PRESS_MACHINE_IDS = new Set([
  'incline_chest_press',
  'horizontal_chest_press',
  'decline_chest_press_machine',
  'barbell_bench_press',
  'barbell_incline_bench',
  'decline_bench_press',
  'smith_bench_press',
  'smith_incline_press',
]);
const CHEST_PRESS_DUMBBELL_IDS = new Set(['db_incline_press', 'flat_db_press']);

const SHOULDER_PRESS_MACHINE_IDS = new Set([
  'shoulder_press_machine',
  'barbell_ohp',
  'smith_shoulder_press',
]);
const SHOULDER_PRESS_DUMBBELL_IDS = new Set([
  'seated_db_shoulder_press',
  'arnold_press',
]);

const LEG_PRESS_IDS = new Set(['leg_press_mid', 'leg_press_high']);
const SQUAT_IDS = new Set([
  'barbell_back_squat',
  'barbell_front_squat',
  'smith_squat',
  'hack_squat',
  'pendulum_squat',
]);
const SINGLE_LEG_PRESS_IDS = new Set(['single_leg_press']);
const BULGARIAN_IDS = new Set(['bulgarian_split_squat', 'db_lunges', 'db_reverse_lunges']);

function estimateSquatToSingleLeg(
  squatWeightKg: number,
  toExercise: Exercise,
  userBodyweightKg: number,
): number {
  // Konservativ: Zusatzlast pro Bein = 30 % der Kniebeuge minus 15 % Körpergewicht.
  const totalAdded = Math.max(
    0,
    0.3 * squatWeightKg - 0.15 * userBodyweightKg,
  );
  // Ausfallschritte/KH-Varianten loggen pro Hand -> Zusatzlast halbieren.
  return toExercise.weightUnit === 'per_hand' ? totalAdded / 2 : totalAdded;
}

function estimateSingleLegToSquat(
  singleLegWeightKg: number,
  fromExercise: Exercise,
  userBodyweightKg: number,
): number {
  const totalAdded =
    fromExercise.weightUnit === 'per_hand'
      ? singleLegWeightKg * 2
      : singleLegWeightKg;
  return Math.max(0, (totalAdded + 0.15 * userBodyweightKg) / 0.3);
}

/**
 * Reine biomechanische Gewichtsumrechnung für den "Besetzt"-Tausch, wenn die
 * Ersatzübung noch keine eigene Historie hat. Liefert 0, wenn keine sinnvolle
 * Zuordnung existiert (dann greift weiter der normale Tag-1-Startwert).
 */
export function estimateSwapWeightKg(params: {
  fromExercise: Exercise;
  toExercise: Exercise;
  displayUnit?: MassUnit;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  currentWeightKg: number;
  userBodyweightKg?: number;
}): number {
  const {
    fromExercise,
    toExercise,
    currentWeightKg,
    userBodyweightKg = 80,
  } = params;

  const step = toExercise.stepKg > 0 ? toExercise.stepKg : 2.5;
  const empty = equipmentBaseKg(toExercise, params.displayUnit, params.female);
  const round = (kg: number) => kg <= empty ? empty : empty + roundWorkingWeight(
    kg - empty, toExercise.weightUnit, step, hasCustomWeightStep(toExercise), params.displayUnit,
  );
  const fallback = () => {
    if (toExercise.isTimeBased || toExercise.weightUnit === 'bodyweight_plus') return 0;
    const base = calibrateStartWeight({ ...toExercise, stepKg: step, userBodyweightKg,
      customWeightStep: hasCustomWeightStep(toExercise), displayUnit: params.displayUnit,
      female: params.female, bodyForm: params.bodyForm });
    if (toExercise.weightUnit === 'assisted') return base || round(userBodyweightKg * 0.6);
    return round(base > 0 ? base * 0.85 : step);
  };
  if (!(currentWeightKg > 0) || fromExercise.id === toExercise.id) return fallback();

  const from = fromExercise.id;
  const to = toExercise.id;

  let raw: number | null = null;

  if (CHEST_PRESS_MACHINE_IDS.has(from) && CHEST_PRESS_DUMBBELL_IDS.has(to)) {
    raw = currentWeightKg * 0.4; // Maschine/LH -> KH pro Hand
  } else if (
    CHEST_PRESS_DUMBBELL_IDS.has(from) &&
    CHEST_PRESS_MACHINE_IDS.has(to)
  ) {
    raw = currentWeightKg * 2.1; // KH pro Hand -> Maschine/LH
  } else if (
    SHOULDER_PRESS_MACHINE_IDS.has(from) &&
    SHOULDER_PRESS_DUMBBELL_IDS.has(to)
  ) {
    raw = currentWeightKg * 0.41; // Maschine/LH-Schulter -> KH pro Hand
  } else if (
    SHOULDER_PRESS_DUMBBELL_IDS.has(from) &&
    SHOULDER_PRESS_MACHINE_IDS.has(to)
  ) {
    raw = currentWeightKg / 0.41; // KH-Schulter pro Hand -> Maschine/LH
  } else if (LEG_PRESS_IDS.has(from) && SQUAT_IDS.has(to)) {
    raw = currentWeightKg * 0.42; // Beinpresse -> Back/Hack Squat
  } else if (SQUAT_IDS.has(from) && LEG_PRESS_IDS.has(to)) {
    raw = currentWeightKg / 0.42; // Squat -> Beinpresse
  } else if (LEG_PRESS_IDS.has(from) && SINGLE_LEG_PRESS_IDS.has(to)) {
    raw = currentWeightKg * 0.5; // Beinpresse -> einbeinige Beinpresse
  } else if (SINGLE_LEG_PRESS_IDS.has(from) && LEG_PRESS_IDS.has(to)) {
    raw = currentWeightKg / 0.5; // einbeinige Beinpresse -> Beinpresse
  } else if (SQUAT_IDS.has(from) && BULGARIAN_IDS.has(to)) {
    raw = estimateSquatToSingleLeg(
      currentWeightKg,
      toExercise,
      userBodyweightKg,
    );
  } else if (BULGARIAN_IDS.has(from) && SQUAT_IDS.has(to)) {
    raw = estimateSingleLegToSquat(
      currentWeightKg,
      fromExercise,
      userBodyweightKg,
    );
  }

  if (raw === null || raw <= 0) return fallback();

  // Erstwechsel: 10 % Sicherheitsabschlag, dann auf Ziel-stepKg runden.
  return round(raw * 0.9) || fallback();
}