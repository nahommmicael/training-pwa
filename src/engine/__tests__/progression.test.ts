import { toCanonicalWeight, toDisplayWeight } from '../weightUnits';
import { describe, expect, it } from 'vitest';
import {
  applyFollowSetAdjustment, liveIncrease,
  calibrateStartWeight,
  calculateE1Rm,
  calculateWarmupSets,
  computeProgressionTarget,
  detectPlateau,
  estimateSwapWeightKg,
} from '../progression';
import type { ActiveSet, Exercise } from '../../types/training';
import { calculateRolling7DayWeight } from '../recomp';
import type { BodyMetric, LoggedExerciseEntry } from '../../types/training';

function makeEntry(
  sets: Array<{ weightKg: number; reps: number; rir?: 'too_easy' | 'optimal' | 'limit' }>,
): LoggedExerciseEntry {
  const mapped = sets.map((s) => ({
    weightKg: s.weightKg,
    reps: s.reps,
    rir: s.rir ?? 'optimal',
  }));
  return {
    exerciseId: 'test_ex',
    exerciseName: 'Test Übung',
    primaryMuscle: 'chest_upper',
    sets: mapped,
    bestE1Rm: Math.max(...mapped.map((s) => calculateE1Rm(s.weightKg, s.reps))),
    isPr: false,
  };
}

