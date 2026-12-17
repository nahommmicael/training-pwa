import Dexie, { type Table } from 'dexie';
import type {
  ActiveWorkout,
  AppSettings,
  BodyMetric,
  Exercise,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import { SEED_EXERCISES, SEED_TEMPLATES } from './seedPlanV2';

export class GymDatabase extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<WorkoutTemplate, string>;
  activeWorkout!: Table<ActiveWorkout, string>;
  workoutLogs!: Table<WorkoutLog, string>;
  bodyMetrics!: Table<BodyMetric, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('training-partner-db');
    this.version(1).stores({
      exercises: 'id, name, primaryMuscle',
      templates: 'id, order',
      activeWorkout: 'id',
      workoutLogs: 'id, templateId, finishedAt',
      bodyMetrics: 'id, date, createdAt',
      settings: 'id',
    });
  }
}

export const db = new GymDatabase();

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app',
  nextTemplateId: 'torso_a',
  soundEnabled: true,
  workoutsSinceBackup: 0,
  installHintDismissed: false,
};

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    await db.transaction(
      'rw',
      [db.exercises, db.templates, db.settings, db.activeWorkout],
      async () => {
        // Merge system biomechanical metadata into built-in exercises while keeping user's saved setup!
        const existingExercises = await db.exercises.toArray();
        const existingMap = new Map(existingExercises.map((e) => [e.id, e]));

        const mergedSeed = SEED_EXERCISES.map((seedEx) => {
          const prev = existingMap.get(seedEx.id);
          if (!prev) return seedEx;
          return {
            ...seedEx,
            // Preserve user's customized stepKg only if they changed it to a non-default custom exercise,
            // and ALWAYS preserve their saved seat/pad/cable/handle/notes setup!
            setup: {
              ...seedEx.setup,
              ...prev.setup,
            },
          };
        });
        await db.exercises.bulkPut(mergedSeed);

        const templateCount = await db.templates.count();
        if (templateCount === 0) {
          await db.templates.bulkPut(SEED_TEMPLATES);
        }

        const existingSettings = await db.settings.get('app');
        if (!existingSettings) {
          await db.settings.put(DEFAULT_SETTINGS);
        }

        // If an active workout is currently open and has uncompleted 0-kg sets on exercises
        // that have a positive defaultStartKg (from before calibration), upgrade those sets cleanly!
        const active = await db.activeWorkout.get('current');
        if (active) {
          const seedMap = new Map(mergedSeed.map((e) => [e.id, e]));
          let touched = false;
          const patchedExercises = active.exercises.map((exState) => {
            const exMeta = seedMap.get(exState.exerciseId);
            if (
              !exMeta ||
              !exMeta.defaultStartKg ||
              exMeta.defaultStartKg <= 0 ||
              exMeta.weightUnit === 'bodyweight_plus'
            ) {
              return exState;
            }
            const allUncompletedZero = exState.sets.every(
              (s) => !s.completed && s.weightKg === 0,
            );
            if (!allUncompletedZero) return exState;
            touched = true;
            return {
              ...exState,
              sets: exState.sets.map((s) => ({
                ...s,
                weightKg: exMeta.defaultStartKg!,
              })),
            };
          });
          if (touched) {
            await db.activeWorkout.put({
              ...active,
              exercises: patchedExercises,
            });
          }
        }
      },
    );

    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      try {
        await navigator.storage.persist();
      } catch {
        // Ignore if unsupported
      }
    }
  })();

  return seedPromise;
}

export function getNextTemplateIdInQueue(
  currentTemplateId: string,
  templates: WorkoutTemplate[],
): string {
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  if (sorted.length === 0) return currentTemplateId;
  const idx = sorted.findIndex((t) => t.id === currentTemplateId);
  if (idx === -1) return sorted[0].id;
  return sorted[(idx + 1) % sorted.length].id;
}
