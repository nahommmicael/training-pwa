import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { computeWeeklySchedule } from '../schedule';
import { evaluateCoachInsight } from '../insights';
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
});