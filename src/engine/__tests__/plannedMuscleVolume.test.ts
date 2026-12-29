import { describe, expect, it } from 'vitest';
import { band, regionKeys } from '../../../shared/atlas/data';
import { dashboardData, localDay } from '../../components/progress/dashboardData';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import type { AppSettings, Exercise, TemplateSlot, TrainingBlock, TrainingPlan, WorkoutLog, WorkoutTemplate } from '../../types/training';
import { buildPlannedMuscleVolume, computePlannedVolume } from '../plannedMuscleVolume';
import { buildTrainingReview } from '../trainingReview';
import { buildDeloadPrescription, computePlannedWeeklyFocusVolume } from '../trainingBlock';
import { computeWeeklySchedule } from '../schedule';

const monday = new Date(2026, 2, 30, 12);
const chest: Exercise = { ...SEED_EXERCISES[0], id: 'chest', name: 'Incline press', primaryMuscle: 'chest_upper', secondaryMuscles: ['chest', 'chest_upper', 'triceps', 'triceps', 'front_delts'], isUnilateral: true };
const back: Exercise = { ...chest, id: 'back', name: 'Row', primaryMuscle: 'upper_back', secondaryMuscles: ['lats', 'biceps', 'biceps'], isUnilateral: false };
const archived: Exercise = { ...chest, id: 'archived', isArchived: true };
const unmapped: Exercise = { ...chest, id: 'unmapped', primaryMuscle: 'unmapped' as Exercise['primaryMuscle'], secondaryMuscles: [] };
const exercises = new Map([chest, back, archived, unmapped].map(e => [e.id, e]));
const slot = (id: string, exerciseId: string, targetSets: number, alternativeExerciseIds: string[] = []): TemplateSlot => ({ slotId: id, primaryExerciseId: exerciseId, alternativeExerciseIds, targetSets, minReps: 8, maxReps: 12, restSeconds: 90, warmupEnabled: true });
const unit = (id: string, slots: TemplateSlot[], order = 0): WorkoutTemplate => ({ id, title: id, code: id, subtitle: '', order, estimatedMinutes: 30, slots, cardioBlocks: [{ id: 'c', machineId: 'treadmill', mode: 'steady', targetMinutes: 20 }] });
function plan(units: WorkoutTemplate[], weekdays: number[]): TrainingPlan {
  return { id: 'p', profileId: 'profile', name: 'Test', revision: 1, status: 'active', splitRule: 'free', units, cyclePositionIds: units.map(u => u.id), scheduleState: { nextTemplateId: units[0]?.id ?? '', templateQueue: units.map(u => u.id), trainingWeekdays: weekdays, hasCustomQueue: true, planStartDateKey: '2026-03-30' }, createdAt: 0, updatedAt: 0 };
}
function settingsOf(p: TrainingPlan): AppSettings {
  return { id: 'app', activeProfileId: p.profileId, soundEnabled: false, workoutsSinceBackup: 0, installHintDismissed: true, ...p.scheduleState };
}
function logFor(template: WorkoutTemplate, date: Date): WorkoutLog {
  const entries = template.slots.map(s => {
    const ex = exercises.get(s.primaryExerciseId)!;
    return { exerciseId: ex.id, exerciseName: ex.name, primaryMuscle: ex.primaryMuscle, sets: [{ weightKg: 15, reps: 10, setType: 'warmup' as const }, ...Array.from({ length: s.targetSets }, () => ({ weightKg: 30, reps: 10 }))], bestE1Rm: 40, isPr: false };
  });
  return { id: template.id + date.getTime(), templateId: template.id, templateTitle: template.title, planId: 'p', profileId: 'profile', finishedAt: date.getTime(), startedAt: date.getTime() - 1800000, durationSec: 1800, lowSleepMode: false, totalVolumeKg: 500, totalSets: template.slots.reduce((sum, s) => sum + s.targetSets, 0), entries };
}
const row = (result: ReturnType<typeof computePlannedVolume>, region: string) => result.summary.rows.find(r => r.id === region)!;

