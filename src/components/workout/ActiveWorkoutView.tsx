import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Minus,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import { unlockAudio, useScreenWakeLock } from '../../engine/hardware';
import {
  calculateE1Rm,
  calculateWarmupSets,
  computeProgressionTarget,
  formatWeight,
} from '../../engine/progression';
import { evaluateStrengthLevel } from '../../engine/standards';
import {
  buildActiveSetsForExercise,
  getHistoryForExercise,
} from '../../engine/workoutActions';
import {
  MUSCLE_LABELS,
  type ActiveSet,
  type ActiveWorkout,
  type EquipmentSetup,
  type Exercise,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { SparkleBadge } from '../ui/SparkleBadge';
import { StrengthTierBar } from '../ui/StrengthTierBar';
import { TactileNumber } from '../ui/TactileNumber';

interface ActiveWorkoutViewProps {
  active: ActiveWorkout;
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  allExercises: Exercise[];
  logs: WorkoutLog[];
  userBodyweightKg: number;
  onRequestFinish: () => void;
  onDiscardWorkout: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatRestClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ActiveWorkoutView: React.FC<ActiveWorkoutViewProps> = ({
  active,
  templates,
  exercisesMap,
  allExercises,
  logs,
  userBodyweightKg,
  onRequestFinish,
  onDiscardWorkout,
}) => {
  useScreenWakeLock(true);

  const [elapsedSec, setElapsedSec] = useState(
    Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000)),
  );
  const [showCues, setShowCues] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [warmupsChecked, setWarmupsChecked] = useState<Record<string, boolean>>({});
  const [justCompletedSetId, setJustCompletedSetId] = useState<string | null>(null);
  const [celebratingSlotId, setCelebratingSlotId] = useState<string | null>(null);
  const [padState, setPadState] = useState<{
    setId: string;
    field: 'weight' | 'reps';
    value: number;
    label: string;
  } | null>(null);
  const [setupDraft, setSetupDraft] = useState<EquipmentSetup>({});

  // Track which exercises were already allDone so we bounce only on transition to complete!
  const prevAllDoneRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active.startedAt]);

  useEffect(() => {
    for (const exState of active.exercises) {
      const allDone =
        exState.sets.length > 0 && exState.sets.every((s) => s.completed);
      const wasDone = Boolean(prevAllDoneRef.current[exState.slotId]);
      if (allDone && !wasDone) {
        setCelebratingSlotId(exState.slotId);
        const timer = window.setTimeout(() => setCelebratingSlotId(null), 500);
        prevAllDoneRef.current[exState.slotId] = allDone;
        return () => window.clearTimeout(timer);
      }
      prevAllDoneRef.current[exState.slotId] = allDone;
    }
  }, [active.exercises]);

  const currentIdx = Math.min(
    Math.max(0, active.currentExerciseIndex),
    Math.max(0, active.exercises.length - 1),
  );
  const currentItem = active.exercises[currentIdx];
  const currentExercise = exercisesMap.get(currentItem?.exerciseId ?? '');

  const currentTemplate = templates.find((t) => t.id === active.templateId);
  const currentSlot = currentTemplate?.slots.find(
    (s) => s.slotId === currentItem?.slotId,
  );

  const historyNewestFirst = useMemo(() => {
    if (!currentItem) return [];
    return getHistoryForExercise(currentItem.exerciseId, logs);
  }, [currentItem, logs]);

  const progression = useMemo(() => {
    if (!currentItem || !currentExercise) return null;
    return computeProgressionTarget({
      historyNewestFirst,
      targetSets: currentItem.targetSets,
      minReps: currentItem.minReps,
      maxReps: currentItem.maxReps,
      stepKg: currentExercise.stepKg,
      weightUnit: currentExercise.weightUnit,
      defaultStartKg: currentExercise.defaultStartKg,
      userBodyweightKg,
    });
  }, [currentItem, currentExercise, historyNewestFirst, userBodyweightKg]);

  const workingWeightForWarmup = useMemo(() => {
    if (!currentItem) return 0;
    const firstSetW = currentItem.sets[0]?.weightKg ?? 0;
    if (firstSetW > 0) return firstSetW;
    return progression?.suggestedWeightKg ?? 0;
  }, [currentItem, progression]);

  const warmups = useMemo(() => {
    if (!currentItem?.warmupEnabled || !currentExercise) return [];
    return calculateWarmupSets(workingWeightForWarmup, currentExercise.stepKg, {
      weightUnit: currentExercise.weightUnit,
      minWarmupKg: currentExercise.minWarmupKg,
    });
  }, [currentItem?.warmupEnabled, currentExercise, workingWeightForWarmup]);

  const { prevBestE1Rm, prevBestTierIdx } = useMemo(() => {
    if (!currentExercise || historyNewestFirst.length === 0) {
      return { prevBestE1Rm: 0, prevBestTierIdx: -1 };
    }
    let bestE1 = 0;
    let bestW = 0;
    let bestR = 0;
    for (const h of historyNewestFirst) {
      for (const s of h.sets) {
        const e = calculateE1Rm(s.weightKg, s.reps, {
          weightUnit: currentExercise.weightUnit,
          userBodyweightKg,
          bodyweightFactor: currentExercise.bodyweightFactor,
        });
        if (e > bestE1) {
          bestE1 = e;
          bestW = s.weightKg;
          bestR = s.reps;
        }
      }
    }
    const prevLevel =
      bestE1 > 0
        ? evaluateStrengthLevel({
            exercise: currentExercise,
            weightKg: bestW,
            reps: bestR,
            e1RmOverride: bestE1,
            userBodyweightKg,
          })
        : null;
    return {
      prevBestE1Rm: bestE1,
      prevBestTierIdx: prevLevel ? prevLevel.tier.index : -1,
    };
  }, [currentExercise, historyNewestFirst, userBodyweightKg]);

  const liveStrengthLevel = useMemo(() => {
    if (!currentItem || !currentExercise) return null;
    const completed = currentItem.sets.filter((s) => s.completed && s.reps > 0);
    const pool = completed.length > 0 ? completed : currentItem.sets;
    let best = pool[0];
    let bestE1 = -1;
    for (const s of pool) {
      const e1 = calculateE1Rm(s.weightKg, s.reps, {
        weightUnit: currentExercise.weightUnit,
        userBodyweightKg,
        bodyweightFactor: currentExercise.bodyweightFactor,
      });
      if (e1 > bestE1) {
        bestE1 = e1;
        best = s;
      }
    }
    if (!best) return null;
    return evaluateStrengthLevel({
      exercise: currentExercise,
      weightKg: best.weightKg,
      reps: best.reps,
      userBodyweightKg,
    });
  }, [currentItem, currentExercise, userBodyweightKg]);

  const hasSessionLevelUp =
    prevBestTierIdx >= 0 &&
    liveStrengthLevel !== null &&
    liveStrengthLevel.tier.index > prevBestTierIdx &&
    currentItem?.sets.some((s) => s.completed);

  if (!currentItem || !currentExercise) return null;

  const updateActive = async (updater: (prev: ActiveWorkout) => ActiveWorkout) => {
    const next = updater(active);
    await db.activeWorkout.put(next);
  };

  const selectExercise = async (index: number) => {
    setShowCues(false);
    setJustCompletedSetId(null);
    await updateActive((prev) => ({
      ...prev,
      currentExerciseIndex: index,
    }));
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const updateSet = async (
    setId: string,
    patch: Partial<ActiveSet>,
    options?: { startTimer?: boolean; autoPropagateWeight?: number },
  ) => {
    unlockAudio();
    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const nextSets = exState.sets.map((s, sIdx) => {
          if (s.id === setId) {
            return { ...s, ...patch };
          }
          if (
            options?.autoPropagateWeight !== undefined &&
            sIdx > 0 &&
            !s.completed &&
            s.weightKg === 0
          ) {
            return { ...s, weightKg: options.autoPropagateWeight };
          }
          return s;
        });
        return { ...exState, sets: nextSets };
      });

      const nextTimer = options?.startTimer
        ? {
            endsAt: Date.now() + currentItem.restSeconds * 1000,
            durationSec: currentItem.restSeconds,
            exerciseName: currentExercise.name,
          }
        : prev.restTimer;

      return {
        ...prev,
        exercises: nextExercises,
        restTimer: nextTimer,
      };
    });
  };

  const toggleSetCompleted = async (set: ActiveSet, setIndex: number) => {
    const nextCompleted = !set.completed;
    if (nextCompleted) {
      setJustCompletedSetId(set.id);
    } else if (justCompletedSetId === set.id) {
      setJustCompletedSetId(null);
    }

    await updateSet(
      set.id,
      {
        completed: nextCompleted,
        completedAt: nextCompleted ? Date.now() : undefined,
      },
      {
        startTimer: nextCompleted,
        autoPropagateWeight:
          nextCompleted && setIndex === 0 && set.weightKg > 0
            ? set.weightKg
            : undefined,
      },
    );
  };

  const markTooEasyAndBumpNext = async (completedSetId: string) => {
    unlockAudio();
    const delta =
      currentExercise.weightUnit === 'assisted'
        ? -currentExercise.stepKg
        : currentExercise.stepKg;
    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        let bumpedNext = false;
        const nextSets = exState.sets.map((s) => {
          if (s.id === completedSetId) {
            return { ...s, rir: 'too_easy' as const };
          }
          if (!bumpedNext && !s.completed) {
            bumpedNext = true;
            return {
              ...s,
              weightKg: Math.max(0, Math.round((s.weightKg + delta) * 100) / 100),
            };
          }
          return s;
        });
        return { ...exState, sets: nextSets };
      });
      return { ...prev, exercises: nextExercises };
    });
    setJustCompletedSetId(null);
  };

  const markLimitAndBoostRest = async (
    completedSetId: string,
    alsoDropNextWeight: boolean = false,
  ) => {
    unlockAudio();
    const dropDelta =
      currentExercise.weightUnit === 'assisted'
        ? currentExercise.stepKg
        : -currentExercise.stepKg;

    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const nextSets = exState.sets.map((s) => {
          if (s.id === completedSetId) {
            return { ...s, rir: 'limit' as const };
          }
          if (alsoDropNextWeight && !s.completed) {
            return {
              ...s,
              weightKg: Math.max(
                0,
                Math.round((s.weightKg + dropDelta) * 100) / 100,
              ),
            };
          }
          return s;
        });
        return { ...exState, sets: nextSets };
      });

      const nextTimer = prev.restTimer
        ? {
            ...prev.restTimer,
            endsAt: prev.restTimer.endsAt + 30 * 1000,
            durationSec: prev.restTimer.durationSec + 30,
          }
        : prev.restTimer;

      return {
        ...prev,
        exercises: nextExercises,
        restTimer: nextTimer,
      };
    });
    setJustCompletedSetId(null);
  };

  const reduceFollowingSetsWeight = async (completedSetId: string) => {
    unlockAudio();
    const dropDelta =
      currentExercise.weightUnit === 'assisted'
        ? currentExercise.stepKg
        : -currentExercise.stepKg;

    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        return {
          ...exState,
          sets: exState.sets.map((s) => {
            if (s.id === completedSetId) {
              return { ...s, rir: 'limit' as const };
            }
            if (!s.completed) {
              return {
                ...s,
                weightKg: Math.max(
                  0,
                  Math.round((s.weightKg + dropDelta) * 100) / 100,
                ),
              };
            }
            return s;
          }),
        };
      }),
    }));
    setJustCompletedSetId(null);
  };

  const addSet = async () => {
    const last = currentItem.sets[currentItem.sets.length - 1];
    const newSet: ActiveSet = {
      id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      weightKg: last?.weightKg ?? 0,
      reps: last?.reps ?? currentItem.minReps,
      completed: false,
      rir: 'optimal',
    };
    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex, idx) =>
        idx === currentIdx ? { ...ex, sets: [...ex.sets, newSet] } : ex,
      ),
    }));
  };

  const removeLastSet = async () => {
    if (currentItem.sets.length <= 1) return;
    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex, idx) =>
        idx === currentIdx ? { ...ex, sets: ex.sets.slice(0, -1) } : ex,
      ),
    }));
  };

  const swapExercise = async (newExerciseId: string, makePermanent: boolean) => {
    const newEx = exercisesMap.get(newExerciseId);
    if (!newEx) return;
    const newHistory = getHistoryForExercise(newExerciseId, logs);
    const newSets = buildActiveSetsForExercise({
      exercise: newEx,
      targetSets: currentItem.targetSets,
      minReps: currentItem.minReps,
      maxReps: currentItem.maxReps,
      historyNewestFirst: newHistory,
      userBodyweightKg,
      comebackMode: active.comebackMode,
    });

    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((exState, idx) =>
        idx === currentIdx
          ? { ...exState, exerciseId: newExerciseId, sets: newSets }
          : exState,
      ),
    }));

    if (makePermanent && currentTemplate && currentSlot) {
      const oldPrimary = currentSlot.primaryExerciseId;
      const updatedAlts = [
        oldPrimary,
        ...currentSlot.alternativeExerciseIds.filter((id) => id !== newExerciseId),
      ];
      await db.templates.put({
        ...currentTemplate,
        slots: currentTemplate.slots.map((s) =>
          s.slotId === currentSlot.slotId
            ? {
                ...s,
                primaryExerciseId: newExerciseId,
                alternativeExerciseIds: updatedAlts,
              }
            : s,
        ),
      });
    }

    setJustCompletedSetId(null);
    setSwapOpen(false);
  };

  const saveSetup = async () => {
    await db.exercises.put({
      ...currentExercise,
      setup: {
        seat: setupDraft.seat?.trim() || undefined,
        pad: setupDraft.pad?.trim() || undefined,
        cable: setupDraft.cable?.trim() || undefined,
        handle: setupDraft.handle?.trim() || undefined,
        notes: setupDraft.notes?.trim() || undefined,
      },
    });
    setSetupOpen(false);
  };

  const totalCompletedSetsInWorkout = active.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed && s.reps > 0).length,
    0,
  );
  const allCurrentSetsDone =
    currentItem.sets.length > 0 && currentItem.sets.every((s) => s.completed);

  // Smart "Gerät besetzt" return-jump: if an earlier exercise was skipped, jump back to it first!
  const skippedEarlierIdx = active.exercises.findIndex(
    (ex, idx) =>
      idx < currentIdx &&
      (ex.sets.length === 0 || ex.sets.some((s) => !s.completed)),
  );
  const nextLaterUnfinishedIdx = active.exercises.findIndex(
    (ex, idx) =>
      idx > currentIdx &&
      (ex.sets.length === 0 || ex.sets.some((s) => !s.completed)),
  );
  const smartNextExerciseIdx =
    skippedEarlierIdx >= 0
      ? skippedEarlierIdx
      : nextLaterUnfinishedIdx >= 0
        ? nextLaterUnfinishedIdx
        : null;
  const isReturningToSkipped = skippedEarlierIdx >= 0;

  const nextOpenSetIdx = currentItem.sets.findIndex((s) => !s.completed);
  const lastSessionSets = historyNewestFirst[0]?.sets ?? [];

  const isSupersetPrev =
    currentIdx > 0 && active.exercises[currentIdx - 1]?.supersetWithNext;
  const supersetPartnerIndex = currentItem.supersetWithNext
    ? currentIdx + 1
    : isSupersetPrev
      ? currentIdx - 1
      : null;

  const swapCandidates = useMemo(() => {
    const preconfiguredIds = currentSlot?.alternativeExerciseIds ?? [];
    const primaryAndAlts = new Set([
      ...(currentSlot ? [currentSlot.primaryExerciseId] : []),
      ...preconfiguredIds,
    ]);
    const configured = [...primaryAndAlts]
      .filter((id) => id !== currentExercise.id)
      .map((id) => exercisesMap.get(id))
      .filter((x): x is Exercise => Boolean(x));

    const sameMuscleOthers = allExercises.filter(
      (ex) =>
        ex.id !== currentExercise.id &&
        !primaryAndAlts.has(ex.id) &&
        ex.primaryMuscle === currentExercise.primaryMuscle,
    );

    return { configured, sameMuscleOthers };
  }, [currentSlot, currentExercise, exercisesMap, allExercises]);

  const setupEntries = [
    currentExercise.setup.seat && `Sitz ${currentExercise.setup.seat}`,
    currentExercise.setup.pad && `Polster ${currentExercise.setup.pad}`,
    currentExercise.setup.cable && `Rolle ${currentExercise.setup.cable}`,
    currentExercise.setup.handle && `${currentExercise.setup.handle}`,
  ].filter(Boolean) as string[];

  const unitLabel =
    currentExercise.weightUnit === 'per_hand'
      ? 'kg / Hand'
      : currentExercise.weightUnit === 'assisted'
        ? 'kg Hilfe'
        : currentExercise.weightUnit === 'bodyweight_plus'
          ? 'kg Zusatz'
          : 'kg';

  const modeBadge =
    active.sessionMode === 'express'
      ? { label: 'Express', className: 'bg-accent-blue/15 text-accent-blue' }
      : active.sessionMode === 'low_sleep' || active.lowSleepMode
        ? { label: 'Wenig Schlaf', className: 'bg-accent-amber/15 text-accent-amber' }
        : null;

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-44 space-y-3.5 animate-view-in">
      {/* Top Bar */}
      <header className="pt-1 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-accent-blue truncate">
              {currentTemplate?.code ?? 'Training'}
            </span>
            {modeBadge && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${modeBadge.className}`}>
                {modeBadge.label}
              </span>
            )}
          </div>
          <p className="text-[20px] font-bold tracking-tight text-white tabular-nums">
            {formatDuration(elapsedSec)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFinishConfirmOpen(true)}
          className="rounded-full bg-white px-4 py-2 text-[14px] font-semibold text-black active:scale-95 transition-transform"
        >
          Beenden
        </button>
      </header>

      {/* Horizontal Exercise Pill Bar (with Celebration Bounce on completion!) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {active.exercises.map((exState, idx) => {
          const allDone =
            exState.sets.length > 0 && exState.sets.every((s) => s.completed);
          const isCurrent = idx === currentIdx;
          const isSwapped =
            currentTemplate?.slots[idx]?.primaryExerciseId !== exState.exerciseId;
          const isBouncing = celebratingSlotId === exState.slotId;

          return (
            <React.Fragment key={exState.slotId}>
              <button
                type="button"
                onClick={() => selectExercise(idx)}
                className={`relative h-9 min-w-[38px] px-3 rounded-full text-[13px] font-semibold tabular-nums flex items-center justify-center gap-1 shrink-0 transition-colors ${
                  isBouncing ? 'animate-pill-celebrate' : ''
                } ${
                  isCurrent
                    ? 'bg-white text-black'
                    : allDone
                      ? 'bg-[#152B1B] text-accent-green'
                      : 'bg-[#1A1A1D] text-ink-secondary'
                }`}
              >
                <span>{idx + 1}</span>
                {allDone && !isCurrent && (
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                )}
                {isSwapped && (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-amber" />
                )}
              </button>
              {exState.supersetWithNext && (
                <span className="text-[11px] font-semibold text-ink-tertiary shrink-0">
                  ⇄
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Borderless Exercise Header Card */}
      <section className="apple-surface rounded-[26px] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
              <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                {MUSCLE_LABELS[currentExercise.primaryMuscle]}
              </span>
              {currentExercise.weightUnit === 'per_hand' && (
                <span className="rounded-full bg-white/[0.09] px-2.5 py-0.5 text-[11px] font-medium text-white">
                  kg / Hand
                </span>
              )}
              {currentExercise.weightUnit === 'assisted' && (
                <span className="rounded-full bg-accent-amber/15 px-2.5 py-0.5 text-[11px] font-medium text-accent-amber">
                  Gegengewicht (weniger = schwerer)
                </span>
              )}
              {currentExercise.isUnilateral && (
                <span className="rounded-full bg-white/[0.09] px-2.5 py-0.5 text-[11px] font-medium text-white">
                  Einseitig (L+R)
                </span>
              )}
              <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums">
                Pause {formatRestClock(currentItem.restSeconds)}
              </span>
            </div>
            <h2 className="text-[21px] font-bold tracking-tight text-white leading-snug">
              {currentExercise.name}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCues((v) => !v)}
              aria-label="Technik-Hinweise"
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                showCues
                  ? 'bg-accent-blue text-white'
                  : 'bg-white/[0.08] text-ink-secondary'
              }`}
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSwapOpen(true)}
              className="h-9 px-3 rounded-full bg-white/[0.08] text-[12px] font-medium text-white flex items-center gap-1 active:bg-white/[0.14]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-accent-amber" />
              Besetzt
            </button>
          </div>
        </div>

        {currentExercise.isUnilateral && (
          <p className="text-[12px] text-ink-secondary">
            Schwächere Seite zuerst · Pause startet erst nach beiden Seiten.
          </p>
        )}

        {showCues && currentExercise.cues.length > 0 && (
          <div className="rounded-2xl bg-black/45 p-3 space-y-1.5">
            {currentExercise.cues.map((cue, idx) => (
              <p key={idx} className="text-[12px] leading-relaxed text-white/85">
                • {cue}
              </p>
            ))}
          </div>
        )}

        {/* Technogym Setup Memory Row */}
        <button
          type="button"
          onClick={() => {
            setSetupDraft({ ...currentExercise.setup });
            setSetupOpen(true);
          }}
          className="w-full rounded-2xl bg-black/35 px-3 py-2 flex items-center justify-between gap-2 text-left active:bg-black/55"
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <Settings2 className="h-3.5 w-3.5 text-ink-secondary shrink-0" />
            {setupEntries.length > 0 ? (
              setupEntries.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  {item}
                </span>
              ))
            ) : (
              <span className="text-[12px] text-ink-secondary">
                Geräteeinstellung merken (Sitz, Rolle, Griff …)
              </span>
            )}
            {currentExercise.setup.notes && (
              <span className="text-[11px] text-ink-secondary truncate">
                · {currentExercise.setup.notes}
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium text-accent-blue shrink-0">
            Ändern
          </span>
        </button>

        {/* Coach Progression Strip */}
        {progression && (
          <div className="border-t border-white/[0.06] pt-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-white">
                {progression.headline}
              </p>
              {progression.badgeText && (
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    progression.status === 'increase_weight'
                      ? 'bg-accent-green/15 text-accent-green'
                      : 'bg-accent-amber/15 text-accent-amber'
                  }`}
                >
                  {progression.status === 'increase_weight' ? '↑ ' : ''}
                  {progression.badgeText}
                </span>
              )}
            </div>
            {progression.lastSummary && (
              <p className="text-[12px] text-ink-secondary tabular-nums">
                {progression.lastSummary}
              </p>
            )}
            {progression.isPlateau && (
              <p className="text-[12px] text-accent-amber flex items-center gap-1.5 pt-0.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                3× stagniert – prüfe Schlaf/Technik oder reduziere heute 1 Satz.
              </p>
            )}
          </div>
        )}

        {/* Live 80-kg Strength Tier Bar */}
        {liveStrengthLevel && (
          <div className="border-t border-white/[0.06] pt-3">
            <StrengthTierBar
              level={liveStrengthLevel}
              compact
              highlightShimmer={Boolean(hasSessionLevelUp)}
            />
          </div>
        )}
      </section>

      {/* Collapsible Warm-up Card */}
      {warmups.length > 0 && !currentItem.warmupDismissed && (
        <section className="apple-surface rounded-[22px] px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-ink-secondary">
              Aufwärmen (kurz)
            </span>
            <button
              type="button"
              onClick={() =>
                updateActive((prev) => ({
                  ...prev,
                  exercises: prev.exercises.map((ex, i) =>
                    i === currentIdx ? { ...ex, warmupDismissed: true } : ex,
                  ),
                }))
              }
              className="text-[12px] font-medium text-ink-secondary"
            >
              Ausblenden
            </button>
          </div>
          <div
            className={`mt-2 grid gap-2 ${
              warmups.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {warmups.map((w, idx) => {
              const key = `${currentItem.slotId}_w_${idx}`;
              const checked = Boolean(warmupsChecked[key]);
              const wuUnit =
                currentExercise.weightUnit === 'per_hand' ? 'kg/Hand' : 'kg';
              return (
                <button
                  key={w.label}
                  type="button"
                  onClick={() =>
                    setWarmupsChecked((prev) => ({ ...prev, [key]: !checked }))
                  }
                  className={`rounded-xl px-3 py-2 flex items-center justify-between text-left transition-colors ${
                    checked
                      ? 'bg-[#152B1B] text-accent-green'
                      : 'bg-black/40 text-white'
                  }`}
                >
                  <span className="text-[13px] font-medium tabular-nums">
                    {formatWeight(w.weightKg)} {wuUnit} × {w.reps}
                  </span>
                  <span className="text-[11px] opacity-75">{w.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Working Sets (Active Set Focus + Ghost-Pacer + Tactile Bump + Ripple) */}
      <section className="space-y-2.5">
        {currentItem.sets.map((set, idx) => {
          const isActiveFocus = idx === nextOpenSetIdx;
          const isAssisted = currentExercise.weightUnit === 'assisted';
          const hasFollowingOpenSet = currentItem.sets
            .slice(idx + 1)
            .some((s) => !s.completed);
          const showLiveFeedbackBar =
            set.completed &&
            justCompletedSetId === set.id &&
            set.rir === 'optimal';
          const missedMinReps =
            set.completed &&
            justCompletedSetId === set.id &&
            set.reps > 0 &&
            set.reps < currentItem.minReps &&
            hasFollowingOpenSet &&
            (isAssisted || set.weightKg >= currentExercise.stepKg);
          const reducedNextWeight = Math.max(
            0,
            Math.round(
              (set.weightKg +
                (isAssisted
                  ? currentExercise.stepKg
                  : -currentExercise.stepKg)) *
                100,
            ) / 100,
          );

          const prevSet = lastSessionSets[idx];

          // Ghost-Pacer delta on completed set
          let ghostDeltaBadge: string | null = null;
          if (set.completed && prevSet) {
            const loadDiff = isAssisted
              ? Math.round((prevSet.weightKg - set.weightKg) * 100) / 100
              : Math.round((set.weightKg - prevSet.weightKg) * 100) / 100;
            const repDiff = set.reps - prevSet.reps;
            if (loadDiff > 0) {
              ghostDeltaBadge = isAssisted
                ? `-${formatWeight(loadDiff)} kg Hilfe`
                : `+${formatWeight(loadDiff)} kg`;
            } else if (loadDiff === 0 && repDiff > 0) {
              ghostDeltaBadge = `+${repDiff} Wdh.`;
            }
          }

          const setE1 = set.completed
            ? calculateE1Rm(set.weightKg, set.reps, {
                weightUnit: currentExercise.weightUnit,
                userBodyweightKg,
                bodyweightFactor: currentExercise.bodyweightFactor,
              })
            : 0;
          const isSetPr =
            set.completed && prevBestE1Rm > 0 && setE1 > prevBestE1Rm;
          const setTier = set.completed
            ? evaluateStrengthLevel({
                exercise: currentExercise,
                weightKg: set.weightKg,
                reps: set.reps,
                e1RmOverride: setE1,
                userBodyweightKg,
              }).tier
            : null;
          const isSetLevelUp =
            set.completed &&
            prevBestTierIdx >= 0 &&
            setTier !== null &&
            setTier.index > prevBestTierIdx;
          const justCheckedThis = set.completed && justCompletedSetId === set.id;

          return (
            <div key={set.id} className="space-y-1.5">
              <div
                className={`relative overflow-hidden rounded-[22px] p-3.5 transition-all duration-200 ${
                  set.completed
                    ? 'bg-[#102015] shadow-[inset_0_1px_0_rgba(48,209,88,0.22)]'
                    : isActiveFocus
                      ? 'bg-[#1D1D22] shadow-[0_10px_28px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)] ring-1 ring-white/[0.12]'
                      : 'bg-[#131316] opacity-80'
                }`}
              >
                {/* Tactile green light sweep on check */}
                {justCheckedThis && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#30D158]/20 to-transparent animate-set-sweep"
                  />
                )}

                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span
                      className={`text-[13px] font-semibold tabular-nums ${
                        isActiveFocus
                          ? 'text-white'
                          : set.completed
                            ? 'text-accent-green'
                            : 'text-ink-secondary'
                      }`}
                    >
                      Satz {idx + 1}
                    </span>

                    {currentExercise.weightUnit === 'bodyweight_plus' &&
                      set.weightKg === 0 && (
                        <span className="text-[12px] text-ink-secondary">
                          · Körpergewicht
                        </span>
                      )}

                    {currentExercise.weightUnit === 'assisted' && (
                      <span className="text-[12px] text-ink-secondary tabular-nums">
                        · ≈ {formatWeight(Math.max(5, Math.round(userBodyweightKg - set.weightKg)))} kg
                      </span>
                    )}

                    {/* Ghost-Pacer Beat Badges & Sparkle PR Badges */}
                    {isSetLevelUp && setTier ? (
                      <SparkleBadge>
                        <span
                          className={`shimmer-badge shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-tight ${setTier.bgClass} ${setTier.textClass}`}
                        >
                          Level Up · {setTier.label}
                        </span>
                      </SparkleBadge>
                    ) : isSetPr ? (
                      <SparkleBadge>
                        <span className="shimmer-badge shrink-0 rounded-full bg-accent-green/20 px-2 py-0.5 text-[10px] font-bold tracking-tight text-accent-green">
                          Neuer PR
                        </span>
                      </SparkleBadge>
                    ) : ghostDeltaBadge ? (
                      <span className="rounded-full bg-accent-green/20 px-2 py-0.5 text-[10px] font-bold text-accent-green tabular-nums">
                        {ghostDeltaBadge}
                      </span>
                    ) : null}
                  </div>

                  {/* Ghost-Pacer Reference or Goal */}
                  <span className="text-[11px] text-ink-tertiary tabular-nums shrink-0">
                    {prevSet
                      ? `Vorher: ${formatWeight(prevSet.weightKg)} × ${prevSet.reps}`
                      : `Ziel ${currentItem.minReps}–${currentItem.maxReps}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Weight Control with Tactile Mechanical Number Bump */}
                  <div className="flex-1 flex items-center rounded-2xl bg-black/45 p-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(set.id, {
                          weightKg: Math.max(
                            0,
                            Math.round((set.weightKg - currentExercise.stepKg) * 100) /
                              100,
                          ),
                        })
                      }
                      aria-label="Gewicht verringern"
                      className="h-11 w-10 flex items-center justify-center rounded-xl text-white active:bg-white/[0.1]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPadState({
                          setId: set.id,
                          field: 'weight',
                          value: set.weightKg,
                          label: `${currentExercise.name} · Satz ${idx + 1}`,
                        })
                      }
                      className="flex-1 h-11 flex flex-col items-center justify-center"
                    >
                      <TactileNumber
                        value={set.weightKg}
                        formatted={formatWeight(set.weightKg)}
                        className="text-[18px] font-semibold text-white leading-none"
                      />
                      <span className="text-[10px] text-ink-secondary mt-0.5">
                        {unitLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(set.id, {
                          weightKg:
                            Math.round((set.weightKg + currentExercise.stepKg) * 100) /
                            100,
                        })
                      }
                      aria-label="Gewicht erhöhen"
                      className="h-11 w-10 flex items-center justify-center rounded-xl text-white active:bg-white/[0.1]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Reps Control with Tactile Mechanical Number Bump */}
                  <div className="w-[126px] flex items-center rounded-2xl bg-black/45 p-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(set.id, { reps: Math.max(0, set.reps - 1) })
                      }
                      aria-label="Wiederholungen verringern"
                      className="h-11 w-9 flex items-center justify-center rounded-xl text-white active:bg-white/[0.1]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPadState({
                          setId: set.id,
                          field: 'reps',
                          value: set.reps,
                          label: `Wiederholungen · Satz ${idx + 1}`,
                        })
                      }
                      className="flex-1 h-11 flex flex-col items-center justify-center"
                    >
                      <TactileNumber
                        value={set.reps}
                        formatted={String(set.reps)}
                        className="text-[18px] font-semibold text-white leading-none"
                      />
                      <span className="text-[10px] text-ink-secondary mt-0.5">
                        Wdh.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSet(set.id, { reps: set.reps + 1 })
                      }
                      aria-label="Wiederholungen erhöhen"
                      className="h-11 w-9 flex items-center justify-center rounded-xl text-white active:bg-white/[0.1]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Complete Set Button with Ripple Ring & Animated Check Stroke */}
                  <div className="relative shrink-0">
                    {justCheckedThis && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-accent-green animate-check-ripple"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleSetCompleted(set, idx)}
                      aria-label={set.completed ? 'Satz öffnen' : 'Satz abhaken'}
                      className={`relative h-[52px] w-[52px] rounded-2xl flex items-center justify-center transition-all active:scale-95 ${
                        set.completed
                          ? 'bg-accent-green text-black animate-check-pop'
                          : isActiveFocus
                            ? 'bg-white text-black'
                            : 'bg-white/[0.12] text-white'
                      }`}
                    >
                      {set.completed ? (
                        <svg
                          viewBox="0 0 24 24"
                          className="h-6 w-6"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path
                            d="M5 13l4 4L19 7"
                            className="animate-stroke-draw"
                          />
                        </svg>
                      ) : (
                        <Check className="h-6 w-6" strokeWidth={2.5} />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {missedMinReps && (
                <button
                  type="button"
                  onClick={() => reduceFollowingSetsWeight(set.id)}
                  className="w-full rounded-2xl bg-accent-amber/12 px-3.5 py-2.5 text-[12px] font-medium text-accent-amber flex items-center justify-between gap-2 active:bg-accent-amber/20"
                >
                  <span>
                    Unter Ziel ({set.reps} &lt; {currentItem.minReps} Wdh.)
                  </span>
                  <span className="font-semibold shrink-0">
                    Folgesätze → {formatWeight(reducedNextWeight)}{' '}
                    {isAssisted ? 'kg Hilfe' : 'kg'}
                  </span>
                </button>
              )}

              {showLiveFeedbackBar && (
                <div className="grid grid-cols-2 gap-1.5">
                  {hasFollowingOpenSet ? (
                    <button
                      type="button"
                      onClick={() => markTooEasyAndBumpNext(set.id)}
                      className="rounded-2xl bg-[#18181B] px-3 py-2 text-[12px] font-medium text-accent-blue flex items-center justify-center gap-1 active:bg-surface-2"
                    >
                      <span>Zu leicht</span>
                      <span className="font-semibold">
                        ({isAssisted
                          ? `-${formatWeight(currentExercise.stepKg)}`
                          : `+${formatWeight(currentExercise.stepKg)}`}{' '}
                        kg)
                      </span>
                    </button>
                  ) : (
                    <div />
                  )}
                  <button
                    type="button"
                    onClick={() => markLimitAndBoostRest(set.id, false)}
                    className="rounded-2xl bg-[#18181B] px-3 py-2 text-[12px] font-medium text-accent-amber flex items-center justify-center gap-1 active:bg-surface-2"
                  >
                    <span>0 RIR · Limit</span>
                    <span className="font-semibold">(+30s Pause)</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Add / Remove set row */}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={removeLastSet}
            disabled={currentItem.sets.length <= 1}
            className="rounded-full bg-[#18181B] px-4 py-2 text-[13px] font-medium text-ink-secondary disabled:opacity-35"
          >
            - Satz
          </button>
          <button
            type="button"
            onClick={addSet}
            className="rounded-full bg-[#18181B] px-4 py-2 text-[13px] font-medium text-white"
          >
            + Satz ergänzen
          </button>
        </div>
      </section>

      {/* Superset / Transition helper */}
      {supersetPartnerIndex !== null && (
        <button
          type="button"
          onClick={() => selectExercise(supersetPartnerIndex)}
          className="w-full rounded-[22px] bg-accent-blue/12 px-4 py-3 flex items-center justify-between active:scale-[0.99]"
        >
          <div className="text-left min-w-0">
            <p className="text-[11px] font-semibold text-accent-blue">
              Supersatz-Wechsel
            </p>
            <p className="text-[14px] font-medium text-white truncate">
              Weiter zu{' '}
              {exercisesMap.get(active.exercises[supersetPartnerIndex].exerciseId)
                ?.name ?? 'Partner-Übung'}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 text-accent-blue shrink-0" />
        </button>
      )}

      {allCurrentSetsDone && smartNextExerciseIdx !== null && (
        <button
          type="button"
          onClick={() => selectExercise(smartNextExerciseIdx)}
          className={`w-full rounded-[22px] px-4 py-3.5 flex items-center justify-between active:scale-[0.99] ${
            isReturningToSkipped ? 'bg-accent-amber/15' : 'bg-[#122618]'
          }`}
        >
          <div className="text-left min-w-0">
            <p
              className={`text-[12px] font-semibold ${
                isReturningToSkipped ? 'text-accent-amber' : 'text-accent-green'
              }`}
            >
              {isReturningToSkipped
                ? `Übersprungene Übung ${smartNextExerciseIdx + 1} nachholen`
                : currentItem.transitionHint ?? 'Alle Sätze erledigt'}
            </p>
            <p className="text-[14px] font-medium text-white truncate">
              {isReturningToSkipped ? 'Zurück zu: ' : 'Nächste Übung: '}
              {exercisesMap.get(active.exercises[smartNextExerciseIdx].exerciseId)
                ?.name ?? ''}
            </p>
          </div>
          <ArrowRight
            className={`h-5 w-5 shrink-0 ${
              isReturningToSkipped ? 'text-accent-amber' : 'text-accent-green'
            }`}
          />
        </button>
      )}

      {/* Prev / Next quick stepper */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          disabled={currentIdx === 0}
          onClick={() => selectExercise(currentIdx - 1)}
          className="flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary disabled:opacity-30"
        >
          <ChevronUp className="h-4 w-4 -rotate-90" />
          Vorherige
        </button>
        <span className="text-[12px] text-ink-tertiary tabular-nums">
          Übung {currentIdx + 1} von {active.exercises.length}
        </span>
        <button
          type="button"
          disabled={currentIdx >= active.exercises.length - 1}
          onClick={() => selectExercise(currentIdx + 1)}
          className="flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary disabled:opacity-30"
        >
          Nächste
          <ChevronDown className="h-4 w-4 -rotate-90" />
        </button>
      </div>

      {/* Equipment Busy Swap Sheet */}
      <ModalSheet
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        title="Gerät besetzt – Alternative wählen"
        subtitle="Jede Alternative behält ihr eigenes Gewicht & Setup."
      >
        <div className="space-y-4 pb-3">
          {swapCandidates.configured.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-ink-secondary">
                1:1 Empfehlung aus Plan V2
              </p>
              {swapCandidates.configured.map((alt) => {
                const hist = getHistoryForExercise(alt.id, logs)[0];
                const lastWeight = hist
                  ? Math.max(...hist.sets.map((s) => s.weightKg))
                  : null;
                return (
                  <div
                    key={alt.id}
                    className="rounded-2xl bg-white/[0.06] p-3 space-y-2"
                  >
                    <div>
                      <p className="text-[15px] font-semibold text-white">
                        {alt.name}
                      </p>
                      <p className="text-[12px] text-ink-secondary tabular-nums">
                        {lastWeight !== null
                          ? `Letztes Gewicht: ${formatWeight(lastWeight)} kg`
                          : alt.defaultStartKg
                            ? `Richtwert: ${formatWeight(alt.defaultStartKg)} kg`
                            : 'Noch kein Gewicht gespeichert'}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => swapExercise(alt.id, false)}
                        className="rounded-full bg-white py-2 text-[13px] font-semibold text-black"
                      >
                        Nur heute (belegt)
                      </button>
                      <button
                        type="button"
                        onClick={() => swapExercise(alt.id, true)}
                        className="rounded-full bg-white/[0.1] py-2 text-[13px] font-medium text-white"
                      >
                        Dauerhaft Favorit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {swapCandidates.sameMuscleOthers.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-ink-secondary">
                Weitere Übungen ({MUSCLE_LABELS[currentExercise.primaryMuscle]})
              </p>
              <div className="rounded-2xl bg-white/[0.05] divide-y divide-white/[0.06]">
                {swapCandidates.sameMuscleOthers.map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => swapExercise(alt.id, false)}
                    className="w-full px-3.5 py-3 text-left flex items-center justify-between active:bg-white/[0.08]"
                  >
                    <span className="text-[14px] font-medium text-white">
                      {alt.name}
                    </span>
                    <span className="text-[12px] text-accent-blue font-medium">
                      Heute
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </ModalSheet>

      {/* Technogym Setup Memory Sheet */}
      <ModalSheet
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title="Geräte-Einstellung merken"
        subtitle={currentExercise.name}
      >
        <div className="space-y-3 pb-2">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Sitz / Bankwinkel
              </label>
              <input
                type="text"
                value={setupDraft.seat ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, seat: e.target.value }))
                }
                placeholder="z. B. 4 oder 30°"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-accent-blue"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Lehne / Polster
              </label>
              <input
                type="text"
                value={setupDraft.pad ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, pad: e.target.value }))
                }
                placeholder="z. B. Stufe 2"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-accent-blue"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Kabelrolle / Pin
              </label>
              <input
                type="text"
                value={setupDraft.cable ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, cable: e.target.value }))
                }
                placeholder="z. B. Loch 5"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-accent-blue"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Griff
              </label>
              <input
                type="text"
                value={setupDraft.handle ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, handle: e.target.value }))
                }
                placeholder="z. B. Seil / eng"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-accent-blue"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-ink-secondary mb-1">
              Kurze Notiz
            </label>
            <input
              type="text"
              value={setupDraft.notes ?? ''}
              onChange={(e) =>
                setSetupDraft((s) => ({ ...s, notes: e.target.value }))
              }
              placeholder="z. B. Gerät hinten links nutzen"
              className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-accent-blue"
            />
          </div>

          <button
            type="button"
            onClick={saveSetup}
            className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black mt-2"
          >
            Für dieses Gerät speichern
          </button>
        </div>
      </ModalSheet>

      {/* Finish / Discard Confirmation Sheet */}
      <ModalSheet
        open={finishConfirmOpen}
        onClose={() => setFinishConfirmOpen(false)}
        title="Training beenden?"
        subtitle={
          totalCompletedSetsInWorkout > 0
            ? `${totalCompletedSetsInWorkout} ${
                totalCompletedSetsInWorkout === 1
                  ? 'abgehakter Satz wird'
                  : 'abgehakte Sätze werden'
              } gespeichert. Offene Sätze werden sauber ignoriert.`
            : 'Noch kein Satz abgehakt.'
        }
      >
        <div className="space-y-2.5 pb-2">
          {totalCompletedSetsInWorkout > 0 && (
            <button
              type="button"
              onClick={() => {
                setFinishConfirmOpen(false);
                onRequestFinish();
              }}
              className="w-full h-[52px] rounded-full bg-accent-green text-[16px] font-semibold text-black"
            >
              Training abschließen & speichern
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setFinishConfirmOpen(false);
              onDiscardWorkout();
            }}
            className="w-full h-12 rounded-full bg-white/[0.08] text-[15px] font-medium text-accent-red flex items-center justify-center gap-2"
          >
            <Trash2 className="h-4 w-4" />
            Training verwerfen
          </button>
          <button
            type="button"
            onClick={() => setFinishConfirmOpen(false)}
            className="w-full h-12 rounded-full bg-white/[0.08] text-[15px] font-medium text-white"
          >
            Weiter trainieren
          </button>
        </div>
      </ModalSheet>

      {/* Apple Custom Number Pad */}
      <NumberPadSheet
        open={padState !== null}
        title={padState?.label ?? ''}
        unitLabel={padState?.field === 'weight' ? unitLabel : 'Wdh.'}
        initialValue={padState?.value ?? 0}
        allowDecimal={padState?.field === 'weight'}
        quickAdds={
          padState?.field === 'weight'
            ? [1.25, currentExercise.stepKg, 5].filter(
                (v, i, arr) => arr.indexOf(v) === i,
              )
            : [1, 2, 5]
        }
        onConfirm={(val) => {
          if (!padState) return;
          if (padState.field === 'weight') {
            void updateSet(padState.setId, { weightKg: val });
          } else {
            void updateSet(padState.setId, { reps: Math.round(val) });
          }
        }}
        onClose={() => setPadState(null)}
      />
    </div>
  );
};
