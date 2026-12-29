import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, saveExerciseSetup, seedDatabase } from '../../db/database';
import { buildBackupV2Payload, importFullBackup } from '../../db/backup';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type { LoggedExerciseEntry, WorkoutLog } from '../../types/training';
import { buildImportPayload, exportWorkoutsToCsv, parseWorkoutCsv } from '../csvTransfer';
import { getHistoryForExercise, loadContext, selectExerciseHistory, setupForVariant } from '../exerciseHistory';
import { detectPlateau } from '../progression';
import { finishActiveWorkout, startWorkoutFromTemplate, swapRemaining } from '../workoutActions';

const template = SEED_TEMPLATES[0];
const slot = template.slots[0];
const exercisesMap = new Map(SEED_EXERCISES.map(ex => [ex.id, ex]));
const exercise = exercisesMap.get(slot.primaryExerciseId)!;
const context = { ...loadContext(exercise), ...slot, exerciseId: exercise.id, templateId: template.id };
const work = (weightKg: number, reps = 12) => ({ weightKg, reps });
function log(time: number, patch: Partial<LoggedExerciseEntry> = {}): WorkoutLog {
  return {
    id: String(time), templateTitle: template.title, templateId: template.id,
    lowSleepMode: false, startedAt: time - 1, finishedAt: time,
    durationSec: 1, totalSets: 3, totalVolumeKg: 0,
    entries: [{
      exerciseId: exercise.id, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle,
      ...loadContext(exercise), slotId: slot.slotId, minReps: 8, maxReps: 12, plannedWorkSets: 3,
      bestE1Rm: 0, isPr: false, sets: [work(40), work(40), work(40)], ...patch,
    }],
  };
}

it('prioritizes the original slot across revisions and separates volumes, variants and profiles', () => {
  const prior = { ...log(1), planId: 'p', planRevision: 1 };
  const logs = [
    prior, { ...log(2), planId: 'p', sessionMode: 'express' as const },
    { ...log(3), planId: 'p', profileId: 'someone-else' },
    log(4, { minReps: 4, maxReps: 7 }), log(5, { variantId: 'B' }),
    log(6, { weightUnit: 'per_hand' }), log(7, { isTimeBased: true }),
    log(8, { slotId: 'second' }), { ...log(9), planId: 'other' },
  ];
  const history = getHistoryForExercise(exercise.id, logs);
  const target = { ...context, planId: 'p', profileId: 'mine', minReps: 9 };
  const selected = selectExerciseHistory(history, target);
  expect(selected.source).toBe('slot');
  expect(selected.entries.map(e => e.logId)).toEqual(['1']);
  expect(selectExerciseHistory(history, { ...target, slotId: 'edited' }).source).toBe('template');
  expect(selectExerciseHistory(history, { ...target, templateId: 'changed' }).source).toBe('range');
  expect(selectExerciseHistory(history, { ...target, variantId: 'new' }).source).toBe('start');
  expect(detectPlateau(history)).toBe(false);
  expect(history).toHaveLength(logs.length);
});

it('restores seat and base independently for each device without using notes as identity', () => {
  const alternate = setupForVariant({ seat: '4', notes: 'wide', plateBase: { kg: 17 } }, 'B');
  expect(alternate.seat).toBeUndefined();
  expect(alternate.plateBase).toBeUndefined();
  const original = setupForVariant({ ...alternate, seat: '8', plateBase: { lbs: 45 } }, 'default');
  expect(original).toMatchObject({ seat: '4', notes: 'wide', plateBase: { kg: 17 } });
  expect(setupForVariant(original, 'B')).toMatchObject({ seat: '8', plateBase: { lbs: 45 } });
});

it('treats CSV data as an unassigned reference and preserves legacy rows', () => {
  const preview = parseWorkoutCsv(exportWorkoutsToCsv([log(Date.now())]), SEED_EXERCISES, []);
  const imported = buildImportPayload({ preview, catalog: SEED_EXERCISES, mappingOverrides: {}, existingLogs: [] }).newLogs;
  const legacy = log(1, { slotId: undefined, minReps: undefined, maxReps: undefined, variantId: undefined });
  const history = getHistoryForExercise(exercise.id, imported);
  expect(selectExerciseHistory(history, context).source).toBe('legacy');
  expect(selectExerciseHistory(history, { ...context, minReps: 4, maxReps: 6 }).source).toBe('start');
  expect(selectExerciseHistory(getHistoryForExercise(exercise.id, [legacy, ...imported]), context).source).toBe('legacyDay');
  expect(imported[0].entries[0].slotId).toBeUndefined();
});

