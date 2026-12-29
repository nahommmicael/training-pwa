import { fatigueOrder } from '../components/onboarding/coachPlan';
import { distinctSecondary } from '../../shared/atlas/data';
import { localizeExerciseName, localizeTemplateText } from '../i18n';
import type {
  BlockDecisionRecord,
  BlockGoal,
  BlockMuscleFocus,
  BlockPhaseMode,
  BlockPhaseType,
  BlockPlanSnapshot,
  BlockRecoveryPolicy,
  BlockSnapshotTrigger,
  Exercise,
  ExercisePreference,
  LoggedExerciseEntry,
  MuscleGroup,
  PlanProgressionDefaults,
  ProgressionConfig,
  ProgressionStrategy,
  TemplateSlot,
  TrainingBlock,
  TrainingPlan,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import {
  getHistoryForExercise,
  isRegularStrengthSession,
  selectExerciseHistory,
  validPerformance,
  withSessionMode,
} from './exerciseHistory';
import { getSwapRecommendations, sanitizeSlotAlternatives } from './exerciseSwap';
import {
  calculateE1Rm,
  DEFAULT_PROGRESSION_STRATEGY,
  evaluateExercisePlateau,
  formatWeight,
  referenceLoad,
} from './progression';
import type { MassUnit } from './weightUnits';
import { toLocalDateKey } from './schedule';
import { isLimitForTarget, isPrimaryWorking, summarizeRir, workingEntry } from './setDetails';
import { estimateWorkoutMinutes } from './workoutActions';

export const BLOCK_MUSCLE_ORDER: readonly BlockMuscleFocus[] = [
  'chest',
  'back',
  'shoulders',
  'arms',
  'quads',
  'glutes',
  'hamstrings',
  'core',
] as const;

export function muscleGroupToBlockFocus(muscle: MuscleGroup): BlockMuscleFocus {
  switch (muscle) {
    case 'chest':
    case 'chest_upper':
      return 'chest';
    case 'lats':
    case 'upper_back':
      return 'back';
    case 'front_delts':
    case 'side_delts':
    case 'rear_delts':
      return 'shoulders';
    case 'biceps':
    case 'triceps':
      return 'arms';
    case 'quads':
      return 'quads';
    case 'glutes':
    case 'adductors':
      return 'glutes';
    case 'hamstrings':
      return 'hamstrings';
    case 'abs':
    case 'calves':
      return 'core';
  }
}

export function blockFocusLabel(focus: BlockMuscleFocus, lang: 'de' | 'en' = 'de'): string {
  const en = lang === 'en';
  switch (focus) {
    case 'chest':
      return en ? 'Chest' : 'Brust';
    case 'back':
      return en ? 'Back' : 'Rücken';
    case 'shoulders':
      return en ? 'Shoulders' : 'Schultern';
    case 'arms':
      return en ? 'Arms' : 'Arme';
    case 'quads':
      return en ? 'Quads' : 'Quadrizeps';
    case 'glutes':
      return en ? 'Glutes' : 'Gesäß';
    case 'hamstrings':
      return en ? 'Hamstrings' : 'Beinrückseite';
    case 'core':
      return en ? 'Core & calves' : 'Core & Waden';
  }
}

export function blockGoalLabel(goal: BlockGoal, lang: 'de' | 'en' = 'de'): string {
  const en = lang === 'en';
  switch (goal) {
    case 'hypertrophy':
      return en ? 'Muscle growth' : 'Muskelaufbau';
    case 'priority_focus':
      return en ? 'Muscle specialization' : 'Schwerpunkt';
    case 'strength':
      return en ? 'Strength focus' : 'Grundkraft';
    case 'consistency':
      return en ? 'Steady foundation' : 'Konstanter Aufbau';
  }
}

export function blockGoalDescription(goal: BlockGoal, lang: 'de' | 'en' = 'de'): string {
  const en = lang === 'en';
  switch (goal) {
    case 'hypertrophy':
      return en
        ? 'Balanced hypertrophy across your plan with calm rep and load progression.'
        : 'Ausgewogener Muskelaufbau über deinen Plan mit kontrollierter Wdh.- und Laststeigerung.';
    case 'priority_focus':
      return en
        ? 'Prioritizes 1–2 muscle groups with targeted volume checks while keeping other lifts steady.'
        : 'Setzt den Fokus auf 1–2 Muskelgruppen und hält die übrigen Übungen stabil erholbar.';
    case 'strength':
      return en
        ? 'Emphasizes clean load progression and reserve on main lifts without excess fatigue.'
        : 'Fokus auf saubere Laststeigerung und Satzqualität bei Hauptübungen ohne unnötige Ermüdung.';
    case 'consistency':
      return en
        ? 'Simple, steady routine block without phase shifts — ideal for building momentum.'
        : 'Ruhiger, geradliniger Trainingsblock ohne Phasenwechsel – ideal für Konstanz und Technik.';
  }
}

export function blockPhaseLabel(phase: BlockPhaseType, lang: 'de' | 'en' = 'de'): string {
  const en = lang === 'en';
  switch (phase) {
    case 'accumulation':
      return en ? 'Build phase' : 'Aufbauphase';
    case 'intensification':
      return en ? 'Intensification' : 'Intensivierung';
    case 'deload':
      return en ? 'Recovery phase' : 'Erholungsphase';
  }
}

export function cloneWorkoutTemplates(units: readonly WorkoutTemplate[]): WorkoutTemplate[] {
  return units.map((u) => ({
    ...u,
    slots: u.slots.map((s) => ({
      ...s,
      alternativeExerciseIds: [...s.alternativeExerciseIds],
      ...(s.progression ? { progression: { ...s.progression } } : {}),
    })),
    ...(u.cardioBlocks
      ? {
          cardioBlocks: u.cardioBlocks.map((b) => ({
            ...b,
            ...(b.intervals ? { intervals: { ...b.intervals } } : {}),
          })),
        }
      : {}),
  }));
}

export function cloneProgressionDefaults(
  defaults?: PlanProgressionDefaults,
): PlanProgressionDefaults | undefined {
  if (!defaults) return undefined;
  const out: PlanProgressionDefaults = {};
  if (defaults.strategy) out.strategy = defaults.strategy;
  if (defaults.targetRir !== undefined) out.targetRir = defaults.targetRir;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function createBlockSnapshot(params: {
  planRevision: number;
  createdAt?: number;
  trigger: BlockSnapshotTrigger;
  phase: BlockPhaseType;
  label: string;
  note?: string;
  progressionDefaults?: PlanProgressionDefaults;
  units: readonly WorkoutTemplate[];
}): BlockPlanSnapshot {
  const createdAt = params.createdAt ?? Date.now();
  return {
    id: `bsnap_${params.planRevision}_${createdAt}_${Math.random().toString(36).slice(2, 6)}`,
    planRevision: params.planRevision,
    createdAt,
    trigger: params.trigger,
    phase: params.phase,
    label: params.label,
    ...(params.note ? { note: params.note } : {}),
    ...(params.progressionDefaults
      ? { progressionDefaults: cloneProgressionDefaults(params.progressionDefaults) }
      : {}),
    units: cloneWorkoutTemplates(params.units),
  };
}

export function recordManualEditOnActiveBlock(params: {
  plan: TrainingPlan;
  nextUnits: readonly WorkoutTemplate[];
  nextProgressionDefaults?: PlanProgressionDefaults;
  label?: string;
  nowMs?: number;
}): {
  revision: number;
  activeBlock?: TrainingBlock;
} {
  const { plan, nextUnits, nextProgressionDefaults, nowMs = Date.now() } = params;
  const activeBlock = plan.activeBlock;
  if (!activeBlock || activeBlock.status !== 'active') {
    return {
      revision: (plan.revision || 1) + 1,
      activeBlock: plan.activeBlock,
    };
  }

  const lastSnap = activeBlock.snapshots[activeBlock.snapshots.length - 1];
  // Coalesce rapid back-to-back manual slot tweaks within 60 seconds so drag-sorting doesn't bloat snapshots.
  const canCoalesce =
    lastSnap &&
    lastSnap.trigger === 'manual_edit' &&
    Math.abs(nowMs - lastSnap.createdAt) <= 60_000;

  if (canCoalesce) {
    const updatedSnap: BlockPlanSnapshot = {
      ...lastSnap,
      createdAt: nowMs,
      progressionDefaults: cloneProgressionDefaults(nextProgressionDefaults),
      units: cloneWorkoutTemplates(nextUnits),
    };
    return {
      revision: plan.revision || 1,
      activeBlock: {
        ...activeBlock,
        snapshots: [...activeBlock.snapshots.slice(0, -1), updatedSnap],
      },
    };
  }

  const nextRevision = (plan.revision || 1) + 1;
  const snap = createBlockSnapshot({
    planRevision: nextRevision,
    createdAt: nowMs,
    trigger: 'manual_edit',
    phase: activeBlock.currentPhase,
    label: params.label ?? 'Manuelle Plananpassung',
    progressionDefaults: nextProgressionDefaults,
    units: nextUnits,
  });

  return {
    revision: nextRevision,
    activeBlock: {
      ...activeBlock,
      snapshots: [...activeBlock.snapshots, snap],
    },
  };
}

export function closeBlockState(params: {
  block: TrainingBlock;
  reason: NonNullable<TrainingBlock['endReason']>;
  planRevision: number;
  units: readonly WorkoutTemplate[];
  progressionDefaults?: PlanProgressionDefaults;
  nowMs?: number;
  lang?: 'de' | 'en';
}): TrainingBlock {
  const {
    block,
    reason,
    planRevision,
    units,
    progressionDefaults,
    nowMs = Date.now(),
    lang = 'de',
  } = params;
  const en = lang === 'en';
  const status: TrainingBlock['status'] =
    reason === 'completed' || reason === 'manual_complete' ? 'completed' : 'cancelled';
  const endedDateKey = toLocalDateKey(new Date(nowMs));
  const lastSnap = block.snapshots[block.snapshots.length - 1];
  const needsFinalSnap = !lastSnap || lastSnap.planRevision !== planRevision;
  const finalLabel =
    status === 'completed'
      ? en
        ? 'Block completed'
        : 'Block abgeschlossen'
      : en
        ? 'Block ended'
        : 'Block beendet';

  const snapshots = needsFinalSnap
    ? [
        ...block.snapshots,
        createBlockSnapshot({
          planRevision,
          createdAt: nowMs,
          trigger: 'block_closed',
          phase: block.currentPhase,
          label: finalLabel,
          progressionDefaults,
          units,
        }),
      ]
    : block.snapshots;

  return {
    ...block,
    status,
    endReason: reason,
    endedAt: nowMs,
    endedDateKey,
    endPlanRevision: planRevision,
    snapshots,
  };
}

/**
 * Fractional weekly volume model (Pelland et al., 2024/2025; Schoenfeld et al., 2017):
 * - Primary muscle focus counts 1.0× targetSets.
 * - Distinct secondary muscle focus counts 0.5× targetSets (deduplicated per focus bucket).
 * - Scales cleanly across rotating sequences (`sessionsPerWeek / units.length`).
 */
export function computePlannedWeeklyFocusVolume(params: {
  units: readonly WorkoutTemplate[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  sessionsPerWeek?: number;
}): Record<BlockMuscleFocus, { direct: number; fractional: number }> {
  const { units, exercisesMap } = params;
  const out = Object.fromEntries(
    BLOCK_MUSCLE_ORDER.map((f) => [f, { direct: 0, fractional: 0 }]),
  ) as Record<BlockMuscleFocus, { direct: number; fractional: number }>;

  if (units.length === 0) return out;
  const sessionsPerWeek =
    params.sessionsPerWeek !== undefined && Number.isFinite(params.sessionsPerWeek) && params.sessionsPerWeek > 0
      ? params.sessionsPerWeek
      : units.length;
  const cycleScale = sessionsPerWeek / units.length;

  for (const unit of units) {
    for (const slot of unit.slots) {
      const ex = exercisesMap.get(slot.primaryExerciseId);
      if (!ex || !Number.isFinite(slot.targetSets) || slot.targetSets <= 0) continue;
      const sets = slot.targetSets;
      const primaryFocus = muscleGroupToBlockFocus(ex.primaryMuscle);
      if (!out[primaryFocus]) continue;
      out[primaryFocus].direct += sets;
      out[primaryFocus].fractional += sets;

      // Imported/custom catalogue values can be unrecognized at runtime.
      for (const secFocus of distinctSecondary(primaryFocus, (ex.secondaryMuscles ?? []).map(muscleGroupToBlockFocus))) {
        if (!out[secFocus]) continue;
        out[secFocus].fractional += sets * 0.5;
      }
    }
  }

  for (const focus of BLOCK_MUSCLE_ORDER) {
    out[focus] = {
      direct: Math.round(out[focus].direct * cycleScale * 10) / 10,
      fractional: Math.round(out[focus].fractional * cycleScale * 10) / 10,
    };
  }
  return out;
}

export function isStrengthWorkoutLog(log: WorkoutLog): boolean {
  if (log.templateId === 'cardio_standalone') return false;
  return log.entries.length > 0 && log.totalSets > 0;
}

export function getLogsForBlock(
  block: TrainingBlock,
  logs: readonly WorkoutLog[],
  profileId?: string,
): WorkoutLog[] {
  return logs
    .filter((log) => {
      if (!isStrengthWorkoutLog(log)) return false;
      if (profileId && log.profileId && log.profileId !== profileId) return false;
      if (log.blockId) return log.blockId === block.id;
      // Fallback for sessions started before block start or imported without blockId:
      // only match logs logged on the same plan strictly within the block's active window.
      if (log.planId && log.planId !== block.planId) return false;
      if (log.startedAt < block.startedAt) return false;
      if (block.endedAt && log.finishedAt > block.endedAt) return false;
      return true;
    })
    .sort((a, b) => a.finishedAt - b.finishedAt);
}

export function resolveSnapshotForRevision(
  block: TrainingBlock,
  planRevision?: number,
): BlockPlanSnapshot | undefined {
  if (block.snapshots.length === 0) return undefined;
  if (planRevision === undefined) return block.snapshots[0];
  let matched: BlockPlanSnapshot | undefined;
  for (const snap of block.snapshots) {
    if (snap.planRevision <= planRevision) {
      matched = snap;
    }
  }
  return matched ?? block.snapshots[0];
}

export interface BlockProgressSummary {
  blockLogs: WorkoutLog[];
  workingLogs: WorkoutLog[];
  deloadLogs: WorkoutLog[];
  currentDeloadLogs: WorkoutLog[];
  completedSessions: number;
  targetSessions: number;
  remainingSessions: number;
  progressRatio: number;
  currentCycle: number;
  totalCycles: number;
  regularSessionsCount: number;
  deloadCompletedSessions: number;
  deloadTargetSessions: number;
  isDeloadFinished: boolean;
  isTargetReached: boolean;
  daysElapsed: number;
  daysSinceLastSession: number | null;
  hasUnplannedBreak: boolean;
}

export function evaluateBlockProgress(params: {
  block: TrainingBlock;
  logs: readonly WorkoutLog[];
  profileId?: string;
  nowMs?: number;
}): BlockProgressSummary {
  const { block, logs, profileId, nowMs = Date.now() } = params;
  const blockLogs = getLogsForBlock(block, logs, profileId);
  const workingLogs = blockLogs.filter(
    (l) => !l.deloadMode && l.blockPhase !== 'deload',
  );
  const deloadLogs = blockLogs.filter(
    (l) => Boolean(l.deloadMode || l.blockPhase === 'deload'),
  );
  const currentDeloadAnchor = block.deloadStartedAt ?? block.startedAt;
  const currentDeloadLogs =
    block.currentPhase === 'deload'
      ? deloadLogs.filter((l) => l.finishedAt >= currentDeloadAnchor)
      : [];

  const completedSessions = workingLogs.length;
  const targetSessions = Math.max(1, block.targetSessions);
  const remainingSessions = Math.max(0, targetSessions - completedSessions);
  const progressRatio = Math.min(1, completedSessions / targetSessions);
  const perCycle = Math.max(1, block.sessionsPerCycle);
  const totalCycles = Math.max(1, Math.ceil(targetSessions / perCycle));
  const currentCycle = Math.min(
    totalCycles,
    Math.floor(completedSessions / perCycle) + 1,
  );

  const regularSessionsCount = workingLogs.filter((log) =>
    log.entries.some((entry) => isRegularStrengthSession(withSessionMode(entry, log))),
  ).length;

  const deloadTargetSessions = Math.max(1, block.deloadTargetSessions ?? perCycle);
  const deloadCompletedSessions = currentDeloadLogs.length;
  const isDeloadFinished =
    block.currentPhase === 'deload' && deloadCompletedSessions >= deloadTargetSessions;
  const isTargetReached = completedSessions >= targetSessions;

  const endRef = block.endedAt ?? nowMs;
  const daysElapsed = Math.max(0, Math.floor((endRef - block.startedAt) / 86_400_000));
  const latestLog = blockLogs[blockLogs.length - 1];
  const daysSinceLastSession = latestLog
    ? Math.max(0, Math.floor((nowMs - latestLog.finishedAt) / 86_400_000))
    : null;
  const hasUnplannedBreak =
    block.status === 'active' &&
    daysSinceLastSession !== null &&
    daysSinceLastSession >= 10;

  return {
    blockLogs,
    workingLogs,
    deloadLogs,
    currentDeloadLogs,
    completedSessions,
    targetSessions,
    remainingSessions,
    progressRatio,
    currentCycle,
    totalCycles,
    regularSessionsCount,
    deloadCompletedSessions,
    deloadTargetSessions,
    isDeloadFinished,
    isTargetReached,
    daysElapsed,
    daysSinceLastSession,
    hasUnplannedBreak,
  };
}

export type BlockChangeMutation =
  | {
      type: 'slot_sets';
      unitId: string;
      slotId: string;
      nextSets: number;
    }
  | {
      type: 'slot_reps_and_progression';
      unitId: string;
      slotId: string;
      minReps: number;
      maxReps: number;
      progression?: ProgressionConfig;
    }
  | {
      type: 'slot_swap_exercise';
      unitId: string;
      slotId: string;
      nextExerciseId: string;
    }
  | {
      type: 'plan_progression_defaults';
      nextDefaults?: PlanProgressionDefaults;
    }
  | {
      type: 'replace_all_units';
      nextUnits: WorkoutTemplate[];
      nextDefaults?: PlanProgressionDefaults;
    };

export interface BlockProposedChange {
  id: string;
  category: 'volume' | 'intensity' | 'exercise' | 'deload' | 'restore';
  title: string;
  unitCode?: string;
  beforeLabel: string;
  afterLabel: string;
  reason: string;
  minutesDelta?: number;
  selectable: boolean;
  defaultSelected: boolean;
  mutation: BlockChangeMutation;
}

export type BlockProposalKind =
  | 'deload_complete'
  | 'block_complete'
  | 'deload_suggestion'
  | 'phase_transition'
  | 'adaptation';

export interface BlockProposal {
  kind: BlockProposalKind;
  headline: string;
  why: string;
  scienceNote: string;
  uncertaintyNote?: string;
  changes: BlockProposedChange[];
  nextPhase?: BlockPhaseType;
  /** True when user can toggle individual changes in `changes`. */
  allowPartialSelection: boolean;
}

export type BlockAdvisoryState =
  | 'collecting_data'
  | 'paused_break'
  | 'contradictory_hold'
  | 'on_track'
  | 'proposal_ready';

export interface BlockEvaluationResult {
  progress: BlockProgressSummary;
  plannedWeeklyVolume: Record<BlockMuscleFocus, { direct: number; fractional: number }>;
  advisoryState: BlockAdvisoryState;
  headline: string;
  detail: string;
  proposal: BlockProposal | null;
}

/**
 * Computes a recovery/deload prescription from regular plan units:
 * - Reduces working sets by ~33–45% while keeping movement familiarity & frequency stable
 *   (Bell et al., 2023 Delphi consensus; Coleman et al., 2024 PeerJ RCT).
 * - Sets plan-level target RIR to 3 (and `startWorkoutFromTemplate` applies ~90% deload load).
 */
export function buildDeloadPrescription(params: {
  units: readonly WorkoutTemplate[];
  progressionDefaults?: PlanProgressionDefaults;
  exercisesMap: ReadonlyMap<string, Exercise>;
  lang?: 'de' | 'en';
}): {
  deloadUnits: WorkoutTemplate[];
  deloadDefaults: PlanProgressionDefaults;
  changes: BlockProposedChange[];
} {
  const { units, progressionDefaults, exercisesMap, lang = 'de' } = params;
  const en = lang === 'en';

  const deloadUnits = cloneWorkoutTemplates(units).map((unit) => {
    const nextSlots = unit.slots.map((slot, idx) => {
      const isMainFirst = idx === 0 && fatigueOrder(slot.primaryExerciseId) === 0;
      const nextSets =
        slot.targetSets >= 4
          ? 2
          : slot.targetSets === 3
            ? 2
            : slot.targetSets === 2
              ? isMainFirst
                ? 2
                : 1
              : 1;
      return {
        ...slot,
        targetSets: nextSets,
        ...(slot.progression
          ? {
              progression: {
                ...slot.progression,
                targetRir: Math.max(3, slot.progression.targetRir ?? 3),
              },
            }
          : {}),
      };
    });
    return {
      ...unit,
      slots: nextSlots,
      estimatedMinutes: estimateWorkoutMinutes(
        nextSlots,
        'normal',
        exercisesMap as Map<string, Exercise>,
        unit.cardioBlocks,
      ),
    };
  });

  const deloadDefaults: PlanProgressionDefaults = {
    ...(progressionDefaults?.strategy ? { strategy: progressionDefaults.strategy } : {}),
    targetRir: 3,
  };

  const unitSummaries = units.map((beforeUnit, idx) => {
    const afterUnit = deloadUnits[idx];
    const beforeSets = beforeUnit.slots.reduce((s, x) => s + x.targetSets, 0);
    const afterSets = afterUnit.slots.reduce((s, x) => s + x.targetSets, 0);
    const beforeMin = estimateWorkoutMinutes(
      beforeUnit.slots,
      'normal',
      exercisesMap as Map<string, Exercise>,
      beforeUnit.cardioBlocks,
    );
    const afterMin = afterUnit.estimatedMinutes;
    return {
      code: localizeTemplateText(beforeUnit.code, lang),
      beforeSets,
      afterSets,
      minutesDelta: afterMin - beforeMin,
    };
  });

  const totalBefore = unitSummaries.reduce((s, u) => s + u.beforeSets, 0);
  const totalAfter = unitSummaries.reduce((s, u) => s + u.afterSets, 0);

  const changes: BlockProposedChange[] = [
    {
      id: 'deload_all_units',
      category: 'deload',
      title: en
        ? 'Recovery cycle across all workouts'
        : 'Erholungszyklus für alle Einheiten',
      beforeLabel: en
        ? `${totalBefore} sets/cycle · normal working load`
        : `${totalBefore} Sätze/Zyklus · reguläre Arbeitslast`,
      afterLabel: en
        ? `${totalAfter} sets/cycle · ~90% load · Target RIR 3`
        : `${totalAfter} Sätze/Zyklus · ~90 % Last · Ziel-RIR 3`,
      reason: unitSummaries
        .map((u) => `${u.code}: ${u.beforeSets} → ${u.afterSets} ${en ? 'sets' : 'Sätze'}`)
        .join(' · '),
      minutesDelta:
        unitSummaries.length > 0
          ? Math.round(
              unitSummaries.reduce((s, u) => s + u.minutesDelta, 0) / unitSummaries.length,
            )
          : 0,
      selectable: false,
      defaultSelected: true,
      mutation: {
        type: 'replace_all_units',
        nextUnits: deloadUnits,
        nextDefaults: deloadDefaults,
      },
    },
  ];

  return { deloadUnits, deloadDefaults, changes };
}

/**
 * Restores pre-deload sets, rep ranges, and progression defaults from the saved pre-deload snapshot
 * while preserving any permanent exercise swaps the user deliberately performed during the deload.
 */
export function buildPreDeloadRestoration(params: {
  block: TrainingBlock;
  currentUnits: readonly WorkoutTemplate[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  lang?: 'de' | 'en';
}): {
  restoredUnits: WorkoutTemplate[];
  restoredDefaults: PlanProgressionDefaults | undefined;
  changes: BlockProposedChange[];
} {
  const { block, currentUnits, exercisesMap, lang = 'de' } = params;
  const en = lang === 'en';
  const preSnap =
    (block.preDeloadSnapshotId
      ? block.snapshots.find((s) => s.id === block.preDeloadSnapshotId)
      : undefined) ??
    [...block.snapshots]
      .reverse()
      .find((s) => s.phase !== 'deload' && s.trigger !== 'deload_start') ??
    block.snapshots[0];

  if (!preSnap) {
    return {
      restoredUnits: cloneWorkoutTemplates(currentUnits),
      restoredDefaults: undefined,
      changes: [],
    };
  }

  const currentByUnitId = new Map(currentUnits.map((u) => [u.id, u]));
  const restoredUnits = cloneWorkoutTemplates(preSnap.units).map((snapUnit) => {
    const liveUnit = currentByUnitId.get(snapUnit.id);
    if (!liveUnit) return snapUnit;
    const liveSlotsById = new Map(liveUnit.slots.map((s) => [s.slotId, s]));
    const mergedSlots = snapUnit.slots.map((snapSlot) => {
      const liveSlot = liveSlotsById.get(snapSlot.slotId);
      if (!liveSlot) return snapSlot;
      // Preserve intentional permanent exercise swap if exercise changed during deload.
      const swappedDuringDeload = liveSlot.primaryExerciseId !== snapSlot.primaryExerciseId;
      return {
        ...snapSlot,
        ...(swappedDuringDeload
          ? {
              primaryExerciseId: liveSlot.primaryExerciseId,
              alternativeExerciseIds: [...liveSlot.alternativeExerciseIds],
            }
          : {}),
      };
    });
    return {
      ...snapUnit,
      slots: mergedSlots,
      estimatedMinutes: estimateWorkoutMinutes(
        mergedSlots,
        'normal',
        exercisesMap as Map<string, Exercise>,
        snapUnit.cardioBlocks,
      ),
    };
  });

  const restoredDefaults = cloneProgressionDefaults(preSnap.progressionDefaults);
  const currentTotalSets = currentUnits.reduce(
    (sum, u) => sum + u.slots.reduce((s, x) => s + x.targetSets, 0),
    0,
  );
  const restoredTotalSets = restoredUnits.reduce(
    (sum, u) => sum + u.slots.reduce((s, x) => s + x.targetSets, 0),
    0,
  );

  const rirLabel =
    typeof restoredDefaults?.targetRir === 'number'
      ? `RIR ${restoredDefaults.targetRir}`
      : en
        ? 'normal progression'
        : 'reguläre Progression';

  const changes: BlockProposedChange[] = [
    {
      id: 'restore_pre_deload',
      category: 'restore',
      title: en ? 'Restore regular training volume' : 'Reguläres Trainingsvolumen wiederherstellen',
      beforeLabel: en
        ? `${currentTotalSets} sets/cycle · Recovery phase`
        : `${currentTotalSets} Sätze/Zyklus · Erholungsphase`,
      afterLabel: en
        ? `${restoredTotalSets} sets/cycle · ${rirLabel}`
        : `${restoredTotalSets} Sätze/Zyklus · ${rirLabel}`,
      reason: en
        ? 'Your pre-deload sets and working weights resume without losing deload history.'
        : 'Deine bisherigen Sätze und regulären Arbeitsgewichte greifen wieder nahtlos.',
      selectable: false,
      defaultSelected: true,
      mutation: {
        type: 'replace_all_units',
        nextUnits: restoredUnits,
        nextDefaults: restoredDefaults,
      },
    },
  ];

  return { restoredUnits, restoredDefaults, changes };
}

export function applyProposedChangesToPlan(params: {
  units: readonly WorkoutTemplate[];
  progressionDefaults?: PlanProgressionDefaults;
  changes: readonly BlockProposedChange[];
  selectedIds?: ReadonlySet<string>;
  exercisesMap: ReadonlyMap<string, Exercise>;
}): {
  units: WorkoutTemplate[];
  progressionDefaults: PlanProgressionDefaults | undefined;
  appliedChanges: BlockProposedChange[];
} {
  const { changes, selectedIds, exercisesMap } = params;
  let nextUnits = cloneWorkoutTemplates(params.units);
  let nextDefaults = cloneProgressionDefaults(params.progressionDefaults);
  const appliedChanges: BlockProposedChange[] = [];

  for (const change of changes) {
    const isChosen =
      !change.selectable || !selectedIds ? true : selectedIds.has(change.id);
    if (!isChosen) continue;
    appliedChanges.push(change);

    const mut = change.mutation;
    if (mut.type === 'replace_all_units') {
      nextUnits = cloneWorkoutTemplates(mut.nextUnits);
      nextDefaults = cloneProgressionDefaults(mut.nextDefaults);
    } else if (mut.type === 'plan_progression_defaults') {
      nextDefaults = cloneProgressionDefaults(mut.nextDefaults);
    } else if (mut.type === 'slot_sets') {
      nextUnits = nextUnits.map((unit) => {
        if (unit.id !== mut.unitId) return unit;
        const slots = unit.slots.map((slot) =>
          slot.slotId === mut.slotId
            ? { ...slot, targetSets: Math.max(1, Math.min(6, mut.nextSets)) }
            : slot,
        );
        return {
          ...unit,
          slots,
          estimatedMinutes: estimateWorkoutMinutes(
            slots,
            'normal',
            exercisesMap as Map<string, Exercise>,
            unit.cardioBlocks,
          ),
        };
      });
    } else if (mut.type === 'slot_reps_and_progression') {
      nextUnits = nextUnits.map((unit) => {
        if (unit.id !== mut.unitId) return unit;
        const slots = unit.slots.map((slot) =>
          slot.slotId === mut.slotId
            ? {
                ...slot,
                minReps: mut.minReps,
                maxReps: mut.maxReps,
                ...(mut.progression !== undefined
                  ? { progression: mut.progression }
                  : {}),
              }
            : slot,
        );
        return {
          ...unit,
          slots,
          estimatedMinutes: estimateWorkoutMinutes(
            slots,
            'normal',
            exercisesMap as Map<string, Exercise>,
            unit.cardioBlocks,
          ),
        };
      });
    } else if (mut.type === 'slot_swap_exercise') {
      nextUnits = nextUnits.map((unit) => {
        if (unit.id !== mut.unitId) return unit;
        const slots = unit.slots.map((slot) => {
          if (slot.slotId !== mut.slotId) return slot;
          const prevPrimary = slot.primaryExerciseId;
          const nextAlts = sanitizeSlotAlternatives(
            mut.nextExerciseId,
            [prevPrimary, ...slot.alternativeExerciseIds],
            exercisesMap,
          );
          // Drop reference1RmKg when swapping to a different exercise (unsafe cross-lift 1RM).
          const cleanedProg = slot.progression
            ? (() => {
                const { reference1RmKg: _drop, ...rest } = slot.progression;
                return Object.keys(rest).length > 0 ? rest : undefined;
              })()
            : undefined;
          return {
            ...slot,
            primaryExerciseId: mut.nextExerciseId,
            alternativeExerciseIds: nextAlts,
            progression: cleanedProg,
          };
        });
        return {
          ...unit,
          slots,
          estimatedMinutes: estimateWorkoutMinutes(
            slots,
            'normal',
            exercisesMap as Map<string, Exercise>,
            unit.cardioBlocks,
          ),
        };
      });
    }
  }

  return { units: nextUnits, progressionDefaults: nextDefaults, appliedChanges };
}

function lastDecisionAtSessions(
  decisions: readonly BlockDecisionRecord[],
  kind: BlockDecisionRecord['kind'],
): number | null {
  const matching = decisions.filter((d) => d.kind === kind);
  if (matching.length === 0) return null;
  return Math.max(...matching.map((d) => d.atCompletedSessions));
}

export function evaluateBlockStatus(params: {
  plan: TrainingPlan;
  logs: readonly WorkoutLog[];
  exercises: readonly Exercise[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  excludedExerciseIds?: readonly string[];
  excludedMovements?: readonly string[];
  exercisePrefs?: readonly ExercisePreference[];
  userBodyweightKg?: number;
  sessionsPerWeek?: number;
  nowMs?: number;
  lang?: 'de' | 'en';
}): BlockEvaluationResult | null {
  const {
    plan,
    logs,
    exercises,
    exercisesMap,
    excludedExerciseIds,
    excludedMovements,
    exercisePrefs,
    userBodyweightKg = 80,
    nowMs = Date.now(),
    lang = 'de',
  } = params;
  const en = lang === 'en';
  const block = plan.activeBlock;
  if (!block || block.status !== 'active') return null;

  const sessionsPerWeek =
    params.sessionsPerWeek ??
    (plan.scheduleState.trainingWeekdays?.length ||
      block.sessionsPerCycle ||
      plan.units.length ||
      3);

  const plannedWeeklyVolume = computePlannedWeeklyFocusVolume({
    units: plan.units,
    exercisesMap,
    sessionsPerWeek,
  });

  const progress = evaluateBlockProgress({
    block,
    logs,
    profileId: plan.profileId,
    nowMs,
  });

  const perCycle = Math.max(1, block.sessionsPerCycle);

  // 1. Deload cycle completed -> offer clean restoration (or block finish if target was reached)
  if (block.currentPhase === 'deload' && progress.isDeloadFinished) {
    const restoration = buildPreDeloadRestoration({
      block,
      currentUnits: plan.units,
      exercisesMap,
      lang,
    });
    const finishToo = progress.isTargetReached;
    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'proposal_ready',
      headline: finishToo
        ? en
          ? 'Recovery phase & block complete'
          : 'Erholungsphase & Blockziel erreicht'
        : en
          ? 'Recovery phase complete'
          : 'Erholungsphase abgeschlossen',
      detail: finishToo
        ? en
          ? 'Restore your regular volume and wrap up or extend this block.'
          : 'Stelle dein reguläres Volumen wieder her und schließe den Block ab oder verlängere ihn.'
        : en
          ? 'Ready to restore your regular sets and working loads for the remaining block.'
          : 'Bereit, deine regulären Sätze und Arbeitsgewichte für den weiteren Block wiederherzustellen.',
      proposal: {
        kind: 'deload_complete',
        headline: finishToo
          ? en
            ? 'Finish recovery & complete block'
            : 'Erholung beenden & Block abschließen'
          : en
            ? 'Resume regular block volume'
            : 'Reguläres Blockvolumen fortsetzen',
        why: en
          ? `${progress.deloadCompletedSessions} of ${progress.deloadTargetSessions} recovery sessions completed.`
          : `${progress.deloadCompletedSessions} von ${progress.deloadTargetSessions} Erholungseinheiten abgeschlossen.`,
        scienceNote: en
          ? 'After a short volume deload, returning to regular working volume restores progressive stimulus without losing prior strength adaptations (Bell et al., 2023).'
          : 'Nach reduzierter Satzanzahl stellt die Rückkehr zum Normalvolumen den Aufbaureiz wieder her, während deine vorherigen Arbeitsgewichte erhalten bleiben (Bell et al., 2023).',
        changes: restoration.changes,
        nextPhase:
          block.phaseMode === 'accumulate_intensify' &&
          progress.completedSessions >= Math.round(block.targetSessions * 0.58)
            ? 'intensification'
            : 'accumulation',
        allowPartialSelection: false,
      },
    };
  }

  // Currently mid-deload -> calm status, never propose adaptations during deload!
  if (block.currentPhase === 'deload') {
    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'on_track',
      headline: en
        ? `Recovery phase · ${progress.deloadCompletedSessions}/${progress.deloadTargetSessions} sessions`
        : `Erholungsphase · ${progress.deloadCompletedSessions}/${progress.deloadTargetSessions} Einheiten`,
      detail: en
        ? 'Reduced sets and ~90% load with reserve. Your regular working weights remain saved.'
        : 'Reduzierte Sätze und ca. 90 % Last mit Reserve. Deine regulären Arbeitsgewichte bleiben geschützt.',
      proposal: null,
    };
  }

  // 2. Main target sessions reached -> Block completion or planned end-of-block recovery
  if (progress.isTargetReached) {
    const lastDeloadAt = lastDecisionAtSessions(block.decisions, 'deload');
    const wantPlannedEndDeload =
      block.recoveryPolicy === 'planned_end' &&
      progress.deloadLogs.length === 0 &&
      (lastDeloadAt === null || lastDeloadAt < progress.completedSessions);

    if (wantPlannedEndDeload) {
      const deloadPresc = buildDeloadPrescription({
        units: plan.units,
        progressionDefaults: plan.progressionDefaults,
        exercisesMap,
        lang,
      });
      return {
        progress,
        plannedWeeklyVolume,
        advisoryState: 'proposal_ready',
        headline: en
          ? 'Target sessions reached · Recovery phase ready'
          : 'Blockziel erreicht · Erholungsphase bereit',
        detail: en
          ? `${progress.completedSessions}/${progress.targetSessions} sessions done. Start your planned recovery cycle or finish directly.`
          : `${progress.completedSessions}/${progress.targetSessions} Einheiten erledigt. Geplanten Erholungszyklus starten oder Block direkt abschließen.`,
        proposal: {
          kind: 'deload_suggestion',
          headline: en
            ? 'Planned end-of-block recovery phase'
            : 'Geplante Erholungsphase zum Blockende',
          why: en
            ? `You completed all ${progress.targetSessions} working sessions and scheduled an optional recovery phase.`
            : `Du hast alle ${progress.targetSessions} Arbeitseinheiten absolviert und eine Erholungsphase am Blockende vorgemerkt.`,
          scienceNote: en
            ? 'A 1-cycle volume reduction (~35% fewer sets, higher RIR reserve) dissipates accumulated fatigue better than a full week off (Coleman et al., 2024; Bell et al., 2023).'
            : 'Ein kurzer Zyklus mit ~35 % weniger Sätzen und mehr Reserve baut Ermüdung gezielter ab als eine komplette Trainingspause (Coleman et al., 2024; Bell et al., 2023).',
          changes: deloadPresc.changes,
          nextPhase: 'deload',
          allowPartialSelection: false,
        },
      };
    }

    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'proposal_ready',
      headline: en
        ? `Block target reached (${progress.completedSessions}/${progress.targetSessions})`
        : `Blockziel erreicht (${progress.completedSessions}/${progress.targetSessions})`,
      detail: en
        ? 'Review your block summary, complete the block, or extend it by 1–2 cycles.'
        : 'Prüfe deine Block-Bilanz, schließe den Block ab oder verlängere ihn flexibel.',
      proposal: {
        kind: 'block_complete',
        headline: en ? 'Training block complete' : 'Trainingsblock abgeschlossen',
        why: en
          ? `${progress.completedSessions} of ${progress.targetSessions} planned workouts completed.`
          : `${progress.completedSessions} von ${progress.targetSessions} geplanten Einheiten absolviert.`,
        scienceNote: en
          ? 'Consistent progressive overload across a multi-week block builds the base for your next cycle (Plotkin et al., 2022; Moesgaard et al., 2022).'
          : 'Konstante Progression über mehrere Wochen bildet die verlässliche Basis für deinen nächsten Zyklus (Plotkin et al., 2022; Moesgaard et al., 2022).',
        changes: [],
        allowPartialSelection: false,
      },
    };
  }

  // 3. Guardrail: Unplanned break (>= 10 days since last workout) -> NO automatic overcorrection!
  if (progress.hasUnplannedBreak) {
    const pausedDays = progress.daysSinceLastSession ?? 10;
    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'paused_break',
      headline: en
        ? `Paused ${pausedDays} days · Plan kept intact`
        : `${pausedDays} Tage Pause · Plan bleibt stabil`,
      detail: en
        ? 'No automatic volume cuts after an unplanned break. Your session-based block resumes right where you left off (use Return mode on Home for your first session).'
        : 'Nach ungeplanter Trainingspause erfolgt keine automatische Überkorrektur am Plan. Dein Block zählt Einheiten und läuft nahtlos weiter (für den ersten Tag steht auf Home der Wiedereinstieg bereit).',
      proposal: null,
    };
  }

  // 4. Guardrail: Too little regular history in block -> NO premature adaptations!
  const minRegularRequired = Math.min(3, Math.max(2, block.targetSessions - 1));
  if (progress.regularSessionsCount < minRegularRequired) {
    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'collecting_data',
      headline: en
        ? `Building baseline (${progress.regularSessionsCount}/${minRegularRequired} regular sessions)`
        : `Datenbasis wächst (${progress.regularSessionsCount}/${minRegularRequired} reguläre Einheiten)`,
      detail: en
        ? 'OMUS waits for enough comparable regular working sets before suggesting volume, load, or exercise adjustments.'
        : 'OMUS wartet auf genügend vergleichbare Arbeitssätze, bevor Volumen-, Intensitäts- oder Übungsanpassungen vorgeschlagen werden.',
      proposal: null,
    };
  }

  // Analyze recent regular working logs in the block for fatigue, PRs, RIR, and plateaus
  const recentWindowLogs = progress.workingLogs.slice(-Math.max(4, perCycle * 2));
  const recentRegularLogs = recentWindowLogs.filter((l) =>
    l.entries.some((e) => isRegularStrengthSession(withSessionMode(e, l))),
  );

  let recentWorkingSetsCount = 0;
  let recentLimitSetsCount = 0;
  let recentRirLoggedSetsCount = 0;
  let recentPrEntriesCount = 0;

  for (const log of recentRegularLogs.slice(-Math.max(4, perCycle))) {
    for (const rawEntry of log.entries) {
      const entry = workingEntry(rawEntry);
      if (!isRegularStrengthSession(withSessionMode(entry, log))) continue;
      if (entry.isPr) recentPrEntriesCount += 1;
      for (const s of entry.sets.filter(validPerformance)) {
        recentWorkingSetsCount += 1;
        if (typeof s.rir === 'number') recentRirLoggedSetsCount += 1;
        if (isLimitForTarget(s, entry.targetRir)) recentLimitSetsCount += 1;
      }
    }
  }

  const recentLimitRatio =
    recentWorkingSetsCount > 0 ? recentLimitSetsCount / recentWorkingSetsCount : 0;
  const rirCoverageRatio =
    recentWorkingSetsCount > 0 ? recentRirLoggedSetsCount / recentWorkingSetsCount : 0;

  // Detect exercises regressing >= 5% in regular block logs vs earlier block best (strictly within the same device & rep-range context)
  const regressedExerciseIds = new Set<string>();
  const regressedExerciseNames: string[] = [];
  const e1ByContext = new Map<
    string,
    Array<{ exId: string; e1: number; minReps?: number; maxReps?: number }>
  >();
  for (const log of progress.workingLogs) {
    for (const rawEntry of log.entries) {
      const entry = workingEntry(rawEntry);
      if (!isRegularStrengthSession(withSessionMode(entry, log))) continue;
      const ex = exercisesMap.get(entry.exerciseId);
      if (!ex || ex.isTimeBased) continue;
      const valid = entry.sets.filter(validPerformance);
      const primary = valid.filter(isPrimaryWorking);
      const pool = primary.length > 0 ? primary : valid;
      if (pool.length === 0) continue;
      const e1 = Math.max(
        0,
        ...pool.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: entry.weightUnit ?? ex.weightUnit,
            userBodyweightKg,
            bodyweightFactor: ex.bodyweightFactor,
          }),
        ),
      );
      if (e1 > 0) {
        const ctxKey = `${ex.id}::${entry.variantId ?? 'default'}::${entry.weightUnit ?? ex.weightUnit}::${entry.slotId ?? log.templateId ?? ''}`;
        const arr = e1ByContext.get(ctxKey) ?? [];
        arr.push({
          exId: ex.id,
          e1,
          minReps: entry.minReps,
          maxReps: entry.maxReps,
        });
        e1ByContext.set(ctxKey, arr);
      }
    }
  }

  for (const series of e1ByContext.values()) {
    if (series.length < 3) continue;
    const latestPoint = series[series.length - 1];
    // Only compare against prior points with compatible rep range (>=50% overlap)
    const comparablePrior = series.slice(0, -1).filter((p) => {
      if (
        latestPoint.minReps === undefined ||
        latestPoint.maxReps === undefined ||
        p.minReps === undefined ||
        p.maxReps === undefined
      ) {
        return true;
      }
      const overlap =
        Math.min(p.maxReps, latestPoint.maxReps) - Math.max(p.minReps, latestPoint.minReps) + 1;
      const wider =
        Math.max(p.maxReps - p.minReps, latestPoint.maxReps - latestPoint.minReps) + 1;
      return overlap * 2 >= wider;
    });
    if (comparablePrior.length < 2) continue;
    const earlierPeak = Math.max(...comparablePrior.map((p) => p.e1));
    if (earlierPeak > 0 && latestPoint.e1 < earlierPeak * 0.95 && !regressedExerciseIds.has(latestPoint.exId)) {
      regressedExerciseIds.add(latestPoint.exId);
      const rawName = exercisesMap.get(latestPoint.exId)?.name ?? latestPoint.exId;
      regressedExerciseNames.push(localizeExerciseName(latestPoint.exId, rawName, lang));
    }
  }

  // 5. Guardrail: Contradictory signals (high limit feedback WHILE hitting fresh PRs across recent regular workouts)
  if (
    recentRegularLogs.length >= 3 &&
    recentLimitRatio >= 0.42 &&
    recentPrEntriesCount >= 2 &&
    regressedExerciseNames.length === 0
  ) {
    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'contradictory_hold',
      headline: en
        ? 'Mixed signals · Plan held steady'
        : 'Gemischte Signale · Plan bleibt stabil',
      detail: en
        ? 'Many sets reached the limit, yet strength records are still climbing. OMUS avoids premature cuts — leave 1–2 reps in reserve if fatigue rises.'
        : 'Viele Sätze waren am Limit, gleichzeitig steigen deine Kraftwerte weiter. OMUS greift bewusst nicht korrigierend ein – lass bei Bedarf 1–2 Wdh. Reserve.',
      proposal: null,
    };
  }

  // 6. Controllable Deload Suggestion (when recoveryPolicy !== 'none' or clear multi-lift fatigue)
  const lastDeloadDecision = lastDecisionAtSessions(block.decisions, 'deload');
  const deloadOffCooldown =
    lastDeloadDecision === null ||
    progress.completedSessions - lastDeloadDecision >= Math.max(3, perCycle);
  const recentPauseDays = progress.daysSinceLastSession ?? 0;

  if (
    block.recoveryPolicy !== 'none' &&
    deloadOffCooldown &&
    recentPauseDays < 7 &&
    recentRegularLogs.length >= Math.max(3, perCycle) &&
    recentWorkingSetsCount >= 12 &&
    ((recentLimitRatio >= 0.42 && recentPrEntriesCount === 0) ||
      (regressedExerciseNames.length >= 2 && recentLimitRatio >= 0.25) ||
      regressedExerciseNames.length >= 3)
  ) {
    const deloadPresc = buildDeloadPrescription({
      units: plan.units,
      progressionDefaults: plan.progressionDefaults,
      exercisesMap,
      lang,
    });
    const limitPct = Math.round(recentLimitRatio * 100);
    const whyParts: string[] = [];
    if (recentLimitRatio >= 0.35) {
      whyParts.push(
        en
          ? `${limitPct}% of recent regular working sets hit the limit`
          : `${limitPct} % der letzten regulären Arbeitssätze lagen am Limit`,
      );
    }
    if (regressedExerciseNames.length >= 2) {
      whyParts.push(
        en
          ? `${regressedExerciseNames.slice(0, 2).join(' & ')} dipped ≥5% below your earlier block performance`
          : `${regressedExerciseNames.slice(0, 2).join(' & ')} lagen ≥ 5 % unter deinem bisherigen Blockwert`,
      );
    }

    return {
      progress,
      plannedWeeklyVolume,
      advisoryState: 'proposal_ready',
      headline: en ? 'High fatigue · Recovery option' : 'Hohe Ermüdung · Erholungs-Option',
      detail: en
        ? 'Review a 1-cycle recovery deload or choose a lighter single session instead.'
        : 'Prüfe einen kurzen Erholungszyklus oder entschärfe alternativ nur deine nächste Einheit.',
      proposal: {
        kind: 'deload_suggestion',
        headline: en
          ? 'Optional recovery phase (Deload)'
          : 'Optionale Erholungsphase (Deload)',
        why:
          whyParts.join(' · ') +
          (en
            ? ` across your last ${Math.min(recentRegularLogs.length, Math.max(4, perCycle))} regular sessions.`
            : ` in den letzten ${Math.min(recentRegularLogs.length, Math.max(4, perCycle))} regulären Einheiten.`),
        scienceNote: en
          ? 'Reducing set volume by ~35% with 2–3 RIR reserve maintains strength adaptations better than stopping training completely (Coleman et al., 2024; Bell et al., 2023).'
          : 'Rund 35 % weniger Sätze mit 2–3 Wdh. Reserve erhalten Kraftanpassungen nachweislich besser als eine komplette Trainingspause (Coleman et al., 2024; Bell et al., 2023).',
        ...(rirCoverageRatio < 0.25
          ? {
              uncertaintyNote: en
                ? 'Note: Few numeric RIR entries were logged — assessment relies mainly on rep/load trends and limit markers.'
                : 'Hinweis: Da nur wenige RIR-Werte eingetragen wurden, stützt sich die Einschätzung vor allem auf Last-/Wdh.-Verlauf und Limit-Markierungen.',
            }
          : {}),
        changes: deloadPresc.changes,
        nextPhase: 'deload',
        allowPartialSelection: false,
      },
    };
  }

  // 7. Planned Phase Transition (Accumulation -> Intensification at ~60% of block)
  const phaseThreshold = Math.max(3, Math.round(block.targetSessions * 0.58));
  const lastPhaseDecision = lastDecisionAtSessions(block.decisions, 'phase_transition');
  if (
    block.phaseMode === 'accumulate_intensify' &&
    block.currentPhase === 'accumulation' &&
    progress.completedSessions >= phaseThreshold &&
    (lastPhaseDecision === null || lastPhaseDecision < phaseThreshold)
  ) {
    const phaseChanges: BlockProposedChange[] = [];
    const currentRir = plan.progressionDefaults?.targetRir;
    const nextTargetRir = block.goal === 'strength' ? 2 : 1;
    const nextStrategy: ProgressionStrategy =
      block.goal === 'strength'
        ? 'linear_load'
        : plan.progressionDefaults?.strategy ?? DEFAULT_PROGRESSION_STRATEGY;

    if (currentRir !== nextTargetRir || (plan.progressionDefaults?.strategy ?? 'double') !== nextStrategy) {
      phaseChanges.push({
        id: 'phase_defaults',
        category: 'intensity',
        title: en ? 'Plan intensity & progression focus' : 'Intensitäts- & Progressionsfokus',
        beforeLabel: en
          ? `${plan.progressionDefaults?.strategy ?? 'Double'}${typeof currentRir === 'number' ? ` · RIR ${currentRir}` : ' · no RIR target'}`
          : `${plan.progressionDefaults?.strategy === 'linear_load' ? 'Lineare Last' : plan.progressionDefaults?.strategy === 'linear_reps' ? 'Wdh.-Ausbau' : 'Double Progression'}${typeof currentRir === 'number' ? ` · RIR ${currentRir}` : ' · ohne festes RIR'}`,
        afterLabel: en
          ? `${nextStrategy === 'linear_load' ? 'Linear load' : 'Double'} · Target RIR ${nextTargetRir}`
          : `${nextStrategy === 'linear_load' ? 'Lineare Last' : 'Double Progression'} · Ziel-RIR ${nextTargetRir}`,
        reason: en
          ? 'Second half of block: slightly higher load focus and defined reserve.'
          : 'Zweite Blockhälfte: Fokus stärker auf Lastqualität mit definierter Reserve.',
        selectable: true,
        defaultSelected: true,
        mutation: {
          type: 'plan_progression_defaults',
          nextDefaults: {
            ...(nextStrategy !== DEFAULT_PROGRESSION_STRATEGY ? { strategy: nextStrategy } : {}),
            targetRir: nextTargetRir,
          },
        },
      });
    }

    if (block.goal === 'strength') {
      // Optionally tighten the first heavy compound in up to 2 units from e.g. 8-12 to 6-10
      for (const unit of plan.units) {
        if (phaseChanges.length >= 3) break;
        const firstCompound = unit.slots.find((slot) => {
          const ex = exercisesMap.get(slot.primaryExerciseId);
          return (
            ex &&
            !ex.isTimeBased &&
            ex.weightUnit !== 'bodyweight_plus' &&
            fatigueOrder(ex.id) === 0 &&
            slot.minReps >= 8 &&
            slot.maxReps >= 10
          );
        });
        if (!firstCompound) continue;
        const ex = exercisesMap.get(firstCompound.primaryExerciseId)!;
        const exName = localizeExerciseName(ex.id, ex.name, lang);
        const unitCode = localizeTemplateText(unit.code, lang);
        phaseChanges.push({
          id: `phase_reps_${unit.id}_${firstCompound.slotId}`,
          category: 'intensity',
          title: `${exName} (${unitCode})`,
          unitCode,
          beforeLabel: `${firstCompound.targetSets} × ${firstCompound.minReps}–${firstCompound.maxReps}`,
          afterLabel: `${firstCompound.targetSets} × 6–10`,
          reason: en
            ? 'Heavier rep zone for main compound lift in intensification phase.'
            : 'Kompakterer Wiederholungsbereich für höhere Last im Kraftfokus.',
          selectable: true,
          defaultSelected: true,
          mutation: {
            type: 'slot_reps_and_progression',
            unitId: unit.id,
            slotId: firstCompound.slotId,
            minReps: 6,
            maxReps: 10,
            progression: firstCompound.progression,
          },
        });
      }
    }

    if (phaseChanges.length > 0) {
      return {
        progress,
        plannedWeeklyVolume,
        advisoryState: 'proposal_ready',
        headline: en
          ? 'Intensification phase ready to review'
          : 'Übergang in Intensivierung bereit',
        detail: en
          ? `${progress.completedSessions}/${progress.targetSessions} sessions done. Preview the shift for the second block half.`
          : `${progress.completedSessions}/${progress.targetSessions} Einheiten erledigt. Vorschau für die zweite Blockhälfte prüfen.`,
        proposal: {
          kind: 'phase_transition',
          headline: en
            ? 'Shift from Build to Intensification'
            : 'Wechsel von Aufbau zu Intensivierung',
          why: en
            ? `You reached session ${progress.completedSessions} of ${progress.targetSessions} with stable completion.`
            : `Du hast Einheit ${progress.completedSessions} von ${progress.targetSessions} stabil erreicht.`,
          scienceNote: en
            ? 'Transitioning toward slightly higher loads / defined RIR in the second half supports maximal strength gains in trained lifters (Moesgaard et al., 2022; Helms et al., 2016).'
            : 'Ein gezielter Fokus auf höhere Lasten und definierte RIR-Reserve in der zweiten Blockhälfte unterstützt insbesondere die Maximalkraftentwicklung (Moesgaard et al., 2022; Helms et al., 2016).',
          changes: phaseChanges,
          nextPhase: 'intensification',
          allowPartialSelection: true,
        },
      };
    }
  }

  // 8. Mid-Block Adaptation Check (Volume +/-1 set, Intensity/RIR, Plateau Exercise Swap)
  const minCycleStep = Math.max(3, perCycle);
  const lastAdaptationAt = lastDecisionAtSessions(block.decisions, 'adaptation');
  const eligibleForAdaptationCheck =
    progress.completedSessions >= minCycleStep &&
    (lastAdaptationAt === null ||
      progress.completedSessions - lastAdaptationAt >= minCycleStep);

  if (eligibleForAdaptationCheck) {
    const candidateChanges: BlockProposedChange[] = [];
    const mutatedSlotKeys = new Set<string>();

    // 8a. Priority Muscle Volume Boost (+1 set) when under ceiling, well-completed & low limit strain
    for (const focus of block.priorityMuscles) {
      if (candidateChanges.length >= 2) break;
      const currentWeekly = plannedWeeklyVolume[focus]?.fractional ?? 0;
      // Pelland et al. (2024): diminishing returns steepen above ~14-16 fractional weekly sets.
      if (currentWeekly >= 16) continue;

      // Gather block performance for exercises directly targeting `focus`
      let focusExposures = 0;
      let focusCompletedSets = 0;
      let focusPlannedSets = 0;
      let focusLimitSets = 0;

      for (const log of progress.workingLogs.slice(-Math.max(4, perCycle * 2))) {
        let hadFocusInLog = false;
        for (const rawEntry of log.entries) {
          const entry = workingEntry(rawEntry);
          if (!isRegularStrengthSession(withSessionMode(entry, log))) continue;
          const ex = exercisesMap.get(entry.exerciseId);
          if (!ex || muscleGroupToBlockFocus(ex.primaryMuscle) !== focus) continue;
          const sets = entry.sets.filter(validPerformance);
          if (sets.length === 0) continue;
          hadFocusInLog = true;
          focusCompletedSets += sets.length;
          focusPlannedSets += Math.max(sets.length, entry.plannedWorkSets ?? sets.length);
          focusLimitSets += sets.filter((s) => isLimitForTarget(s, entry.targetRir)).length;
        }
        if (hadFocusInLog) focusExposures += 1;
      }

      const completionRatio =
        focusPlannedSets > 0 ? focusCompletedSets / focusPlannedSets : 0;
      const focusLimitRatio =
        focusCompletedSets > 0 ? focusLimitSets / focusCompletedSets : 0;

      if (focusExposures < 2 || completionRatio < 0.85 || focusLimitRatio >= 0.3) {
        continue;
      }

      // Pick the best slot directly training `focus` with < 4 sets whose unit fits `maxSessionMinutes`
      let bestTarget: {
        unit: WorkoutTemplate;
        slot: TemplateSlot;
        ex: Exercise;
        minutesBefore: number;
        minutesAfter: number;
      } | null = null;

      for (const unit of plan.units) {
        const minutesBefore = estimateWorkoutMinutes(
          unit.slots,
          'normal',
          exercisesMap as Map<string, Exercise>,
          unit.cardioBlocks,
        );
        for (const slot of unit.slots) {
          const key = `${unit.id}:${slot.slotId}`;
          if (mutatedSlotKeys.has(key)) continue;
          if (slot.targetSets >= 4) continue;
          const ex = exercisesMap.get(slot.primaryExerciseId);
          if (!ex || ex.isTimeBased || muscleGroupToBlockFocus(ex.primaryMuscle) !== focus) {
            continue;
          }
          const testSlots = unit.slots.map((s) =>
            s.slotId === slot.slotId ? { ...s, targetSets: s.targetSets + 1 } : s,
          );
          const minutesAfter = estimateWorkoutMinutes(
            testSlots,
            'normal',
            exercisesMap as Map<string, Exercise>,
            unit.cardioBlocks,
          );
          if (
            block.maxSessionMinutes &&
            minutesAfter > block.maxSessionMinutes &&
            minutesAfter > minutesBefore
          ) {
            continue;
          }
          if (
            !bestTarget ||
            slot.targetSets < bestTarget.slot.targetSets ||
            (slot.targetSets === bestTarget.slot.targetSets &&
              minutesBefore < bestTarget.minutesBefore)
          ) {
            bestTarget = { unit, slot, ex, minutesBefore, minutesAfter };
          }
        }
      }

      if (bestTarget) {
        const { unit, slot, ex, minutesBefore, minutesAfter } = bestTarget;
        const slotKey = `${unit.id}:${slot.slotId}`;
        mutatedSlotKeys.add(slotKey);
        const exName = localizeExerciseName(ex.id, ex.name, lang);
        const unitCode = localizeTemplateText(unit.code, lang);
        const focusName = blockFocusLabel(focus, lang);
        const minDelta = Math.max(1, minutesAfter - minutesBefore);

        candidateChanges.push({
          id: `vol_up_${unit.id}_${slot.slotId}`,
          category: 'volume',
          title: `${exName} (${unitCode})`,
          unitCode,
          beforeLabel: en
            ? `${slot.targetSets} sets × ${slot.minReps}–${slot.maxReps}`
            : `${slot.targetSets} Sätze × ${slot.minReps}–${slot.maxReps}`,
          afterLabel: en
            ? `${slot.targetSets + 1} sets × ${slot.minReps}–${slot.maxReps} (+~${minDelta} min)`
            : `${slot.targetSets + 1} Sätze × ${slot.minReps}–${slot.maxReps} (+ca. ${minDelta} Min.)`,
          reason: en
            ? `Priority ${focusName} sits at ${currentWeekly} sets/wk with clean recovery (${Math.round(completionRatio * 100)}% sets completed, low limit strain).`
            : `Schwerpunkt ${focusName} liegt aktuell bei ${currentWeekly} Sätzen/Woche und wurde zuletzt vollständig mit guter Erholung bewältigt.`,
          minutesDelta: minDelta,
          selectable: true,
          defaultSelected: true,
          mutation: {
            type: 'slot_sets',
            unitId: unit.id,
            slotId: slot.slotId,
            nextSets: slot.targetSets + 1,
          },
        });
      }
    }

    // 8b. Local Fatigue / High-Volume Trim (-1 set) & Plateau Exercise Swap (Kassiano et al., 2022)
    for (const unit of plan.units) {
      if (candidateChanges.length >= 3) break;
      for (const slot of unit.slots) {
        if (candidateChanges.length >= 3) break;
        const slotKey = `${unit.id}:${slot.slotId}`;
        if (mutatedSlotKeys.has(slotKey)) continue;
        const ex = exercisesMap.get(slot.primaryExerciseId);
        if (!ex || ex.isTimeBased) continue;

        const selectedHist = selectExerciseHistory(
          getHistoryForExercise(ex.id, progress.workingLogs as WorkoutLog[]),
          {
            exerciseId: ex.id,
            slotId: slot.slotId,
            minReps: slot.minReps,
            maxReps: slot.maxReps,
            profileId: plan.profileId,
            planId: plan.id,
            templateId: unit.id,
            weightUnit: ex.weightUnit,
            isTimeBased: !!ex.isTimeBased,
            variantId: ex.setup.variantId ?? 'default',
          },
        );

        const regularEntries = selectedHist.entries.filter(isRegularStrengthSession);
        if (regularEntries.length < 2) continue;

        const fixed1Rm =
          slot.progression?.strategy === 'percent_1rm' &&
          Boolean(slot.progression.reference1RmKg && slot.progression.reference1RmKg > 0);

        const plateau = evaluateExercisePlateau(
          regularEntries,
          ex.weightUnit,
          userBodyweightKg,
          { fixedReference1Rm: fixed1Rm, bodyweightFactor: ex.bodyweightFactor },
        );

        const recentTwo = regularEntries.slice(0, 2);
        const recentSets = recentTwo.flatMap((e) =>
          e.sets.filter(validPerformance).filter(isPrimaryWorking),
        );
        const slotLimitCount = recentSets.filter((s) =>
          isLimitForTarget(
            s,
            slot.progression?.targetRir ?? plan.progressionDefaults?.targetRir,
          ),
        ).length;
        const slotLimitRatio =
          recentSets.length > 0 ? slotLimitCount / recentSets.length : 0;
        const rirSum = summarizeRir(recentSets);

        const focus = muscleGroupToBlockFocus(ex.primaryMuscle);
        const focusWeekly = plannedWeeklyVolume[focus]?.fractional ?? 0;
        const isPriority = block.priorityMuscles.includes(focus);

        // Rule: High volume + high limit strain + stalling -> trim 1 set for quality
        if (
          slot.targetSets >= 3 &&
          !isPriority &&
          (focusWeekly >= 14 || slot.targetSets >= 4) &&
          slotLimitRatio >= 0.5 &&
          plateau.sessionsCount >= 2
        ) {
          mutatedSlotKeys.add(slotKey);
          const exName = localizeExerciseName(ex.id, ex.name, lang);
          const unitCode = localizeTemplateText(unit.code, lang);
          candidateChanges.push({
            id: `vol_down_${unit.id}_${slot.slotId}`,
            category: 'volume',
            title: `${exName} (${unitCode})`,
            unitCode,
            beforeLabel: en
              ? `${slot.targetSets} sets × ${slot.minReps}–${slot.maxReps}`
              : `${slot.targetSets} Sätze × ${slot.minReps}–${slot.maxReps}`,
            afterLabel: en
              ? `${slot.targetSets - 1} sets × ${slot.minReps}–${slot.maxReps}`
              : `${slot.targetSets - 1} Sätze × ${slot.minReps}–${slot.maxReps}`,
            reason: en
              ? `High volume (${focusWeekly} sets/wk) with ${Math.round(slotLimitRatio * 100)}% limit sets and stalled progress — 1 fewer set improves recovery.`
              : `Hohes Volumen (${focusWeekly} Sätze/Woche) bei ${Math.round(slotLimitRatio * 100)} % Limit-Sätzen ohne Fortschritt – 1 Satz weniger verbessert die Satzqualität.`,
            minutesDelta: -2,
            selectable: true,
            defaultSelected: true,
            mutation: {
              type: 'slot_sets',
              unitId: unit.id,
              slotId: slot.slotId,
              nextSets: slot.targetSets - 1,
            },
          });
          continue;
        }

        // Rule: Persistent contextual plateau (>= 3 regular sessions) -> suggest systematic exercise variation
        if (plateau.isPlateau && plateau.sessionsCount >= 3) {
          const recs = getSwapRecommendations({
            currentExercise: ex,
            slotAlternativeIds: slot.alternativeExerciseIds,
            allExercises: exercises,
            exercisesMap,
            templates: plan.units,
            logs: logs as WorkoutLog[],
            exclusions: {
              excludedExerciseIds,
              excludedMovements,
              exercisePrefs,
            },
            sourceTemplateKey: plan.sourceTemplateKey,
            lang,
            limit: 4,
          });
          const unitPrimaryIds = new Set(unit.slots.map((s) => s.primaryExerciseId));
          const candidate = recs.recommended.find(
            (c) =>
              c.equipmentConfidence === 'confirmed' &&
              !unitPrimaryIds.has(c.exercise.id) &&
              (c.samePattern || c.origin === 'saved' || c.origin === 'curated'),
          );
          if (candidate) {
            mutatedSlotKeys.add(slotKey);
            const fromName = localizeExerciseName(ex.id, ex.name, lang);
            const toName = localizeExerciseName(
              candidate.exercise.id,
              candidate.exercise.name,
              lang,
            );
            const unitCode = localizeTemplateText(unit.code, lang);
            candidateChanges.push({
              id: `swap_${unit.id}_${slot.slotId}`,
              category: 'exercise',
              title: `${unitCode}: ${fromName}`,
              unitCode,
              beforeLabel: fromName,
              afterLabel: toName,
              reason: en
                ? `Stalled for ${plateau.sessionsCount} regular sessions in the same context. ${fromName} stays saved as a personal alternative.`
                : `Stagniert im selben Kontext seit ${plateau.sessionsCount} regulären Einheiten. ${fromName} bleibt als persönliche Alternative erhalten.`,
              selectable: true,
              defaultSelected: false, // Exercise swap is opt-in inside the preview so user keeps favorite lifts unless wanted!
              mutation: {
                type: 'slot_swap_exercise',
                unitId: unit.id,
                slotId: slot.slotId,
                nextExerciseId: candidate.exercise.id,
              },
            });
            continue;
          }
        }

        // Rule: Intensity / RIR reserve calibration when consistently logging very high reserve (>= 3.5 RIR across >= 3 regular sessions)
        const effectiveTargetRir =
          slot.progression?.targetRir ?? plan.progressionDefaults?.targetRir;
        if (
          regularEntries.length >= 3 &&
          rirSum &&
          rirSum.count >= 4 &&
          rirSum.minRir >= 3 &&
          rirSum.avgRir >= 3.5 &&
          effectiveTargetRir == null
        ) {
          mutatedSlotKeys.add(slotKey);
          const exName = localizeExerciseName(ex.id, ex.name, lang);
          const unitCode = localizeTemplateText(unit.code, lang);
          candidateChanges.push({
            id: `rir_focus_${unit.id}_${slot.slotId}`,
            category: 'intensity',
            title: `${exName} (${unitCode})`,
            unitCode,
            beforeLabel: en ? 'No RIR target (avg RIR ≥ 3.5)' : 'Ohne Ziel-RIR (Ø RIR ≥ 3,5)',
            afterLabel: en ? 'Target RIR 2' : 'Ziel-RIR 2',
            reason: en
              ? 'Logged RIR shows very high reserve across recent sessions — targeting ~2 reps in reserve sharpens stimulus.'
              : 'Deine eingetragenen RIR-Werte zeigen sehr hohe Reserve – Ziel-RIR 2 setzt einen klareren Wachstumsreiz.',
            selectable: true,
            defaultSelected: true,
            mutation: {
              type: 'slot_reps_and_progression',
              unitId: unit.id,
              slotId: slot.slotId,
              minReps: slot.minReps,
              maxReps: slot.maxReps,
              progression: {
                ...(slot.progression ?? {}),
                targetRir: 2,
              },
            },
          });
        }
      }
    }

    if (candidateChanges.length > 0) {
      return {
        progress,
        plannedWeeklyVolume,
        advisoryState: 'proposal_ready',
        headline: en
          ? 'Block check-in · Adjustment preview'
          : 'Block-Check · Anpassungsvorschau',
        detail: en
          ? `${candidateChanges.length} evidence-based ${candidateChanges.length === 1 ? 'suggestion' : 'suggestions'} ready for future workouts.`
          : `${candidateChanges.length} begründete ${candidateChanges.length === 1 ? 'Empfehlung' : 'Empfehlungen'} für kommende Einheiten verfügbar.`,
        proposal: {
          kind: 'adaptation',
          headline: en ? 'Suggested block adjustments' : 'Vorgeschlagene Block-Anpassung',
          why: en
            ? `Based on ${progress.regularSessionsCount} regular workouts in this block.`
            : `Abgeleitet aus ${progress.regularSessionsCount} regulären Einheiten in diesem Block.`,
          scienceNote: en
            ? 'Small, progressive volume steps (+1 set within recovery capacity) and targeted variation only on confirmed plateaus support steady adaptation without disrupting motor learning (Pelland et al., 2024; Kassiano et al., 2022).'
            : 'Kleine Volumenschritte (+1 Satz bei guter Erholung) und Übungsvariation nur bei echten Plateaus fördern die Anpassung, ohne den Bewegungsablauf laufender Übungen zu stören (Pelland et al., 2024; Kassiano et al., 2022).',
          ...(rirCoverageRatio < 0.2
            ? {
                uncertaintyNote: en
                  ? 'Optional RIR feedback was rarely logged — load and rep completion formed the primary basis.'
                  : 'Optionales RIR-Feedback wurde nur selten eingetragen – Grundlage sind vor allem abgeschlossene Sätze und Last-/Wdh.-Verlauf.',
              }
            : {}),
          changes: candidateChanges,
          allowPartialSelection: true,
        },
      };
    }
  }

  return {
    progress,
    plannedWeeklyVolume,
    advisoryState: 'on_track',
    headline: en
      ? `On track · ${progress.completedSessions}/${progress.targetSessions} sessions`
      : `Im Plan · ${progress.completedSessions}/${progress.targetSessions} Einheiten`,
    detail: en
      ? 'Keep following your current workouts and progression targets — no plan change needed right now.'
      : 'Bleib bei deinen aktuellen Einheiten und Progressionszielen – aktuell ist keine Planänderung nötig.',
    proposal: null,
  };
}

