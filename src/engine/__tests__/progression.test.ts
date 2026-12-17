import { describe, expect, it } from 'vitest';
import {
  calculateE1Rm,
  calculateWarmupSets,
  computeProgressionTarget,
  detectPlateau,
} from '../progression';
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
    expect(legPressCold.badgeText).toBe('Richtwert Tag 1');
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
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 45, reps: 10 },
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
