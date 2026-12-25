import { beforeEach, describe, expect, it } from 'vitest';
import { preferences } from './Dashboard';
import { calculateMuscleGroupLevels } from '../../engine/standards';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import type { WorkoutLog } from '../../types/training';

describe('Dashboard preferences & Prestige-Tier-Mapping', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
  });

  it('überschreibt female-Prop nicht mit false, wenn kein Wert gespeichert ist', () => {
    const opts = preferences('progress-options:profile_1');
    expect(opts.female).toBeUndefined();

    localStorage.setItem('progress-options:profile_1', JSON.stringify({ period: 90 }));
    expect(preferences('progress-options:profile_1').female).toBeUndefined();

    localStorage.setItem('progress-options:profile_1', JSON.stringify({ female: true }));
    expect(preferences('progress-options:profile_1').female).toBe(true);

    localStorage.setItem('progress-options:profile_1', JSON.stringify({ female: false }));
    expect(preferences('progress-options:profile_1').female).toBe(false);
  });

  it('liefert Prestige-Stufe 0 ohne bewertete Logs und gültige Stufe 0..4 mit Logs', () => {
    const empty = calculateMuscleGroupLevels([], SEED_EXERCISES, 75, false);
    expect(empty.ratedGroupsCount).toBe(0);

    const log: WorkoutLog = {
      id: 'log_1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1800,
      lowSleepMode: false,
      totalVolumeKg: 2400,
      totalSets: 3,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse am Gerät',
          primaryMuscle: 'chest_upper',
          sets: [
            { weightKg: 75, reps: 10, rir: 'optimal' },
            { weightKg: 75, reps: 10, rir: 'optimal' },
          ],
          bestE1Rm: 100,
          isPr: true,
        },
      ],
    };

    const rated = calculateMuscleGroupLevels([log], SEED_EXERCISES, 80, false);
    expect(rated.ratedGroupsCount).toBeGreaterThan(0);
    expect(rated.overallTier.index).toBeGreaterThanOrEqual(0);
    expect(rated.overallTier.index).toBeLessThanOrEqual(4);
  });
});
