import { describe, expect, it } from 'vitest';
import { SEED_TEMPLATES } from '../../db/seedPlanV2';
import {
  estimateWorkoutMinutes,
  resolveSlotForSessionMode,
} from '../workoutActions';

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
    });
    expect(resolveSlotForSessionMode(singleSetShortRest, 'low_sleep')).toEqual({
      targetSets: 1,
      restSeconds: 30,
    });
    expect(resolveSlotForSessionMode(singleSetShortRest, 'express')).toEqual({
      targetSets: 1,
      restSeconds: 30,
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

    expect(resolveSlotForSessionMode(compound4Sets, 'express')).toEqual({
      targetSets: 3,
      restSeconds: 90,
    });
    expect(resolveSlotForSessionMode(isolation3Sets, 'express')).toEqual({
      targetSets: 2,
      restSeconds: 60,
    });
    expect(resolveSlotForSessionMode(isolation3Sets, 'low_sleep')).toEqual({
      targetSets: 2,
      restSeconds: 90,
    });
  });

  it('computes consistent realistic durations for seed templates across modes', () => {
    const torsoB = SEED_TEMPLATES.find((t) => t.id === 'torso_b')!;
    const normalMin = estimateWorkoutMinutes(torsoB.slots, 'normal');
    const lowSleepMin = estimateWorkoutMinutes(torsoB.slots, 'low_sleep');
    const expressMin = estimateWorkoutMinutes(torsoB.slots, 'express');

    expect(normalMin).toBeGreaterThanOrEqual(55);
    expect(lowSleepMin).toBeLessThan(normalMin);
    expect(expressMin).toBeLessThan(normalMin);
  });
});
