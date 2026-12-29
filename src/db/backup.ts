import { hasCustomWeightStep } from '../engine/progression';
import { SEED_EXERCISES } from './seedPlanV2';
import { normalizeRoutine, normalizeTrainingReminders } from '../engine/reminderPreferences';
import type {
  ActiveWorkout,
  AppSettings,
  BackupV2Payload,
  BodyMetric,
  Exercise,
  ExercisePreference,
  LocalProfile,
  TrainingPlan,
  WorkoutLog,
} from '../types/training';
import { db, DEFAULT_SETTINGS, CURRENT_PLAN_CALIBRATION_VERSION } from './database';
import { convertV1SnapshotToV2, type V1Snapshot } from './migrationV2';

function hasUniqueIds<T extends { id: string }>(items: T[]): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) {
      return false;
    }
    seen.add(item.id);
  }
  return true;
}

export async function buildBackupV2Payload(): Promise<BackupV2Payload> {
  return db.transaction(
    'r',
    [
      db.profiles,
      db.plans,
      db.exercisePrefs,
      db.exercises,
      db.workoutLogs,
      db.bodyMetrics,
      db.activeWorkout,
      db.settings,
    ],
    async () => {
      const rawSettings = await db.settings.get('app');
      const settings = rawSettings ?? DEFAULT_SETTINGS;
      const profiles = await db.profiles.toArray();
      const profile =
        (settings.activeProfileId
          ? profiles.find((p) => p.id === settings.activeProfileId)
          : undefined) ?? profiles[0];

      if (!profile) {
        throw new Error('Kein lokales Profil für Backup gefunden.');
      }

      const [
        rawPlans,
        savedPrefs,
        allExercises,
        allLogs,
        allMetrics,
        activeWorkout,
      ] = await Promise.all([
        db.plans.where('profileId').equals(profile.id).toArray(),
        db.exercisePrefs.where('profileId').equals(profile.id).toArray(),
        db.exercises.toArray(),
        db.workoutLogs.toArray(),
        db.bodyMetrics.toArray(),
        db.activeWorkout.get('current'),
      ]);

      const activePlan =
        rawPlans.find((p) => p.id === profile.activePlanId) ??
        rawPlans.find((p) => p.status === 'active') ??
        rawPlans[0];

      const shouldSyncLiveSettingsToPlan =
        Boolean(rawSettings) &&
        (!rawSettings?.activeProfileId || rawSettings.activeProfileId === profile.id);

      const plans = rawPlans.map((plan) => {
        if (!activePlan || plan.id !== activePlan.id || !shouldSyncLiveSettingsToPlan) {
          return plan;
        }
        return {
          ...plan,
          scheduleState: {
            ...plan.scheduleState,
            nextTemplateId:
              rawSettings!.nextTemplateId ?? plan.scheduleState.nextTemplateId,
            templateQueue:
              rawSettings!.templateQueue ?? plan.scheduleState.templateQueue,
            hasCustomQueue:
              rawSettings!.hasCustomQueue ?? plan.scheduleState.hasCustomQueue,
            planStartDateKey:
              rawSettings!.planStartDateKey ?? plan.scheduleState.planStartDateKey,
            trainingWeekdays:
              rawSettings!.trainingWeekdays ?? plan.scheduleState.trainingWeekdays,
            weeklyOverride:
              rawSettings!.weeklyOverride ?? plan.scheduleState.weeklyOverride,
            postponedDates:
              rawSettings!.postponedDates ?? plan.scheduleState.postponedDates,
            forcedTrainingDates:
              rawSettings!.forcedTrainingDates ??
              plan.scheduleState.forcedTrainingDates,
            preferredFreeWeekdays:
              rawSettings!.preferredFreeWeekdays ??
              plan.scheduleState.preferredFreeWeekdays,
          },
        };
      });

      // Also recover setups edited by older versions which wrote only to exercises.
      const byId = new Map(savedPrefs.map(p => [p.exerciseId, p]));
      for (const ex of allExercises) {
        if (ex.profileId && ex.profileId !== profile.id) continue;
        const old = byId.get(ex.id);
        // Explicit empty setups matter too: restoring a backup taken before the first
        // note must remove a note added later on the same device.
        byId.set(ex.id, { ...old, profileId: profile.id, exerciseId: ex.id,
          stepKgOverride: hasCustomWeightStep(ex) ? ex.stepKg : null,
          setup: ex.setup ?? old?.setup ?? {}, updatedAt: old?.updatedAt ?? profile.createdAt });
      }
      const exercisePrefs = [...byId.values()];
      const customExercises = allExercises.filter(
        (ex) => ex.isCustom && (!ex.profileId || ex.profileId === profile.id),
      );
      const workoutLogs = allLogs.filter(
        (l) => !l.profileId || l.profileId === profile.id,
      );
      const bodyMetrics = allMetrics.filter(
        (m) => !m.profileId || m.profileId === profile.id,
      );
      const profileActiveWorkout =
        activeWorkout &&
        (!activeWorkout.profileId || activeWorkout.profileId === profile.id)
          ? activeWorkout
          : null;

      return {
        format: 'training-backup-v2',
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        profile,
        plans,
        exercisePrefs,
        customExercises,
        workoutLogs,
        bodyMetrics,
        activeWorkout: profileActiveWorkout,
        settings: {
          soundEnabled: settings.soundEnabled,
          soundVolume: settings.soundVolume,
          installHintDismissed: settings.installHintDismissed,
          language: settings.language,
          hapticsEnabled: settings.hapticsEnabled ?? DEFAULT_SETTINGS.hapticsEnabled,
          weightUnit: settings.weightUnit ?? 'kg',
          supplementRoutine: settings.supplementRoutine,
          trainingReminders: settings.trainingReminders,
          trackedMeasures: settings.trackedMeasures
            ? [...settings.trackedMeasures]
            : undefined,
          preferredFreeWeekdays:
            settings.preferredFreeWeekdays ??
            activePlan?.scheduleState.preferredFreeWeekdays,
        },
      };
    },
  );
}

