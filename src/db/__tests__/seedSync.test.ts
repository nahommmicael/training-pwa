import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedDatabase } from '../database';
import { deleteCustomExercise, inspectCustomExerciseUsage } from '../planSync';
import { dashboardData } from '../../components/progress/dashboardData';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../seedPlanV2';
import type { Exercise, WorkoutLog, WorkoutTemplate } from '../../types/training';

const NEW_HOME_IDS = [
  'glute_bridge_floor',
  'single_leg_glute_bridge',
  'dead_bug',
  'db_floor_press',
  'db_bent_over_row',
];

const NEW_PAKET2_IDS = [
  'incline_db_fly',
  'db_preacher_curl',
  'db_curl_standing',
  'db_triceps_overhead',
  'db_rear_delt_fly',
  'close_grip_bench_press',
  'barbell_front_squat',
  'bench_dips',
  'inverted_row',
  'bodyweight_calf_raise',
];

const NEW_STUDIO_EXPANSION_IDS = [
  'smith_bench_press',
  'smith_incline_press',
  'smith_shoulder_press',
  'smith_rdl',
  'smith_hip_thrust',
  'smith_calf_raise',
  'single_arm_lat_pulldown',
  'single_arm_cable_row',
  'straight_arm_pulldown',
  'high_to_low_cable_fly',
  'cable_bicep_curl',
  'cable_triceps_kickback',
  'cable_pull_through',
  'cable_woodchopper',
  'barbell_sumo_deadlift',
  'db_reverse_lunges',
  'pendulum_squat',
  'barbell_good_morning',
  'kettlebell_swing',
  'decline_bench_press',
  'decline_chest_press_machine',
  'db_pullover',
  'barbell_shrugs',
  'back_extension_lower_back',
  'db_concentration_curl',
  'ez_reverse_curl',
  'wrist_curl_db',
  'ab_wheel_rollout',
  'cable_pallof_press',
  'side_plank',
];