export interface BlockSetupDraft {
  name?: string;
  goal: BlockGoal;
  plannedWeeks: number;
  targetSessionsOverride?: number;
  priorityMuscles: BlockMuscleFocus[];
  phaseMode: BlockPhaseMode;
  recoveryPolicy: BlockRecoveryPolicy;
  progressionPreset: 'keep' | 'double_rir2' | 'linear_load_rir2' | 'linear_reps';
  applyInitialPriorityBoost?: boolean;
  maxSessionMinutes?: number;
}

export function defaultBlockSetupDraft(
  _plan?: TrainingPlan,
  _lang: 'de' | 'en' = 'de',
): BlockSetupDraft {
  const weeks = 6;
  return {
    name: '',
    goal: 'hypertrophy',
    plannedWeeks: weeks,
    priorityMuscles: [],
    phaseMode: 'steady',
    recoveryPolicy: 'on_demand',
    progressionPreset: 'keep',
    applyInitialPriorityBoost: false,
    maxSessionMinutes: undefined,
  };
}

export function resolveBlockSessionsPerCycle(plan: TrainingPlan): number {
  const weekdayCount = plan.scheduleState.trainingWeekdays?.length ?? 0;
  if (weekdayCount >= 1 && weekdayCount <= 7) return weekdayCount;
  return Math.max(1, plan.units.length || 3);
}

