import {
  fatigueOrder,
  hasAxialLoad,
  movementPattern,
} from '../components/onboarding/coachPlan';
import { family } from '../components/onboarding/onboardingEngine';
import {
  beginnerAlternatives,
  homeExerciseAlternatives,
} from '../db/seedPlanV2';
import {
  getMuscleLabel,
  localizeExerciseName,
} from '../i18n';
import {
  inferExerciseEquipment,
  rankExercisesBySearch,
  type EquipmentCategory,
  type EquipmentSetup,
  type Exercise,
  type ExercisePreference,
  type TrainingPlan,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../types/training';

export type SwapOrigin = 'saved' | 'curated' | 'pattern' | 'muscle';
export type EquipmentConfidence = 'confirmed' | 'unknown';

export interface SwapCandidate {
  exercise: Exercise;
  origin: SwapOrigin;
  equipmentConfidence: EquipmentConfidence;
  samePattern: boolean;
  hasOwnHistory: boolean;
  hasSavedSetup: boolean;
  alreadyPlannedOpen: boolean;
  /** Up to 2 concise biomechanically relevant differences vs. currentExercise. */
  differences: string[];
  score: number;
}

export interface SwapRecommendations {
  recommended: SwapCandidate[];
  excludedCount: number;
  hasConfirmedEquipment: boolean;
  isHomePlan: boolean;
}

export interface SwapExclusionConfig {
  excludedExerciseIds?: readonly string[];
  excludedMovements?: readonly string[];
  exercisePrefs?: readonly ExercisePreference[];
}

export interface ConfirmedEquipmentContext {
  isHomePlan: boolean;
  confirmedCategories: Set<EquipmentCategory>;
  confirmedExerciseIds: Set<string>;
  historyCounts: Map<string, number>;
  savedSetupIds: Set<string>;
}

/** Bodyweight exercises that require no fixed station (no pull-up bar, bench, or dip station). */
const FLOOR_ONLY_BODYWEIGHT_IDS = new Set<string>([
  'bw_squat',
  'bw_reverse_lunge',
  'pike_push_up',
  'push_up',
  'glute_bridge_floor',
  'single_leg_glute_bridge',
  'hamstring_walkout',
  'prone_w_raise',
  'prone_pulldown',
  'plank',
  'side_plank',
  'dead_bug',
  'reverse_crunch',
  'bodyweight_calf_raise',
]);

function hasMeaningfulSetup(setup?: EquipmentSetup): boolean {
  if (!setup) return false;
  return Boolean(
    setup.seat?.trim() ||
      setup.pad?.trim() ||
      setup.cable?.trim() ||
      setup.handle?.trim() ||
      setup.notes?.trim() ||
      (setup.variants && setup.variants.length > 0) ||
      (setup.savedSettings && Object.keys(setup.savedSettings).length > 0),
  );
}

export function buildExcludedSets(config?: SwapExclusionConfig): {
  excludedIds: Set<string>;
  excludedMovements: Set<string>;
} {
  const excludedIds = new Set<string>(config?.excludedExerciseIds ?? []);
  for (const pref of config?.exercisePrefs ?? []) {
    if (pref.excluded) excludedIds.add(pref.exerciseId);
  }
  const excludedMovements = new Set<string>(config?.excludedMovements ?? []);
  return { excludedIds, excludedMovements };
}

export function isExerciseExcluded(
  exercise: Exercise,
  excludedIds: ReadonlySet<string>,
  excludedMovements: ReadonlySet<string>,
): boolean {
  if (exercise.isArchived) return true;
  if (excludedIds.has(exercise.id)) return true;
  if (excludedMovements.size > 0) {
    const fam = family(exercise.id);
    if (excludedMovements.has(fam)) return true;
    const pat = movementPattern(exercise.id);
    if (pat && excludedMovements.has(pat)) return true;
  }
  return false;
}

export function buildConfirmedEquipmentContext(params: {
  templates: readonly WorkoutTemplate[];
  logs: readonly WorkoutLog[];
  exercisePrefs?: readonly ExercisePreference[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  sourceTemplateKey?: TrainingPlan['sourceTemplateKey'];
}): ConfirmedEquipmentContext {
  const {
    templates,
    logs,
    exercisePrefs = [],
    exercisesMap,
    sourceTemplateKey,
  } = params;

  const isHomePlan =
    sourceTemplateKey === 'home_full_body' ||
    sourceTemplateKey === 'home_glute_core';

  const confirmedCategories = new Set<EquipmentCategory>();
  const confirmedExerciseIds = new Set<string>();
  const historyCounts = new Map<string, number>();
  const savedSetupIds = new Set<string>();

  const registerConfirmedId = (id: string) => {
    confirmedExerciseIds.add(id);
    const ex = exercisesMap.get(id);
    if (ex) confirmedCategories.add(inferExerciseEquipment(ex));
  };

  for (const tpl of templates) {
    for (const slot of tpl.slots) {
      registerConfirmedId(slot.primaryExerciseId);
      for (const altId of slot.alternativeExerciseIds) {
        registerConfirmedId(altId);
      }
    }
  }

  for (const log of logs) {
    for (const entry of log.entries) {
      if (entry.sets.length === 0) continue;
      historyCounts.set(
        entry.exerciseId,
        (historyCounts.get(entry.exerciseId) ?? 0) + 1,
      );
      registerConfirmedId(entry.exerciseId);
    }
  }

  for (const pref of exercisePrefs) {
    if (pref.excluded) continue;
    if (hasMeaningfulSetup(pref.setup)) {
      savedSetupIds.add(pref.exerciseId);
      registerConfirmedId(pref.exerciseId);
    }
  }

  for (const ex of exercisesMap.values()) {
    if (hasMeaningfulSetup(ex.setup)) {
      savedSetupIds.add(ex.id);
    }
  }

  return {
    isHomePlan,
    confirmedCategories,
    confirmedExerciseIds,
    historyCounts,
    savedSetupIds,
  };
}

export function getEquipmentConfidence(
  exercise: Exercise,
  ctx: ConfirmedEquipmentContext,
): EquipmentConfidence {
  if (ctx.confirmedExerciseIds.has(exercise.id)) return 'confirmed';
  if (FLOOR_ONLY_BODYWEIGHT_IDS.has(exercise.id)) return 'confirmed';
  const cat = inferExerciseEquipment(exercise);
  if (ctx.isHomePlan) {
    // In home plans, studio machines/cables/barbells require explicit confirmation in plan/logs/setup.
    if (cat === 'dumbbell' || cat === 'band') {
      return ctx.confirmedCategories.has(cat) ? 'confirmed' : 'unknown';
    }
    return 'unknown';
  }
  return ctx.confirmedCategories.has(cat) ? 'confirmed' : 'unknown';
}

export function describeBiomechanicalDifferences(
  fromExercise: Exercise,
  toExercise: Exercise,
  lang: 'de' | 'en' = 'de',
): string[] {
  const en = lang === 'en';
  const diffs: string[] = [];

  const fromEq = inferExerciseEquipment(fromExercise);
  const toEq = inferExerciseEquipment(toExercise);

  if (fromEq !== toEq) {
    if (fromEq === 'machine' && toEq === 'dumbbell') {
      diffs.push(en ? 'Free weights (DB) vs. machine' : 'Frei (KH) statt Maschine');
    } else if (fromEq === 'machine' && toEq === 'barbell') {
      diffs.push(en ? 'Free weights (BB) vs. machine' : 'Frei (LH) statt Maschine');
    } else if ((fromEq === 'dumbbell' || fromEq === 'barbell') && toEq === 'machine') {
      diffs.push(en ? 'Guided machine' : 'Geführte Maschine');
    } else if (toEq === 'cable') {
      diffs.push(en ? 'Cable resistance' : 'Kabelzug');
    } else if (toEq === 'bodyweight') {
      diffs.push(en ? 'Bodyweight' : 'Körpergewicht');
    } else if (toEq === 'band') {
      diffs.push(en ? 'Resistance band' : 'Widerstandsband');
    } else if (toEq === 'dumbbell') {
      diffs.push(en ? 'Dumbbells' : 'Kurzhanteln');
    } else if (toEq === 'barbell') {
      diffs.push(en ? 'Barbell' : 'Langhantel');
    } else if (toEq === 'machine') {
      diffs.push(en ? 'Machine' : 'Maschine');
    }
  }

  if (fromExercise.isUnilateral !== toExercise.isUnilateral) {
    diffs.push(
      toExercise.isUnilateral
        ? en
          ? 'Unilateral'
          : 'Einseitig'
        : en
          ? 'Bilateral'
          : 'Beidseitig',
    );
  }

  const fromFatigue = fatigueOrder(fromExercise.id);
  const toFatigue = fatigueOrder(toExercise.id);
  if (fromFatigue === 0 && toFatigue === 1) {
    diffs.push(en ? 'Isolation vs. compound' : 'Isolation statt Verbund');
  } else if (fromFatigue === 1 && toFatigue === 0) {
    diffs.push(en ? 'Compound vs. isolation' : 'Verbund statt Isolation');
  }

  if (!hasAxialLoad(fromExercise.id) && hasAxialLoad(toExercise.id)) {
    diffs.push(en ? 'Higher axial load' : 'Mehr Rumpf-/Rückenlast');
  }

  if (!fromExercise.isTimeBased && toExercise.isTimeBased) {
    diffs.push(en ? 'Time-based' : 'Zeitbasiert');
  } else if (
    fromExercise.weightUnit !== 'assisted' &&
    toExercise.weightUnit === 'assisted'
  ) {
    diffs.push(en ? 'Assisted' : 'Assistiert');
  }

  return diffs.slice(0, 2);
}

export function sanitizeSlotAlternatives(
  primaryExerciseId: string,
  alternativeExerciseIds: readonly string[],
  exercisesMap?: ReadonlyMap<string, Exercise>,
): string[] {
  const seen = new Set<string>([primaryExerciseId]);
  const clean: string[] = [];
  for (const id of alternativeExerciseIds) {
    if (!id || seen.has(id)) continue;
    if (exercisesMap) {
      const ex = exercisesMap.get(id);
      if (!ex || ex.isArchived) continue;
    }
    seen.add(id);
    clean.push(id);
  }
  return clean;
}

function shareMovementPattern(fromId: string, toId: string): boolean {
  const fromPat = movementPattern(fromId);
  const toPat = movementPattern(toId);
  if (fromPat && toPat) {
    if (fromPat === toPat) return true;
    // Incline press appears in both horizontalPush and inclinePush rankings in coachPlan.
    if (
      (fromPat === 'horizontalPush' && toPat === 'inclinePush') ||
      (fromPat === 'inclinePush' && toPat === 'horizontalPush')
    ) {
      return true;
    }
  }
  return family(fromId) === family(toId);
}

export function getSwapRecommendations(params: {
  currentExercise: Exercise;
  slotPrimaryExerciseId?: string;
  slotAlternativeIds?: readonly string[];
  allExercises: readonly Exercise[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  templates: readonly WorkoutTemplate[];
  logs: readonly WorkoutLog[];
  exclusions?: SwapExclusionConfig;
  sourceTemplateKey?: TrainingPlan['sourceTemplateKey'];
  openWorkoutExerciseIds?: ReadonlySet<string>;
  lang?: 'de' | 'en';
  limit?: number;
}): SwapRecommendations {
  const {
    currentExercise,
    slotPrimaryExerciseId,
    slotAlternativeIds = [],
    allExercises,
    exercisesMap,
    templates,
    logs,
    exclusions,
    sourceTemplateKey,
    openWorkoutExerciseIds = new Set<string>(),
    lang = 'de',
    limit = 5,
  } = params;

  const { excludedIds, excludedMovements } = buildExcludedSets(exclusions);
  const equipmentCtx = buildConfirmedEquipmentContext({
    templates,
    logs,
    exercisePrefs: exclusions?.exercisePrefs,
    exercisesMap,
    sourceTemplateKey,
  });

  const currentFatigue = fatigueOrder(currentExercise.id);

  // Count how many non-archived exercises are actively hidden by user exclusions.
  let excludedCount = 0;
  for (const ex of allExercises) {
    if (ex.id === currentExercise.id || ex.isArchived) continue;
    if (isExerciseExcluded(ex, excludedIds, excludedMovements)) {
      excludedCount += 1;
    }
  }

  // 1. Personal saved alternatives on this slot (plus original primary if currently on a temporary swap).
  const savedOrderedIds: string[] = [];
  const savedSet = new Set<string>();
  const addSaved = (id: string | undefined) => {
    if (!id || id === currentExercise.id || savedSet.has(id)) return;
    const ex = exercisesMap.get(id);
    if (!ex || isExerciseExcluded(ex, excludedIds, excludedMovements)) return;
    savedSet.add(id);
    savedOrderedIds.push(id);
  };
  if (slotPrimaryExerciseId && slotPrimaryExerciseId !== currentExercise.id) {
    addSaved(slotPrimaryExerciseId);
  }
  for (const id of slotAlternativeIds) {
    addSaved(id);
  }

  const curatedIds = new Set<string>([
    ...(beginnerAlternatives[currentExercise.id] ?? []),
    ...(homeExerciseAlternatives[currentExercise.id] ?? []),
  ]);

  const makeCandidate = (
    ex: Exercise,
    origin: SwapOrigin,
    score: number,
  ): SwapCandidate => {
    const equipmentConfidence = getEquipmentConfidence(ex, equipmentCtx);
    const samePattern = shareMovementPattern(currentExercise.id, ex.id);
    const historyCount = equipmentCtx.historyCounts.get(ex.id) ?? 0;
    return {
      exercise: ex,
      origin,
      equipmentConfidence,
      samePattern,
      hasOwnHistory: historyCount > 0,
      hasSavedSetup: equipmentCtx.savedSetupIds.has(ex.id),
      alreadyPlannedOpen: openWorkoutExerciseIds.has(ex.id),
      differences: describeBiomechanicalDifferences(currentExercise, ex, lang),
      score,
    };
  };

  const savedCandidates: SwapCandidate[] = savedOrderedIds.map((id, idx) => {
    const ex = exercisesMap.get(id)!;
    // Preserve user's explicit priority order among saved alternatives.
    return makeCandidate(ex, 'saved', 1000 - idx);
  });

  // 2. Algorithmic candidates from curated alternatives, same movement pattern, or same primary muscle.
  const algorithmic: SwapCandidate[] = [];
  for (const ex of allExercises) {
    if (ex.id === currentExercise.id || savedSet.has(ex.id)) continue;
    if (isExerciseExcluded(ex, excludedIds, excludedMovements)) continue;

    const isCurated = curatedIds.has(ex.id);
    const samePattern = shareMovementPattern(currentExercise.id, ex.id);
    const sameMuscle = ex.primaryMuscle === currentExercise.primaryMuscle;

    if (!isCurated && !samePattern && !sameMuscle) continue;

    const equipmentConfidence = getEquipmentConfidence(ex, equipmentCtx);
    const exCat = inferExerciseEquipment(ex);

    // In home plans, never auto-suggest unconfirmed studio machines/cables/barbells.
    if (
      equipmentCtx.isHomePlan &&
      equipmentConfidence === 'unknown' &&
      (exCat === 'machine' || exCat === 'cable' || exCat === 'barbell')
    ) {
      continue;
    }

    const historyCount = equipmentCtx.historyCounts.get(ex.id) ?? 0;
    const hasSavedSetup = equipmentCtx.savedSetupIds.has(ex.id);
    const alreadyPlannedOpen = openWorkoutExerciseIds.has(ex.id);

    let score = 0;
    if (equipmentConfidence === 'confirmed') score += 40;
    if (samePattern) score += 35;
    if (sameMuscle) score += 25;
    if (fatigueOrder(ex.id) === currentFatigue) score += 15;
    if (isCurated) score += 18;
    if (historyCount > 0) score += 16 + Math.min(8, historyCount * 2);
    if (hasSavedSetup) score += 8;
    if (ex.isUnilateral === currentExercise.isUnilateral) score += 4;
    if (alreadyPlannedOpen) score -= 30;

    const origin: SwapOrigin = isCurated
      ? 'curated'
      : samePattern
        ? 'pattern'
        : 'muscle';

    algorithmic.push(makeCandidate(ex, origin, score));
  }

  algorithmic.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.exercise.name.localeCompare(b.exercise.name, lang);
  });

  // Prefer confirmed equipment; only include unconfirmed options if fewer than 2 confirmed/saved exist.
  const confirmedAlgo = algorithmic.filter(
    (c) => c.equipmentConfidence === 'confirmed',
  );
  const unknownAlgo = algorithmic.filter(
    (c) => c.equipmentConfidence === 'unknown',
  );

  const combined: SwapCandidate[] = [...savedCandidates];
  const remainingSlots = Math.max(0, limit - combined.length);

  if (remainingSlots > 0) {
    for (const c of confirmedAlgo) {
      if (combined.length >= limit) break;
      combined.push(c);
    }
  }

  // If we still have fewer than 2 total suggestions (e.g. brand-new profile or niche muscle),
  // carefully fill up to 2–3 with unknown-equipment candidates (transparently marked).
  const fallbackCap = Math.min(limit, 3);
  if (combined.length < fallbackCap) {
    for (const c of unknownAlgo) {
      if (combined.length >= fallbackCap) break;
      combined.push(c);
    }
  }

  return {
    recommended: combined.slice(0, Math.max(limit, savedCandidates.length)),
    excludedCount,
    hasConfirmedEquipment:
      equipmentCtx.confirmedCategories.size > 0 ||
      equipmentCtx.confirmedExerciseIds.size > 0,
    isHomePlan: equipmentCtx.isHomePlan,
  };
}

export function searchSwapExercises(params: {
  query: string;
  currentExercise: Exercise;
  allExercises: readonly Exercise[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  templates: readonly WorkoutTemplate[];
  logs: readonly WorkoutLog[];
  exclusions?: SwapExclusionConfig;
  sourceTemplateKey?: TrainingPlan['sourceTemplateKey'];
  openWorkoutExerciseIds?: ReadonlySet<string>;
  lang?: 'de' | 'en';
  limit?: number;
}): SwapCandidate[] {
  const {
    query,
    currentExercise,
    allExercises,
    exercisesMap,
    templates,
    logs,
    exclusions,
    sourceTemplateKey,
    openWorkoutExerciseIds = new Set<string>(),
    lang = 'de',
    limit = 12,
  } = params;

  const { excludedIds, excludedMovements } = buildExcludedSets(exclusions);
  const equipmentCtx = buildConfirmedEquipmentContext({
    templates,
    logs,
    exercisePrefs: exclusions?.exercisePrefs,
    exercisesMap,
    sourceTemplateKey,
  });
  const eligible = allExercises.filter(
    (ex) =>
      ex.id !== currentExercise.id &&
      !isExerciseExcluded(ex, excludedIds, excludedMovements),
  );

  const trimmed = query.trim();
  const ranked = trimmed
    ? rankExercisesBySearch(
        eligible,
        trimmed,
        (ex) => localizeExerciseName(ex.id, ex.name, lang),
        (ex) => getMuscleLabel(ex.primaryMuscle, lang),
      )
    : [...eligible].sort((a, b) => {
        const aSame = a.primaryMuscle === currentExercise.primaryMuscle ? 1 : 0;
        const bSame = b.primaryMuscle === currentExercise.primaryMuscle ? 1 : 0;
        if (bSame !== aSame) return bSame - aSame;
        return localizeExerciseName(a.id, a.name, lang).localeCompare(
          localizeExerciseName(b.id, b.name, lang),
          lang,
        );
      });

  return ranked.slice(0, limit).map((ex) => {
    const samePattern = shareMovementPattern(currentExercise.id, ex.id);
    return {
      exercise: ex,
      origin: samePattern ? 'pattern' : 'muscle',
      equipmentConfidence: getEquipmentConfidence(ex, equipmentCtx),
      samePattern,
      hasOwnHistory: (equipmentCtx.historyCounts.get(ex.id) ?? 0) > 0,
      hasSavedSetup: equipmentCtx.savedSetupIds.has(ex.id),
      alreadyPlannedOpen: openWorkoutExerciseIds.has(ex.id),
      differences: describeBiomechanicalDifferences(currentExercise, ex, lang),
      score: 0,
    };
  });
}
