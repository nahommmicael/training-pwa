import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedDatabase } from '../database';
import { SEED_EXERCISES } from '../seedPlanV2';
import type { Exercise, WorkoutLog } from '../../types/training';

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

    // Alle 5 neuen Zuhause-Übungen & alle 10 Paket-2-Übungen wurden non-destruktiv ergänzt
    for (const id of [...NEW_HOME_IDS, ...NEW_PAKET2_IDS]) {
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
});
