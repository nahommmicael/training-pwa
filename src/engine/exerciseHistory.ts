import type { EquipmentSetup, Exercise, LoadContext, LoggedExerciseEntry, LoggedSet, WorkoutLog } from '../types/training';
import { isPrimaryWorking, workingEntry } from './setDetails';

type Session = Pick<LoggedExerciseEntry, 'sessionMode' | 'lowSleepMode' | 'comebackMode' | 'deloadMode'>;
type Location = Partial<Pick<WorkoutLog, 'planId' | 'templateId' | 'templateTitle' | 'profileId'>>;
export type HistoryEntry = LoggedExerciseEntry & Location & { logId?: string };
type Target = Location & LoadContext & {
  exerciseId: string;
  slotId?: string;
  minReps: number;
  maxReps: number;
};

// Keep the selected settings flat for the existing plate calculator and backup readers.
export function setupForVariant(setup: EquipmentSetup, selected: string): EquipmentSetup {
  const { variantId = 'default', variants, savedSettings, ...settings } = setup;
  if (selected === variantId) return setup;
  const target = savedSettings?.[selected];
  return {
    variantId: selected, variants, savedSettings: { ...savedSettings, [variantId]: settings },
    seat: target?.seat, pad: target?.pad, cable: target?.cable, handle: target?.handle,
    notes: target?.notes, plateLoaded: target?.plateLoaded, plateBase: target?.plateBase,
  };
}

export function loadContext(exercise: Exercise) {
  return {
    variantId: exercise.setup.variantId ?? 'default',
    weightUnit: exercise.weightUnit,
    isTimeBased: !!exercise.isTimeBased,
  };
}

export function withSessionMode(entry: LoggedExerciseEntry, log: Session & Location & { id?: string }): HistoryEntry {
  return {
    ...entry,
    logId: log.id,
    profileId: log.profileId,
    templateId: log.templateId,
    templateTitle: log.templateTitle,
    planId: log.planId,
    sessionMode: entry.sessionMode ?? log.sessionMode,
    lowSleepMode: !!(entry.lowSleepMode || log.lowSleepMode),
    comebackMode: !!(entry.comebackMode || log.comebackMode),
    ...(entry.deloadMode || log.deloadMode ? { deloadMode: true } : {}),
  };
}

export function isRegularStrengthSession(entry: Session) {
  return (
    !entry.lowSleepMode &&
    !entry.comebackMode &&
    !entry.deloadMode &&
    entry.sessionMode !== 'low_sleep' &&
    entry.sessionMode !== 'express'
  );
}

export function validPerformance(set: LoggedSet) {
  return set.reps > 0 && Number.isFinite(set.reps) && Number.isFinite(set.weightKg) && set.weightKg >= 0;
}

// Keep the full exercise history for records, charts and strength levels.
export function getHistoryForExercise(exerciseId: string, logs: WorkoutLog[]): HistoryEntry[] {
  const results: HistoryEntry[] = [];
  for (const log of logs) {
    for (const raw of log.entries) {
      if (raw.exerciseId !== exerciseId) continue;
      const entry = workingEntry(raw);
      if (!entry.sets.length) continue;
      results.push({
        ...withSessionMode(entry, log),
        finishedAt: log.finishedAt,
      });
    }
  }
  return results.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
}

const sources = ['slot', 'template', 'range', 'legacyDay', 'legacy'] as const;
export type HistorySource = typeof sources[number] | 'start';

function rank(entry: HistoryEntry, target: Target) {
  if (entry.exerciseId !== target.exerciseId ||
      (target.profileId && entry.profileId && entry.profileId !== target.profileId) ||
      (entry.weightUnit && target.weightUnit && entry.weightUnit !== target.weightUnit) ||
      (entry.isTimeBased !== undefined && target.isTimeBased !== undefined && entry.isTimeBased !== target.isTimeBased) ||
      (entry.variantId ?? 'default') !== (target.variantId ?? 'default')) return -1;

  const sameDay = entry.templateId === target.templateId && !!target.templateId &&
    (!target.planId || !entry.planId || target.planId === entry.planId);
  if (entry.minReps === undefined || entry.maxReps === undefined || !entry.variantId) {
    // A performed rep count can support a fallback, never reconstruct a prescription.
    if (!entry.sets.some(s => s.reps >= target.minReps && s.reps <= target.maxReps)) return -1;
    return sameDay ? 3 : 4;
  }
  const overlap = Math.min(entry.maxReps, target.maxReps) - Math.max(entry.minReps, target.minReps) + 1;
  const wider = Math.max(entry.maxReps - entry.minReps, target.maxReps - target.minReps) + 1;
  if (overlap * 2 < wider) return -1;
  if (!sameDay) return 2;
  return target.slotId && entry.slotId === target.slotId && entry.planId === target.planId ? 0 : 1;
}

export function selectExerciseHistory(history: HistoryEntry[], target: Target) {
  let best = Infinity;
  let source: HistorySource = 'start';
  const entries: HistoryEntry[] = [];
  for (const entry of history) {
    const sets = workingEntry(entry).sets.filter(validPerformance);
    if (!sets.length) continue;
    const candidate = sets.length === entry.sets.length ? entry : { ...entry, sets };
    const priority = rank(candidate, target);
    if (priority === -1) continue;
    const score = priority * 2 + (isRegularStrengthSession(entry) ? 0 : 1);
    if (score > best) continue;
    if (score < best) {
      entries.length = 0;
      source = sources[priority];
      best = score;
    }
    entries.push(candidate);
  }
  return { entries, source };
}

// A plateau needs repeated observations of one prescription, at most one per workout.
export function plateauHistory(history: HistoryEntry[]) {
  const seen = new Set<string>();
  const complete = history.filter(e => {
    if (!isRegularStrengthSession(e)) return false;
    const valid = e.sets.filter(validPerformance);
    const primary = valid.filter(isPrimaryWorking);
    const countable = primary.length > 0 ? primary : valid;
    return countable.length >= Math.max(1, e.plannedWorkSets ?? 1);
  });
  const latest = complete[0];
  if (!latest) return [];
  return complete.filter(entry => {
    if (entry.slotId !== latest.slotId || entry.planId !== latest.planId ||
        entry.templateId !== latest.templateId || entry.variantId !== latest.variantId ||
        entry.weightUnit !== latest.weightUnit || entry.isTimeBased !== latest.isTimeBased ||
        entry.plannedWorkSets !== latest.plannedWorkSets) return false;
    if (latest.slotId && latest.variantId && latest.minReps !== undefined && latest.maxReps !== undefined &&
        rank(entry, { ...latest, minReps: latest.minReps, maxReps: latest.maxReps }) !== 0) return false;
    if (entry.logId && seen.has(entry.logId)) return false;
    if (entry.logId) seen.add(entry.logId);
    return true;
  });
}
