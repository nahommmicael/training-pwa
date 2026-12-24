import type { SupabaseClient } from '@supabase/supabase-js';
import { db, DEFAULT_SETTINGS } from '../db/database';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  ExercisePreference,
  LocalProfile,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';

export const LOCAL_STATE_UPDATED_KEY = 'training_local_state_updated_at';
export const LAST_SYNCED_AT_KEY = 'training_last_synced_at';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudUserStatePayload {
  schemaVersion: 1;
  updatedAt: number;
  settings: AppSettings;
  profiles: LocalProfile[];
  plans: TrainingPlan[];
  templates: WorkoutTemplate[];
  customExercises: Exercise[];
  exercisePrefs: ExercisePreference[];
}

export interface SyncResult {
  ok: boolean;
  pushedLogs: number;
  pulledLogs: number;
  pushedMetrics: number;
  pulledMetrics: number;
  syncedAt: number;
  error?: string;
}

const DUPLICATE_SESSION_WINDOW_MS = 2 * 60 * 1000;

export function markLocalStateDirty(timestamp: number = Date.now()): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_STATE_UPDATED_KEY, String(timestamp));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalStateUpdatedAt(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = Number(localStorage.getItem(LOCAL_STATE_UPDATED_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function getLastSyncedAt(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = Number(localStorage.getItem(LAST_SYNCED_AT_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

function setLastSyncedAt(ts: number): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_SYNCED_AT_KEY, String(ts));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function pickBetterLog(a: WorkoutLog, b: WorkoutLog): WorkoutLog {
  if (b.totalSets !== a.totalSets) {
    return b.totalSets > a.totalSets ? b : a;
  }
  return b.finishedAt >= a.finishedAt ? b : a;
}

function isSameSession(a: WorkoutLog, b: WorkoutLog): boolean {
  return (
    Math.abs(a.finishedAt - b.finishedAt) <= DUPLICATE_SESSION_WINDOW_MS &&
    a.templateTitle.trim().toLowerCase() === b.templateTitle.trim().toLowerCase()
  );
}

/**
 * Lossless deterministic merge for WorkoutLogs across devices.
 * Deduplicates by `id` as well as matching session window (±2 min + same title).
 */
export function mergeWorkoutLogs(
  localLogs: WorkoutLog[],
  remoteLogs: WorkoutLog[],
): { merged: WorkoutLog[]; toPush: WorkoutLog[]; toPull: WorkoutLog[] } {
  const remoteById = new Map(remoteLogs.map((l) => [l.id, l]));
  const localById = new Map(localLogs.map((l) => [l.id, l]));

  const merged: WorkoutLog[] = [];
  const toPushMap = new Map<string, WorkoutLog>();
  const toPullMap = new Map<string, WorkoutLog>();

  const registerLog = (incoming: WorkoutLog, source: 'local' | 'remote') => {
    const byIdIdx = merged.findIndex((m) => m.id === incoming.id);
    if (byIdIdx >= 0) {
      const prev = merged[byIdIdx];
      const winner = pickBetterLog(prev, incoming);
      merged[byIdIdx] = winner;
      if (source === 'remote' && winner === incoming && JSON.stringify(prev) !== JSON.stringify(incoming)) {
        toPullMap.set(winner.id, winner);
      } else if (source === 'remote' && winner === prev && JSON.stringify(prev) !== JSON.stringify(incoming)) {
        toPushMap.set(winner.id, winner);
      }
      return;
    }

    const sameSessionIdx = merged.findIndex((m) => isSameSession(m, incoming));
    if (sameSessionIdx >= 0) {
      const prev = merged[sameSessionIdx];
      const winner = pickBetterLog(prev, incoming);
      merged[sameSessionIdx] = winner;
      if (source === 'remote' && winner === incoming) {
        toPullMap.set(winner.id, winner);
      } else if (source === 'remote' && winner === prev) {
        toPushMap.set(winner.id, winner);
      }
      return;
    }

    merged.push(incoming);
    if (source === 'local' && !remoteById.has(incoming.id)) {
      const remoteEquivalent = remoteLogs.some((r) => isSameSession(r, incoming));
      if (!remoteEquivalent) {
        toPushMap.set(incoming.id, incoming);
      }
    } else if (source === 'remote' && !localById.has(incoming.id)) {
      toPullMap.set(incoming.id, incoming);
    }
  };

  for (const l of localLogs) registerLog(l, 'local');
  for (const r of remoteLogs) registerLog(r, 'remote');

  // If a local log won over a remote duplicate session with a different ID, don't pull the loser
  for (const [id] of [...toPullMap.entries()]) {
    if (!merged.some((m) => m.id === id)) toPullMap.delete(id);
  }
  for (const [id] of [...toPushMap.entries()]) {
    if (!merged.some((m) => m.id === id)) toPushMap.delete(id);
  }

  merged.sort((a, b) => a.finishedAt - b.finishedAt);

  return {
    merged,
    toPush: [...toPushMap.values()],
    toPull: [...toPullMap.values()],
  };
}

function mergeTwoBodyMetrics(a: BodyMetric, b: BodyMetric): BodyMetric {
  const newer = b.createdAt >= a.createdAt ? b : a;
  const older = newer === b ? a : b;
  const mergedExtra =
    older.extraMeasures || newer.extraMeasures
      ? {
          ...(older.extraMeasures ?? {}),
          ...(newer.extraMeasures ?? {}),
        }
      : undefined;

  return {
    ...older,
    ...newer,
    weightKg: newer.weightKg ?? older.weightKg,
    waistCm: newer.waistCm ?? older.waistCm,
    steps: newer.steps ?? older.steps,
    note: newer.note ?? older.note,
    extraMeasures: mergedExtra,
  };
}

/**
 * Deterministic merge for BodyMetrics across devices.
 * Unions distinct dates and merges same-date entries preserving non-empty optional fields.
 */
export function mergeBodyMetrics(
  localMetrics: BodyMetric[],
  remoteMetrics: BodyMetric[],
): { merged: BodyMetric[]; toPush: BodyMetric[]; toPull: BodyMetric[] } {
  const byDate = new Map<string, BodyMetric>();
  const localByKey = new Map<string, BodyMetric>();
  const remoteByKey = new Map<string, BodyMetric>();

  for (const m of localMetrics) {
    localByKey.set(m.date, m);
    const prev = byDate.get(m.date);
    byDate.set(m.date, prev ? mergeTwoBodyMetrics(prev, m) : m);
  }
  for (const r of remoteMetrics) {
    remoteByKey.set(r.date, r);
    const prev = byDate.get(r.date);
    byDate.set(r.date, prev ? mergeTwoBodyMetrics(prev, r) : r);
  }

  const merged = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const toPush: BodyMetric[] = [];
  const toPull: BodyMetric[] = [];

  for (const item of merged) {
    const local = localByKey.get(item.date);
    const remote = remoteByKey.get(item.date);
    if (!remote) {
      toPush.push(item);
    } else if (!local) {
      toPull.push(item);
    } else {
      const mergedJson = JSON.stringify(item);
      if (mergedJson !== JSON.stringify(remote)) toPush.push(item);
      if (mergedJson !== JSON.stringify(local)) toPull.push(item);
    }
  }

  return { merged, toPush, toPull };
}

/**
 * Last-Write-Wins merge for UserState by `updatedAt`, while ALWAYS union-merging
 * `customExercises` by `id` so custom exercises from either device are never lost.
 */
export function mergeUserState(
  local: CloudUserStatePayload,
  remote: CloudUserStatePayload | null,
): { winner: CloudUserStatePayload; shouldPush: boolean; shouldPull: boolean } {
  if (!remote) {
    return { winner: local, shouldPush: true, shouldPull: false };
  }

  const customMap = new Map<string, Exercise>();
  for (const ex of remote.customExercises ?? []) customMap.set(ex.id, ex);
  for (const ex of local.customExercises ?? []) {
    if (!customMap.has(ex.id) || local.updatedAt >= remote.updatedAt) {
      customMap.set(ex.id, ex);
    }
  }
  const mergedCustom = [...customMap.values()];

  const localHasNewerCustom = (local.customExercises ?? []).some(
    (ex) => !(remote.customExercises ?? []).some((r) => r.id === ex.id),
  );
  const remoteHasNewerCustom = (remote.customExercises ?? []).some(
    (ex) => !(local.customExercises ?? []).some((l) => l.id === ex.id),
  );

  if (remote.updatedAt > local.updatedAt) {
    return {
      winner: { ...remote, customExercises: mergedCustom },
      shouldPush: localHasNewerCustom,
      shouldPull: true,
    };
  }

  if (local.updatedAt > remote.updatedAt) {
    return {
      winner: { ...local, customExercises: mergedCustom },
      shouldPush: true,
      shouldPull: remoteHasNewerCustom,
    };
  }

  return {
    winner: { ...local, customExercises: mergedCustom },
    shouldPush: localHasNewerCustom,
    shouldPull: remoteHasNewerCustom,
  };
}

/**
 * Performs a full bidirectional offline-first sync between local Dexie DB and Supabase.
 */
export async function syncWithCloud(
  client: SupabaseClient,
  userId: string,
): Promise<SyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      pushedLogs: 0,
      pulledLogs: 0,
      pushedMetrics: 0,
      pulledMetrics: 0,
      syncedAt: Date.now(),
      error: 'offline',
    };
  }

  try {
    const [
      localLogs,
      localMetrics,
      localSettings,
      localProfiles,
      localPlans,
      localTemplates,
      localExercises,
      localPrefs,
    ] = await Promise.all([
      db.workoutLogs.toArray(),
      db.bodyMetrics.toArray(),
      db.settings.get('app'),
      db.profiles.toArray(),
      db.plans.toArray(),
      db.templates.toArray(),
      db.exercises.toArray(),
      db.exercisePrefs.toArray(),
    ]);

    const localState: CloudUserStatePayload = {
      schemaVersion: 1,
      updatedAt: getLocalStateUpdatedAt(),
      settings: localSettings ?? DEFAULT_SETTINGS,
      profiles: localProfiles,
      plans: localPlans,
      templates: localTemplates,
      customExercises: localExercises.filter((e) => e.isCustom),
      exercisePrefs: localPrefs,
    };

    const [remoteLogsRes, remoteMetricsRes, remoteStateRes] = await Promise.all([
      client.from('workout_logs').select('id, payload').eq('user_id', userId),
      client.from('body_metrics').select('id, payload').eq('user_id', userId),
      client.from('user_state').select('payload, updated_at').eq('user_id', userId).maybeSingle(),
    ]);

    if (remoteLogsRes.error) throw remoteLogsRes.error;
    if (remoteMetricsRes.error) throw remoteMetricsRes.error;
    if (remoteStateRes.error) throw remoteStateRes.error;

    const remoteLogs = (remoteLogsRes.data ?? []).map((row) => row.payload as WorkoutLog);
    const remoteMetrics = (remoteMetricsRes.data ?? []).map((row) => row.payload as BodyMetric);
    const remoteState = (remoteStateRes.data?.payload ?? null) as CloudUserStatePayload | null;

    const logMerge = mergeWorkoutLogs(localLogs, remoteLogs);
    const metricMerge = mergeBodyMetrics(localMetrics, remoteMetrics);
    const stateMerge = mergeUserState(localState, remoteState);

    const nowIso = new Date().toISOString();

    if (logMerge.toPush.length > 0) {
      const { error } = await client.from('workout_logs').upsert(
        logMerge.toPush.map((log) => ({
          user_id: userId,
          id: log.id,
          finished_at: log.finishedAt,
          payload: log,
          updated_at: nowIso,
        })),
        { onConflict: 'user_id,id' },
      );
      if (error) throw error;
    }

    if (metricMerge.toPush.length > 0) {
      const { error } = await client.from('body_metrics').upsert(
        metricMerge.toPush.map((metric) => ({
          user_id: userId,
          id: metric.id,
          date: metric.date,
          payload: metric,
          updated_at: nowIso,
        })),
        { onConflict: 'user_id,id' },
      );
      if (error) throw error;
    }

    if (stateMerge.shouldPush) {
      const { error } = await client.from('user_state').upsert(
        {
          user_id: userId,
          payload: stateMerge.winner,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' },
      );
      if (error) throw error;
    }

    if (
      logMerge.toPull.length > 0 ||
      metricMerge.toPull.length > 0 ||
      stateMerge.shouldPull
    ) {
      await db.transaction(
        'rw',
        [
          db.workoutLogs,
          db.bodyMetrics,
          db.settings,
          db.profiles,
          db.plans,
          db.templates,
          db.exercises,
          db.exercisePrefs,
        ],
        async () => {
          if (logMerge.toPull.length > 0) {
            await db.workoutLogs.bulkPut(logMerge.toPull);
          }
          if (metricMerge.toPull.length > 0) {
            await db.bodyMetrics.bulkPut(metricMerge.toPull);
          }
          if (stateMerge.shouldPull) {
            const w = stateMerge.winner;
            if (w.customExercises.length > 0) {
              await db.exercises.bulkPut(w.customExercises);
            }
            if (w.updatedAt > localState.updatedAt) {
              if (w.settings) await db.settings.put(w.settings);
              if (w.profiles.length > 0) await db.profiles.bulkPut(w.profiles);
              if (w.plans.length > 0) await db.plans.bulkPut(w.plans);
              if (w.templates.length > 0) await db.templates.bulkPut(w.templates);
              if (w.exercisePrefs.length > 0) await db.exercisePrefs.bulkPut(w.exercisePrefs);
              markLocalStateDirty(w.updatedAt);
            }
          }
        },
      );
    }

    const syncedAt = Date.now();
    setLastSyncedAt(syncedAt);

    return {
      ok: true,
      pushedLogs: logMerge.toPush.length,
      pulledLogs: logMerge.toPull.length,
      pushedMetrics: metricMerge.toPush.length,
      pulledMetrics: metricMerge.toPull.length,
      syncedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed';
    return {
      ok: false,
      pushedLogs: 0,
      pulledLogs: 0,
      pushedMetrics: 0,
      pulledMetrics: 0,
      syncedAt: Date.now(),
      error: message,
    };
  }
}
