import { getHistoryForExercise, loadContext } from './exerciseHistory';
import { isWorking, asLoggedSet } from './setDetails';
import {
  buildPersonalDurationEstimate,
  calibratePersonalPace,
  computePlannedCardioMinutes,
  computeResolvedStrengthMinutes,
  extractWorkoutTimingSummary,
  solveTimeBudgetPlan,
  type PersonalDurationEstimate,
  type PersonalPaceCalibration,
  type SessionTimeBudgetConfig,
  type TimeBudgetPlan,
} from './timeBudget';
import { markLocalStateDirty } from '../cloud/syncEngine';
import { db } from '../db/database';
import { persistActiveWorkoutAtomic } from '../db/sqliteStorage';
import {
  computeIntervalTotalMinutes,
  estimateCardioLoad,
  getCardioMachineName,
  sanitizeCardioMetrics,
  type ActiveCardioEntry,
  type LoggedCardioEntry,
  type PlannedCardioBlock,
} from './cardio';
import {
  hasCustomWeightStep, calculateE1Rm,
  calculateEffectiveLoadKg,
  computeProgressionTarget,
  evaluateExerciseProgression,
  getReferenceBodyweightKg,
  resolveCalibrationProfile,
  equipmentBaseKg,
  type CalibrationProfile,
  type ProgressionResult,
} from './progression';
import { advanceQueueAfterCompletion } from './schedule';
import type {
  ActiveExerciseState,
  ActiveSet,
  ActiveWorkout,
  AppSettings,
  BodyMetric,
  Exercise,
  LoggedExerciseEntry,
  PlanProgressionDefaults,
  ProgressionConfig,
  SessionMode,
  TemplateSlot,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';

export function resolveSlotForSessionMode(
  slot: Pick<TemplateSlot, 'targetSets' | 'restSeconds' | 'warmupEnabled'>,
  sessionMode: SessionMode = 'normal',
  ctx?: { index?: number; planTargetSets?: number[] },
): { targetSets: number; restSeconds: number; warmupEnabled: boolean } {
  const baseSets = Math.max(0, slot.targetSets);
  const baseRest = Math.max(0, slot.restSeconds);
  const warmupEnabled = Boolean(slot.warmupEnabled);
  const isCompound = warmupEnabled || baseRest >= 120;

  if (sessionMode === 'low_sleep') {
    return {
      targetSets: baseSets > 0 ? Math.max(1, baseSets - 1) : 0,
      restSeconds: baseRest,
      warmupEnabled,
    };
  }

  if (sessionMode === 'express') {
    // Streng sichtbar Zeit sparen: Verbund max 60 s, Isolation max 45 s Pause.
    const capRest = isCompound ? 60 : 45;
    let expressSets = baseSets;
    if (baseSets >= 3) expressSets = baseSets - 1;

    // Warm-ups nur im allerersten Slot behalten.
    const keepWarmup = ctx ? (ctx.index ?? 0) === 0 && warmupEnabled : warmupEnabled;

    // Reine 2-Satz-Pläne: hintere Isolations-Slots auf 1 Satz komprimieren.
    const planTargetSets = ctx?.planTargetSets ?? [];
    const isTwoSetPlan =
      planTargetSets.length > 1 && planTargetSets.every((s) => s <= 2);
    if (
      isTwoSetPlan &&
      expressSets > 1 &&
      (ctx?.index ?? 0) > 0 &&
      !isCompound
    ) {
      expressSets = 1;
    }

    return {
      targetSets: expressSets,
      restSeconds: Math.min(baseRest, capRest),
      warmupEnabled: keepWarmup,
    };
  }

  return { targetSets: baseSets, restSeconds: baseRest, warmupEnabled };
}

export function estimateWorkoutMinutes(
  slots: Array<Pick<TemplateSlot, 'targetSets' | 'restSeconds' | 'warmupEnabled' | 'primaryExerciseId' | 'supersetWithNext'> &
    Partial<Pick<TemplateSlot, 'minReps' | 'maxReps'>>>,
  sessionMode: SessionMode = 'normal',
  exercisesMap?: Map<string, Exercise>,
  cardioBlocks?: PlannedCardioBlock[],
): number {
  const cardioMins = computePlannedCardioMinutes(cardioBlocks);
  const planTargetSets = slots.map((slot) => slot.targetSets);
  const resolved = slots
    .map((slot, index) => ({
      primaryExerciseId: slot.primaryExerciseId,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      supersetWithNext: slot.supersetWithNext,
      ...resolveSlotForSessionMode(slot, sessionMode, { index, planTargetSets }),
    }))
    .filter((item) => item.targetSets > 0);
  if (!resolved.length) return Math.ceil(cardioMins);

  const minutes = computeResolvedStrengthMinutes(resolved, {
    express: sessionMode === 'express',
    includeBaseOverhead: true,
    exercisesMap,
  });
  return Math.max(5, Math.ceil(minutes + cardioMins));
}

export function estimatePersonalWorkoutDuration(params: {
  template: Pick<WorkoutTemplate, 'id' | 'slots' | 'cardioBlocks'>;
  sessionMode?: SessionMode;
  exercisesMap: ReadonlyMap<string, Exercise>;
  logs: readonly WorkoutLog[];
  templates?: readonly WorkoutTemplate[];
  profileId?: string;
  nowMs?: number;
  calibrationOverride?: PersonalPaceCalibration;
}): PersonalDurationEstimate {
  const {
    template,
    sessionMode = 'normal',
    exercisesMap,
    logs,
    templates,
    profileId,
    nowMs,
    calibrationOverride,
  } = params;
  const calibration =
    calibrationOverride ??
    calibratePersonalPace({
      logs,
      templates,
      exercisesMap,
      targetTemplateId: template.id,
      targetSessionMode: sessionMode,
      profileId,
      nowMs,
    });
  const planTargetSets = template.slots.map((s) => s.targetSets);
  const resolvedSlots = template.slots.map((slot, index) => ({
    slotId: slot.slotId,
    primaryExerciseId: slot.primaryExerciseId,
    minReps: slot.minReps,
    maxReps: slot.maxReps,
    supersetWithNext: slot.supersetWithNext,
    ...resolveSlotForSessionMode(slot, sessionMode, { index, planTargetSets }),
  }));
  return buildPersonalDurationEstimate({
    resolvedSlots,
    cardioBlocks: template.cardioBlocks,
    sessionMode,
    exercisesMap,
    calibration,
  });
}

export function planSessionWithTimeBudget(params: {
  template: WorkoutTemplate;
  budget: SessionTimeBudgetConfig;
  baseSessionMode?: SessionMode;
  exercisesMap: ReadonlyMap<string, Exercise>;
  logs: readonly WorkoutLog[];
  templates?: readonly WorkoutTemplate[];
  profileId?: string;
  nowMs?: number;
  lang?: 'de' | 'en';
  calibrationOverride?: PersonalPaceCalibration;
}): TimeBudgetPlan {
  const baseSessionMode = params.baseSessionMode ?? 'normal';
  const calibration =
    params.calibrationOverride ??
    calibratePersonalPace({
      logs: params.logs,
      templates: params.templates,
      exercisesMap: params.exercisesMap,
      targetTemplateId: params.template.id,
      targetSessionMode: baseSessionMode,
      profileId: params.profileId,
      nowMs: params.nowMs,
    });
  return solveTimeBudgetPlan({
    template: params.template,
    budget: params.budget,
    baseSessionMode,
    resolveSlot: resolveSlotForSessionMode,
    exercisesMap: params.exercisesMap,
    calibration,
    lang: params.lang,
  });
}

export function getLatestUserBodyweightKg(
  metrics: BodyMetric[],
  femaleOrForm: boolean | CalibrationProfile = false,
): number {
  const profile =
    typeof femaleOrForm === 'string'
      ? femaleOrForm
      : femaleOrForm
        ? 'female'
        : 'male';
  const withWeight = [...metrics]
    .filter((m) => typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 35)
    .sort((a, b) => b.date.localeCompare(a.date));
  return withWeight[0]?.weightKg ?? getReferenceBodyweightKg(profile);
}

export { getHistoryForExercise } from './exerciseHistory';

export function buildActiveSetsForExercise(params: {
  exercise: Exercise;
  targetSets: number;
  minReps: number;
  maxReps: number;
  nominalTargetSets?: number;
  referenceOnly?: boolean;
  historyNewestFirst: LoggedExerciseEntry[];
  progression?: ProgressionConfig;
  planProgressionDefaults?: PlanProgressionDefaults;
  progressionResult?: ProgressionResult;
  sessionMode?: SessionMode;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  displayUnit?: 'kg' | 'lbs';
  comebackMode?: boolean;
  deloadMode?: boolean;
  startWeightOverrideKg?: number;
}): ActiveSet[] {
  const {
    exercise,
    targetSets,
    minReps,
    maxReps,
    historyNewestFirst,
    userBodyweightKg,
    female = false,
    bodyForm,
    comebackMode = false,
    deloadMode = false,
    startWeightOverrideKg,
  } = params;
  const calibrationProfile = resolveCalibrationProfile({ bodyForm, female });
  const resolvedBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : getReferenceBodyweightKg(calibrationProfile);
  const prog =
    params.progressionResult ??
    computeProgressionTarget({
      historyNewestFirst,
      bodyweightFactor: exercise.bodyweightFactor,
      baseKg: equipmentBaseKg(exercise, params.displayUnit, female),
      referenceOnly: params.referenceOnly,
      comebackMode,
      deloadMode,
      sessionMode: params.sessionMode,
      progression: params.progression,
      planProgressionDefaults: params.planProgressionDefaults,
      targetSets: params.nominalTargetSets ?? targetSets,
      minReps,
      maxReps,
      stepKg: exercise.stepKg,
      customWeightStep: hasCustomWeightStep(exercise),
      displayUnit: params.displayUnit,
      weightUnit: exercise.weightUnit,
      defaultStartKg: exercise.defaultStartKg,
      userBodyweightKg: resolvedBw,
      female,
      bodyForm: calibrationProfile,
      primaryMuscle: exercise.primaryMuscle,
      isTimeBased: exercise.isTimeBased,
    });

  const startWeight = startWeightOverrideKg ?? prog.suggestedWeightKg;
  const sets: ActiveSet[] = [];
  for (let i = 0; i < targetSets; i++) {
    sets.push({
      id: `s_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      weightKg: startWeight,
      reps: prog.suggestedReps,
      completed: false,
      feedback: 'optimal', rir: null, setType: 'normal',
    });
  }
  return sets;
}

export async function startWorkoutFromTemplate(params: {
  template: WorkoutTemplate;
  sessionMode?: SessionMode;
  budgetPlan?: TimeBudgetPlan;
  displayUnit?: 'kg' | 'lbs';
  comebackMode?: boolean;
  deloadMode?: boolean;
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
}): Promise<ActiveWorkout> {
  const {
    template,
    sessionMode = 'normal',
    budgetPlan,
    comebackMode = false,
    exercisesMap,
    logs,
    userBodyweightKg,
    female = false,
    bodyForm,
  } = params;
  const calibrationProfile = resolveCalibrationProfile({ bodyForm, female });
  const resolvedBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : getReferenceBodyweightKg(calibrationProfile);

  const owner = await db.settings.get('app');
  const profile = owner?.activeProfileId
    ? await db.profiles.get(owner.activeProfileId)
    : undefined;
  const plan = profile?.activePlanId ? await db.plans.get(profile.activePlanId) : undefined;
  const currentPlan =
    plan &&
    plan.profileId === profile?.id &&
    plan.status === 'active' &&
    plan.units.some((unit) => unit.id === template.id)
      ? plan
      : undefined;
  const activeBlock =
    currentPlan?.activeBlock && currentPlan.activeBlock.status === 'active'
      ? currentPlan.activeBlock
      : undefined;
  const effectiveDeloadMode = Boolean(
    params.deloadMode ?? (activeBlock?.currentPhase === 'deload'),
  );
  const planTargetSets = template.slots.map((s) => s.targetSets);

  const effectiveEntries = budgetPlan
    ? budgetPlan.slots.map((b) => ({
        slot: b.slot,
        effectiveSets: b.targetSets,
        effectiveRest: b.restSeconds,
        warmupEnabled: b.warmupEnabled,
        supersetWithNext: b.supersetWithNext,
        restCompressed: b.restCompressed,
      }))
    : template.slots.map((slot, idx) => {
        const resolved = resolveSlotForSessionMode(slot, sessionMode, {
          index: idx,
          planTargetSets,
        });
        return {
          slot,
          effectiveSets: resolved.targetSets,
          effectiveRest: resolved.restSeconds,
          warmupEnabled: resolved.warmupEnabled,
          supersetWithNext: slot.supersetWithNext,
          restCompressed: false,
        };
      });

  const activeExercises: ActiveExerciseState[] = effectiveEntries.map((item) => {
    const {
      slot,
      effectiveSets,
      effectiveRest,
      warmupEnabled,
      supersetWithNext,
      restCompressed,
    } = item;
    const exercise = exercisesMap.get(slot.primaryExerciseId);
    const effectiveModeForProgression: SessionMode =
      restCompressed && sessionMode === 'normal' ? 'express' : sessionMode;

    const context = exercise ? loadContext(exercise) : {};
    const evaluated = exercise
      ? evaluateExerciseProgression({
          exercise,
          logs,
          slot: {
            slotId: slot.slotId,
            targetSets: effectiveSets,
            nominalTargetSets: slot.targetSets,
            minReps: slot.minReps,
            maxReps: slot.maxReps,
            progression: slot.progression,
          },
          planDefaults: currentPlan?.progressionDefaults,
          profileId: profile?.id,
          planId: currentPlan?.id,
          templateId: template.id,
          sessionMode: effectiveModeForProgression,
          comebackMode,
          deloadMode: effectiveDeloadMode,
          userBodyweightKg: resolvedBw,
          female,
          bodyForm: calibrationProfile,
          displayUnit: params.displayUnit,
        })
      : undefined;

    const sets: ActiveSet[] = exercise && evaluated
      ? buildActiveSetsForExercise({
          exercise,
          targetSets: effectiveSets,
          nominalTargetSets: slot.targetSets,
          minReps: slot.minReps,
          maxReps: slot.maxReps,
          historyNewestFirst: evaluated.history.entries,
          referenceOnly: evaluated.history.source === 'legacy',
          progression: evaluated.config,
          progressionResult: evaluated.progression,
          sessionMode: effectiveModeForProgression,
          userBodyweightKg: resolvedBw,
          female,
          bodyForm: calibrationProfile,
          comebackMode,
          deloadMode: effectiveDeloadMode,
          displayUnit: params.displayUnit,
        })
      : Array.from({ length: effectiveSets }, (_, i) => ({
          id: `s_${Date.now()}_${i}`,
          weightKg: 0,
          reps: slot.minReps,
          completed: false,
          feedback: 'optimal', rir: null, setType: 'normal',
        }));

    return {
      ...context,
      slotId: slot.slotId,
      planSlotId: slot.slotId,
      plannedWorkSets: effectiveSets,
      nominalTargetSets: slot.targetSets,
      ...(restCompressed ? { restCompressed: true } : {}),
      ...(evaluated ? { progression: evaluated.config } : {}),
      exerciseId: slot.primaryExerciseId,
      targetSets: effectiveSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      restSeconds: effectiveRest,
      warmupEnabled,
      warmupDismissed: false,
      supersetWithNext,
      transitionHint: slot.transitionHint,
      sets,
    };
  });

  const plannedCardioBlocks = budgetPlan ? budgetPlan.cardioBlocks : (template.cardioBlocks ?? []);
  const activeCardio: ActiveCardioEntry[] = plannedCardioBlocks.map((b, idx) => ({
    id: `ac_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    machineId: b.machineId,
    mode: b.mode,
    durationMinutes:
      b.mode === 'intervals' && b.intervals
        ? computeIntervalTotalMinutes(b.intervals)
        : Math.max(1, b.targetMinutes || 15),
    effort: b.effort ?? (b.mode === 'intervals' ? 'hard' : 'moderate'),
    intervals: b.intervals ? { ...b.intervals } : undefined,
    completed: false,
  }));

  const active: ActiveWorkout = {
    profileId: owner?.activeProfileId,
    planId: currentPlan?.id,
    planRevision: currentPlan?.revision,
    ...(activeBlock
      ? {
          blockId: activeBlock.id,
          blockPhase: activeBlock.currentPhase,
        }
      : {}),
    ...(effectiveDeloadMode ? { deloadMode: true } : {}),
    id: 'current',
    templateId: template.id,
    templateTitle:
      template.title && template.title.trim() !== template.code.trim()
        ? `${template.code} · ${template.title}`
        : template.code,
    startedAt: Date.now(),
    lowSleepMode: sessionMode === 'low_sleep',
    sessionMode,
    comebackMode,
    ...(budgetPlan
      ? {
          timeBudget: {
            targetMinutes: budgetPlan.budgetMinutes,
            initialEstimatedMinutes: budgetPlan.estimate.estimatedMinutes,
            includeCardio: !budgetPlan.cardioOmitted,
            prioritySlotIds: budgetPlan.slots.filter((s) => s.isPinned).map((s) => s.slot.slotId),
          },
        }
      : {}),
    currentExerciseIndex: 0,
    exercises: activeExercises,
    cardioEntries: activeCardio.length > 0 ? activeCardio : undefined,
    restTimer: null,
  };

  await db.activeWorkout.put(active);
  await persistActiveWorkoutAtomic(active);
  return active;
}

export function isLoggableSet(s: ActiveSet): boolean {
  return s.completed && s.reps > 0 && isWorking(s);
}

export function computeSetVolumeKg(params: {
  weightKg: number;
  reps: number;
  exercise?: Exercise;
  userBodyweightKg?: number;
}): number {
  const { weightKg, reps, exercise, userBodyweightKg = 80 } = params;
  if (exercise?.isTimeBased) return 0; // Plank & Co. erzeugen keine Tonnage.
  if (!exercise) return weightKg * reps;

  const effLoad = calculateEffectiveLoadKg({
    weightKg,
    weightUnit: exercise.weightUnit,
    userBodyweightKg,
    bodyweightFactor: exercise.bodyweightFactor,
  });

  // 2 dumbbells (bilateral per_hand) OR Left + Right (unilateral) both move the load 2x per logged set
  const sideMultiplier =
    exercise.weightUnit === 'per_hand' || exercise.isUnilateral ? 2 : 1;

  return effLoad * reps * sideMultiplier;
}

export async function finishActiveWorkout(params: {
  active: ActiveWorkout;
  exercisesMap: Map<string, Exercise>;
  previousLogs: WorkoutLog[];
  templates: WorkoutTemplate[];
  settings: AppSettings;
  userBodyweightKg?: number;
}): Promise<{
  log: WorkoutLog;
  prs: Array<{ name: string; e1Rm: number; weightKg: number; reps: number }>;
}> {
  const {
    active,
    exercisesMap,
    previousLogs,
    templates,
    settings,
    userBodyweightKg = 80,
  } = params;
  const finishedAt = Date.now();
  const durationSec = Math.max(60, Math.round((finishedAt - active.startedAt) / 1000));

  const prs: Array<{ name: string; e1Rm: number; weightKg: number; reps: number }> = [];
  const entries: LoggedExerciseEntry[] = [];
  let totalVolumeKg = 0;
  let totalSets = 0;

  for (const item of active.exercises) {
    const completedSets = item.sets.filter(isLoggableSet);
    const orderedCheckedWarmups = Object.entries(item.checkedWarmups ?? {})
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, s]) => s);
    const loggedSets = [
      ...orderedCheckedWarmups,
      ...item.sets.filter(s => s.completed && s.reps > 0),
    ].map(asLoggedSet);
    if (!loggedSets.length) continue;

    const ex = exercisesMap.get(item.exerciseId);
    const exerciseName = ex?.name ?? item.exerciseId;
    const primaryMuscle = ex?.primaryMuscle ?? 'chest';

    const prevHistory = getHistoryForExercise(item.exerciseId, previousLogs);
    const prevBestE1Rm = Math.max(
      0,
      ...prevHistory.map(
        (h) =>
          h.bestE1Rm ||
          Math.max(
            0,
            ...h.sets.map((ps) =>
              calculateE1Rm(ps.weightKg, ps.reps, {
                weightUnit: ex?.weightUnit,
                userBodyweightKg,
                bodyweightFactor: ex?.bodyweightFactor,
                isTimeBased: ex?.isTimeBased,
              }),
            ),
          ),
      ),
    );

    let bestSetE1Rm = 0;
    let bestSetWeight = 0;
    let bestSetReps = 0;

    for (const s of completedSets) {
      const e1 = calculateE1Rm(s.weightKg, s.reps, {
        weightUnit: ex?.weightUnit,
        userBodyweightKg,
        bodyweightFactor: ex?.bodyweightFactor,
        isTimeBased: ex?.isTimeBased,
      });
      if (e1 > bestSetE1Rm) {
        bestSetE1Rm = e1;
        bestSetWeight = s.weightKg;
        bestSetReps = s.reps;
      }
      totalVolumeKg += computeSetVolumeKg({
        weightKg: s.weightKg,
        reps: s.reps,
        exercise: ex,
        userBodyweightKg,
      });
      totalSets += 1;
    }

    const isPr = prevHistory.length > 0 && bestSetE1Rm > prevBestE1Rm;
    if (isPr) {
      prs.push({
        name: exerciseName,
        e1Rm: bestSetE1Rm,
        weightKg: bestSetWeight,
        reps: bestSetReps,
      });
    }

    const fixedReference1Rm =
      item.progression?.strategy === 'percent_1rm' &&
      Boolean(item.progression.reference1RmKg && item.progression.reference1RmKg > 0);
    entries.push({
      exerciseId: item.exerciseId,
      exerciseName,
      primaryMuscle,
      sets: loggedSets,
      slotId: item.planSlotId ?? item.slotId,
      minReps: item.minReps,
      maxReps: item.maxReps,
      variantId: item.variantId,
      weightUnit: item.weightUnit,
      isTimeBased: item.isTimeBased,
      plannedWorkSets: item.plannedWorkSets ?? item.targetSets,
      ...(item.progression?.strategy ? { progressionStrategy: item.progression.strategy } : {}),
      ...(item.progression && item.progression.targetRir !== undefined
        ? { targetRir: item.progression.targetRir }
        : {}),
      ...(fixedReference1Rm ? { fixedReference1Rm: true } : {}),
      bestE1Rm: bestSetE1Rm,
      isPr,
      finishedAt,
      sessionMode:
        item.restCompressed && (!active.sessionMode || active.sessionMode === 'normal')
          ? 'express'
          : active.sessionMode,
      lowSleepMode: active.lowSleepMode,
      comebackMode: active.comebackMode,
      ...(active.deloadMode ? { deloadMode: true } : {}),
    });
  }

  const plannedSets = active.exercises.reduce((sum, ex) => sum + ex.sets.filter(isWorking).length, 0);
  const isPartial = totalSets > 0 && plannedSets > 0 && totalSets < plannedSets;
  const timing = extractWorkoutTimingSummary({ active, finishedAt, exercisesMap });

  const lang = settings.language === 'en' ? 'en' : 'de';
  const loggedCardio: LoggedCardioEntry[] = (active.cardioEntries ?? [])
    .filter((c) => c.completed && c.durationMinutes > 0)
    .map((c) => {
      const cleanMetrics = sanitizeCardioMetrics(c.metrics);
      const mins = Math.max(1, Math.round(c.durationMinutes));
      return {
        id: c.id,
        machineId: c.machineId,
        machineName: getCardioMachineName(c.machineId, lang),
        mode: c.mode,
        durationMinutes: mins,
        effort: c.effort,
        metrics: cleanMetrics,
        intervals: c.intervals ? { ...c.intervals } : undefined,
        estimatedLoad: estimateCardioLoad({
          machineId: c.machineId,
          mode: c.mode,
          durationMinutes: mins,
          effort: c.effort,
          metrics: cleanMetrics,
        }),
      };
    });

  const shouldSaveLog = entries.length > 0 || loggedCardio.length > 0;
  const log: WorkoutLog = {
    id: `wl_${finishedAt}`,
    profileId: active.profileId ?? settings.activeProfileId,
    planId: active.planId,
    planRevision: active.planRevision,
    ...(active.blockId ? { blockId: active.blockId } : {}),
    ...(active.blockPhase ? { blockPhase: active.blockPhase } : {}),
    ...(active.deloadMode ? { deloadMode: true } : {}),
    templateId: active.templateId,
    templateTitle: active.templateTitle,
    startedAt: active.startedAt,
    finishedAt,
    durationSec,
    lowSleepMode: active.lowSleepMode,
    sessionMode: active.sessionMode,
    comebackMode: active.comebackMode,
    ...(timing ? { timing } : {}),
    totalVolumeKg: Math.round(totalVolumeKg),
    totalSets,
    plannedSets,
    isPartial,
    entries,
    cardioEntries: loggedCardio.length > 0 ? loggedCardio : undefined,
  };

  const nextQueue = advanceQueueAfterCompletion(
    templates,
    settings.templateQueue,
    active.templateId,
    settings.nextTemplateId,
  );
  const nextTemplateId = nextQueue[0] ?? settings.nextTemplateId;

  await db.transaction(
    'rw',
    [db.workoutLogs, db.activeWorkout, db.settings],
    async () => {
      if (shouldSaveLog) {
        await db.workoutLogs.put(log);
      }
      await db.activeWorkout.delete('current');
      const todayCompletedKey = (() => {
        const d = new Date(finishedAt);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })();
      const updatedOverride = settings.weeklyOverride
        ? {
            ...settings.weeklyOverride,
            dayTemplates: settings.weeklyOverride.dayTemplates
              ? Object.fromEntries(
                  Object.entries(settings.weeklyOverride.dayTemplates).filter(
                    ([k]) => k !== todayCompletedKey,
                  ),
                )
              : undefined,
            displacedTemplates: settings.weeklyOverride.displacedTemplates
              ? Object.fromEntries(
                  Object.entries(settings.weeklyOverride.displacedTemplates).filter(
                    ([k]) => k !== todayCompletedKey,
                  ),
                )
              : undefined,
          }
        : undefined;

      await db.settings.update('app', {
        nextTemplateId: totalSets > 0 ? nextTemplateId : settings.nextTemplateId,
        templateQueue: totalSets > 0 ? nextQueue : settings.templateQueue,
        hasCustomQueue: totalSets > 0 ? true : settings.hasCustomQueue,
        weeklyOverride: totalSets > 0 ? updatedOverride : settings.weeklyOverride,
        workoutsSinceBackup:
          shouldSaveLog
            ? settings.workoutsSinceBackup + 1
            : settings.workoutsSinceBackup,
      });
    },
  );
  await persistActiveWorkoutAtomic(null);
  if (shouldSaveLog) markLocalStateDirty(finishedAt);

  return { log, prs };
}

