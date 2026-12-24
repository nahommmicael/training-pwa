import { db } from '../db/database';
import {
  calculateE1Rm,
  calculateEffectiveLoadKg,
  computeProgressionTarget,
  roundToStep,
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
): { targetSets: number; restSeconds: number } {
  const baseSets = Math.max(0, slot.targetSets);
  const baseRest = Math.max(0, slot.restSeconds);

  if (sessionMode === 'low_sleep') {
    return {
      targetSets: baseSets > 0 ? Math.max(1, baseSets - 1) : 0,
      restSeconds: baseRest,
    };
  }

  if (sessionMode === 'express') {
    const expressSets = slot.warmupEnabled
      ? Math.min(3, baseSets)
      : baseSets > 2
        ? baseSets - 1
        : baseSets;
    const expressRestCap = baseRest >= 120 ? 90 : 60;
    return {
      targetSets: expressSets,
      restSeconds: Math.min(baseRest, expressRestCap),
    };
  }

  return {
    targetSets: baseSets,
    restSeconds: baseRest,
  };
}

export function estimateWorkoutMinutes(
  slots: Array<Pick<TemplateSlot, 'targetSets' | 'restSeconds' | 'warmupEnabled'>>,
  sessionMode: SessionMode = 'normal',
): number {
  if (slots.length === 0) return 0;

  let mins = 0;
  for (const slot of slots) {
    const { targetSets, restSeconds } = resolveSlotForSessionMode(
      slot,
      sessionMode,
    );
    if (targetSets <= 0) continue;

    const workAndSetupMin =
      (slot.warmupEnabled ? 3.5 : 2.0) + targetSets * 0.85;
    const restTotalMin = Math.max(0, targetSets - 1) * (restSeconds / 60);
    mins += workAndSetupMin + restTotalMin;
  }

  return Math.max(5, Math.round(mins / 5) * 5);
}

export function getLatestUserBodyweightKg(metrics: BodyMetric[]): number {
  const withWeight = [...metrics]
    .filter((m) => typeof m.weightKg === 'number' && m.weightKg > 35)
    .sort((a, b) => b.date.localeCompare(a.date));
  return withWeight[0]?.weightKg ?? 80;
}

