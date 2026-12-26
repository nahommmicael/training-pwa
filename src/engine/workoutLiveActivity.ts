import { registerPlugin } from '@capacitor/core';
import type { ActiveWorkout, Exercise } from '../types/training';
import { localizeExerciseName } from '../i18n';
import { getCardioMachineName } from './cardio';
import { isNativeIos } from './nativeBridge';

export interface WorkoutActivityState {
  sessionId: string;
  mode: 'strength' | 'rest' | 'cardio' | 'interval';
  title: string;
  subtitle: string;
  language: 'de' | 'en';
  startedAt: number;
  timerStartedAt: number;
  timerEndsAt?: number;
  pausedAt?: number;
  intervalEndsAt?: number;
}

export interface CardioActivityState extends WorkoutActivityState {
  workoutSessionId?: string;
}

interface WorkoutActivityPlugin {
  startWorkoutActivity(state: WorkoutActivityState): Promise<void>;
  updateWorkoutActivity(state: WorkoutActivityState): Promise<void>;
  endWorkoutActivity(): Promise<void>;
}

const plugin = registerPlugin<WorkoutActivityPlugin>('WorkoutLiveActivity');

// Serialize calls across rapid changes, including skip, finish and a new workout.
let pending: Promise<void> = Promise.resolve();
let lastState: WorkoutActivityState | null | undefined;

export function syncWorkoutActivity(state: WorkoutActivityState | null, force = false): Promise<void> {
  if (!isNativeIos()) return Promise.resolve();
  pending = pending.then(async () => {
    if (!force && JSON.stringify(lastState) === JSON.stringify(state)) return;
    try {
      if (!state) await plugin.endWorkoutActivity();
      else if (lastState?.sessionId === state.sessionId) await plugin.updateWorkoutActivity(state);
      else await plugin.startWorkoutActivity(state);
      lastState = state;
    } catch {
      // Older iOS versions, disabled Live Activities and web builds must remain usable.
      lastState = undefined;
    }
  });
  return pending;
}

export function buildWorkoutActivity(
  workout: ActiveWorkout | null,
  exercises: Map<string, Exercise>,
  language: 'de' | 'en',
  cardio: CardioActivityState | null,
  now = Date.now(),
): WorkoutActivityState | null {
  if (!workout) return cardio?.workoutSessionId ? null : cardio;
  const sessionId = workout.sessionId ?? `workout:${workout.startedAt}`;
  const current = workout.exercises.at(Math.max(0, Math.min(workout.exercises.length - 1, workout.currentExerciseIndex)));
  const exercise = current && exercises.get(current.exerciseId);
  const title = current
    ? localizeExerciseName(current.exerciseId, exercise?.name ?? workout.restTimer?.exerciseName ?? workout.templateTitle, language)
    : workout.templateTitle;
  const nextSet = current?.sets.findIndex((set) => !set.completed) ?? -1;
  const subtitle = nextSet >= 0 && current
    ? `${language === 'en' ? 'Set' : 'Satz'} ${nextSet + 1}/${current.sets.length}`
    : '';
  const base = { sessionId, language, startedAt: workout.startedAt };
  const rest = workout.restTimer;
  if (rest && rest.endsAt > now) {
    return {
      ...base, mode: 'rest', title, subtitle,
      timerStartedAt: Math.min(now, rest.endsAt - rest.durationSec * 1000),
      timerEndsAt: rest.endsAt,
    };
  }
  if (cardio && (!cardio.workoutSessionId || cardio.workoutSessionId === sessionId)) {
    return { ...cardio, sessionId };
  }
  const plannedCardio = !current && workout.cardioEntries?.find((entry) => !entry.completed);
  return {
    ...base,
    mode: plannedCardio ? 'cardio' : 'strength',
    title: plannedCardio ? getCardioMachineName(plannedCardio.machineId, language) : title,
    subtitle,
    timerStartedAt: workout.startedAt,
  };
}