export async function logStandaloneCardioSession(params: {
  entry: Omit<ActiveCardioEntry, 'completed' | 'completedAt'>;
  settings: AppSettings;
  lang?: 'de' | 'en';
}): Promise<WorkoutLog> {
  const { entry, settings, lang = settings.language === 'en' ? 'en' : 'de' } = params;
  const finishedAt = Date.now();
  const durationMinutes = Math.max(1, Math.round(entry.durationMinutes));
  const durationSec = durationMinutes * 60;
  const cleanMetrics = sanitizeCardioMetrics(entry.metrics);
  const machineName = getCardioMachineName(entry.machineId, lang);

  const loggedCardio: LoggedCardioEntry = {
    id: entry.id || `cardio_${finishedAt}`,
    machineId: entry.machineId,
    machineName,
    mode: entry.mode,
    durationMinutes,
    effort: entry.effort,
    metrics: cleanMetrics,
    intervals: entry.intervals ? { ...entry.intervals } : undefined,
    estimatedLoad: estimateCardioLoad({
      machineId: entry.machineId,
      mode: entry.mode,
      durationMinutes,
      effort: entry.effort,
      metrics: cleanMetrics,
    }),
  };

  const log: WorkoutLog = {
    id: `wl_cardio_${finishedAt}`,
    profileId: settings.activeProfileId,
    templateId: 'cardio_standalone',
    templateTitle: `Cardio · ${machineName}`,
    startedAt: finishedAt - durationSec * 1000,
    finishedAt,
    durationSec,
    lowSleepMode: false,
    totalVolumeKg: 0,
    totalSets: 0,
    entries: [],
    cardioEntries: [loggedCardio],
  };

  await db.workoutLogs.put(log);
  markLocalStateDirty(finishedAt);
  return log;
}

