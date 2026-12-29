import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedDatabase } from '../../db/database';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type {
  AppSettings,
  Exercise,
  LoggedExerciseEntry,
  TrainingBlock,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { plateauHistory } from '../exerciseHistory';
import { evaluateCoachInsight, resetCoachInsightCooldown } from '../insights';
import { calculateE1Rm, computeProgressionTarget, evaluateExercisePlateau } from '../progression';
import { computeWeeklySchedule } from '../schedule';
import { evaluateBlockStatus, summarizeTrainingBlock } from '../trainingBlock';
import { buildTrainingReview } from '../trainingReview';
import { startWorkoutFromTemplate } from '../workoutActions';

const exercisesMap = new Map<string, Exercise>(SEED_EXERCISES.map((ex) => [ex.id, ex]));

const baseSettings: AppSettings = {
  id: 'app',
  activeProfileId: 'p1',
  nextTemplateId: SEED_TEMPLATES[0].id,
  templateQueue: SEED_TEMPLATES.map((t) => t.id),
  trainingWeekdays: [1, 2, 4, 5],
  soundEnabled: false,
  workoutsSinceBackup: 0,
  installHintDismissed: true,
};

function makeLocalDate(y: number, m1: number, d: number, h = 12): Date {
  return new Date(y, m1 - 1, d, h, 0, 0, 0);
}

function makeEntry(
  exerciseId: string,
  sets: LoggedExerciseEntry['sets'],
  overrides: Partial<LoggedExerciseEntry> = {},
): LoggedExerciseEntry {
  const ex = exercisesMap.get(exerciseId)!;
  const working = sets.filter((s) => s.setType !== 'warmup' && !s.isWarmup);
  const bestE1Rm = ex.isTimeBased
    ? 0
    : Math.max(
        0,
        ...working.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: overrides.weightUnit ?? ex.weightUnit,
            userBodyweightKg: 80,
            bodyweightFactor: ex.bodyweightFactor,
          }),
        ),
      );
  return {
    exerciseId,
    exerciseName: ex.name,
    primaryMuscle: ex.primaryMuscle,
    slotId: overrides.slotId ?? `slot_${exerciseId}`,
    variantId: overrides.variantId ?? 'default',
    weightUnit: overrides.weightUnit ?? ex.weightUnit,
    isTimeBased: overrides.isTimeBased ?? !!ex.isTimeBased,
    minReps: overrides.minReps ?? 8,
    maxReps: overrides.maxReps ?? 12,
    plannedWorkSets: overrides.plannedWorkSets ?? 3,
    sets,
    bestE1Rm,
    isPr: false,
    ...overrides,
  };
}

function makeLog(params: {
  id: string;
  date: Date;
  templateId?: string;
  planId?: string;
  blockId?: string;
  deloadMode?: boolean;
  sessionMode?: WorkoutLog['sessionMode'];
  entries: LoggedExerciseEntry[];
}): WorkoutLog {
  const finishedAt = params.date.getTime();
  const workingSets = params.entries.reduce(
    (sum, e) => sum + e.sets.filter((s) => s.setType !== 'warmup' && !s.isWarmup).length,
    0,
  );
  return {
    id: params.id,
    profileId: 'p1',
    planId: params.planId ?? 'plan_1',
    templateId: params.templateId ?? SEED_TEMPLATES[0].id,
    templateTitle: 'Torso A',
    startedAt: finishedAt - 2700_000,
    finishedAt,
    durationSec: 2700,
    lowSleepMode: params.sessionMode === 'low_sleep',
    sessionMode: params.sessionMode,
    deloadMode: params.deloadMode,
    blockId: params.blockId,
    totalSets: workingSets,
    totalVolumeKg: 2000,
    entries: params.entries,
  };
}

