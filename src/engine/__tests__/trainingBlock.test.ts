import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { blankDraft } from '../../components/onboarding/onboardingEngine';
import { buildBackupV2Payload, importFullBackup } from '../../db/backup';
import {
  commitBlockProposalDecision,
  endDeloadEarlyOnActiveBlock,
  extendActiveBlock,
  finishOrCancelActiveBlock,
  startBlockOnActivePlan,
  startManualDeloadOnActiveBlock,
} from '../../db/blockActions';
import { db, GymDatabase, seedDatabase } from '../../db/database';
import { commitOnboardingPlan } from '../../db/onboardingCommit';
import { mirrorTemplateToActivePlan, switchActiveProfile } from '../../db/planSync';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import {
  bootstrapNativeSQLite,
  flushSQLiteWriteQueue,
  setSQLiteDriverForTesting,
  type NativeSQLiteDriver,
  type SQLiteBatchOp,
} from '../../db/sqliteStorage';
import type { Exercise, TrainingPlan, WorkoutLog } from '../../types/training';
import { evaluateExerciseProgression } from '../progression';
import {
  applyDominoShiftInWeek,
  computeWeeklySchedule,
  reorderQueueForChoice,
} from '../schedule';
import { getTodayTargetsInReach } from '../standards';
import {
  computePlannedWeeklyFocusVolume,
  defaultBlockSetupDraft,
  evaluateBlockStatus,
  resolveSnapshotForRevision,
  summarizeTrainingBlock,
} from '../trainingBlock';
import { finishActiveWorkout, startWorkoutFromTemplate } from '../workoutActions';

const EXERCISES_MAP = new Map<string, Exercise>(
  SEED_EXERCISES.map((ex) => [ex.id, ex]),
);

async function resetDb() {
  setSQLiteDriverForTesting(null);
  await db.close();
  await Dexie.delete('training-partner-db');
  await db.open();
  await seedDatabase(db);
}

async function getActivePlan(): Promise<TrainingPlan> {
  const settings = (await db.settings.get('app'))!;
  const profile = (await db.profiles.get(settings.activeProfileId!))!;
  return (await db.plans.get(profile.activePlanId!))!;
}

async function completeSimulatedSession(params: {
  templateId?: string;
  weightByEx?: Record<string, number>;
  reps?: number;
  limitAll?: boolean;
  rir?: number | null;
  finishedAtOffsetMs?: number;
}): Promise<WorkoutLog> {
  const templates = await db.templates.toArray();
  const settings = (await db.settings.get('app'))!;
  const logs = await db.workoutLogs.toArray();
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  const tpl =
    sorted.find((t) => t.id === (params.templateId ?? settings.nextTemplateId)) ??
    sorted[0];

  const active = await startWorkoutFromTemplate({
    template: tpl,
    exercisesMap: EXERCISES_MAP,
    logs,
    userBodyweightKg: 80,
  });

  const finishedTs = Date.now() + (params.finishedAtOffsetMs ?? 0);
  const completedActive = {
    ...active,
    startedAt: finishedTs - 45 * 60_000,
    exercises: active.exercises.map((item) => ({
      ...item,
      sets: item.sets.map((s) => ({
        ...s,
        weightKg: params.weightByEx?.[item.exerciseId] ?? (s.weightKg || 50),
        reps: params.reps ?? item.minReps,
        completed: true,
        completedAt: finishedTs - 60_000,
        feedback: params.limitAll ? ('limit' as const) : ('optimal' as const),
        rir: params.rir !== undefined ? params.rir : params.limitAll ? 0 : 2,
      })),
    })),
  };

  await db.activeWorkout.put(completedActive);
  const latestSettings = (await db.settings.get('app'))!;
  const res = await finishActiveWorkout({
    active: completedActive,
    exercisesMap: EXERCISES_MAP,
    previousLogs: logs,
    templates: sorted,
    settings: latestSettings,
    userBodyweightKg: 80,
  });

  if (params.finishedAtOffsetMs !== undefined) {
    const adjusted: WorkoutLog = {
      ...res.log,
      startedAt: finishedTs - 45 * 60_000,
      finishedAt: finishedTs,
    };
    await db.workoutLogs.put(adjusted);
    return adjusted;
  }
  return res.log;
}