describe('progression engine & machine biomechanics', () => {
  it('uses 80-kg calibrated Day-1 reference weight on cold start (e.g. 80 kg on Leg Press)', () => {
    const legPressCold = computeProgressionTarget({
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 6,
      maxReps: 10,
      stepKg: 5,
      weightUnit: 'total',
      defaultStartKg: 80,
      userBodyweightKg: 80,
    });
    expect(legPressCold.status).toBe('first_time');
    expect(legPressCold.suggestedWeightKg).toBe(80);
    expect(legPressCold.badgeText).toBe('Startwert');
  });

  it('never suggests 10 kg warmup on Leg Press (respects 50 kg floor & 5 kg plates)', () => {
    // Below or near 50 kg floor -> no silly micro-warmups
    expect(
      calculateWarmupSets(20, 5, { weightUnit: 'total', minWarmupKg: 50 }),
    ).toEqual([]);
    expect(
      calculateWarmupSets(55, 5, { weightUnit: 'total', minWarmupKg: 50 }),
    ).toEqual([]);

    // At 65 kg -> 1 clean warmup set at 50 kg
    expect(
      calculateWarmupSets(65, 5, { weightUnit: 'total', minWarmupKg: 50 }),
    ).toEqual([{ label: 'Warm-up', weightKg: 50, reps: 8 }]);

    // At 80 kg -> 50 kg x 8 and 60 kg x 4 (strict 5 kg multiples!)
    expect(
      calculateWarmupSets(80, 5, { weightUnit: 'total', minWarmupKg: 50 }),
    ).toEqual([
      { label: 'Satz 1', weightKg: 50, reps: 8 },
      { label: 'Satz 2', weightKg: 60, reps: 4 },
    ]);

    // At 100 kg -> 55 kg x 8 and 80 kg x 4
    expect(
      calculateWarmupSets(100, 5, { weightUnit: 'total', minWarmupKg: 50 }),
    ).toEqual([
      { label: 'Satz 1', weightKg: 55, reps: 8 },
      { label: 'Satz 2', weightKg: 80, reps: 4 },
    ]);
  });

  it('rounds dumbbell warmups strictly to 2-kg steps (no phantom 17.5 kg dumbbells)', () => {
    const rdl16 = calculateWarmupSets(16, 2, {
      weightUnit: 'per_hand',
      minWarmupKg: 10,
    });
    expect(rdl16).toEqual([{ label: 'Warm-up', weightKg: 10, reps: 8 }]);

    const press24 = calculateWarmupSets(24, 2, {
      weightUnit: 'per_hand',
      minWarmupKg: 8,
    });
    expect(press24).toEqual([
      { label: 'Satz 1', weightKg: 14, reps: 8 },
      { label: 'Satz 2', weightKg: 18, reps: 4 },
    ]);
  });

  it('inverts progression on assisted counterweight machines (less assistance = stronger)', () => {
    const cold = computeProgressionTarget({
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 5,
      weightUnit: 'assisted',
      defaultStartKg: 25,
      userBodyweightKg: 80,
    });
    expect(cold.suggestedWeightKg).toBe(25);

    const progressed = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 25, reps: 12 },
          { weightKg: 25, reps: 12 },
          { weightKg: 25, reps: 12 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 5,
      weightUnit: 'assisted',
      userBodyweightKg: 80,
    });
    expect(progressed.status).toBe('increase_weight');
    expect(progressed.suggestedWeightKg).toBe(20); // 25 kg -> 20 kg assistance!
    expect(progressed.badgeText).toBe('-5 kg Hilfe');

    // e1RM increases as assistance drops
    const e1At25 = calculateE1Rm(25, 10, {
      weightUnit: 'assisted',
      userBodyweightKg: 80,
    });
    const e1At20 = calculateE1Rm(20, 10, {
      weightUnit: 'assisted',
      userBodyweightKg: 80,
    });
    expect(e1At20).toBeGreaterThan(e1At25);
  });

  it('tracks real rising e1RM on 0 kg bodyweight_plus exercises', () => {
    const e10 = calculateE1Rm(0, 10, {
      weightUnit: 'bodyweight_plus',
      userBodyweightKg: 80,
      bodyweightFactor: 0.35,
    });
    const e15 = calculateE1Rm(0, 15, {
      weightUnit: 'bodyweight_plus',
      userBodyweightKg: 80,
      bodyweightFactor: 0.35,
    });
    expect(e10).toBeGreaterThan(0);
    expect(e15).toBeGreaterThan(e10);
  });

  it('keeps weight and encourages more reps while building up', () => {
    // Top set not yet at maxReps -> build reps instead of increasing.
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 9 },
          { weightKg: 45, reps: 9 },
          { weightKg: 45, reps: 8 },
        ]),
      ],
      targetSets: 3,
      minReps: 6,
      maxReps: 10,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(res.status).toBe('build_reps');
    expect(res.suggestedWeightKg).toBe(45);
    expect(res.headline).toContain('Ziel heute');

    const resEn = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 9 },
          { weightKg: 45, reps: 9 },
          { weightKg: 45, reps: 8 },
        ]),
      ],
      targetSets: 3,
      minReps: 6,
      maxReps: 10,
      stepKg: 2.5,
      weightUnit: 'total',
      lang: 'en',
    });
    expect(resEn.status).toBe('build_reps');
    expect(resEn.headline).toContain('Target today:');
  });

  it('dynamic double progression: top set unlock + others in range increases weight', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 12 },
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(res.status).toBe('increase_weight');
    expect(res.suggestedWeightKg).toBe(47.5);
    expect(res.lastSummary).toBe('45×12 · 45×10 · 45×10');
  });

  it('consolidates instead of increasing when a limit set is present', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 12, rir: 'limit' },
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(res.status).toBe('consolidate');
    expect(res.suggestedWeightKg).toBe(45);
  });

  it('scales a 64 kg female Day-1 upper-body start weight down into the beginner range', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
      defaultStartKg: 35,
      userBodyweightKg: 64,
      female: true,
      primaryMuscle: 'chest',
    });
    expect(res.suggestedWeightKg).toBe(20);
    expect(res.status).toBe('first_time');
  });

  it('excludes time-based exercises (plank) from e1RM', () => {
    expect(calculateE1Rm(0, 60, { isTimeBased: true })).toBe(0);
    expect(calculateE1Rm(40, 20)).toBe(calculateE1Rm(40, 15)); // reps capped at 15
  });

  it('uses Sek. for time-based bodyweight exercises and scales female lower vs. upper start weights', () => {
    const plankCold = computeProgressionTarget({
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 45,
      maxReps: 60,
      stepKg: 2.5,
      weightUnit: 'bodyweight_plus',
      defaultStartKg: 0,
      userBodyweightKg: 64,
      female: true,
      primaryMuscle: 'abs',
      isTimeBased: true,
    });
    expect(plankCold.headline).toContain('Sek.');
    expect(plankCold.suggestedWeightKg).toBe(0);

    const plankNext = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 0, reps: 60 },
          { weightKg: 0, reps: 60 },
          { weightKg: 0, reps: 60 },
        ]),
      ],
      targetSets: 3,
      minReps: 45,
      maxReps: 60,
      stepKg: 2.5,
      weightUnit: 'bodyweight_plus',
      isTimeBased: true,
    });
    expect(plankNext.status).toBe('build_reps');
    expect(plankNext.suggestedWeightKg).toBe(0);
    expect(plankNext.headline).toContain('Sek.');

    const upperFemale = calibrateStartWeight({
      defaultStartKg: 40,
      stepKg: 2.5,
      weightUnit: 'total',
      userBodyweightKg: 64,
      female: true,
      primaryMuscle: 'chest',
    });
    const lowerFemale = calibrateStartWeight({
      defaultStartKg: 40,
      stepKg: 2.5,
      weightUnit: 'total',
      userBodyweightKg: 64,
      female: true,
      primaryMuscle: 'glutes',
    });
    expect(lowerFemale).toBeGreaterThan(upperFemale);
  });

  it('unlocks +2.5 kg increase once all target sets hit maxReps', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
        ]),
      ],
      targetSets: 3,
      minReps: 6,
      maxReps: 10,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(res.status).toBe('increase_weight');
    expect(res.suggestedWeightKg).toBe(47.5);
    expect(res.suggestedReps).toBe(6);
    expect(res.badgeText).toBe('+2,5 kg');
  });

  it('protects against >15% jump (e.g. 10 kg with 5 kg step) requiring +2 extra reps', () => {
    const atMax = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 10, reps: 15 },
          { weightKg: 10, reps: 15 },
          { weightKg: 10, reps: 15 },
        ]),
      ],
      targetSets: 3,
      minReps: 10,
      maxReps: 15,
      stepKg: 5,
      weightUnit: 'total',
    });
    expect(atMax.isLargeJump).toBe(true);
    expect(atMax.status).toBe('micro_reps');
    expect(atMax.suggestedWeightKg).toBe(10);

    const unlocked = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 10, reps: 17 },
          { weightKg: 10, reps: 17 },
          { weightKg: 10, reps: 17 },
        ]),
      ],
      targetSets: 3,
      minReps: 10,
      maxReps: 15,
      stepKg: 5,
      weightUnit: 'total',
    });
    expect(unlocked.status).toBe('increase_weight');
    expect(unlocked.suggestedWeightKg).toBe(15);
  });

  it('handles 0 kg bodyweight_plus progression cleanly', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 0, reps: 15 },
          { weightKg: 0, reps: 15 },
          { weightKg: 0, reps: 15 },
        ]),
      ],
      targetSets: 3,
      minReps: 10,
      maxReps: 15,
      stepKg: 2.5,
      weightUnit: 'bodyweight_plus',
    });
    expect(res.status).toBe('increase_weight');
    expect(res.suggestedWeightKg).toBe(2.5);
  });

  it('detects plateau after 3 stagnant sessions', () => {
    const s = makeEntry([
      { weightKg: 50, reps: 8 },
      { weightKg: 50, reps: 8 },
      { weightKg: 50, reps: 8 },
    ]);
    expect(detectPlateau([s, s, s])).toBe(true);

    const improved = makeEntry([
      { weightKg: 50, reps: 9 },
      { weightKg: 50, reps: 8 },
      { weightKg: 50, reps: 8 },
    ]);
    expect(detectPlateau([improved, s, s])).toBe(false);
  });
});

