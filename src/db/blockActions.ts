import { markLocalStateDirty } from '../cloud/syncEngine';
import {
  applyProposedChangesToPlan,
  buildDeloadPrescription,
  buildInitialBlockPreview,
  buildPreDeloadRestoration,
  cloneProgressionDefaults,
  cloneWorkoutTemplates,
  closeBlockState,
  createBlockSnapshot,
  evaluateBlockProgress,
  type BlockProposal,
  type BlockSetupDraft,
} from '../engine/trainingBlock';
import { toLocalDateKey } from '../engine/schedule';
import type {
  BlockDecisionRecord,
  BlockGoal,
  BlockMuscleFocus,
  BlockPhaseMode,
  BlockRecoveryPolicy,
  Exercise,
  TrainingBlock,
  TrainingPlan,
} from '../types/training';
import { db, type GymDatabase } from './database';

async function resolveActivePlanInTx(database: GymDatabase): Promise<{
  profileId: string;
  plan: TrainingPlan;
} | null> {
  const settings = await database.settings.get('app');
  const profile = settings?.activeProfileId
    ? await database.profiles.get(settings.activeProfileId)
    : await database.profiles.toCollection().first();
  if (!profile) return null;

  const byActiveId = profile.activePlanId
    ? await database.plans.get(profile.activePlanId)
    : undefined;
  const plan =
    byActiveId && byActiveId.profileId === profile.id
      ? byActiveId
      : (await database.plans.where('profileId').equals(profile.id).toArray()).find(
          (p) => p.status === 'active',
        );
  if (!plan) return null;
  return { profileId: profile.id, plan };
}

