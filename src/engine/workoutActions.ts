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
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';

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
    let effectiveSets = slot.targetSets;
    let effectiveRest = slot.restSeconds;

    if (sessionMode === 'low_sleep') {
      effectiveSets = Math.max(1, slot.targetSets - 1);
    } else if (sessionMode === 'express') {
      effectiveSets = slot.warmupEnabled
        ? Math.min(3, slot.targetSets)
        : Math.max(2, slot.targetSets - 1);
      effectiveRest = slot.restSeconds >= 120 ? 90 : 60;
    }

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

  const active: ActiveWorkout = {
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

  const log: WorkoutLog = {
    id: `wl_${finishedAt}`,
    templateId: active.templateId,
    templateTitle: active.templateTitle,
    startedAt: active.startedAt,
    finishedAt,
    durationSec,
    lowSleepMode: active.lowSleepMode,
    sessionMode: active.sessionMode,
    totalVolumeKg: Math.round(totalVolumeKg),
    totalSets,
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

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  workoutLogs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  settings: AppSettings;
}

export async function exportFullBackup(): Promise<void> {
  const [exercises, templates, workoutLogs, bodyMetrics, settings] = await Promise.all([
    db.exercises.toArray(),
    db.templates.toArray(),
    db.workoutLogs.toArray(),
    db.bodyMetrics.toArray(),
    db.settings.get('app'),
  ]);

  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    exercises,
    templates,
    workoutLogs,
    bodyMetrics,
    settings: settings ?? {
      id: 'app',
      nextTemplateId: 'torso_a',
      soundEnabled: true,
      workoutsSinceBackup: 0,
      installHintDismissed: false,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `training-backup-${dateStr}.json`;
  const blob = new Blob([json], { type: 'application/json' });

  let shared = false;
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Trainings-Backup',
          files: [file],
        });
        shared = true;
      }
    } catch {
      // Fall back to download
    }
  }

  if (!shared) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (settings) {
    await db.settings.put({
      ...settings,
      workoutsSinceBackup: 0,
      lastBackupAt: Date.now(),
    });
  }
}

export async function importFullBackup(fileText: string): Promise<void> {
  const data = JSON.parse(fileText) as Partial<BackupPayload>;
  if (
    !data ||
    typeof data.schemaVersion !== 'number' ||
    !Array.isArray(data.exercises) ||
    !Array.isArray(data.templates) ||
    !Array.isArray(data.workoutLogs) ||
    !Array.isArray(data.bodyMetrics)
  ) {
    throw new Error('Ungültige Backup-Datei.');
  }

  await db.transaction(
    'rw',
    [db.exercises, db.templates, db.workoutLogs, db.bodyMetrics, db.settings, db.activeWorkout],
    async () => {
      await db.exercises.clear();
      await db.templates.clear();
      await db.workoutLogs.clear();
      await db.bodyMetrics.clear();
      await db.activeWorkout.clear();

      await db.exercises.bulkPut(data.exercises!);
      await db.templates.bulkPut(data.templates!);
      await db.workoutLogs.bulkPut(data.workoutLogs!);
      await db.bodyMetrics.bulkPut(data.bodyMetrics!);
      if (data.settings) {
        await db.settings.put({
          ...data.settings,
          id: 'app',
          workoutsSinceBackup: 0,
        });
      }
    },
  );
}
