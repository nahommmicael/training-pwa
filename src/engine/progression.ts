import { feedbackOf, workingEntry, isWorking } from './setDetails';
import type { SetDetails } from '../types/training';
import { SEED_EXERCISES } from '../db/seedPlanV2';
import { displayStepKg, toDisplayWeight, toCanonicalWeight, formatDisplayWeight, type MassUnit } from './weightUnits';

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
  if (display === 'kg') return Math.max(0, custom && unit === 'per_hand'
    ? kg + direction * step : roundToStep(kg + direction * step, step));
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

export function withSessionMode(entry: LoggedExerciseEntry, log: Pick<LoggedExerciseEntry, 'sessionMode' | 'lowSleepMode' | 'comebackMode'>) {
  return { ...entry, sessionMode: entry.sessionMode ?? log.sessionMode,
    lowSleepMode: !!(entry.lowSleepMode || log.lowSleepMode), comebackMode: !!(entry.comebackMode || log.comebackMode) };
}

export function isRegularStrengthSession(entry: Pick<LoggedExerciseEntry, 'sessionMode' | 'lowSleepMode' | 'comebackMode'>) {
  return !entry.lowSleepMode && !entry.comebackMode && entry.sessionMode !== 'low_sleep' && entry.sessionMode !== 'express';
}

export function plateauRun(history: LoggedExerciseEntry[], weightUnit: WeightUnit = 'total', userBodyweightKg = 80) {
  const comparable = history.map(workingEntry).filter(e => e.sets.some(set => set.reps > 0) && isRegularStrengthSession(e));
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

  let count = 0;
  let newer: ReturnType<typeof score> | undefined;
  for (const entry of comparable) {
    const older = score(entry);
    if (newer && (newer.bestLoad > older.bestLoad || newer.e1rm > older.e1rm ||
      (newer.bestLoad === older.bestLoad && newer.totalReps > older.totalReps))) break;
    count++;
    newer = older;
  }
  return count;
}

export const PLATEAU_SESSIONS = 3;

export function detectPlateau(history: LoggedExerciseEntry[], weightUnit: WeightUnit = 'total', userBodyweightKg = 80) {
  return plateauRun(history, weightUnit, userBodyweightKg) >= PLATEAU_SESSIONS;
}

