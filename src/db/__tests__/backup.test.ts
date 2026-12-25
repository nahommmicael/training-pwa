import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildBackupV2Payload, importFullBackup } from '../backup';
import { db } from '../database';
import {
  mirrorScheduleStateToActivePlan,
  mirrorTemplateToActivePlan,
} from '../planSync';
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

  it('round-trips extended settings (language, haptics, trackedMeasures, preferredFreeWeekdays) and mirrored plan edits', async () => {
    const initialV1 = JSON.stringify({
      schemaVersion: 1,
      exercises: SEED_EXERCISES,
      templates: SEED_TEMPLATES,
      workoutLogs: [],
      bodyMetrics: [],
      settings: {
        id: 'app',
        nextTemplateId: 'torso_a',
        soundEnabled: true,
        workoutsSinceBackup: 0,
        installHintDismissed: false,
      },
    });
    await importFullBackup(initialV1);

    // 1. Mutate a template slot + append a slot + reorder slots and mirror to db.plans
    const torsoA = (await db.templates.get('torso_a'))!;
    const editedSlots = torsoA.slots
      .slice(0, -1)
      .map((s, idx) => (idx === 0 ? { ...s, targetSets: 5, maxReps: 14 } : s));
    const appendedSlot = {
      slotId: 'slot_plank_test',
      primaryExerciseId: 'plank',
      alternativeExerciseIds: [],
      targetSets: 3,
      minReps: 45,
      maxReps: 60,
      restSeconds: 60,
    };
    const reorderedSlots = [appendedSlot, ...editedSlots];
    const updatedTorsoA = { ...torsoA, slots: reorderedSlots };
    await db.templates.put(updatedTorsoA);
    await mirrorTemplateToActivePlan(updatedTorsoA);

    // 2. Update extended settings + preferredFreeWeekdays
    const currentSettings = (await db.settings.get('app'))!;
    await db.settings.put({
      ...currentSettings,
      language: 'en',
      hapticsEnabled: false,
      trackedMeasures: ['waist', 'hip', 'shoulder'],
      preferredFreeWeekdays: [3, 0],
    });
    await mirrorScheduleStateToActivePlan({ preferredFreeWeekdays: [3, 0] });

    // 3. Export v2 payload, wipe DB, and restore
    const v2Payload = await buildBackupV2Payload();
    expect(v2Payload.settings.language).toBe('en');
    expect(v2Payload.settings.hapticsEnabled).toBe(false);
    expect(v2Payload.settings.trackedMeasures).toEqual(['waist', 'hip', 'shoulder']);
    expect(v2Payload.settings.preferredFreeWeekdays).toEqual([3, 0]);

    await db.close();
    await Dexie.delete('training-partner-db');
    await db.open();

    await importFullBackup(JSON.stringify(v2Payload));

    const restoredSettings = (await db.settings.get('app'))!;
    expect(restoredSettings.language).toBe('en');
    expect(restoredSettings.hapticsEnabled).toBe(false);
    expect(restoredSettings.trackedMeasures).toEqual(['waist', 'hip', 'shoulder']);
    expect(restoredSettings.preferredFreeWeekdays).toEqual([3, 0]);

    const restoredTorsoA = (await db.templates.get('torso_a'))!;
    expect(restoredTorsoA.slots[0].slotId).toBe('slot_plank_test');
    expect(restoredTorsoA.slots[1].targetSets).toBe(5);
    expect(restoredTorsoA.slots[1].maxReps).toBe(14);
  });

  it('falls back to activePlan.scheduleState.preferredFreeWeekdays when settings field is omitted in older v2 backups', async () => {
    const initialV1 = JSON.stringify({
      schemaVersion: 1,
      exercises: SEED_EXERCISES,
      templates: SEED_TEMPLATES,
      workoutLogs: [],
      bodyMetrics: [],
    });
    await importFullBackup(initialV1);
    const payload = await buildBackupV2Payload();
    payload.plans[0].scheduleState.preferredFreeWeekdays = [2, 6];
    delete payload.settings.preferredFreeWeekdays;

    await importFullBackup(JSON.stringify(payload));
    const restoredSettings = (await db.settings.get('app'))!;
    expect(restoredSettings.preferredFreeWeekdays).toEqual([2, 6]);
  });
});