export function buildInitialBlockPreview(params: {
  plan: TrainingPlan;
  draft: BlockSetupDraft;
  exercisesMap: ReadonlyMap<string, Exercise>;
  lang?: 'de' | 'en';
}): {
  resolvedName: string;
  sessionsPerCycle: number;
  targetSessions: number;
  initialPhase: BlockPhaseType;
  changes: BlockProposedChange[];
  weeklyVolumeAfter: Record<BlockMuscleFocus, { direct: number; fractional: number }>;
} {
  const { plan, draft, exercisesMap, lang = 'de' } = params;
  const en = lang === 'en';
  const sessionsPerCycle = resolveBlockSessionsPerCycle(plan);
  const clampedWeeks = Math.max(2, Math.min(12, Math.round(draft.plannedWeeks || 6)));
  const rawSessions =
    draft.targetSessionsOverride && draft.targetSessionsOverride >= 4
      ? Math.round(draft.targetSessionsOverride)
      : clampedWeeks * sessionsPerCycle;
  const targetSessions = Math.max(4, Math.min(60, rawSessions));

  const trimmedName = draft.name?.trim();
  const focusSuffix =
    draft.priorityMuscles.length > 0
      ? ` · ${draft.priorityMuscles.map((f) => blockFocusLabel(f, lang)).join(' & ')}`
      : '';
  const resolvedName =
    trimmedName && trimmedName.length > 0
      ? trimmedName
      : `${blockGoalLabel(draft.goal, lang)}${focusSuffix}`;

  const changes: BlockProposedChange[] = [];

  if (draft.progressionPreset !== 'keep') {
    const nextDefaults: PlanProgressionDefaults =
      draft.progressionPreset === 'double_rir2'
        ? { targetRir: 2 }
        : draft.progressionPreset === 'linear_load_rir2'
          ? { strategy: 'linear_load', targetRir: 2 }
          : { strategy: 'linear_reps' };

    const curStrat = plan.progressionDefaults?.strategy ?? 'double';
    const curRir = plan.progressionDefaults?.targetRir;
    const nextStrat = nextDefaults.strategy ?? 'double';
    const nextRir = nextDefaults.targetRir ?? null;

    if (curStrat !== nextStrat || (curRir ?? null) !== nextRir) {
      changes.push({
        id: 'init_prog_defaults',
        category: 'intensity',
        title: en ? 'Plan progression default' : 'Plan-Progression',
        beforeLabel: en
          ? `${curStrat}${typeof curRir === 'number' ? ` · RIR ${curRir}` : ''}`
          : `${curStrat === 'linear_load' ? 'Lineare Last' : curStrat === 'linear_reps' ? 'Wdh.-Ausbau' : 'Double'}${typeof curRir === 'number' ? ` · RIR ${curRir}` : ''}`,
        afterLabel: en
          ? `${nextStrat}${typeof nextRir === 'number' ? ` · RIR ${nextRir}` : ''}`
          : `${nextStrat === 'linear_load' ? 'Lineare Last' : nextStrat === 'linear_reps' ? 'Wdh.-Ausbau' : 'Double'}${typeof nextRir === 'number' ? ` · RIR ${nextRir}` : ''}`,
        reason: en
          ? 'Chosen progression preset for future workouts in this block.'
          : 'Gewählte Progressionsvorgabe für zukünftige Einheiten im Block.',
        selectable: true,
        defaultSelected: true,
        mutation: {
          type: 'plan_progression_defaults',
          nextDefaults,
        },
      });
    }
  }

  const baseVolume = computePlannedWeeklyFocusVolume({
    units: plan.units,
    exercisesMap,
    sessionsPerWeek: sessionsPerCycle,
  });

  if (draft.applyInitialPriorityBoost && draft.priorityMuscles.length > 0) {
    const usedSlots = new Set<string>();
    for (const focus of draft.priorityMuscles.slice(0, 2)) {
      if ((baseVolume[focus]?.fractional ?? 0) >= 14) continue;
      for (const unit of plan.units) {
        const slot = unit.slots.find((s) => {
          const ex = exercisesMap.get(s.primaryExerciseId);
          return (
            ex &&
            !ex.isTimeBased &&
            s.targetSets < 4 &&
            !usedSlots.has(`${unit.id}:${s.slotId}`) &&
            muscleGroupToBlockFocus(ex.primaryMuscle) === focus
          );
        });
        if (!slot) continue;
        const testSlots = unit.slots.map((s) =>
          s.slotId === slot.slotId ? { ...s, targetSets: s.targetSets + 1 } : s,
        );
        const minsAfter = estimateWorkoutMinutes(
          testSlots,
          'normal',
          exercisesMap as Map<string, Exercise>,
          unit.cardioBlocks,
        );
        if (draft.maxSessionMinutes && minsAfter > draft.maxSessionMinutes) continue;

        usedSlots.add(`${unit.id}:${slot.slotId}`);
        const ex = exercisesMap.get(slot.primaryExerciseId)!;
        const exName = localizeExerciseName(ex.id, ex.name, lang);
        const unitCode = localizeTemplateText(unit.code, lang);
        changes.push({
          id: `init_focus_${unit.id}_${slot.slotId}`,
          category: 'volume',
          title: `${exName} (${unitCode})`,
          unitCode,
          beforeLabel: `${slot.targetSets} × ${slot.minReps}–${slot.maxReps}`,
          afterLabel: `${slot.targetSets + 1} × ${slot.minReps}–${slot.maxReps}`,
          reason: en
            ? `Initial +1 set for prioritized ${blockFocusLabel(focus, lang)}.`
            : `Start-Fokus (+1 Satz) für Schwerpunkt ${blockFocusLabel(focus, lang)}.`,
          minutesDelta: 2,
          selectable: true,
          defaultSelected: true,
          mutation: {
            type: 'slot_sets',
            unitId: unit.id,
            slotId: slot.slotId,
            nextSets: slot.targetSets + 1,
          },
        });
        break;
      }
    }
  }

  const previewApplied = applyProposedChangesToPlan({
    units: plan.units,
    progressionDefaults: plan.progressionDefaults,
    changes,
    exercisesMap,
  });

  const weeklyVolumeAfter = computePlannedWeeklyFocusVolume({
    units: previewApplied.units,
    exercisesMap,
    sessionsPerWeek: sessionsPerCycle,
  });

  return {
    resolvedName,
    sessionsPerCycle,
    targetSessions,
    initialPhase: 'accumulation',
    changes,
    weeklyVolumeAfter,
  };
}