export async function startBlockOnActivePlan(params: {
  draft: BlockSetupDraft;
  selectedChangeIds?: ReadonlySet<string>;
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<TrainingBlock | null> {
  const {
    draft,
    selectedChangeIds,
    nowMs = Date.now(),
    lang = 'de',
    database = db,
  } = params;
  const en = lang === 'en';
  let createdBlock: TrainingBlock | null = null;

  await database.transaction(
    'rw',
    [database.settings, database.profiles, database.plans, database.templates, database.exercises],
    async () => {
      const resolved = await resolveActivePlanInTx(database);
      if (!resolved) return;
      const { plan } = resolved;

      const allExercises = await database.exercises.toArray();
      const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));

      // Sync live templates if any differ, keeping active plan authoritative
      const liveTemplates = await database.templates.toArray();
      const baseUnits =
        liveTemplates.length > 0
          ? [...liveTemplates].sort((a, b) => a.order - b.order)
          : plan.units;

      const basePlan: TrainingPlan = {
        ...plan,
        units: cloneWorkoutTemplates(baseUnits),
      };

      // If an active block already existed, archive it cleanly first
      let nextHistory = [...(basePlan.blockHistory ?? [])];
      if (basePlan.activeBlock && basePlan.activeBlock.status === 'active') {
        const closedPrev = closeBlockState({
          block: basePlan.activeBlock,
          reason: 'cancelled',
          planRevision: basePlan.revision || 1,
          units: basePlan.units,
          progressionDefaults: basePlan.progressionDefaults,
          nowMs,
          lang,
        });
        nextHistory = [...nextHistory, closedPrev];
      }

      const preview = buildInitialBlockPreview({
        plan: basePlan,
        draft,
        exercisesMap,
        lang,
      });

      const applied = applyProposedChangesToPlan({
        units: basePlan.units,
        progressionDefaults: basePlan.progressionDefaults,
        changes: preview.changes,
        selectedIds: selectedChangeIds,
        exercisesMap,
      });

      const nextRevision = (basePlan.revision || 1) + 1;
      const startDateKey = toLocalDateKey(new Date(nowMs));

      const startSnapshot = createBlockSnapshot({
        planRevision: nextRevision,
        createdAt: nowMs,
        trigger: 'block_start',
        phase: preview.initialPhase,
        label: en ? 'Block start' : 'Blockstart',
        note:
          applied.appliedChanges.length > 0
            ? applied.appliedChanges.map((c) => c.title).join(' · ')
            : undefined,
        progressionDefaults: applied.progressionDefaults,
        units: applied.units,
      });

      const block: TrainingBlock = {
        id: `blk_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        planId: basePlan.id,
        name: preview.resolvedName,
        goal: draft.goal,
        status: 'active',
        phaseMode: draft.phaseMode,
        currentPhase: preview.initialPhase,
        recoveryPolicy: draft.recoveryPolicy,
        targetSessions: preview.targetSessions,
        plannedWeeks: Math.max(2, Math.min(12, Math.round(draft.plannedWeeks || 6))),
        sessionsPerCycle: preview.sessionsPerCycle,
        priorityMuscles: [...draft.priorityMuscles.slice(0, 2)],
        ...(draft.maxSessionMinutes && draft.maxSessionMinutes >= 15
          ? { maxSessionMinutes: Math.round(draft.maxSessionMinutes) }
          : {}),
        startedAt: nowMs,
        startedDateKey: startDateKey,
        startPlanRevision: nextRevision,
        snapshots: [startSnapshot],
        decisions: [],
      };

      await database.plans.put({
        ...basePlan,
        revision: nextRevision,
        units: applied.units,
        progressionDefaults: applied.progressionDefaults,
        activeBlock: block,
        blockHistory: nextHistory,
        updatedAt: nowMs,
      });

      await database.templates.clear();
      await database.templates.bulkPut(applied.units);
      createdBlock = block;
    },
  );

  if (createdBlock) markLocalStateDirty(nowMs);
  return createdBlock;
}

export async function commitBlockProposalDecision(params: {
  proposal: BlockProposal;
  action: 'accept' | 'decline' | 'alternative_low_sleep';
  selectedChangeIds?: ReadonlySet<string>;
  completeBlockAfterDeload?: boolean;
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<{
  applied: boolean;
  chooseLowSleep: boolean;
  blockCompleted: boolean;
}> {
  const {
    proposal,
    action,
    selectedChangeIds,
    completeBlockAfterDeload = false,
    nowMs = Date.now(),
    lang = 'de',
    database = db,
  } = params;
  const en = lang === 'en';

  let result = {
    applied: false,
    chooseLowSleep: action === 'alternative_low_sleep',
    blockCompleted: false,
  };

  await database.transaction(
    'rw',
    [
      database.settings,
      database.profiles,
      database.plans,
      database.templates,
      database.exercises,
      database.workoutLogs,
    ],
    async () => {
      const resolved = await resolveActivePlanInTx(database);
      if (!resolved || !resolved.plan.activeBlock || resolved.plan.activeBlock.status !== 'active') {
        return;
      }
      const { profileId, plan } = resolved;
      const block = plan.activeBlock!;
      const [allExercises, allLogs] = await Promise.all([
        database.exercises.toArray(),
        database.workoutLogs.toArray(),
      ]);
      const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));
      const progress = evaluateBlockProgress({
        block,
        logs: allLogs,
        profileId,
        nowMs,
      });

      const decisionKind: BlockDecisionRecord['kind'] =
        proposal.kind === 'deload_suggestion' || proposal.kind === 'deload_complete'
          ? 'deload'
          : proposal.kind === 'phase_transition'
            ? 'phase_transition'
            : 'adaptation';

      if (action === 'decline' || action === 'alternative_low_sleep') {
        const decision: BlockDecisionRecord = {
          id: `bdec_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: nowMs,
          kind: decisionKind,
          outcome: action === 'decline' ? 'declined' : 'alternative_low_sleep',
          summary:
            action === 'alternative_low_sleep'
              ? en
                ? 'Chose single light session instead of deload cycle'
                : 'Einzelne leichtere Einheit statt Deload-Zyklus gewählt'
              : proposal.headline,
          atCompletedSessions: progress.completedSessions,
        };
        await database.plans.put({
          ...plan,
          activeBlock: {
            ...block,
            decisions: [...block.decisions, decision],
          },
          updatedAt: nowMs,
        });
        return;
      }

      // action === 'accept'
      if (proposal.kind === 'block_complete') {
        const closed = closeBlockState({
          block,
          reason: 'completed',
          planRevision: plan.revision || 1,
          units: plan.units,
          progressionDefaults: plan.progressionDefaults,
          nowMs,
          lang,
        });
        await database.plans.put({
          ...plan,
          activeBlock: undefined,
          blockHistory: [...(plan.blockHistory ?? []), closed],
          updatedAt: nowMs,
        });
        result = { applied: true, chooseLowSleep: false, blockCompleted: true };
        return;
      }

      const applied = applyProposedChangesToPlan({
        units: plan.units,
        progressionDefaults: plan.progressionDefaults,
        changes: proposal.changes,
        selectedIds: selectedChangeIds,
        exercisesMap,
      });

      if (proposal.allowPartialSelection && applied.appliedChanges.length === 0) {
        const declinedDecision: BlockDecisionRecord = {
          id: `bdec_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: nowMs,
          kind: decisionKind,
          outcome: 'declined',
          summary: proposal.headline,
          atCompletedSessions: progress.completedSessions,
        };
        await database.plans.put({
          ...plan,
          activeBlock: {
            ...block,
            decisions: [...block.decisions, declinedDecision],
          },
          updatedAt: nowMs,
        });
        return;
      }

      const nextRevision = (plan.revision || 1) + 1;
      let snapshots = [...block.snapshots];
      let preDeloadSnapshotId = block.preDeloadSnapshotId;

      if (proposal.kind === 'deload_suggestion') {
        // Capture authoritative pre-deload baseline snapshot before entering deload
        const baselineSnap = createBlockSnapshot({
          planRevision: plan.revision || 1,
          createdAt: nowMs - 1,
          trigger: 'manual_edit',
          phase: block.currentPhase,
          label: en ? 'Pre-deload baseline' : 'Stand vor Erholungsphase',
          progressionDefaults: plan.progressionDefaults,
          units: plan.units,
        });
        const lastSnap = snapshots[snapshots.length - 1];
        const sameAsLast =
          lastSnap &&
          lastSnap.phase !== 'deload' &&
          JSON.stringify(lastSnap.units) === JSON.stringify(plan.units) &&
          JSON.stringify(lastSnap.progressionDefaults ?? null) ===
            JSON.stringify(plan.progressionDefaults ?? null);
        if (sameAsLast) {
          preDeloadSnapshotId = lastSnap.id;
        } else {
          snapshots = [...snapshots, baselineSnap];
          preDeloadSnapshotId = baselineSnap.id;
        }
      }

      const trigger =
        proposal.kind === 'deload_suggestion'
          ? 'deload_start'
          : proposal.kind === 'deload_complete'
            ? 'deload_end'
            : proposal.kind === 'phase_transition'
              ? 'phase_transition'
              : 'adaptation_applied';

      const nextPhase = proposal.nextPhase ?? block.currentPhase;
      const snapLabel =
        proposal.kind === 'deload_suggestion'
          ? en
            ? 'Recovery phase started'
            : 'Erholungsphase gestartet'
          : proposal.kind === 'deload_complete'
            ? en
              ? 'Regular volume restored'
              : 'Reguläres Volumen wiederhergestellt'
            : proposal.kind === 'phase_transition'
              ? en
                ? 'Intensification phase'
                : 'Intensivierungsphase'
              : en
                ? 'Block adaptation'
                : 'Block-Anpassung';

      const newSnap = createBlockSnapshot({
        planRevision: nextRevision,
        createdAt: nowMs,
        trigger,
        phase: nextPhase,
        label: snapLabel,
        note: applied.appliedChanges.map((c) => c.title).join(' · '),
        progressionDefaults: applied.progressionDefaults,
        units: applied.units,
      });
      snapshots = [...snapshots, newSnap];

      const decision: BlockDecisionRecord = {
        id: `bdec_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: nowMs,
        kind: decisionKind,
        outcome: 'accepted',
        summary: applied.appliedChanges.map((c) => `${c.title}: ${c.afterLabel}`).join(' · '),
        planRevisionAfter: nextRevision,
        atCompletedSessions: progress.completedSessions,
      };

      let updatedBlock: TrainingBlock = {
        ...block,
        currentPhase: nextPhase,
        snapshots,
        decisions: [...block.decisions, decision],
        ...(proposal.kind === 'deload_suggestion'
          ? {
              deloadTargetSessions: block.sessionsPerCycle,
              deloadStartedAt: nowMs,
              deloadStartedAtSession: progress.completedSessions,
              preDeloadSnapshotId,
            }
          : {}),
        ...(proposal.kind === 'deload_complete'
          ? {
              deloadTargetSessions: undefined,
              deloadStartedAt: undefined,
              deloadStartedAtSession: undefined,
              preDeloadSnapshotId: undefined,
            }
          : {}),
      };

      if (proposal.kind === 'deload_complete' && completeBlockAfterDeload) {
        const closed = closeBlockState({
          block: updatedBlock,
          reason: 'completed',
          planRevision: nextRevision,
          units: applied.units,
          progressionDefaults: applied.progressionDefaults,
          nowMs,
          lang,
        });
        await database.plans.put({
          ...plan,
          revision: nextRevision,
          units: applied.units,
          progressionDefaults: applied.progressionDefaults,
          activeBlock: undefined,
          blockHistory: [...(plan.blockHistory ?? []), closed],
          updatedAt: nowMs,
        });
        await database.templates.clear();
        await database.templates.bulkPut(applied.units);
        result = { applied: true, chooseLowSleep: false, blockCompleted: true };
        return;
      }

      await database.plans.put({
        ...plan,
        revision: nextRevision,
        units: applied.units,
        progressionDefaults: applied.progressionDefaults,
        activeBlock: updatedBlock,
        updatedAt: nowMs,
      });
      await database.templates.clear();
      await database.templates.bulkPut(applied.units);
      result = { applied: true, chooseLowSleep: false, blockCompleted: false };
    },
  );

  if (result.applied || action === 'decline' || action === 'alternative_low_sleep') {
    markLocalStateDirty(nowMs);
  }
  return result;
}

