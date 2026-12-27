import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, saveExerciseSetup, seedDatabase } from '../../db/database';
import { buildBackupV2Payload, importFullBackup } from '../../db/backup';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type { ActiveSet, ActiveWorkout, Exercise } from '../../types/training';
import { finishActiveWorkout, getHistoryForExercise, swapRemaining } from '../workoutActions';
import { calculateE1Rm, computeProgressionTarget, estimateSwapWeightKg } from '../progression';
import { workoutShareAtlas } from '../shareCards';
import { calculatePlates, plateBase } from '../plates';
import { toCanonicalWeight } from '../weightUnits';
import { buildImportPayload, exportWorkoutsToCsv, parseWorkoutCsv } from '../csvTransfer';

const catalog = new Map(SEED_EXERCISES.map(ex => [ex.id, ex]));
const bench = catalog.get('barbell_bench_press')!;
const set = (id: string, patch: Partial<ActiveSet> = {}): ActiveSet =>
  ({ id, completed: true, weightKg: 50, reps: 10, ...patch });
function workout(sets: ActiveSet[]): ActiveWorkout {
  return { id: 'current', templateId: 'torso_a', templateTitle: 'Torso A', lowSleepMode: false,
    currentExerciseIndex: 0, startedAt: Date.now() - 600000, restTimer: null,
    exercises: [{ slotId: 'original', exerciseId: bench.id, sets, targetSets: sets.length, minReps: 8, maxReps: 12, restSeconds: 90 }] };
}

describe('gym core persistence', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabase(db);
  });

  it('keeps checked and explicit warmups in history without giving them volume, PR, atlas or progression credit', async () => {
    const settings = (await db.settings.get('app'))!;
    const common = { settings, exercisesMap: catalog, templates: SEED_TEMPLATES };
    const prior = await finishActiveWorkout({ ...common, previousLogs: [], active: workout([set('old', { weightKg: 60 })]) });
    const active = workout([set('w', { setType: 'warmup', weightKg: 160 }),
      set('d', { setType: 'drop', rir: 2, feedback: 'too_easy' }),
      set('f', { setType: 'failure', rir: 0, weightKg: 40 })]);
    active.exercises[0].checkedWarmups = {
      2: { weightKg: 110, reps: 5, setType: 'warmup' },
      0: { weightKg: 100, reps: 8, setType: 'warmup' },
    };
    await db.activeWorkout.put(active);
    const { log, prs } = await finishActiveWorkout({ ...common, previousLogs: [prior.log], active: (await db.activeWorkout.get('current'))! });
    const saved = (await db.workoutLogs.get(log.id))!;
    expect(saved).toMatchObject({ totalVolumeKg: 900, totalSets: 2, plannedSets: 2, isPartial: false });
    expect(prs).toEqual([]);
    expect(saved.entries[0].bestE1Rm).toBe(calculateE1Rm(50, 10));
    expect(saved.entries[0].sets.map(s => s.setType)).toEqual(['warmup', 'warmup', 'warmup', 'drop', 'failure']);
    // Checked warmups persist in deterministic index order (0 before 2)
    expect(saved.entries[0].sets[0].weightKg).toBe(100);
    expect(saved.entries[0].sets[1].weightKg).toBe(110);
    expect(saved.entries[0].sets[3]).toMatchObject({ rir: 2, feedback: 'too_easy' });
    expect(saved.entries[0].sets[4].rir).toBe(0);
    expect(workoutShareAtlas(saved, catalog).total).toBe(2);
    const history = getHistoryForExercise(bench.id, [saved]);
    expect(history[0].sets).toHaveLength(2);
    const params = { targetSets: 2, minReps: 8, maxReps: 12, stepKg: 2.5, weightUnit: bench.weightUnit };
    expect(computeProgressionTarget({ ...params, historyNewestFirst: saved.entries }))
      .toEqual(computeProgressionTarget({ ...params, historyNewestFirst: history }));
    const preview = parseWorkoutCsv(exportWorkoutsToCsv([saved]), SEED_EXERCISES, []);
    const imported = buildImportPayload({ preview, catalog: SEED_EXERCISES, mappingOverrides: {}, existingLogs: [] }).newLogs[0];
    expect(imported.totalVolumeKg).toBe(900);
    expect(imported.entries[0].sets).toEqual(saved.entries[0].sets);
  });

  it('restores built-ins and custom setups before seeding and preserves cleared fields', async () => {
    const custom: Exercise = { ...bench, id: 'custom-bench', isCustom: true, setup: {} };
    await db.exercises.put(custom);
    await saveExerciseSetup(bench.id, { notes: 'Grip', seat: '4', plateBase: { kg: 15, lbs: 35 } });
    await saveExerciseSetup(custom.id, { notes: 'Slow', cable: '3' });
    const backup = JSON.stringify(await buildBackupV2Payload());
    await db.delete();
    await db.open();
    await importFullBackup(backup, { restoreOnlyIfEmpty: true });
    await seedDatabase(db);
    expect((await db.exercises.get(bench.id))?.setup).toEqual({ notes: 'Grip', seat: '4', plateBase: { kg: 15, lbs: 35 } });
    expect((await db.exercises.get(custom.id))?.setup).toEqual({ notes: 'Slow', cable: '3' });
    await saveExerciseSetup(bench.id, { notes: undefined });
    const cleared = JSON.stringify(await buildBackupV2Payload());
    await saveExerciseSetup(bench.id, { notes: 'later' });
    await importFullBackup(cleared);
    expect((await db.exercises.get(bench.id))?.setup.notes).toBeUndefined();
  });

  it('restores a previously empty catalog setup over a later note', async () => {
    const earlier = JSON.stringify(await buildBackupV2Payload());
    await saveExerciseSetup(bench.id, { notes: 'added later' });
    await importFullBackup(earlier);
    expect((await db.exercises.get(bench.id))?.setup.notes).toBeUndefined();
  });

  it('exports legacy notes even when no preference row exists', async () => {
    await db.exercises.update(bench.id, { setup: { notes: 'legacy' } });
    expect((await buildBackupV2Payload()).exercisePrefs.find(p => p.exerciseId === bench.id)?.setup.notes).toBe('legacy');
  });
});

