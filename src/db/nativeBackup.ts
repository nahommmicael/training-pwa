import { registerPlugin } from '@capacitor/core';
import { liveQuery } from 'dexie';
import { db, ensureSeeded } from './database';
import { buildBackupV2Payload, importFullBackup } from './backup';
import { migrateReminderPreferences } from './reminderMigration';
import {
  bootstrapNativeSQLite,
  flushSQLiteWriteQueue,
  recoverActiveWorkoutFromSQLite,
} from './sqliteStorage';
import { isNativeIos } from '../engine/nativeBridge';
import type { BackupV2Payload } from '../types/training';

interface LocalBackupBridge {
  writeSnapshot(options: { json: string }): Promise<void>;
  readSnapshot(): Promise<{ json: string | null }>;
}
const nativeBackup = registerPlugin<LocalBackupBridge>('LocalBackup');
let initialization: Promise<void> | undefined;
let nativeWritesAllowed = true;

export async function isLocalDataEmpty(): Promise<boolean> {
  return db.transaction('r', [db.workoutLogs, db.bodyMetrics, db.profiles, db.activeWorkout], async () => {
    const [logs, metrics, profiles, active] = await Promise.all([
      db.workoutLogs.count(), db.bodyMetrics.count(), db.profiles.toArray(), db.activeWorkout.get('current'),
    ]);
    return logs === 0 && metrics === 0 && !active && !profiles.some(profile => profile.onboardingCompletedAt);
  });
}

/**
 * Bootstraps local-first persistence on launch:
 * 1. On iOS, hydrates from native WAL SQLite (or migrates existing IndexedDB / legacy JSON backup
 *    atomically and idempotently into SQLite before switching over).
 * 2. Seeds built-in catalog non-destructively and migrates legacy reminder prefs.
 * 3. Ensures the seeded baseline is persisted to SQLite on first install.
 */
export function initializeAppData(): Promise<void> {
  if (!initialization) initialization = (async () => {
    let sqliteResult = null as Awaited<ReturnType<typeof bootstrapNativeSQLite>> | null;

    if (isNativeIos()) {
      try {
        sqliteResult = await bootstrapNativeSQLite(db);
      } catch (error) {
        console.warn('Native SQLite bootstrap failed; keeping IndexedDB fallback', error);
      }

      // Legacy TestFlight / pre-SQLite recovery: if both SQLite and IndexedDB are empty,
      // recover from the existing `training-auto-backup.json` snapshot first and then migrate to SQLite.
      if (await isLocalDataEmpty()) {
        try {
          const { json } = await nativeBackup.readSnapshot();
          if (json) {
            await importFullBackup(json, { restoreOnlyIfEmpty: true });
            try {
              sqliteResult = await bootstrapNativeSQLite(db);
            } catch (err) {
              console.warn('SQLite migration after legacy JSON recovery failed', err);
            }
          }
        } catch (error) {
          // Never replace a snapshot that could not be read or validated during recovery.
          nativeWritesAllowed = false;
          console.warn('Native backup recovery unavailable', error);
        }
      }
    }

    await ensureSeeded();
    await migrateReminderPreferences();

    if (isNativeIos() && sqliteResult?.mode === 'sqlite-empty-ready') {
      try {
        await bootstrapNativeSQLite(db);
      } catch (error) {
        console.warn('Post-seed SQLite baseline persistence failed', error);
      }
    }
  })().catch(error => { initialization = undefined; throw error; });
  return initialization;
}

function hasMeaningfulData(payload: BackupV2Payload): boolean {
  return Boolean(payload.profile.onboardingCompletedAt || payload.workoutLogs.length || payload.bodyMetrics.length || payload.activeWorkout ||
    payload.plans.some(plan => plan.updatedAt > plan.createdAt) || payload.customExercises.length ||
    payload.settings.supplementRoutine?.items.length || payload.settings.supplementRoutine?.dismissed || payload.settings.trainingReminders?.enabled);
}

/**
 * Observes committed state changes for secondary JSON backup + attaches foreground
 * SQLite crash-recovery reconciliation on iOS.
 */
export function observeNativeBackup(): () => void {
  if (!isNativeIos()) return () => {};

  const onForegroundResume = () => {
    if (document.visibilityState === 'visible') {
      void recoverActiveWorkoutFromSQLite(db);
    }
  };
  const onPageHide = () => {
    void flushSQLiteWriteQueue();
  };
  document.addEventListener('visibilitychange', onForegroundResume);
  window.addEventListener('pageshow', onForegroundResume);
  window.addEventListener('pagehide', onPageHide);

  if (!nativeWritesAllowed) {
    return () => {
      document.removeEventListener('visibilitychange', onForegroundResume);
      window.removeEventListener('pageshow', onForegroundResume);
      window.removeEventListener('pagehide', onPageHide);
    };
  }

  let latest: { json: string; fingerprint: string } | undefined;
  let written = '';
  let writing = false;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const flush = async () => {
    if (writing || stopped) return;
    writing = true;
    try {
      while (latest && latest.fingerprint !== written && !stopped) {
        const next = latest;
        await nativeBackup.writeSnapshot({ json: next.json });
        written = next.fingerprint;
      }
    } catch (error) {
      console.warn('Native backup write failed', error);
      if (!stopped) retry = setTimeout(() => void flush(), 5000);
    } finally { writing = false; }
  };
  const subscription = liveQuery(buildBackupV2Payload).subscribe({
    next(payload) {
      // After an initial meaningful snapshot, preserve deliberate deletions too.
      if (!hasMeaningfulData(payload) && !written && !latest) return;
      const { exportedAt: _exportedAt, ...content } = payload;
      latest = { json: JSON.stringify(payload), fingerprint: JSON.stringify(content) };
      clearTimeout(retry);
      void flush();
    },
    error(error) { console.warn('Native backup snapshot unavailable', error); },
  });
  return () => {
    stopped = true;
    clearTimeout(retry);
    subscription.unsubscribe();
    document.removeEventListener('visibilitychange', onForegroundResume);
    window.removeEventListener('pageshow', onForegroundResume);
    window.removeEventListener('pagehide', onPageHide);
  };
}