export async function startManualDeloadOnActiveBlock(params?: {
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<boolean> {
  const nowMs = params?.nowMs ?? Date.now();
  const lang = params?.lang ?? 'de';
  const database = params?.database ?? db;

  const settings = await database.settings.get('app');
  const profile = settings?.activeProfileId
    ? await database.profiles.get(settings.activeProfileId)
    : await database.profiles.toCollection().first();
  if (!profile) return false;
  const plan =
    (profile.activePlanId ? await database.plans.get(profile.activePlanId) : undefined) ??
    (await database.plans.where('profileId').equals(profile.id).toArray()).find(
      (p) => p.status === 'active',
    );
  if (!plan?.activeBlock || plan.activeBlock.status !== 'active') return false;
  if (plan.activeBlock.currentPhase === 'deload') return false;

  const allExercises = await database.exercises.toArray();
  const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));
  const deloadPresc = buildDeloadPrescription({
    units: plan.units,
    progressionDefaults: plan.progressionDefaults,
    exercisesMap,
    lang,
  });

  const res = await commitBlockProposalDecision({
    proposal: {
      kind: 'deload_suggestion',
      headline: lang === 'en' ? 'Manual recovery phase' : 'Manuelle Erholungsphase',
      why: lang === 'en' ? 'Started manually' : 'Manuell gestartet',
      scienceNote: '',
      changes: deloadPresc.changes,
      nextPhase: 'deload',
      allowPartialSelection: false,
    },
    action: 'accept',
    nowMs,
    lang,
    database,
  });
  return res.applied;
}