export function computeProgressionTarget(params: {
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
  const sessions = history.map(workingEntry).filter(e => e.sets.some(set => set.reps > 0));
  const regular = sessions.filter(entry => !entry.lowSleepMode && entry.sessionMode !== 'low_sleep');
  const historyNewestFirst = regular.length ? regular : sessions;
  const weightText = (kg: number) => formatWeight(kg, displayUnit, lang);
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
        ? ` ${displayUnit}/hand`
        : ` ${displayUnit}/Hand`
      : weightUnit === 'assisted'
        ? isEn
          ? ` ${displayUnit} assist`
          : ` ${displayUnit} Hilfe`
        : ` ${displayUnit}`;

  const validHistory =
    historyNewestFirst.length > 0
      ? historyNewestFirst[0].sets.filter((s) => s.reps > 0)
      : [];

  // COLD START (Day 1)
  if (historyNewestFirst.length === 0 || validHistory.length === 0) {
    const startKg = calibrateStartWeight({
      defaultStartKg,
      customWeightStep: params.customWeightStep,
      displayUnit,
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
            ? `Start at +${weightText(startKg)} ${displayUnit} added (or bodyweight) × ${minReps}–${maxReps}`
            : `Startwert: +${weightText(startKg)} ${displayUnit} Zusatz (oder frei) × ${minReps}–${maxReps}`,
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
          : `Körpergewicht (${weightText(safeBw)} ${displayUnit}) × ${minReps}–${maxReps} ${repWord}`,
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
          ? `Start at ${weightText(startKg)} ${displayUnit} assist (≈ ${weightText(eff)} ${displayUnit} load) × ${minReps}–${maxReps}`
          : `Startwert: ${weightText(startKg)} ${displayUnit} Hilfe (≈ ${weightText(eff)} ${displayUnit} Last) × ${minReps}–${maxReps}`,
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
          ? `Start at ${weightText(startKg)}${unitSuffix} × ${minReps}–${maxReps}`
          : `Startwert: ${weightText(startKg)}${unitSuffix} × ${minReps}–${maxReps}`,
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

  const latest = historyNewestFirst[0];
  const reduced = latest.lowSleepMode || latest.sessionMode === 'low_sleep' || (latest.sessionMode === 'express' && targetSets >= 3);
  const requiredSets = latest.plannedWorkSets ?? (reduced ? Math.max(1, targetSets - 1) : targetSets);

  if (isTimeBased && weightUnit === 'bodyweight_plus') {
    const topWeight = Math.max(...validHistory.map((s) => s.weightKg));
    const lowestSec = Math.min(...validHistory.map((s) => s.reps));
    const nextSec = Math.min(Math.max(maxReps, lowestSec + 5), lowestSec + 5);
    const lastSummary = `${validHistory
      .map((s) =>
        s.weightKg > 0
          ? `${weightText(s.weightKg)}×${s.reps}s`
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
          ? `Last time: Free bodyweight (${weightText(safeBw)} ${displayUnit}) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
          : `Letztes Mal: Freies Körpergewicht (${weightText(safeBw)} ${displayUnit}) · ${validHistory
              .map((s) => s.reps)
              .join(' / ')}`
        : `${weightText(bestAssistance)}${unitSuffix} · ${validHistory
            .map((s) => s.reps)
            .join(' / ')}`;

    const hasEnoughSets = setsAtBest.length >= requiredSets;
    const relevantSets = setsAtBest.slice(0, requiredSets);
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
          isPlateau,
          isLargeJump: false,
        };
      }

      const nextAssistance = Math.max(
        0,
        nextWorkingWeight(bestAssistance, -1, weightUnit, stepKg, true, displayUnit),
      );
      const nextEffLoad = Math.max(
        5,
        Math.round(safeBw - nextAssistance),
      );
      return {
        status: 'increase_weight',
        suggestedWeightKg: nextAssistance,
        suggestedReps: minReps,
        badgeText: `${isEn ? '-' : '-'}${weightText(bestAssistance - nextAssistance)}${unitSuffix}`,
        headline:
          nextAssistance === 0
            ? isEn
              ? `Target today: 0 kg assist (Free bodyweight!) × ${minReps}–${maxReps}`
              : `Ziel heute: 0 kg Hilfe (Freies Körpergewicht!) × ${minReps}–${maxReps}`
            : isEn
              ? `Target today: ${weightText(nextAssistance)} ${displayUnit} assist (≈ ${weightText(nextEffLoad)} ${displayUnit} load) × ${minReps}–${maxReps}`
              : `Ziel heute: ${weightText(nextAssistance)} ${displayUnit} Hilfe (≈ ${weightText(nextEffLoad)} ${displayUnit} Last) × ${minReps}–${maxReps}`,
        lastSummary,
        isPlateau,
        isLargeJump: false,
      };
    }

    const lowestRep = Math.min(...relevantSets.map((s) => s.reps));
    return {
      status: 'build_reps',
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

  // STANDARD & BODYWEIGHT_PLUS — Dynamic Double Progression
  const topWeight = Math.max(...validHistory.map((s) => s.weightKg));
  const lastSummary = `${validHistory
    .map((s) => `${weightText(s.weightKg)}×${s.reps}`)
    .join(' · ')}`;

  const nextWeight = nextWorkingWeight(topWeight, 1, weightUnit, stepKg, !!params.customWeightStep, displayUnit);
  const increment = nextWeight - topWeight;
  const isLargeJump = topWeight > 0 && increment / topWeight > 0.15;
  const unlockThreshold = isLargeJump ? maxReps + 2 : maxReps;

  const topSet = validHistory[0];
  const otherSets = validHistory.slice(1);
  const hasLimit = validHistory.some((s) => feedbackOf(s) === 'limit');
  const topHitUnlock = topSet.reps >= unlockThreshold;
  const othersStayInRange = otherSets.every((s) => s.reps >= minReps);

  // 1) A limit set -> consolidate, never increase.
  if (hasLimit || validHistory.length < requiredSets) {
    return {
      status: 'consolidate',
      suggestedWeightKg: topWeight,
      suggestedReps: minReps,
      headline: isEn
        ? `Lock in weight: ${weightText(topWeight)}${unitSuffix} × at least ${minReps} clean reps`
        : `Gewicht bestätigen: ${weightText(topWeight)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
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
      badgeText: `+${weightText(increment)} ${displayUnit}`,
      headline: isEn
        ? `Target today: ${weightText(nextWeight)}${unitSuffix} × ${minReps}–${maxReps}`
        : `Ziel heute: ${weightText(nextWeight)}${unitSuffix} × ${minReps}–${maxReps}`,
      lastSummary,
      isPlateau,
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
        ? `Hit ${maxReps + 1}–${maxReps + 2} reps first before +${weightText(increment)} ${displayUnit}`
        : `Erst ${maxReps + 1}–${maxReps + 2} Wdh. sichern vor +${weightText(increment)} ${displayUnit}`,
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
        ? `Target today: ${weightText(topWeight)}${unitSuffix} × min. ${minReps} clean reps`
        : `Ziel heute: ${weightText(topWeight)}${unitSuffix} × mind. ${minReps} saubere Wdh.`,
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
          ? `Target today: ${weightText(topWeight)}${unitSuffix} · aim for +1–2 reps`
          : `Ziel heute: ${weightText(topWeight)}${unitSuffix} · 1–2 Wdh. mehr anpeilen`,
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
  T extends SetDetails & {
    id: string;
    completed: boolean;
    weightKg: number;
    reps?: number;
  },
>(params: {
  sets: T[];
  completedSetId: string;
  deltaKg: number;
  rir: 'too_easy' | 'limit';
  allowIncrease?: (from: number, to: number) => boolean;
}): T[] {
  const { sets, completedSetId, deltaKg, rir } = params;
  const completedIdx = sets.findIndex((set) => set.id === completedSetId);
  if (completedIdx < 0) return sets;
  const completedSet = sets[completedIdx];
  const nextWeight = Math.max(
    0,
    Math.round((completedSet.weightKg + deltaKg) * 1e6) / 1e6,
  );
  return sets.map((set, idx) => {
    if (set.id === completedSetId) return typeof set.rir === 'string'
      ? { ...set, rir, feedback: rir } : { ...set, feedback: rir };
    if (idx > completedIdx && !set.completed && isWorking(set) && set.setType !== 'drop') {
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

  const fallback = () => {
    if (toExercise.isTimeBased || toExercise.weightUnit === 'bodyweight_plus') return 0;
    const step = toExercise.stepKg > 0 ? toExercise.stepKg : 2.5;
    const base = calibrateStartWeight({ ...toExercise, stepKg: step, userBodyweightKg,
      female: params.female, bodyForm: params.bodyForm });
    if (toExercise.weightUnit === 'assisted') return base || roundToStep(userBodyweightKg * 0.6, step);
    return Math.max(step, roundToStep(base * 0.85, step));
  };
  if (!(currentWeightKg > 0) || fromExercise.id === toExercise.id) return fallback();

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

  if (raw === null || raw <= 0) return fallback();

  // Erstwechsel: 10 % Sicherheitsabschlag, dann auf Ziel-stepKg runden.
  return roundToStep(raw * 0.9, step) || fallback();
}