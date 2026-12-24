import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../db/database';
import {
  mergeBodyMetrics,
  mergeUserState,
  mergeWorkoutLogs,
  type CloudUserStatePayload,
} from '../syncEngine';
import type { BodyMetric, Exercise, WorkoutLog } from '../../types/training';

function makeLog(
  id: string,
  title: string,
  finishedAt: number,
  totalSets: number,
): WorkoutLog {
  return {
    id,
    templateId: 'torso_a',
    templateTitle: title,
    startedAt: finishedAt - 2700_000,
    finishedAt,
    durationSec: 2700,
    lowSleepMode: false,
    totalVolumeKg: totalSets * 800,
    totalSets,
    entries: [],
  };
}

function makeCustomExercise(id: string, name: string): Exercise {
  return {
    id,
    name,
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    weightUnit: 'total',
    isUnilateral: false,
    stepKg: 2.5,
    cues: [],
    setup: {},
    isCustom: true,
  };
}

describe('offline-first cloud sync merge engine (Etappe B2)', () => {
  it('unions distinct workout logs from two devices without data loss and deduplicates matching sessions', () => {
    const t1 = new Date('2026-12-20T18:00:00').getTime();
    const t2 = new Date('2026-12-22T18:00:00').getTime();
    const t3 = new Date('2026-12-24T10:00:00').getTime();

    const localLogs = [
      makeLog('phone_1', 'TORSO A', t1, 12),
      makeLog('phone_2', 'LIMBS A', t2, 10),
    ];
    const remoteLogs = [
      // Duplicate of phone_1 (within 2 min, same title) with MORE sets (14 > 12) -> winner!
      makeLog('csv_1', 'TORSO A', t1 + 30_000, 14),
      makeLog('web_3', 'TORSO B', t3, 12),
    ];

    const res = mergeWorkoutLogs(localLogs, remoteLogs);

    expect(res.merged).toHaveLength(3);
    expect(res.merged.find((l) => l.templateTitle === 'TORSO A')?.totalSets).toBe(14);
    expect(res.toPush.map((l) => l.id)).toEqual(['phone_2']);
    expect(res.toPull.map((l) => l.id)).toContain('web_3');
    expect(res.toPull.map((l) => l.id)).toContain('csv_1');
  });

  it('merges same-date body metrics preserving non-empty weight, waist & extraMeasures', () => {
    const localMetrics: BodyMetric[] = [
      { id: 'm1', date: '2026-12-20', weightKg: 81.2, createdAt: 1000 },
      { id: 'm2', date: '2026-12-21', weightKg: 80.9, createdAt: 2000 },
    ];
    const remoteMetrics: BodyMetric[] = [
      {
        id: 'm1_web',
        date: '2026-12-20',
        waistCm: 84.5,
        extraMeasures: { hip: 98 },
        createdAt: 1500,
      },
      { id: 'm3', date: '2026-12-22', weightKg: 80.7, createdAt: 3000 },
    ];

    const res = mergeBodyMetrics(localMetrics, remoteMetrics);

    expect(res.merged).toHaveLength(3);
    const dec20 = res.merged.find((m) => m.date === '2026-12-20');
    expect(dec20?.weightKg).toBe(81.2);
    expect(dec20?.waistCm).toBe(84.5);
    expect(dec20?.extraMeasures?.hip).toBe(98);
    expect(res.toPull.some((m) => m.date === '2026-12-22')).toBe(true);
    expect(res.toPush.some((m) => m.date === '2026-12-21')).toBe(true);
  });

  it('uses Last-Write-Wins for user_state while always union-merging customExercises', () => {
    const baseState = (updatedAt: number, soundEnabled: boolean, custom: Exercise[]): CloudUserStatePayload => ({
      schemaVersion: 1,
      updatedAt,
      settings: { ...DEFAULT_SETTINGS, soundEnabled },
      profiles: [],
      plans: [],
      templates: [],
      customExercises: custom,
      exercisePrefs: [],
    });

    const local = baseState(1000, true, [makeCustomExercise('c_phone', 'Phone Machine')]);
    const remote = baseState(2000, false, [makeCustomExercise('c_web', 'Web Machine')]);

    const res = mergeUserState(local, remote);

    // Remote is newer -> settings come from remote, yet BOTH custom exercises survive!
    expect(res.winner.settings.soundEnabled).toBe(false);
    expect(res.winner.customExercises.map((e) => e.id).sort()).toEqual(['c_phone', 'c_web']);
    expect(res.shouldPull).toBe(true);
    expect(res.shouldPush).toBe(true);
  });
});
