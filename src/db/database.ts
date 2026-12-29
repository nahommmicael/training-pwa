import Dexie, { type Table } from 'dexie';
import type {
  ActiveWorkout,
  AppSettings,
  BodyMetric,
  Exercise,
  ExercisePreference,
  LocalProfile,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import { convertV1SnapshotToV2 } from './migrationV2';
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
  profiles!: Table<LocalProfile, string>;
  plans!: Table<TrainingPlan, string>;
  exercisePrefs!: Table<ExercisePreference, [string, string]>;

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

    this.version(2)
      .stores({
        exercises: 'id, name, primaryMuscle, profileId',
        templates: 'id, order',
        activeWorkout: 'id',
        workoutLogs: 'id, templateId, finishedAt, profileId, planId',
        bodyMetrics: 'id, date, createdAt, profileId',
        settings: 'id',
        profiles: 'id',
        plans: 'id, profileId, status, updatedAt',
        exercisePrefs: '[profileId+exerciseId], profileId, exerciseId',
      })
      .upgrade(async (tx) => {
        const [
          exercises,
          templates,
          workoutLogs,
          bodyMetrics,
          activeWorkout,
          settings,
        ] = await Promise.all([
          tx.table<Exercise, string>('exercises').toArray(),
          tx.table<WorkoutTemplate, string>('templates').toArray(),
          tx.table<WorkoutLog, string>('workoutLogs').toArray(),
          tx.table<BodyMetric, string>('bodyMetrics').toArray(),
          tx.table<ActiveWorkout, string>('activeWorkout').get('current'),
          tx.table<AppSettings, string>('settings').get('app'),
        ]);

        const converted = convertV1SnapshotToV2({
          exercises,
          templates,
          workoutLogs,
          bodyMetrics,
          activeWorkout: activeWorkout ?? null,
          settings: settings ?? null,
        });

        await tx.table<LocalProfile, string>('profiles').put(converted.profile);
        await tx.table<TrainingPlan, string>('plans').put(converted.plan);
        if (converted.exercisePrefs.length > 0) {
          await tx
            .table<ExercisePreference, [string, string]>('exercisePrefs')
            .bulkPut(converted.exercisePrefs);
        }
        if (converted.exercises.length > 0) {
          await tx.table<Exercise, string>('exercises').bulkPut(converted.exercises);
        }
        if (converted.workoutLogs.length > 0) {
          await tx
            .table<WorkoutLog, string>('workoutLogs')
            .bulkPut(converted.workoutLogs);
        }
        if (converted.bodyMetrics.length > 0) {
          await tx
            .table<BodyMetric, string>('bodyMetrics')
            .bulkPut(converted.bodyMetrics);
        }
        if (converted.activeWorkout) {
          await tx
            .table<ActiveWorkout, string>('activeWorkout')
            .put(converted.activeWorkout);
        }
        await tx.table<AppSettings, string>('settings').put(converted.settings);
      });
    // Enforce the cache boundary for untyped backup imports and sync writes too.
    const checkSource = (source: unknown) => {
      if (source === 'apple_health') throw new Error('Health samples belong in the local health cache');
    };
    this.bodyMetrics.hook('creating', (_, row) => checkSource(row.source));
    this.bodyMetrics.hook('updating', changes => { if ('source' in changes) checkSource(changes.source); });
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
  soundVolume: 0.45,
  hapticsEnabled: true,
  weightUnit: 'kg',
  workoutsSinceBackup: 0,
  installHintDismissed: false,
  postponedDates: [],
  forcedTrainingDates: [],
};

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = seedDatabase(db).catch((error) => {
    seedPromise = null;
    throw error;
  });
  return seedPromise;
}

