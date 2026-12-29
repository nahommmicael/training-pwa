import { db, type GymDatabase } from './database';
import type {
  Exercise,
  MuscleGroup,
  PlanProgressionDefaults,
  PlanScheduleState,
  TemplateSlot,
  WorkoutTemplate,
} from '../types/training';

export interface AppendExerciseToTemplateResult {
  added: boolean;
  reason?: 'duplicate' | 'template_not_found' | 'exercise_not_found';
  template?: WorkoutTemplate;
}

/** Checks whether an exercise is already a primary slot in the given template. */
export function isExerciseInTemplate(
  template: WorkoutTemplate,
  exerciseId: string,
): boolean {
  return template.slots.some((slot) => slot.primaryExerciseId === exerciseId);
}

/** Returns all templates (sorted by order) that already include the exercise as a primary slot. */
export function getTemplatesContainingExercise(
  templates: WorkoutTemplate[],
  exerciseId: string,
): WorkoutTemplate[] {
  return [...templates]
    .sort((a, b) => a.order - b.order)
    .filter((tpl) => isExerciseInTemplate(tpl, exerciseId));
}

const UPPER_MUSCLES = new Set<MuscleGroup>([
  'chest',
  'chest_upper',
  'lats',
  'upper_back',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
]);
const PUSH_MUSCLES = new Set<MuscleGroup>([
  'chest',
  'chest_upper',
  'front_delts',
  'side_delts',
  'triceps',
]);
const PULL_MUSCLES = new Set<MuscleGroup>([
  'lats',
  'upper_back',
  'rear_delts',
  'biceps',
]);
const LOWER_MUSCLES = new Set<MuscleGroup>([
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'calves',
]);

/**
 * Recommends the best matching template for adding an exercise targeting `targetMuscle`.
 * Prefers templates that do NOT already contain the exercise, and scores by:
 *  1) Direct muscle overlap in the template's slots (+4 per matching primary muscle)
 *  2) Same movement family (Push / Pull / Upper / Lower / Core) (+1.5 per matching slot)
 *  3) Fewer total slots as a calm tie-breaker so volume stays balanced.
 */
export function recommendTemplateForExercise(
  templates: WorkoutTemplate[],
  exercisesMap: Map<string, Exercise>,
  exercise: Pick<Exercise, 'id' | 'primaryMuscle'>,
): string | null {
  const eligible = [...templates]
    .sort((a, b) => a.order - b.order)
    .filter((tpl) => !isExerciseInTemplate(tpl, exercise.id));
  if (eligible.length === 0) return null;

  const target = exercise.primaryMuscle;
  const targetIsPush = PUSH_MUSCLES.has(target);
  const targetIsPull = PULL_MUSCLES.has(target);
  const targetIsUpper = UPPER_MUSCLES.has(target);
  const targetIsLower = LOWER_MUSCLES.has(target);

  let bestId = eligible[0].id;
  let bestScore = -Infinity;

  for (const tpl of eligible) {
    let score = 0;
    for (const slot of tpl.slots) {
      const slotEx = exercisesMap.get(slot.primaryExerciseId);
      if (!slotEx) continue;
      const m = slotEx.primaryMuscle;
      if (m === target || (target === 'chest_upper' && m === 'chest') || (target === 'chest' && m === 'chest_upper')) {
        score += 4;
      } else if (
        (targetIsPush && PUSH_MUSCLES.has(m)) ||
        (targetIsPull && PULL_MUSCLES.has(m)) ||
        (targetIsLower && LOWER_MUSCLES.has(m))
      ) {
        score += 1.5;
      } else if (targetIsUpper && UPPER_MUSCLES.has(m)) {
        score += 0.5;
      }
    }
    // Slight preference for templates with fewer slots when scores are tied
    score -= tpl.slots.length * 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestId = tpl.id;
    }
  }

  return bestId;
}

/**
 * Builds the default TemplateSlot for an exercise, respecting `isTimeBased`
 * (30–60 s hold, 60 s rest) vs standard rep exercises (8–12 reps, 90 s rest).
 */
export function buildDefaultSlotForExercise(exercise: Exercise): TemplateSlot {
  return {
    slotId: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    primaryExerciseId: exercise.id,
    alternativeExerciseIds: [],
    targetSets: 3,
    minReps: exercise.isTimeBased ? 30 : 8,
    maxReps: exercise.isTimeBased ? 60 : 12,
    restSeconds: exercise.isTimeBased ? 60 : 90,
  };
}

/**
 * Centrally appends an exercise slot to a WorkoutTemplate and mirrors the update
 * into the active v2 plan (`db.plans`). Prevents duplicate primary slots.
 */