describe('follow-set adjustment & swap weight estimation', () => {
  const baseSet = (
    id: string,
    weightKg: number,
    completed = false,
  ): ActiveSet => ({
    id,
    weightKg,
    reps: 10,
    completed,
    rir: 'optimal',
  });

  it('propagates +5 kg from the completed set to ALL following open sets', () => {
    const sets = [
      baseSet('s1', 50, true),
      baseSet('s2', 50),
      baseSet('s3', 50),
    ];
    const next = applyFollowSetAdjustment({
      sets,
      completedSetId: 's1',
      deltaKg: 5,
      rir: 'too_easy',
    });

    expect(next[0].rir).toBe('too_easy');
    expect(next[0].weightKg).toBe(50);
    expect(next[1].weightKg).toBe(55);
    expect(next[2].weightKg).toBe(55);
  });

  it('uses the completed set weight as reference, not the following set weight', () => {
    const sets = [
      baseSet('s1', 60, true),
      baseSet('s2', 42.5),
      baseSet('s3', 100),
    ];
    const next = applyFollowSetAdjustment({
      sets,
      completedSetId: 's1',
      deltaKg: 5,
      rir: 'too_easy',
    });

    // Both following open sets become 65, not 42.5+5 nor 100+5
    expect(next[1].weightKg).toBe(65);
    expect(next[2].weightKg).toBe(65);
  });

  it('ignores already completed following sets and preserves earlier sets', () => {
    const sets = [
      baseSet('s0', 20),
      baseSet('s1', 50, true),
      baseSet('s2', 50, true),
      baseSet('s3', 50),
    ];
    const next = applyFollowSetAdjustment({
      sets,
      completedSetId: 's1',
      deltaKg: -5,
      rir: 'limit',
    });

    expect(next[0].weightKg).toBe(20); // earlier open set untouched
    expect(next[1].rir).toBe('limit');
    expect(next[2].weightKg).toBe(50); // already completed -> untouched
    expect(next[3].weightKg).toBe(45); // only remaining open following set
  });

  const makeEx = (
    id: string,
    opts: Partial<Exercise> = {},
  ): Exercise => ({
    id,
    name: id,
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    weightUnit: 'total',
    isUnilateral: false,
    stepKg: 2.5,
    setup: {},
    cues: [],
    ...opts,
  });

  it('converts machine press -> dumbbell press per hand with 0.40x and -10% safety', () => {
    const from = makeEx('incline_chest_press');
    const to = makeEx('db_incline_press', {
      weightUnit: 'per_hand',
      stepKg: 2,
    });
    // 40 kg machine -> 16 kg/hand raw -> 14.4 kg -> round to 2 kg step
    expect(estimateSwapWeightKg({ fromExercise: from, toExercise: to, currentWeightKg: 40 })).toBe(14);
  });

  it('converts dumbbell press per hand -> machine press with 2.1x', () => {
    const from = makeEx('flat_db_press', { weightUnit: 'per_hand', stepKg: 2 });
    const to = makeEx('horizontal_chest_press');
    // 20 kg/hand -> 42 kg raw -> 37.8 kg -> round to 2.5 kg step
    expect(
      estimateSwapWeightKg({ fromExercise: from, toExercise: to, currentWeightKg: 20 }),
    ).toBe(37.5);
  });

  it('converts shoulder press machine -> dumbbell shoulder press with 0.41x', () => {
    const from = makeEx('shoulder_press_machine');
    const to = makeEx('seated_db_shoulder_press', {
      weightUnit: 'per_hand',
      stepKg: 2,
    });
    // 30 kg machine -> 12.3 kg/hand raw -> 11.07 kg -> round to 2 kg step
    expect(estimateSwapWeightKg({ fromExercise: from, toExercise: to, currentWeightKg: 30 })).toBe(12);
  });

  it('converts leg press <-> squat and leg press <-> single-leg press', () => {
    expect(
      estimateSwapWeightKg({
        fromExercise: makeEx('leg_press_mid', { stepKg: 5 }),
        toExercise: makeEx('barbell_back_squat', { stepKg: 2.5 }),
        currentWeightKg: 100,
      }),
    ).toBe(37.5); // 42 kg raw -> 37.8 -> 37.5

    expect(
      estimateSwapWeightKg({
        fromExercise: makeEx('leg_press_mid', { stepKg: 5 }),
        toExercise: makeEx('single_leg_press', { stepKg: 5 }),
        currentWeightKg: 80,
      }),
    ).toBe(35); // 40 kg raw -> 36 -> 35
  });

  it('accounts for bodyweight in squat -> bulgarian split squat conversion', () => {
    const from = makeEx('barbell_back_squat', { stepKg: 2.5 });
    const to = makeEx('bulgarian_split_squat', {
      weightUnit: 'bodyweight_plus',
      stepKg: 2,
    });
    // 60 kg squat, 80 kg bw: 0.3*60 - 0.15*80 = 6 kg -> *0.9 = 5.4 -> round 2 kg step = 6
    expect(
      estimateSwapWeightKg({
        fromExercise: from,
        toExercise: to,
        currentWeightKg: 60,
        userBodyweightKg: 80,
      }),
    ).toBe(6);
  });
});