function createInMemorySQLiteDriver(): NativeSQLiteDriver {
  const meta = new Map<string, string>();
  const tables = new Map<string, Map<string, string>>();
  const preferences = new Map<string, string>();
  let activeSession: string | null = null;
  let restEndsAt: number | null = null;

  return {
    async open() {
      return {
        ready: true,
        journalMode: 'wal',
        schemaVersion: 1,
        healthCacheExcludedFromBackup: true,
        lastCrashRecoveryAt: null,
      };
    },
    async readAllRecords() {
      const records: Record<string, Array<{ key: string; payload: string }>> = {};
      for (const [t, map] of tables) {
        records[t] = [...map.entries()].map(([key, payload]) => ({ key, payload }));
      }
      return {
        meta: Object.fromEntries(meta),
        records,
        activeSession,
        preferences: Object.fromEntries(preferences),
        lastCrashRecoveryAt: null,
      };
    },
    async writeBatch({ ops, meta: nextMeta }: { ops: SQLiteBatchOp[]; meta?: Record<string, string> }) {
      for (const op of ops) {
        const tbl = tables.get(op.table) ?? new Map<string, string>();
        tables.set(op.table, tbl);
        if (op.op === 'clear') tbl.clear();
        else if (op.op === 'delete' && op.key) tbl.delete(op.key);
        else if (op.op === 'put' && op.key && op.payload !== undefined) tbl.set(op.key, op.payload);
      }
      if (nextMeta) {
        for (const [k, v] of Object.entries(nextMeta)) meta.set(k, v);
      }
      return { committedOps: ops.length };
    },
    async saveActiveSession(opts) {
      activeSession = opts.sessionJson;
      restEndsAt = opts.restEndsAt ?? null;
      return { updatedAt: Date.now() };
    },
    async readActiveSession() {
      return { sessionJson: activeSession, restEndsAt, updatedAt: Date.now() };
    },
    async writePreference({ key, value }) {
      if (value === null) preferences.delete(key);
      else preferences.set(key, value);
    },
    async readPreferences() {
      return { preferences: Object.fromEntries(preferences) };
    },
    async writeHealthCache() {
      return { excludedFromBackup: true };
    },
    async readHealthCache() {
      return { entries: [], excludedFromBackup: true };
    },
    async clearHealthCache() {},
    async getStatus() {
      return {
        ready: true,
        journalMode: 'wal',
        recordCount: 1,
        hasActiveSession: Boolean(activeSession),
        healthCacheExcludedFromBackup: true,
        lastCrashRecoveryAt: null,
      };
    },
  };
}

