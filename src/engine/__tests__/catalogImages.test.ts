import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { CARDIO_MACHINES } from '../cardio';
import { cardioImage, strengthImage } from '../catalogImages';

describe('catalog images', () => {
  it('resolves an asset for every built-in strength exercise', () => {
    expect(SEED_EXERCISES.filter((exercise) => !strengthImage(exercise.id)).map((exercise) => exercise.id)).toEqual([]);
  });

  it('resolves an asset for every cardio machine', () => {
    expect(CARDIO_MACHINES.filter((machine) => !cardioImage(machine.id)).map((machine) => machine.id)).toEqual([]);
  });
});
