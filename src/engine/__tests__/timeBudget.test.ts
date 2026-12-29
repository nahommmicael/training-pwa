import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { exportFullBackup, buildBackupV2Payload, importFullBackup } from '../../db/backup';
import { evaluateExerciseProgression } from '../progression';
import {
  applyInWorkoutAdjustment,
  buildInWorkoutAdjustmentPreview,
  calibratePersonalPace,
  canPairAsSuperset,
  estimateActiveRemainingDuration,
  extractWorkoutTimingSummary,
  formatDurationRange,
} from '../timeBudget';
import {
  estimatePersonalWorkoutDuration,
  estimateWorkoutMinutes,
  finishActiveWorkout,
  planSessionWithTimeBudget,
  startWorkoutFromTemplate,
  swapRemaining,
} from '../workoutActions';
import type {
  ActiveSet,
  ActiveWorkout,
  AppSettings,
  Exercise,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';

const exercisesMap = new Map<string, Exercise>(SEED_EXERCISES.map((e) => [e.id, e]));
const torsoA = SEED_TEMPLATES.find((t) => t.id === 'torso_a')!;
const limbsA = SEED_TEMPLATES.find((t) => t.id === 'limbs_a')!;

function makeLog(overrides: Partial<WorkoutLog> & { id: string }): WorkoutLog {
  const finishedAt = overrides.finishedAt ?? Date.now() - 3 * 24 * 60 * 60 * 1000;
  const durationSec = overrides.durationSec ?? 50 * 60;
  return {
    templateId: torsoA.id,
    templateTitle: `${torsoA.code} · ${torsoA.title}`,
    startedAt: finishedAt - durationSec * 1000,
    finishedAt,
    durationSec,
    lowSleepMode: false,
    sessionMode: 'normal',
    totalVolumeKg: 5000,
    totalSets: 14,
    plannedSets: 14,
    isPartial: false,
    entries: torsoA.slots.map((slot) => ({
      exerciseId: slot.primaryExerciseId,
      exerciseName: exercisesMap.get(slot.primaryExerciseId)?.name ?? slot.primaryExerciseId,
      primaryMuscle: exercisesMap.get(slot.primaryExerciseId)?.primaryMuscle ?? 'chest',
      slotId: slot.slotId,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      plannedWorkSets: slot.targetSets,
      sets: Array.from({ length: slot.targetSets }, () => ({
        weightKg: 60,
        reps: slot.maxReps,
        setType: 'normal' as const,
        rir: null,
        feedback: 'optimal' as const,
      })),
      bestE1Rm: 80,
      isPr: false,
      finishedAt,
      sessionMode: 'normal',
    })),
    ...overrides,
  };
}

describe('Personal Duration Calibration & Robustness', () => {
  const nowMs = Date.UTC(2026, 5, 15, 12, 0, 0);

  it('stays strictly on baseline with fewer than 3 valid comparable sessions', () => {
    const logs = [
      makeLog({ id: 'l1', finishedAt: nowMs - 2 * 86400_000, durationSec: 65 * 60 }),
      makeLog({ id: 'l2', finishedAt: nowMs - 5 * 86400_000, durationSec: 65 * 60 }),
    ];
    const cal = calibratePersonalPace({
      logs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      targetTemplateId: torsoA.id,
      nowMs,
    });
    expect(cal.confidence).toBe('baseline');
    expect(cal.paceFactor).toBe(1.0);
    expect(cal.sampleCount).toBe(2);

    const est = estimatePersonalWorkoutDuration({
      template: torsoA,
      sessionMode: 'normal',
      exercisesMap,
      logs,
      templates: SEED_TEMPLATES,
      nowMs,
    });
    expect(est.baselineMinutes).toBe(
      estimateWorkoutMinutes(torsoA.slots, 'normal', exercisesMap, torsoA.cardioBlocks),
    );
    expect(est.minMinutes).toBeLessThan(est.maxMinutes);
    expect(formatDurationRange(est.minMinutes, est.maxMinutes, 'de')).toMatch(/–\d+ Min\./);
  });

  it('learns slower and faster personal pace from >= 6 comparable sessions with shrinkage', () => {
    const baseMin = estimateWorkoutMinutes(torsoA.slots, 'normal', exercisesMap);
    // User consistently takes ~22% longer than baseline
    const slowLogs = Array.from({ length: 7 }, (_, i) =>
      makeLog({
        id: `slow_${i}`,
        finishedAt: nowMs - (i + 1) * 4 * 86400_000,
        durationSec: Math.round(baseMin * 1.22 * 60),
        timing: {
          baselineStrengthMinutes: baseMin,
          activeStrengthSec: Math.round(baseMin * 1.22 * 60),
          pauseGapSec: 0,
        },
      }),
    );
    const slowCal = calibratePersonalPace({
      logs: slowLogs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      targetTemplateId: torsoA.id,
      nowMs,
    });
    expect(slowCal.confidence).toBe('personalized');
    expect(slowCal.paceFactor).toBeGreaterThan(1.1);
    expect(slowCal.paceFactor).toBeLessThanOrEqual(1.25);

    const slowEst = estimatePersonalWorkoutDuration({
      template: torsoA,
      sessionMode: 'normal',
      exercisesMap,
      logs: slowLogs,
      templates: SEED_TEMPLATES,
      nowMs,
    });
    expect(slowEst.estimatedMinutes).toBeGreaterThan(baseMin);

    // Faster user consistently finishes ~18% faster
    const fastLogs = Array.from({ length: 7 }, (_, i) =>
      makeLog({
        id: `fast_${i}`,
        finishedAt: nowMs - (i + 1) * 4 * 86400_000,
        durationSec: Math.round(baseMin * 0.82 * 60),
        timing: {
          baselineStrengthMinutes: baseMin,
          activeStrengthSec: Math.round(baseMin * 0.82 * 60),
          pauseGapSec: 0,
        },
      }),
    );
    const fastEst = estimatePersonalWorkoutDuration({
      template: torsoA,
      sessionMode: 'normal',
      exercisesMap,
      logs: fastLogs,
      templates: SEED_TEMPLATES,
      nowMs,
    });
    expect(fastEst.estimatedMinutes).toBeLessThan(baseMin);
  });

  it('resists outliers, forgotten-finish logs, aborted workouts, standalone cardio, and stale logs (>180d)', () => {
    const baseMin = estimateWorkoutMinutes(torsoA.slots, 'normal', exercisesMap);
    const normalLogs = Array.from({ length: 4 }, (_, i) =>
      makeLog({
        id: `n_${i}`,
        finishedAt: nowMs - (i + 1) * 5 * 86400_000,
        durationSec: baseMin * 60,
        timing: { baselineStrengthMinutes: baseMin, activeStrengthSec: baseMin * 60, pauseGapSec: 0 },
      }),
    );
    const noisyLogs: WorkoutLog[] = [
      ...normalLogs,
      // Forgotten finish (2.9 hours!)
      makeLog({
        id: 'forgot_finish',
        finishedAt: nowMs - 2 * 86400_000,
        durationSec: 170 * 60,
        timing: { baselineStrengthMinutes: baseMin, activeStrengthSec: baseMin * 60, pauseGapSec: 120 * 60 },
      }),
      // Aborted after 2 sets (partial < 65%)
      makeLog({
        id: 'aborted',
        finishedAt: nowMs - 3 * 86400_000,
        durationSec: 12 * 60,
        totalSets: 2,
        plannedSets: 14,
        isPartial: true,
        entries: [makeLog({ id: 'tmp' }).entries[0]],
      }),
      // Legacy extreme outlier without timing metadata (3x baseline)
      makeLog({
        id: 'legacy_outlier',
        finishedAt: nowMs - 4 * 86400_000,
        durationSec: Math.round(baseMin * 2.8 * 60),
      }),
      // Stale log from 240 days ago with wildly different pace
      makeLog({
        id: 'stale_old',
        finishedAt: nowMs - 240 * 86400_000,
        durationSec: Math.round(baseMin * 1.5 * 60),
        timing: { baselineStrengthMinutes: baseMin, activeStrengthSec: Math.round(baseMin * 1.5 * 60) },
      }),
      // Standalone cardio
      makeLog({
        id: 'cardio_only',
        templateId: 'cardio_standalone',
        finishedAt: nowMs - 1 * 86400_000,
        durationSec: 30 * 60,
        totalSets: 0,
        entries: [],
      }),
    ];

    const cal = calibratePersonalPace({
      logs: noisyLogs,
      templates: SEED_TEMPLATES,
      exercisesMap,
      targetTemplateId: torsoA.id,
      nowMs,
    });
    expect(cal.sampleCount).toBe(4);
    expect(cal.excludedOutlierCount).toBeGreaterThanOrEqual(3);
    expect(cal.paceFactor).toBeCloseTo(1.0, 2);
  });

  it('scales only strength duration by paceFactor and keeps exact cardio minutes unchanged', () => {
    const withCardio: WorkoutTemplate = {
      ...torsoA,
      cardioBlocks: [{ id: 'c1', machineId: 'treadmill', mode: 'steady', targetMinutes: 20, effort: 'moderate' }],
    };
    const withoutCardio: WorkoutTemplate = { ...torsoA, cardioBlocks: [] };
    const cal = {
      paceFactor: 1.25,
      spreadRatio: 0.08,
      sampleCount: 8,
      sameTemplateCount: 4,
      excludedOutlierCount: 0,
      confidence: 'personalized' as const,
    };
    const estNoCardio = estimatePersonalWorkoutDuration({
      template: withoutCardio,
      exercisesMap,
      logs: [],
      calibrationOverride: cal,
    });
    const estWithCardio = estimatePersonalWorkoutDuration({
      template: withCardio,
      exercisesMap,
      logs: [],
      calibrationOverride: cal,
    });
    expect(estWithCardio.cardioMinutes).toBe(20);
    expect(estWithCardio.estimatedMinutes - estNoCardio.estimatedMinutes).toBe(20);
  });
});

describe('Timing Extraction (Interruptions & Forgotten Finish)', () => {
  it('detects mid-workout idle gaps and forgotten finish without inflating active strength duration', () => {
    const start = 1_700_000_000_000;
    const active: ActiveWorkout = {
      id: 'current',
      templateId: torsoA.id,
      templateTitle: torsoA.code,
      startedAt: start,
      lowSleepMode: false,
      sessionMode: 'normal',
      currentExerciseIndex: 0,
      restTimer: null,
      exercises: [
        {
          slotId: torsoA.slots[0].slotId,
          planSlotId: torsoA.slots[0].slotId,
          exerciseId: torsoA.slots[0].primaryExerciseId,
          targetSets: 3,
          minReps: 6,
          maxReps: 10,
          restSeconds: 150,
          warmupEnabled: true,
          sets: [
            { id: 's1', weightKg: 80, reps: 8, completed: true, completedAt: start + 6 * 60_000, setType: 'normal' },
            { id: 's2', weightKg: 80, reps: 8, completed: true, completedAt: start + 9 * 60_000, setType: 'normal' },
            // 20-minute phone call interruption between set 2 and set 3!
            { id: 's3', weightKg: 80, reps: 8, completed: true, completedAt: start + 29 * 60_000, setType: 'normal' },
          ],
        },
      ],
    };
    // Forgot to press finish for another 15 minutes
    const finishedAt = start + 44 * 60_000;
    const timing = extractWorkoutTimingSummary({ active, finishedAt, exercisesMap });
    expect(timing).toBeDefined();
    expect(timing!.pauseGapSec).toBeGreaterThan(20 * 60);
    expect(timing!.activeStrengthSec).toBeLessThan(20 * 60);
    expect(timing!.medianSetIntervalSec).toBe(180);
    expect(timing!.countedSetIntervals).toBe(1);
  });
});

describe('Session Time Budget Solver & Non-Destructive Plan Handling', () => {
  it('shortens a long session to fit 30 min while protecting pinned priorities & sensible rests and never mutating the template', () => {
    const snapshot = JSON.stringify(torsoA);
    const pinnedSlot = torsoA.slots[0].slotId;
    const plan = planSessionWithTimeBudget({
      template: torsoA,
      budget: {
        targetMinutes: 30,
        prioritySlotIds: [pinnedSlot],
        allowSupersets: true,
      },
      baseSessionMode: 'normal',
      exercisesMap,
      logs: [],
      lang: 'de',
    });

    // Regular template is completely untouched
    expect(JSON.stringify(torsoA)).toBe(snapshot);
    expect(plan.fitsBudget).toBe(true);
    expect(plan.estimate.estimatedMinutes).toBeLessThanOrEqual(30);
    // Pinned priority exercise is preserved
    const keptPinned = plan.slots.find((s) => s.slot.slotId === pinnedSlot);
    expect(keptPinned).toBeDefined();
    expect(keptPinned!.targetSets).toBeGreaterThanOrEqual(2);
    // Sensible rests preserved (compounds >= 90s, isolations >= 60s in normal mode)
    for (const s of plan.slots) {
      expect(s.restSeconds).toBeGreaterThanOrEqual(60);
    }
    expect(plan.summaryChanges.length).toBeGreaterThan(0);
  });

  it('handles impossible constraints honestly with explanation and actionable alternatives (e.g. 25 min cardio in 20 min budget)', () => {
    const withLongCardio: WorkoutTemplate = {
      ...torsoA,
      cardioBlocks: [{ id: 'c1', machineId: 'stairmaster', mode: 'steady', targetMinutes: 25, effort: 'moderate' }],
    };
    const plan = planSessionWithTimeBudget({
      template: withLongCardio,
      budget: {
        targetMinutes: 20,
        keepCardio: true,
        prioritySlotIds: [withLongCardio.slots[0].slotId, withLongCardio.slots[1].slotId],
      },
      baseSessionMode: 'normal',
      exercisesMap,
      logs: [],
      lang: 'de',
    });

    expect(plan.fitsBudget).toBe(false);
    expect(plan.shortfallMinutes).toBeGreaterThan(0);
    expect(plan.conflictReason).toBeTruthy();
    expect(plan.suggestions.some((s) => s.id === 'omit_cardio')).toBe(true);
    expect(plan.suggestions.some((s) => s.id === 'raise_budget')).toBe(true);

    // Skipping cardio for today resolves the conflict without altering the template
    const withoutCardioToday = planSessionWithTimeBudget({
      template: withLongCardio,
      budget: {
        targetMinutes: 25,
        keepCardio: false,
        prioritySlotIds: [withLongCardio.slots[0].slotId],
      },
      baseSessionMode: 'normal',
      exercisesMap,
      logs: [],
      lang: 'de',
    });
    expect(withoutCardioToday.cardioOmitted).toBe(true);
    expect(withoutCardioToday.cardioBlocks).toHaveLength(0);
    expect(withLongCardio.cardioBlocks).toHaveLength(1); // untouched!
  });

  it('never pairs same-muscle or dual-axial exercises as supersets', () => {
    expect(canPairAsSuperset('barbell_back_squat', 'barbell_rdl', exercisesMap)).toBe(false);
    expect(canPairAsSuperset('incline_chest_press', 'horizontal_chest_press', exercisesMap)).toBe(false);
    expect(canPairAsSuperset('incline_chest_press', 'cable_triceps_pushdown_rope', exercisesMap)).toBe(false);
    expect(canPairAsSuperset('preacher_curl', 'cable_triceps_pushdown_rope', exercisesMap)).toBe(true);
  });

  it('works cleanly on short sessions without unnecessary cuts', () => {
    const shortTpl: WorkoutTemplate = {
      ...torsoA,
      slots: torsoA.slots.slice(0, 2).map((s) => ({ ...s, targetSets: 2 })),
      cardioBlocks: [],
    };
    const plan = planSessionWithTimeBudget({
      template: shortTpl,
      budget: { targetMinutes: 45 },
      baseSessionMode: 'normal',
      exercisesMap,
      logs: [],
    });
    expect(plan.fitsBudget).toBe(true);
    expect(plan.omittedSlots).toHaveLength(0);
    expect(plan.slots.every((s) => s.setsTrimmed === 0)).toBe(true);
  });
});

describe('In-Workout Remaining Time, Swaps & Completed-Set Immutability', () => {
  const baseCal = {
    paceFactor: 1.0,
    spreadRatio: 0.08,
    sampleCount: 0,
    sameTemplateCount: 0,
    excludedOutlierCount: 0,
    confidence: 'baseline' as const,
  };

  function makeActiveSession(): ActiveWorkout {
    const start = Date.now() - 15 * 60_000;
    return {
      id: 'current',
      templateId: torsoA.id,
      templateTitle: torsoA.code,
      startedAt: start,
      lowSleepMode: false,
      sessionMode: 'normal',
      timeBudget: { targetMinutes: 30, initialEstimatedMinutes: 30, includeCardio: true },
      currentExerciseIndex: 0,
      restTimer: null,
      exercises: torsoA.slots.map((slot, idx) => ({
        slotId: slot.slotId,
        planSlotId: slot.slotId,
        exerciseId: slot.primaryExerciseId,
        targetSets: slot.targetSets,
        plannedWorkSets: slot.targetSets,
        nominalTargetSets: slot.targetSets,
        minReps: slot.minReps,
        maxReps: slot.maxReps,
        restSeconds: slot.restSeconds,
        warmupEnabled: slot.warmupEnabled,
        checkedWarmups:
          idx === 0
            ? { 0: { weightKg: 40, reps: 8, setType: 'warmup', rir: null, feedback: 'optimal' } }
            : undefined,
        sets: Array.from({ length: slot.targetSets }, (_, sIdx) => ({
          id: `${slot.slotId}_s${sIdx}`,
          weightKg: 60,
          reps: 10,
          completed: idx === 0 && sIdx < 2,
          completedAt: idx === 0 && sIdx < 2 ? start + (sIdx + 1) * 3 * 60_000 : undefined,
          setType: 'normal' as const,
          rir: null,
          feedback: 'optimal' as const,
        })),
      })),
      cardioEntries: [
        {
          id: 'ac_1',
          machineId: 'treadmill',
          mode: 'steady',
          durationMinutes: 10,
          effort: 'moderate',
          completed: false,
        },
      ],
    };
  }

  it('never alters, deletes, or rewrites completed sets or checked warmups when applying in-workout adjustments', () => {
    const active = makeActiveSession();
    const completedSnapshot = active.exercises.map((ex) => ({
      slotId: ex.slotId,
      checkedWarmups: ex.checkedWarmups,
      completedSets: ex.sets.filter((s) => s.completed),
    }));

    const preview = buildInWorkoutAdjustmentPreview({
      active,
      targetRemainingMinutes: 15,
      exercisesMap,
      calibration: baseCal,
      lang: 'de',
    });
    expect(preview.savedMinutes).toBeGreaterThan(0);

    const updated = applyInWorkoutAdjustment(active, preview);

    // Every single exercise that had completed sets or checked warmups is preserved with identical completed sets
    for (const snap of completedSnapshot) {
      if (snap.completedSets.length > 0 || snap.checkedWarmups) {
        const after = updated.exercises.find((e) => e.slotId === snap.slotId);
        expect(after).toBeDefined();
        expect(after!.sets.filter((s) => s.completed)).toEqual(snap.completedSets);
        expect(after!.checkedWarmups).toEqual(snap.checkedWarmups);
      }
    }

    const remAfter = estimateActiveRemainingDuration({
      active: updated,
      exercisesMap,
      calibration: baseCal,
    });
    expect(remAfter.remainingMinutes).toBeLessThan(preview.currentRemaining.remainingMinutes);
  });

  it('recalculates remaining time cleanly after spontaneous mid-workout exercise swap', () => {
    const active = makeActiveSession();
    const before = estimateActiveRemainingDuration({
      active,
      exercisesMap,
      calibration: baseCal,
    });
    // Swap remaining set of exercise 0 to a unilateral dumbbell exercise
    const replacementId = 'one_arm_db_row';
    const replacementEx = exercisesMap.get(replacementId)!;
    const replacementSets: ActiveSet[] = [
      { id: 'swap_s1', weightKg: 24, reps: 10, completed: false, setType: 'normal', rir: null, feedback: 'optimal' },
    ];
    const swapped = swapRemaining(active, 0, replacementId, replacementSets, undefined, replacementEx);
    const after = estimateActiveRemainingDuration({
      active: swapped,
      exercisesMap,
      calibration: baseCal,
    });
    expect(after.remainingWorkSets).toBe(before.remainingWorkSets);
    expect(after.remainingMinutes).toBeGreaterThanOrEqual(before.remainingMinutes);
  });
});

describe('Workout Start/Finish, Progression Integrity & Backup v2 Compatibility', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await db.exercises.bulkPut(SEED_EXERCISES);
    await db.templates.bulkPut(SEED_TEMPLATES);
    await db.profiles.put({
      id: 'p1',
      name: 'Test',
      activePlanId: 'plan1',
      createdAt: Date.now() - 100_000,
      onboardingCompletedAt: Date.now() - 90_000,
      workoutsSinceBackup: 0,
      excludedExerciseIds: [],
      excludedMovements: [],
    });
    await db.plans.put({
      id: 'plan1',
      profileId: 'p1',
      name: 'Standard',
      status: 'active',
      revision: 1,
      splitRule: 'torso_limbs_standard',
      units: SEED_TEMPLATES,
      cyclePositionIds: SEED_TEMPLATES.map((t) => t.id),
      scheduleState: {
        nextTemplateId: torsoA.id,
        templateQueue: SEED_TEMPLATES.map((t) => t.id),
      },
      createdAt: Date.now() - 100_000,
      updatedAt: Date.now() - 100_000,
    });
    const settings: AppSettings = {
      id: 'app',
      activeProfileId: 'p1',
      nextTemplateId: torsoA.id,
      templateQueue: SEED_TEMPLATES.map((t) => t.id),
      soundEnabled: true,
      workoutsSinceBackup: 0,
      installHintDismissed: true,
    };
    await db.settings.put(settings);
  });

  it('counts valid completed full sets on primary compounds for progression while guarding trimmed slots', async () => {
    const primarySlot = torsoA.slots[0];
    const isoSlot = torsoA.slots[torsoA.slots.length - 1];
    const budgetPlan = planSessionWithTimeBudget({
      template: torsoA,
      budget: {
        targetMinutes: 35,
        prioritySlotIds: [primarySlot.slotId],
      },
      baseSessionMode: 'normal',
      exercisesMap,
      logs: [],
    });

    const active = await startWorkoutFromTemplate({
      template: torsoA,
      sessionMode: 'normal',
      budgetPlan,
      exercisesMap,
      logs: [],
      userBodyweightKg: 80,
    });
    expect(active.timeBudget?.targetMinutes).toBe(35);

    // Complete all sets at top of rep range for kept exercises
    const start = Date.now() - 32 * 60_000;
    active.startedAt = start;
    let tick = start + 5 * 60_000;
    for (const ex of active.exercises) {
      for (const set of ex.sets) {
        set.weightKg = 60;
        set.reps = ex.maxReps;
        set.completed = true;
        set.completedAt = tick;
        tick += 150_000;
      }
    }

    const settings = (await db.settings.get('app'))!;
    const { log } = await finishActiveWorkout({
      active,
      exercisesMap,
      previousLogs: [],
      templates: SEED_TEMPLATES,
      settings,
      userBodyweightKg: 80,
    });

    expect(log.timing?.budgetMinutes).toBe(35);
    expect(log.timing?.baselineStrengthMinutes).toBeGreaterThan(0);

    // Primary compound kept all nominal sets & sensible rest -> progression increases weight!
    const primaryEx = exercisesMap.get(primarySlot.primaryExerciseId)!;
    const primaryProg = evaluateExerciseProgression({
      exercise: primaryEx,
      logs: [log],
      slot: primarySlot,
      profileId: 'p1',
      planId: 'plan1',
      templateId: torsoA.id,
      sessionMode: 'normal',
      userBodyweightKg: 80,
    });
    expect(primaryProg.progression.status).toBe('increase_weight');

    // If an isolation was trimmed below nominal sets, progression must NOT prematurely bump load
    const isoLogEntry = log.entries.find((e) => e.slotId === isoSlot.slotId);
    if (isoLogEntry && isoLogEntry.sets.length < isoSlot.targetSets) {
      const isoEx = exercisesMap.get(isoSlot.primaryExerciseId)!;
      const isoProg = evaluateExerciseProgression({
        exercise: isoEx,
        logs: [log],
        slot: isoSlot,
        profileId: 'p1',
        planId: 'plan1',
        templateId: torsoA.id,
        sessionMode: 'normal',
        userBodyweightKg: 80,
      });
      expect(isoProg.progression.status).not.toBe('increase_weight');
    }

    // Round-trip Backup v2 preserves timing summary cleanly and loads older logs without timing
    const legacyLog = makeLog({ id: 'legacy_no_timing', timing: undefined });
    await db.workoutLogs.put(legacyLog);
    const payload = await buildBackupV2Payload();
    expect(payload.workoutLogs.find((l) => l.id === log.id)?.timing?.budgetMinutes).toBe(35);
    expect(payload.workoutLogs.find((l) => l.id === 'legacy_no_timing')?.timing).toBeUndefined();

    await importFullBackup(JSON.stringify(payload), { allowOverwriteActiveWorkout: true });
    const restoredLog = await db.workoutLogs.get(log.id);
    const restoredLegacy = await db.workoutLogs.get('legacy_no_timing');
    expect(restoredLog?.timing?.budgetMinutes).toBe(35);
    expect(restoredLegacy?.timing).toBeUndefined();

    // Ensure unused limbsA reference check doesn't lint fail & works across splits
    const limbsEst = estimatePersonalWorkoutDuration({
      template: limbsA,
      exercisesMap,
      logs: [log, legacyLog],
      templates: SEED_TEMPLATES,
    });
    expect(limbsEst.estimatedMinutes).toBeGreaterThan(20);
    expect(typeof exportFullBackup).toBe('function');
  });
});
