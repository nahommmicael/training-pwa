import { registerPlugin } from '@capacitor/core';
import Dexie, { type Table } from 'dexie';
import { isNativeIos } from '../engine/nativeBridge';
import type { ActiveWorkout } from '../types/training';
import type { GymDatabase } from './database';

export const SQLITE_TRACKED_TABLES = [
  'profiles',
  'plans',
  'templates',
  'exercises',
  'exercisePrefs',
  'workoutLogs',
  'bodyMetrics',
  'settings',
  'activeWorkout',
] as const;

export type TrackedTableName = (typeof SQLITE_TRACKED_TABLES)[number];

export interface SQLiteBatchOp {
  table: TrackedTableName;
  op: 'put' | 'delete' | 'clear';
  key?: string;
  payload?: string;
}

export interface SQLiteOpenResult {
  ready: boolean;
  journalMode: string;
  schemaVersion: number;
  healthCacheExcludedFromBackup: boolean;
  lastCrashRecoveryAt: number | null;
}

export interface SQLiteSnapshot {
  meta: Record<string, string>;
  records: Record<string, Array<{ key: string; payload: string }>>;
  activeSession: string | null;
  preferences: Record<string, string>;
  lastCrashRecoveryAt?: number | null;
}

export interface SQLiteHealthCacheEntry {
  metricKey: string;
  sampledAt: number;
  payload: string;
  updatedAt: number;
}

export interface NativeSQLiteDriver {
  open(): Promise<SQLiteOpenResult>;
  readAllRecords(): Promise<SQLiteSnapshot>;
  writeBatch(options: {
    ops: SQLiteBatchOp[];
    meta?: Record<string, string>;
  }): Promise<{ committedOps: number }>;
  saveActiveSession(options: {
    sessionJson: string | null;
    startedAt?: number;
    currentExerciseIndex?: number;
    restEndsAt?: number | null;
    restDurationSec?: number | null;
    restExerciseName?: string | null;
  }): Promise<{ updatedAt: number }>;
  readActiveSession(): Promise<{
    sessionJson: string | null;
    restEndsAt: number | null;
    updatedAt: number | null;
  }>;
  writePreference(options: { key: string; value: string | null }): Promise<void>;
  readPreferences(): Promise<{ preferences: Record<string, string> }>;
  writeHealthCache(options: {
    metricKey: string;
    sampledAt: number;
    payload: string;
  }): Promise<{ excludedFromBackup: boolean }>;
  readHealthCache(): Promise<{
    entries: SQLiteHealthCacheEntry[];
    excludedFromBackup: boolean;
  }>;
  clearHealthCache(): Promise<void>;
  getStatus(): Promise<{
    ready: boolean;
    journalMode: string;
    recordCount: number;
    hasActiveSession: boolean;
    healthCacheExcludedFromBackup: boolean;
    lastCrashRecoveryAt: number | null;
  }>;
}

const nativePlugin = registerPlugin<NativeSQLiteDriver>('NativeSQLite');

const PERSISTED_PREF_KEYS = ['app-stone-theme'] as const;
const PERSISTED_PREF_PREFIXES = [
  'progress-options:',
  'tier-highlight:',
  'atlas-prestige-highlight:',
] as const;

let activeDriver: NativeSQLiteDriver | null = null;
let hydrating = false;
let pendingOps: SQLiteBatchOp[] = [];
let flushChain: Promise<void> = Promise.resolve();
let flushScheduled = false;
const hookedDbs = new WeakSet<GymDatabase>();

export function getActiveSQLiteDriver(): NativeSQLiteDriver | null {
  if (activeDriver) return activeDriver;
  if (isNativeIos()) return nativePlugin;
  return null;
}

/** Test/runtime hook to inject a custom SQLite driver (or reset with null). */
export function setSQLiteDriverForTesting(driver: NativeSQLiteDriver | null): void {
  activeDriver = driver;
  pendingOps = [];
  flushScheduled = false;
  flushChain = Promise.resolve();
}

export function serializeRecordKey(table: TrackedTableName, primaryKey: unknown, obj?: unknown): string {
  if (table === 'exercisePrefs') {
    if (Array.isArray(primaryKey) && primaryKey.length >= 2) {
      return `${String(primaryKey[0])}::${String(primaryKey[1])}`;
    }
    const rec = obj as { profileId?: string; exerciseId?: string } | undefined;
    if (rec?.profileId && rec?.exerciseId) {
      return `${rec.profileId}::${rec.exerciseId}`;
    }
  }
  if (typeof primaryKey === 'string' && primaryKey.length > 0) return primaryKey;
  const rec = obj as { id?: string } | undefined;
  return String(rec?.id ?? primaryKey ?? '');
}

