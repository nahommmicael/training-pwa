import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../../db/seedPlanV2';
import { estimateWorkoutMinutes } from '../../../engine/workoutActions';
import { blankDraft, evaluateDraft, goals, practice, recoveryNotice, type Slot } from '../onboardingEngine';

const exercises = new Map(SEED_EXERCISES.map(exercise => [exercise.id, exercise]));
const slot: Slot = { slotId: 'a', primaryExerciseId: 'leg_press_mid', alternativeExerciseIds: [], targetSets: 3, minReps: 8, maxReps: 12, restSeconds: 120, warmupEnabled: true };

describe('conservative session time and recovery copy', () => {
  it('includes a general and exercise-specific warm-up, actual rests, and a station change', () => {
    const single = estimateWorkoutMinutes([slot], 'normal', exercises);
    const two = estimateWorkoutMinutes([slot, { ...slot, slotId: 'b' }], 'normal', exercises);
    expect(single).toBeGreaterThanOrEqual(17);
    expect(two).toBeGreaterThan(single + 10);
    expect(estimateWorkoutMinutes([{ ...slot, warmupEnabled: false }], 'normal', exercises)).toBeLessThan(single);
    expect(estimateWorkoutMinutes([{ ...slot, restSeconds: 180 }], 'normal', exercises)).toBeGreaterThanOrEqual(single + 2);
    expect(estimateWorkoutMinutes([slot], 'express', exercises)).toBeLessThan(single);
  });
  it('budgets timed exercises by seconds instead of treating them as short working sets', () => {
    const plank = { ...slot, primaryExerciseId: 'plank', warmupEnabled: false, targetSets: 3, restSeconds: 60 };
    expect(estimateWorkoutMinutes([{ ...plank, minReps: 60, maxReps: 90 }], 'normal', exercises))
      .toBeGreaterThan(estimateWorkoutMinutes([{ ...plank, minReps: 20, maxReps: 30 }], 'normal', exercises));
  });
  it('keeps a five-day beginner gym plan deliberately moderate within the hour', () => {
    const result = evaluateDraft({ ...blankDraft(), place: 'Fitnessstudio', frequency: 5, days: [0, 1, 2, 3, 4], goal: goals[0], experience: practice[0], duration: 60 });
    expect(result.ready).toBe(true);
    expect(result.plan.units).toHaveLength(5);
    expect(result.plan.units.every(unit => unit.estimatedMinutes >= 25 && unit.estimatedMinutes <= 60)).toBe(true);
    expect(result.plan.units.some(unit => unit.estimatedMinutes < 50)).toBe(true);
  });
  it('describes the hybrid realistically in both languages', () => {
    const notice = recoveryNotice([0, 1, 2, 3, 4], 'ppl_ul');
    expect(notice?.body).toContain('Push- und Pull-Einheiten');
    expect(notice?.body).not.toContain('wechseln sich ab');
    expect(notice?.bodyEn).toContain('push and pull');
    expect(notice?.manual).toBe(false);
  });
});