describe('planned muscle volume', () => {
  it.each([2, 4, 6])('uses actual %i-day plans before the first workout', (count) => {
    const units = Array.from({ length: count }, (_, i) => unit(String(i), [slot('s', chest.id, 3)], i));
    const p = plan(units, [1, 2, 3, 4, 5, 6].slice(0, count));
    const result = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday });
    expect(result.regularWeek.summary.total).toBe(count * 3);
    expect(result.remainingWeek.summary.total).toBe(count * 3);
    expect(result.regularWeek.summary.rows.map(r => r.id).sort()).toEqual([...regionKeys].sort());
    expect(band(row(result.regularWeek, 'chest').sets, 7)).toBeGreaterThan(0);
  });

  it.each([[4, 2], [6, 4], [2, 6], [3, 4]])('scales a %i-unit rotation to %i weekly sessions without counting all units as one week', (rotation, frequency) => {
    const units = Array.from({ length: rotation }, (_, i) => unit(String(i), [slot('s', i === 0 ? chest.id : back.id, 3)], i));
    const p = plan(units, [1, 2, 3, 4, 5, 6].slice(0, frequency));
    const result = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday });
    expect(result.rotation.summary.total).toBe(rotation * 3);
    expect(result.regularWeek.summary.total).toBeCloseTo(frequency * 3);
    expect(row(result.regularWeek, 'chest').sets).toBeCloseTo(3 * frequency / rotation);
    expect(result.remainingWeek.occurrences).toHaveLength(frequency);
    expect(result.regularWeek.focus).toEqual(computePlannedWeeklyFocusVolume({ units, exercisesMap: exercises, sessionsPerWeek: frequency }));
  });

  it('counts only the selected alternative and deduplicates primary and secondary regions, including unilateral exercises', () => {
    const tpl = unit('A', [slot('s', chest.id, 3, [back.id])]);
    const occurrences = [{ id: 'A', template: tpl }];
    const normal = computePlannedVolume({ occurrences, exercises, scope: 'rotation' });
    expect(normal.summary.total).toBe(3);
    expect(row(normal, 'chest')).toMatchObject({ sets: 3, involved: 0, effectiveSets: 3 });
    expect(row(normal, 'triceps')).toMatchObject({ sets: 0, involved: 3, effectiveSets: 1.5 });
    expect(row(normal, 'front_delts').effectiveSets).toBe(1.5);
    expect(row(normal, 'upper_back').sets).toBe(0);
    const selected = computePlannedVolume({ occurrences, exercises, scope: 'rotation', selections: { A: { s: back.id } } });
    expect(row(selected, 'chest').sets).toBe(0);
    expect(row(selected, 'upper_back').sets).toBe(3);
    expect(row(selected, 'lats').effectiveSets).toBe(1.5);
    expect(selected.focus.back).toEqual({ direct: 3, fractional: 3 });
    expect(selected.contributions[0]).toMatchObject({ occurrenceId: 'A', slotId: 's', exerciseId: back.id, targetSets: 3, sets: 3 });
    expect(tpl.slots[0].primaryExerciseId).toBe(chest.id);
  });

  it('shows missing, unmapped and archived exercises without substituting an unselected alternative', () => {
    const tpl = unit('A', [slot('missing', 'missing', 4, [back.id]), slot('u', unmapped.id, 2), slot('a', archived.id, 3)]);
    const result = computePlannedVolume({ occurrences: [{ id: 'A', template: tpl }], exercises, scope: 'rotation' });
    expect(result.summary.total).toBe(9);
    expect(result.summary.unknown).toBe(6);
    expect(row(result, 'chest').sets).toBe(3);
    expect(row(result, 'upper_back').sets).toBe(0);
    expect(result.issues.map(i => [i.reason, i.sets])).toEqual([['unknown', 4], ['unmapped', 2], ['archived', 3]]);
  });

  it('returns a meaningful empty result for a new plan and for cardio-only templates', () => {
    for (const units of [[], [unit('cardio', [])]]) {
      const p = plan(units, [1, 3]);
      const result = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday });
      expect(result.regularWeek.summary).toMatchObject({ total: 0, hasData: false, gaps: false });
      expect(result.remainingWeek.summary.total).toBe(0);
    }
  });

  it('keeps the rotation available when the regular weekly frequency is zero', () => {
    const p = plan([unit('A', [slot('s', chest.id, 3)])], []);
    const result = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday });
    expect(result.rotation.summary.total).toBe(3);
    expect(result.regularWeek.summary.total).toBe(0);
    expect(result.regularWeek.focus.chest).toEqual({ direct: 0, fractional: 0 });
  });

  it('uses the calendar queue, day overrides, repeated assignments and the active deload prescription', () => {
    const units = [unit('A', [slot('s', chest.id, 4)]), unit('B', [slot('s', back.id, 4)], 1)];
    const reduced = buildDeloadPrescription({ units, exercisesMap: exercises }).deloadUnits;
    const p = plan(reduced, [1, 3, 5]);
    p.activeBlock = { status: 'active', currentPhase: 'deload' } as TrainingBlock;
    p.revision = 3;
    p.scheduleState.templateQueue = ['B', 'A'];
    p.scheduleState.weeklyOverride = { weekKey: '2026-03-30', activeDates: ['2026-03-30', '2026-04-04'], dayTemplates: { '2026-03-30': 'B', '2026-04-04': 'B' } };
    const result = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday });
    const schedule = computeWeeklySchedule({ ...p.scheduleState, templates: p.units, logs: [], now: monday });
    expect(result.phase).toBe('deload');
    expect(result.revision).toBe(3);
    expect(result.rotation.occurrences.map(o => o.template.id)).toEqual(['B', 'A']);
    expect(result.remainingWeek.occurrences.map(o => [o.dateKey, o.template.id])).toEqual(schedule.days.filter(d => ['planned', 'due_today'].includes(d.status)).map(d => [d.dateKey, d.templateId]));
    expect(row(result.remainingWeek, 'upper_back').sets).toBe(4);
    expect(row(result.remainingWeek, 'chest').sets).toBe(0);
    expect(result.regularWeek.summary.total).toBe(6);
    expect(units[0].slots[0].targetSets).toBe(4);
    const after = buildPlannedMuscleVolume({ plan: p, exercises, logs: [logFor(reduced[1], monday)], now: new Date(2026, 2, 31, 12) });
    expect(after.remainingWeek.occurrences.map(o => o.dateKey)).toEqual(['2026-04-04']);
    expect(after.remainingWeek.summary.total).toBe(2);
  });

  it('uses postponed and forced dates, and only replaces an exercise in the selected calendar occurrence', () => {
    const tpl = unit('A', [slot('s', chest.id, 3, [back.id])]);
    const p = plan([tpl], [1, 3]);
    p.scheduleState.postponedDates = ['2026-03-30'];
    p.scheduleState.forcedTrainingDates = ['2026-03-31'];
    const schedule = computeWeeklySchedule({ ...p.scheduleState, templates: p.units, logs: [], now: monday });
    const result = buildPlannedMuscleVolume({
      plan: p, exercises, logs: [], now: monday,
      selections: { '2026-03-31': { s: back.id } },
    });
    const dates = schedule.days.filter(d => d.status === 'planned' || d.status === 'due_today').map(d => d.dateKey);
    expect(result.remainingWeek.occurrences.map(o => o.dateKey)).toEqual(dates);
    expect(dates).toContain('2026-03-31');
    expect(dates).not.toContain('2026-03-30');
    expect(row(result.remainingWeek, 'upper_back').sets).toBe(3);
    expect(row(result.regularWeek, 'upper_back').sets).toBe(0);
    expect(row(result.regularWeek, 'chest').sets).toBe(6);
  });

  it('reports an invalid scenario selection and keeps the original slot', () => {
    const tpl = unit('A', [slot('s', chest.id, 3)]);
    const result = computePlannedVolume({
      occurrences: [{ id: 'A', template: tpl }], scope: 'rotation', exercises,
      selections: { A: { s: back.id } },
    });
    expect(result.issues).toMatchObject([{ reason: 'invalidSelection', exerciseId: back.id }]);
    expect(row(result, 'chest').sets).toBe(3);
    expect(row(result, 'upper_back').sets).toBe(0);
  });

  it('matches exact direct, secondary and fractional dashboard/report metrics for identical known inputs', () => {
    const units = [unit('A', [slot('s', chest.id, 3), slot('a', archived.id, 2)]), unit('B', [slot('s', back.id, 4)], 1)];
    const p = plan(units, [1, 3]);
    const logs = [logFor(units[0], monday), logFor(units[1], new Date(2026, 3, 1, 12))];
    const snapshot = structuredClone({ plan: p, logs });
    const now = new Date(2026, 3, 1, 18);
    const actual = dashboardData(logs, exercises, localDay(now.getTime()), 7).summary;
    const report = buildTrainingReview({ logs, exercises, templates: units, settings: settingsOf(p), activePlan: p, scope: 'week', now });
    const planned = buildPlannedMuscleVolume({ plan: p, exercises, logs: [], now: monday }).regularWeek.summary;
    expect(planned.total).toBe(actual.total);
    for (const region of regionKeys) {
      const plannedRow = planned.rows.find(r => r.id === region)!;
      const actualRow = actual.rows.find(r => r.id === region)!;
      expect([plannedRow.sets, plannedRow.involved, plannedRow.effectiveSets]).toEqual([actualRow.sets, actualRow.involved, actualRow.effectiveSets]);
      expect(band(plannedRow.sets, 7)).toBe(band(actualRow.sets, 7));
      const reportRow = report.volume.allRegions.find(r => r.region === region);
      if (plannedRow.effectiveSets > 0) {
        expect(reportRow).toMatchObject({ directSets: plannedRow.sets, secondarySets: plannedRow.involved, effectiveSets: plannedRow.effectiveSets });
      }
    }
    expect(report.volume.totalDirectSets).toBe(planned.total);
    expect({ plan: p, logs }).toEqual(snapshot);
  });
});
