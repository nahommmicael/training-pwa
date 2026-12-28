import { useEffect, useRef } from 'react';
import { playTimerChime } from './hardware';
import { haptics } from './nativeBridge';
import { restTimerIdentity, RestTimerCompletionTracker } from './restTimerCompletion';
import type { RestTimerState } from '../types/training';
import { foregroundAtRestExpiry, type AppForegroundState } from './notificationAccess';

/** Lives at app level, independent of the floating timer's presentation or tab lifecycle. */
export function useRestTimerCompletion(
  timer: RestTimerState | null, workoutKey: string, foreground: AppForegroundState,
  soundEnabled: boolean, soundVolume: number,
) {
  const trackerRef = useRef({ workoutKey, tracker: new RestTimerCompletionTracker() });
  if (trackerRef.current.workoutKey !== workoutKey) trackerRef.current = { workoutKey, tracker: new RestTimerCompletionTracker() };
  const endsAt = timer?.endsAt ?? null;
  const key = timer ? restTimerIdentity(timer, workoutKey) : null;
  const { isActive, activeSince } = foreground;
  useEffect(() => {
    if (endsAt === null || key === null) return;
    let timeout: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const tracker = trackerRef.current.tracker;
    const tick = () => {
      const now = Date.now();
      const completion = tracker.observe(key, endsAt, now, {
        activeSince, isActive: isActive && !document.hidden,
      });
      if (completion === 'foreground') {
        void foregroundAtRestExpiry(endsAt).then(isForeground => {
          if (cancelled || !isForeground) return;
          playTimerChime(soundEnabled, soundVolume, true);
          haptics.restTimerDone();
        });
      }
      if (completion === 'waiting') timeout = setTimeout(tick, Math.min(1000, Math.max(1, endsAt - now)));
    };
    tick();
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [key, endsAt, workoutKey, isActive, activeSince, soundEnabled, soundVolume]);
}
