import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedDatabase } from '../../db/database';
import { buildBackupV2Payload, importFullBackup } from '../../db/backup';
import { mirrorTemplateToActivePlan, updateActivePlanProgressionDefaults } from '../../db/planSync';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import { dashboardData, localDay } from '../../components/progress/dashboardData';
import { progressionCopy } from '../../components/workout/progressionCopy';
import { getHistoryForExercise } from '../exerciseHistory';
import { evaluateCoachInsight, resetCoachInsightCooldown } from '../insights';
import {
  applyFollowSetAdjustment,
  calculateRirAdjustedE1Rm,
  computeProgressionTarget,
  deriveTargetPercent1Rm,
  evaluateExercisePlateau,
  evaluateExerciseProgression,
  isStrategyEligible,
  resolveProgressionConfig,
} from '../progression';
import { computeWeeklySchedule } from '../schedule';
import { getTodayTargetsInReach } from '../standards';
import { toCanonicalWeight, toDisplayWeight } from '../weightUnits';
import {
  finishActiveWorkout,
  startWorkoutFromTemplate,
  swapRemaining,
} from '../workoutActions';
import type {
  Exercise,
  LoggedExerciseEntry,
  LoggedSet,
  WorkoutLog,
} from '../../types/training';

const exercisesMap = new Map<string, Exercise>(SEED_EXERCISES.map((e) => [e.id, e]));
const bench = exercisesMap.get('incline_chest_press')!;
const assistedPullup = SEED_EXERCISES.find((e) => e.weightUnit === 'assisted')!;
const plank = SEED_EXERCISES.find((e) => e.isTimeBased)!;
const legRaise = exercisesMap.get('hanging_leg_raise') ?? {
  ...bench,
  id: 'hanging_leg_raise',
  name: 'Beinheben',
  weightUnit: 'bodyweight_plus' as const,
  stepKg: 2.5,
  defaultStartKg: 0,
};

function makeEntry(
  sets: LoggedSet[],
  patch: Partial<LoggedExerciseEntry> = {},
): LoggedExerciseEntry {
  return {
    exerciseId: bench.id,
    exerciseName: bench.name,
    primaryMuscle: bench.primaryMuscle,
    variantId: 'default',
    weightUnit: 'total',
    isTimeBased: false,
    slotId: 'slot_1',
    minReps: 8,
    maxReps: 12,
    plannedWorkSets: 3,
    sets,
    bestE1Rm: 0,
    isPr: false,
    ...patch,
  };
}

