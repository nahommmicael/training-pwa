import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, seedDatabase } from '../../db/database';
import { persistCalibration } from '../../db/onboardingCommit';
import { commitWorkoutCsv } from '../../db/csvImport';
import { beginnerAlternatives, SEED_EXERCISES } from '../../db/seedPlanV2';
import { getHistoryForExercise, getLatestUserBodyweightKg } from '../workoutActions';
import { computeProgressionTarget, detectPlateau, roundDumbbell, stepDumbbell } from '../progression';
import { plateBase } from '../plates';
import { commitOnRirTap, quickExerciseLoad } from '../setDetails';
import { acceptsEdgeBack, TabMemory } from '../navigation';

const csv = 'Date;Workout Name;Exercise Name;Set Order;Weight (kg);Reps\n2026-03-19;A;Bench Press (Barbell);1;40;8';
const params = { targetSets: 1, minReps: 8, maxReps: 12, stepKg: 2, weightUnit: 'per_hand' } as const;

describe('Calibration and imported sessions', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabase(db);
    const store = new Map<string,string>();
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it.each([
    ['Weiblich', 'female', true, 64], ['Männlich', 'male', false, 80], ['Divers', 'neutral', undefined, 72],
  ] as const)('keeps %s after CSV without committing a plan', async (choice, form, female, kg) => {
    await persistCalibration('Weiblich');
    await persistCalibration(choice);
    const [log] = await commitWorkoutCsv(csv, {});
    const id = (await db.settings.get('app'))!.activeProfileId!;
    expect(log.profileId).toBe(id);
    expect((await db.profiles.get(id))?.bodyForm).toBe(form);
    expect(JSON.parse(localStorage.getItem('progress-options:' + id)!).female).toBe(female);
    expect(getLatestUserBodyweightKg([], form)).toBe(kg);
  });

  it('ignores a reduced session for both target and plateau', async () => {
    const [log] = await commitWorkoutCsv(csv, {});
    const reduced = { ...log, lowSleepMode: true, finishedAt: log.finishedAt + 1,
      entries: log.entries.map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, weightKg: 20 })) })) };
    const history = getHistoryForExercise(log.entries[0].exerciseId, [log, reduced, log]);
    expect(history[0].lowSleepMode).toBe(true);
    expect(detectPlateau(history)).toBe(false);
    expect(computeProgressionTarget({ ...params, weightUnit: 'total', historyNewestFirst: history }).suggestedWeightKg).toBe(40);
    for (const [weightKg, next] of [[9,10],[10,12],[12,14]]) {
      const entry = { ...history[1], sets: [{ ...history[1].sets[0], weightKg, reps: 15 }] };
      expect(computeProgressionTarget({ ...params, historyNewestFirst: [entry] }).suggestedWeightKg).toBe(next);
    }
  });
});

it('steps in both directions across 10 kg and calibrates light dumbbells', () => {
  expect([1, 8, 9, 10, 11, 12].map(n => stepDumbbell(n, 1))).toEqual([2,9,10,12,12,14]);
  expect([1, 9, 10, 11, 12, 14].map(n => stepDumbbell(n, -1))).toEqual([1,8,9,10,10,12]);
  expect([0, 6.7, 10.1, 13.2].map(roundDumbbell)).toEqual([1,7,10,14]);
  expect(computeProgressionTarget({ ...params, historyNewestFirst: [], defaultStartKg: 7,
    bodyForm: 'male', userBodyweightKg: 80 }).suggestedWeightKg).toBe(7);
});

it('prioritizes the saved bar over the profile default', () => {
  const bar = SEED_EXERCISES.find(ex => ex.id === 'barbell_bench_press')!;
  expect(plateBase(bar, 'kg', true)).toBe(15);
  expect(plateBase(bar, 'kg')).toBe(20);
  expect(plateBase({ ...bar, setup: { plateBase: { kg: 0 } } }, 'kg', true)).toBe(0);
});

it('links only available beginner alternatives in both directions for assisted lifts', () => {
  const ids = SEED_EXERCISES.map(e => e.id);
  for (const [source, targets] of Object.entries(beginnerAlternatives)) {
    expect(ids).toContain(source);
    for (const target of targets) {
      expect(ids).toContain(target);
      if (source !== 'captain_chair_leg_raise') expect(beginnerAlternatives[target]).toContain(source);
    }
  }
});

it('quick-creates per-hand loads and auto-saves only explicit working RIR', () => {
  expect(quickExerciseLoad('dumbbell', false)).toMatchObject({ weightUnit: 'per_hand', stepKg: 1 });
  expect(quickExerciseLoad('dumbbell', true).weightUnit).toBe('bodyweight_plus');
  for (const n of [0,1,2,3,4]) expect(commitOnRirTap('normal', n)).toBe(true);
  expect(commitOnRirTap('normal', null)).toBe(false);
  expect(commitOnRirTap('drop', 1)).toBe(false);
});

it('retains tab state per profile and defers to exercise focus', () => {
  const m = new TabMemory();
  m.save('scroll:progress', 558);
  m.save('sessionMode', 'low_sleep');
  m.save('scroll:training', 35);
  expect(m.scrollTarget('training')).toBe(35);
  expect(m.read<string>('sessionMode', 'normal')).toBe('low_sleep');
  m.save('pendingFocusExerciseId', 'row');
  expect(m.scrollTarget('progress')).toBeUndefined();
  m.save('pendingFocusExerciseId', null);
  expect(m.scrollTarget('progress')).toBe(558);
  expect(new TabMemory().scrollTarget('progress')).toBe(0);
});

it('requires a clean, deliberate left-edge gesture', () => {
  expect(acceptsEdgeBack(28,65,40,false)).toBe(true);
  expect(acceptsEdgeBack(29,100,0,false)).toBe(false);
  expect(acceptsEdgeBack(1,64,0,false)).toBe(false);
  expect(acceptsEdgeBack(1,80,-50,false)).toBe(false);
  expect(acceptsEdgeBack(1,90,0,true)).toBe(false);
  expect(acceptsEdgeBack(1,-90,0,false)).toBe(false);
});
