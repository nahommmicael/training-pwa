
import type { Exercise, LoggedExerciseEntry, MuscleGroup, WeightUnit } from '../types/training';

export type ProgressionStatus =
  | 'first_time'
  | 'increase_weight'
  | 'micro_reps'
  | 'consolidate'
  | 'build_reps';

export interface ProgressionResult {
  status: ProgressionStatus;
  suggestedWeightKg: number;
  suggestedReps: number;
  badgeText?: string;
  headline: string;
  lastSummary?: string;
  isPlateau: boolean;
  isLargeJump: boolean;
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

export function formatWeight(kg: number): string {
  const rounded = Math.round(kg * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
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

  if (defaultStartKg === undefined || !Number.isFinite(defaultStartKg) || defaultStartKg <= 0) {
    return 0;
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
    const assistance =
      profile === 'female'
        ? roundToStep(defaultStartKg * 1.25, stepKg)
        : profile === 'neutral'
          ? roundToStep(defaultStartKg * 1.125, stepKg)
          : roundToStep(defaultStartKg * (safeBw / 80), stepKg);
    return Math.max(stepKg, Number.isFinite(assistance) ? assistance : stepKg);
  }

  // Gentle bodyweight scaling anchored at 80 kg = 1.0x, plus profile-calibrated baseline.
  const bwFactor = 0.5 + 0.5 * (safeBw / 80);
  const factor = bwFactor * sexFactor(primaryMuscle, female, profile);
  const scaled = roundToStep(defaultStartKg * factor, stepKg);
  return Math.max(stepKg, Number.isFinite(scaled) ? scaled : stepKg);
}

export function detectPlateau(
  history: LoggedExerciseEntry[],
  weightUnit: WeightUnit = 'total',
  userBodyweightKg = 80,
): boolean {
  // Ignore low-sleep / comeback sessions (deliberately altered load) for plateau scoring.
  const comparable = history.filter((e) => !e.lowSleepMode && !e.comebackMode);
  if (comparable.length < 3) return false;
  const [s0, s1, s2] = comparable;

  const score = (entry: LoggedExerciseEntry) => {
    const e1rm =
      entry.bestE1Rm ||
      Math.max(
        0,
        ...entry.sets.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, { weightUnit, userBodyweightKg }),
        ),
      );
    const totalReps = entry.sets.reduce((sum, s) => sum + s.reps, 0);
    // For assisted machines, lower weightKg = harder!
    const bestLoad =
      weightUnit === 'assisted'
        ? -Math.min(...entry.sets.map((s) => s.weightKg))
        : Math.max(0, ...entry.sets.map((s) => s.weightKg));
    return { e1rm, totalReps, bestLoad };
  };

  const a = score(s0);
  const b = score(s1);
  const c = score(s2);

  // A fresh weight increase is progress, never a plateau.
  const freshWeightIncrease =
    weightUnit === 'assisted'
      ? a.bestLoad > b.bestLoad // higher inverted load = less assistance = progress
      : a.bestLoad > b.bestLoad;

  const improvedVsPrev1 =
    a.e1rm > b.e1rm || (a.bestLoad >= b.bestLoad && a.totalReps > b.totalReps);
  const improvedVsPrev2 =
    a.e1rm > c.e1rm || (a.bestLoad >= c.bestLoad && a.totalReps > c.totalReps);
  const prev1ImprovedVsPrev2 =
    b.e1rm > c.e1rm || (b.bestLoad >= c.bestLoad && b.totalReps > c.totalReps);

  if (freshWeightIncrease) return false;

  return !improvedVsPrev1 && !improvedVsPrev2 && !prev1ImprovedVsPrev2;
}