describe('Non-destruktiver Seed-Sync', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('ergänzt fehlende Zuhause-Seed-Übungen auf Bestandsgeräten ohne Nutzerdaten zu löschen', async () => {
    const customEx: Exercise = {
      id: 'own_band_pull_apart',
      name: 'Band Pull-Apart (Eigen)',
      primaryMuscle: 'rear_delts',
      secondaryMuscles: [],
      weightUnit: 'bodyweight_plus',
      isUnilateral: false,
      stepKg: 1,
      cues: ['Schulterblätter zusammenziehen'],
      setup: { notes: 'Rotes Band' },
      isCustom: true,
      profileId: 'profile_default',
    };

    const existingSeedWithSetup = SEED_EXERCISES.find((e) => e.id === 'leg_press_mid')!;
    const log: WorkoutLog = {
      id: 'log_existing_1',
      profileId: 'profile_default',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1800,
      lowSleepMode: false,
      totalVolumeKg: 1200,
      totalSets: 6,
      entries: [],
    };

    await db.exercises.bulkPut([
      { ...existingSeedWithSetup, setup: { seat: '4', notes: 'Lieblingseinstellung' } },
      customEx,
    ]);
    await db.workoutLogs.put(log);

    // Seed-Sync läuft auf bestehender Datenbank
    await seedDatabase(db);

    const allExercises = await db.exercises.toArray();
    const byId = new Map(allExercises.map((e) => [e.id, e]));

    // Alle neuen Seed-Übungen (Zuhause, Paket 2 & Studio-Erweiterung) wurden non-destruktiv ergänzt
    for (const id of [...NEW_HOME_IDS, ...NEW_PAKET2_IDS, ...NEW_STUDIO_EXPANSION_IDS]) {
      expect(byId.has(id)).toBe(true);
    }

    // Gespeichertes Setup einer bestehenden Seed-Übung bleibt erhalten
    expect(byId.get('leg_press_mid')?.setup.seat).toBe('4');
    expect(byId.get('leg_press_mid')?.setup.notes).toBe('Lieblingseinstellung');

    // Eigene Nutzer-Übung bleibt unangetastet
    expect(byId.get('own_band_pull_apart')?.name).toBe('Band Pull-Apart (Eigen)');
    expect(byId.get('own_band_pull_apart')?.isCustom).toBe(true);

    // Bestehende Workout-Logs bleiben unangetastet
    const logs = await db.workoutLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0].id).toBe('log_existing_1');
  });

  it('überschreibt keine Custom-Übung, selbst wenn sie zufällig eine Seed-ID trägt', async () => {
    const customCollision: Exercise = {
      id: 'dead_bug',
      name: 'Mein spezieller Dead Bug',
      primaryMuscle: 'abs',
      secondaryMuscles: [],
      weightUnit: 'bodyweight_plus',
      isUnilateral: false,
      stepKg: 1,
      cues: [],
      setup: { notes: 'Eigene Variante' },
      isCustom: true,
    };

    await db.exercises.put(customCollision);
    await seedDatabase(db);

    const loaded = await db.exercises.get('dead_bug');
    expect(loaded?.name).toBe('Mein spezieller Dead Bug');
    expect(loaded?.isCustom).toBe(true);
  });

  it('löscht eigene Übungen sauber aus Katalog & Vorlagen, schützt eingebaute Übungen und bewahrt Dashboard-Verlauf', async () => {
    await seedDatabase(db);
    const funEx: Exercise = {
      id: 'custom_fun_test',
      name: 'Spaß-Übung Test',
      primaryMuscle: 'biceps',
      secondaryMuscles: [],
      weightUnit: 'total',
      isUnilateral: false,
      stepKg: 2.5,
      cues: [],
      setup: {},
      isCustom: true,
    };
    await db.exercises.put(funEx);

    // Add funEx into a multi-slot template as primary AND alternative
    const tpl = { ...SEED_TEMPLATES[0] };
    const updatedTpl: WorkoutTemplate = {
      ...tpl,
      slots: [
        {
          ...tpl.slots[0],
          alternativeExerciseIds: [...tpl.slots[0].alternativeExerciseIds, funEx.id],
        },
        ...tpl.slots.slice(1),
        {
          slotId: 'slot_fun',
          primaryExerciseId: funEx.id,
          alternativeExerciseIds: [],
          targetSets: 3,
          minReps: 8,
          maxReps: 12,
          restSeconds: 90,
        },
      ],
    };
    await db.templates.put(updatedTpl);

    // Also create a historical workout log using funEx
    const now = Date.now();
    const pastLog: WorkoutLog = {
      id: 'log_custom_past',
      templateId: updatedTpl.id,
      templateTitle: updatedTpl.title,
      startedAt: now - 3600_000,
      finishedAt: now - 1800_000,
      durationSec: 1800,
      lowSleepMode: false,
      totalVolumeKg: 600,
      totalSets: 3,
      entries: [
        {
          exerciseId: funEx.id,
          exerciseName: funEx.name,
          primaryMuscle: 'biceps',
          sets: [
            { weightKg: 20, reps: 10, rir: 'optimal' },
            { weightKg: 20, reps: 10, rir: 'optimal' },
            { weightKg: 20, reps: 10, rir: 'optimal' },
          ],
          bestE1Rm: 26.7,
          isPr: false,
        },
      ],
    };
    await db.workoutLogs.put(pastLog);

    const usage = await inspectCustomExerciseUsage(funEx.id, db);
    expect(usage.templateCount).toBe(1);
    expect(usage.soleSlotTemplateCodes).toEqual([]);
    expect(usage.logCount).toBe(1);

    // Built-in exercises cannot be deleted
    const builtInAttempt = await deleteCustomExercise('incline_chest_press', db);
    expect(builtInAttempt.deleted).toBe(false);
    expect(await db.exercises.get('incline_chest_press')).toBeTruthy();

    // Custom exercise WITH workout history is soft-archived (hidden from pickers) & stripped from templates
    const res = await deleteCustomExercise(funEx.id, db);
    expect(res.deleted).toBe(true);
    expect(res.removedFromTemplates).toBe(1);
    const archivedEx = await db.exercises.get(funEx.id);
    expect(archivedEx?.isArchived).toBe(true);

    // Unused custom exercise (0 logs) is hard-deleted completely from db.exercises
    const unusedEx: Exercise = { ...funEx, id: 'custom_unused_fun', name: 'Nur zum Testen' };
    await db.exercises.put(unusedEx);
    const unusedRes = await deleteCustomExercise(unusedEx.id, db);
    expect(unusedRes.deleted).toBe(true);
    expect(await db.exercises.get(unusedEx.id)).toBeUndefined();

    const tplAfter = await db.templates.get(updatedTpl.id);
    expect(tplAfter?.slots.some((s) => s.primaryExerciseId === funEx.id)).toBe(false);
    expect(tplAfter?.slots.some((s) => s.alternativeExerciseIds.includes(funEx.id))).toBe(false);

    // Past workout log stays intact AND Dashboard muscle summary still counts biceps cleanly!
    const remainingExercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const todayDay = Math.floor(now / 86_400_000) + 1;
    const dash = dashboardData([pastLog], remainingExercises, todayDay, 28, 'de', 'kg');
    const bicepsRow = dash.summary.rows.find((r) => r.id === 'biceps');
    expect(bicepsRow?.sets).toBe(3);
  });

  it('blockiert das Löschen, wenn eine eigene Übung die einzige Übung in einer Einheit ist', async () => {
    await seedDatabase(db);
    const soleEx: Exercise = {
      id: 'custom_sole_ex',
      name: 'Einzige Übung',
      primaryMuscle: 'abs',
      secondaryMuscles: [],
      weightUnit: 'bodyweight_plus',
      isUnilateral: false,
      stepKg: 2.5,
      cues: [],
      setup: {},
      isCustom: true,
    };
    await db.exercises.put(soleEx);
    await db.templates.put({
      id: 'tpl_sole',
      code: 'SOLO A',
      title: 'Solo',
      subtitle: '',
      order: 99,
      estimatedMinutes: 15,
      slots: [
        {
          slotId: 'slot_sole',
          primaryExerciseId: soleEx.id,
          alternativeExerciseIds: [],
          targetSets: 3,
          minReps: 10,
          maxReps: 15,
          restSeconds: 60,
        },
      ],
    });

    const usage = await inspectCustomExerciseUsage(soleEx.id, db);
    expect(usage.soleSlotTemplateCodes).toEqual(['SOLO A']);

    const res = await deleteCustomExercise(soleEx.id, db);
    expect(res.deleted).toBe(false);
    expect(res.blockedByTemplateCode).toBe('SOLO A');
    expect(await db.exercises.get(soleEx.id)).toBeTruthy();
  });
});