describe('TrainingBlock — Lifecycle, Adaptations, Deload, Edge Cases & Persistence', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('keeps simple routines and rotating workout sequences completely unchanged when no block is active', async () => {
    const planBefore = await getActivePlan();
    expect(planBefore.activeBlock).toBeUndefined();

    const log = await completeSimulatedSession({ reps: 10 });
    expect(log.blockId).toBeUndefined();
    expect(log.deloadMode).toBeUndefined();

    const settingsAfter = (await db.settings.get('app'))!;
    expect(settingsAfter.nextTemplateId).toBe('limbs_a');

    // Fractional weekly volume scales accurately for rotating 3-unit plans trained 4x/week
    const threeUnits = planBefore.units.slice(0, 3);
    const vol3x = computePlannedWeeklyFocusVolume({
      units: threeUnits,
      exercisesMap: EXERCISES_MAP,
      sessionsPerWeek: 3,
    });
    const vol4x = computePlannedWeeklyFocusVolume({
      units: threeUnits,
      exercisesMap: EXERCISES_MAP,
      sessionsPerWeek: 4,
    });
    expect(vol4x.chest.fractional).toBeGreaterThan(vol3x.chest.fractional);
  });

  it('starts a block from an existing plan, proposes confirmable adaptations for future sessions only, and keeps earlier states reconstructable', async () => {
    // Lower chest weekly sets slightly so Brust priority clearly qualifies for +1 set after clean regular sessions
    const torsoB = (await db.templates.get('torso_b'))!;
    const trimmedTorsoB = {
      ...torsoB,
      slots: torsoB.slots.map((s) =>
        s.primaryExerciseId === 'horizontal_chest_press' ? { ...s, targetSets: 2 } : s,
      ),
    };
    await db.templates.put(trimmedTorsoB);
    await mirrorTemplateToActivePlan(trimmedTorsoB);

    const draft = {
      ...defaultBlockSetupDraft(await getActivePlan(), 'de'),
      goal: 'priority_focus' as const,
      plannedWeeks: 4,
      priorityMuscles: ['chest' as const],
    };

    const created = await startBlockOnActivePlan({ draft, lang: 'de' });
    expect(created).not.toBeNull();
    expect(created!.targetSessions).toBe(16);
    expect(created!.snapshots).toHaveLength(1);
    const startRev = created!.startPlanRevision;

    // Guardrail check after only 1 session: too little history -> collecting_data, no proposal
    const log1 = await completeSimulatedSession({ templateId: 'torso_a', reps: 10 });
    expect(log1.blockId).toBe(created!.id);
    expect(log1.planRevision).toBe(startRev);

    const earlyEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(earlyEval?.advisoryState).toBe('collecting_data');
    expect(earlyEval?.proposal).toBeNull();

    // Complete 3 more regular sessions (full 4-workout rotation) with clean RIR 2 reserve
    await completeSimulatedSession({ templateId: 'limbs_a', reps: 10 });
    await completeSimulatedSession({ templateId: 'torso_b', reps: 10 });
    await completeSimulatedSession({ templateId: 'limbs_b', reps: 10 });

    const midPlan = await getActivePlan();
    const midLogs = await db.workoutLogs.toArray();
    const midEval = evaluateBlockStatus({
      plan: midPlan,
      logs: midLogs,
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });

    expect(midEval?.advisoryState).toBe('proposal_ready');
    expect(midEval?.proposal?.kind).toBe('adaptation');
    const chestBoost = midEval!.proposal!.changes.find((c) => c.category === 'volume');
    expect(chestBoost).toBeDefined();
    expect(chestBoost!.reason.length).toBeGreaterThan(15);

    // Start a live active workout BEFORE confirming the plan change to prove running workouts & past logs stay untouched
    const templatesBefore = await db.templates.toArray();
    const runningBeforeCommit = await startWorkoutFromTemplate({
      template: templatesBefore.find((t) => t.id === 'torso_b')!,
      exercisesMap: EXERCISES_MAP,
      logs: midLogs,
    });
    const runningChestSetsBefore = runningBeforeCommit.exercises.find(
      (e) => e.exerciseId === 'horizontal_chest_press',
    )!.sets.length;
    expect(runningChestSetsBefore).toBe(2);

    // Confirm adaptation
    const commitRes = await commitBlockProposalDecision({
      proposal: midEval!.proposal!,
      action: 'accept',
      selectedChangeIds: new Set([chestBoost!.id]),
    });
    expect(commitRes.applied).toBe(true);

    // Historical logs remain 100% untouched
    const logsAfterCommit = await db.workoutLogs.toArray();
    expect(logsAfterCommit).toHaveLength(4);
    expect(logsAfterCommit[0].planRevision).toBe(startRev);

    // Currently running workout remains untouched
    const stillRunning = (await db.activeWorkout.get('current'))!;
    expect(
      stillRunning.exercises.find((e) => e.exerciseId === 'horizontal_chest_press')!.sets.length,
    ).toBe(2);
    await db.activeWorkout.delete('current');

    // Future workouts use the new revision & +1 set, and earlier block snapshot remains reconstructable!
    const updatedPlan = await getActivePlan();
    expect(updatedPlan.revision).toBe(startRev + 1);
    expect(updatedPlan.activeBlock!.snapshots).toHaveLength(2);

    const reconstructedStart = resolveSnapshotForRevision(updatedPlan.activeBlock!, startRev)!;
    const startTorsoBChest = reconstructedStart.units
      .find((u) => u.id === 'torso_b')!
      .slots.find((s) => s.primaryExerciseId === 'horizontal_chest_press')!;
    expect(startTorsoBChest.targetSets).toBe(2);

    const nextTemplates = await db.templates.toArray();
    const futureWorkout = await startWorkoutFromTemplate({
      template: nextTemplates.find((t) => t.id === 'torso_b')!,
      exercisesMap: EXERCISES_MAP,
      logs: logsAfterCommit,
    });
    expect(futureWorkout.planRevision).toBe(startRev + 1);
    expect(
      futureWorkout.exercises.find((e) => e.exerciseId === 'horizontal_chest_press')!.sets.length,
    ).toBe(3);
  });

  it('prevents automatic overcorrection on unplanned breaks, missed weekdays, or contradictory PR + limit data', async () => {
    const plan = await getActivePlan();
    await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(plan),
        plannedWeeks: 4,
        priorityMuscles: ['chest'],
      },
    });

    // 1. Unplanned 12-day break after 3 sessions -> paused_break, zero automatic cuts
    const twelveDaysAgo = -12 * 86_400_000;
    await completeSimulatedSession({ finishedAtOffsetMs: twelveDaysAgo - 4 * 86_400_000 });
    await completeSimulatedSession({ finishedAtOffsetMs: twelveDaysAgo - 2 * 86_400_000 });
    await completeSimulatedSession({ finishedAtOffsetMs: twelveDaysAgo });

    const breakEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(breakEval?.advisoryState).toBe('paused_break');
    expect(breakEval?.proposal).toBeNull();

    // 2. Missed weekday / Domino shift & manual unit selection work seamlessly without advancing or corrupting block
    const templates = await db.templates.toArray();
    const settings = (await db.settings.get('app'))!;
    const sched = computeWeeklySchedule({
      now: new Date(),
      logs: await db.workoutLogs.toArray(),
      templates,
      nextTemplateId: settings.nextTemplateId,
      templateQueue: settings.templateQueue,
      trainingWeekdays: [1, 2, 4, 5],
      exercisesMap: EXERCISES_MAP,
    });
    const openDates = sched.days
      .filter((d) => d.status === 'due_today' || d.status === 'planned')
      .map((d) => d.dateKey);
    if (openDates.length > 0) {
      const shifted = applyDominoShiftInWeek({
        fromDateKey: openDates[0],
        days: sched.days,
        currentOpenDateKeys: openDates,
      });
      expect(shifted.length).toBeGreaterThanOrEqual(openDates.length - 1);
    }
    const manualQueue = reorderQueueForChoice(templates, settings.templateQueue, 'limbs_b');
    expect(manualQueue[0]).toBe('limbs_b');

    // 3. Contradictory data: high limit sets (>= 42%) BUT actively hitting fresh PRs across recent sessions -> contradictory_hold
    await resetDb();
    await startBlockOnActivePlan({
      draft: defaultBlockSetupDraft(await getActivePlan()),
    });
    await completeSimulatedSession({
      templateId: 'torso_a',
      weightByEx: { incline_chest_press: 50, chest_supported_machine_row: 50 },
      reps: 8,
      limitAll: false,
    });
    await completeSimulatedSession({
      templateId: 'limbs_a',
      weightByEx: { leg_press_mid: 100 },
      reps: 8,
      limitAll: false,
    });
    // Next two sessions have limitAll=true YET jump weights for multiple PRs!
    await completeSimulatedSession({
      templateId: 'torso_a',
      weightByEx: { incline_chest_press: 60, chest_supported_machine_row: 60 },
      reps: 10,
      limitAll: true,
    });
    await completeSimulatedSession({
      templateId: 'limbs_a',
      weightByEx: { leg_press_mid: 125 },
      reps: 10,
      limitAll: true,
    });

    const contraEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(contraEval?.advisoryState).toBe('contradictory_hold');
    expect(contraEval?.proposal).toBeNull();
  });

  it('supports controllable Deload (decline cooldown, accept volume cut + ~90% load, and full working-weight restoration afterward)', async () => {
    await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        plannedWeeks: 4, // 16 sessions, 4 per cycle
      },
    });

    // Build baseline working weight (80 kg on incline_chest_press) then accumulate high limit fatigue + slight regression
    await completeSimulatedSession({
      templateId: 'torso_a',
      weightByEx: { incline_chest_press: 80 },
      reps: 10,
      limitAll: false,
    });
    await completeSimulatedSession({
      templateId: 'limbs_a',
      weightByEx: { leg_press_mid: 160 },
      reps: 10,
      limitAll: false,
    });
    await completeSimulatedSession({
      templateId: 'torso_b',
      weightByEx: { horizontal_chest_press: 75 },
      reps: 8,
      limitAll: true,
    });
    await completeSimulatedSession({
      templateId: 'limbs_b',
      weightByEx: { db_rdl: 28 },
      reps: 8,
      limitAll: true,
    });
    await completeSimulatedSession({
      templateId: 'torso_a',
      weightByEx: { incline_chest_press: 72.5 }, // regressed >5% + limit
      reps: 8,
      limitAll: true,
    });
    await completeSimulatedSession({
      templateId: 'limbs_a',
      weightByEx: { leg_press_mid: 145 }, // regressed >5% + limit
      reps: 8,
      limitAll: true,
    });

    const fatigueEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(fatigueEval?.proposal?.kind).toBe('deload_suggestion');

    // User declines first -> cooldown respected immediately!
    await commitBlockProposalDecision({
      proposal: fatigueEval!.proposal!,
      action: 'decline',
    });
    const afterDeclineEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(afterDeclineEval?.proposal?.kind).not.toBe('deload_suggestion');

    // Advance 4 more strained sessions past cooldown -> deload offered again, now user accepts!
    for (const tplId of ['torso_b', 'limbs_b', 'torso_a', 'limbs_a']) {
      await completeSimulatedSession({
        templateId: tplId,
        weightByEx: { incline_chest_press: 80, leg_press_mid: 150 },
        reps: 8,
        limitAll: true,
      });
    }

    const secondDeloadEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(secondDeloadEval?.proposal?.kind).toBe('deload_suggestion');

    const preDeloadTorsoASets = (await db.templates.get('torso_a'))!.slots.reduce(
      (s, x) => s + x.targetSets,
      0,
    );

    const accepted = await commitBlockProposalDecision({
      proposal: secondDeloadEval!.proposal!,
      action: 'accept',
    });
    expect(accepted.applied).toBe(true);

    const deloadPlan = await getActivePlan();
    expect(deloadPlan.activeBlock?.currentPhase).toBe('deload');
    const deloadTorsoA = (await db.templates.get('torso_a'))!;
    const deloadTorsoASets = deloadTorsoA.slots.reduce((s, x) => s + x.targetSets, 0);
    expect(deloadTorsoASets).toBeLessThan(preDeloadTorsoASets);

    // Today missions stay quiet during deload
    const deloadMissions = getTodayTargetsInReach({
      template: deloadTorsoA,
      logs: await db.workoutLogs.toArray(),
      exercisesMap: EXERCISES_MAP,
      deloadMode: true,
    });
    expect(deloadMissions).toEqual([]);

    // Starting & finishing a deload workout prescribes ~90% load (~72.5 kg instead of 80 kg) and tags deloadMode: true
    const deloadActive = await startWorkoutFromTemplate({
      template: deloadTorsoA,
      exercisesMap: EXERCISES_MAP,
      logs: await db.workoutLogs.toArray(),
    });
    expect(deloadActive.deloadMode).toBe(true);
    expect(deloadActive.blockPhase).toBe('deload');
    const deloadIncline = deloadActive.exercises.find(
      (e) => e.exerciseId === 'incline_chest_press',
    )!;
    expect(deloadIncline.sets[0].weightKg).toBeLessThan(80);
    await db.activeWorkout.delete('current');

    // Complete 1 light deload session (at 72.5 kg) and then end deload early
    const deloadLog = await completeSimulatedSession({
      templateId: 'torso_a',
      weightByEx: { incline_chest_press: 72.5 },
      reps: 8,
    });
    expect(deloadLog.deloadMode).toBe(true);

    const endedEarly = await endDeloadEarlyOnActiveBlock();
    expect(endedEarly).toBe(true);

    // Regular set count AND pre-deload 80 kg regular working load are restored!
    const restoredTorsoA = (await db.templates.get('torso_a'))!;
    expect(restoredTorsoA.slots.reduce((s, x) => s + x.targetSets, 0)).toBe(
      preDeloadTorsoASets,
    );

    const inclineEx = EXERCISES_MAP.get('incline_chest_press')!;
    const postDeloadProg = evaluateExerciseProgression({
      exercise: inclineEx,
      logs: await db.workoutLogs.toArray(),
      slot: restoredTorsoA.slots.find((s) => s.primaryExerciseId === 'incline_chest_press')!,
      planId: deloadPlan.id,
      templateId: 'torso_a',
    });
    expect(postDeloadProg.progression.suggestedWeightKg).toBe(80);
  });

  it('handles block extension, completion, cancellation mid-deload, plan switch, profile switch, SQLite restart, and Backup v1/v2 restore', async () => {
    const sqliteDriver = createInMemorySQLiteDriver();
    await bootstrapNativeSQLite(db, sqliteDriver);

    // Start a short 4-session block
    const block = await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        name: 'Frühjahrs-Block',
        plannedWeeks: 2,
        targetSessionsOverride: 4,
      },
    });
    expect(block).not.toBeNull();

    for (let i = 0; i < 4; i++) {
      await completeSimulatedSession({ reps: 10 });
    }

    const doneEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(doneEval?.proposal?.kind).toBe('block_complete');

    // Extend by 4 sessions (new target = 8)
    const extended = await extendActiveBlock({ additionalSessions: 4 });
    expect(extended?.targetSessions).toBe(8);

    // Verify Backup v2 export + wipe + restore preserves active block, snapshots, decisions, and logs!
    const backupV2 = await buildBackupV2Payload();
    expect(backupV2.plans[0].activeBlock?.name).toBe('Frühjahrs-Block');
    expect(backupV2.plans[0].activeBlock?.targetSessions).toBe(8);

    // Also verify Native SQLite cold-start hydration after IndexedDB eviction!
    await flushSQLiteWriteQueue(sqliteDriver);
    await db.close();
    await Dexie.delete('training-partner-db');
    const freshDb = new GymDatabase();
    await freshDb.open();
    const bootRes = await bootstrapNativeSQLite(freshDb, sqliteDriver);
    expect(bootRes.mode).toBe('sqlite-hydrated');
    const hydratedPlans = await freshDb.plans.toArray();
    expect(hydratedPlans[0].activeBlock?.name).toBe('Frühjahrs-Block');
    expect(hydratedPlans[0].activeBlock?.targetSessions).toBe(8);
    await freshDb.close();

    // Re-open canonical db and restore from Backup v2 JSON
    await db.open();
    await importFullBackup(JSON.stringify(backupV2));
    const restoredPlan = await getActivePlan();
    expect(restoredPlan.activeBlock?.name).toBe('Frühjahrs-Block');
    expect(restoredPlan.activeBlock?.targetSessions).toBe(8);

    const summary = summarizeTrainingBlock({
      block: restoredPlan.activeBlock!,
      logs: await db.workoutLogs.toArray(),
      exercisesMap: EXERCISES_MAP,
    });
    expect(summary.progress.completedSessions).toBe(4);
    expect(summary.snapshotsWithCounts.length).toBeGreaterThanOrEqual(1);

    // Complete the block explicitly
    const completedBlock = await finishOrCancelActiveBlock({ mode: 'complete' });
    expect(completedBlock?.status).toBe('completed');
    expect((await getActivePlan()).activeBlock).toBeUndefined();
    expect((await getActivePlan()).blockHistory).toHaveLength(1);

    // Start a second block and switch plans via Onboarding Plan-Finder -> archives old plan & closes active block with 'plan_switched'
    const secondBlock = await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        name: 'Vor-Planwechsel',
      },
    });
    expect(secondBlock?.status).toBe('active');

    const oldPlanId = (await getActivePlan()).id;
    const switchDraft = {
      ...blankDraft('upper_lower'),
      days: [0, 1, 3, 4],
      frequency: 4,
      bodyForm: 'Divers' as const,
    };
    const commitSwitch = await commitOnboardingPlan(switchDraft);
    expect(commitSwitch.planId).not.toBe(oldPlanId);

    const archivedOldPlan = (await db.plans.get(oldPlanId))!;
    expect(archivedOldPlan.status).toBe('archived');
    expect(archivedOldPlan.activeBlock).toBeUndefined();
    expect(archivedOldPlan.blockHistory?.at(-1)?.endReason).toBe('plan_switched');

    // Multi-profile isolation check via switchActiveProfile
    const primaryProfileId = commitSwitch.profileId;
    await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        name: 'Profil-1-Block',
      },
    });

    const secondProfileId = 'profile_second';
    const secondPlanId = 'plan_second';
    const secondUnit = (await getActivePlan()).units[0];
    await db.profiles.put({
      id: secondProfileId,
      name: 'Zweitprofil',
      activePlanId: secondPlanId,
      createdAt: Date.now(),
      workoutsSinceBackup: 0,
      excludedExerciseIds: [],
      excludedMovements: [],
    });
    await db.plans.put({
      id: secondPlanId,
      profileId: secondProfileId,
      name: 'Zweitplan',
      status: 'active',
      revision: 1,
      splitRule: 'free',
      units: [secondUnit],
      cyclePositionIds: [secondUnit.id],
      scheduleState: {
        nextTemplateId: secondUnit.id,
        templateQueue: [secondUnit.id],
        trainingWeekdays: [1, 4],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const swTo2 = await switchActiveProfile(secondProfileId);
    expect(swTo2.switched).toBe(true);
    expect((await getActivePlan()).id).toBe(secondPlanId);
    expect((await getActivePlan()).activeBlock).toBeUndefined();
    expect(await db.templates.count()).toBe(1);

    const swBackTo1 = await switchActiveProfile(primaryProfileId);
    expect(swBackTo1.switched).toBe(true);
    expect((await getActivePlan()).activeBlock?.name).toBe('Profil-1-Block');

    // Legacy v1 backup without block fields still restores cleanly
    const legacyV1 = JSON.stringify({
      schemaVersion: 1,
      exercises: SEED_EXERCISES,
      templates: [secondUnit],
      workoutLogs: [],
      bodyMetrics: [],
    });
    await importFullBackup(legacyV1);
    expect((await getActivePlan()).activeBlock).toBeUndefined();
  });

  it('respects session time caps, offers plateau exercise variation & phase transitions, and restores pre-deload sets when cancelling mid-deload', async () => {
    // 1. Phase transition (accumulation -> intensification) at ~60% of an accumulate_intensify strength block
    await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        goal: 'strength',
        phaseMode: 'accumulate_intensify',
        targetSessionsOverride: 6,
      },
    });
    for (let i = 0; i < 4; i++) {
      await completeSimulatedSession({ reps: 9 });
    }
    const phaseEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(phaseEval?.proposal?.kind).toBe('phase_transition');
    await commitBlockProposalDecision({
      proposal: phaseEval!.proposal!,
      action: 'accept',
    });
    expect((await getActivePlan()).activeBlock?.currentPhase).toBe('intensification');

    // 2. Cancelling a block WHILE in deload automatically restores pre-deload regular set counts!
    const setsBeforeDeload = (await db.templates.get('torso_a'))!.slots.reduce(
      (s, x) => s + x.targetSets,
      0,
    );
    await startManualDeloadOnActiveBlock();
    expect(
      (await db.templates.get('torso_a'))!.slots.reduce((s, x) => s + x.targetSets, 0),
    ).toBeLessThan(setsBeforeDeload);

    const cancelled = await finishOrCancelActiveBlock({ mode: 'cancel' });
    expect(cancelled?.status).toBe('cancelled');
    expect(
      (await db.templates.get('torso_a'))!.slots.reduce((s, x) => s + x.targetSets, 0),
    ).toBe(setsBeforeDeload);

    // 3. Plateau exercise swap & tight maxSessionMinutes cap
    await resetDb();
    await startBlockOnActivePlan({
      draft: {
        ...defaultBlockSetupDraft(await getActivePlan()),
        goal: 'priority_focus',
        priorityMuscles: ['chest'],
        maxSessionMinutes: 25, // tighter than Torso A/B duration -> prevents volume inflation!
      },
    });

    // 3 identical regular Torso A sessions -> incline_chest_press plateaus (3 regular exposures at identical 60 kg × 8)
    for (let i = 0; i < 3; i++) {
      await completeSimulatedSession({
        templateId: 'torso_a',
        weightByEx: { incline_chest_press: 60 },
        reps: 8,
        rir: 2,
      });
      await completeSimulatedSession({
        templateId: 'limbs_a',
        weightByEx: { leg_press_mid: 120 + i * 5 },
        reps: 10,
        rir: 2,
      });
    }

    const plateauEval = evaluateBlockStatus({
      plan: await getActivePlan(),
      logs: await db.workoutLogs.toArray(),
      exercises: SEED_EXERCISES,
      exercisesMap: EXERCISES_MAP,
    });
    expect(plateauEval?.proposal?.kind).toBe('adaptation');
    // Volume increase must be blocked by maxSessionMinutes=25
    expect(
      plateauEval!.proposal!.changes.some((c) => c.id.startsWith('vol_up_')),
    ).toBe(false);
    // Exercise swap suggestion offered for plateaued lift (opt-in defaultSelected: false)
    const swapChange = plateauEval!.proposal!.changes.find((c) => c.category === 'exercise');
    expect(swapChange).toBeDefined();
    expect(swapChange!.defaultSelected).toBe(false);
  });
});