describe('recomp analytics', () => {
  it('computes 7-day rolling weight average and weekly delta', () => {
    const metrics: BodyMetric[] = [];
    for (let i = 1; i <= 14; i++) {
      const day = String(i).padStart(2, '0');
      metrics.push({
        id: `m_${i}`,
        date: `2026-12-${day}`,
        weightKg: i <= 7 ? 80.5 : 80.0,
        createdAt: i,
      });
    }
    const res = calculateRolling7DayWeight(metrics);
    expect(res.current7dAvg).toBe(80);
    expect(res.prev7dAvg).toBe(80.5);
    expect(res.weeklyDeltaKg).toBe(-0.5);
  });
});

describe('Paket 2 calibration (male / neutral / female) & bodyweight_plus', () => {
  it('calibrates neutral start weights, assisted load, and initial reps between male and female with no NaN', () => {
    const maleStart = calibrateStartWeight({
      defaultStartKg: 40,
      stepKg: 2.5,
      weightUnit: 'total',
      bodyForm: 'male',
      primaryMuscle: 'chest',
    });
    const neutralStart = calibrateStartWeight({
      defaultStartKg: 40,
      stepKg: 2.5,
      weightUnit: 'total',
      bodyForm: 'neutral',
      primaryMuscle: 'chest',
    });
    const femaleStart = calibrateStartWeight({
      defaultStartKg: 40,
      stepKg: 2.5,
      weightUnit: 'total',
      bodyForm: 'female',
      primaryMuscle: 'chest',
    });
    expect(Number.isFinite(neutralStart)).toBe(true);
    expect(neutralStart).toBeGreaterThan(femaleStart);
    expect(neutralStart).toBeLessThan(maleStart);

    const maleAssist = calibrateStartWeight({
      defaultStartKg: 30,
      stepKg: 5,
      weightUnit: 'assisted',
      bodyForm: 'male',
      primaryMuscle: 'lats',
    });
    const neutralAssist = calibrateStartWeight({
      defaultStartKg: 30,
      stepKg: 5,
      weightUnit: 'assisted',
      bodyForm: 'neutral',
      primaryMuscle: 'lats',
    });
    const femaleAssist = calibrateStartWeight({
      defaultStartKg: 30,
      stepKg: 5,
      weightUnit: 'assisted',
      bodyForm: 'female',
      primaryMuscle: 'lats',
    });
    expect(neutralAssist).toBeGreaterThanOrEqual(maleAssist);
    expect(neutralAssist).toBeLessThanOrEqual(femaleAssist);

    const coldNeutral = computeProgressionTarget({
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
      defaultStartKg: 40,
      bodyForm: 'neutral',
      primaryMuscle: 'chest',
    });
    expect(Number.isFinite(coldNeutral.suggestedWeightKg)).toBe(true);
    expect(coldNeutral.suggestedReps).toBe(10);
  });

  it('computes valid e1RM and volume for bodyweight_plus at 0 kg and with added weight', () => {
    const bwZeroE1 = calculateE1Rm(0, 10, {
      weightUnit: 'bodyweight_plus',
      userBodyweightKg: 72,
      bodyweightFactor: 0.65,
    });
    const bwPlusE1 = calculateE1Rm(10, 10, {
      weightUnit: 'bodyweight_plus',
      userBodyweightKg: 72,
      bodyweightFactor: 0.65,
    });
    expect(bwZeroE1).toBeGreaterThan(0);
    expect(bwPlusE1).toBeGreaterThan(bwZeroE1);
  });
});