export async function endDeloadEarlyOnActiveBlock(params?: {
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<boolean> {
  const nowMs = params?.nowMs ?? Date.now();
  const lang = params?.lang ?? 'de';
  const database = params?.database ?? db;

  const settings = await database.settings.get('app');
  const profile = settings?.activeProfileId
    ? await database.profiles.get(settings.activeProfileId)
    : await database.profiles.toCollection().first();
  if (!profile) return false;
  const plan =
    (profile.activePlanId ? await database.plans.get(profile.activePlanId) : undefined) ??
    (await database.plans.where('profileId').equals(profile.id).toArray()).find(
      (p) => p.status === 'active',
    );
  if (!plan?.activeBlock || plan.activeBlock.currentPhase !== 'deload') return false;

  const allExercises = await database.exercises.toArray();
  const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));
  const restoration = buildPreDeloadRestoration({
    block: plan.activeBlock,
    currentUnits: plan.units,
    exercisesMap,
    lang,
  });

  const res = await commitBlockProposalDecision({
    proposal: {
      kind: 'deload_complete',
      headline:
        lang === 'en' ? 'End recovery phase early' : 'Erholungsphase vorzeitig beenden',
      why: lang === 'en' ? 'Ended early by user' : 'Manuell beendet',
      scienceNote: '',
      changes: restoration.changes,
      nextPhase: 'accumulation',
      allowPartialSelection: false,
    },
    action: 'accept',
    nowMs,
    lang,
    database,
  });
  return res.applied;
}

