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

export const CURRENT_PLAN_CALIBRATION_VERSION = 2;

function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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
  templateQueue: ['torso_a', 'limbs_a', 'torso_b', 'limbs_b'],
  planStartDateKey: getLocalTodayKey(),
  planCalibrationVersion: CURRENT_PLAN_CALIBRATION_VERSION,
  soundEnabled: true,
  soundVolume: 0.75,
  workoutsSinceBackup: 0,
  installHintDismissed: false,
  postponedDates: [],
  forcedTrainingDates: [],
};

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    await db.transaction(
      'rw',
      [db.exercises, db.templates, db.settings, db.activeWorkout, db.workoutLogs],
      async () => {
        // Merge system biomechanical metadata into built-in exercises while keeping user's saved setup!
        const existingExercises = await db.exercises.toArray();
        const existingMap = new Map(existingExercises.map((e) => [e.id, e]));

        const mergedSeed = SEED_EXERCISES.map((seedEx) => {
          const prev = existingMap.get(seedEx.id);
          if (!prev) return seedEx;
          return {
            ...seedEx,
            setup: {
              ...seedEx.setup,
              ...prev.setup,
            },
          };
        });
        await db.exercises.bulkPut(mergedSeed);

        const existingSettings = await db.settings.get('app');
        const existingTemplates = await db.templates.toArray();

        if (existingTemplates.length === 0) {
          await db.templates.bulkPut(SEED_TEMPLATES);
        } else if (
          (existingSettings?.planCalibrationVersion ?? 0) <
          CURRENT_PLAN_CALIBRATION_VERSION
        ) {
          // Non-destructively upgrade calibrated sets/reps/rest/minutes while preserving user's permanent exercise swaps
          const existingTplMap = new Map(existingTemplates.map((t) => [t.id, t]));
          const upgradedTemplates = SEED_TEMPLATES.map((seedTpl) => {
            const prevTpl = existingTplMap.get(seedTpl.id);
            if (!prevTpl) return seedTpl;
            const prevSlotsMap = new Map(prevTpl.slots.map((s) => [s.slotId, s]));
            return {
              ...seedTpl,
              slots: seedTpl.slots.map((seedSlot) => {
                const prevSlot = prevSlotsMap.get(seedSlot.slotId);
                if (!prevSlot) return seedSlot;
                return {
                  ...seedSlot,
                  primaryExerciseId: prevSlot.primaryExerciseId,
                  alternativeExerciseIds: prevSlot.alternativeExerciseIds,
                };
              }),
            };
          });
          await db.templates.bulkPut(upgradedTemplates);
        }

        const todayKey = getLocalTodayKey();
        if (!existingSettings) {
          await db.settings.put({
            ...DEFAULT_SETTINGS,
            planStartDateKey: todayKey,
          });
        } else {
          const needsSettingsUpdate =
            !existingSettings.planStartDateKey ||
            !existingSettings.templateQueue ||
            existingSettings.templateQueue.length === 0 ||
            (existingSettings.planCalibrationVersion ?? 0) <
              CURRENT_PLAN_CALIBRATION_VERSION;

          if (needsSettingsUpdate) {
            let earliestKey = existingSettings.planStartDateKey ?? todayKey;
            if (!existingSettings.planStartDateKey) {
              const allLogs = await db.workoutLogs.toArray();
              for (const l of allLogs) {
                const d = new Date(l.finishedAt);
                const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                if (k < earliestKey) earliestKey = k;
              }
              for (const p of existingSettings.postponedDates ?? []) {
                if (p < earliestKey) earliestKey = p;
              }
            }

            const orderedIds = SEED_TEMPLATES.map((t) => t.id);
            const nextIdx = orderedIds.indexOf(existingSettings.nextTemplateId);
            const fallbackQueue =
              nextIdx > 0
                ? [...orderedIds.slice(nextIdx), ...orderedIds.slice(0, nextIdx)]
                : orderedIds;

            await db.settings.put({
              ...existingSettings,
              planStartDateKey: earliestKey,
              templateQueue:
                existingSettings.templateQueue && existingSettings.templateQueue.length > 0
                  ? existingSettings.templateQueue
                  : fallbackQueue,
              planCalibrationVersion: CURRENT_PLAN_CALIBRATION_VERSION,
            });
          }
        }

        // If an active workout is currently open and has uncompleted 0-kg sets on exercises
        // that have a positive defaultStartKg, upgrade those sets cleanly!
        const active = await db.activeWorkout.get('current');
        if (active) {
          const seedMap = new Map(mergedSeed.map((e) => [e.id, e]));
          let touched = false;
          const patchedExercises = active.exercises.map((exState) => {
            const exMeta = seedMap.get(exState.exerciseId);
            if (!exMeta || !exMeta.defaultStartKg || exMeta.defaultStartKg <= 0) {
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