describe('progression with session-specific targets and equipment', () => {
  const params = { targetSets: 3, minReps: 8, maxReps: 12, weightUnit: 'per_hand', stepKg: 1 } as const;
  const set = { weightKg: 20, reps: 12 };
  it('requires all planned work sets and treats reduced sessions as references', () => {
    const target = (entry: LoggedExerciseEntry) => computeProgressionTarget({ ...params, historyNewestFirst: [entry] });
    const partial = makeEntry([set]);
    partial.sets.push({ ...set, setType: 'warmup' });
    expect(target(partial).suggestedWeightKg).toBe(20);
    expect(target(makeEntry([set, set, set])).suggestedWeightKg).toBe(22);
    for (const sessionMode of ['express', 'low_sleep'] as const) {
      expect(target({ ...makeEntry([set, set]), sessionMode, plannedWorkSets: 2 })).toMatchObject({ suggestedWeightKg: 20, reason: 'reduced' });
      expect(target({ ...partial, sessionMode, plannedWorkSets: 2 }).suggestedWeightKg).toBe(20);
    }
  });
  it('uses the explicit rack step and aligns imperial loads to a real plate step', () => {
    const input = { ...params, historyNewestFirst: [makeEntry([set, set, set])], customWeightStep: true };
    expect(computeProgressionTarget(input).suggestedWeightKg).toBe(21);
    const imperial = computeProgressionTarget({ ...input, displayUnit: 'lbs' });
    expect(imperial.suggestedWeightKg * 2.20462262).toBeCloseTo(45);
  });
  it('uses repetitions on open working sets when the smallest live increment is too large', () => {
    expect(liveIncrease(10, 12, 'per_hand', 80)).toBe(false);
    expect(liveIncrease(20, 23, 'total', 80)).toBe(true);
    expect(liveIncrease(70, 65, 'assisted', 80)).toBe(false);
    const sets = [{ id: 'a', completed: true, weightKg: 10, reps: 12 }, { id: 'b', completed: false, weightKg: 10, reps: 10 }];
    const result = applyFollowSetAdjustment({ sets, completedSetId: 'a', deltaKg: 2, rir: 'too_easy', allowIncrease: (kg, next) => liveIncrease(kg, next, 'per_hand', 80) });
    expect(result[1]).toMatchObject({ weightKg: 10, reps: 11 });
  });
});

