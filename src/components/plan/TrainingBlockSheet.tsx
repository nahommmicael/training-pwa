import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  commitBlockProposalDecision,
  endDeloadEarlyOnActiveBlock,
  extendActiveBlock,
  finishOrCancelActiveBlock,
  startBlockOnActivePlan,
  startManualDeloadOnActiveBlock,
  updateActiveBlockMetadata,
} from '../../db/blockActions';
import { hapticNotification, haptics } from '../../engine/haptics';
import {
  BLOCK_MUSCLE_ORDER,
  blockFocusLabel,
  blockGoalDescription,
  blockGoalLabel,
  blockPhaseLabel,
  buildDeloadPrescription,
  buildInitialBlockPreview,
  computePlannedWeeklyFocusVolume,
  defaultBlockSetupDraft,
  evaluateBlockStatus,
  resolveBlockSessionsPerCycle,
  summarizeTrainingBlock,
  type BlockEvaluationResult,
  type BlockProposedChange,
  type BlockSetupDraft,
} from '../../engine/trainingBlock';
import { localizeExerciseName, localizeTemplateText, useI18n } from '../../i18n';
import type {
  BlockGoal,
  BlockMuscleFocus,
  BlockPhaseMode,
  BlockRecoveryPolicy,
  Exercise,
  ExercisePreference,
  TrainingBlock,
  TrainingPlan,
  WorkoutLog,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { MotionDisclosure } from '../ui/MotionDisclosure';

interface TrainingBlockSheetProps {
  open: boolean;
  onClose: () => void;
  plan: TrainingPlan | null | undefined;
  logs: readonly WorkoutLog[];
  exercises: readonly Exercise[];
  exercisesMap: ReadonlyMap<string, Exercise>;
  excludedExerciseIds?: readonly string[];
  excludedMovements?: readonly string[];
  exercisePrefs?: readonly ExercisePreference[];
  userBodyweightKg?: number;
  onChooseLowSleepForToday?: () => void;
  onStatusMessage?: (message: string) => void;
}

const GOAL_OPTIONS: readonly BlockGoal[] = [
  'hypertrophy',
  'priority_focus',
  'strength',
  'consistency',
] as const;

const WEEK_PRESETS = [4, 6, 8] as const;

export const TrainingBlockSheet: React.FC<TrainingBlockSheetProps> = ({
  open,
  onClose,
  plan,
  logs,
  exercises,
  exercisesMap,
  excludedExerciseIds,
  excludedMovements,
  exercisePrefs,
  userBodyweightKg = 80,
  onChooseLowSleepForToday,
  onStatusMessage,
}) => {
  const { language, massUnit } = useI18n();
  const en = language === 'en';
  const activeBlock = plan?.activeBlock?.status === 'active' ? plan.activeBlock : null;
  const archivedBlocks = useMemo(
    () => [...(plan?.blockHistory ?? [])].sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt)),
    [plan?.blockHistory],
  );

  // Setup draft state when no active block is running
  const [setupDraft, setSetupDraft] = useState<BlockSetupDraft>(() =>
    plan ? defaultBlockSetupDraft(plan, language) : {
      name: '',
      goal: 'hypertrophy',
      plannedWeeks: 6,
      priorityMuscles: [],
      phaseMode: 'steady',
      recoveryPolicy: 'on_demand',
      progressionPreset: 'keep',
      applyInitialPriorityBoost: false,
    },
  );
  const [setupAdvancedOpen, setSetupAdvancedOpen] = useState(false);
  const [setupSessionInput, setSetupSessionInput] = useState('');
  const [setupTimeCapInput, setSetupTimeCapInput] = useState('');
  const [selectedInitChangeIds, setSelectedInitChangeIds] = useState<Set<string>>(new Set());

  // Active block interactive state
  const [selectedProposalIds, setSelectedProposalIds] = useState<Set<string>>(new Set());
  const [manageOpen, setManageOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [manualDeloadPreviewOpen, setManualDeloadPreviewOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [inspectedSnapshotId, setInspectedSnapshotId] = useState<string | null>(null);
  const [inspectedArchivedId, setInspectedArchivedId] = useState<string | null>(null);
  const [editTargetInput, setEditTargetInput] = useState('');
  const [editTimeCapInput, setEditTimeCapInput] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !plan) return;
    if (!activeBlock) {
      const fresh = defaultBlockSetupDraft(plan, language);
      setSetupDraft(fresh);
      setSetupSessionInput('');
      setSetupTimeCapInput('');
      setSetupAdvancedOpen(false);
    } else {
      setEditTargetInput(String(activeBlock.targetSessions));
      setEditTimeCapInput(activeBlock.maxSessionMinutes ? String(activeBlock.maxSessionMinutes) : '');
      setConfirmCancelOpen(false);
      setManualDeloadPreviewOpen(false);
    }
  }, [open, plan?.id, activeBlock?.id, language]);

  const initialPreview = useMemo(() => {
    if (!plan || activeBlock) return null;
    const parsedSessions = Number(setupSessionInput);
    const parsedTimeCap = Number(setupTimeCapInput);
    return buildInitialBlockPreview({
      plan,
      draft: {
        ...setupDraft,
        targetSessionsOverride:
          setupSessionInput.trim() && Number.isFinite(parsedSessions) && parsedSessions >= 4
            ? Math.round(parsedSessions)
            : undefined,
        maxSessionMinutes:
          setupTimeCapInput.trim() && Number.isFinite(parsedTimeCap) && parsedTimeCap >= 20
            ? Math.round(parsedTimeCap)
            : undefined,
      },
      exercisesMap,
      lang: language,
    });
  }, [plan, activeBlock, setupDraft, setupSessionInput, setupTimeCapInput, exercisesMap, language]);

  useEffect(() => {
    if (!initialPreview) return;
    setSelectedInitChangeIds(
      new Set(initialPreview.changes.filter((c) => c.defaultSelected).map((c) => c.id)),
    );
  }, [
    initialPreview?.changes.map((c) => c.id).join('|'),
  ]);

  const evaluation: BlockEvaluationResult | null = useMemo(() => {
    if (!plan || !activeBlock) return null;
    return evaluateBlockStatus({
      plan,
      logs,
      exercises,
      exercisesMap,
      excludedExerciseIds,
      excludedMovements,
      exercisePrefs,
      userBodyweightKg,
      lang: language,
    });
  }, [
    plan,
    activeBlock,
    logs,
    exercises,
    exercisesMap,
    excludedExerciseIds,
    excludedMovements,
    exercisePrefs,
    userBodyweightKg,
    language,
  ]);

  useEffect(() => {
    if (!evaluation?.proposal) return;
    setSelectedProposalIds(
      new Set(
        evaluation.proposal.changes
          .filter((c) => c.defaultSelected)
          .map((c) => c.id),
      ),
    );
  }, [
    evaluation?.proposal?.kind,
    evaluation?.proposal?.changes.map((c) => c.id).join('|'),
  ]);

  const activeSummary = useMemo(() => {
    if (!activeBlock || !plan) return null;
    return summarizeTrainingBlock({
      block: activeBlock,
      logs,
      exercisesMap,
      profileId: plan.profileId,
      userBodyweightKg,
      lang: language,
      massUnit,
    });
  }, [activeBlock, plan, logs, exercisesMap, userBodyweightKg, language, massUnit]);

  const manualDeloadPreview = useMemo(() => {
    if (!plan || !activeBlock || activeBlock.currentPhase === 'deload') return null;
    return buildDeloadPrescription({
      units: plan.units,
      progressionDefaults: plan.progressionDefaults,
      exercisesMap,
      lang: language,
    });
  }, [plan, activeBlock, exercisesMap, language]);

  const baseWeeklyVolume = useMemo(() => {
    if (!plan) return null;
    return computePlannedWeeklyFocusVolume({
      units: plan.units,
      exercisesMap,
      sessionsPerWeek: resolveBlockSessionsPerCycle(plan),
    });
  }, [plan, exercisesMap]);

  if (!plan) return null;

  const toggleDraftPriority = (focus: BlockMuscleFocus) => {
    haptics.detent();
    setSetupDraft((prev) => {
      const exists = prev.priorityMuscles.includes(focus);
      if (exists) {
        return {
          ...prev,
          priorityMuscles: prev.priorityMuscles.filter((f) => f !== focus),
        };
      }
      const next =
        prev.priorityMuscles.length >= 2
          ? [prev.priorityMuscles[1], focus]
          : [...prev.priorityMuscles, focus];
      return { ...prev, priorityMuscles: next };
    });
  };

  const toggleActivePriority = async (focus: BlockMuscleFocus) => {
    if (!activeBlock || busy) return;
    haptics.detent();
    const exists = activeBlock.priorityMuscles.includes(focus);
    const next = exists
      ? activeBlock.priorityMuscles.filter((f) => f !== focus)
      : activeBlock.priorityMuscles.length >= 2
        ? [activeBlock.priorityMuscles[1], focus]
        : [...activeBlock.priorityMuscles, focus];
    await updateActiveBlockMetadata({ priorityMuscles: next });
  };

  const handleStartBlock = async () => {
    if (busy || !initialPreview) return;
    setBusy(true);
    try {
      const parsedSessions = Number(setupSessionInput);
      const parsedTimeCap = Number(setupTimeCapInput);
      const created = await startBlockOnActivePlan({
        draft: {
          ...setupDraft,
          targetSessionsOverride:
            setupSessionInput.trim() && Number.isFinite(parsedSessions) && parsedSessions >= 4
              ? Math.round(parsedSessions)
              : undefined,
          maxSessionMinutes:
            setupTimeCapInput.trim() && Number.isFinite(parsedTimeCap) && parsedTimeCap >= 20
              ? Math.round(parsedTimeCap)
              : undefined,
        },
        selectedChangeIds: selectedInitChangeIds,
        lang: language,
      });
      if (created) {
        haptics.stoneClick();
        onStatusMessage?.(
          en
            ? `Block “${created.name}” started (${created.targetSessions} sessions).`
            : `Trainingsblock „${created.name}“ gestartet (${created.targetSessions} Einheiten).`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleProposalAction = async (
    action: 'accept' | 'decline' | 'alternative_low_sleep',
    completeAfterDeload = false,
  ) => {
    if (busy || !evaluation?.proposal) return;
    setBusy(true);
    try {
      const res = await commitBlockProposalDecision({
        proposal: evaluation.proposal,
        action,
        selectedChangeIds: selectedProposalIds,
        completeBlockAfterDeload: completeAfterDeload,
        lang: language,
      });
      haptics.stoneClick();
      if (res.chooseLowSleep) {
        onChooseLowSleepForToday?.();
        onStatusMessage?.(
          en
            ? 'Low-sleep mode preselected for your next workout.'
            : 'Modus „Wenig Schlaf“ für deine nächste Einheit ausgewählt.',
        );
        onClose();
      } else if (res.blockCompleted) {
        onStatusMessage?.(
          en ? 'Training block completed and saved.' : 'Trainingsblock abgeschlossen und im Verlauf gesichert.',
        );
      } else if (res.applied) {
        onStatusMessage?.(
          en
            ? 'Changes applied for future workouts.'
            : 'Anpassung für zukünftige Einheiten übernommen.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExtendBlock = async (cycles = 1) => {
    if (busy || !activeBlock) return;
    setBusy(true);
    try {
      const res = await extendActiveBlock({
        additionalCycles: cycles,
        lang: language,
      });
      if (res) {
        haptics.stoneClick();
        setEditTargetInput(String(res.targetSessions));
        onStatusMessage?.(
          en
            ? `Block extended to ${res.targetSessions} sessions.`
            : `Block auf ${res.targetSessions} Einheiten verlängert.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFinishOrCancel = async (mode: 'complete' | 'cancel') => {
    if (busy || !activeBlock) return;
    setBusy(true);
    try {
      const closed = await finishOrCancelActiveBlock({
        mode,
        restorePreDeloadVolume: true,
        lang: language,
      });
      if (closed) {
        if (mode === 'cancel') hapticNotification('warning');
        else haptics.stoneClick();
        setConfirmCancelOpen(false);
        onStatusMessage?.(
          mode === 'complete'
            ? en
              ? 'Training block completed.'
              : 'Trainingsblock abgeschlossen.'
            : en
              ? 'Training block ended · your plan and logs remain intact.'
              : 'Trainingsblock beendet · dein Plan und alle Logs bleiben erhalten.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const renderChangeRow = (
    change: BlockProposedChange,
    selectedSet: Set<string>,
    onToggle: (id: string) => void,
  ) => {
    const checked = !change.selectable || selectedSet.has(change.id);
    return (
      <div key={change.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-white leading-snug">
              {change.title}
            </p>
            <p className="text-[12.5px] tabular-nums mt-0.5">
              <span className="text-ink-secondary">{change.beforeLabel}</span>
              <span className="text-ink-tertiary mx-1.5">→</span>
              <span className="font-semibold text-white">{change.afterLabel}</span>
            </p>
          </div>
          {change.selectable && (
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              aria-label={change.title}
              onClick={() => {
                haptics.detent();
                onToggle(change.id);
              }}
              className="min-h-11 min-w-11 -my-1.5 -mr-1.5 flex items-center justify-center shrink-0"
            >
              <span
                className={`h-6 w-6 rounded-full flex items-center justify-center border transition-colors ${
                  checked
                    ? 'border-transparent text-black'
                    : 'border-white/25 bg-white/[0.04] text-transparent'
                }`}
                style={checked ? { backgroundColor: 'var(--app-action)' } : undefined}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
              </span>
            </button>
          )}
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-secondary">
          {change.reason}
        </p>
      </div>
    );
  };

  const renderArchivedBlocksList = (blocks: TrainingBlock[]) => {
    if (blocks.length === 0) return null;
    return (
      <div className="space-y-2">
        {blocks.map((b) => {
          const isExpanded = inspectedArchivedId === b.id;
          const summary = summarizeTrainingBlock({
            block: b,
            logs,
            exercisesMap,
            profileId: plan.profileId,
            userBodyweightKg,
            lang: language,
            massUnit,
          });
          const statusText =
            b.status === 'completed'
              ? en
                ? 'Completed'
                : 'Abgeschlossen'
              : b.endReason === 'plan_switched'
                ? en
                  ? 'Ended on plan switch'
                  : 'Bei Planwechsel beendet'
                : en
                  ? 'Ended early'
                  : 'Vorzeitig beendet';

          return (
            <div
              key={b.id}
              className="rounded-2xl bg-black/30 border border-white/[0.07] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => {
                  haptics.selection();
                  setInspectedArchivedId(isExpanded ? null : b.id);
                }}
                className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.04]"
              >
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-white truncate">
                    {b.name}
                  </p>
                  <p className="text-[11.5px] text-ink-secondary tabular-nums">
                    {statusText} · {summary.progress.completedSessions}/{b.targetSessions}{' '}
                    {en ? 'sessions' : 'Einheiten'} · {b.startedDateKey}
                    {b.endedDateKey ? ` – ${b.endedDateKey}` : ''}
                  </p>
                </div>
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4 text-ink-tertiary shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ink-tertiary shrink-0" />
                )}
              </button>

              <MotionDisclosure open={isExpanded}>
                <div className="border-t border-white/[0.06] px-3.5 py-3 space-y-2.5 text-[12px]">
                  <p className="text-ink-secondary tabular-nums">
                    {summary.totalWorkingSetsLogged}{' '}
                    {en ? 'logged working sets' : 'protokollierte Arbeitssätze'}
                    {summary.progress.deloadLogs.length > 0
                      ? ` · ${summary.progress.deloadLogs.length} ${
                          en ? 'recovery sessions' : 'Erholungseinheiten'
                        }`
                      : ''}
                  </p>
                  {summary.topGains.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                        {en ? 'Recorded progress' : 'Erzielte Entwicklung'}
                      </p>
                      {summary.topGains.map((g) => (
                        <div
                          key={g.exerciseId}
                          className="flex items-center justify-between gap-2 tabular-nums"
                        >
                          <span className="text-white/90 truncate">{g.exerciseName}</span>
                          <span className="text-ink-secondary shrink-0">
                            {g.startSummary} → <strong className="text-white">{g.endSummary}</strong>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1 pt-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {en ? 'Saved block states' : 'Gespeicherte Blockstände'}
                    </p>
                    {summary.snapshotsWithCounts.map(({ snapshot, sessionsLoggedCount, totalSetsPerCycle }) => (
                      <div
                        key={snapshot.id}
                        className="rounded-xl bg-white/[0.03] px-2.5 py-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 tabular-nums">
                          <span className="font-medium text-white/90">
                            Rev. {snapshot.planRevision} · {snapshot.label}
                          </span>
                          <span className="text-[11px] text-ink-secondary">
                            {totalSetsPerCycle} {en ? 'sets' : 'Sätze'} · {sessionsLoggedCount}{' '}
                            {en ? 'workouts' : 'Einh.'}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-tertiary">
                          {snapshot.units
                            .map(
                              (u) =>
                                `${localizeTemplateText(u.code, language)} (${u.slots.reduce(
                                  (s, x) => s + x.targetSets,
                                  0,
                                )})`,
                            )
                            .join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </MotionDisclosure>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={
        activeBlock
          ? en
            ? 'Training block'
            : 'Trainingsblock'
          : en
            ? 'Start training block'
            : 'Trainingsblock starten'
      }
      subtitle={
        activeBlock
          ? `${plan.name} · Rev. ${plan.revision || 1}`
          : en
            ? `Optional multi-week focus on ${plan.name}`
            : `Optionaler Mehrwochen-Rahmen für „${plan.name}“`
      }
    >
      {/* ==================== SETUP MODE (NO ACTIVE BLOCK) ==================== */}
      {!activeBlock && initialPreview && (
        <div className="space-y-4 pb-2">
          {/* 1. Goal Selection */}
          <div className="space-y-2">
            <p className="text-[12px] font-medium text-ink-secondary">
              {en ? 'Goal for this block' : 'Ziel für diesen Block'}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {GOAL_OPTIONS.map((g) => {
                const selected = setupDraft.goal === g;
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      haptics.detent();
                      setSetupDraft((prev) => ({
                        ...prev,
                        goal: g,
                        phaseMode:
                          g === 'consistency'
                            ? 'steady'
                            : prev.phaseMode,
                      }));
                    }}
                    className={`min-h-11 rounded-2xl px-3 py-2.5 text-left transition-colors active:scale-[0.985] ${
                      selected
                        ? 'text-black font-semibold'
                        : 'bg-white/[0.055] text-white/85 font-medium'
                    }`}
                    style={selected ? { backgroundColor: 'var(--app-action)' } : undefined}
                  >
                    <span className="block text-[13.5px] leading-tight">
                      {blockGoalLabel(g, language)}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[12px] leading-relaxed text-ink-secondary">
              {blockGoalDescription(setupDraft.goal, language)}
            </p>
          </div>

          {/* 2. Duration / Session Sequence */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-medium text-ink-secondary">
                {en ? 'Flexible timeframe' : 'Flexibler Zeitraum'}
              </p>
              <span className="text-[12px] font-semibold text-white tabular-nums">
                {initialPreview.targetSessions} {en ? 'sessions' : 'Einheiten'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {WEEK_PRESETS.map((weeks) => {
                const active = !setupSessionInput.trim() && setupDraft.plannedWeeks === weeks;
                const estSessions = weeks * initialPreview.sessionsPerCycle;
                return (
                  <button
                    key={weeks}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      haptics.detent();
                      setSetupSessionInput('');
                      setSetupDraft((prev) => ({ ...prev, plannedWeeks: weeks }));
                    }}
                    className={`min-h-11 rounded-2xl px-2.5 py-2 text-center transition-colors ${
                      active
                        ? 'text-black font-semibold'
                        : 'bg-white/[0.055] text-white/85 font-medium'
                    }`}
                    style={active ? { backgroundColor: 'var(--app-action)' } : undefined}
                  >
                    <span className="block text-[13.5px] tabular-nums">
                      {weeks} {en ? 'weeks' : 'Wochen'}
                    </span>
                    <span
                      className={`block text-[10.5px] tabular-nums ${
                        active ? 'text-black/75' : 'text-ink-secondary'
                      }`}
                    >
                      {estSessions} {en ? 'workouts' : 'Einheiten'}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] text-ink-tertiary leading-snug">
              {en
                ? 'Counts completed workouts — missed or shifted weekdays automatically extend the calendar window without losing sessions.'
                : 'Zählt absolvierte Einheiten – verschobene oder ausgelassene Tage strecken den Zeitraum automatisch ohne Überkorrektur.'}
            </p>
          </div>

          {/* 3. Muscle Priorities (Directly visible when Priority Focus chosen, otherwise compact optional) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-medium text-ink-secondary">
                {en
                  ? 'Muscle priorities (optional, up to 2)'
                  : 'Muskelprioritäten (optional, bis zu 2)'}
              </p>
              {setupDraft.priorityMuscles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setSetupDraft((prev) => ({ ...prev, priorityMuscles: [] }));
                  }}
                  className="text-[11.5px] font-medium text-ink-secondary active:text-white"
                >
                  {en ? 'Clear' : 'Zurücksetzen'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BLOCK_MUSCLE_ORDER.map((focus) => {
                const picked = setupDraft.priorityMuscles.includes(focus);
                const wkSets = baseWeeklyVolume?.[focus]?.fractional ?? 0;
                return (
                  <button
                    key={focus}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => toggleDraftPriority(focus)}
                    className={`min-h-11 rounded-full px-3.5 text-[12.5px] font-medium border transition-colors inline-flex items-center gap-1.5 ${
                      picked
                        ? 'border-transparent text-black font-semibold'
                        : 'bg-white/[0.045] border-white/[0.08] text-white/85'
                    }`}
                    style={picked ? { backgroundColor: 'var(--app-action)' } : undefined}
                  >
                    <span>{blockFocusLabel(focus, language)}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        picked ? 'text-black/70' : 'text-ink-tertiary'
                      }`}
                    >
                      {wkSets}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Advanced Options (Progressive Disclosure) */}
          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] overflow-hidden">
            <button
              type="button"
              aria-expanded={setupAdvancedOpen}
              onClick={() => {
                haptics.detent();
                setSetupAdvancedOpen((v) => !v);
              }}
              className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-medium text-white">
                <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
                {en
                  ? 'Phases, progression & details (optional)'
                  : 'Phasen, Progression & Details (optional)'}
              </span>
              {setupAdvancedOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-secondary shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-secondary shrink-0" />
              )}
            </button>

            <MotionDisclosure open={setupAdvancedOpen}>
              <div className="border-t border-white/[0.06] px-3.5 py-3 space-y-3.5">
                <div>
                  <label className="block text-[12px] text-ink-secondary mb-1">
                    {en ? 'Custom block name' : 'Eigener Blockname'}
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={setupDraft.name ?? ''}
                    onChange={(e) =>
                      setSetupDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder={initialPreview.resolvedName}
                    className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[12px] text-ink-secondary mb-1">
                      {en ? 'Exact sessions' : 'Exakte Einheiten'}
                    </label>
                    <input
                      type="number"
                      min={4}
                      max={60}
                      inputMode="numeric"
                      value={setupSessionInput}
                      onChange={(e) => setSetupSessionInput(e.target.value)}
                      placeholder={String(initialPreview.targetSessions)}
                      className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums placeholder:text-ink-tertiary"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-ink-secondary mb-1">
                      {en ? 'Time cap (min)' : 'Zeitlimit (Min.)'}
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={150}
                      step={5}
                      inputMode="numeric"
                      value={setupTimeCapInput}
                      onChange={(e) => setSetupTimeCapInput(e.target.value)}
                      placeholder={en ? 'None' : 'Kein Limit'}
                      className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums placeholder:text-ink-tertiary"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[12px] text-ink-secondary">
                    {en ? 'Phase structure' : 'Phasenstruktur'}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['steady', en ? 'Steady build' : 'Konstant'],
                        ['accumulate_intensify', en ? 'Build → Intensify' : 'Aufbau → Intensiv'],
                      ] as Array<[BlockPhaseMode, string]>
                    ).map(([mode, label]) => {
                      const on = setupDraft.phaseMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            haptics.detent();
                            setSetupDraft((prev) => ({ ...prev, phaseMode: mode }));
                          }}
                          className={`min-h-11 rounded-xl px-2.5 text-[12.5px] font-medium transition-colors ${
                            on
                              ? 'text-black font-semibold'
                              : 'bg-white/[0.05] text-white/85'
                          }`}
                          style={on ? { backgroundColor: 'var(--app-action)' } : undefined}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[12px] text-ink-secondary">
                    {en ? 'Recovery phase (Deload)' : 'Erholungsphase (Deload)'}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['on_demand', en ? 'When needed' : 'Bei Bedarf'],
                        ['planned_end', en ? 'At block end' : 'Am Ende'],
                        ['none', en ? 'Off' : 'Aus'],
                      ] as Array<[BlockRecoveryPolicy, string]>
                    ).map(([pol, label]) => {
                      const on = setupDraft.recoveryPolicy === pol;
                      return (
                        <button
                          key={pol}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            haptics.detent();
                            setSetupDraft((prev) => ({ ...prev, recoveryPolicy: pol }));
                          }}
                          className={`min-h-11 rounded-xl px-2 text-[12px] font-medium transition-colors ${
                            on
                              ? 'text-black font-semibold'
                              : 'bg-white/[0.05] text-white/85'
                          }`}
                          style={on ? { backgroundColor: 'var(--app-action)' } : undefined}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[12px] text-ink-secondary">
                    {en ? 'Progression default' : 'Progressionsstrategie'}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['keep', en ? 'Keep current' : 'Wie bisher'],
                        ['double_rir2', 'Double · RIR 2'],
                        ['linear_load_rir2', en ? 'Linear · RIR 2' : 'Linear · RIR 2'],
                        ['linear_reps', en ? 'Rep build' : 'Wdh.-Ausbau'],
                      ] as Array<[BlockSetupDraft['progressionPreset'], string]>
                    ).map(([preset, label]) => {
                      const on = setupDraft.progressionPreset === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            haptics.detent();
                            setSetupDraft((prev) => ({ ...prev, progressionPreset: preset }));
                          }}
                          className={`min-h-11 rounded-xl px-2.5 text-[12.5px] font-medium transition-colors ${
                            on
                              ? 'text-black font-semibold'
                              : 'bg-white/[0.05] text-white/85'
                          }`}
                          style={on ? { backgroundColor: 'var(--app-action)' } : undefined}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {setupDraft.priorityMuscles.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={Boolean(setupDraft.applyInitialPriorityBoost)}
                    onClick={() => {
                      haptics.detent();
                      setSetupDraft((prev) => ({
                        ...prev,
                        applyInitialPriorityBoost: !prev.applyInitialPriorityBoost,
                      }));
                    }}
                    className="w-full min-h-11 rounded-xl bg-white/[0.05] px-3 py-2 flex items-center justify-between gap-2 text-left"
                  >
                    <span className="text-[12.5px] text-white/90">
                      {en
                        ? 'Preview +1 starting set for priority muscles'
                        : 'Zum Start +1 Satz für Schwerpunkt vormerken'}
                    </span>
                    <span
                      className="text-[12px] font-semibold"
                      style={{
                        color: setupDraft.applyInitialPriorityBoost
                          ? 'var(--app-action)'
                          : 'rgba(255,255,255,0.45)',
                      }}
                    >
                      {setupDraft.applyInitialPriorityBoost ? (en ? 'On' : 'An') : en ? 'Off' : 'Aus'}
                    </span>
                  </button>
                )}
              </div>
            </MotionDisclosure>
          </div>

          {/* 5. Preview of Initial Plan Modifications (only shown when changes exist) */}
          {initialPreview.changes.length > 0 && (
            <div className="rounded-2xl bg-black/35 border border-white/[0.08] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-semibold text-white">
                  {en ? 'Preview of initial plan changes' : 'Vorschau zum Blockstart'}
                </p>
                <span className="text-[11px] text-ink-tertiary">
                  {en ? 'Future sessions only' : 'Nur künftige Einheiten'}
                </span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {initialPreview.changes.map((c) =>
                  renderChangeRow(c, selectedInitChangeIds, (id) =>
                    setSelectedInitChangeIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    }),
                  ),
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartBlock()}
            className="w-full h-[52px] rounded-full bg-white text-[15.5px] font-semibold text-black active:scale-[0.985] transition-transform disabled:opacity-45"
          >
            {en
              ? `Start block (${initialPreview.targetSessions} sessions)`
              : `Trainingsblock starten (${initialPreview.targetSessions} Einheiten)`}
          </button>

          {/* Past Blocks History (even when no active block is running) */}
          {archivedBlocks.length > 0 && (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] overflow-hidden">
              <button
                type="button"
                aria-expanded={historyOpen}
                onClick={() => {
                  haptics.selection();
                  setHistoryOpen((v) => !v);
                }}
                className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
              >
                <span className="inline-flex items-center gap-2 text-[13px] font-medium text-white/90">
                  <History className="h-3.5 w-3.5 text-ink-secondary" />
                  {en
                    ? `Previous blocks (${archivedBlocks.length})`
                    : `Frühere Blöcke (${archivedBlocks.length})`}
                </span>
                {historyOpen ? (
                  <ChevronUp className="h-4 w-4 text-ink-secondary" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ink-secondary" />
                )}
              </button>
              <MotionDisclosure open={historyOpen}>
                <div className="border-t border-white/[0.06] p-3">
                  {renderArchivedBlocksList(archivedBlocks)}
                </div>
              </MotionDisclosure>
            </div>
          )}
        </div>
      )}

      {/* ==================== ACTIVE BLOCK MODE ==================== */}
      {activeBlock && evaluation && activeSummary && (
        <div className="space-y-4 pb-2">
          {/* 1. Block Status Overview */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                  {blockGoalLabel(activeBlock.goal, language)} ·{' '}
                  {blockPhaseLabel(activeBlock.currentPhase, language)}
                </p>
                <h3 className="text-[19px] font-bold text-white leading-snug mt-0.5 truncate">
                  {activeBlock.name}
                </h3>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums"
                style={{
                  backgroundColor:
                    activeBlock.currentPhase === 'deload'
                      ? 'rgba(255, 159, 10, 0.16)'
                      : 'rgba(var(--app-action-rgb), 0.16)',
                  color:
                    activeBlock.currentPhase === 'deload'
                      ? '#FF9F0A'
                      : 'var(--app-action)',
                }}
              >
                {activeBlock.currentPhase === 'deload'
                  ? `${evaluation.progress.deloadCompletedSessions}/${evaluation.progress.deloadTargetSessions}`
                  : `${evaluation.progress.completedSessions}/${evaluation.progress.targetSessions}`}
              </span>
            </div>

            {/* Clean Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(
                      4,
                      Math.round(
                        (activeBlock.currentPhase === 'deload'
                          ? evaluation.progress.deloadCompletedSessions /
                            Math.max(1, evaluation.progress.deloadTargetSessions)
                          : evaluation.progress.progressRatio) * 100,
                      ),
                    )}%`,
                    backgroundColor:
                      activeBlock.currentPhase === 'deload'
                        ? '#FF9F0A'
                        : evaluation.progress.isTargetReached
                          ? '#30D158'
                          : 'var(--app-action)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11.5px] text-ink-secondary tabular-nums">
                <span>
                  {en ? 'Cycle' : 'Runde'} {evaluation.progress.currentCycle}/
                  {evaluation.progress.totalCycles} · {en ? 'since' : 'seit'}{' '}
                  {activeBlock.startedDateKey}
                </span>
                <span>
                  {evaluation.progress.remainingSessions === 0
                    ? en
                      ? 'Target reached'
                      : 'Ziel erreicht'
                    : en
                      ? `${evaluation.progress.remainingSessions} left`
                      : `noch ${evaluation.progress.remainingSessions} offen`}
                </span>
              </div>
            </div>

            {activeBlock.priorityMuscles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11.5px] text-ink-secondary mr-0.5">
                  {en ? 'Focus:' : 'Schwerpunkt:'}
                </span>
                {activeBlock.priorityMuscles.map((focus) => (
                  <span
                    key={focus}
                    className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11.5px] font-medium text-white tabular-nums"
                  >
                    {blockFocusLabel(focus, language)} ·{' '}
                    {evaluation.plannedWeeklyVolume[focus]?.fractional ?? 0}{' '}
                    {en ? 'sets/wk' : 'Sätze/Wo.'}
                  </span>
                ))}
              </div>
            )}

            {!evaluation.proposal && (
              <div className="border-t border-white/[0.06] pt-2.5">
                <p className="text-[13px] font-semibold text-white">
                  {evaluation.headline}
                </p>
                <p className="text-[12px] text-ink-secondary leading-relaxed mt-0.5">
                  {evaluation.detail}
                </p>
              </div>
            )}
          </div>

          {/* 2. Evidence-Based Proposal Preview & Confirmation */}
          {evaluation.proposal && (
            <div className="rounded-2xl bg-black/45 border border-white/[0.12] p-4 space-y-3.5">
              <div className="flex items-start gap-2.5">
                <Sparkles
                  className="h-4 w-4 shrink-0 mt-0.5"
                  style={{
                    color:
                      evaluation.proposal.kind === 'deload_suggestion'
                        ? '#FF9F0A'
                        : 'var(--app-action)',
                  }}
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-[15px] font-bold text-white leading-snug">
                    {evaluation.proposal.headline}
                  </p>
                  <p className="text-[12.5px] text-ink-secondary leading-relaxed">
                    {evaluation.proposal.why}
                  </p>
                </div>
              </div>

              {evaluation.proposal.uncertaintyNote && (
                <p className="rounded-xl bg-white/[0.04] px-3 py-2 text-[11.5px] text-ink-secondary leading-relaxed">
                  {evaluation.proposal.uncertaintyNote}
                </p>
              )}

              {evaluation.proposal.changes.length > 0 && (
                <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 divide-y divide-white/[0.06]">
                  {evaluation.proposal.changes.map((c) =>
                    renderChangeRow(c, selectedProposalIds, (id) =>
                      setSelectedProposalIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      }),
                    ),
                  )}
                </div>
              )}

              {/* Factual Block Gains on Completion */}
              {(evaluation.proposal.kind === 'block_complete' ||
                (evaluation.proposal.kind === 'deload_complete' &&
                  evaluation.progress.isTargetReached)) &&
                activeSummary.topGains.length > 0 && (
                  <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {en ? 'Block progression highlights' : 'Entwicklung im Block'}
                    </p>
                    {activeSummary.topGains.map((g) => (
                      <div
                        key={g.exerciseId}
                        className="flex items-center justify-between gap-2 text-[12.5px] tabular-nums"
                      >
                        <span className="text-white/90 truncate">{g.exerciseName}</span>
                        <span className="text-ink-secondary shrink-0">
                          {g.startSummary} →{' '}
                          <strong className="text-accent-green">{g.endSummary}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

              <p className="text-[11px] text-ink-tertiary leading-relaxed">
                {evaluation.proposal.scienceNote}{' '}
                {en
                  ? 'Applies only to future workouts; past logs never change.'
                  : 'Gilt ausschließlich für zukünftige Einheiten; vergangene Trainings bleiben unverändert.'}
              </p>

              {/* Proposal Action Buttons */}
              {evaluation.proposal.kind === 'deload_suggestion' ? (
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleProposalAction('accept')}
                    className="w-full min-h-12 rounded-full bg-white text-[14.5px] font-semibold text-black active:scale-[0.985] transition-transform disabled:opacity-45"
                  >
                    {en
                      ? `Start recovery cycle (${activeBlock.sessionsPerCycle} workouts)`
                      : `Erholungszyklus starten (${activeBlock.sessionsPerCycle} Einheiten)`}
                  </button>
                  {!evaluation.progress.isTargetReached && onChooseLowSleepForToday && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProposalAction('alternative_low_sleep')}
                      className="w-full min-h-11 rounded-full bg-white/[0.08] text-[13.5px] font-semibold text-white active:bg-white/[0.14]"
                    >
                      {en
                        ? 'Only ease next session (“Low sleep”)'
                        : 'Nur nächste Einheit leichter („Wenig Schlaf“)'}
                    </button>
                  )}
                  {evaluation.progress.isTargetReached ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleFinishOrCancel('complete')}
                      className="w-full min-h-11 rounded-full bg-white/[0.08] text-[13.5px] font-medium text-white active:bg-white/[0.14]"
                    >
                      {en
                        ? 'Skip recovery & complete block directly'
                        : 'Ohne Erholungsphase direkt abschließen'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProposalAction('decline')}
                      className="w-full min-h-11 rounded-full bg-white/[0.04] text-[13px] font-medium text-ink-secondary active:text-white"
                    >
                      {en
                        ? 'Decline & continue regular plan'
                        : 'Ablehnen & unverändert weitertrainieren'}
                    </button>
                  )}
                </div>
              ) : evaluation.proposal.kind === 'deload_complete' ? (
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleProposalAction(
                        'accept',
                        evaluation.progress.isTargetReached,
                      )
                    }
                    className="w-full min-h-12 rounded-full bg-white text-[14.5px] font-semibold text-black active:scale-[0.985] transition-transform disabled:opacity-45"
                  >
                    {evaluation.progress.isTargetReached
                      ? en
                        ? 'Restore volume & complete block'
                        : 'Normalvolumen laden & Block abschließen'
                      : en
                        ? 'Restore regular volume & continue'
                        : 'Normalvolumen laden & Block fortsetzen'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExtendBlock(1)}
                    className="w-full min-h-11 rounded-full bg-white/[0.08] text-[13.5px] font-medium text-white active:bg-white/[0.14]"
                  >
                    {en
                      ? `Extend block (+${activeBlock.sessionsPerCycle} sessions)`
                      : `Block verlängern (+${activeBlock.sessionsPerCycle} Einheiten)`}
                  </button>
                </div>
              ) : evaluation.proposal.kind === 'block_complete' ? (
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleProposalAction('accept')}
                    className="w-full min-h-12 rounded-full bg-white text-[14.5px] font-semibold text-black active:scale-[0.985] transition-transform disabled:opacity-45"
                  >
                    {en ? 'Complete training block' : 'Trainingsblock abschließen'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExtendBlock(1)}
                    className="w-full min-h-11 rounded-full bg-white/[0.08] text-[13.5px] font-medium text-white active:bg-white/[0.14]"
                  >
                    {en
                      ? `Extend by 1 cycle (+${activeBlock.sessionsPerCycle} sessions)`
                      : `Um 1 Runde verlängern (+${activeBlock.sessionsPerCycle} Einheiten)`}
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-0.5">
                  <button
                    type="button"
                    disabled={busy || (evaluation.proposal.allowPartialSelection && selectedProposalIds.size === 0)}
                    onClick={() => void handleProposalAction('accept')}
                    className="w-full min-h-12 rounded-full bg-white text-[14.5px] font-semibold text-black active:scale-[0.985] transition-transform disabled:opacity-40"
                  >
                    {en ? 'Confirm & apply for future workouts' : 'Für künftige Einheiten übernehmen'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleProposalAction('decline')}
                    className="w-full min-h-11 rounded-full bg-white/[0.05] text-[13px] font-medium text-ink-secondary active:text-white"
                  >
                    {en ? 'Keep current plan unchanged' : 'Plan unverändert beibehalten'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 3. Recorded Progress so far (when not already shown in block_complete proposal) */}
          {evaluation.proposal?.kind !== 'block_complete' &&
            activeSummary.topGains.length > 0 && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white/90">
                  <Target className="h-3.5 w-3.5 text-accent-green" />
                  {en ? 'Progress in this block' : 'Bisherige Entwicklung im Block'}
                </div>
                <div className="space-y-1.5">
                  {activeSummary.topGains.map((g) => (
                    <div
                      key={g.exerciseId}
                      className="flex items-center justify-between gap-2 text-[12.5px] tabular-nums"
                    >
                      <span className="text-ink-secondary truncate">{g.exerciseName}</span>
                      <span className="text-white shrink-0">
                        {g.startSummary} →{' '}
                        <strong className="text-accent-green">{g.endSummary}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {/* 4. Edit & Lifecycle Controls (Progressive Disclosure) */}
          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] overflow-hidden">
            <button
              type="button"
              aria-expanded={manageOpen}
              onClick={() => {
                haptics.detent();
                setManageOpen((v) => !v);
              }}
              className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-medium text-white">
                <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
                {en
                  ? 'Priorities, recovery & block controls'
                  : 'Prioritäten, Erholung & Block-Steuerung'}
              </span>
              {manageOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-secondary" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              )}
            </button>

            <MotionDisclosure open={manageOpen}>
              <div className="border-t border-white/[0.06] px-3.5 py-3 space-y-3.5">
                {/* Priority Muscles Live Edit */}
                <div className="space-y-1.5">
                  <p className="text-[12px] text-ink-secondary">
                    {en ? 'Muscle priorities (up to 2)' : 'Muskelprioritäten (bis zu 2)'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {BLOCK_MUSCLE_ORDER.map((focus) => {
                      const on = activeBlock.priorityMuscles.includes(focus);
                      return (
                        <button
                          key={focus}
                          type="button"
                          aria-pressed={on}
                          onClick={() => void toggleActivePriority(focus)}
                          className={`min-h-10 rounded-full px-3 text-[12px] font-medium border transition-colors ${
                            on
                              ? 'border-transparent text-black font-semibold'
                              : 'bg-white/[0.04] border-white/[0.08] text-white/80'
                          }`}
                          style={on ? { backgroundColor: 'var(--app-action)' } : undefined}
                        >
                          {blockFocusLabel(focus, language)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Target Sessions & Time Cap */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[12px] text-ink-secondary mb-1">
                      {en ? 'Target sessions' : 'Ziel-Einheiten'}
                    </label>
                    <input
                      type="number"
                      min={4}
                      max={80}
                      inputMode="numeric"
                      value={editTargetInput}
                      onChange={(e) => setEditTargetInput(e.target.value)}
                      onBlur={() => {
                        const n = Number(editTargetInput);
                        if (Number.isFinite(n) && n >= 4 && Math.round(n) !== activeBlock.targetSessions) {
                          void updateActiveBlockMetadata({ targetSessions: Math.round(n) });
                        } else {
                          setEditTargetInput(String(activeBlock.targetSessions));
                        }
                      }}
                      className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-ink-secondary mb-1">
                      {en ? 'Time cap (min)' : 'Zeitlimit (Min.)'}
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={150}
                      step={5}
                      inputMode="numeric"
                      value={editTimeCapInput}
                      placeholder={en ? 'None' : 'Kein Limit'}
                      onChange={(e) => setEditTimeCapInput(e.target.value)}
                      onBlur={() => {
                        const raw = editTimeCapInput.trim();
                        if (!raw) {
                          if (activeBlock.maxSessionMinutes !== undefined) {
                            void updateActiveBlockMetadata({ maxSessionMinutes: null });
                          }
                          return;
                        }
                        const n = Number(raw);
                        if (Number.isFinite(n) && n >= 20) {
                          void updateActiveBlockMetadata({ maxSessionMinutes: Math.round(n) });
                        }
                      }}
                      className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white tabular-nums placeholder:text-ink-tertiary"
                    />
                  </div>
                </div>

                {/* Manual Deload Preview / Exit */}
                {activeBlock.currentPhase === 'deload' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const ok = await endDeloadEarlyOnActiveBlock({ lang: language });
                        if (ok) {
                          haptics.stoneClick();
                          onStatusMessage?.(
                            en
                              ? 'Recovery phase ended · regular volume restored.'
                              : 'Erholungsphase beendet · reguläres Volumen wiederhergestellt.',
                          );
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="w-full min-h-11 rounded-xl bg-white/[0.08] px-3 text-[13px] font-semibold text-white flex items-center justify-center gap-1.5 active:bg-white/[0.14]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {en
                      ? 'End recovery phase early & restore volume'
                      : 'Erholungsphase beenden & Normalvolumen laden'}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        haptics.selection();
                        setManualDeloadPreviewOpen((v) => !v);
                      }}
                      className="w-full min-h-11 rounded-xl bg-white/[0.06] px-3 text-[13px] font-medium text-white flex items-center justify-center gap-1.5 active:bg-white/[0.12]"
                    >
                      <Layers className="h-3.5 w-3.5 text-ink-secondary" />
                      {en
                        ? 'Preview optional recovery cycle (Deload)'
                        : 'Optionale Erholungsphase (Deload) prüfen'}
                    </button>
                    <MotionDisclosure open={manualDeloadPreviewOpen}>
                      {manualDeloadPreview && (
                        <div className="rounded-xl bg-black/35 border border-white/[0.08] p-3 space-y-2.5">
                          {manualDeloadPreview.changes.map((c) => (
                            <div key={c.id} className="space-y-1">
                              <p className="text-[12.5px] font-semibold text-white">
                                {c.beforeLabel} → {c.afterLabel}
                              </p>
                              <p className="text-[11.5px] text-ink-secondary">{c.reason}</p>
                            </div>
                          ))}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const ok = await startManualDeloadOnActiveBlock({
                                  lang: language,
                                });
                                if (ok) {
                                  haptics.stoneClick();
                                  setManualDeloadPreviewOpen(false);
                                  onStatusMessage?.(
                                    en
                                      ? 'Recovery cycle started for future workouts.'
                                      : 'Erholungszyklus für künftige Einheiten gestartet.',
                                  );
                                }
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="w-full min-h-11 rounded-full bg-white text-[13.5px] font-semibold text-black"
                          >
                            {en
                              ? `Confirm recovery cycle (${activeBlock.sessionsPerCycle} sessions)`
                              : `Erholungszyklus starten (${activeBlock.sessionsPerCycle} Einheiten)`}
                          </button>
                        </div>
                      )}
                    </MotionDisclosure>
                  </div>
                )}

                {/* Extend / Complete / Cancel */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExtendBlock(1)}
                    className="min-h-11 rounded-xl bg-white/[0.06] px-2.5 text-[12.5px] font-semibold text-white flex items-center justify-center gap-1 active:bg-white/[0.12]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {en
                      ? `+${activeBlock.sessionsPerCycle} sessions`
                      : `+${activeBlock.sessionsPerCycle} Einheiten`}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFinishOrCancel('complete')}
                    className="min-h-11 rounded-xl bg-white/[0.06] px-2.5 text-[12.5px] font-semibold text-white flex items-center justify-center gap-1 active:bg-white/[0.12]"
                  >
                    <Check className="h-3.5 w-3.5 text-accent-green" />
                    {en ? 'Complete now' : 'Abschließen'}
                  </button>
                </div>

                {!confirmCancelOpen ? (
                  <button
                    type="button"
                    onClick={() => {
                      haptics.selection();
                      setConfirmCancelOpen(true);
                    }}
                    className="w-full min-h-11 rounded-xl bg-white/[0.03] text-[12.5px] font-medium text-accent-red active:bg-white/[0.08]"
                  >
                    {en ? 'Cancel training block' : 'Trainingsblock abbrechen'}
                  </button>
                ) : (
                  <div className="rounded-xl bg-accent-red/10 border border-accent-red/25 p-3 space-y-2">
                    <p className="text-[12px] text-white/90 leading-snug">
                      {en
                        ? 'End this block early? Your workout plan and all logged sessions stay intact (if in recovery phase, regular sets are restored).'
                        : 'Block vorzeitig beenden? Dein Trainingsplan und alle protokollierten Einheiten bleiben vollständig erhalten (in der Erholungsphase wird dein Normalvolumen wiederhergestellt).'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleFinishOrCancel('cancel')}
                        className="min-h-11 rounded-full bg-accent-red text-[13px] font-semibold text-white"
                      >
                        {en ? 'End block' : 'Block beenden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelOpen(false)}
                        className="min-h-11 rounded-full bg-white/[0.08] text-[13px] font-medium text-white"
                      >
                        {en ? 'Keep active' : 'Weiterführen'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </MotionDisclosure>
          </div>

          {/* 5. Reconstructable Block States & Earlier Blocks (Progressive Disclosure) */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] overflow-hidden">
            <button
              type="button"
              aria-expanded={historyOpen}
              onClick={() => {
                haptics.selection();
                setHistoryOpen((v) => !v);
              }}
              className="w-full min-h-11 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-medium text-white/90">
                <History className="h-3.5 w-3.5 text-ink-secondary" />
                {en
                  ? `Block states & history (${activeSummary.snapshotsWithCounts.length})`
                  : `Blockstände & Verlauf (${activeSummary.snapshotsWithCounts.length})`}
              </span>
              {historyOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-secondary" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              )}
            </button>

            <MotionDisclosure open={historyOpen}>
              <div className="border-t border-white/[0.06] p-3.5 space-y-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                    {en ? 'Reconstructable revisions' : 'Rekonstruierbare Blockstände'}
                  </p>
                  {activeSummary.snapshotsWithCounts.map(
                    ({ snapshot, sessionsLoggedCount, totalSetsPerCycle }) => {
                      const openSnap = inspectedSnapshotId === snapshot.id;
                      return (
                        <div
                          key={snapshot.id}
                          className="rounded-xl bg-black/30 border border-white/[0.06] overflow-hidden"
                        >
                          <button
                            type="button"
                            aria-expanded={openSnap}
                            onClick={() => {
                              haptics.selection();
                              setInspectedSnapshotId(openSnap ? null : snapshot.id);
                            }}
                            className="w-full min-h-11 px-3 py-2 flex items-center justify-between gap-2 text-left"
                          >
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-white truncate">
                                Rev. {snapshot.planRevision} · {snapshot.label}
                              </p>
                              <p className="text-[11px] text-ink-secondary tabular-nums">
                                {blockPhaseLabel(snapshot.phase, language)} · {totalSetsPerCycle}{' '}
                                {en ? 'sets/cycle' : 'Sätze/Zyklus'} · {sessionsLoggedCount}{' '}
                                {en ? 'logged' : 'absolviert'}
                              </p>
                            </div>
                            {openSnap ? (
                              <ChevronUp className="h-3.5 w-3.5 text-ink-tertiary shrink-0" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-ink-tertiary shrink-0" />
                            )}
                          </button>
                          <MotionDisclosure open={openSnap}>
                            <div className="border-t border-white/[0.05] px-3 py-2.5 space-y-2 text-[11.5px]">
                              {snapshot.units.map((u) => (
                                <div key={u.id} className="space-y-0.5">
                                  <p className="font-semibold text-white/90">
                                    {localizeTemplateText(u.code, language)}
                                  </p>
                                  <p className="text-ink-secondary leading-relaxed tabular-nums">
                                    {u.slots
                                      .map((s) => {
                                        const ex = exercisesMap.get(s.primaryExerciseId);
                                        const exName = localizeExerciseName(
                                          s.primaryExerciseId,
                                          ex?.name ?? s.primaryExerciseId,
                                          language,
                                        );
                                        return `${exName} (${s.targetSets}×${s.minReps}–${s.maxReps})`;
                                      })
                                      .join(' · ')}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </MotionDisclosure>
                        </div>
                      );
                    },
                  )}
                </div>

                {archivedBlocks.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {en ? 'Previous blocks' : 'Frühere Blöcke'}
                    </p>
                    {renderArchivedBlocksList(archivedBlocks)}
                  </div>
                )}
              </div>
            </MotionDisclosure>
          </div>
        </div>
      )}
    </ModalSheet>
  );
};