describe('Phase 1 Cross-Feature Regression Checks', () => {
  beforeEach(async () => {
    resetCoachInsightCooldown();
    await db.close();
    await Dexie.delete('training-partner-db');
    await db.open();
    await seedDatabase(db);
  });

  it('keeps drop-set partial sessions consistent between progression and plateauHistory', () => {
    // 2 primary working sets + 1 drop set out of 3 planned sets -> partial in progression, must NOT count as complete plateau session
    const entries = [1, 2, 3].map((i) => ({
      ...makeEntry(
        'incline_chest_press',
        [
          { weightKg: 60, reps: 10, setType: 'normal' as const },
          { weightKg: 60, reps: 10, setType: 'normal' as const },
          { weightKg: 45, reps: 12, setType: 'drop' as const },
        ],
        { plannedWorkSets: 3, slotId: 'slot_a' },
      ),
      logId: `l_${i}`,
      planId: 'plan_1',
      templateId: 'torso_a',
    }));

    expect(plateauHistory(entries)).toHaveLength(0);
    expect(evaluateExercisePlateau(entries, 'total', 80).isPlateau).toBe(false);

    const prog = computeProgressionTarget({
      historyNewestFirst: entries,
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(prog.reason).toBe('partial');
    expect(prog.isPlateau).toBe(false);
  });

  it('uses exact plateauHistory context for review plateau details even after a newer partial or other-variant session', () => {
    const now = makeLocalDate(2026, 4, 20, 18);
    const stagnantLogs = [1, 6, 11].map((day, i) =>
      makeLog({
        id: `plat_${i}`,
        date: makeLocalDate(2026, 4, day, 17),
        entries: [
          makeEntry(
            'incline_chest_press',
            [
              { weightKg: 60, reps: 9, feedback: 'optimal', rir: 2 },
              { weightKg: 60, reps: 9, feedback: 'optimal', rir: 2 },
              { weightKg: 60, reps: 9, feedback: 'optimal', rir: 2 },
            ],
            { slotId: 'slot_a', variantId: 'machine_a', plannedWorkSets: 3 },
          ),
        ],
      }),
    );

    // Newer partial workout on same exercise with a different load & limit feedback -> must not pollute plateau summary
    const newerPartial = makeLog({
      id: 'partial_new',
      date: makeLocalDate(2026, 4, 18, 17),
      entries: [
        makeEntry(
          'incline_chest_press',
          [{ weightKg: 40, reps: 8, feedback: 'limit', rir: 0 }],
          { slotId: 'slot_a', variantId: 'machine_a', plannedWorkSets: 3 },
        ),
      ],
    });

    const report = buildTrainingReview({
      logs: [...stagnantLogs, newerPartial],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      scope: 'month',
      now,
    });

    expect(report.plateaus).toHaveLength(1);
    expect(report.plateaus[0].lastSetLabel).toBe('60 kg × 9');
    expect(report.plateaus[0].limitSharePct).toBe(0);
    expect(report.plateaus[0].avgRir).toBe(2);
  });

  it('does not trigger false block deload regression or fake gains across different equipment variants, and respects lbs formatting', () => {
    const start = makeLocalDate(2026, 4, 1, 9);
    const block: TrainingBlock = {
      id: 'blk_var',
      planId: 'plan_1',
      name: 'Kabel-Block',
      goal: 'hypertrophy',
      status: 'active',
      phaseMode: 'steady',
      currentPhase: 'accumulation',
      recoveryPolicy: 'on_demand',
      targetSessions: 12,
      plannedWeeks: 3,
      sessionsPerCycle: 4,
      priorityMuscles: [],
      startedAt: start.getTime(),
      startedDateKey: '2026-04-01',
      startPlanRevision: 1,
      snapshots: [],
      decisions: [],
    };

    const plan: TrainingPlan = {
      id: 'plan_1',
      profileId: 'p1',
      name: 'Torso / Limbs',
      status: 'active',
      revision: 1,
      splitRule: 'torso_limbs_standard',
      units: SEED_TEMPLATES,
      cyclePositionIds: SEED_TEMPLATES.map((t) => t.id),
      scheduleState: {
        nextTemplateId: SEED_TEMPLATES[0].id,
        templateQueue: SEED_TEMPLATES.map((t) => t.id),
        trainingWeekdays: [1, 2, 4, 5],
      },
      activeBlock: block,
      createdAt: start.getTime(),
      updatedAt: start.getTime(),
    };

    // Machine A logged at 80 kg, then user switches to heavier pulley Machine B at 50 kg (NOT a strength regression!)
    const logs = [
      makeLog({
        id: 'v1',
        date: makeLocalDate(2026, 4, 2, 17),
        blockId: block.id,
        entries: [
          makeEntry('incline_chest_press', [{ weightKg: 80, reps: 10 }], { variantId: 'machine_a' }),
          makeEntry('chest_supported_machine_row', [{ weightKg: 70, reps: 10 }], { variantId: 'machine_a' }),
          makeEntry('leg_press_mid', [{ weightKg: 150, reps: 10 }], { variantId: 'machine_a' }),
        ],
      }),
      makeLog({
        id: 'v2',
        date: makeLocalDate(2026, 4, 5, 17),
        blockId: block.id,
        entries: [
          makeEntry('incline_chest_press', [{ weightKg: 82.5, reps: 10 }], { variantId: 'machine_a' }),
          makeEntry('chest_supported_machine_row', [{ weightKg: 72.5, reps: 10 }], { variantId: 'machine_a' }),
          makeEntry('leg_press_mid', [{ weightKg: 155, reps: 10 }], { variantId: 'machine_a' }),
        ],
      }),
      makeLog({
        id: 'v3',
        date: makeLocalDate(2026, 4, 8, 17),
        blockId: block.id,
        entries: [
          makeEntry('incline_chest_press', [{ weightKg: 50, reps: 10 }], { variantId: 'machine_b' }),
          makeEntry('chest_supported_machine_row', [{ weightKg: 45, reps: 10 }], { variantId: 'machine_b' }),
          makeEntry('leg_press_mid', [{ weightKg: 100, reps: 10 }], { variantId: 'machine_b' }),
        ],
      }),
      makeLog({
        id: 'v4',
        date: makeLocalDate(2026, 4, 11, 17),
        blockId: block.id,
        entries: [
          makeEntry('incline_chest_press', [{ weightKg: 52.5, reps: 10 }], { variantId: 'machine_b' }),
        ],
      }),
    ];

    const evalRes = evaluateBlockStatus({
      plan,
      logs,
      exercises: SEED_EXERCISES,
      exercisesMap,
      nowMs: makeLocalDate(2026, 4, 12, 12).getTime(),
    });
    expect(evalRes?.proposal?.kind).not.toBe('deload_suggestion');

    const summaryLbs = summarizeTrainingBlock({
      block,
      logs,
      exercisesMap,
      profileId: 'p1',
      nowMs: makeLocalDate(2026, 4, 12, 12).getTime(),
      lang: 'en',
      massUnit: 'lbs',
    });
    expect(summaryLbs.topGains.length).toBeGreaterThan(0);
    expect(summaryLbs.topGains[0].startSummary).toContain('lbs');
    expect(summaryLbs.topGains[0].endSummary).toContain('lbs');
  });

  it('does not trigger false coach deload banner from intentional deload/express sessions or active block deload', () => {
    const now = makeLocalDate(2026, 4, 20, 12).getTime();
    const olderRegular = makeLog({
      id: 'reg_old',
      date: new Date(now - 20 * 86_400_000),
      entries: [
        makeEntry('incline_chest_press', [{ weightKg: 80, reps: 10 }]),
        makeEntry('chest_supported_machine_row', [{ weightKg: 70, reps: 10 }]),
      ],
    });
    // Lighter deload session 3 days ago (~85% load) -> must NOT trigger "High fatigue" deload insight!
    const recentDeload = makeLog({
      id: 'deload_recent',
      date: new Date(now - 3 * 86_400_000),
      deloadMode: true,
      entries: [
        makeEntry('incline_chest_press', [{ weightKg: 67.5, reps: 10 }], { deloadMode: true }),
        makeEntry('chest_supported_machine_row', [{ weightKg: 60, reps: 10 }], { deloadMode: true }),
      ],
    });

    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs: [olderRegular, recentDeload],
      templates: SEED_TEMPLATES,
      nextTemplateId: SEED_TEMPLATES[0].id,
    });

    const insight = evaluateCoachInsight({
      logs: [olderRegular, recentDeload],
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
    });
    expect(insight?.kind).not.toBe('deload');

    // Even with strained earlier regular sessions, active block deload suppresses competing coach deload banner
    const strainedRegular = makeLog({
      id: 'strained',
      date: new Date(now - 4 * 86_400_000),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 80, reps: 8, feedback: 'limit' },
          { weightKg: 80, reps: 8, feedback: 'limit' },
          { weightKg: 80, reps: 8, feedback: 'limit' },
        ]),
      ],
    });
    const suppressed = evaluateCoachInsight({
      logs: [strainedRegular],
      templates: SEED_TEMPLATES,
      exercisesMap,
      schedule,
      bodyMetrics: [],
      nowMs: now,
      isDeloadActive: true,
    });
    expect(suppressed?.kind).not.toBe('deload');
  });

  it('does not duplicate templateTitle when template.code and template.title are identical', async () => {
    const customTemplate: WorkoutTemplate = {
      ...SEED_TEMPLATES[0],
      id: 'glute_a',
      code: 'Unterkörper A · Glutes',
      title: 'Unterkörper A · Glutes',
    };

    const active = await startWorkoutFromTemplate({
      template: customTemplate,
      exercisesMap,
      logs: [],
      userBodyweightKg: 70,
    });

    expect(active.templateTitle).toBe('Unterkörper A · Glutes');
  });
});