describe('workout entry points', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabase(db);
  });

  it('starts each day with its own performance even after a plan edit and a partial workout', async () => {
    const settings = (await db.settings.get('app'))!;
    const active = await startWorkoutFromTemplate({ template, exercisesMap, logs: [] });
    active.exercises[0].sets.forEach(set => Object.assign(set, work(50), { completed: true }));
    const { log: saved } = await finishActiveWorkout({
      active, settings, exercisesMap, templates: SEED_TEMPLATES, previousLogs: [],
    });
    expect(saved.isPartial).toBe(true);
    expect(saved.entries[0]).toMatchObject({ slotId: slot.slotId, minReps: 8, maxReps: 12, plannedWorkSets: 3 });
    const heavy = { ...template, id: 'heavy', slots: [{ ...slot, minReps: 5, maxReps: 8 }] };
    const recent = { ...log(saved.finishedAt + 1, {
      minReps: 5, maxReps: 8, sets: [work(80, 8), work(80, 7), work(80, 6)],
    }), templateId: heavy.id };
    const logs = [recent, saved];
    const edited = { ...template, slots: [{ ...slot, restSeconds: 100 }] };
    const volumeDay = await startWorkoutFromTemplate({ template: edited, exercisesMap, logs });
    expect(volumeDay.exercises[0].sets[0].weightKg).toBe(52.5);
    const heavyDay = await startWorkoutFromTemplate({ template: heavy, exercisesMap, logs });
    expect(heavyDay.exercises[0].sets[0].weightKg).toBe(82.5);
  });

  it('keeps the original prescription and exercise identity on both sides of a swap', async () => {
    const active = await startWorkoutFromTemplate({ template, exercisesMap, logs: [] });
    Object.assign(active.exercises[0].sets[1], work(60), { completed: true });
    const other = exercisesMap.get('db_incline_press')!;
    const replacement = active.exercises[0].sets.filter(s => !s.completed)
      .map(s => ({ ...s, completed: true, ...work(16) }));
    const swapped = swapRemaining(active, 0, other.id, replacement, undefined, other);
    const { log: saved } = await finishActiveWorkout({
      active: swapped, exercisesMap, previousLogs: [], templates: SEED_TEMPLATES, settings: (await db.settings.get('app'))!,
    });
    expect(saved.entries.map(e => [e.exerciseId, e.slotId, e.plannedWorkSets, e.sets.length, e.weightUnit]))
      .toEqual([[exercise.id, slot.slotId, 3, 1, 'total'], [other.id, slot.slotId, 3, 2, 'per_hand']]);
    const next = await startWorkoutFromTemplate({ template, exercisesMap, logs: [saved] });
    expect(next.exercises[0].sets[0].weightKg).toBe(60);
  });

  it('keeps local step settings for old backups and restores an explicit default on the same device', async () => {
    const backup = await buildBackupV2Payload();
    const earlier = JSON.stringify(backup);
    const pref = backup.exercisePrefs.find(p => p.exerciseId === exercise.id)!;
    delete pref.stepKgOverride;
    await db.exercises.update(exercise.id, { stepKg: 1, customWeightStep: true });
    await importFullBackup(JSON.stringify(backup));
    expect((await db.exercises.get(exercise.id))?.stepKg).toBe(1);
    await importFullBackup(earlier);
    expect((await db.exercises.get(exercise.id))?.stepKg).toBe(exercise.stepKg);
  });

  it('recovers the variant, custom step, manual edits and prescription after reopening and a fresh restore', async () => {
    await saveExerciseSetup(exercise.id, { variantId: 'B', variants: [{ id: 'B', name: 'Press B' }] });
    await db.exercises.update(exercise.id, { stepKg: 1, customWeightStep: true });
    const catalog = new Map(exercisesMap).set(exercise.id, (await db.exercises.get(exercise.id))!);
    const prior = log(1, { variantId: 'B' });
    await db.workoutLogs.put(prior);
    const active = await startWorkoutFromTemplate({ template, exercisesMap: catalog, logs: [prior, log(2)] });
    expect(active.exercises[0].sets[0].weightKg).toBe(41);
    Object.assign(active.exercises[0].sets[1], { manuallyEdited: true, weightKg: 38 });
    await db.activeWorkout.put(active);
    db.close();
    await db.open();
    expect(await db.activeWorkout.get('current')).toEqual(active);
    const backup = JSON.stringify(await buildBackupV2Payload());
    await db.delete();
    await db.open();
    await importFullBackup(backup, { restoreOnlyIfEmpty: true });
    await seedDatabase(db);
    expect(await db.exercises.get(exercise.id)).toMatchObject({ setup: { variantId: 'B' }, stepKg: 1, customWeightStep: true });
    expect((await db.activeWorkout.get('current'))?.exercises[0]).toMatchObject({
      variantId: 'B', plannedWorkSets: 3, planSlotId: slot.slotId,
    });
    expect((await db.activeWorkout.get('current'))?.exercises[0].sets[1]).toMatchObject({ manuallyEdited: true, weightKg: 38 });
    expect((await db.workoutLogs.get('1'))?.entries[0].variantId).toBe('B');
  });
});
