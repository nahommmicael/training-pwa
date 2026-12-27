import type { EquipmentCategory, Exercise, LoggedExerciseEntry, LoggedSet, RirFeedback, SetDetails, SetType } from '../types/training';

export const isWorking = (set: SetDetails) => set.setType !== 'warmup' && !set.isWarmup;
export const typeOfSet = (set: SetDetails): SetType => isWorking(set) ? set.setType ?? 'normal' : 'warmup';

export function feedbackOf(set: SetDetails): RirFeedback {
  if (set.setType === 'failure' || set.rir === 0) return 'limit';
  return set.feedback ?? (typeof set.rir === 'string' ? set.rir : 'optimal');
}

export function asLoggedSet(set: LoggedSet): LoggedSet {
  const rir = typeof set.rir === 'number' && Number.isInteger(set.rir) && set.rir >= 0 && set.rir <= 4 ? set.rir : null;
  return { weightKg: set.weightKg, reps: set.reps, setType: typeOfSet(set), rir,
    feedback: set.feedback ?? (typeof set.rir === 'string' ? set.rir : 'optimal') };
}

// Always project a copy for analytics. The stored rows keep their original order for editing.
export function workingEntry(entry: LoggedExerciseEntry): LoggedExerciseEntry {
  return entry.sets.every(isWorking) ? entry : { ...entry, sets: entry.sets.filter(isWorking) };
}

export function setCaption(set: SetDetails, en: boolean) {
  const labels = en ? { normal: '', warmup: 'Warm-up', drop: 'Drop', failure: 'Failure' }
    : { normal: '', warmup: 'Aufwärmen', drop: 'Drop', failure: 'Versagen' };
  return [labels[typeOfSet(set)], typeof set.rir === 'number' ? 'RIR ' + set.rir : ''].filter(Boolean).join(' · ');
}

export const commitOnRirTap = (type: SetType, rir: number | null) => type === 'normal' && rir !== null;

export function quickExerciseLoad(filter: EquipmentCategory | 'all', bodyweight: boolean):
    Pick<Exercise, 'equipment' | 'stepKg' | 'weightUnit'> {
  const equipment = bodyweight ? 'bodyweight' : filter === 'all' ? undefined : filter;
  if (equipment === 'dumbbell') return { equipment, stepKg: 1, weightUnit: 'per_hand' };
  return { equipment, stepKg: 2.5, weightUnit: bodyweight ? 'bodyweight_plus' : 'total' };
}