export async function extendActiveBlock(params?: {
  additionalCycles?: number;
  additionalSessions?: number;
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<TrainingBlock | null> {
  const nowMs = params?.nowMs ?? Date.now();
  const lang = params?.lang ?? 'de';
  const en = lang === 'en';
  const database = params?.database ?? db;
  let updated: TrainingBlock | null = null;

  await database.transaction(
    'rw',
    [
      database.settings,
      database.profiles,
      database.plans,
      database.templates,
      database.exercises,
      database.workoutLogs,
    ],
    async () => {
      const resolved = await resolveActivePlanInTx(database);
      if (!resolved?.plan.activeBlock || resolved.plan.activeBlock.status !== 'active') return;
      const { profileId, plan } = resolved;
      const block = plan.activeBlock!;
      const [allExercises, allLogs] = await Promise.all([
        database.exercises.toArray(),
        database.workoutLogs.toArray(),
      ]);
      const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));
      const progress = evaluateBlockProgress({ block, logs: allLogs, profileId, nowMs });

      const addSessions =
        params?.additionalSessions && params.additionalSessions > 0
          ? Math.round(params.additionalSessions)
          : Math.max(1, params?.additionalCycles ?? 1) * Math.max(1, block.sessionsPerCycle);

      const baseTarget = Math.max(block.targetSessions, progress.completedSessions);
      const nextTargetSessions = Math.min(80, baseTarget + addSessions);
      const nextPlannedWeeks = Math.max(
        block.plannedWeeks,
        Math.round(nextTargetSessions / Math.max(1, block.sessionsPerCycle)),
      );

      let nextUnits = plan.units;
      let nextDefaults = plan.progressionDefaults;
      let nextRevision = plan.revision || 1;
      let nextPhase = block.currentPhase;
      let snapshots = [...block.snapshots];
      let clearDeloadFields = false;

      // If extending while inside a deload, restore regular volume first so extra sessions aren't stuck in deload.
      if (block.currentPhase === 'deload') {
        const restored = buildPreDeloadRestoration({
          block,
          currentUnits: plan.units,
          exercisesMap,
          lang,
        });
        nextUnits = restored.restoredUnits;
        nextDefaults = restored.restoredDefaults;
        nextRevision += 1;
        nextPhase =
          block.phaseMode === 'accumulate_intensify' &&
          progress.completedSessions >= Math.round(nextTargetSessions * 0.58)
            ? 'intensification'
            : 'accumulation';
        snapshots = [
          ...snapshots,
          createBlockSnapshot({
            planRevision: nextRevision,
            createdAt: nowMs,
            trigger: 'block_extended',
            phase: nextPhase,
            label: en ? 'Extended & regular volume restored' : 'Verlängert & Normalvolumen aktiv',
            progressionDefaults: nextDefaults,
            units: nextUnits,
          }),
        ];
        clearDeloadFields = true;
      }

      const decision: BlockDecisionRecord = {
        id: `bdec_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: nowMs,
        kind: 'extension',
        outcome: 'accepted',
        summary: en
          ? `+${addSessions} sessions (new target: ${nextTargetSessions})`
          : `+${addSessions} Einheiten (neues Ziel: ${nextTargetSessions})`,
        planRevisionAfter: nextRevision,
        atCompletedSessions: progress.completedSessions,
      };

      updated = {
        ...block,
        currentPhase: nextPhase,
        targetSessions: nextTargetSessions,
        plannedWeeks: nextPlannedWeeks,
        snapshots,
        decisions: [...block.decisions, decision],
        ...(clearDeloadFields
          ? {
              deloadTargetSessions: undefined,
              deloadStartedAt: undefined,
              deloadStartedAtSession: undefined,
              preDeloadSnapshotId: undefined,
            }
          : {}),
      };

      await database.plans.put({
        ...plan,
        revision: nextRevision,
        units: nextUnits,
        progressionDefaults: nextDefaults,
        activeBlock: updated,
        updatedAt: nowMs,
      });

      if (clearDeloadFields) {
        await database.templates.clear();
        await database.templates.bulkPut(nextUnits);
      }
    },
  );

  if (updated) markLocalStateDirty(nowMs);
  return updated;
}

export async function finishOrCancelActiveBlock(params: {
  mode: 'complete' | 'cancel';
  restorePreDeloadVolume?: boolean;
  nowMs?: number;
  lang?: 'de' | 'en';
  database?: GymDatabase;
}): Promise<TrainingBlock | null> {
  const {
    mode,
    restorePreDeloadVolume = true,
    nowMs = Date.now(),
    lang = 'de',
    database = db,
  } = params;
  let closedBlock: TrainingBlock | null = null;

  await database.transaction(
    'rw',
    [
      database.settings,
      database.profiles,
      database.plans,
      database.templates,
      database.exercises,
      database.workoutLogs,
    ],
    async () => {
      const resolved = await resolveActivePlanInTx(database);
      if (!resolved?.plan.activeBlock || resolved.plan.activeBlock.status !== 'active') return;
      const { profileId, plan } = resolved;
      const block = plan.activeBlock!;
      const [allExercises, allLogs] = await Promise.all([
        database.exercises.toArray(),
        database.workoutLogs.toArray(),
      ]);
      const exercisesMap = new Map<string, Exercise>(allExercises.map((e) => [e.id, e]));
      const progress = evaluateBlockProgress({ block, logs: allLogs, profileId, nowMs });

      let nextUnits = plan.units;
      let nextDefaults = cloneProgressionDefaults(plan.progressionDefaults);
      let nextRevision = plan.revision || 1;
      let didRestoreTemplates = false;

      if (block.currentPhase === 'deload' && restorePreDeloadVolume) {
        const restored = buildPreDeloadRestoration({
          block,
          currentUnits: plan.units,
          exercisesMap,
          lang,
        });
        nextUnits = restored.restoredUnits;
        nextDefaults = restored.restoredDefaults;
        nextRevision += 1;
        didRestoreTemplates = true;
      }

      const reason: NonNullable<TrainingBlock['endReason']> =
        mode === 'cancel'
          ? 'cancelled'
          : progress.isTargetReached
            ? 'completed'
            : 'manual_complete';

      closedBlock = closeBlockState({
        block,
        reason,
        planRevision: nextRevision,
        units: nextUnits,
        progressionDefaults: nextDefaults,
        nowMs,
        lang,
      });

      await database.plans.put({
        ...plan,
        revision: nextRevision,
        units: nextUnits,
        progressionDefaults: nextDefaults,
        activeBlock: undefined,
        blockHistory: [...(plan.blockHistory ?? []), closedBlock],
        updatedAt: nowMs,
      });

      if (didRestoreTemplates) {
        await database.templates.clear();
        await database.templates.bulkPut(nextUnits);
      }
    },
  );

  if (closedBlock) markLocalStateDirty(nowMs);
  return closedBlock;
}

export async function updateActiveBlockMetadata(params: {
  name?: string;
  goal?: BlockGoal;
  priorityMuscles?: BlockMuscleFocus[];
  recoveryPolicy?: BlockRecoveryPolicy;
  phaseMode?: BlockPhaseMode;
  targetSessions?: number;
  maxSessionMinutes?: number | null;
  nowMs?: number;
  database?: GymDatabase;
}): Promise<TrainingBlock | null> {
  const { nowMs = Date.now(), database = db } = params;
  let updated: TrainingBlock | null = null;

  await database.transaction(
    'rw',
    [database.settings, database.profiles, database.plans],
    async () => {
      const resolved = await resolveActivePlanInTx(database);
      if (!resolved?.plan.activeBlock || resolved.plan.activeBlock.status !== 'active') return;
      const { plan } = resolved;
      const block = plan.activeBlock!;

      const nextTarget =
        typeof params.targetSessions === 'number' && Number.isFinite(params.targetSessions)
          ? Math.max(4, Math.min(80, Math.round(params.targetSessions)))
          : block.targetSessions;

      updated = {
        ...block,
        ...(params.name !== undefined && params.name.trim()
          ? { name: params.name.trim() }
          : {}),
        ...(params.goal !== undefined ? { goal: params.goal } : {}),
        ...(params.priorityMuscles !== undefined
          ? { priorityMuscles: [...params.priorityMuscles.slice(0, 2)] }
          : {}),
        ...(params.recoveryPolicy !== undefined
          ? { recoveryPolicy: params.recoveryPolicy }
          : {}),
        ...(params.phaseMode !== undefined ? { phaseMode: params.phaseMode } : {}),
        targetSessions: nextTarget,
        plannedWeeks: Math.max(
          2,
          Math.round(nextTarget / Math.max(1, block.sessionsPerCycle)),
        ),
        ...(params.maxSessionMinutes === null
          ? { maxSessionMinutes: undefined }
          : typeof params.maxSessionMinutes === 'number' && params.maxSessionMinutes >= 15
            ? { maxSessionMinutes: Math.round(params.maxSessionMinutes) }
            : {}),
      };

      await database.plans.put({
        ...plan,
        activeBlock: updated,
        updatedAt: nowMs,
      });
    },
  );

  if (updated) markLocalStateDirty(nowMs);
  return updated;
}
