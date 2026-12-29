import { atlasEntry, summarize, type AtlasEntry, type AtlasSession, type Summary } from '../../shared/atlas/data';
import type { BlockPhaseType, Exercise, PlanScheduleState, TrainingPlan, WorkoutLog, WorkoutTemplate } from '../types/training';
import { computeWeeklySchedule, DEFAULT_TRAINING_WEEKDAYS, toLocalDateKey } from './schedule';
import { computePlannedWeeklyFocusVolume } from './trainingBlock';

export type PlannedVolumeScope = 'regularWeek' | 'remainingWeek' | 'rotation';

/** A scenario may select an exercise for a particular template occurrence and slot. */
export type PlannedExerciseSelections = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface PlannedOccurrence {
  id: string;
  template: WorkoutTemplate;
  dateKey?: string;
}

export interface PlannedVolumeIssue {
  occurrenceId: string;
  slotId: string;
  exerciseId: string;
  name: string;
  sets: number;
  reason: 'unknown' | 'unmapped' | 'archived' | 'invalidSelection';
}

export interface PlannedSlotContribution extends AtlasEntry {
  occurrenceId: string;
  templateId: string;
  slotId: string;
  exerciseId: string;
  /** Actual prescription per occurrence, before any weekly averaging. */
  targetSets: number;
}

export interface PlannedVolume {
  source: 'plan';
  scope: PlannedVolumeScope;
  /** One occurrence per rotation unit, or per outstanding calendar date. */
  occurrences: readonly PlannedOccurrence[];
  scale: number;
  contributions: PlannedSlotContribution[];
  summary: Summary;
  focus: ReturnType<typeof computePlannedWeeklyFocusVolume>;
  issues: PlannedVolumeIssue[];
}

/** The same atlas entries and fractional model as actual volume, derived only from prescriptions. */
export function computePlannedVolume(params: {
  occurrences: readonly PlannedOccurrence[];
  exercises: ReadonlyMap<string, Exercise>;
  selections?: PlannedExerciseSelections;
  scope: PlannedVolumeScope;
  scale?: number;
}): PlannedVolume {
  const { occurrences, exercises, scope, selections = {} } = params;
  const scale = Number.isFinite(params.scale ?? 1) ? Math.max(0, params.scale ?? 1) : 0;
  const issues: PlannedVolumeIssue[] = [];
  const contributions: PlannedSlotContribution[] = [];
  const sessions: AtlasSession[] = [];
  const resolvedUnits: WorkoutTemplate[] = [];

  occurrences.forEach((occurrence, index) => {
    const entries: AtlasSession['entries'] = [];
    const slots = occurrence.template.slots.map((slot) => {
      const targetSets = Number.isFinite(slot.targetSets) ? Math.max(0, slot.targetSets) : 0;
      if (targetSets === 0) return { ...slot, targetSets };
      const selectedId = selections[occurrence.id]?.[slot.slotId];
      const validSelection = !selectedId || selectedId === slot.primaryExerciseId || slot.alternativeExerciseIds?.includes(selectedId);
      const exerciseId = validSelection && selectedId ? selectedId : slot.primaryExerciseId;
      const ex = exercises.get(exerciseId);
      const sets = targetSets * scale;
      const name = ex?.name ?? exerciseId;
      if (selectedId && !validSelection) {
        issues.push({ occurrenceId: occurrence.id, slotId: slot.slotId, exerciseId: selectedId, name: selectedId, sets, reason: 'invalidSelection' });
      }
      const entry = atlasEntry({ name, exerciseId, sets: targetSets, exercise: ex });
      entries.push(entry);
      contributions.push({
        ...entry, sets, occurrenceId: occurrence.id, templateId: occurrence.template.id,
        slotId: slot.slotId, exerciseId, targetSets,
      });
      const reason = !ex ? 'unknown' : !entry.main ? 'unmapped' : ex.isArchived ? 'archived' : undefined;
      if (reason) issues.push({ occurrenceId: occurrence.id, slotId: slot.slotId, exerciseId, name, sets, reason });
      return { ...slot, primaryExerciseId: exerciseId, targetSets };
    });
    const day = occurrence.dateKey ? Date.parse(occurrence.dateKey + 'T00:00:00Z') / 86400000 : index;
    if (entries.length) sessions.push({ day, entries });
    resolvedUnits.push({ ...occurrence.template, slots });
  });

  return {
    source: 'plan', scope, occurrences, scale, summary: summarize(sessions, scale), issues, contributions,
    focus: computePlannedWeeklyFocusVolume({
      units: scale > 0 ? resolvedUnits : [],
      exercisesMap: exercises,
      sessionsPerWeek: resolvedUnits.length * scale,
    }),
  };
}

export interface PlannedMuscleVolume {
  planId: string;
  revision: number;
  phase?: BlockPhaseType;
  sessionsPerWeek: number;
  weekKey: string;
  todayKey: string;
  regularWeek: PlannedVolume;
  remainingWeek: PlannedVolume;
  rotation: PlannedVolume;
}

/** Resolve calendar assignments with the same planner as Training Home. */
export function buildPlannedMuscleVolume(params: {
  plan: TrainingPlan;
  exercises: ReadonlyMap<string, Exercise>;
  logs: readonly WorkoutLog[];
  scheduleState?: Partial<PlanScheduleState>;
  now: Date;
  selections?: PlannedExerciseSelections;
}): PlannedMuscleVolume {
  const { plan, exercises, logs, now, selections } = params;
  const state = { ...plan.scheduleState, ...params.scheduleState };
  const weekdays = state.trainingWeekdays ?? DEFAULT_TRAINING_WEEKDAYS;
  const sessionsPerWeek = new Set(weekdays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)).size;
  const schedule = computeWeeklySchedule({
    ...state, now, logs: [...logs], templates: plan.units, trainingWeekdays: weekdays,
    exercisesMap: new Map(exercises),
  });
  const unitsById = new Map(plan.units.map((unit) => [unit.id, unit]));
  const rotation = schedule.templateQueue.flatMap((id) => {
    const template = unitsById.get(id);
    return template ? [{ id: template.id, template }] : [];
  });
  const scheduled = schedule.days.flatMap((day) => {
    if (day.isPast || (day.status !== 'planned' && day.status !== 'due_today')) return [];
    const template = day.templateId ? unitsById.get(day.templateId) : undefined;
    return template ? [{ id: day.dateKey, dateKey: day.dateKey, template }] : [];
  });
  const scale = rotation.length ? sessionsPerWeek / rotation.length : 0;
  return {
    planId: plan.id, revision: plan.revision,
    phase: plan.activeBlock?.status === 'active' ? plan.activeBlock.currentPhase : undefined,
    sessionsPerWeek, weekKey: schedule.weekKey, todayKey: toLocalDateKey(now),
    regularWeek: computePlannedVolume({ occurrences: rotation, scope: 'regularWeek', exercises, selections, scale }),
    remainingWeek: computePlannedVolume({ occurrences: scheduled, scope: 'remainingWeek', exercises, selections }),
    rotation: computePlannedVolume({ occurrences: rotation, scope: 'rotation', exercises, selections }),
  };
}