export function computeProgressionTarget(params: {
  historyNewestFirst: LoggedExerciseEntry[];
  targetSets: number;
  minReps: number;
  maxReps: number;
  stepKg: number;
  weightUnit: WeightUnit;
  defaultStartKg?: number;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  primaryMuscle?: MuscleGroup;
  isTimeBased?: boolean;
  lang?: 'de' | 'en';
}): ProgressionResult {
  const {
    historyNewestFirst,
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
  } = params;
  const isEn = lang === 'en';
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const refBw = getReferenceBodyweightKg(profile);
  const safeBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : refBw;
  const repWord = isTimeBased ? (isEn ? 'sec' : 'Sek.') : isEn ? 'reps' : 'Wdh.';

  const unitSuffix =
    weightUnit === 'per_hand'
      ? isEn
        ? ' kg/hand'
        : ' kg/Hand'
      : weightUnit === 'assisted'
        ? isEn
          ? ' kg assist'
          : ' kg Hilfe'
        : ' kg';

  const validHistory =
    historyNewestFirst.length > 0
      ? historyNewestFirst[0].sets.filter((s) => s.reps > 0)
      : [];

  // COLD START (Day 1)
  if (historyNewestFirst.length === 0 || validHistory.length === 0) {
    const startKg = calibrateStartWeight({
      defaultStartKg,
      stepKg,
      weightUnit,
      userBodyweightKg: safeBw,
      female,
      bodyForm: profile,
      primaryMuscle,
    });
    const initialReps =
      bodyForm !== undefined
        ? calibrateInitialReps(minReps, maxReps, profile, isTimeBased)
        : minReps;

    if (weightUnit === 'bodyweight_plus') {
      if (startKg > 0) {
        return {
          status: 'first_time',
          suggestedWeightKg: startKg,
          suggestedReps: initialReps,
          badgeText: isEn ? 'Start weight' : 'Startwert',
          headline: isEn
            ? `Start at +${formatWeight(startKg)} kg added (or bodyweight) × ${minReps}–${maxReps}`
            : `Startwert: +${formatWeight(startKg)} kg Zusatz (oder frei) × ${minReps}–${maxReps}`,
          isPlateau: false,
          isLargeJump: false,
        };
      }
      return {
        status: 'first_time',
        suggestedWeightKg: 0,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Bodyweight' : 'Körpergewicht',
        headline: isEn
          ? `Bodyweight × ${minReps}–${maxReps} ${repWord}`
          : `Körpergewicht (${formatWeight(safeBw)} kg) × ${minReps}–${maxReps} ${repWord}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (weightUnit === 'assisted' && startKg > 0) {
      const eff = Math.max(5, Math.round(safeBw - startKg));
      return {
        status: 'first_time',
        suggestedWeightKg: startKg,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Start weight' : 'Startwert',
        headline: isEn
          ? `Start at ${formatWeight(startKg)} kg assist (≈ ${eff} kg load) × ${minReps}–${maxReps}`
          : `Startwert: ${formatWeight(startKg)} kg Hilfe (≈ ${eff} kg Last) × ${minReps}–${maxReps}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (startKg > 0) {
      return {
        status: 'first_time',
        suggestedWeightKg: startKg,
        suggestedReps: initialReps,
        badgeText: isEn ? 'Start weight' : 'Startwert',
        headline: isEn
          ? `Start at ${formatWeight(startKg)}${unitSuffix} × ${minReps}–${maxReps}`
          : `Startwert: ${formatWeight(startKg)}${unitSuffix} × ${minReps}–${maxReps}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    return {
      status: 'first_time',
      suggestedWeightKg: 0,
      suggestedReps: minReps,
      headline: isEn
        ? `Pick a starting weight for ${minReps}–${maxReps} ${repWord} (1–2 reps in reserve)`
        : `Startgewicht wählen (${minReps}–${maxReps} ${repWord} mit 1–2 Wdh. Reserve)`,
      isPlateau: false,
      isLargeJump: false,
    };
  }

  const isPlateau = isTimeBased
    ? false
    : detectPlateau(historyNewestFirst, weightUnit, safeBw);

  if (isTimeBased && weightUnit === 'bodyweight_plus') {
    const topWeight = Math.max(...validHistory.map((s) => s.weightKg));
    const lowestSec = Math.min(...validHistory.map((s) => s.reps));
    const nextSec = Math.min(Math.max(maxReps, lowestSec + 5), lowestSec + 5);
    const lastSummary = `${validHistory
      .map((s) =>
        s.weightKg > 0
          ? `${formatWeight(s.weightKg)}×${s.reps}s`
          : `${s.reps} ${repWord}`,
      )
      .join(' · ')}`;
    return {
      status: 'build_reps',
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

  // INVERTED COUNTERWEIGHT PROGRESSION (Assisted Pull-Ups / Assisted Dips)
  if (weightUnit === 'assisted') {
    const bestAssistance = Math.min(...validHistory.map((s) => s.weightKg));
    const setsAtBest = validHistory.filter((s) => s.weightKg === bestAssistance);
    const lastSummary =
      bestAssistance === 0
        ? isEn
          ? `Last time: Free bodyweight (${formatWeight(safeBw)} kg) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
          : `Letztes Mal: Freies Körpergewicht (${formatWeight(safeBw)} kg) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
        : `${formatWeight(bestAssistance)}${unitSuffix} · ${validHistory
            .map((s) => s.reps)
            .join(' / ')}`;

    const hasEnoughSets = setsAtBest.length >= targetSets;
    const relevantSets = setsAtBest.slice(0, targetSets);
    const allHitMax =
      hasEnoughSets && relevantSets.every((s) => s.reps >= maxReps);

    if (allHitMax) {
      if (bestAssistance <= 0) {
        return {
          status: 'build_reps',
          suggestedWeightKg: 0,
          suggestedReps: maxReps,
          badgeText: isEn ? 'Free!' : 'Frei!',
          headline: isEn
            ? '0 kg assist mastered · build free reps'
            : '0 kg Hilfe geschafft · freie Wdh. ausbauen',
          lastSummary,
          isPlateau: false,
          isLargeJump: false,
        };
      }

      const nextAssistance = Math.max(
        0,
        roundToStep(bestAssistance - stepKg, stepKg),
      );
      const nextEffLoad = Math.max(
        5,
        Math.round(safeBw - nextAssistance),
      );
      return {
        status: 'increase_weight',
        suggestedWeightKg: nextAssistance,
        suggestedReps: minReps,
        badgeText: `${isEn ? '-' : '-'}${formatWeight(stepKg)}${unitSuffix}`,
        headline:
          nextAssistance === 0
            ? isEn
              ? `Target today: 0 kg assist (Free bodyweight!) × ${minReps}–${maxReps}`
              : `Ziel heute: 0 kg Hilfe (Freies Körpergewicht!) × ${minReps}–${maxReps}`
            : isEn
              ? `Target today: ${formatWeight(nextAssistance)} kg assist (≈ ${nextEffLoad} kg load) × ${minReps}–${maxReps}`
              : `Ziel heute: ${formatWeight(nextAssistance)} kg Hilfe (≈ ${nextEffLoad} kg Last) × ${minReps}–${maxReps}`,
        lastSummary,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    const lowestRep = Math.min(...relevantSets.map((s) => s.reps));
    return {
      status: 'build_reps',
      suggestedWeightKg: bestAssistance,
      suggestedReps: Math.max(minReps, Math.min(maxReps, lowestRep + 1)),
      headline: isEn
        ? `Target today: ${formatWeight(bestAssistance)} kg assist · aim for +1–2 reps`
        : `Ziel heute: ${formatWeight(bestAssistance)} kg Hilfe · 1–2 Wdh. mehr anpeilen`,
      lastSummary,
      isPlateau,
      isLargeJump: false,
    };
  }

  // STANDARD & BODYWEIGHT_PLUS — Dynamic Double Progression
  const topWeight = Math.max(...validHistory.map((s) => s.weightKg));
  const lastSummary = `${validHistory
    .map((s) => `${formatWeight(s.weightKg)}×${s.reps}`)
    .join(' · ')}`;

  const isLargeJump = topWeight > 0 && stepKg / topWeight > 0.15;
  const unlockThreshold = isLargeJump ? maxReps + 2 : maxReps;

  const topSet = validHistory[0];
  const otherSets = validHistory.slice(1);
  const hasLimit = validHistory.some((s) => s.rir === 'limit');
  const topHitUnlock = topSet.reps >= unlockThreshold;
  const othersStayInRange = otherSets.every((s) => s.reps >= minReps);

  const nextWeight = roundToStep(topWeight + stepKg, stepKg);

  // 1) A limit set -> consolidate, never increase.
  if (hasLimit) {
    return {
      status: 'consolidate',
      suggestedWeightKg: topWeight,
      suggestedReps: minReps,
      headline: isEn
        ? `Lock in weight: ${formatWeight(topWeight)}${unitSuffix} × at least ${minReps} clean reps`
        : `Gewicht bestätigen: ${formatWeight(topWeight)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
      lastSummary,
      isPlateau,
      isLargeJump,
    };
  }

  // 2) Top set unlocks AND all remaining work sets stay in range -> increase.
  if (topHitUnlock && othersStayInRange) {
    return {
      status: 'increase_weight',
      suggestedWeightKg: nextWeight,
      suggestedReps: minReps,
      badgeText: `+${formatWeight(stepKg)} kg`,
      headline: isEn
        ? `Target today: ${formatWeight(nextWeight)}${unitSuffix} × ${minReps}–${maxReps}`
        : `Ziel heute: ${formatWeight(nextWeight)}${unitSuffix} × ${minReps}–${maxReps}`,
      lastSummary,
      isPlateau: false,
      isLargeJump,
    };
  }

  // 3) Large jump guard: top set hit max but not the extra unlock reps.
  if (isLargeJump && topSet.reps >= maxReps) {
    return {
      status: 'micro_reps',
      suggestedWeightKg: topWeight,
      suggestedReps: maxReps + 1,
      badgeText: isEn ? 'Jump guard' : 'Sprung-Schutz',
      headline: isEn
        ? `Hit ${maxReps + 1}–${maxReps + 2} reps first before +${formatWeight(stepKg)} kg`
        : `Erst ${maxReps + 1}–${maxReps + 2} Wdh. sichern vor +${formatWeight(stepKg)} kg`,
      lastSummary,
      isPlateau,
      isLargeJump,
    };
  }

  const avgReps =
    validHistory.reduce((acc, s) => acc + s.reps, 0) /
    Math.max(1, validHistory.length);

  if (avgReps < minReps) {
    return {
      status: 'consolidate',
      suggestedWeightKg: topWeight,
      suggestedReps: minReps,
      headline: isEn
        ? `Target today: ${formatWeight(topWeight)}${unitSuffix} × min. ${minReps} clean reps`
        : `Ziel heute: ${formatWeight(topWeight)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
      lastSummary,
      isPlateau,
      isLargeJump,
    };
  }

  const highestLastRep = Math.min(
    maxReps,
    Math.max(...validHistory.map((s) => s.reps)),
  );
  const lowestLastRep = Math.min(...validHistory.map((s) => s.reps));
  const targetRep = Math.min(maxReps, lowestLastRep + 1);

  return {
    status: 'build_reps',
    suggestedWeightKg: topWeight,
    suggestedReps: Math.max(minReps, Math.min(highestLastRep, targetRep)),
    headline:
      topWeight === 0 && weightUnit === 'bodyweight_plus'
        ? isEn
          ? 'Target today: Bodyweight · aim for +1–2 reps'
          : 'Ziel heute: Körpergewicht · 1–2 Wdh. mehr anpeilen'
        : isEn
          ? `Target today: ${formatWeight(topWeight)}${unitSuffix} · aim for +1–2 reps`
          : `Ziel heute: ${formatWeight(topWeight)}${unitSuffix} · 1–2 Wdh. mehr anpeilen`,
    lastSummary,
    isPlateau,
    isLargeJump,
  };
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

  const safeStep = stepKg > 0 ? stepKg : 2.5;
  const baseFloor = options?.minWarmupKg ?? (weightUnit === 'per_hand' ? 8 : 15);
  const sexFloor = roundToStep(
    baseFloor * sexFactor(options?.primaryMuscle, options?.female ?? false, options?.bodyForm),
    safeStep,
  );
  const floorKg = Math.max(safeStep, sexFloor);

  // Do not show silly light warmup sets if working weight isn't clearly above the machine's entry floor
  if (workingWeightKg <= floorKg + safeStep) {
    return [];
  }

  const w1 = Math.max(
    floorKg,
    roundToStep(workingWeightKg * 0.55, safeStep),
  );
  const w2 = roundToStep(workingWeightKg * 0.78, safeStep);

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
  T extends {
    id: string;
    completed: boolean;
    weightKg: number;
    rir: 'too_easy' | 'optimal' | 'limit';
  },
>(params: {
  sets: T[];
  completedSetId: string;
  deltaKg: number;
  rir: 'too_easy' | 'limit';
}): T[] {
  const { sets, completedSetId, deltaKg, rir } = params;
  const completedIdx = sets.findIndex((set) => set.id === completedSetId);
  if (completedIdx < 0) return sets;
  const completedSet = sets[completedIdx];
  const nextWeight = Math.max(
    0,
    Math.round((completedSet.weightKg + deltaKg) * 100) / 100,
  );
  return sets.map((set, idx) => {
    if (set.id === completedSetId) return { ...set, rir };
    if (idx > completedIdx && !set.completed) {
      return { ...set, weightKg: nextWeight };
    }
    return set;
  });
}

const CHEST_PRESS_MACHINE_IDS = new Set([
  'incline_chest_press',
  'horizontal_chest_press',
  'barbell_bench_press',
  'barbell_incline_bench',
]);
const CHEST_PRESS_DUMBBELL_IDS = new Set(['db_incline_press', 'flat_db_press']);

const SHOULDER_PRESS_MACHINE_IDS = new Set([
  'shoulder_press_machine',
  'barbell_ohp',
]);
const SHOULDER_PRESS_DUMBBELL_IDS = new Set([
  'seated_db_shoulder_press',
  'arnold_press',
]);

const LEG_PRESS_IDS = new Set(['leg_press_mid', 'leg_press_high']);
const SQUAT_IDS = new Set(['barbell_back_squat', 'smith_squat', 'hack_squat']);
const SINGLE_LEG_PRESS_IDS = new Set(['single_leg_press']);
const BULGARIAN_IDS = new Set(['bulgarian_split_squat', 'db_lunges']);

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
  currentWeightKg: number;
  userBodyweightKg?: number;
}): number {
  const {
    fromExercise,
    toExercise,
    currentWeightKg,
    userBodyweightKg = 80,
  } = params;

  if (currentWeightKg <= 0 || fromExercise.id === toExercise.id) return 0;

  const from = fromExercise.id;
  const to = toExercise.id;
  const step = toExercise.stepKg > 0 ? toExercise.stepKg : 2.5;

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

  if (raw === null || raw <= 0) return 0;

  // Erstwechsel: 10 % Sicherheitsabschlag, dann auf Ziel-stepKg runden.
  return Math.max(0, roundToStep(raw * 0.9, step));
}