export async function appendExerciseSlotToTemplate(
  templateId: string,
  exerciseId: string,
  database: GymDatabase = db,
): Promise<AppendExerciseToTemplateResult> {
  const [tpl, ex] = await Promise.all([
    database.templates.get(templateId),
    database.exercises.get(exerciseId),
  ]);
  if (!tpl) return { added: false, reason: 'template_not_found' };
  if (!ex || ex.isArchived) return { added: false, reason: 'exercise_not_found' };
  if (isExerciseInTemplate(tpl, exerciseId)) {
    return { added: false, reason: 'duplicate', template: tpl };
  }

  const nextSlot = buildDefaultSlotForExercise(ex);
  const updated: WorkoutTemplate = {
    ...tpl,
    slots: [...tpl.slots, nextSlot],
  };

  await database.templates.put(updated);
  await mirrorTemplateToActivePlan(updated, database);
  return { added: true, template: updated };
}

export interface CustomExerciseUsage {
  templateCount: number;
  soleSlotTemplateCodes: string[];
  logCount: number;
}

export interface DeleteCustomExerciseResult {
  deleted: boolean;
  removedFromTemplates: number;
  blockedByTemplateCode?: string;
}

/**
 * Inspects where a user-created custom exercise is referenced across templates and past logs,
 * so the UI can show calm, honest context before deleting.
 */
export async function inspectCustomExerciseUsage(
  exerciseId: string,
  database: GymDatabase = db,
): Promise<CustomExerciseUsage> {
  const [templates, logs] = await Promise.all([
    database.templates.toArray(),
    database.workoutLogs.toArray(),
  ]);

  let templateCount = 0;
  const soleSlotTemplateCodes: string[] = [];
  for (const tpl of templates) {
    const matchingPrimary = tpl.slots.filter((s) => s.primaryExerciseId === exerciseId);
    if (matchingPrimary.length > 0) {
      templateCount += 1;
      if (matchingPrimary.length === tpl.slots.length) {
        soleSlotTemplateCodes.push(tpl.code);
      }
    }
  }

  let logCount = 0;
  for (const log of logs) {
    if (log.entries.some((e) => e.exerciseId === exerciseId)) {
      logCount += 1;
    }
  }

  return { templateCount, soleSlotTemplateCodes, logCount };
}

/**
 * Safely deletes a user-created custom exercise (`isCustom === true`) from the catalog
 * and removes any dangling primary/alternative references in `db.templates` and `db.plans`.
 * Never deletes built-in seed exercises and never leaves an empty 0-slot template behind.
 * Past workout logs remain intact (they retain `exerciseName` and `primaryMuscle`).
 */
export async function deleteCustomExercise(
  exerciseId: string,
  database: GymDatabase = db,
): Promise<DeleteCustomExerciseResult> {
  let result: DeleteCustomExerciseResult = { deleted: false, removedFromTemplates: 0 };

  await database.transaction(
    'rw',
    [database.exercises, database.templates, database.plans, database.workoutLogs],
    async () => {
      const target = await database.exercises.get(exerciseId);
      if (!target || !target.isCustom) return;

      const templates = await database.templates.toArray();
      for (const tpl of templates) {
        const remaining = tpl.slots.filter((s) => s.primaryExerciseId !== exerciseId);
        if (remaining.length === 0 && tpl.slots.length > 0) {
          result = {
            deleted: false,
            removedFromTemplates: 0,
            blockedByTemplateCode: tpl.code,
          };
          return;
        }
      }

      const stripFromTemplate = (tpl: WorkoutTemplate): { updated: WorkoutTemplate; changed: boolean; removedPrimary: boolean } => {
        const hadPrimary = tpl.slots.some((s) => s.primaryExerciseId === exerciseId);
        const hadAlt = tpl.slots.some((s) => s.alternativeExerciseIds.includes(exerciseId));
        if (!hadPrimary && !hadAlt) {
          return { updated: tpl, changed: false, removedPrimary: false };
        }
        const nextSlots = tpl.slots
          .filter((s) => s.primaryExerciseId !== exerciseId)
          .map((s) =>
            s.alternativeExerciseIds.includes(exerciseId)
              ? {
                  ...s,
                  alternativeExerciseIds: s.alternativeExerciseIds.filter((id) => id !== exerciseId),
                }
              : s,
          );
        // Safety guard for archived/inactive plan units: never empty a unit completely
        if (nextSlots.length === 0) {
          return { updated: tpl, changed: false, removedPrimary: false };
        }
        return {
          updated: { ...tpl, slots: nextSlots },
          changed: true,
          removedPrimary: hadPrimary,
        };
      };

      let removedFromTemplates = 0;
      for (const tpl of templates) {
        const { updated, changed, removedPrimary } = stripFromTemplate(tpl);
        if (changed) {
          await database.templates.put(updated);
          if (removedPrimary) removedFromTemplates += 1;
        }
      }

      const plans = await database.plans.toArray();
      for (const plan of plans) {
        let planChanged = false;
        const nextUnits = plan.units.map((unit) => {
          const { updated, changed } = stripFromTemplate(unit);
          if (changed) planChanged = true;
          return updated;
        });
        if (planChanged) {
          await database.plans.put({
            ...plan,
            updatedAt: Date.now(),
            units: nextUnits,
          });
        }
      }

      const logs = await database.workoutLogs.toArray();
      const hasHistory = logs.some((log) =>
        log.entries.some((entry) => entry.exerciseId === exerciseId),
      );
      if (hasHistory) {
        await database.exercises.put({ ...target, isArchived: true });
      } else {
        await database.exercises.delete(exerciseId);
      }
      result = { deleted: true, removedFromTemplates };
    },
  );

  return result;
}