function applyDexieModifications(
  obj: Record<string, unknown>,
  modifications: Record<string, unknown>,
): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
  for (const [keyPath, value] of Object.entries(modifications)) {
    if (value === undefined) {
      Dexie.delByKeyPath(clone, keyPath);
    } else {
      Dexie.setByKeyPath(clone, keyPath, value);
    }
  }
  return clone;
}

function getDexieTable(database: GymDatabase, name: TrackedTableName): Table<unknown, unknown> {
  return database[name] as unknown as Table<unknown, unknown>;
}

function collectCriticalLocalPreferences(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return out;
  try {
    for (const key of PERSISTED_PREF_KEYS) {
      const v = localStorage.getItem(key);
      if (v !== null) out[key] = v;
    }
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (PERSISTED_PREF_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        const v = localStorage.getItem(k);
        if (v !== null) out[k] = v;
      }
    }
  } catch {
    // Private browsing or unavailable localStorage
  }
  return out;
}

function restorePreferencesToLocalStorage(prefs: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    for (const [key, value] of Object.entries(prefs)) {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, value);
      }
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isValidActiveWorkout(value: unknown): value is ActiveWorkout {
  if (!value || typeof value !== 'object') return false;
  const w = value as Partial<ActiveWorkout>;
  return (
    w.id === 'current' &&
    typeof w.templateId === 'string' &&
    typeof w.startedAt === 'number' &&
    Number.isFinite(w.startedAt) &&
    typeof w.currentExerciseIndex === 'number' &&
    Array.isArray(w.exercises)
  );
}

/** Computes exact remaining rest milliseconds from persisted absolute `endsAt` timestamp. */
export function computeRemainingRestMs(
  workout: ActiveWorkout | null | undefined,
  nowMs: number = Date.now(),
): number {
  const endsAt = workout?.restTimer?.endsAt;
  if (typeof endsAt !== 'number' || !Number.isFinite(endsAt)) return 0;
  return Math.max(0, endsAt - nowMs);
}

const lastSessionWrite = new WeakMap<
  NativeSQLiteDriver,
  { json: string | null; promise: Promise<boolean> }
>();

/** Immediately persists (or clears) the active workout & restTimer `endsAt` into SQLite WAL. */
export async function persistActiveWorkoutAtomic(
  workout: ActiveWorkout | null,
  driverOverride?: NativeSQLiteDriver | null,
): Promise<boolean> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return false;
  const sessionJson = workout ? JSON.stringify(workout) : null;
  const prev = lastSessionWrite.get(driver);
  if (prev && prev.json === sessionJson) {
    return prev.promise;
  }

  const writePromise = (async () => {
    try {
      if (workout) {
        await driver.saveActiveSession({
          sessionJson,
          startedAt: workout.startedAt,
          currentExerciseIndex: workout.currentExerciseIndex,
          restEndsAt: workout.restTimer?.endsAt ?? null,
          restDurationSec: workout.restTimer?.durationSec ?? null,
          restExerciseName: workout.restTimer?.exerciseName ?? null,
        });
      } else {
        await driver.saveActiveSession({ sessionJson: null });
      }
      return true;
    } catch (error) {
      if (lastSessionWrite.get(driver)?.json === sessionJson) {
        lastSessionWrite.delete(driver);
      }
      console.warn('Atomic SQLite active-session write failed', error);
      return false;
    }
  })();

  lastSessionWrite.set(driver, { json: sessionJson, promise: writePromise });
  return writePromise;
}

/** Persists a UI/app preference into SQLite `app_preferences` alongside localStorage. */
export async function persistAppPreference(
  key: string,
  value: string | null,
  driverOverride?: NativeSQLiteDriver | null,
): Promise<void> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return;
  try {
    await driver.writePreference({ key, value });
  } catch (error) {
    console.warn('SQLite preference write failed', error);
  }
}

/** Flushes all queued Dexie->SQLite write-through operations atomically. */
export async function flushSQLiteWriteQueue(
  driverOverride?: NativeSQLiteDriver | null,
): Promise<void> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) {
    pendingOps = [];
    return;
  }
  const drain = async () => {
    while (pendingOps.length > 0) {
      const batch = pendingOps.splice(0, pendingOps.length);
      await driver.writeBatch({ ops: batch });
    }
  };
  flushChain = flushChain.then(drain, drain);
  await flushChain;
}

