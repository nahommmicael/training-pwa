import { useCallback, useEffect, useState } from 'react';
import { ensureNotificationPermission, isNativeIos } from './nativeBridge';
import { db } from '../db/database';
import {
  buildTrainingReminderPlan, DEFAULT_TRAINING_REMINDERS, reconcileTrainingReminders, validReminderTime,
  type TrainingReminderStatus, type TrainingReminderPreferences,
} from './trainingReminders';
import type { AppSettings, Exercise, WorkoutLog, WorkoutTemplate } from '../types/training';

interface Input {
  ready: boolean;
  settings: AppSettings;
  templates: WorkoutTemplate[];
  logs: WorkoutLog[];
  exercisesMap: Map<string, Exercise>;
  hasActiveWorkout: boolean;
}

export interface TrainingReminderController {
  preferences: TrainingReminderPreferences;
  status: TrainingReminderStatus;
  setEnabled: (enabled: boolean) => void;
  setTime: (time: string) => void;
  retry: () => void;
}

/** App-level: stays mounted across tabs, including workouts, plan edits and cloud updates. */
export function useTrainingReminders(input: Input): TrainingReminderController {
  const { ready, settings, templates, logs, exercisesMap, hasActiveWorkout } = input;
  const preferences = settings.trainingReminders ?? DEFAULT_TRAINING_REMINDERS;
  const [status, setStatus] = useState<TrainingReminderStatus>('disabled');
  const [refresh, setRefresh] = useState(0);

  const refreshPermission = useCallback(async () => {
    if (isNativeIos()) await ensureNotificationPermission();
    setRefresh(value => value + 1);
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<TrainingReminderPreferences>) => {
    await db.transaction('rw', db.settings, async () => {
      const current = await db.settings.get('app');
      await db.settings.update('app', { trainingReminders: { ...(current?.trainingReminders ?? DEFAULT_TRAINING_REMINDERS), ...patch } });
    });
  }, []);
  const setEnabled = useCallback((enabled: boolean) => {
    void updatePreferences({ enabled }).then(() => { if (enabled) void refreshPermission(); }).catch(() => setStatus('error'));
  }, [updatePreferences, refreshPermission]);
  const setTime = useCallback((time: string) => {
    if (validReminderTime(time)) void updatePreferences({ time }).catch(() => setStatus('error'));
  }, [updatePreferences]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reload = () => {
      clearTimeout(timer);
      setRefresh(value => value + 1);
      const nextMidnight = new Date();
      nextMidnight.setHours(24, 0, 0, 0);
      timer = setTimeout(reload, Math.max(100, nextMidnight.getTime() - Date.now()));
    };
    const onVisibility = () => { if (!document.hidden) reload(); };
    reload();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', reload);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', reload);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!isNativeIos()) {
      setStatus('web');
      return;
    }
    let ignore = false;
    const reconcile = async () => {
      if (!preferences.enabled) {
        const next = await reconcileTrainingReminders(false, []);
        if (!ignore) setStatus(next);
        return;
      }

      // Read one coherent snapshot: workout finish and plan edits can publish
      // their separate live-query results on different React renders.
      const snapshot = await db.transaction('r',
        [db.settings, db.templates, db.workoutLogs, db.exercises, db.activeWorkout],
        async () => ({
          settings: await db.settings.get('app'),
          templates: await db.templates.toArray(),
          logs: await db.workoutLogs.toArray(),
          exercises: await db.exercises.toArray(),
          active: await db.activeWorkout.get('current'),
        }),
      );
      if (ignore || !snapshot.settings) return;
      const plan = buildTrainingReminderPlan({
        now: new Date(), time: snapshot.settings.trainingReminders?.time ?? preferences.time, settings: snapshot.settings,
        templates: snapshot.templates, logs: snapshot.logs,
        exercisesMap: new Map(snapshot.exercises.map(exercise => [exercise.id, exercise])),
        hasActiveWorkout: Boolean(snapshot.active),
      });
      const next = await reconcileTrainingReminders(true, plan);
      if (!ignore) setStatus(next);
    };
    void reconcile().catch(() => {
      if (!ignore) setStatus('error');
    });
    return () => { ignore = true; };
  }, [ready, preferences, refresh, settings, templates, logs, exercisesMap, hasActiveWorkout]);

  return { preferences, status, setEnabled, setTime, retry: () => void refreshPermission() };
}
