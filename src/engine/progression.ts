import type { LoggedExerciseEntry, WeightUnit } from '../types/training';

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
  },
): number {
  if (reps <= 0) return 0;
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
  return Math.round(effectiveWeight * (1 + reps / 30) * 10) / 10;
}

export function calibrateStartWeight(params: {
  defaultStartKg?: number;
  stepKg: number;
  weightUnit: WeightUnit;
  userBodyweightKg?: number;
}): number {
  const {
    defaultStartKg,
    stepKg,
    weightUnit,
    userBodyweightKg = 80,
  } = params;

  if (defaultStartKg === undefined || defaultStartKg <= 0) {
    return 0;
  }

  const safeBw = userBodyweightKg > 35 ? userBodyweightKg : 80;
  if (weightUnit === 'assisted') {
    return Math.max(stepKg, roundToStep(defaultStartKg * (safeBw / 80), stepKg));
  }

  // Gentle bodyweight scaling anchored at 80 kg = 1.0x
  const factor = 0.5 + 0.5 * (safeBw / 80);
  return Math.max(stepKg, roundToStep(defaultStartKg * factor, stepKg));
}

export function detectPlateau(
  history: LoggedExerciseEntry[],
  weightUnit: WeightUnit = 'total',
): boolean {
  if (history.length < 3) return false;
  const [s0, s1, s2] = history;

  const score = (entry: LoggedExerciseEntry) => {
    const e1rm =
      entry.bestE1Rm ||
      Math.max(
        0,
        ...entry.sets.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, { weightUnit }),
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

  const improvedVsPrev1 =
    a.e1rm > b.e1rm || (a.bestLoad >= b.bestLoad && a.totalReps > b.totalReps);
  const improvedVsPrev2 =
    a.e1rm > c.e1rm || (a.bestLoad >= c.bestLoad && a.totalReps > c.totalReps);
  const prev1ImprovedVsPrev2 =
    b.e1rm > c.e1rm || (b.bestLoad >= c.bestLoad && b.totalReps > c.totalReps);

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
    userBodyweightKg = 80,
    lang = 'de',
  } = params;
  const isEn = lang === 'en';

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
      userBodyweightKg,
    });

    if (weightUnit === 'bodyweight_plus') {
      if (startKg > 0) {
        return {
          status: 'first_time',
          suggestedWeightKg: startKg,
          suggestedReps: minReps,
          badgeText: isEn ? 'Day 1 Ref' : 'Richtwert Tag 1',
          headline: isEn
            ? `Ref: +${formatWeight(startKg)} kg added (or 0 kg free) × ${minReps}–${maxReps}`
            : `Richtwert: +${formatWeight(startKg)} kg Zusatzlast (oder 0 kg frei) × ${minReps}–${maxReps}`,
          isPlateau: false,
          isLargeJump: false,
        };
      }
      return {
        status: 'first_time',
        suggestedWeightKg: 0,
        suggestedReps: minReps,
        badgeText: isEn ? 'Bodyweight' : 'Körpergewicht',
        headline: isEn
          ? `Bodyweight × ${minReps}–${maxReps} reps`
          : `Körpergewicht (${formatWeight(userBodyweightKg)} kg) × ${minReps}–${maxReps} Wdh.`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (weightUnit === 'assisted' && startKg > 0) {
      const eff = Math.max(5, Math.round(userBodyweightKg - startKg));
      return {
        status: 'first_time',
        suggestedWeightKg: startKg,
        suggestedReps: minReps,
        badgeText: isEn ? 'Day 1 Ref' : 'Richtwert Tag 1',
        headline: isEn
          ? `Ref: ${formatWeight(startKg)} kg assist (≈ ${eff} kg load) × ${minReps}–${maxReps}`
          : `Richtwert: ${formatWeight(startKg)} kg Hilfe (≈ ${eff} kg Last) × ${minReps}–${maxReps}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    if (startKg > 0) {
      return {
        status: 'first_time',
        suggestedWeightKg: startKg,
        suggestedReps: minReps,
        badgeText: isEn ? 'Day 1 Ref' : 'Richtwert Tag 1',
        headline: isEn
          ? `Ref: ${formatWeight(startKg)}${unitSuffix} × ${minReps}–${maxReps}`
          : `Richtwert: ${formatWeight(startKg)}${unitSuffix} × ${minReps}–${maxReps}`,
        isPlateau: false,
        isLargeJump: false,
      };
    }

    return {
      status: 'first_time',
      suggestedWeightKg: 0,
      suggestedReps: minReps,
      headline: isEn
        ? `Find starting weight (${minReps}–${maxReps} reps @ 1–2 RIR)`
        : `Startgewicht finden (${minReps}–${maxReps} Wdh. bei 1–2 RIR)`,
      isPlateau: false,
      isLargeJump: false,
    };
  }

  const repsList = validHistory.map((s) => s.reps).join(' / ');
  const isPlateau = detectPlateau(historyNewestFirst, weightUnit);

  // INVERTED COUNTERWEIGHT PROGRESSION (Assisted Pull-Ups / Assisted Dips)
  if (weightUnit === 'assisted') {
    const bestAssistance = Math.min(...validHistory.map((s) => s.weightKg));
    const setsAtBest = validHistory.filter((s) => s.weightKg === bestAssistance);
    const effLoad = Math.max(5, Math.round(userBodyweightKg - bestAssistance));
    const lastSummary =
      bestAssistance === 0
        ? `Letztes Mal: Freies Körpergewicht (${formatWeight(userBodyweightKg)} kg) · ${repsList}`
        : `Letztes Mal: ${formatWeight(bestAssistance)} kg Hilfe (≈ ${effLoad} kg Last) · ${repsList}`;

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
          badgeText: 'Frei!',
          headline: `0 kg Hilfe geknackt – freie Wiederholungen ausbauen!`,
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
        Math.round(userBodyweightKg - nextAssistance),
      );
      return {
        status: 'increase_weight',
        suggestedWeightKg: nextAssistance,
        suggestedReps: minReps,
        badgeText: `-${formatWeight(stepKg)} kg Hilfe`,
        headline:
          nextAssistance === 0
            ? `Ziel heute: 0 kg Hilfe (Freies Körpergewicht!) × ${minReps}–${maxReps}`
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
      headline: `Ziel heute: ${formatWeight(bestAssistance)} kg Hilfe · +1–2 Wdh. schlagen`,
      lastSummary,
      isPlateau,
      isLargeJump: false,
    };
  }

  // STANDARD & BODYWEIGHT_PLUS PROGRESSION
  const topWeight = Math.max(...validHistory.map((s) => s.weightKg));
  const setsAtTop = validHistory.filter((s) => s.weightKg === topWeight);
  const lastSummary =
    topWeight === 0 && weightUnit === 'bodyweight_plus'
      ? isEn
        ? `Last time: Bodyweight · ${repsList}`
        : `Letztes Mal: Körpergewicht · ${repsList}`
      : isEn
        ? `Last time: ${formatWeight(topWeight)}${unitSuffix} · ${repsList}`
        : `Letztes Mal: ${formatWeight(topWeight)}${unitSuffix} · ${repsList}`;

  const isLargeJump = topWeight > 0 && stepKg / topWeight > 0.15;
  const unlockThreshold = isLargeJump ? maxReps + 2 : maxReps;

  const hasEnoughSets = setsAtTop.length >= targetSets;
  const relevantSets = setsAtTop.slice(0, targetSets);
  const allHitUnlock =
    hasEnoughSets && relevantSets.every((s) => s.reps >= unlockThreshold);
  const allHitMax =
    hasEnoughSets && relevantSets.every((s) => s.reps >= maxReps);
  const finalTooEasyAtMax =
    allHitMax && relevantSets[relevantSets.length - 1]?.rir === 'too_easy';

  if (allHitUnlock || finalTooEasyAtMax) {
    const nextWeight = roundToStep(topWeight + stepKg, stepKg);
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

  if (isLargeJump && allHitMax) {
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
    relevantSets.reduce((acc, s) => acc + s.reps, 0) /
    Math.max(1, relevantSets.length);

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
    Math.max(...relevantSets.map((s) => s.reps)),
  );
  const lowestLastRep = Math.min(...relevantSets.map((s) => s.reps));
  const targetRep = Math.min(maxReps, lowestLastRep + 1);

  return {
    status: 'build_reps',
    suggestedWeightKg: topWeight,
    suggestedReps: Math.max(minReps, Math.min(highestLastRep, targetRep)),
    headline:
      topWeight === 0 && weightUnit === 'bodyweight_plus'
        ? `Ziel heute: Körpergewicht · +1–2 Wdh. schlagen`
        : `Ziel heute: ${formatWeight(topWeight)}${unitSuffix} · +1–2 Wdh. schlagen`,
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
 */
export function calculateWarmupSets(
  workingWeightKg: number,
  stepKg: number,
  options?: {
    weightUnit?: WeightUnit;
    minWarmupKg?: number;
  },
): WarmupSet[] {
  const weightUnit = options?.weightUnit ?? 'total';
  if (weightUnit === 'bodyweight_plus' || weightUnit === 'assisted') {
    return [];
  }

  const safeStep = stepKg > 0 ? stepKg : 2.5;
  const defaultFloor = weightUnit === 'per_hand' ? 8 : 15;
  const floorKg = Math.max(
    safeStep,
    roundToStep(options?.minWarmupKg ?? defaultFloor, safeStep),
  );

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
