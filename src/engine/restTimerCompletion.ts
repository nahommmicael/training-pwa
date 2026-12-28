import type { AppForegroundState } from './notificationAccess';
import type { RestTimerState } from '../types/training';

export type RestCompletion = 'waiting' | 'foreground' | 'silent' | 'already-completed';

export function restTimerIdentity(timer: RestTimerState, workoutKey: string): string {
  return `${workoutKey}:${timer.instanceId ?? `${timer.exerciseName}:${timer.endsAt - timer.durationSec * 1000}`}`;
}

/** Each scheduled expiry is consumed once. Extending an already completed timer creates a new expiry. */
export class RestTimerCompletionTracker {
  private observed = new Set<string>();
  private completed = new Set<string>();

  observe(timerKey: string, endsAt: number, now: number, foreground: AppForegroundState): RestCompletion {
    const expiry = `${timerKey}:${endsAt}`;
    if (this.completed.has(expiry)) return 'already-completed';
    if (now < endsAt) {
      this.observed.add(expiry);
      return 'waiting';
    }
    this.completed.add(expiry);
    const naturallyElapsed = this.observed.has(expiry) && foreground.isActive &&
      foreground.activeSince < endsAt && now - endsAt <= 1000;
    this.observed.delete(expiry);
    return naturallyElapsed ? 'foreground' : 'silent';
  }
}
