import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  computeSetVolumeKg,
  estimateWorkoutMinutes,
  isLoggableSet,
  resolveSlotForSessionMode,
} from '../workoutActions';
import type { ActiveSet, Exercise } from '../../types/training';

const exercisesMap = new Map<string, Exercise>(
  SEED_EXERCISES.map((e) => [e.id, e]),
);

describe('isLoggableSet', () => {
  const set = (patch: Partial<ActiveSet>): ActiveSet => ({
    id: 's1',
    weightKg: 20,
    reps: 10,
    completed: true,
    rir: 'optimal',
    ...patch,
  });

  it('excludes warmup sets from logging', () => {
    expect(isLoggableSet(set({}))).toBe(true);
    expect(isLoggableSet(set({ isWarmup: true }))).toBe(false);
    expect(isLoggableSet(set({ reps: 0 }))).toBe(false);
    expect(isLoggableSet(set({ completed: false }))).toBe(false);
  });
});

describe('resolveSlotForSessionMode & estimateWorkoutMinutes', () => {
  it('never increases 1-set or short-rest slots in express mode', () => {
    const singleSetShortRest = {
      targetSets: 1,
      restSeconds: 30,
      warmupEnabled: false,
    };

    expect(resolveSlotForSessionMode(singleSetShortRest, 'normal')).toEqual({
      targetSets: 1,
      restSeconds: 30,
      warmupEnabled: false,
    });
    expect(resolveSlotForSessionMode(singleSetShortRest, 'low_sleep')).toEqual({
      targetSets: 1,
      restSeconds: 30,
      warmupEnabled: false,
    });
    expect(resolveSlotForSessionMode(singleSetShortRest, 'express')).toEqual({
      targetSets: 1,
      restSeconds: 30,
      warmupEnabled: false,
    });
  });

  it('trims multi-set compound and isolation slots cleanly across modes', () => {
    const compound4Sets = {
      targetSets: 4,
      restSeconds: 150,
      warmupEnabled: true,
    };
    const isolation3Sets = {
      targetSets: 3,
      restSeconds: 90,
      warmupEnabled: false,
    };

    expect(resolveSlotForSessionMode(compound4Sets, 'express', { index: 0 })).toEqual({
      targetSets: 3,
      restSeconds: 60,
      warmupEnabled: true,
    });
    expect(resolveSlotForSessionMode(isolation3Sets, 'express')).toEqual({
      targetSets: 2,
      restSeconds: 45,
      warmupEnabled: false,
    });
    expect(resolveSlotForSessionMode(isolation3Sets, 'low_sleep')).toEqual({
      targetSets: 2,
      restSeconds: 90,
      warmupEnabled: false,
    });
  });

  it('compresses rear isolation slots to 1 set in pure 2-set plans (express)', () => {
    const isolation = { targetSets: 2, restSeconds: 75, warmupEnabled: false };
    const res = resolveSlotForSessionMode(isolation, 'express', {
      index: 3,
      planTargetSets: [2, 2, 2, 2, 2],
    });
    expect(res.targetSets).toBe(1);
    expect(res.restSeconds).toBe(45);
  });

  it('saves at least 25% time in express mode on a 2-set plan', () => {
    const twoSetPlan = [
      { primaryExerciseId: 'incline_chest_press', targetSets: 2, restSeconds: 120, warmupEnabled: true },
      { primaryExerciseId: 'lat_pulldown_wide', targetSets: 2, restSeconds: 120, warmupEnabled: true },
      { primaryExerciseId: 'cable_lateral_raise', targetSets: 2, restSeconds: 75 },
      { primaryExerciseId: 'seated_leg_curl', targetSets: 2, restSeconds: 90 },
    ].map((s, i) => ({ ...s, slotId: `s${i}` }));

    const normal = estimateWorkoutMinutes(twoSetPlan, 'normal', exercisesMap);
    const express = estimateWorkoutMinutes(twoSetPlan, 'express', exercisesMap);
    const ratio = express / normal;
    // Mindestens 25 % Zeitersparnis; strenge Pausen-Kaps + Isolations-Komprimierung
    // schlagen hier deutlich sichtbar (bis ~50 %) an.
    expect(ratio).toBeLessThanOrEqual(0.75);
  });

  it('counts unilateral exercises with +40% work time', () => {
    const onlyCompound = [
      { primaryExerciseId: 'incline_chest_press', targetSets: 3, restSeconds: 150, warmupEnabled: true },
      { primaryExerciseId: 'cable_lateral_raise', targetSets: 3, restSeconds: 75 },
    ].map((s, i) => ({ ...s, slotId: `s${i}` }));

    const noUnilateral = estimateWorkoutMinutes(onlyCompound, 'normal', new Map());
    const withUnilateral = estimateWorkoutMinutes(onlyCompound, 'normal', exercisesMap);
    expect(withUnilateral).toBeGreaterThan(noUnilateral);
  });

  it('computes consistent realistic durations for seed templates across modes', () => {
    const torsoB = SEED_TEMPLATES.find((t) => t.id === 'torso_b')!;
    const normalMin = estimateWorkoutMinutes(torsoB.slots, 'normal', exercisesMap);
    const lowSleepMin = estimateWorkoutMinutes(torsoB.slots, 'low_sleep', exercisesMap);
    const expressMin = estimateWorkoutMinutes(torsoB.slots, 'express', exercisesMap);

    expect(normalMin).toBeGreaterThanOrEqual(40);
    expect(lowSleepMin).toBeLessThan(normalMin);
    expect(expressMin).toBeLessThan(normalMin);
  });

  it('excludes time-based exercises (plank) from volume tonnage', () => {
    const plank = exercisesMap.get('plank')!;
    expect(computeSetVolumeKg({ weightKg: 0, reps: 45, exercise: plank })).toBe(0);
  });
});