describe('progression strategies: math, determinism and edge cases', () => {
  it('derives NSCA / Helms-Zourdos consistent %1RM values and caps high-rep e1RM', () => {
    // 5 reps @ 2 RIR -> 7 eff reps -> ~81% (Helms/Zourdos table: 80%)
    expect(deriveTargetPercent1Rm(5, 2)).toBe(81);
    // 8 reps @ 2 RIR -> 10 eff reps -> 75% (NSCA 10RM: 75%)
    expect(deriveTargetPercent1Rm(8, 2)).toBe(75);
    // 10 reps @ 2 RIR -> 12 eff reps -> 71.5% (NSCA 12RM: ~70%)
    expect(deriveTargetPercent1Rm(10, 2)).toBe(71.5);
    // 1 rep @ 0 RIR -> clamped at 95% ceiling for safe training prescription
    expect(deriveTargetPercent1Rm(1, 0)).toBe(95);

    // RIR-adjusted e1RM equals Epley at reps + rir, capped for %1RM validity
    expect(calculateRirAdjustedE1Rm(75, 8, 2, { maxRepsCap: 12 })).toBe(100);
    expect(calculateRirAdjustedE1Rm(60, 15, 3, { maxRepsCap: 12 })).toBe(
      calculateRirAdjustedE1Rm(60, 12, 0, { maxRepsCap: 12 }),
    );
  });

  it('preserves Double Progression as legacy default when no config is provided', () => {
    const res = computeProgressionTarget({
      historyNewestFirst: [
        makeEntry([
          { weightKg: 60, reps: 12 },
          { weightKg: 60, reps: 10 },
          { weightKg: 60, reps: 9 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(res.strategy).toBe('double');
    expect(res.status).toBe('increase_weight');
    expect(res.direction).toBe('up');
    expect(res.suggestedWeightKg).toBe(62.5);
    expect(res.suggestedReps).toBe(8);
  });

  it('linear_load increases when all sets hit minReps, holds on a narrow miss, and deloads on severe or repeated misses', () => {
    const base = {
      progression: { strategy: 'linear_load' as const },
      targetSets: 3,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      weightUnit: 'total' as const,
    };

    const hit = computeProgressionTarget({
      ...base,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
        ]),
      ],
    });
    expect(hit).toMatchObject({
      strategy: 'linear_load',
      status: 'increase_weight',
      direction: 'up',
      reason: 'linear_hit',
      suggestedWeightKg: 82.5,
      suggestedReps: 5,
    });

    const narrowMiss = computeProgressionTarget({
      ...base,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 4 },
        ]),
      ],
    });
    expect(narrowMiss).toMatchObject({
      status: 'consolidate',
      direction: 'hold',
      reason: 'linear_miss',
      suggestedWeightKg: 80,
      suggestedReps: 5,
    });

    // Two consecutive misses at the same load trigger a controlled deload
    const repeatedMiss = computeProgressionTarget({
      ...base,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 4 },
        ]),
        makeEntry([
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 4 },
          { weightKg: 80, reps: 4 },
        ]),
      ],
    });
    expect(repeatedMiss).toMatchObject({
      status: 'decrease_weight',
      direction: 'down',
      reason: 'linear_deload',
      suggestedWeightKg: 72.5, // ~10% deload rounded to 2.5 kg step
      suggestedReps: 5,
    });

    // Assisted linear load reduces counterweight on hit and increases counterweight on deload
    const assistedHit = computeProgressionTarget({
      ...base,
      weightUnit: 'assisted',
      stepKg: 5,
      userBodyweightKg: 80,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 25, reps: 5 },
          { weightKg: 25, reps: 5 },
          { weightKg: 25, reps: 5 },
        ]),
      ],
    });
    expect(assistedHit).toMatchObject({
      status: 'increase_weight',
      suggestedWeightKg: 20,
    });

    const assistedDeload = computeProgressionTarget({
      ...base,
      weightUnit: 'assisted',
      stepKg: 5,
      userBodyweightKg: 80,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 25, reps: 3 },
          { weightKg: 25, reps: 3 },
          { weightKg: 25, reps: 2 },
        ]),
      ],
    });
    expect(assistedDeload).toMatchObject({
      status: 'decrease_weight',
      reason: 'linear_deload',
      suggestedWeightKg: 30,
    });
  });

  it('linear_reps builds every work set to maxReps before loading, and keeps pure bodyweight on reps', () => {
    const base = {
      progression: { strategy: 'linear_reps' as const },
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total' as const,
    };

    // Unlike Double Progression (12/10/9 -> +2.5 kg), linear_reps keeps building the weaker sets
    const partialMax = computeProgressionTarget({
      ...base,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 40, reps: 12 },
          { weightKg: 40, reps: 10 },
          { weightKg: 40, reps: 9 },
        ]),
      ],
    });
    expect(partialMax).toMatchObject({
      strategy: 'linear_reps',
      status: 'build_reps',
      reason: 'rep_build_all',
      suggestedWeightKg: 40,
      suggestedReps: 10,
    });

    // Once all sets reach maxReps, load increases
    const allMax = computeProgressionTarget({
      ...base,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 40, reps: 12 },
          { weightKg: 40, reps: 12 },
          { weightKg: 40, reps: 12 },
        ]),
      ],
    });
    expect(allMax).toMatchObject({
      status: 'increase_weight',
      suggestedWeightKg: 42.5,
      suggestedReps: 8,
    });

    // Pure unweighted bodyweight continues building reps instead of forcing +2.5 kg
    const bwOnly = computeProgressionTarget({
      ...base,
      weightUnit: 'bodyweight_plus',
      defaultStartKg: 0,
      historyNewestFirst: [
        makeEntry([
          { weightKg: 0, reps: 12 },
          { weightKg: 0, reps: 12 },
          { weightKg: 0, reps: 12 },
        ]),
      ],
    });
    expect(bwOnly).toMatchObject({
      status: 'build_reps',
      suggestedWeightKg: 0,
      suggestedReps: 13,
    });
  });

  it('percent_1rm calculates defined and estimated loads, respects lbs/bar bounds, flags uncertainty, and falls back for unsupported lifts', () => {
    // Defined 1RM works cleanly even on cold start
    const coldDefined = computeProgressionTarget({
      progression: {
        strategy: 'percent_1rm',
        reference1RmKg: 100,
        targetPercent1Rm: 80,
      },
      historyNewestFirst: [],
      targetSets: 4,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      baseKg: 20,
      weightUnit: 'total',
    });
    expect(coldDefined).toMatchObject({
      strategy: 'percent_1rm',
      reason: 'percent_target',
      suggestedWeightKg: 80,
      suggestedReps: 5,
      reference1RmKg: 100,
      reference1RmSource: 'defined',
      reference1RmUncertain: false,
    });

    // Imperial rounding aligns to real plate steps
    const lbs1Rm = toCanonicalWeight(225, 'lbs');
    const imperialTarget = computeProgressionTarget({
      progression: {
        strategy: 'percent_1rm',
        reference1RmKg: lbs1Rm,
        targetPercent1Rm: 80,
      },
      historyNewestFirst: [],
      targetSets: 3,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      baseKg: toCanonicalWeight(45, 'lbs'),
      displayUnit: 'lbs',
      weightUnit: 'total',
    });
    expect(toDisplayWeight(imperialTarget.suggestedWeightKg, 'lbs')).toBeCloseTo(180);

    // Estimated 1RM from high reps (>12) marks estimate uncertain and caps jumps <= 15%
    const highRepEst = computeProgressionTarget({
      progression: { strategy: 'percent_1rm', targetPercent1Rm: 85 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 50, reps: 15 },
          { weightKg: 50, reps: 15 },
          { weightKg: 50, reps: 15 },
        ]),
      ],
      targetSets: 3,
      minReps: 5,
      maxReps: 6,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(highRepEst.reference1RmSource).toBe('estimated');
    expect(highRepEst.reference1RmUncertain).toBe(true);
    expect(highRepEst.suggestedWeightKg).toBeLessThanOrEqual(57.5);

    // Previous session clearly missed minReps at limit -> conservative drop (-1 step)
    const overreachedDrop = computeProgressionTarget({
      progression: {
        strategy: 'percent_1rm',
        reference1RmKg: 100,
        targetPercent1Rm: 85,
      },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 4, feedback: 'limit', rir: 0 },
          { weightKg: 80, reps: 4, feedback: 'limit', rir: 0 },
          { weightKg: 80, reps: 3, feedback: 'limit', rir: 0 },
        ]),
      ],
      targetSets: 3,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(overreachedDrop).toMatchObject({
      status: 'decrease_weight',
      direction: 'down',
      reason: 'percent_overreach',
      suggestedWeightKg: 77.5,
    });

    // Previous session hit limit at minReps -> caps %1RM at last regular load instead of jumping to 85 kg
    const overreachedCap = computeProgressionTarget({
      progression: {
        strategy: 'percent_1rm',
        reference1RmKg: 100,
        targetPercent1Rm: 85,
      },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 5, feedback: 'limit', rir: 0 },
          { weightKg: 80, reps: 5, feedback: 'limit', rir: 0 },
          { weightKg: 80, reps: 5, feedback: 'limit', rir: 0 },
        ]),
      ],
      targetSets: 3,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(overreachedCap).toMatchObject({
      status: 'consolidate',
      direction: 'hold',
      reason: 'percent_overreach',
      suggestedWeightKg: 80,
    });

    // Defined 1RM felt very easy -> keeps defined target stable and hints bump
    const readyToBump = computeProgressionTarget({
      progression: {
        strategy: 'percent_1rm',
        reference1RmKg: 100,
        targetPercent1Rm: 75,
        targetRir: 2,
      },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 75, reps: 8, rir: 4 },
          { weightKg: 75, reps: 8, rir: 4 },
          { weightKg: 75, reps: 8, rir: 4 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 8,
      stepKg: 2.5,
      weightUnit: 'total',
    });
    expect(readyToBump).toMatchObject({
      suggestedWeightKg: 75,
      reason: 'percent_ready_bump',
    });

    // Unsuitable exercise types fall back deterministically to Double Progression
    expect(isStrategyEligible('percent_1rm', assistedPullup)).toBe(false);
    expect(isStrategyEligible('percent_1rm', legRaise)).toBe(false);
    expect(isStrategyEligible('percent_1rm', plank)).toBe(false);
    expect(isStrategyEligible('linear_load', plank)).toBe(false);

    const assistedFallback = computeProgressionTarget({
      progression: { strategy: 'percent_1rm', targetPercent1Rm: 80 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 30, reps: 9 },
          { weightKg: 30, reps: 9 },
          { weightKg: 30, reps: 8 },
        ]),
      ],
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 5,
      weightUnit: 'assisted',
      userBodyweightKg: 80,
    });
    expect(assistedFallback).toMatchObject({
      strategy: 'double',
      requestedStrategy: 'percent_1rm',
      reason: 'strategy_fallback',
      suggestedWeightKg: 30,
    });

    const timedFallback = computeProgressionTarget({
      progression: { strategy: 'linear_load' },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 0, reps: 45 },
          { weightKg: 0, reps: 45 },
          { weightKg: 0, reps: 45 },
        ]),
      ],
      targetSets: 3,
      minReps: 30,
      maxReps: 60,
      stepKg: 0,
      weightUnit: 'bodyweight_plus',
      isTimeBased: true,
    });
    expect(timedFallback).toMatchObject({
      strategy: 'double',
      requestedStrategy: 'linear_load',
      reason: 'strategy_fallback',
      suggestedWeightKg: 0,
      suggestedReps: 50,
    });
  });

  it('uses optional numeric RIR when present without blocking when missing, and handles targetRir = 0 with failure sets', () => {
    const base = {
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total' as const,
    };

    // Missing RIR never blocks progression
    const noRir = computeProgressionTarget({
      ...base,
      progression: { strategy: 'double', targetRir: 2 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 60, reps: 12, rir: null },
          { weightKg: 60, reps: 10, rir: null },
          { weightKg: 60, reps: 9, rir: null },
        ]),
      ],
    });
    expect(noRir).toMatchObject({ status: 'increase_weight', suggestedWeightKg: 62.5 });

    // Harder than target RIR holds weight instead of increasing
    const tooHard = computeProgressionTarget({
      ...base,
      progression: { strategy: 'double', targetRir: 2 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 60, reps: 12, rir: 1 },
          { weightKg: 60, reps: 10, rir: 2 },
          { weightKg: 60, reps: 9, rir: 2 },
        ]),
      ],
    });
    expect(tooHard).toMatchObject({
      status: 'consolidate',
      reason: 'rir_hard',
      suggestedWeightKg: 60,
    });

    // Clearly above target RIR (RIR 4 vs target 2) unlocks early load step when <= 15%
    const tooEasy = computeProgressionTarget({
      ...base,
      progression: { strategy: 'double', targetRir: 2 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 60, reps: 9, rir: 4 },
          { weightKg: 60, reps: 9, rir: 4 },
          { weightKg: 60, reps: 8, rir: null },
        ]),
      ],
    });
    expect(tooEasy).toMatchObject({
      status: 'increase_weight',
      reason: 'rir_easy',
      suggestedWeightKg: 62.5,
    });

    // Sparse RIR (only 1 of 4 sets logged RIR 4) does NOT trigger premature increase
    const sparseRir = computeProgressionTarget({
      ...base,
      targetSets: 4,
      progression: { strategy: 'double', targetRir: 2 },
      historyNewestFirst: [
        makeEntry(
          [
            { weightKg: 60, reps: 9, rir: 4 },
            { weightKg: 60, reps: 9, rir: null },
            { weightKg: 60, reps: 8, rir: null },
            { weightKg: 60, reps: 8, rir: null },
          ],
          { plannedWorkSets: 4 },
        ),
      ],
    });
    expect(sparseRir.status).toBe('build_reps');

    // Planned targetRir = 0 allows failure sets to progress when rep target is achieved
    const plannedFailure = computeProgressionTarget({
      ...base,
      progression: { strategy: 'double', targetRir: 0 },
      historyNewestFirst: [
        makeEntry([
          { weightKg: 60, reps: 12, setType: 'failure', rir: 0 },
          { weightKg: 60, reps: 10, setType: 'normal', rir: 0 },
          { weightKg: 60, reps: 9, setType: 'normal', rir: 0 },
        ]),
      ],
    });
    expect(plannedFailure).toMatchObject({
      status: 'increase_weight',
      suggestedWeightKg: 62.5,
    });
  });

  it('ignores trailing drop sets and warmups in progression analysis, and guards extreme steps & today sessionMode', () => {
    // 3 regular working sets + 1 trailing drop set should NOT trigger "mixed"
    const withDrop = computeProgressionTarget({
      targetSets: 3,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
      historyNewestFirst: [
        makeEntry([
          { weightKg: 30, reps: 8, setType: 'warmup' },
          { weightKg: 60, reps: 12, setType: 'normal' },
          { weightKg: 60, reps: 10, setType: 'normal' },
          { weightKg: 60, reps: 9, setType: 'normal' },
          { weightKg: 40, reps: 10, setType: 'drop' },
        ]),
      ],
    });
    expect(withDrop).toMatchObject({
      status: 'increase_weight',
      suggestedWeightKg: 62.5,
    });

    // Drop-sets-only stays conservatively in mixed hold
    const dropOnly = computeProgressionTarget({
      targetSets: 2,
      minReps: 8,
      maxReps: 12,
      stepKg: 2.5,
      weightUnit: 'total',
      historyNewestFirst: [
        makeEntry(
          [
            { weightKg: 40, reps: 12, setType: 'drop' },
            { weightKg: 40, reps: 12, setType: 'drop' },
          ],
          { plannedWorkSets: 2 },
        ),
      ],
    });
    expect(dropOnly).toMatchObject({ status: 'consolidate', reason: 'mixed' });

    // Extreme weight step (>15% on 10->12 kg dumbbell) triggers jump guard in linear_load too
    const extremeStep = computeProgressionTarget({
      progression: { strategy: 'linear_load' },
      targetSets: 3,
      minReps: 8,
      maxReps: 8,
      stepKg: 2,
      weightUnit: 'per_hand',
      historyNewestFirst: [
        makeEntry([
          { weightKg: 10, reps: 8 },
          { weightKg: 10, reps: 8 },
          { weightKg: 10, reps: 8 },
        ]),
      ],
    });
    expect(extremeStep).toMatchObject({
      status: 'micro_reps',
      suggestedWeightKg: 10,
      suggestedReps: 9,
    });

    // Today's low_sleep / express mode holds regular load instead of forcing a weight jump
    for (const sessionMode of ['low_sleep', 'express'] as const) {
      const reducedToday = computeProgressionTarget({
        progression: { strategy: 'linear_load' },
        sessionMode,
        targetSets: 3,
        minReps: 5,
        maxReps: 5,
        stepKg: 2.5,
        weightUnit: 'total',
        historyNewestFirst: [
          makeEntry([
            { weightKg: 80, reps: 5 },
            { weightKg: 80, reps: 5 },
            { weightKg: 80, reps: 5 },
          ]),
        ],
      });
      expect(reducedToday).toMatchObject({
        status: 'consolidate',
        direction: 'hold',
        reason: 'reduced_today',
        suggestedWeightKg: 80,
      });
      const copy = progressionCopy('slot', undefined, reducedToday, false);
      expect(copy.reason).toBe('Heute reduziert');
    }

    // Comeback mode eases load even for %1RM
    const comeback1Rm = computeProgressionTarget({
      progression: { strategy: 'percent_1rm', reference1RmKg: 100, targetPercent1Rm: 80 },
      comebackMode: true,
      targetSets: 3,
      minReps: 5,
      maxReps: 5,
      stepKg: 2.5,
      weightUnit: 'total',
      historyNewestFirst: [
        makeEntry([
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
          { weightKg: 80, reps: 5 },
        ]),
      ],
    });
    expect(comeback1Rm).toMatchObject({
      direction: 'down',
      reason: 'comeback',
      suggestedWeightKg: 72.5,
    });
  });

  it('agrees across plateau surfaces for RIR improvement and fixed 1RM sessions', () => {
    resetCoachInsightCooldown();
    const now = Date.now();
    const tpl = SEED_TEMPLATES[0];
    const mkLog = (daysAgo: number, rir: number, fixedReference1Rm?: boolean): WorkoutLog => ({
      id: `l_${daysAgo}_${rir}_${fixedReference1Rm ? 'f' : 'n'}`,
      templateId: tpl.id,
      templateTitle: tpl.title,
      startedAt: now - daysAgo * 86400000 - 1000,
      finishedAt: now - daysAgo * 86400000,
      durationSec: 1000,
      lowSleepMode: false,
      totalSets: 3,
      totalVolumeKg: 1800,
      entries: [
        makeEntry(
          [
            { weightKg: 60, reps: 10, rir },
            { weightKg: 60, reps: 10, rir },
            { weightKg: 60, reps: 10, rir },
          ],
          {
            slotId: tpl.slots[0].slotId,
            finishedAt: now - daysAgo * 86400000,
            ...(fixedReference1Rm ? { fixedReference1Rm: true } : {}),
          },
        ),
      ],
    });

    // Same load & reps, but RIR rose from 1 -> 2 -> 3: real strength progress, NOT a plateau
    const rirProgressLogs = [mkLog(12, 1), mkLog(8, 2), mkLog(4, 3)];
    const rirHistoryNewest = getHistoryForExercise(bench.id, rirProgressLogs);
    const schedule = computeWeeklySchedule({
      now: new Date(now),
      logs: rirProgressLogs,
      templates: SEED_TEMPLATES,
      nextTemplateId: tpl.id,
    });
    expect(evaluateExercisePlateau(rirHistoryNewest, 'total', 80).isPlateau).toBe(false);
    expect(
      evaluateCoachInsight({
        logs: rirProgressLogs,
        templates: SEED_TEMPLATES,
        exercisesMap,
        schedule,
        bodyMetrics: [],
        nowMs: now,
      })?.kind,
    ).not.toBe('plateau');
    expect(
      dashboardData(rirProgressLogs, exercisesMap, localDay(now), 28).liftDetails[0].deltaKind,
    ).not.toBe('plateau');

    // Fixed reference 1RM intentionally repeats prescribed load -> no false plateau
    const fixed1RmLogs = [mkLog(12, 2, true), mkLog(8, 2, true), mkLog(4, 2, true)];
    const fixedHistoryNewest = getHistoryForExercise(bench.id, fixed1RmLogs);
    expect(evaluateExercisePlateau(fixedHistoryNewest, 'total', 80)).toMatchObject({
      isPlateau: false,
      suppressedByFixed1Rm: true,
    });
    expect(
      dashboardData(fixed1RmLogs, exercisesMap, localDay(now), 28).liftDetails[0].deltaKind,
    ).not.toBe('plateau');
  });
});