export async function exportFullBackup(): Promise<void> {
  const payload = await buildBackupV2Payload();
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

  const settings = await db.settings.get('app');
  if (settings) {
    await db.settings.update('app', {
      workoutsSinceBackup: 0,
      lastBackupAt: Date.now(),
    });
  }
}

export async function importFullBackup(
  fileText: string,
  options?: { allowOverwriteActiveWorkout?: boolean; restoreOnlyIfEmpty?: boolean },
): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(fileText);
  } catch {
    throw new Error('Ungültige JSON-Backup-Datei.');
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Ungültige Backup-Datei.');
  }

  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;

  if (version !== 1 && version !== 2) {
    throw new Error('Nicht unterstützte Backup-Version.');
  }

  if (options?.restoreOnlyIfEmpty && version !== 2) throw new Error('Unsupported automatic backup');

  let profileToWrite: LocalProfile;
  let plansToWrite: TrainingPlan[];
  let prefsToWrite: ExercisePreference[];
  let customExercisesToWrite: Exercise[];
  let logsToWrite: WorkoutLog[];
  let metricsToWrite: BodyMetric[];
  let activeWorkoutToWrite: ActiveWorkout | null;
  let restoredSettings: Pick<
    AppSettings,
    | 'soundEnabled'
    | 'soundVolume'
    | 'installHintDismissed'
    | 'language'
    | 'hapticsEnabled'
    | 'weightUnit'
    | 'supplementRoutine'
    | 'trainingReminders'
    | 'trackedMeasures'
    | 'preferredFreeWeekdays'
  >;

  if (version === 1) {
    const v1 = obj as Partial<V1Snapshot> & { schemaVersion: number };
    if (
      !Array.isArray(v1.exercises) ||
      !Array.isArray(v1.templates) ||
      !Array.isArray(v1.workoutLogs) ||
      !Array.isArray(v1.bodyMetrics)
    ) {
      throw new Error('Ungültige v1-Backup-Datei.');
    }
    if (
      !hasUniqueIds(v1.exercises) ||
      !hasUniqueIds(v1.templates) ||
      !hasUniqueIds(v1.workoutLogs) ||
      !hasUniqueIds(v1.bodyMetrics)
    ) {
      throw new Error('Backup enthält doppelte IDs.');
    }

    const converted = convertV1SnapshotToV2({
      exercises: v1.exercises,
      templates: v1.templates,
      workoutLogs: v1.workoutLogs,
      bodyMetrics: v1.bodyMetrics,
      activeWorkout: v1.activeWorkout ?? null,
      settings: v1.settings ?? null,
    });

    profileToWrite = converted.profile;
    plansToWrite = [converted.plan];
    prefsToWrite = converted.exercisePrefs;
    customExercisesToWrite = converted.exercises.filter((e) => e.isCustom);
    logsToWrite = converted.workoutLogs;
    metricsToWrite = converted.bodyMetrics;
    activeWorkoutToWrite = converted.activeWorkout;
    restoredSettings = {
      soundEnabled: converted.settings.soundEnabled,
      soundVolume: converted.settings.soundVolume,
      installHintDismissed: converted.settings.installHintDismissed,
      language: converted.settings.language,
      hapticsEnabled:
        converted.settings.hapticsEnabled ?? DEFAULT_SETTINGS.hapticsEnabled,
      weightUnit: converted.settings.weightUnit === 'lbs' ? 'lbs' : 'kg',
      supplementRoutine: converted.settings.supplementRoutine,
      trainingReminders: converted.settings.trainingReminders,
      trackedMeasures: converted.settings.trackedMeasures,
      preferredFreeWeekdays: converted.settings.preferredFreeWeekdays,
    };
  } else {
    const v2 = obj as Partial<BackupV2Payload>;
    if (
      v2.format !== 'training-backup-v2' ||
      !v2.profile ||
      typeof v2.profile.id !== 'string' ||
      !v2.profile.id ||
      !Array.isArray(v2.plans) ||
      !Array.isArray(v2.exercisePrefs) ||
      !Array.isArray(v2.customExercises) ||
      !Array.isArray(v2.workoutLogs) ||
      !Array.isArray(v2.bodyMetrics)
    ) {
      throw new Error('Ungültige v2-Backup-Datei.');
    }
    if (
      !hasUniqueIds(v2.plans) ||
      !hasUniqueIds(v2.customExercises) ||
      !hasUniqueIds(v2.workoutLogs) ||
      !hasUniqueIds(v2.bodyMetrics)
    ) {
      throw new Error('Backup enthält doppelte IDs.');
    }
    if (v2.plans.some((p) => p.profileId !== v2.profile!.id)) {
      throw new Error('Backup enthält inkonsistente Profil-Verweise.');
    }

    profileToWrite = { ...v2.profile, workoutsSinceBackup: 0 };
    plansToWrite = v2.plans;
    prefsToWrite = v2.exercisePrefs.map((p) => ({
      ...p,
      profileId: profileToWrite.id,
    }));
    customExercisesToWrite = v2.customExercises.map((e) => ({
      ...e,
      isCustom: true,
      profileId: profileToWrite.id,
    }));
    logsToWrite = v2.workoutLogs.map((l) => ({
      ...l,
      profileId: profileToWrite.id,
    }));
    metricsToWrite = v2.bodyMetrics.map((m) => ({
      ...m,
      profileId: profileToWrite.id,
    }));
    activeWorkoutToWrite = v2.activeWorkout
      ? { ...v2.activeWorkout, id: 'current', profileId: profileToWrite.id }
      : null;
    restoredSettings = {
      soundEnabled: v2.settings?.soundEnabled ?? true,
      soundVolume: v2.settings?.soundVolume ?? 0.45,
      installHintDismissed: v2.settings?.installHintDismissed ?? false,
      language:
        v2.settings?.language === 'de' || v2.settings?.language === 'en'
          ? v2.settings.language
          : undefined,
      weightUnit: v2.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
      supplementRoutine: v2.settings?.supplementRoutine === undefined ? undefined : normalizeRoutine(v2.settings.supplementRoutine),
      trainingReminders: v2.settings?.trainingReminders === undefined ? undefined : normalizeTrainingReminders(v2.settings.trainingReminders),
      hapticsEnabled:
        typeof v2.settings?.hapticsEnabled === 'boolean'
          ? v2.settings.hapticsEnabled
          : DEFAULT_SETTINGS.hapticsEnabled,
      trackedMeasures: Array.isArray(v2.settings?.trackedMeasures)
        ? [...v2.settings.trackedMeasures]
        : undefined,
      preferredFreeWeekdays: Array.isArray(v2.settings?.preferredFreeWeekdays)
        ? [...v2.settings.preferredFreeWeekdays]
        : undefined,
    };
  }

  await db.transaction(
    'rw',
    [
      db.profiles,
      db.plans,
      db.exercisePrefs,
      db.exercises,
      db.templates,
      db.workoutLogs,
      db.bodyMetrics,
      db.activeWorkout,
      db.settings,
    ],
    async () => {
      const currentActive = await db.activeWorkout.get('current');
      if (currentActive && !options?.allowOverwriteActiveWorkout) {
        throw new Error(
          'Bitte beende oder verwirf zuerst dein laufendes Workout, bevor du ein Backup lädst.',
        );
      }

      if (options?.restoreOnlyIfEmpty) {
        const [logs, metrics, profiles] = await Promise.all([db.workoutLogs.count(), db.bodyMetrics.count(), db.profiles.toArray()]);
        if (logs || metrics || currentActive || profiles.some(profile => profile.onboardingCompletedAt)) return;
        // Avoid retaining the anonymous seed profile alongside the recovered profile.
        await db.profiles.clear();
        await db.plans.clear();
        await db.exercisePrefs.clear();
      }
      const targetProfileId = profileToWrite.id;

      await db.plans.where('profileId').equals(targetProfileId).delete();
      await db.exercisePrefs
        .where('profileId')
        .equals(targetProfileId)
        .delete();

      const oldCustomIds = (await db.exercises.toArray())
        .filter((e) => e.isCustom && (!e.profileId || e.profileId === targetProfileId))
        .map((e) => e.id);
      if (oldCustomIds.length > 0) await db.exercises.bulkDelete(oldCustomIds);

      const oldLogIds = (await db.workoutLogs.toArray())
        .filter((l) => !l.profileId || l.profileId === targetProfileId)
        .map((l) => l.id);
      if (oldLogIds.length > 0) await db.workoutLogs.bulkDelete(oldLogIds);

      const oldMetricIds = (await db.bodyMetrics.toArray())
        .filter((m) => !m.profileId || m.profileId === targetProfileId)
        .map((m) => m.id);
      if (oldMetricIds.length > 0) await db.bodyMetrics.bulkDelete(oldMetricIds);

      await db.profiles.put(profileToWrite);
      if (plansToWrite.length > 0) await db.plans.bulkPut(plansToWrite);
      if (prefsToWrite.length > 0) await db.exercisePrefs.bulkPut(prefsToWrite);
      if (customExercisesToWrite.length > 0) {
        await db.exercises.bulkPut(customExercisesToWrite);
      }
      // Before first seed the catalog may be absent. seedDatabase also reads these prefs.
      const restored = new Map(prefsToWrite.map(pref => [pref.exerciseId, pref]));
      const defaults = new Map(SEED_EXERCISES.map(ex => [ex.id, ex.stepKg]));
      for (const exercise of await db.exercises.toArray()) {
        const pref = restored.get(exercise.id);
        if (!pref) continue;
        const step = pref.stepKgOverride;
        const custom = typeof step === 'number' && Number.isFinite(step) && step > 0;
        const stepKg = custom ? step : step === null ? defaults.get(exercise.id) : undefined;
        const patch = !exercise.isCustom && stepKg ? { stepKg, customWeightStep: custom } : {};
        await db.exercises.update(exercise.id, { ...patch, setup: pref.setup });
      }
      if (logsToWrite.length > 0) await db.workoutLogs.bulkPut(logsToWrite);
      if (metricsToWrite.length > 0) await db.bodyMetrics.bulkPut(metricsToWrite);

      if (activeWorkoutToWrite) {
        await db.activeWorkout.put(activeWorkoutToWrite);
      } else {
        await db.activeWorkout.delete('current');
      }

      // Sync Phase-1 compatibility bridge (`templates` & `settings`)
      const activePlan =
        plansToWrite.find((p) => p.id === profileToWrite.activePlanId) ??
        plansToWrite.find((p) => p.status === 'active') ??
        plansToWrite[0];

      const effectivePreferredFreeWeekdays =
        restoredSettings.preferredFreeWeekdays ??
        (Array.isArray(activePlan?.scheduleState.preferredFreeWeekdays)
          ? [...activePlan.scheduleState.preferredFreeWeekdays]
          : undefined);

      if (activePlan) {
        if (
          effectivePreferredFreeWeekdays &&
          !activePlan.scheduleState.preferredFreeWeekdays
        ) {
          await db.plans.put({
            ...activePlan,
            scheduleState: {
              ...activePlan.scheduleState,
              preferredFreeWeekdays: [...effectivePreferredFreeWeekdays],
            },
          });
        }
        await db.templates.clear();
        await db.templates.bulkPut(activePlan.units);
      }

      const previousSettings = await db.settings.get('app');
      await db.settings.put({
        ...DEFAULT_SETTINGS,
        activeProfileId: targetProfileId,
        language: restoredSettings.language,
        trackedMeasures: restoredSettings.trackedMeasures,
        nextTemplateId:
          activePlan?.scheduleState.nextTemplateId ?? DEFAULT_SETTINGS.nextTemplateId,
        templateQueue:
          activePlan?.scheduleState.templateQueue ?? DEFAULT_SETTINGS.templateQueue,
        hasCustomQueue: activePlan?.scheduleState.hasCustomQueue,
        planStartDateKey: activePlan?.scheduleState.planStartDateKey,
        trainingWeekdays: activePlan?.scheduleState.trainingWeekdays,
        weeklyOverride: activePlan?.scheduleState.weeklyOverride,
        postponedDates: activePlan?.scheduleState.postponedDates ?? [],
        forcedTrainingDates: activePlan?.scheduleState.forcedTrainingDates ?? [],
        preferredFreeWeekdays: effectivePreferredFreeWeekdays,
        soundEnabled: restoredSettings.soundEnabled,
        soundVolume: restoredSettings.soundVolume,
        hapticsEnabled: restoredSettings.hapticsEnabled,
        weightUnit: restoredSettings.weightUnit,
        supplementRoutine: restoredSettings.supplementRoutine ?? previousSettings?.supplementRoutine,
        trainingReminders: restoredSettings.trainingReminders ?? previousSettings?.trainingReminders,
        planCalibrationVersion: options?.restoreOnlyIfEmpty ? CURRENT_PLAN_CALIBRATION_VERSION : previousSettings?.planCalibrationVersion,
        installHintDismissed: restoredSettings.installHintDismissed,
        workoutsSinceBackup: 0,
        creatineStartDate: profileToWrite.creatineStartDate,
      });
    },
  );
}
