import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { db, ensureSeeded } from '../../db/database';
import { startWorkoutFromTemplate, finishActiveWorkout } from '../../engine/workoutActions';
import { dashboardData, localDay } from './dashboardData';

it('behält nach Neustart eine aktive Einheit samt Einstellungen und schließt sie mit Profil- und Planbezug ab', async () => {
  await ensureSeeded();
  const templates = await db.templates.toArray();
  const settings = (await db.settings.get('app'))!;
  const profile = (await db.profiles.get(settings.activeProfileId!))!;
  const plan = (await db.plans.get(profile.activePlanId!))!;
  const exercisesMap = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const active = await startWorkoutFromTemplate({ template: templates[0], logs: [], exercisesMap });
  const set = active.exercises[0].sets[0];
  set.completed = true;
  set.reps = 10;
  set.weightKg = 35;
  await db.activeWorkout.put(active);
  db.close();
  await db.open();
  const restored = (await db.activeWorkout.get('current'))!;
  expect(restored).toEqual(active);
  const { log } = await finishActiveWorkout({
    active: restored,
    exercisesMap,
    templates,
    settings,
    previousLogs: [],
  });
  expect(log).toMatchObject({
    planId: plan.id,
    planRevision: plan.revision,
    profileId: profile.id,
    totalSets: 1,
  });
  const stored = await db.workoutLogs.toArray();
  expect(stored).toEqual([log]);
  expect(dashboardData(stored, exercisesMap, localDay(Date.now()), 28).summary.total).toBe(1);
  expect(await db.activeWorkout.get('current')).toBeUndefined();
  db.close();
});