function enqueueSQLiteOp(op: SQLiteBatchOp, driver: NativeSQLiteDriver): void {
  if (hydrating) return;
  pendingOps.push(op);
  if (!flushScheduled) {
    flushScheduled = true;
    queueMicrotask(() => {
      flushScheduled = false;
      void flushSQLiteWriteQueue(driver).catch((err) =>
        console.warn('SQLite write-through flush failed', err),
      );
    });
  }
}

/**
 * Hooks all tracked Dexie tables so every create/update/delete commits through to native SQLite.
 * Idempotent per GymDatabase instance.
 */
export function attachSQLiteWriteHooks(
  database: GymDatabase,
  driverOverride?: NativeSQLiteDriver | null,
): void {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver || hookedDbs.has(database)) return;
  hookedDbs.add(database);

  for (const tableName of SQLITE_TRACKED_TABLES) {
    const table = getDexieTable(database, tableName);

    table.hook('creating', function (primKey, obj) {
      if (hydrating) return;
      const key = serializeRecordKey(tableName, primKey, obj);
      const payload = JSON.stringify(obj);
      this.onsuccess = (resolvedKey) => {
        const finalKey = serializeRecordKey(tableName, resolvedKey, obj) || key;
        if (!finalKey) return;
        if (tableName === 'activeWorkout' && isValidActiveWorkout(obj)) {
          void persistActiveWorkoutAtomic(obj, driver);
        } else {
          enqueueSQLiteOp({ table: tableName, op: 'put', key: finalKey, payload }, driver);
        }
      };
    });

    table.hook('updating', function (modifications, primKey, obj) {
      if (hydrating) return;
      const merged = applyDexieModifications(
        obj as Record<string, unknown>,
        modifications as Record<string, unknown>,
      );
      const key = serializeRecordKey(tableName, primKey, merged);
      const payload = JSON.stringify(merged);
      this.onsuccess = () => {
        if (!key) return;
        if (tableName === 'activeWorkout' && isValidActiveWorkout(merged)) {
          void persistActiveWorkoutAtomic(merged, driver);
        } else {
          enqueueSQLiteOp({ table: tableName, op: 'put', key, payload }, driver);
        }
      };
    });

    table.hook('deleting', function (primKey, obj) {
      if (hydrating) return;
      const key = serializeRecordKey(tableName, primKey, obj);
      this.onsuccess = () => {
        if (!key) return;
        if (tableName === 'activeWorkout') {
          void persistActiveWorkoutAtomic(null, driver);
        } else {
          enqueueSQLiteOp({ table: tableName, op: 'delete', key }, driver);
        }
      };
    });
  }
}

async function hydrateDexieFromSQLite(
  database: GymDatabase,
  snapshot: SQLiteSnapshot,
): Promise<{ restoredRecords: number; restoredActiveWorkout: boolean }> {
  let restoredRecords = 0;
  let restoredActiveWorkout = false;

  const parsedByTable = new Map<TrackedTableName, unknown[]>();
  for (const tableName of SQLITE_TRACKED_TABLES) {
    if (tableName === 'activeWorkout') continue;
    const rows = snapshot.records[tableName] ?? [];
    const parsed: unknown[] = [];
    for (const row of rows) {
      try {
        parsed.push(JSON.parse(row.payload));
      } catch {
        // Skip malformed individual row rather than aborting full recovery
      }
    }
    parsedByTable.set(tableName, parsed);
  }

  let parsedActive: ActiveWorkout | null = null;
  const rawActiveJson =
    snapshot.activeSession ?? snapshot.records.activeWorkout?.[0]?.payload ?? null;
  if (rawActiveJson) {
    try {
      const candidate = JSON.parse(rawActiveJson);
      if (isValidActiveWorkout(candidate)) {
        parsedActive = candidate;
      }
    } catch {
      parsedActive = null;
    }
  }

  hydrating = true;
  try {
    await database.transaction(
      'rw',
      [
        database.profiles,
        database.plans,
        database.templates,
        database.exercises,
        database.exercisePrefs,
        database.workoutLogs,
        database.bodyMetrics,
        database.settings,
        database.activeWorkout,
      ],
      async () => {
        for (const tableName of SQLITE_TRACKED_TABLES) {
          if (tableName === 'activeWorkout') continue;
          const items = parsedByTable.get(tableName) ?? [];
          if (items.length === 0) continue;
          const table = getDexieTable(database, tableName);
          await table.clear();
          await table.bulkPut(items);
          restoredRecords += items.length;
        }

        if (parsedActive) {
          await database.activeWorkout.put(parsedActive);
          restoredActiveWorkout = true;
          restoredRecords += 1;
        } else {
          await database.activeWorkout.delete('current');
        }
      },
    );
  } finally {
    hydrating = false;
  }

  restorePreferencesToLocalStorage(snapshot.preferences ?? {});
  return { restoredRecords, restoredActiveWorkout };
}

