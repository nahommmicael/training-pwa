import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type {
  AppSettings,
  BodyMetric,
  LoggedExerciseEntry,
  TrainingBlock,
  TrainingPlan,
  WorkoutLog,
} from '../../types/training';
import { calculateE1Rm } from '../progression';
import {
  buildTrainingReview,
  getLocalMonthWindows,
  getLocalWeekWindows,
} from '../trainingReview';

const exercisesMap = new Map(SEED_EXERCISES.map((ex) => [ex.id, ex]));

const baseSettings: AppSettings = {
  id: 'app',
  activeProfileId: 'p1',
  nextTemplateId: SEED_TEMPLATES[0].id,
  templateQueue: SEED_TEMPLATES.map((t) => t.id),
  trainingWeekdays: [1, 2, 4, 5], // Mo, Di, Do, Fr
  soundEnabled: false,
  workoutsSinceBackup: 0,
  installHintDismissed: true,
};

function makeLocalDate(y: number, m1: number, d: number, h = 12, min = 0): Date {
  return new Date(y, m1 - 1, d, h, min, 0, 0);
}

function makeEntry(
  exerciseId: string,
  sets: LoggedExerciseEntry['sets'],
  overrides: Partial<LoggedExerciseEntry> = {},
): LoggedExerciseEntry {
  const ex = exercisesMap.get(exerciseId)!;
  const bestE1Rm = ex.isTimeBased
    ? 0
    : Math.max(
        0,
        ...sets
          .filter((s) => s.setType !== 'warmup' && !s.isWarmup)
          .map((s) =>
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
  blockPhase?: WorkoutLog['blockPhase'];
  deloadMode?: boolean;
  lowSleepMode?: boolean;
  comebackMode?: boolean;
  sessionMode?: WorkoutLog['sessionMode'];
  isPartial?: boolean;
  plannedSets?: number;
  entries: LoggedExerciseEntry[];
}): WorkoutLog {
  const finishedAt = params.date.getTime();
  const workingSets = params.entries.reduce(
    (sum, e) => sum + e.sets.filter((s) => s.setType !== 'warmup' && !s.isWarmup).length,
    0,
  );
  const totalVolumeKg = params.entries.reduce(
    (sum, e) =>
      sum +
      e.sets
        .filter((s) => s.setType !== 'warmup' && !s.isWarmup)
        .reduce((sSum, s) => sSum + s.weightKg * s.reps, 0),
    0,
  );
  return {
    id: params.id,
    profileId: 'p1',
    planId: params.planId ?? 'plan_1',
    templateId: params.templateId ?? SEED_TEMPLATES[0].id,
    templateTitle:
      SEED_TEMPLATES.find((t) => t.id === (params.templateId ?? SEED_TEMPLATES[0].id))?.title ??
      'Torso A',
    startedAt: finishedAt - 3000_000,
    finishedAt,
    durationSec: 3000,
    lowSleepMode: !!params.lowSleepMode,
    sessionMode: params.sessionMode,
    comebackMode: params.comebackMode,
    deloadMode: params.deloadMode,
    blockId: params.blockId,
    blockPhase: params.blockPhase,
    isPartial: params.isPartial,
    plannedSets: params.plannedSets,
    totalSets: workingSets,
    totalVolumeKg,
    entries: params.entries,
  };
}

function makePlan(activeBlock?: TrainingBlock): TrainingPlan {
  return {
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
    activeBlock,
    createdAt: makeLocalDate(2026, 1, 1).getTime(),
    updatedAt: makeLocalDate(2026, 1, 1).getTime(),
  };
}

describe('trainingReview — lokaler Trainingsbericht', () => {
  it('behandelt ein leeres / neues Profil ehrlich ohne Scheintrends', () => {
    const report = buildTrainingReview({
      logs: [],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      now: makeLocalDate(2026, 4, 15, 18, 0),
      lang: 'de',
    });

    expect(report.dataQuality).toBe('empty');
    expect(report.progress.status).toBe('insufficient');
    expect(report.progress.comparableCount).toBe(0);
    expect(report.limitedDataNotice).toBeTruthy();
    expect(report.adherence.completedStrengthSessions).toBe(0);
    expect(report.plateaus).toHaveLength(0);
    expect(report.actions[0]?.epistemic).toBe('suggestion');
  });

  it('erkennt lokale Wochen- und Monatsgrenzen exakt (inkl. Jahreswechsel und Spätabend/Mitternacht)', () => {
    // 2026-01-04 is Sunday -> Monday is 2025-12-29; current month is January 2026, baseline month is December 2025
    const sundayLate = makeLocalDate(2026, 1, 4, 23, 30);
    const weekWin = getLocalWeekWindows(sundayLate, 'de');
    expect(weekWin.current.startKey).toBe('2025-12-29');
    expect(weekWin.current.endKey).toBe('2026-01-04');
    expect(weekWin.current.isInProgress).toBe(false);
    expect(weekWin.baseline.startKey).toBe('2025-12-22');
    expect(weekWin.baseline.endKey).toBe('2025-12-28');

    const monthWin = getLocalMonthWindows(makeLocalDate(2026, 1, 1, 0, 15), 'de');
    expect(monthWin.current.startKey).toBe('2026-01-01');
    expect(monthWin.current.endKey).toBe('2026-01-01');
    expect(monthWin.current.nominalDays).toBe(31);
    expect(monthWin.baseline.startKey).toBe('2025-12-01');
    expect(monthWin.baseline.endKey).toBe('2025-12-31');

    // Logs at Dec 31 23:45 vs Jan 1 00:10 stay in separate local months
    const decLog = makeLog({
      id: 'dec_late',
      date: makeLocalDate(2025, 12, 31, 23, 45),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
        ]),
      ],
    });
    const janLog = makeLog({
      id: 'jan_early',
      date: makeLocalDate(2026, 1, 1, 0, 10),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 52.5, reps: 10 },
          { weightKg: 52.5, reps: 10 },
          { weightKg: 52.5, reps: 10 },
        ]),
      ],
    });

    const janReport = buildTrainingReview({
      logs: [decLog, janLog],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'month',
      now: makeLocalDate(2026, 1, 1, 12, 0),
    });

    expect(janReport.adherence.completedStrengthSessions).toBe(1);
    expect(janReport.adherence.previousCompletedStrengthSessions).toBe(1);
    expect(janReport.progress.comparableCount).toBe(1);
    expect(janReport.progress.exercises[0]?.direction).toBe('rising');
  });

  it('unterscheidet steigende, konstante und fallende Trends inkl. assisted und ignoriert Warm-ups', () => {
    const now = makeLocalDate(2026, 4, 19, 18, 0); // Sunday (full week: Apr 13–19; baseline: Apr 6–12)
    const prevLog = makeLog({
      id: 'w1',
      date: makeLocalDate(2026, 4, 8, 17, 0),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 20, reps: 10, setType: 'warmup' },
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
        ]),
        makeEntry('assisted_pullup', [
          { weightKg: 25, reps: 10 },
          { weightKg: 25, reps: 10 },
          { weightKg: 25, reps: 10 },
        ]),
        makeEntry('chest_supported_machine_row', [
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
        ]),
      ],
    });

    // Rising week (assisted pullup uses LESS assistance = stronger!)
    const risingLog = makeLog({
      id: 'w2_up',
      date: makeLocalDate(2026, 4, 15, 17, 0),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 20, reps: 10, setType: 'warmup' },
          { weightKg: 55, reps: 10 },
          { weightKg: 55, reps: 10 },
          { weightKg: 55, reps: 10 },
        ]),
        makeEntry('assisted_pullup', [
          { weightKg: 20, reps: 10 },
          { weightKg: 20, reps: 10 },
          { weightKg: 20, reps: 10 },
        ]),
        makeEntry('chest_supported_machine_row', [
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
          { weightKg: 45, reps: 10 },
        ]),
      ],
    });

    const risingReport = buildTrainingReview({
      logs: [prevLog, risingLog],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });
    expect(risingReport.progress.status).toBe('rising');
    expect(risingReport.progress.risingCount).toBe(2);
    expect(risingReport.progress.steadyCount).toBe(1);
    expect(risingReport.progress.fallingCount).toBe(0);
    // Warm-up set excluded from working set total (3 + 3 + 3 = 9)
    expect(risingReport.adherence.workSetsCompleted).toBe(9);
    expect(risingReport.progress.prCount).toBe(2);

    // Steady week
    const steadyLog = makeLog({
      id: 'w2_steady',
      date: makeLocalDate(2026, 4, 15, 17, 0),
      entries: prevLog.entries.map((e) => ({ ...e })),
    });
    const steadyReport = buildTrainingReview({
      logs: [prevLog, steadyLog],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });
    expect(steadyReport.progress.status).toBe('steady');
    expect(steadyReport.progress.steadyCount).toBe(3);

    // Falling week with high limit share
    const fallingLog = makeLog({
      id: 'w2_down',
      date: makeLocalDate(2026, 4, 15, 17, 0),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 45, reps: 8, feedback: 'limit' },
          { weightKg: 45, reps: 8, feedback: 'limit' },
          { weightKg: 45, reps: 8, feedback: 'limit' },
        ]),
        makeEntry('assisted_pullup', [
          { weightKg: 30, reps: 8, feedback: 'limit' },
          { weightKg: 30, reps: 8, feedback: 'limit' },
          { weightKg: 30, reps: 8, feedback: 'limit' },
        ]),
      ],
    });
    const fallingReport = buildTrainingReview({
      logs: [prevLog, fallingLog],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });
    expect(fallingReport.progress.status).toBe('falling');
    expect(fallingReport.progress.fallingCount).toBe(2);
    expect(fallingReport.actions.some((a) => a.kind === 'choose_low_sleep')).toBe(true);
  });

  it('vergleicht nur kompatible Gerätevarianten, Rep-Bereiche und reguläre Session-Modi', () => {
    const now = makeLocalDate(2026, 4, 19, 18, 0);
    const prevLog = makeLog({
      id: 'base',
      date: makeLocalDate(2026, 4, 8, 17, 0),
      entries: [
        // Variant A, 8-12 reps
        makeEntry(
          'incline_chest_press',
          [{ weightKg: 60, reps: 10 }, { weightKg: 60, reps: 10 }, { weightKg: 60, reps: 10 }],
          { variantId: 'machine_a', minReps: 8, maxReps: 12 },
        ),
        // Same variant, 5-8 reps
        makeEntry(
          'chest_supported_machine_row',
          [{ weightKg: 60, reps: 6 }, { weightKg: 60, reps: 6 }, { weightKg: 60, reps: 6 }],
          { variantId: 'default', minReps: 5, maxReps: 8 },
        ),
        // Regular baseline for leg press
        makeEntry(
          'leg_press_mid',
          [{ weightKg: 140, reps: 10 }, { weightKg: 140, reps: 10 }, { weightKg: 140, reps: 10 }],
          { variantId: 'default', minReps: 8, maxReps: 12 },
        ),
      ],
    });

    const currLogDifferentContext = makeLog({
      id: 'curr_ctx',
      date: makeLocalDate(2026, 4, 15, 17, 0),
      entries: [
        // Different machine variant -> must NOT compare
        makeEntry(
          'incline_chest_press',
          [{ weightKg: 40, reps: 10 }, { weightKg: 40, reps: 10 }, { weightKg: 40, reps: 10 }],
          { variantId: 'machine_b', minReps: 8, maxReps: 12 },
        ),
        // Non-overlapping rep range (12-16 vs 5-8) -> must NOT compare
        makeEntry(
          'chest_supported_machine_row',
          [{ weightKg: 35, reps: 15 }, { weightKg: 35, reps: 15 }, { weightKg: 35, reps: 15 }],
          { variantId: 'default', minReps: 12, maxReps: 16 },
        ),
      ],
    });

    // Reduced mode (low_sleep) session -> must NOT count as falling strength
    const currLowSleep = makeLog({
      id: 'curr_ls',
      date: makeLocalDate(2026, 4, 17, 17, 0),
      lowSleepMode: true,
      sessionMode: 'low_sleep',
      entries: [
        makeEntry(
          'leg_press_mid',
          [{ weightKg: 100, reps: 8 }, { weightKg: 100, reps: 8 }],
          { variantId: 'default', minReps: 8, maxReps: 12 },
        ),
      ],
    });

    const report = buildTrainingReview({
      logs: [prevLog, currLogDifferentContext, currLowSleep],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });

    expect(report.progress.comparableCount).toBe(0);
    expect(report.progress.nonComparableCount).toBe(3);
    expect(report.progress.status).toBe('insufficient');
    expect(report.adherence.reducedModeCounts.lowSleep).toBe(1);
    expect(report.explanations.some((e) => e.id === 'reduced_modes')).toBe(true);
    expect(report.explanations.some((e) => e.id === 'non_comparable_exercises')).toBe(true);
  });

  it('behandelt importierte Altdaten, andere Pläne und Teil-Workouts sauber getrennt', () => {
    const now = makeLocalDate(2026, 4, 19, 18, 0);
    // Legacy imported logs without variantId, minReps, maxReps, planId, plannedSets
    const importedPrev: WorkoutLog = {
      id: 'imp_1',
      profileId: 'p1',
      templateId: 'csv_import_push',
      templateTitle: 'Imported Push',
      startedAt: makeLocalDate(2026, 4, 7, 18).getTime() - 2400_000,
      finishedAt: makeLocalDate(2026, 4, 7, 18).getTime(),
      durationSec: 2400,
      lowSleepMode: false,
      totalSets: 6,
      totalVolumeKg: 2400,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse',
          primaryMuscle: 'chest_upper',
          sets: [
            { weightKg: 40, reps: 10 },
            { weightKg: 40, reps: 10 },
            { weightKg: 40, reps: 10 },
          ],
          bestE1Rm: 53.3,
          isPr: false,
        },
        {
          exerciseId: 'overhead_cable_triceps',
          exerciseName: 'Trizepsdrücken am Kabel',
          primaryMuscle: 'triceps',
          sets: [
            { weightKg: 20, reps: 12 },
            { weightKg: 20, reps: 12 },
            { weightKg: 20, reps: 12 },
          ],
          bestE1Rm: 28,
          isPr: false,
        },
      ],
    };

    const currentPlanPartial = makeLog({
      id: 'curr_partial',
      date: makeLocalDate(2026, 4, 14, 18),
      templateId: SEED_TEMPLATES[0].id,
      planId: 'plan_1',
      isPartial: true,
      plannedSets: 14,
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 42.5, reps: 10 },
          { weightKg: 42.5, reps: 10 },
          { weightKg: 42.5, reps: 10 },
        ]),
        makeEntry('overhead_cable_triceps', [
          { weightKg: 22.5, reps: 12 },
          { weightKg: 22.5, reps: 12 },
          { weightKg: 22.5, reps: 12 },
        ]),
      ],
    });

    const otherPlanLog = makeLog({
      id: 'other_plan',
      date: makeLocalDate(2026, 4, 16, 18),
      planId: 'old_plan',
      templateId: 'legacy_fullbody',
      entries: [
        makeEntry(
          'chest_supported_machine_row',
          [
            { weightKg: 40, reps: 10 },
            { weightKg: 40, reps: 10 },
          ],
          { plannedWorkSets: undefined },
        ),
      ],
    });

    const report = buildTrainingReview({
      logs: [importedPrev, currentPlanPartial, otherPlanLog],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });

    expect(report.adherence.completedStrengthSessions).toBe(2);
    expect(report.adherence.planMatchedSessions).toBe(1);
    expect(report.adherence.otherPlanOrImportedSessions).toBe(1);
    expect(report.adherence.partialSessions).toBe(1);
    expect(report.dataBasis.legacyContextComparisons).toBe(2);
    expect(report.explanations.some((e) => e.id === 'legacy_context')).toBe(true);
    expect(report.explanations.some((e) => e.id === 'other_plan_or_import')).toBe(true);
    expect(report.explanations.some((e) => e.id === 'partial_sessions')).toBe(true);
  });

  it('berechnet gewichtete Sekundärbeteiligung (0,5x) konsistent zum Atlas', () => {
    const now = makeLocalDate(2026, 4, 19, 18, 0);
    // incline_chest_press: primary chest_upper -> chest, secondary front_delts + triceps (each 0.5x)
    const log = makeLog({
      id: 'vol_1',
      date: makeLocalDate(2026, 4, 15, 18),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
          { weightKg: 50, reps: 10 },
        ]),
      ],
    });

    const report = buildTrainingReview({
      logs: [log],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'week',
      now,
    });

    const chestRow = report.volume.allRegions.find((r) => r.region === 'chest')!;
    const tricepsRow = report.volume.allRegions.find((r) => r.region === 'triceps')!;
    expect(chestRow.directSets).toBe(4);
    expect(chestRow.effectiveSets).toBe(4);
    expect(tricepsRow.directSets).toBe(0);
    expect(tricepsRow.secondarySets).toBe(4);
    expect(tricepsRow.effectiveSets).toBe(2); // 4 * 0.5
  });

  it('erkennt Stagnation konsistent mit evaluateExercisePlateau und liefert Übungs-Aktion', () => {
    const now = makeLocalDate(2026, 4, 19, 18, 0);
    const logs = [1, 8, 15].map((day, idx) =>
      makeLog({
        id: `plat_${idx}`,
        date: makeLocalDate(2026, 4, day, 17),
        entries: [
          makeEntry(
            'incline_chest_press',
            [
              { weightKg: 50, reps: 10, feedback: 'optimal' },
              { weightKg: 50, reps: 10, feedback: 'optimal' },
              { weightKg: 50, reps: 10, feedback: 'optimal' },
            ],
            { slotId: 'slot_a', plannedWorkSets: 3, minReps: 8, maxReps: 12 },
          ),
        ],
      }),
    );

    const report = buildTrainingReview({
      logs,
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      scope: 'month',
      now,
    });

    expect(report.plateaus).toHaveLength(1);
    expect(report.plateaus[0].exerciseId).toBe('incline_chest_press');
    expect(report.plateaus[0].sessionsCount).toBe(3);
    expect(report.actions.some((a) => a.kind === 'open_exercise' && a.exerciseId === 'incline_chest_press')).toBe(
      true,
    );
  });

  it('unterstützt aktive Trainingsblöcke inkl. Prioritätsmuskeln und Deload-Erklärung', () => {
    const blockStart = makeLocalDate(2026, 4, 1, 9);
    const now = makeLocalDate(2026, 4, 19, 18);
    const activeBlock: TrainingBlock = {
      id: 'blk_1',
      planId: 'plan_1',
      name: 'Frühjahrs-Aufbau',
      goal: 'priority_focus',
      status: 'active',
      phaseMode: 'accumulate_intensify',
      currentPhase: 'deload',
      recoveryPolicy: 'on_demand',
      targetSessions: 16,
      plannedWeeks: 4,
      sessionsPerCycle: 4,
      priorityMuscles: ['chest', 'back'],
      deloadTargetSessions: 2,
      deloadStartedAt: makeLocalDate(2026, 4, 16, 8).getTime(),
      startedAt: blockStart.getTime(),
      startedDateKey: '2026-04-01',
      startPlanRevision: 1,
      snapshots: [],
      decisions: [],
    };

    const logs = [
      makeLog({
        id: 'pre_1',
        date: makeLocalDate(2026, 3, 25, 17),
        entries: [
          makeEntry('incline_chest_press', [
            { weightKg: 47.5, reps: 10 },
            { weightKg: 47.5, reps: 10 },
            { weightKg: 47.5, reps: 10 },
          ]),
          makeEntry('chest_supported_machine_row', [
            { weightKg: 42.5, reps: 10 },
            { weightKg: 42.5, reps: 10 },
            { weightKg: 42.5, reps: 10 },
          ]),
        ],
      }),
      makeLog({
        id: 'blk_w1',
        date: makeLocalDate(2026, 4, 4, 17),
        blockId: 'blk_1',
        blockPhase: 'accumulation',
        entries: [
          makeEntry('incline_chest_press', [
            { weightKg: 50, reps: 10 },
            { weightKg: 50, reps: 10 },
            { weightKg: 50, reps: 10 },
          ]),
          makeEntry('chest_supported_machine_row', [
            { weightKg: 45, reps: 10 },
            { weightKg: 45, reps: 10 },
            { weightKg: 45, reps: 10 },
          ]),
        ],
      }),
      makeLog({
        id: 'blk_deload1',
        date: makeLocalDate(2026, 4, 17, 17),
        blockId: 'blk_1',
        blockPhase: 'deload',
        deloadMode: true,
        entries: [
          makeEntry('incline_chest_press', [
            { weightKg: 45, reps: 10 },
            { weightKg: 45, reps: 10 },
          ]),
        ],
      }),
    ];

    const report = buildTrainingReview({
      logs,
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(activeBlock),
      scope: 'block',
      now,
    });

    expect(report.availableScopes).toEqual(['week', 'month', 'block']);
    expect(report.blockContext?.isDeloadActive).toBe(true);
    expect(report.blockContext?.completedSessions).toBe(1);
    expect(report.blockContext?.deloadCompletedSessions).toBe(1);
    expect(report.blockContext?.priorityStatuses.map((p) => p.focus)).toEqual(['chest', 'back']);
    expect(report.explanations.some((e) => e.id === 'block_deload_active')).toBe(true);
    // Deload session does not corrupt the rising progress from regular block sessions
    expect(report.progress.status).toBe('rising');
  });

  it('blendet Körperwerte strikt aus wenn hideBodyMetrics aktiv ist und unterstützt EN + lbs', () => {
    const now = makeLocalDate(2026, 4, 19, 18);
    const metrics: BodyMetric[] = [
      { id: 'm1', date: '2026-04-06', weightKg: 80, createdAt: 1 },
      { id: 'm2', date: '2026-04-09', weightKg: 80, createdAt: 2 },
      { id: 'm3', date: '2026-04-14', weightKg: 79, createdAt: 3 },
      { id: 'm4', date: '2026-04-18', weightKg: 79, createdAt: 4 },
    ];
    const log = makeLog({
      id: 'en_1',
      date: makeLocalDate(2026, 4, 15, 18),
      entries: [makeEntry('incline_chest_press', [{ weightKg: 50, reps: 10 }])],
    });

    const visibleEn = buildTrainingReview({
      logs: [log],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      bodyMetrics: metrics,
      hideBodyMetrics: false,
      scope: 'week',
      now,
      lang: 'en',
      massUnit: 'lbs',
    });
    expect(visibleEn.bodyContextNote).toContain('lbs');
    expect(visibleEn.bodyContextNote).toContain('do not establish fat or muscle change');
    expect(visibleEn.currentWindow.label).toBe('This week');

    const hiddenEn = buildTrainingReview({
      logs: [log],
      exercises: exercisesMap,
      templates: SEED_TEMPLATES,
      settings: baseSettings,
      activePlan: makePlan(),
      bodyMetrics: metrics,
      hideBodyMetrics: true,
      scope: 'week',
      now,
      lang: 'en',
      massUnit: 'lbs',
    });
    expect(hiddenEn.bodyContextNote).toBeNull();
    expect(hiddenEn.dataBasis.bodyMetricsVisible).toBe(false);
  });

  it('behandelt wenige Vergleichseinheiten, Planstart mitten im Monat, RIR-Fortschritt und zeitbasierte Übungen korrekt', () => {
    const now = makeLocalDate(2026, 4, 24, 18); // Plan started on Apr 20 (Mo, Di, Do, Fr -> 3 planned days till Apr 24)
    const plankId = 'custom_plank';
    const exMapWithPlank = new Map(exercisesMap);
    exMapWithPlank.set(plankId, {
      id: plankId,
      name: 'Plank',
      primaryMuscle: 'abs',
      secondaryMuscles: [],
      weightUnit: 'bodyweight_plus',
      isUnilateral: false,
      stepKg: 2.5,
      isTimeBased: true,
      cues: [],
      setup: {},
    });

    const earlyLog = makeLog({
      id: 'mid_1',
      date: makeLocalDate(2026, 4, 20, 17),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 50, reps: 10, rir: 1 },
          { weightKg: 50, reps: 10, rir: 1 },
        ]),
        {
          exerciseId: plankId,
          exerciseName: 'Plank',
          primaryMuscle: 'abs',
          variantId: 'default',
          weightUnit: 'bodyweight_plus',
          isTimeBased: true,
          minReps: 45,
          maxReps: 75,
          plannedWorkSets: 2,
          sets: [
            { weightKg: 0, reps: 50 },
            { weightKg: 0, reps: 50 },
          ],
          bestE1Rm: 0,
          isPr: false,
        },
      ],
    });

    // Only 1 session so far -> limited data quality, plannedToDate respects planStartDateKey
    const singleReport = buildTrainingReview({
      logs: [earlyLog],
      exercises: exMapWithPlank,
      templates: SEED_TEMPLATES,
      settings: { ...baseSettings, planStartDateKey: '2026-04-20' },
      activePlan: makePlan(),
      scope: 'month',
      now,
    });
    expect(singleReport.dataQuality).toBe('limited');
    expect(singleReport.adherence.startedMidPeriod).toBe(true);
    expect(singleReport.adherence.plannedToDate).toBe(4); // Mo 20, Di 21, Do 23, Fr 24
    expect(singleReport.explanations.some((e) => e.id === 'started_mid_period')).toBe(true);

    // Second regular session within same month: same load/reps on chest press but +1 RIR, and +10s on plank
    const secondLog = makeLog({
      id: 'mid_2',
      date: makeLocalDate(2026, 4, 23, 17),
      entries: [
        makeEntry('incline_chest_press', [
          { weightKg: 50, reps: 10, rir: 2 },
          { weightKg: 50, reps: 10, rir: 2 },
        ]),
        {
          exerciseId: plankId,
          exerciseName: 'Plank',
          primaryMuscle: 'abs',
          variantId: 'default',
          weightUnit: 'bodyweight_plus',
          isTimeBased: true,
          minReps: 45,
          maxReps: 75,
          plannedWorkSets: 2,
          sets: [
            { weightKg: 0, reps: 60 },
            { weightKg: 0, reps: 60 },
          ],
          bestE1Rm: 0,
          isPr: false,
        },
      ],
    });

    const withinMonthReport = buildTrainingReview({
      logs: [earlyLog, secondLog],
      exercises: exMapWithPlank,
      templates: SEED_TEMPLATES,
      settings: { ...baseSettings, planStartDateKey: '2026-04-20' },
      activePlan: makePlan(),
      scope: 'month',
      now,
    });
    expect(withinMonthReport.progress.comparisonBasis).toBe('within_period');
    expect(withinMonthReport.progress.status).toBe('rising');
    expect(withinMonthReport.progress.risingCount).toBe(2);
    const plankTrend = withinMonthReport.progress.exercises.find((e) => e.exerciseId === plankId)!;
    expect(plankTrend.isTimeBased).toBe(true);
    expect(plankTrend.e1RmDeltaPct).toBeNull();
    expect(plankTrend.repsDelta).toBe(10);
    expect(plankTrend.direction).toBe('rising');
  });
});