export interface ExerciseBlockGain {
  exerciseId: string;
  exerciseName: string;
  startSummary: string;
  endSummary: string;
  e1RmDeltaPct: number;
}

export interface ReconstructedSnapshotSummary {
  snapshot: BlockPlanSnapshot;
  sessionsLoggedCount: number;
  totalSetsPerCycle: number;
}

export interface TrainingBlockSummary {
  block: TrainingBlock;
  progress: BlockProgressSummary;
  totalWorkingSetsLogged: number;
  topGains: ExerciseBlockGain[];
  snapshotsWithCounts: ReconstructedSnapshotSummary[];
}

export function summarizeTrainingBlock(params: {
  block: TrainingBlock;
  logs: readonly WorkoutLog[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  profileId?: string;
  userBodyweightKg?: number;
  nowMs?: number;
  lang?: 'de' | 'en';
  massUnit?: MassUnit;
}): TrainingBlockSummary {
  const {
    block,
    logs,
    exercisesMap,
    profileId,
    userBodyweightKg = 80,
    nowMs = Date.now(),
    lang = 'de',
    massUnit = 'kg',
  } = params;

  const progress = evaluateBlockProgress({ block, logs, profileId, nowMs });
  let totalWorkingSetsLogged = 0;

  const byContext = new Map<
    string,
    Array<{ exId: string; entry: LoggedExerciseEntry; e1: number; load: number; bestReps: number }>
  >();

  for (const log of progress.workingLogs) {
    for (const rawEntry of log.entries) {
      const entry = workingEntry(rawEntry);
      const valid = entry.sets.filter(validPerformance);
      totalWorkingSetsLogged += valid.length;

      if (!isRegularStrengthSession(withSessionMode(entry, log))) continue;
      const ex = exercisesMap.get(entry.exerciseId);
      if (!ex || ex.isTimeBased || valid.length === 0) continue;

      const primary = valid.filter(isPrimaryWorking);
      const pool = primary.length > 0 ? primary : valid;
      const load = referenceLoad(pool);
      const bestReps = Math.max(...pool.map((s) => s.reps));
      const e1 = Math.max(
        0,
        ...pool.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: entry.weightUnit ?? ex.weightUnit,
            userBodyweightKg,
            bodyweightFactor: ex.bodyweightFactor,
          }),
        ),
      );
      if (e1 <= 0) continue;
      const ctxKey = `${ex.id}::${entry.variantId ?? 'default'}::${entry.weightUnit ?? ex.weightUnit}`;
      const arr = byContext.get(ctxKey) ?? [];
      arr.push({ exId: ex.id, entry, e1, load, bestReps });
      byContext.set(ctxKey, arr);
    }
  }

  const bestGainByExercise = new Map<string, ExerciseBlockGain>();
  for (const list of byContext.values()) {
    if (list.length < 2) continue;
    const last = list[list.length - 1];
    // Anchor on the earliest entry in the same context with compatible rep range
    const first = list.slice(0, -1).find((cand) => {
      if (
        cand.entry.minReps === undefined ||
        cand.entry.maxReps === undefined ||
        last.entry.minReps === undefined ||
        last.entry.maxReps === undefined
      ) {
        return true;
      }
      const overlap =
        Math.min(cand.entry.maxReps, last.entry.maxReps) -
        Math.max(cand.entry.minReps, last.entry.minReps) +
        1;
      const wider =
        Math.max(
          cand.entry.maxReps - cand.entry.minReps,
          last.entry.maxReps - last.entry.minReps,
        ) + 1;
      return overlap * 2 >= wider;
    });
    if (!first || first.e1 <= 0) continue;
    const deltaPct = Math.round(((last.e1 - first.e1) / first.e1) * 1000) / 10;
    const ex = exercisesMap.get(last.exId);
    const isAssisted = (last.entry.weightUnit ?? ex?.weightUnit) === 'assisted';
    const loadImproved = isAssisted ? last.load < first.load : last.load > first.load;
    const repsImproved = Math.abs(last.load - first.load) < 0.001 && last.bestReps > first.bestReps;
    if (deltaPct <= 0 && !loadImproved && !repsImproved) continue;

    const rawName = ex?.name ?? first.entry.exerciseName;
    const candidate: ExerciseBlockGain = {
      exerciseId: last.exId,
      exerciseName: localizeExerciseName(last.exId, rawName, lang),
      startSummary: `${formatWeight(first.load, massUnit, lang)} ${massUnit} × ${first.bestReps}`,
      endSummary: `${formatWeight(last.load, massUnit, lang)} ${massUnit} × ${last.bestReps}`,
      e1RmDeltaPct: Math.max(0, deltaPct),
    };
    const existing = bestGainByExercise.get(last.exId);
    if (!existing || candidate.e1RmDeltaPct > existing.e1RmDeltaPct) {
      bestGainByExercise.set(last.exId, candidate);
    }
  }

  const gains = [...bestGainByExercise.values()];
  gains.sort((a, b) => b.e1RmDeltaPct - a.e1RmDeltaPct);

  // Count how many block sessions ran under each snapshot revision interval
  const sortedSnaps = [...block.snapshots].sort(
    (a, b) => a.planRevision - b.planRevision || a.createdAt - b.createdAt,
  );
  const snapshotsWithCounts: ReconstructedSnapshotSummary[] = sortedSnaps.map(
    (snapshot, idx) => {
      const nextSnap = sortedSnaps[idx + 1];
      const sessionsLoggedCount = progress.blockLogs.filter((log) => {
        const rev = log.planRevision ?? block.startPlanRevision;
        if (nextSnap && nextSnap.planRevision > snapshot.planRevision) {
          return rev >= snapshot.planRevision && rev < nextSnap.planRevision;
        }
        if (nextSnap && nextSnap.planRevision === snapshot.planRevision) {
          return log.finishedAt >= snapshot.createdAt && log.finishedAt < nextSnap.createdAt;
        }
        return rev >= snapshot.planRevision;
      }).length;

      const totalSetsPerCycle = snapshot.units.reduce(
        (sum, u) => sum + u.slots.reduce((s, x) => s + x.targetSets, 0),
        0,
      );
      return {
        snapshot,
        sessionsLoggedCount,
        totalSetsPerCycle,
      };
    },
  );

  return {
    block,
    progress,
    totalWorkingSetsLogged,
    topGains: gains.slice(0, 4),
    snapshotsWithCounts,
  };
}