export interface SQLiteBootstrapResult {
  mode: 'sqlite-hydrated' | 'sqlite-migrated' | 'sqlite-empty-ready' | 'web-fallback';
  migratedRecords: number;
  restoredRecords: number;
  restoredActiveWorkout: boolean;
  healthCacheExcludedFromBackup: boolean;
}

/**
 * Bootstraps native SQLite persistence with:
 * 1. Non-destructive, verified, idempotent first-run migration from IndexedDB -> SQLite.
 * 2. Authoritative SQLite -> Dexie hydration after iOS WebView crash / IndexedDB eviction.
 * 3. Live write-through hooks so every subsequent write commits directly to SQLite WAL.
 */
export async function bootstrapNativeSQLite(
  database: GymDatabase,
  driverOverride?: NativeSQLiteDriver | null,
): Promise<SQLiteBootstrapResult> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) {
    return {
      mode: 'web-fallback',
      migratedRecords: 0,
      restoredRecords: 0,
      restoredActiveWorkout: false,
      healthCacheExcludedFromBackup: false,
    };
  }

  const openInfo = await driver.open();
  const snapshot = await driver.readAllRecords();
  const alreadyMigrated = snapshot.meta.migration_v1_done === '1';

  const sqliteTotalRecords =
    Object.values(snapshot.records).reduce((sum, list) => sum + list.length, 0) +
    (snapshot.activeSession ? 1 : 0);

  if (alreadyMigrated && sqliteTotalRecords > 0) {
    const { restoredRecords, restoredActiveWorkout } = await hydrateDexieFromSQLite(
      database,
      snapshot,
    );
    attachSQLiteWriteHooks(database, driver);
    return {
      mode: 'sqlite-hydrated',
      migratedRecords: 0,
      restoredRecords,
      restoredActiveWorkout,
      healthCacheExcludedFromBackup: openInfo.healthCacheExcludedFromBackup,
    };
  }

  // First-run non-destructive migration: snapshot all IndexedDB tables into SQLite,
  // verify readback counts before setting `migration_v1_done = '1'`.
  const tableSnapshots = new Map<TrackedTableName, unknown[]>();
  await database.transaction(
    'r',
    [
      database.profiles,
      database.plans,
      database.templates,
      database.exercises,
      database.exercisePrefs,
      database.workoutLogs,
      database.bodyMetrics,
      database.settings,
      database.activeWorkout,
    ],
    async () => {
      for (const tableName of SQLITE_TRACKED_TABLES) {
        const rows = await getDexieTable(database, tableName).toArray();
        tableSnapshots.set(tableName, rows);
      }
    },
  );

  const ops: SQLiteBatchOp[] = [];
  let expectedRecords = 0;
  let activeToMigrate: ActiveWorkout | null = null;

  for (const tableName of SQLITE_TRACKED_TABLES) {
    const rows = tableSnapshots.get(tableName) ?? [];
    if (tableName === 'activeWorkout') {
      const candidate = rows.find((r) => isValidActiveWorkout(r)) as ActiveWorkout | undefined;
      if (candidate) {
        activeToMigrate = candidate;
      }
      continue;
    }
    if (rows.length > 0) {
      ops.push({ table: tableName, op: 'clear' });
      for (const row of rows) {
        const key = serializeRecordKey(tableName, undefined, row);
        if (!key) continue;
        ops.push({
          table: tableName,
          op: 'put',
          key,
          payload: JSON.stringify(row),
        });
        expectedRecords += 1;
      }
    }
  }

  const prefs = collectCriticalLocalPreferences();
  const hasAnyLocalData = expectedRecords > 0 || activeToMigrate !== null;

  if (!hasAnyLocalData) {
    attachSQLiteWriteHooks(database, driver);
    return {
      mode: 'sqlite-empty-ready',
      migratedRecords: 0,
      restoredRecords: 0,
      restoredActiveWorkout: false,
      healthCacheExcludedFromBackup: openInfo.healthCacheExcludedFromBackup,
    };
  }

  if (ops.length > 0) {
    await driver.writeBatch({ ops });
  }
  if (activeToMigrate) {
    await persistActiveWorkoutAtomic(activeToMigrate, driver);
  }
  for (const [k, v] of Object.entries(prefs)) {
    await driver.writePreference({ key: k, value: v });
  }

  // Verify readback from SQLite BEFORE marking migration complete (idempotent & lossless!)
  const verified = await driver.readAllRecords();
  let verifiedCount = 0;
  for (const tableName of SQLITE_TRACKED_TABLES) {
    if (tableName === 'activeWorkout') continue;
    const expectedTableCount = (tableSnapshots.get(tableName) ?? []).length;
    const actualTableCount = (verified.records[tableName] ?? []).length;
    if (actualTableCount !== expectedTableCount) {
      throw new Error(
        `SQLite migration verification mismatch on ${tableName}: expected ${expectedTableCount}, got ${actualTableCount}`,
      );
    }
    verifiedCount += actualTableCount;
  }

  if (activeToMigrate) {
    if (!verified.activeSession) {
      throw new Error('SQLite migration verification failed: activeSession missing');
    }
    const parsed = JSON.parse(verified.activeSession) as ActiveWorkout;
    if (
      parsed.startedAt !== activeToMigrate.startedAt ||
      parsed.exercises.length !== activeToMigrate.exercises.length
    ) {
      throw new Error('SQLite migration verification failed: activeSession payload mismatch');
    }
    verifiedCount += 1;
  }

  // Verified cleanly -> commit authoritative migration marker
  await driver.writeBatch({
    ops: [],
    meta: {
      migration_v1_done: '1',
      migration_v1_at: String(Date.now()),
      migration_v1_records: String(verifiedCount),
    },
  });

  attachSQLiteWriteHooks(database, driver);
  return {
    mode: 'sqlite-migrated',
    migratedRecords: verifiedCount,
    restoredRecords: 0,
    restoredActiveWorkout: false,
    healthCacheExcludedFromBackup: openInfo.healthCacheExcludedFromBackup,
  };
}

