import { useEffect } from 'react';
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
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready, workout, exercises, language, cardio]);
}
