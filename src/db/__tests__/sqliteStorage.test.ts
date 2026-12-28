import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, seedDatabase } from '../database';
import {
  bootstrapNativeSQLite,
  clearLocalHealthCache,
  computeRemainingRestMs,
  flushSQLiteWriteQueue,
  persistActiveWorkoutAtomic,
  readLocalHealthCache,
  recoverActiveWorkoutFromSQLite,
  setSQLiteDriverForTesting,
  writeLocalHealthCache,
  type NativeSQLiteDriver,
  type SQLiteBatchOp,
  type SQLiteHealthCacheEntry,
} from '../sqliteStorage';
import type { ActiveWorkout, Exercise, WorkoutLog } from '../../types/training';

/**
 * Transactional in-memory SQLite mock mirroring NativeSQLitePlugin.swift semantics:
 * - Atomic `writeBatch` rollback on failure
 * - Separate primary training store vs. Apple 5.1.3 backup-excluded HealthKit cache store
 * - Dedicated `active_session_journal` with absolute `restEndsAt`
 */
function createMockSQLiteDriver() {
  const meta = new Map<string, string>();
  const tables = new Map<string, Map<string, string>>();
  const preferences = new Map<string, string>();
  const healthCache = new Map<string, SQLiteHealthCacheEntry>();
  let activeSessionJson: string | null = null;
  let activeRestEndsAt: number | null = null;
  let activeUpdatedAt: number | null = null;
  let failNextBatch = false;
  let saveActiveCalls = 0;

  const cloneTables = () => {
    const copy = new Map<string, Map<string, string>>();
    for (const [t, rows] of tables) copy.set(t, new Map(rows));
    return copy;
  };

  const driver: NativeSQLiteDriver = {
    async open() {
      return {
        ready: true,
        journalMode: 'wal',
        schemaVersion: 1,
        healthCacheExcludedFromBackup: true,
        lastCrashRecoveryAt: null,
      };
    },
    async readAllRecords() {
      const records: Record<string, Array<{ key: string; payload: string }>> = {};
      for (const [tableName, rows] of tables) {
        records[tableName] = Array.from(rows.entries()).map(([key, payload]) => ({
          key,
          payload,
        }));
      }
      return {
        meta: Object.fromEntries(meta.entries()),
        records,
        activeSession: activeSessionJson,
        preferences: Object.fromEntries(preferences.entries()),
        lastCrashRecoveryAt: null,
      };
    },
    async writeBatch(options: { ops: SQLiteBatchOp[]; meta?: Record<string, string> }) {
      if (failNextBatch) {
        failNextBatch = false;
        throw new Error('Simulated disk I/O interruption');
      }
      const backupTables = cloneTables();
      const backupMeta = new Map(meta);
      try {
        let committedOps = 0;
        for (const op of options.ops) {
          if (op.op === 'clear') {
            tables.set(op.table, new Map());
            committedOps += 1;
          } else if (op.op === 'put' && op.key && op.payload !== undefined) {
            const rows = tables.get(op.table) ?? new Map<string, string>();
            rows.set(op.key, op.payload);
            tables.set(op.table, rows);
            committedOps += 1;
          } else if (op.op === 'delete' && op.key) {
            tables.get(op.table)?.delete(op.key);
            committedOps += 1;
          }
        }
        if (options.meta) {
          for (const [k, v] of Object.entries(options.meta)) {
            meta.set(k, v);
          }
        }
        return { committedOps };
      } catch (err) {
        tables.clear();
        for (const [k, v] of backupTables) tables.set(k, v);
        meta.clear();
        for (const [k, v] of backupMeta) meta.set(k, v);
        throw err;
      }
    },
    async saveActiveSession(options) {
      saveActiveCalls += 1;
      const now = Date.now();
      activeSessionJson = options.sessionJson;
      activeRestEndsAt = options.restEndsAt ?? null;
      activeUpdatedAt = now;
      const activeTable = tables.get('activeWorkout') ?? new Map<string, string>();
      if (options.sessionJson) {
        activeTable.set('current', options.sessionJson);
        tables.set('activeWorkout', activeTable);
      } else {
        activeTable.delete('current');
      }
      return { updatedAt: now };
    },
    async readActiveSession() {
      return {
        sessionJson: activeSessionJson,
        restEndsAt: activeRestEndsAt,
        updatedAt: activeUpdatedAt,
      };
    },
    async writePreference({ key, value }) {
      if (value === null) preferences.delete(key);
      else preferences.set(key, value);
    },
    async readPreferences() {
      return { preferences: Object.fromEntries(preferences.entries()) };
    },
    async writeHealthCache({ metricKey, sampledAt, payload }) {
      healthCache.set(metricKey, {
        metricKey,
        sampledAt,
        payload,
        updatedAt: Date.now(),
      });
      return { excludedFromBackup: true };
    },
    async readHealthCache() {
      return {
        entries: Array.from(healthCache.values()),
        excludedFromBackup: true,
      };
    },
    async clearHealthCache() {
      healthCache.clear();
    },
    async getStatus() {
      let recordCount = 0;
      for (const rows of tables.values()) recordCount += rows.size;
      return {
        ready: true,
        journalMode: 'wal',
        recordCount,
        hasActiveSession: activeSessionJson !== null,
        healthCacheExcludedFromBackup: true,
        lastCrashRecoveryAt: null,
      };
    },
  };

  return {
    driver,
    setFailNextBatch(flag: boolean) {
      failNextBatch = flag;
    },
    getSaveActiveCalls: () => saveActiveCalls,
    getMeta: () => Object.fromEntries(meta.entries()),
  };
}

