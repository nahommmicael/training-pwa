import { db } from './database';
import type { PlanScheduleState, WorkoutTemplate } from '../types/training';

/**
 * Mirrors a mutated WorkoutTemplate from `db.templates` into the active plan's
 * `units` inside `db.plans`, keeping Phase-1 (`db.templates`) and v2 (`db.plans`)
 * strictly synchronized across backups and restarts.
 */
export async function mirrorTemplateToActivePlan(
  updatedTemplate: WorkoutTemplate,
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
  if (!plan || !plan.units.some((u) => u.id === updatedTemplate.id)) return;

  const clonedTemplate: WorkoutTemplate = {
    ...updatedTemplate,
    slots: updatedTemplate.slots.map((s) => ({
      ...s,
      alternativeExerciseIds: [...s.alternativeExerciseIds],
    })),
    cardioBlocks: updatedTemplate.cardioBlocks
      ? updatedTemplate.cardioBlocks.map((b) => ({
          ...b,
          intervals: b.intervals ? { ...b.intervals } : undefined,
        }))
      : undefined,
  };

  await db.plans.put({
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
