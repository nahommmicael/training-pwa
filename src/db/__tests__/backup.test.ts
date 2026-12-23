import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildBackupV2Payload, importFullBackup } from '../backup';
import { db } from '../database';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../seedPlanV2';

describe('backup v2 export & v1/v2 import', () => {
  beforeEach(async () => {
    await db.close();
    await Dexie.delete('training-partner-db');
    await db.open();
    await db.exercises.bulkPut(SEED_EXERCISES);
  });

  it('imports a v1 backup cleanly, exports v2, and round-trips without duplicates', async () => {
    const v1Backup = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-20T10:00:00.000Z',
      exercises: SEED_EXERCISES,
      templates: SEED_TEMPLATES,
      workoutLogs: [
        {
          id: 'wl_1',
          templateId: 'torso_a',
          templateTitle: 'TORSO A',
          startedAt: 1000,
          finishedAt: 2000,
          durationSec: 1000,
          lowSleepMode: false,
          totalVolumeKg: 800,
          totalSets: 8,
          entries: [],
        },
      ],
      bodyMetrics: [{ id: 'bm_1', date: '2026-12-20', weightKg: 80, createdAt: 2000 }],
      settings: {
        id: 'app',
        nextTemplateId: 'limbs_a',
        soundEnabled: true,
        workoutsSinceBackup: 1,
        installHintDismissed: true,
      },
    });

    await importFullBackup(v1Backup);
    const payload = await buildBackupV2Payload();
    expect(payload.schemaVersion).toBe(2);
    expect(payload.format).toBe('training-backup-v2');
    expect(payload.plans).toHaveLength(1);
    expect(payload.workoutLogs).toHaveLength(1);

    await importFullBackup(JSON.stringify(payload));
    expect(await db.plans.count()).toBe(1);
    expect(await db.workoutLogs.count()).toBe(1);
  });

  it('rejects corrupt backups and blocks import while an active workout is running', async () => {
    await expect(importFullBackup('{invalid')).rejects.toThrow();
    await expect(importFullBackup(JSON.stringify({ schemaVersion: 99 }))).rejects.toThrow();

    await db.activeWorkout.put({
      id: 'current',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: Date.now(),
      lowSleepMode: false,
      currentExerciseIndex: 0,
      exercises: [],
      restTimer: null,
    });

    await expect(
      importFullBackup(
        JSON.stringify({
          schemaVersion: 1,
          exercises: [],
          templates: SEED_TEMPLATES,
          workoutLogs: [],
          bodyMetrics: [],
        }),
      ),
    ).rejects.toThrow(/laufendes Workout/i);
  });
});