describe('shared recommendation, strategy switching, manual override and backup round-trip', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabase(db);
  });

  it('keeps startWorkoutFromTemplate, evaluateExerciseProgression and getTodayTargetsInReach consistent and preserves history across strategy switches', async () => {
    const settings = (await db.settings.get('app'))!;
    const tpl = (await db.templates.get(SEED_TEMPLATES[0].id))!;
    const slot = tpl.slots[0];
    const ex = exercisesMap.get(slot.primaryExerciseId)!;

    // 1) Set plan default to linear_load with targetRir 2
    await updateActivePlanProgressionDefaults({ strategy: 'linear_load', targetRir: 2 });

    // 2) Complete a regular workout at 60 kg × 8 @ RIR 2
    const active1 = await startWorkoutFromTemplate({
      template: tpl,
      exercisesMap,
      logs: [],
    });
    expect(active1.exercises[0].progression).toEqual({
      strategy: 'linear_load',
      targetRir: 2,
    });
    active1.exercises[0].sets.forEach((s) =>
      Object.assign(s, { weightKg: 60, reps: 8, rir: 2, completed: true }),
    );
    const { log: log1 } = await finishActiveWorkout({
      active: active1,
      settings,
      exercisesMap,
      templates: SEED_TEMPLATES,
      previousLogs: [],
    });
    expect(log1.entries[0].progressionStrategy).toBe('linear_load');
    expect(log1.entries[0].targetRir).toBe(2);

    // 3) All three entry points must recommend 62.5 kg in normal mode and 60 kg in low_sleep
    const plan = (await db.plans.toArray())[0];
    const evalNormal = evaluateExerciseProgression({
      exercise: ex,
      logs: [log1],
      slot,
      planDefaults: plan.progressionDefaults,
      profileId: plan.profileId,
      planId: plan.id,
      templateId: tpl.id,
      sessionMode: 'normal',
    });
    const active2 = await startWorkoutFromTemplate({
      template: tpl,
      exercisesMap,
      logs: [log1],
      sessionMode: 'normal',
    });
    const missionsNormal = getTodayTargetsInReach({
      profileId: plan.profileId,
      planId: plan.id,
      planProgressionDefaults: plan.progressionDefaults,
      sessionMode: 'normal',
      template: tpl,
      logs: [log1],
      exercisesMap,
    });
    expect(evalNormal.progression.suggestedWeightKg).toBe(62.5);
    expect(active2.exercises[0].sets[0].weightKg).toBe(62.5);
    expect(missionsNormal.find((m) => m.exerciseId === ex.id)?.tag).toContain('2,5');

    const activeLowSleep = await startWorkoutFromTemplate({
      template: tpl,
      exercisesMap,
      logs: [log1],
      sessionMode: 'low_sleep',
    });
    const missionsLowSleep = getTodayTargetsInReach({
      profileId: plan.profileId,
      planId: plan.id,
      planProgressionDefaults: plan.progressionDefaults,
      sessionMode: 'low_sleep',
      template: tpl,
      logs: [log1],
      exercisesMap,
    });
    expect(activeLowSleep.exercises[0].sets[0].weightKg).toBe(60);
    expect(
      missionsLowSleep.find((m) => m.exerciseId === ex.id && m.accent === 'green'),
    ).toBeUndefined();

    // 4) Switch slot to %1RM, then return to default Double Progression without losing history
    const updatedTpl = {
      ...tpl,
      slots: tpl.slots.map((s, idx) =>
        idx === 0
          ? {
              ...s,
              progression: {
                strategy: 'percent_1rm' as const,
                targetPercent1Rm: 75,
                reference1RmKg: 100,
              },
            }
          : s,
      ),
    };
    await db.templates.put(updatedTpl);
    await mirrorTemplateToActivePlan(updatedTpl);

    const activePct = await startWorkoutFromTemplate({
      template: updatedTpl,
      exercisesMap,
      logs: [log1],
    });
    expect(activePct.exercises[0].sets[0].weightKg).toBe(75);

    // Swapping removes exercise-specific reference1RmKg while keeping strategy/percent
    const swapped = swapRemaining(
      activePct,
      0,
      'db_incline_press',
      activePct.exercises[0].sets,
      undefined,
      exercisesMap.get('db_incline_press'),
    );
    expect(swapped.exercises[0].progression?.reference1RmKg).toBeUndefined();
    expect(swapped.exercises[0].progression?.strategy).toBe('percent_1rm');

    // Manual override stays separate from recommendation and protects set against live bump
    activePct.exercises[0].sets[1].weightKg = 70;
    activePct.exercises[0].sets[1].manuallyEdited = true;
    activePct.exercises[0].sets[0].completed = true;
    const afterLive = applyFollowSetAdjustment({
      sets: activePct.exercises[0].sets,
      completedSetId: activePct.exercises[0].sets[0].id,
      deltaKg: 2.5,
      rir: 'too_easy',
    });
    expect(afterLive[1].weightKg).toBe(70);
    expect(afterLive[2].weightKg).toBe(77.5);

    // Backup v2 preserves plan progressionDefaults & slot progression across fresh restore
    await db.activeWorkout.delete('current');
    const payload = await buildBackupV2Payload();
    expect(payload.plans[0].progressionDefaults).toEqual({
      strategy: 'linear_load',
      targetRir: 2,
    });
    expect(payload.plans[0].units[0].slots[0].progression).toMatchObject({
      strategy: 'percent_1rm',
      targetPercent1Rm: 75,
      reference1RmKg: 100,
    });
    await importFullBackup(JSON.stringify(payload));
    const restoredPlan = (await db.plans.toArray())[0];
    expect(restoredPlan.progressionDefaults).toEqual({
      strategy: 'linear_load',
      targetRir: 2,
    });
    expect(restoredPlan.units[0].slots[0].progression).toMatchObject({
      strategy: 'percent_1rm',
      targetPercent1Rm: 75,
      reference1RmKg: 100,
    });

    // Return to standard Double Progression -> history from log1 is still found and used!
    await updateActivePlanProgressionDefaults(undefined);
    const resetTpl = {
      ...updatedTpl,
      slots: updatedTpl.slots.map((s, idx) => (idx === 0 ? { ...s, progression: undefined } : s)),
    };
    await db.templates.put(resetTpl);
    await mirrorTemplateToActivePlan(resetTpl);
    const backToDefault = evaluateExerciseProgression({
      exercise: ex,
      logs: [log1],
      slot: resetTpl.slots[0],
      planDefaults: undefined,
      profileId: restoredPlan.profileId,
      planId: restoredPlan.id,
      templateId: resetTpl.id,
    });
    expect(backToDefault.history.source).toBe('slot');
    expect(backToDefault.progression.strategy).toBe('double');
    expect(backToDefault.progression.suggestedWeightKg).toBe(60);
    expect(resolveProgressionConfig(undefined, undefined)).toEqual({
      strategy: 'double',
      targetRir: null,
    });
  });
});