describe('context-aware load calibration', () => {
  const params = { targetSets: 3, minReps: 8, maxReps: 12, weightUnit: 'total', stepKg: 2.5 } as const;
  const entry = (kg: number, reps = 12) => makeEntry(Array(3).fill({ weightKg: kg, reps }));

  it('does not combine an earlier high rep count with a later heavy single', () => {
    const mixed = entry(40);
    mixed.sets[2] = { weightKg: 60, reps: 8 };
    expect(computeProgressionTarget({ ...params, historyNewestFirst: [mixed] }))
      .toMatchObject({ reason: 'mixed', suggestedWeightKg: 40 });
  });

  it('prefers regular work and holds reduced-only or imported references', () => {
    for (const flags of [{ comebackMode: true }, { lowSleepMode: true }, { sessionMode: 'express' as const }]) {
      const reduced = { ...entry(30), ...flags };
      expect(computeProgressionTarget({ ...params, historyNewestFirst: [reduced, entry(50)] }).suggestedWeightKg).toBe(52.5);
      expect(computeProgressionTarget({ ...params, historyNewestFirst: [reduced] }).suggestedWeightKg).toBe(30);
    }
    expect(computeProgressionTarget({ ...params, historyNewestFirst: [entry(40)], referenceOnly: true }))
      .toMatchObject({ reason: 'fallback', suggestedWeightKg: 40 });
  });

  it('uses the actual load for assistance, additional weight and imperial plate increments', () => {
    const assisted = { ...params, weightUnit: 'assisted' as const, stepKg: 5, userBodyweightKg: 80 };
    expect(computeProgressionTarget({ ...assisted, historyNewestFirst: [entry(70)] }))
      .toMatchObject({ status: 'micro_reps', suggestedWeightKg: 70 });
    expect(computeProgressionTarget({ ...assisted, historyNewestFirst: [entry(25)], comebackMode: true }).suggestedWeightKg).toBe(30);
    expect(computeProgressionTarget({ ...params, weightUnit: 'bodyweight_plus', bodyweightFactor: 0.7,
      historyNewestFirst: [entry(5)] }).suggestedWeightKg).toBe(7.5);
    const imperial = computeProgressionTarget({ ...params, displayUnit: 'lbs', baseKg: toCanonicalWeight(45, 'lbs'),
      historyNewestFirst: [entry(toCanonicalWeight(135, 'lbs'))] });
    expect(toDisplayWeight(imperial.suggestedWeightKg, 'lbs')).toBeCloseTo(140);
    expect(computeProgressionTarget({ ...params, isTimeBased: true, historyNewestFirst: [entry(0, 40)] }))
      .toMatchObject({ suggestedWeightKg: 0, suggestedReps: 45 });
  });

  it('does not round a partial performance up and adds seconds for timed feedback', () => {
    const partial = makeEntry([{ weightKg: 24, reps: 12 }]);
    expect(computeProgressionTarget({ ...params, historyNewestFirst: [partial] }))
      .toMatchObject({ reason: 'partial', suggestedWeightKg: 22.5 });
    const sets = [{ id: 'a', completed: true, weightKg: 0, reps: 45 },
      { id: 'b', completed: false, weightKg: 0, reps: 45 }];
    expect(applyFollowSetAdjustment({ sets, completedSetId: 'a', deltaKg: 2.5, secondsStep: 5, rir: 'too_easy' })[1])
      .toMatchObject({ weightKg: 0, reps: 50 });
  });

  it('protects edited, completed, drop and warm-up sets on live feedback', () => {
    const set = { id: 'a', completed: true, weightKg: 50, reps: 10 };
    const open = { ...set, completed: false };
    const sets = [set, { ...open, id: 'b', manuallyEdited: true }, { ...set, id: 'c' },
      { ...open, id: 'd', setType: 'drop' as const }, { ...open, id: 'e', setType: 'warmup' as const }];
    for (const deltaKg of [5, -5]) {
      const result = applyFollowSetAdjustment({ sets, completedSetId: 'a', deltaKg, rir: deltaKg > 0 ? 'too_easy' : 'limit' });
      expect(result.slice(1)).toEqual(sets.slice(1));
    }
  });
});