/**
 * Mirrors a mutated WorkoutTemplate from `db.templates` into the active plan's
 * `units` inside `db.plans`, keeping Phase-1 (`db.templates`) and v2 (`db.plans`)
 * strictly synchronized across backups and restarts.
 */
export async function mirrorTemplateToActivePlan(
  updatedTemplate: WorkoutTemplate,
  database: GymDatabase = db,
): Promise<void> {
  const owner = await database.settings.get('app');
  const profile = owner?.activeProfileId
    ? await database.profiles.get(owner.activeProfileId)
    : await database.profiles.toCollection().first();
  if (!profile) return;

  const byActiveId = profile.activePlanId
    ? await database.plans.get(profile.activePlanId)
    : undefined;
  const plan =
    byActiveId ??
    (await database.plans.where('profileId').equals(profile.id).toArray()).find(
      (p) => p.status === 'active',
    );
  if (!plan || !plan.units.some((u) => u.id === updatedTemplate.id)) return;

  const clonedTemplate: WorkoutTemplate = {
    ...updatedTemplate,
    slots: updatedTemplate.slots.map((s) => ({
      ...s,
      alternativeExerciseIds: [...s.alternativeExerciseIds],
      progression: s.progression ? { ...s.progression } : undefined,
    })),
    cardioBlocks: updatedTemplate.cardioBlocks
      ? updatedTemplate.cardioBlocks.map((b) => ({
          ...b,
          intervals: b.intervals ? { ...b.intervals } : undefined,
        }))
      : undefined,
  };

  await database.plans.put({
    ...plan,
    updatedAt: Date.now(),
    units: plan.units.map((u) =>
      u.id === updatedTemplate.id ? clonedTemplate : u,
    ),
  });
}

/**
 * Mirrors schedule-level settings changes (such as `preferredFreeWeekdays`)
 * into the active plan's `scheduleState` in `db.plans`.
 */
export async function mirrorScheduleStateToActivePlan(
  patch: Partial<PlanScheduleState>,
): Promise<void> {
  const owner = await db.settings.get('app');
  const profile = owner?.activeProfileId
    ? await db.profiles.get(owner.activeProfileId)
    : await db.profiles.toCollection().first();
  if (!profile) return;

  const byActiveId = profile.activePlanId
    ? await db.plans.get(profile.activePlanId)
    : undefined;
  const plan =
    byActiveId ??
    (await db.plans.where('profileId').equals(profile.id).toArray()).find(
      (p) => p.status === 'active',
    );
  if (!plan) return;

  await db.plans.put({
    ...plan,
    updatedAt: Date.now(),
    scheduleState: {
      ...plan.scheduleState,
      ...patch,
    },
  });
}

/**
 * Updates the active plan's optional progression defaults (`strategy`, `targetRir`).
 * Passing `undefined` or an empty object restores the standard OMUS default (Double Progression).
 */
export async function updateActivePlanProgressionDefaults(
  defaults: PlanProgressionDefaults | undefined,
  database: GymDatabase = db,
): Promise<void> {
  const owner = await database.settings.get('app');
  const profile = owner?.activeProfileId
    ? await database.profiles.get(owner.activeProfileId)
    : await database.profiles.toCollection().first();
  if (!profile) return;

  const byActiveId = profile.activePlanId
    ? await database.plans.get(profile.activePlanId)
    : undefined;
  const plan =
    byActiveId ??
    (await database.plans.where('profileId').equals(profile.id).toArray()).find(
      (p) => p.status === 'active',
    );
  if (!plan) return;

  const cleaned: PlanProgressionDefaults | undefined =
    defaults && (defaults.strategy || typeof defaults.targetRir === 'number')
      ? {
          ...(defaults.strategy ? { strategy: defaults.strategy } : {}),
          ...(typeof defaults.targetRir === 'number'
            ? { targetRir: defaults.targetRir }
            : {}),
        }
      : undefined;

  await database.plans.put({
    ...plan,
    updatedAt: Date.now(),
    progressionDefaults: cleaned,
  });
}
