import type {
  ActiveWorkout,
  AppSettings,
  BodyMetric,
  EquipmentSetup,
  Exercise,
  ExercisePreference,
  LocalProfile,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import { SEED_EXERCISES, SEED_TEMPLATES } from './seedPlanV2';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function hasNonEmptySetup(setup?: EquipmentSetup): boolean {
  if (!setup) return false;
  return Boolean(
    setup.seat?.trim() ||
      setup.pad?.trim() ||
      setup.cable?.trim() ||
      setup.handle?.trim() ||
      setup.notes?.trim() || setup.plateBase,
  );
}

export function cloneUnitsWithFreshIds(
  units: WorkoutTemplate[],
): WorkoutTemplate[] {
  return units.map((unit) => ({
    ...unit,
    id: generateUuid(),
    slots: unit.slots.map((slot) => ({
      ...slot,
      slotId: generateUuid(),
      alternativeExerciseIds: [...slot.alternativeExerciseIds],
    })),
  }));
}

export function createPlanCopyFromTemplate(params: {
  profileId: string;
  name: string;
  sourceTemplateKey: TrainingPlan['sourceTemplateKey'];
  sourceTemplateVersion?: number;
  splitRule: TrainingPlan['splitRule'];
  units: WorkoutTemplate[];
  cyclePositionIds?: string[];
  trainingWeekdays?: number[];
  status?: TrainingPlan['status'];
  now?: number;
}): TrainingPlan {
  const now = params.now ?? Date.now();
  const clonedUnits = cloneUnitsWithFreshIds(params.units);
  const unitIdMap = new Map<string, string>();
  params.units.forEach((orig, idx) => {
    unitIdMap.set(orig.id, clonedUnits[idx].id);
  });

  const cyclePositionIds =
    params.cyclePositionIds && params.cyclePositionIds.length > 0
      ? params.cyclePositionIds.map((id) => unitIdMap.get(id) ?? id)
      : clonedUnits.map((u) => u.id);

  const firstUnitId = cyclePositionIds[0] ?? clonedUnits[0]?.id ?? '';

  return {
    id: generateUuid(),
    profileId: params.profileId,
    name: params.name,
    status: params.status ?? 'active',
    revision: 1,
    sourceTemplateKey: params.sourceTemplateKey,
    sourceTemplateVersion: params.sourceTemplateVersion,
    splitRule: params.splitRule,
    units: clonedUnits,
    cyclePositionIds,
    scheduleState: {
      nextTemplateId: firstUnitId,
      templateQueue: [...cyclePositionIds],
      hasCustomQueue: false,
      trainingWeekdays: params.trainingWeekdays
        ? [...params.trainingWeekdays]
        : undefined,
      postponedDates: [],
      forcedTrainingDates: [],
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicatePlan(
  plan: TrainingPlan,
  newName?: string,
  now: number = Date.now(),
): TrainingPlan {
  const clonedUnits = cloneUnitsWithFreshIds(plan.units);
  const unitIdMap = new Map<string, string>();
  plan.units.forEach((orig, idx) => {
    unitIdMap.set(orig.id, clonedUnits[idx].id);
  });

  const cyclePositionIds = plan.cyclePositionIds.map(
    (id) => unitIdMap.get(id) ?? id,
  );
  const firstUnitId = cyclePositionIds[0] ?? clonedUnits[0]?.id ?? '';

  return {
    ...plan,
    id: generateUuid(),
    name: newName ?? `${plan.name} (Kopie)`,
    status: 'archived',
    revision: 1,
    units: clonedUnits,
    cyclePositionIds,
    scheduleState: {
      nextTemplateId: firstUnitId,
      templateQueue: [...cyclePositionIds],
      hasCustomQueue: false,
      trainingWeekdays: plan.scheduleState.trainingWeekdays
        ? [...plan.scheduleState.trainingWeekdays]
        : undefined,
      postponedDates: [],
      forcedTrainingDates: [],
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyPlan(params: {
  profileId: string;
  name: string;
  now?: number;
}): TrainingPlan {
  const now = params.now ?? Date.now();
  const unitId = generateUuid();
  return {
    id: generateUuid(),
    profileId: params.profileId,
    name: params.name,
    status: 'archived',
    revision: 1,
    sourceTemplateKey: 'custom',
    splitRule: 'free',
    units: [
      {
        id: unitId,
        code: 'A',
        name: 'Einheit A',
        title: 'Einheit A',
        subtitle: 'Eigener Plan',
        estimatedMinutes: 45,
        order: 0,
        slots: [],
      } as WorkoutTemplate,
    ],
    cyclePositionIds: [unitId],
    scheduleState: {
      nextTemplateId: unitId,
      templateQueue: [unitId],
      hasCustomQueue: false,
      postponedDates: [],
      forcedTrainingDates: [],
    },
    createdAt: now,
    updatedAt: now,
  };
}

export interface V1Snapshot {
  exercises: Exercise[];
  templates: WorkoutTemplate[];
  workoutLogs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  activeWorkout?: ActiveWorkout | null;
  settings?: AppSettings | null;
}

export interface V2ConvertedData {
  profile: LocalProfile;
  plan: TrainingPlan;
  exercisePrefs: ExercisePreference[];
  exercises: Exercise[];
  workoutLogs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  activeWorkout: ActiveWorkout | null;
  settings: AppSettings;
}

export function convertV1SnapshotToV2(
  snapshot: V1Snapshot,
  options?: { profileId?: string; now?: number },
): V2ConvertedData {
  const now = options?.now ?? Date.now();
  const profileId = options?.profileId ?? snapshot.settings?.activeProfileId ?? generateUuid();
  const planId = generateUuid();

  const sourceTemplates =
    snapshot.templates.length > 0
      ? [...snapshot.templates].sort((a, b) => a.order - b.order)
      : SEED_TEMPLATES.map((t) => ({
          ...t,
          slots: t.slots.map((s) => ({
            ...s,
            alternativeExerciseIds: [...s.alternativeExerciseIds],
          })),
        }));

  const v1Settings = snapshot.settings;
  const orderedIds = sourceTemplates.map((t) => t.id);
  const nextId =
    v1Settings?.nextTemplateId && orderedIds.includes(v1Settings.nextTemplateId)
      ? v1Settings.nextTemplateId
      : orderedIds[0] ?? 'torso_a';

  let queue =
    v1Settings?.templateQueue && v1Settings.templateQueue.length > 0
      ? v1Settings.templateQueue.filter((id) => orderedIds.includes(id))
      : [];
  if (queue.length === 0 && orderedIds.length > 0) {
    const idx = orderedIds.indexOf(nextId);
    queue =
      idx > 0
        ? [...orderedIds.slice(idx), ...orderedIds.slice(0, idx)]
        : [...orderedIds];
  }

  const profile: LocalProfile = {
    id: profileId,
    name: 'Mein Profil',
    activePlanId: planId,
    createdAt: now,
    workoutsSinceBackup: v1Settings?.workoutsSinceBackup ?? 0,
    lastBackupAt: v1Settings?.lastBackupAt,
    creatineStartDate: v1Settings?.creatineStartDate,
    excludedExerciseIds: [],
    excludedMovements: [],
  };

  const plan: TrainingPlan = {
    id: planId,
    profileId,
    name: 'Aesthetic Torso / Limbs',
    status: 'active',
    revision: 1,
    sourceTemplateKey: 'aesthetic_torso_limbs',
    sourceTemplateVersion: v1Settings?.planCalibrationVersion ?? 2,
    splitRule: 'torso_limbs_standard',
    units: sourceTemplates.map((t) => ({
      ...t,
      slots: t.slots.map((s) => ({
        ...s,
        alternativeExerciseIds: [...s.alternativeExerciseIds],
      })),
    })),
    cyclePositionIds: [...orderedIds],
    scheduleState: {
      nextTemplateId: nextId,
      templateQueue: queue,
      hasCustomQueue: v1Settings?.hasCustomQueue,
      planStartDateKey: v1Settings?.planStartDateKey,
      trainingWeekdays: v1Settings?.trainingWeekdays
        ? [...v1Settings.trainingWeekdays]
        : undefined,
      weeklyOverride: v1Settings?.weeklyOverride
        ? {
            ...v1Settings.weeklyOverride,
            activeDates: [...v1Settings.weeklyOverride.activeDates],
            dayTemplates: v1Settings.weeklyOverride.dayTemplates
              ? { ...v1Settings.weeklyOverride.dayTemplates }
              : undefined,
          }
        : undefined,
      postponedDates: v1Settings?.postponedDates
        ? [...v1Settings.postponedDates]
        : [],
      forcedTrainingDates: v1Settings?.forcedTrainingDates
        ? [...v1Settings.forcedTrainingDates]
        : [],
      preferredFreeWeekdays: v1Settings?.preferredFreeWeekdays
        ? [...v1Settings.preferredFreeWeekdays]
        : undefined,
    },
    createdAt: now,
    updatedAt: now,
  };

  const seedIds = new Set(SEED_EXERCISES.map((e) => e.id));
  const exercisePrefs: ExercisePreference[] = [];
  const exercises: Exercise[] = snapshot.exercises.map((ex) => {
    const isCustom = ex.isCustom ?? !seedIds.has(ex.id);
    if (hasNonEmptySetup(ex.setup)) {
      exercisePrefs.push({
        profileId,
        exerciseId: ex.id,
        setup: { ...ex.setup },
        updatedAt: now,
      });
    }
    return isCustom ? { ...ex, isCustom: true, profileId } : { ...ex };
  });

  const workoutLogs: WorkoutLog[] = snapshot.workoutLogs.map((log) => ({
    ...log,
    profileId: log.profileId ?? profileId,
    planId: log.planId ?? planId,
    planRevision: log.planRevision ?? 1,
  }));

  const bodyMetrics: BodyMetric[] = snapshot.bodyMetrics.map((m) => ({
    ...m,
    profileId: m.profileId ?? profileId,
  }));

  const activeWorkout: ActiveWorkout | null = snapshot.activeWorkout
    ? {
        ...snapshot.activeWorkout,
        id: 'current',
        sessionId: snapshot.activeWorkout.sessionId ?? generateUuid(),
        profileId: snapshot.activeWorkout.profileId ?? profileId,
        planId: snapshot.activeWorkout.planId ?? planId,
        planRevision: snapshot.activeWorkout.planRevision ?? 1,
      }
    : null;

  const settings: AppSettings = {
    id: 'app',
    activeProfileId: profileId,
    language: v1Settings?.language,
    weightUnit: v1Settings?.weightUnit,
    supplementRoutine: v1Settings?.supplementRoutine,
    trainingReminders: v1Settings?.trainingReminders,
    trackedMeasures: v1Settings?.trackedMeasures
      ? [...v1Settings.trackedMeasures]
      : undefined,
    nextTemplateId: nextId,
    templateQueue: queue,
    hasCustomQueue: v1Settings?.hasCustomQueue,
    planStartDateKey: v1Settings?.planStartDateKey,
    planCalibrationVersion: v1Settings?.planCalibrationVersion ?? 2,
    soundEnabled: v1Settings?.soundEnabled ?? true,
    soundVolume: v1Settings?.soundVolume ?? 0.45,
    hapticsEnabled: v1Settings?.hapticsEnabled ?? true,
    workoutsSinceBackup: v1Settings?.workoutsSinceBackup ?? 0,
    lastBackupAt: v1Settings?.lastBackupAt,
    installHintDismissed: v1Settings?.installHintDismissed ?? false,
    creatineStartDate: v1Settings?.creatineStartDate,
    trainingWeekdays: v1Settings?.trainingWeekdays,
    weeklyOverride: v1Settings?.weeklyOverride,
    postponedDates: v1Settings?.postponedDates ?? [],
    forcedTrainingDates: v1Settings?.forcedTrainingDates ?? [],
    preferredFreeWeekdays: v1Settings?.preferredFreeWeekdays
      ? [...v1Settings.preferredFreeWeekdays]
      : undefined,
  };

  return {
    profile,
    plan,
    exercisePrefs,
    exercises,
    workoutLogs,
    bodyMetrics,
    activeWorkout,
    settings,
  };
}
