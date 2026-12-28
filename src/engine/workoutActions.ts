import { workingEntry, isWorking, asLoggedSet } from './setDetails';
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
  hasCustomWeightStep, withSessionMode, calculateE1Rm,
  calculateEffectiveLoadKg,
  computeProgressionTarget,
  getReferenceBodyweightKg,
  resolveCalibrationProfile,
  roundWorkingWeight, nextWorkingWeight,
  type CalibrationProfile,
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
  const cardioMins = (cardioBlocks ?? []).reduce((sum, block) => sum +
    (block.mode === 'intervals' && block.intervals
      ? computeIntervalTotalMinutes(block.intervals) : Math.max(0, block.targetMinutes || 0)), 0);
  const planTargetSets = slots.map(slot => slot.targetSets);
  const active = slots.map((slot, index) => ({
    slot, ...resolveSlotForSessionMode(slot, sessionMode, { index, planTargetSets }),
  })).filter(item => item.targetSets > 0);
  if (!active.length) return Math.ceil(cardioMins);

  const express = sessionMode === 'express';
  // General warm-up and a small realistic allowance for logging, water and equipment adjustments.
  let minutes = express ? 2 : 7;
  let warmups = 0;
  for (const [index, item] of active.entries()) {
    const { slot, targetSets, restSeconds, warmupEnabled } = item;
    const exercise = exercisesMap?.get(slot.primaryExerciseId);
    if (warmupEnabled) {
      // Initial ramp-up takes longer; later warm-ups are exercise-specific, with a short preparatory rest.
      minutes += express ? 1.5 : warmups === 0 ? 4 : 2.5;
      warmups++;
    }
    const repetitions = ((slot.minReps ?? 8) + (slot.maxReps ?? 12)) / 2;
    const setSeconds = exercise?.isTimeBased ? repetitions + 15 : Math.max(45, repetitions * 3 + 15);
    const unilateralFactor = exercise?.isUnilateral ? 1.4 : 1;
    minutes += targetSets * setSeconds * unilateralFactor / 60;
    // All prescribed between-set pauses count. Supersets alternate stations and share part of the rest.
    minutes += Math.max(0, targetSets - 1) * restSeconds / 60 * (slot.supersetWithNext ? 0.65 : 1);
    if (index < active.length - 1) {
      // Recovery after the last set overlaps with collecting weights, setting up and walking to the next station.
      minutes += slot.supersetWithNext ? 0.5 : Math.max(restSeconds / 60, express ? 1 : 2.25);
    }
  }
  return Math.max(5, Math.ceil(minutes + cardioMins));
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

export function getHistoryForExercise(
  exerciseId: string,
  logs: WorkoutLog[],
): LoggedExerciseEntry[] {
  const sortedLogs = [...logs].sort((a, b) => b.finishedAt - a.finishedAt);
  const results: LoggedExerciseEntry[] = [];
  for (const log of sortedLogs) {
    for (const raw of log.entries) {
      if (raw.exerciseId !== exerciseId) continue;
      const entry = workingEntry(raw);
      if (entry.sets.length > 0) {
        results.push({ ...withSessionMode(entry, log),
          plannedWorkSets: entry.plannedWorkSets ?? (log.isPartial === false && (log.lowSleepMode || log.sessionMode === 'express')
            ? entry.sets.length : undefined), finishedAt: entry.finishedAt ?? log.finishedAt });
      }
    }
  }
  return results;
}