it('retains the original completed sets, even out of order, and preserves the plan slot for future swaps', () => {
  const active = workout([set('a'), set('b', { completed: false }), set('c', { setType: 'drop' })]);
  const swapped = swapRemaining(active, 0, 'db_incline_press', [set('x', { completed: false }), set('y', { completed: false })]);
  expect(swapped.exercises[0].sets.map(s => s.id)).toEqual(['a','c']);
  expect(swapped.exercises[0].slotId).not.toBe('original');
  expect(swapped.exercises[1]).toMatchObject({ exerciseId: 'db_incline_press', targetSets: 1, slotId: 'original' });
  expect(swapped.exercises[1].sets).toHaveLength(1);
  expect(swapped.currentExerciseIndex).toBe(1);
  expect(active.exercises[0].sets).toHaveLength(3);
});

it('uses a conservative start on unknown pairs, even for custom equipment', () => {
  const estimate = (defaultStartKg?: number) => estimateSwapWeightKg({ fromExercise: bench, currentWeightKg: 150,
    toExercise: { ...bench, id: 'custom', defaultStartKg, stepKg: 2.5 } });
  expect(estimate(30)).toBeGreaterThan(0);
  expect(estimate(30)).toBeLessThan(30);
  expect(estimate()).toBe(2.5);
});

describe('matched plates', () => {
  it('uses standard kg and lbs pairs per side', () => {
    expect(calculatePlates(100, 20, 'kg')).toEqual({ exact: true, total: 100, perSide: [{weight:25,count:1},{weight:15,count:1}] });
    expect(calculatePlates(toCanonicalWeight(225, 'lbs'), 45, 'lbs')).toEqual({ exact: true, total: 225, perSide: [{weight:45,count:2}] });
  });
  it('rounds to the nearest load, down on ties, never below the bar', () => {
    expect(calculatePlates(81.25, 20, 'kg')).toMatchObject({ exact: false, total: 80 });
    expect(calculatePlates(82, 20, 'kg').total).toBe(82.5);
    expect(calculatePlates(12, 15, 'kg')).toEqual({ exact: false, total: 15, perSide: [] });
  });
  it('handles zero sleds, EZ bars and saved overrides', () => {
    expect(plateBase(catalog.get('leg_press_mid')!, 'kg')).toBe(0);
    expect(plateBase(catalog.get('ez_bar_curl')!, 'kg')).toBe(10);
    expect(plateBase({ ...bench, setup: { plateBase: { lbs: 35 } } }, 'lbs')).toBe(35);
    expect(calculatePlates(100, 0, 'kg').perSide).toEqual([{weight:25,count:2}]);
  });
});
