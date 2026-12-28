import { dashboardData, localDay } from "../../components/progress/dashboardData";
import { getHistoryForExercise } from "../workoutActions";
import { computeProgressionTarget } from "../progression";
import { beforeEach, describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { computeWeeklySchedule } from '../schedule';
import {
  dismissCoachInsight,
  evaluateCoachInsight,
  isInsightOnCooldown,
  resetCoachInsightCooldown,
} from '../insights';
import type { Exercise, WorkoutLog } from '../../types/training';

const exercisesMap = new Map<string, Exercise>(
  SEED_EXERCISES.map((e) => [e.id, e]),
);

function makeLog(
  id: string,
  ts: number,
  templateId: string,
  entries: WorkoutLog['entries'],
): WorkoutLog {
  return {
    id,
    templateId,
    templateTitle: templateId,
    startedAt: ts - 3000000,
    finishedAt: ts,
    durationSec: 3000,
    lowSleepMode: false,
    totalVolumeKg: entries.reduce(
      (sum, e) => sum + e.sets.reduce((s, x) => s + x.weightKg * x.reps, 0),
      0,
    ),
    totalSets: entries.reduce((sum, e) => sum + e.sets.length, 0),
    entries,
  };
}

const ex = SEED_EXERCISES[0];

function entry(weightKg: number, reps: number, rir: 'optimal' | 'limit' = 'optimal') {
  return {
    exerciseId: ex.id,
    exerciseName: ex.name,
    primaryMuscle: ex.primaryMuscle,
    sets: [{ weightKg, reps, rir }],
    bestE1Rm: weightKg * (1 + reps / 30),
    isPr: false,
  };
}

describe('InsightEngine', () => {
  beforeEach(() => {
    resetCoachInsightCooldown();
  });

  it('schlägt bei >= 40% limit-Quote einen Deload vor', () => {
    const now = Date.now();
    // 72 h alt, damit der 42-h-Regenerations-Wächter nicht priorisiert.
    const logs = [
      makeLog('a', now - 72 * 3600000, 'torso_a', [
        entry(40, 10, 'limit'),
        entry(40, 10, 'limit'),
        entry(40, 10, 'limit'),
        entry(40, 10, 'optimal'),
      ]),
    ];
    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs,
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
    });
    const insight = evaluateCoachInsight({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      dismissedMap: {},
    });
    expect(insight?.kind).toBe('deload');
  });

  it('erkennt 4 Trainingstage in Folge als Regenerations-Wächter', () => {
    const now = Date.now();
    const logs = [0, 1, 2, 3].map((d) =>
      makeLog(`l${d}`, now - d * 86400000, 'torso_a', [
        entry(40, 10),
      ]),
    );
    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs,
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
    });
    const insight = evaluateCoachInsight({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      dismissedMap: {},
    });
    expect(insight?.kind).toBe('recovery_guard');
  });

  it('liefert genau einen Impuls und respektiert Cooldown via dismissedMap', () => {
    const now = Date.now();
    const logs = [
      makeLog('a', now - 72 * 3600000, 'torso_a', [entry(40, 10, 'limit')]),
    ];
    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs,
      templates: SEED_TEMPLATES,
      nextTemplateId: 'torso_a',
    });
    const insight = evaluateCoachInsight({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      dismissedMap: {},
    });
    expect(insight).not.toBeNull();
    // dismissedMap wirkt als Cooldown -> null
    const afterDismiss = evaluateCoachInsight({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      dismissedMap: { [insight!.kind]: now },
    });
    expect(afterDismiss).toBeNull();
  });

  it('setzt beim Wegwischen einen Cooldown von mindestens 3 und höchstens 7 Tagen', () => {
    const now = new Date('2026-12-20T12:00:00').getTime();
    dismissCoachInsight('deload', now);

    // Nach 1 Sekunde und nach 2,9 Tagen noch auf Cooldown (vorher durch Klammerfehler nur +3 ms!)
    expect(isInsightOnCooldown(now + 1000)).toBe(true);
    expect(isInsightOnCooldown(now + 2.9 * 86400000)).toBe(true);
    // Nach 7,1 Tagen wieder frei
    expect(isInsightOnCooldown(now + 7.1 * 86400000)).toBe(false);
  });

  it('zählt nur die aktuell laufende Trainings-Serie und ignoriert alte 4er-Serien aus Vormonaten', () => {
    const now = new Date('2026-12-20T18:00:00').getTime();
    const oldBase = new Date('2026-10-10T18:00:00').getTime();
    // Alte 4-Tage-Serie im Oktober + nur 1 einzelnes Training heute
    const logs = [
      ...[0, 1, 2, 3].map((d) =>
        makeLog(`old_${d}`, oldBase + d * 86400000, 'torso_a', [entry(40, 10)]),
      ),
      makeLog('today_single', now, 'torso_a', [entry(40, 10)]),
    ];
    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs,
      templates: SEED_TEMPLATES,
      nextTemplateId: 'limbs_a',
    });
    const insight = evaluateCoachInsight({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      dismissedMap: {},
    });
    expect(insight?.kind).not.toBe('recovery_guard');
  });
});
it.each(['normal', 'express', 'low_sleep', 'comeback'] as const)('agrees across all plateau surfaces for %s sessions', mode => {
  resetCoachInsightCooldown();
  const now = Date.now();
  const logs = [12, 8, 4].map(days => ({
    ...makeLog(String(days), now - days * 86400000, SEED_TEMPLATES[0].id, [entry(40, 8)]),
    sessionMode: mode === 'comeback' ? 'normal' as const : mode, comebackMode: mode === 'comeback',
  }));
  const schedule = computeWeeklySchedule({ now: new Date(now), templates: SEED_TEMPLATES, nextTemplateId: SEED_TEMPLATES[0].id, logs });
  const coach = evaluateCoachInsight({ logs, templates: SEED_TEMPLATES, exercisesMap, schedule, bodyMetrics: [], nowMs: now });
  const dashboard = dashboardData(logs, exercisesMap, localDay(now), 28);
  const target = computeProgressionTarget({ historyNewestFirst: getHistoryForExercise(ex.id, logs), targetSets: 1,
    minReps: 8, maxReps: 12, stepKg: ex.stepKg, weightUnit: ex.weightUnit });
  expect([target.isPlateau, coach?.kind === 'plateau', dashboard.liftDetails[0].deltaKind === 'plateau'])
    .toEqual(Array(3).fill(mode === 'normal'));
});