describe('Native SQLite Persistence, Migration & WebView Crash Recovery', () => {
  beforeEach(async () => {
    setSQLiteDriverForTesting(null);
    await db.delete();
    await db.open();
  });

  afterEach(() => {
    setSQLiteDriverForTesting(null);
    vi.unstubAllGlobals();
  });

  it('migrates all existing IndexedDB data (incl. archived custom exercises & active workout) losslessly and idempotently', async () => {
    const store = new Map<string, string>([['app-stone-theme', 'blue']]);
    vi.stubGlobal('localStorage', {
      length: 1,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });

    await seedDatabase(db);

    const archivedCustom: Exercise = {
      id: 'custom_archived_1',
      name: 'Alte Spezialmaschine',
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'machine',
      weightUnit: 'total',
      isUnilateral: false,
      stepKg: 2.5,
      cues: [],
      setup: { seat: '3' },
      isCustom: true,
      isArchived: true,
    };
    const log: WorkoutLog = {
      id: 'log_migrate_1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: 1000,
      finishedAt: 3600,
      durationSec: 2600,
      lowSleepMode: false,
      totalVolumeKg: 4200,
      totalSets: 9,
      entries: [],
    };
    await db.exercises.put(archivedCustom);
    await db.workoutLogs.put(log);

    const mock = createMockSQLiteDriver();

    // Simulate interrupted first migration attempt -> must NOT mark migration_v1_done & must keep IndexedDB intact
    mock.setFailNextBatch(true);
    await expect(bootstrapNativeSQLite(db, mock.driver)).rejects.toThrow(/Simulated disk I\/O/);
    expect(mock.getMeta().migration_v1_done).toBeUndefined();
    expect(await db.workoutLogs.get('log_migrate_1')).toBeTruthy();

    // Retry succeeds cleanly and verifies all counts before setting migration_v1_done = '1'
    const firstPass = await bootstrapNativeSQLite(db, mock.driver);
    expect(firstPass.mode).toBe('sqlite-migrated');
    expect(firstPass.migratedRecords).toBeGreaterThan(100);
    expect(firstPass.healthCacheExcludedFromBackup).toBe(true);
    expect(mock.getMeta().migration_v1_done).toBe('1');

    // Idempotent second bootstrap hydrates cleanly without duplicating records
    const countBefore = await db.exercises.count();
    const secondPass = await bootstrapNativeSQLite(db, mock.driver);
    expect(secondPass.mode).toBe('sqlite-hydrated');
    expect(await db.exercises.count()).toBe(countBefore);
    expect((await db.exercises.get('custom_archived_1'))?.isArchived).toBe(true);
    expect(await db.workoutLogs.get('log_migrate_1')).toBeTruthy();
  });

  it('persists atomic set updates & rest-timer endTimestamp and recovers exact state after WebView crash / IndexedDB wipe', async () => {
    await seedDatabase(db);
    const mock = createMockSQLiteDriver();
    setSQLiteDriverForTesting(mock.driver);
    await bootstrapNativeSQLite(db, mock.driver);

    const startedAt = 1_766_800_000_000;
    const restEndsAt = startedAt + 120_000; // 2 min rest timer from start
    const active: ActiveWorkout = {
      id: 'current',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt,
      lowSleepMode: false,
      currentExerciseIndex: 2,
      exercises: [
        {
          slotId: 'slot_0',
          exerciseId: 'incline_chest_press',
          targetSets: 3,
          minReps: 8,
          maxReps: 12,
          restSeconds: 120,
          sets: [
            { id: 's1', weightKg: 60, reps: 10, completed: true, rir: 'optimal' },
            { id: 's2', weightKg: 62.5, reps: 9, completed: true, rir: 'limit' },
            { id: 's3', weightKg: 62.5, reps: 0, completed: false, rir: 'optimal' },
          ],
        },
        {
          slotId: 'slot_1',
          exerciseId: 'lat_pulldown_wide',
          targetSets: 3,
          minReps: 8,
          maxReps: 12,
          restSeconds: 90,
          sets: [{ id: 's4', weightKg: 55, reps: 10, completed: true, rir: 'optimal' }],
        },
        {
          slotId: 'slot_2',
          exerciseId: 'cable_lateral_raise',
          targetSets: 3,
          minReps: 12,
          maxReps: 15,
          restSeconds: 60,
          sets: [
            { id: 's5', weightKg: 10, reps: 14, completed: true, rir: 'optimal' },
            { id: 's6', weightKg: 10, reps: 13, completed: false, rir: 'optimal' },
          ],
        },
      ],
      restTimer: {
        endsAt: restEndsAt,
        durationSec: 120,
        exerciseName: 'Seitheben am Kabelzug',
      },
    };

    // Atomic set check + rest timer write (deduplicated to exactly 1 saveActiveSession call)
    await db.activeWorkout.put(active);
    await persistActiveWorkoutAtomic(active, mock.driver);
    await flushSQLiteWriteQueue(mock.driver);
    expect(mock.getSaveActiveCalls()).toBe(1);

    // Changing a set triggers a single new saveActiveSession write
    const updatedActive: ActiveWorkout = {
      ...active,
      exercises: active.exercises.map((ex, i) =>
        i === 0 ? { ...ex, sets: ex.sets.map((s) => (s.id === 's3' ? { ...s, completed: true } : s)) } : ex,
      ),
    };
    await db.activeWorkout.put(updatedActive);
    await persistActiveWorkoutAtomic(updatedActive, mock.driver);
    expect(mock.getSaveActiveCalls()).toBe(2);

    // Restore original active state for crash-recovery assertions below
    await db.activeWorkout.put(active);
    await persistActiveWorkoutAtomic(active, mock.driver);
    expect(mock.getSaveActiveCalls()).toBe(3);

    // Simulate sudden iOS WKWebView crash + complete IndexedDB eviction (e.g. after switching to Spotify/Camera)
    await db.delete();
    await db.open();
    expect(await db.activeWorkout.get('current')).toBeUndefined();
    expect(await db.exercises.count()).toBe(0);

    // App restarts and bootstraps from Native SQLite
    const recovered = await bootstrapNativeSQLite(db, mock.driver);
    expect(recovered.mode).toBe('sqlite-hydrated');
    expect(recovered.restoredActiveWorkout).toBe(true);

    const restoredWorkout = await recoverActiveWorkoutFromSQLite(db, mock.driver);
    expect(restoredWorkout).not.toBeNull();
    expect(restoredWorkout!.currentExerciseIndex).toBe(2);
    expect(restoredWorkout!.exercises[0].sets[1]).toEqual({
      id: 's2',
      weightKg: 62.5,
      reps: 9,
      completed: true,
      rir: 'limit',
    });
    expect(restoredWorkout!.exercises[2].sets[0].completed).toBe(true);
    expect(restoredWorkout!.restTimer?.endsAt).toBe(restEndsAt);

    // Real remaining rest time after 45 seconds away in Spotify = exactly 75 seconds (75_000 ms)
    expect(computeRemainingRestMs(restoredWorkout, startedAt + 45_000)).toBe(75_000);
    // Past expiry clamps cleanly to 0
    expect(computeRemainingRestMs(restoredWorkout, startedAt + 180_000)).toBe(0);
  });

  it('strictly isolates local HealthKit cache from the primary training SQLite store (Apple Guideline 5.1.3)', async () => {
    const mock = createMockSQLiteDriver();
    const writeRes = await writeLocalHealthCache(
      'sleep_duration_min',
      { minutes: 442, source: 'Apple Watch' },
      1_766_800_000_000,
      mock.driver,
    );
    expect(writeRes?.excludedFromBackup).toBe(true);

    // Primary training store must contain ZERO HealthKit records
    const primarySnapshot = await mock.driver.readAllRecords();
    const primaryJson = JSON.stringify(primarySnapshot);
    expect(primaryJson).not.toContain('sleep_duration_min');
    expect(primaryJson).not.toContain('Apple Watch');

    // HealthKit cache store holds the entry cleanly and reports backup exclusion
    const cached = await readLocalHealthCache(mock.driver);
    expect(cached.excludedFromBackup).toBe(true);
    expect(cached.entries).toHaveLength(1);
    expect(JSON.parse(cached.entries[0].payload)).toEqual({ minutes: 442, source: 'Apple Watch' });

    await clearLocalHealthCache(mock.driver);
    expect((await readLocalHealthCache(mock.driver)).entries).toHaveLength(0);
  });

  it('falls back cleanly to IndexedDB in Web / Vitest environments without a native SQLite driver', async () => {
    const res = await bootstrapNativeSQLite(db, null);
    expect(res.mode).toBe('web-fallback');
    expect(await persistActiveWorkoutAtomic(null, null)).toBe(false);
  });
});