export function getHistoryForExercise(
  exerciseId: string,
  logs: WorkoutLog[],
): LoggedExerciseEntry[] {
  const sortedLogs = [...logs].sort((a, b) => b.finishedAt - a.finishedAt);
  const results: LoggedExerciseEntry[] = [];
  for (const log of sortedLogs) {
    for (const entry of log.entries) {
      if (entry.exerciseId === exerciseId && entry.sets.length > 0) {
        results.push(entry);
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
  historyNewestFirst: LoggedExerciseEntry[];
  userBodyweightKg?: number;
  comebackMode?: boolean;
}): ActiveSet[] {
  const {
    exercise,
    targetSets,
    minReps,
    maxReps,
    historyNewestFirst,
    userBodyweightKg = 80,
    comebackMode = false,
  } = params;
  const prog = computeProgressionTarget({
    historyNewestFirst,
    targetSets,
    minReps,
    maxReps,
    stepKg: exercise.stepKg,
    weightUnit: exercise.weightUnit,
    defaultStartKg: exercise.defaultStartKg,
    userBodyweightKg,
  });

  let startWeight = prog.suggestedWeightKg;
  if (comebackMode && historyNewestFirst.length > 0) {
    if (exercise.weightUnit === 'assisted') {
      startWeight = roundToStep(startWeight + exercise.stepKg, exercise.stepKg);
    } else if (startWeight > 0) {
      startWeight = Math.max(
        exercise.stepKg,
        roundToStep(startWeight * 0.9, exercise.stepKg),
      );
    }
  }

  const sets: ActiveSet[] = [];
  for (let i = 0; i < targetSets; i++) {
    sets.push({
      id: `s_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      weightKg: startWeight,
      reps: prog.suggestedReps,
      completed: false,
      rir: 'optimal',
    });
  }
  return sets;
}

export async function startWorkoutFromTemplate(params: {
  template: WorkoutTemplate;
  sessionMode?: SessionMode;
  comebackMode?: boolean;
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  userBodyweightKg?: number;
}): Promise<ActiveWorkout> {
  const {
    template,
    sessionMode = 'normal',
    comebackMode = false,
    exercisesMap,
    logs,
    userBodyweightKg = 80,
  } = params;

  const activeExercises: ActiveExerciseState[] = template.slots.map((slot) => {
    const exercise = exercisesMap.get(slot.primaryExerciseId);
    const { targetSets: effectiveSets, restSeconds: effectiveRest } =
      resolveSlotForSessionMode(slot, sessionMode);

    const historyNewestFirst = getHistoryForExercise(slot.primaryExerciseId, logs);

    const sets: ActiveSet[] = exercise
      ? buildActiveSetsForExercise({
          exercise,
          targetSets: effectiveSets,
          minReps: slot.minReps,
          maxReps: slot.maxReps,
          historyNewestFirst,
          userBodyweightKg,
          comebackMode,
        })
      : Array.from({ length: effectiveSets }, (_, i) => ({
          id: `s_${Date.now()}_${i}`,
          weightKg: 0,
          reps: slot.minReps,
          completed: false,
          rir: 'optimal',
        }));

    return {
      slotId: slot.slotId,
      exerciseId: slot.primaryExerciseId,
      targetSets: effectiveSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      restSeconds: effectiveRest,
      warmupEnabled: slot.warmupEnabled,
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
    restTimer: null,
  };

  await db.activeWorkout.put(active);
  return active;
}

export function computeSetVolumeKg(params: {
  weightKg: number;
  reps: number;
  exercise?: Exercise;
  userBodyweightKg?: number;
}): number {
  const { weightKg, reps, exercise, userBodyweightKg = 80 } = params;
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
    const completedSets = item.sets.filter((s) => s.completed && s.reps > 0);
    if (completedSets.length === 0) continue;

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
              }),
            ),
          ),
      ),
    );

    let bestSetE1Rm = 0;
    let bestSetWeight = 0;
    let bestSetReps = 0;

    const loggedSets = completedSets.map((s) => {
      const e1 = calculateE1Rm(s.weightKg, s.reps, {
        weightUnit: ex?.weightUnit,
        userBodyweightKg,
        bodyweightFactor: ex?.bodyweightFactor,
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
      return {
        weightKg: s.weightKg,
        reps: s.reps,
        rir: s.rir,
      };
    });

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
      bestE1Rm: bestSetE1Rm,
      isPr,
    });
  }

  const plannedSets = active.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const isPartial = totalSets > 0 && plannedSets > 0 && totalSets < plannedSets;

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
      if (entries.length > 0) {
        await db.workoutLogs.put(log);
      }
      await db.activeWorkout.delete('current');
      const updatedOverride = settings.weeklyOverride
        ? {
            ...settings.weeklyOverride,
            dayTemplates: settings.weeklyOverride.dayTemplates
              ? Object.fromEntries(
                  Object.entries(settings.weeklyOverride.dayTemplates).filter(
                    ([k]) => k !== (() => {
                      const d = new Date(finishedAt);
                      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    })(),
                  ),
                )
              : undefined,
          }
        : undefined;

      await db.settings.put({
        ...settings,
        nextTemplateId: entries.length > 0 ? nextTemplateId : settings.nextTemplateId,
        templateQueue: entries.length > 0 ? nextQueue : settings.templateQueue,
        hasCustomQueue: entries.length > 0 ? true : settings.hasCustomQueue,
        weeklyOverride: entries.length > 0 ? updatedOverride : settings.weeklyOverride,
        workoutsSinceBackup:
          entries.length > 0
            ? settings.workoutsSinceBackup + 1
            : settings.workoutsSinceBackup,
      });
    },
  );

  return { log, prs };
}

export {
  exportFullBackup,
  importFullBackup,
} from '../db/backup';