/**
 * Re-synchronizes an active workout directly from SQLite WAL (e.g. after WebView crash/resume).
 * Restores exact exercise index, completed sets, and absolute rest timer `endsAt`.
 */
export async function recoverActiveWorkoutFromSQLite(
  database: GymDatabase,
  driverOverride?: NativeSQLiteDriver | null,
): Promise<ActiveWorkout | null> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return null;

  try {
    const { sessionJson } = await driver.readActiveSession();
    if (!sessionJson) return null;
    const parsed = JSON.parse(sessionJson);
    if (!isValidActiveWorkout(parsed)) return null;

    const existing = await database.activeWorkout.get('current');
    if (!existing || existing.startedAt !== parsed.startedAt || JSON.stringify(existing) !== sessionJson) {
      hydrating = true;
      try {
        await database.activeWorkout.put(parsed);
      } finally {
        hydrating = false;
      }
    }
    return parsed;
  } catch (error) {
    console.warn('Could not recover active workout from SQLite', error);
    return null;
  }
}

// MARK: - Apple Guideline 5.1.3 Isolated Local HealthKit Cache API (Never in iCloud Backup)

export async function writeLocalHealthCache(
  metricKey: string,
  payload: unknown,
  sampledAt: number = Date.now(),
  driverOverride?: NativeSQLiteDriver | null,
): Promise<{ excludedFromBackup: boolean } | null> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return null;
  return driver.writeHealthCache({
    metricKey,
    sampledAt,
    payload: JSON.stringify(payload),
  });
}

export async function readLocalHealthCache(
  driverOverride?: NativeSQLiteDriver | null,
): Promise<{ entries: SQLiteHealthCacheEntry[]; excludedFromBackup: boolean }> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return { entries: [], excludedFromBackup: true };
  return driver.readHealthCache();
}

export async function clearLocalHealthCache(
  driverOverride?: NativeSQLiteDriver | null,
): Promise<void> {
  const driver = driverOverride !== undefined ? driverOverride : getActiveSQLiteDriver();
  if (!driver) return;
  await driver.clearHealthCache();
}