export async function seedDatabase(db: GymDatabase): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.exercises,
      db.exercisePrefs,
      db.templates,
      db.settings,
      db.activeWorkout,
      db.workoutLogs,
      db.profiles,
      db.plans,
      db.bodyMetrics,
    ],
    async () => {
      // Non-destructively sync built-in seed exercises on fresh & existing devices:
      // - Missing seed exercises are added automatically.
      // - Saved user setup is preserved.
      // - Existing user-created custom exercises are never modified or deleted.
      const existingExercises = await db.exercises.toArray();
      const existingMap = new Map(existingExercises.map((e) => [e.id, e]));

      const owner = (await db.settings.get('app'))?.activeProfileId;
      const prefs = owner ? await db.exercisePrefs.where('profileId').equals(owner).toArray() : [];
      const preferences = new Map(prefs.map(p => [p.exerciseId, p]));
      const mergedSeed = SEED_EXERCISES.flatMap((seedEx) => {
        const prev = existingMap.get(seedEx.id);
        const pref = preferences.get(seedEx.id);
        if (!prev) {
          const step = pref?.stepKgOverride;
          return [{
            ...seedEx, setup: pref?.setup ?? seedEx.setup,
            ...(step && Number.isFinite(step) && step > 0 ? { stepKg: step, customWeightStep: true } : {}),
          }];
        }
        if (prev.isCustom) return [];
        return [
          {
            ...seedEx,
            ...(prev.customWeightStep || (prev.customWeightStep === undefined && prev.stepKg > 0 && prev.stepKg !== seedEx.stepKg)
              ? { stepKg: prev.stepKg, customWeightStep: true } : {}),
            setup: prev.setup ?? pref?.setup ?? seedEx.setup,
          },
        ];
      });
      if (mergedSeed.length > 0) {
        await db.exercises.bulkPut(mergedSeed);
      }

      const existingSettings = await db.settings.get('app');
      const existingTemplates = await db.templates.toArray();

      if (existingTemplates.length === 0) {
        await db.templates.bulkPut(SEED_TEMPLATES);
      } else if (
        (existingSettings?.planCalibrationVersion ?? 0) < CURRENT_PLAN_CALIBRATION_VERSION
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
      let activeSettings = existingSettings;
      if (!existingSettings) {
        activeSettings = {
          ...DEFAULT_SETTINGS,
          planStartDateKey: todayKey,
        };
        await db.settings.put(activeSettings);
      } else {
        const needsSettingsUpdate =
          !existingSettings.planStartDateKey ||
          !existingSettings.templateQueue ||
          existingSettings.templateQueue.length === 0 ||
          (existingSettings.planCalibrationVersion ?? 0) < CURRENT_PLAN_CALIBRATION_VERSION;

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

          activeSettings = {
            ...existingSettings,
            planStartDateKey: earliestKey,
            templateQueue:
              existingSettings.templateQueue && existingSettings.templateQueue.length > 0
                ? existingSettings.templateQueue
                : fallbackQueue,
            planCalibrationVersion: CURRENT_PLAN_CALIBRATION_VERSION,
          };
          await db.settings.put(activeSettings);
        }
      }

      // Ensure v2 profile & initial plan exist on fresh installs (idempotent)
      const existingProfiles = await db.profiles.toArray();
      if (existingProfiles.length === 0) {
        const currentTemplates = await db.templates.toArray();
        const currentLogs = await db.workoutLogs.toArray();
        const currentMetrics = await db.bodyMetrics.toArray();
        const currentActive = await db.activeWorkout.get('current');
        const converted = convertV1SnapshotToV2({
          exercises: existingExercises,
          templates: currentTemplates,
          workoutLogs: currentLogs,
          bodyMetrics: currentMetrics,
          activeWorkout: currentActive ?? null,
          settings: activeSettings ?? null,
        });
        await db.profiles.put(converted.profile);
        await db.plans.put(converted.plan);
        await db.settings.put(converted.settings);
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

// Keep the exercise used by the workout UI and the profile backup record in one commit.
export async function saveExerciseSetup(exerciseId: string, patch: Partial<Exercise['setup']>) {
  await db.transaction('rw', [db.settings, db.profiles, db.exercises, db.exercisePrefs], async () => {
    const exercise = await db.exercises.get(exerciseId);
    if (!exercise) throw new Error('Missing exercise');
    const profileId = (await db.settings.get('app'))?.activeProfileId ?? (await db.profiles.toCollection().first())?.id;
    const setup = { ...exercise.setup, ...patch };
    await db.exercises.update(exerciseId, { setup });
    if (profileId) {
      const prev = await db.exercisePrefs.get([profileId, exerciseId]);
      await db.exercisePrefs.put({ ...prev, profileId, exerciseId, setup, updatedAt: Date.now() });
    }
  });
}
