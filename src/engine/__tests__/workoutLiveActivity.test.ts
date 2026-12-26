import { describe, expect, it, vi } from 'vitest';
import type { ActiveWorkout } from '../../types/training';
import { getCardioIntervalPhase } from '../cardio';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { buildWorkoutActivity, syncWorkoutActivity, type CardioActivityState } from '../workoutLiveActivity';

const native = vi.hoisted(() => ({
  isNativeIos: vi.fn(() => false),
  startWorkoutActivity: vi.fn().mockResolvedValue(undefined),
  updateWorkoutActivity: vi.fn().mockResolvedValue(undefined),
  endWorkoutActivity: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../nativeBridge', () => ({ isNativeIos: native.isNativeIos }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...actual,
    registerPlugin: (name: string) => name === 'WorkoutLiveActivity' ? native : actual.registerPlugin(name),
  };
});

const now = 100_000;
const exercise = SEED_EXERCISES[0];
const exercises = new Map(SEED_EXERCISES.map((item) => [item.id, item]));
const workout: ActiveWorkout = {
  id: 'current', templateId: 'test', templateTitle: 'Training', startedAt: 50_000,
  lowSleepMode: false, currentExerciseIndex: 0, restTimer: null,
  exercises: [{
    slotId: 'one', exerciseId: exercise.id, targetSets: 2, minReps: 8, maxReps: 12, restSeconds: 30,
    sets: [
      { id: 'set-1', weightKg: 20, reps: 10, rir: 'optimal', completed: true },
      { id: 'set-2', weightKg: 20, reps: 10, rir: 'optimal', completed: false },
    ],
  }],
};
const cardio: CardioActivityState = {
  sessionId: 'cardio:1', mode: 'interval', title: 'Laufband', subtitle: 'Schnell · Runde 1/4',
  language: 'de', startedAt: 80_000, timerStartedAt: 80_000, timerEndsAt: 110_000,
};

describe('workout Live Activity state', () => {
  it('uses the active session and the next open set, including legacy workouts without sessionId', () => {
    expect(buildWorkoutActivity(workout, exercises, 'de', null, now)).toMatchObject({
      sessionId: 'workout:50000', mode: 'strength', title: exercise.name, subtitle: 'Satz 2/2',
      timerStartedAt: 50_000,
    });
  });

  it('prioritizes an active rest timer and keeps the original deadline when updated or adjusted', () => {
    const resting = { ...workout, restTimer: { endsAt: 120_000, durationSec: 30, exerciseName: exercise.name } };
    expect(buildWorkoutActivity(resting, exercises, 'de', cardio, now)).toMatchObject({
      mode: 'rest', timerStartedAt: 90_000, timerEndsAt: 120_000,
    });
    const adjusted = { ...resting, restTimer: { ...resting.restTimer, endsAt: 150_000, durationSec: 60 } };
    expect(buildWorkoutActivity(adjusted, exercises, 'de', null, now)).toMatchObject({
      mode: 'rest', timerStartedAt: 90_000, timerEndsAt: 150_000,
    });
    expect(buildWorkoutActivity(resting, exercises, 'de', null, 120_000)?.mode).toBe('strength');
  });

  it('uses the same session for an attached cardio runner, and ends it when the workout is removed', () => {
    const finisher = { ...cardio, workoutSessionId: 'workout:50000' };
    expect(buildWorkoutActivity(workout, exercises, 'de', finisher, now)).toMatchObject({
      sessionId: 'workout:50000', mode: 'interval', title: cardio.title, timerEndsAt: 110_000,
    });
    expect(buildWorkoutActivity(null, exercises, 'de', finisher, now)).toBeNull();
    expect(buildWorkoutActivity(workout, exercises, 'de', null, now)?.mode).toBe('strength');
    expect(buildWorkoutActivity(null, exercises, 'de', cardio, now)).toEqual(cardio);
    expect(buildWorkoutActivity(null, exercises, 'de', null, now)).toBeNull();
  });

  it('silently accepts activity updates and ending on web', async () => {
    await expect(syncWorkoutActivity(cardio)).resolves.toBeUndefined();
    await expect(syncWorkoutActivity(null)).resolves.toBeUndefined();
  });

  it('calculates native phase boundaries from elapsed wall-clock time, including missed phases', () => {
    const cfg = { workSec: 30, restSec: 15, rounds: 3 };
    expect(getCardioIntervalPhase(cfg, 30)).toMatchObject({
      round: 1, inWork: false, startSec: 30, endSec: 45, phaseRemaining: 15,
    });
    expect(getCardioIntervalPhase(cfg, 100)).toMatchObject({
      round: 3, inWork: true, startSec: 90, endSec: 120, phaseRemaining: 20,
    });
    expect(getCardioIntervalPhase(cfg, 135)).toMatchObject({
      done: true, startSec: 135, endSec: 135, phaseRemaining: 0,
    });
  });

  it('serializes a start, rapid timer update and finish in order', async () => {
    native.isNativeIos.mockReturnValue(true);
    let releaseStart: () => void = () => {};
    native.startWorkoutActivity.mockImplementationOnce(() => new Promise<void>((resolve) => {
      releaseStart = resolve;
    }));
    const started = syncWorkoutActivity(cardio);
    const updatedState = { ...cardio, timerEndsAt: 120_000 };
    const updated = syncWorkoutActivity(updatedState);
    const ended = syncWorkoutActivity(null);
    await Promise.resolve();
    expect(native.startWorkoutActivity).toHaveBeenCalledWith(cardio);
    expect(native.updateWorkoutActivity).not.toHaveBeenCalled();
    expect(native.endWorkoutActivity).not.toHaveBeenCalled();
    releaseStart();
    await Promise.all([started, updated, ended]);
    expect(native.updateWorkoutActivity).toHaveBeenCalledWith(updatedState);
    expect(native.endWorkoutActivity).toHaveBeenCalledOnce();
    expect(native.updateWorkoutActivity.mock.invocationCallOrder[0]).toBeLessThan(native.endWorkoutActivity.mock.invocationCallOrder[0]);
    native.isNativeIos.mockReturnValue(false);
  });

});