export function buildActiveSetsForExercise(params: {
  exercise: Exercise;
  targetSets: number;
  minReps: number;
  maxReps: number;
  nominalTargetSets?: number;
  historyNewestFirst: LoggedExerciseEntry[];
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  displayUnit?: 'kg' | 'lbs';
  comebackMode?: boolean;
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
    startWeightOverrideKg,
  } = params;
  const calibrationProfile = resolveCalibrationProfile({ bodyForm, female });
  const resolvedBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : getReferenceBodyweightKg(calibrationProfile);
  const prog = computeProgressionTarget({
    historyNewestFirst,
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

  let startWeight = startWeightOverrideKg ?? prog.suggestedWeightKg;
  if (comebackMode && historyNewestFirst.length > 0) {
    const custom = hasCustomWeightStep(exercise);
    if (exercise.weightUnit === 'assisted') {
      startWeight = nextWorkingWeight(startWeight, 1, exercise.weightUnit, exercise.stepKg, custom, params.displayUnit ?? 'kg');
    } else if (startWeight > 0) {
      startWeight = roundWorkingWeight(startWeight * 0.9, exercise.weightUnit, exercise.stepKg, custom, params.displayUnit);
    }
  }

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
  displayUnit?: 'kg' | 'lbs';
  comebackMode?: boolean;
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
}): Promise<ActiveWorkout> {
  const {
    template,
    sessionMode = 'normal',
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

  const planTargetSets = template.slots.map((s) => s.targetSets);

  const activeExercises: ActiveExerciseState[] = template.slots.map((slot, idx) => {
    const exercise = exercisesMap.get(slot.primaryExerciseId);
    const { targetSets: effectiveSets, restSeconds: effectiveRest, warmupEnabled } =
      resolveSlotForSessionMode(slot, sessionMode, {
        index: idx,
        planTargetSets,
      });

    const historyNewestFirst = getHistoryForExercise(slot.primaryExerciseId, logs);

    const sets: ActiveSet[] = exercise
      ? buildActiveSetsForExercise({
          exercise,
          targetSets: effectiveSets,
          nominalTargetSets: slot.targetSets,
          minReps: slot.minReps,
          maxReps: slot.maxReps,
          historyNewestFirst,
          userBodyweightKg: resolvedBw,
          female,
          bodyForm: calibrationProfile,
          comebackMode,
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
      slotId: slot.slotId,
      exerciseId: slot.primaryExerciseId,
      targetSets: effectiveSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      restSeconds: effectiveRest,
      warmupEnabled,
      warmupDismissed: false,
      supersetWithNext: slot.supersetWithNext,
      transitionHint: slot.transitionHint,
      sets,
    };
  });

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
  const activeCardio: ActiveCardioEntry[] = (template.cardioBlocks ?? []).map((b, idx) => ({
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
    id: 'current',
    templateId: template.id,
    templateTitle: `${template.code} · ${template.title}`,
    startedAt: Date.now(),
    lowSleepMode: sessionMode === 'low_sleep',
    sessionMode,
    comebackMode,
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

    entries.push({
      exerciseId: item.exerciseId,
      exerciseName,
      primaryMuscle,
      sets: loggedSets,
      plannedWorkSets: item.targetSets,
      bestE1Rm: bestSetE1Rm,
      isPr,
      finishedAt,
      sessionMode: active.sessionMode,
      lowSleepMode: active.lowSleepMode,
      comebackMode: active.comebackMode,
    });
  }

  const plannedSets = active.exercises.reduce((sum, ex) => sum + ex.sets.filter(isWorking).length, 0);
  const isPartial = totalSets > 0 && plannedSets > 0 && totalSets < plannedSets;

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
    templateId: active.templateId,
    templateTitle: active.templateTitle,
    startedAt: active.startedAt,
    finishedAt,
    durationSec,
    lowSleepMode: active.lowSleepMode,
    sessionMode: active.sessionMode,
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
export function swapRemaining(active: ActiveWorkout, index: number, exerciseId: string, sets: ActiveSet[], swapEstimateKg?: number): ActiveWorkout {
  const item = active.exercises[index];
  const done = item.sets.filter(s => s.completed);
  const remaining = item.sets.length - done.length;
  if (!remaining || sets.length < remaining || item.exerciseId === exerciseId) return active;
  const keep = done.length > 0 || Object.keys(item.checkedWarmups ?? {}).length > 0;
  const replacement: ActiveExerciseState = {
    ...item, exerciseId, sets: sets.slice(0, remaining), targetSets: remaining,
    checkedWarmups: undefined, warmupDismissed: false, swapEstimateKg,
  };
  const exercises = [...active.exercises];
  const previous = keep ? [{
    ...item, slotId: item.slotId + ':done:' + (done[0]?.id ?? sets[0].id),
    sets: done, targetSets: done.length, supersetWithNext: false,
  }] : [];
  exercises.splice(index, 1, ...previous, replacement);
  return { ...active, exercises, currentExerciseIndex: index + previous.length };
}
