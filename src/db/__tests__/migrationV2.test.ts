import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { GymDatabase, seedDatabase } from '../database';
import { convertV1SnapshotToV2, createPlanCopyFromTemplate, duplicatePlan } from '../migrationV2';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../seedPlanV2';

describe('migrationV2 & independent plan copies', () => {
  it('converts v1 snapshot to v2 preserving swaps, setups, 0 kg active sets, and timer', () => {
    const customTemplates = SEED_TEMPLATES.map((t) =>
      t.id === 'torso_b'
        ? {
            ...t,
            slots: t.slots.map((s) =>
              s.slotId === 'tb_6' ? { ...s, primaryExerciseId: 'face_pulls' } : s,
            ),
          }
        : t,
    );

    const exercisesWithSetup = SEED_EXERCISES.map((e) =>
      e.id === 'horizontal_chest_press' ? { ...e, setup: { seat: '4', notes: 'Griff mitte' } } : e,
    );

    const converted = convertV1SnapshotToV2(
      {
        exercises: exercisesWithSetup,
        templates: customTemplates,
        workoutLogs: [
          {
            id: 'wl_1',
            templateId: 'torso_a',
            templateTitle: 'TORSO A · Test',
            startedAt: 1000,
            finishedAt: 4000,
            durationSec: 3000,
            lowSleepMode: false,
            totalVolumeKg: 1200,
            totalSets: 10,
            entries: [],
          },
        ],
        bodyMetrics: [{ id: 'bm_1', date: '2026-12-20', weightKg: 80, createdAt: 2000 }],
        activeWorkout: {
          id: 'current',
          templateId: 'torso_b',
          templateTitle: 'TORSO B',
          startedAt: 5000,
          lowSleepMode: false,
          currentExerciseIndex: 0,
          exercises: [
            {
              slotId: 'tb_1',
              exerciseId: 'horizontal_chest_press',
              targetSets: 3,
              minReps: 8,
              maxReps: 12,
              restSeconds: 120,
              sets: [{ id: 's1', weightKg: 0, reps: 10, completed: false, rir: 'optimal' }],
            },
          ],
          restTimer: { endsAt: 999999, durationSec: 90, exerciseName: 'Brustpresse' },
        },
        settings: {
          id: 'app',
          nextTemplateId: 'torso_b',
          templateQueue: ['torso_b', 'limbs_b', 'torso_a', 'limbs_a'],
          soundEnabled: true,
          workoutsSinceBackup: 2,
          installHintDismissed: true,
          planStartDateKey: '2026-12-17',
        },
      },
      { profileId: 'prof-1', now: 12345 },
    );

    expect(converted.profile.id).toBe('prof-1');
    expect(converted.plan.units.find((u) => u.id === 'torso_b')?.slots[5].primaryExerciseId).toBe(
      'face_pulls',
    );
    expect(
      converted.exercisePrefs.find((p) => p.exerciseId === 'horizontal_chest_press')?.setup.seat,
    ).toBe('4');
    expect(converted.activeWorkout?.exercises[0].sets[0].weightKg).toBe(0);
    expect(converted.activeWorkout?.restTimer?.endsAt).toBe(999999);
    expect(converted.workoutLogs[0].profileId).toBe('prof-1');
    expect(converted.workoutLogs[0].planId).toBe(converted.plan.id);
  });

  it('creates truly independent plan copies and preserves A-B-A-C cycle positions', () => {
    const planA = createPlanCopyFromTemplate({
      profileId: 'p1',
      name: 'Mein Plan A',
      sourceTemplateKey: 'aesthetic_torso_limbs',
      splitRule: 'torso_limbs_standard',
      units: SEED_TEMPLATES,
      cyclePositionIds: ['torso_a', 'limbs_a', 'torso_a', 'limbs_b'],
    });

    const planB = duplicatePlan(planA, 'Mein Plan B');
    expect(planA.id).not.toBe(planB.id);
    expect(planA.units[0].id).not.toBe(planB.units[0].id);
    expect(planA.cyclePositionIds).toHaveLength(4);
    expect(planA.cyclePositionIds[0]).toBe(planA.cyclePositionIds[2]);
    expect(planB.cyclePositionIds[0]).toBe(planB.cyclePositionIds[2]);

    planB.units[0].slots[0].targetSets = 5;
    expect(planA.units[0].slots[0].targetSets).not.toBe(5);
  });
});

describe('Dexie version(1) -> version(2) real IndexedDB upgrade', () => {
  beforeEach(async () => {
    await Dexie.delete('training-partner-db');
  });

  it('upgrades an existing v1 database atomically to v2 without data loss', async () => {
    const v1 = new Dexie('training-partner-db');
    v1.version(1).stores({
      exercises: 'id, name, primaryMuscle',
      templates: 'id, order',
      activeWorkout: 'id',
      workoutLogs: 'id, templateId, finishedAt',
      bodyMetrics: 'id, date, createdAt',
      settings: 'id',
    });
    await v1.open();
    await v1.table('templates').bulkPut(SEED_TEMPLATES);
    await v1.table('workoutLogs').put({
      id: 'wl_v1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      lowSleepMode: false,
      totalVolumeKg: 500,
      totalSets: 5,
      entries: [],
    });
    await v1.table('settings').put({
      id: 'app',
      nextTemplateId: 'limbs_a',
      soundEnabled: true,
      workoutsSinceBackup: 1,
      installHintDismissed: false,
    });
    v1.close();

    const v2 = new GymDatabase();
    await v2.open();
    await seedDatabase(v2);
    const profiles = await v2.profiles.toArray();
    const plans = await v2.plans.toArray();
    const logs = await v2.workoutLogs.toArray();
    v2.close();

    expect(profiles).toHaveLength(1);
    expect(plans).toHaveLength(1);
    expect(plans[0].scheduleState.nextTemplateId).toBe('limbs_a');
    expect(logs).toHaveLength(1);
    expect(logs[0].profileId).toBe(profiles[0].id);
  });

  it('starts fresh and preserves existing logs, measurements and plan on restart', async () => {
    const db = new GymDatabase();
    await seedDatabase(db);
    const plans = await db.plans.toArray();
    expect(plans).toHaveLength(1);
    expect(await db.profiles.count()).toBe(1);
    const metric = { id: 'w', date: '2026-12-01', weightKg: 70, createdAt: 1000 };
    await db.bodyMetrics.put(metric);
    const log = {
      id: 'a',
      templateId: 'a',
      templateTitle: 'A',
      startedAt: 1,
      finishedAt: 2000,
      durationSec: 2,
      lowSleepMode: false,
      totalVolumeKg: 0,
      totalSets: 0,
      entries: [],
    };
    await db.workoutLogs.put(log);
    db.close();
    const next = new GymDatabase();
    await seedDatabase(next);
    expect(await next.plans.toArray()).toEqual(plans);
    expect(await next.bodyMetrics.toArray()).toEqual([metric]);
    expect(await next.workoutLogs.toArray()).toEqual([log]);
    next.close();
  });
});
