import { useEffect } from 'react';
import { db } from '../db/database';
import type { ActiveWorkout, Exercise } from '../types/training';
import { isNativeIos } from './nativeBridge';
import { buildWorkoutActivity, syncWorkoutActivity, type CardioActivityState } from './workoutLiveActivity';

export function useWorkoutLiveActivity(
  ready: boolean,
  workout: ActiveWorkout | null | undefined,
  exercises: Map<string, Exercise>,
  language: 'de' | 'en',
  cardio: CardioActivityState | null,
): void {
  useEffect(() => {
    // undefined means the Dexie query hasn't resolved yet. Preserve a restored activity.
    if (!ready || workout === undefined || !isNativeIos()) return;
    const sync = (force = false) => {
      void syncWorkoutActivity(buildWorkoutActivity(workout, exercises, language, cardio), force);
    };
    sync();
    const endsAt = workout?.restTimer?.endsAt;
    const timeout = endsAt && endsAt > Date.now()
      ? window.setTimeout(() => sync(), endsAt - Date.now() + 10)
      : undefined;
    let disposed = false;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      // Query again on resume in case the DB changed while React was suspended.
      void db.activeWorkout.get('current').then(current => {
        if (!disposed) void syncWorkoutActivity(buildWorkoutActivity(current ?? null, exercises, language, cardio), true);
      }).catch(() => { if (!disposed) sync(true); });
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onVisibility);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
    };
  }, [ready, workout, exercises, language, cardio]);
}