export {
  exportFullBackup,
  importFullBackup,
} from '../db/backup';
// Preserve the template slot on the replacement. The finished portion gets its own
// identity so future permanent swaps only affect the planned exercise.
export function swapRemaining(active: ActiveWorkout, index: number, exerciseId: string, sets: ActiveSet[], swapEstimateKg?: number, replacementExercise?: Exercise): ActiveWorkout {
  const item = active.exercises[index];
  const done = item.sets.filter(s => s.completed);
  const remaining = item.sets.length - done.length;
  if (!remaining || sets.length < remaining || item.exerciseId === exerciseId) return active;
  const keep = done.length > 0 || Object.keys(item.checkedWarmups ?? {}).length > 0;
  const original = {
    ...item, planSlotId: item.planSlotId ?? item.slotId,
    plannedWorkSets: item.plannedWorkSets ?? item.targetSets,
    nominalTargetSets: item.nominalTargetSets ?? item.targetSets,
  };
  // Exercise-specific reference 1RM must never carry over to a swapped replacement exercise.
  const replacementProgression = original.progression
    ? {
        ...(original.progression.strategy ? { strategy: original.progression.strategy } : {}),
        ...(original.progression.targetRir !== undefined
          ? { targetRir: original.progression.targetRir }
          : {}),
        ...(original.progression.targetPercent1Rm !== undefined
          ? { targetPercent1Rm: original.progression.targetPercent1Rm }
          : {}),
      }
    : undefined;
  const replacement: ActiveExerciseState = {
    ...original,
    progression: replacementProgression,
    exerciseId, sets: sets.slice(0, remaining), targetSets: remaining,
    variantId: undefined, weightUnit: undefined, isTimeBased: undefined,
    ...(replacementExercise ? loadContext(replacementExercise) : {}),
    checkedWarmups: undefined, warmupDismissed: false, swapEstimateKg,
  };
  const exercises = [...active.exercises];
  const previous = keep ? [{
    ...original, slotId: item.slotId + ':done:' + (done[0]?.id ?? sets[0].id),
    sets: done, targetSets: done.length, supersetWithNext: false,
  }] : [];
  exercises.splice(index, 1, ...previous, replacement);
  return { ...active, exercises, currentExerciseIndex: index + previous.length };
}
