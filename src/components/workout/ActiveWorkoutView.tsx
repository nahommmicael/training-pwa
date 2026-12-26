import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Info,
  Minus,
  Play,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  formatCardioBrief,
  formatCardioMetricsInline,
  getCardioMachineName,
  type ActiveCardioEntry,
} from '../../engine/cardio';
import type { CardioActivityState } from '../../engine/workoutLiveActivity';
import { CardioLiveRunner, CardioPickerSheet, type CardioSavePayload } from './CardioSheet';
import { db } from '../../db/database';
import { unlockAudio, useScreenWakeLock } from '../../engine/hardware';
import { scrollAppToTop } from '../../engine/scroll';
import { haptics, hapticSelection } from '../../engine/nativeBridge';
import {
  applyFollowSetAdjustment,
  calibrateStartWeight,
  calculateE1Rm,
  calculateWarmupSets,
  computeProgressionTarget,
  estimateSwapWeightKg,
  formatWeight,
} from '../../engine/progression';
import { evaluateStrengthLevel } from '../../engine/standards';
import {
  buildActiveSetsForExercise,
  getHistoryForExercise,
} from '../../engine/workoutActions';
import {
  inferExerciseEquipment,
  matchesExerciseSearch,
  MUSCLE_LABELS,
  type ActiveSet,
  type ActiveWorkout,
  type EquipmentCategory,
  type EquipmentSetup,
  type Exercise,
  type MuscleGroup,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import {
  getMuscleLabel,
  localizeExerciseName,
  localizeTemplateText,
  useI18n,
} from '../../i18n';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import { SparkleBadge } from '../ui/SparkleBadge';
import { StrengthTierPill } from '../ui/StrengthTierBar';
import { TactileNumber } from '../ui/TactileNumber';

interface ActiveWorkoutViewProps {
  active: ActiveWorkout;
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  allExercises: Exercise[];
  logs: WorkoutLog[];
  userBodyweightKg: number;
  female: boolean;
  bodyForm?: 'male' | 'female' | 'neutral';
  onMinimize?: () => void;
  onRequestFinish: () => void;
  onDiscardWorkout: () => void;
  onCardioActivityChange?: (state: CardioActivityState | null) => void;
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
  female,
  bodyForm,
  onMinimize,
  onRequestFinish,
  onDiscardWorkout,
  onCardioActivityChange,
}) => {
  const { m, language } = useI18n();
  useScreenWakeLock(true);

  const [elapsedSec, setElapsedSec] = useState(
    Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000)),
  );
  const [showCues, setShowCues] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [addExOpen, setAddExOpen] = useState(false);
  const [addExQuery, setAddExQuery] = useState('');
  const [equipFilter, setEquipFilter] = useState<'all' | EquipmentCategory>('all');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateName, setQuickCreateName] = useState('');
  const [quickCreateMuscle, setQuickCreateMuscle] = useState<MuscleGroup>('chest');
  const [quickCreateBodyweight, setQuickCreateBodyweight] = useState(false);
  const [cardioSheetState, setCardioSheetState] = useState<{
    open: boolean;
    editingEntry?: ActiveCardioEntry;
  }>({ open: false });
  const [runningCardio, setRunningCardio] = useState<ActiveCardioEntry | null>(null);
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
      female,
      bodyForm,
      primaryMuscle: currentExercise.primaryMuscle,
      isTimeBased: currentExercise.isTimeBased,
      lang: language,
    });
  }, [currentItem, currentExercise, historyNewestFirst, userBodyweightKg, female, bodyForm, language]);

  const workingWeightForWarmup = useMemo(() => {
    if (!currentItem) return 0;
    const firstSetW = currentItem.sets[0]?.weightKg ?? 0;
    if (firstSetW > 0) return firstSetW;
    return progression?.suggestedWeightKg ?? 0;
  }, [currentItem, progression]);

  const warmups = useMemo(() => {
    if (!currentItem?.warmupEnabled || !currentExercise || currentExercise.isTimeBased) {
      return [];
    }
    return calculateWarmupSets(workingWeightForWarmup, currentExercise.stepKg, {
      weightUnit: currentExercise.weightUnit,
      minWarmupKg: currentExercise.minWarmupKg,
      userBodyweightKg,
      female,
      bodyForm,
      primaryMuscle: currentExercise.primaryMuscle,
    });
  }, [currentItem?.warmupEnabled, currentExercise, workingWeightForWarmup, userBodyweightKg, female, bodyForm]);

  const { prevBestE1Rm, prevBestTierIdx } = useMemo(() => {
    if (!currentExercise || currentExercise.isTimeBased || historyNewestFirst.length === 0) {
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
          isTimeBased: currentExercise.isTimeBased,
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
            female,
            bodyForm,
          })
        : null;
    return {
      prevBestE1Rm: bestE1,
      prevBestTierIdx: prevLevel ? prevLevel.tier.index : -1,
    };
  }, [currentExercise, historyNewestFirst, userBodyweightKg, female, bodyForm]);

  if (!currentItem || !currentExercise) return null;

  const updateActive = async (updater: (prev: ActiveWorkout) => ActiveWorkout) => {
    await db.transaction('rw', db.activeWorkout, async () => {
      const current = await db.activeWorkout.get(active.id);
      if (current?.startedAt !== active.startedAt) return;
      await db.activeWorkout.put(updater(current));
    });
  };

  const selectExercise = async (index: number) => {
    if (index !== currentIdx) hapticSelection();
    setShowCues(false);
    setJustCompletedSetId(null);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scrollAppToTop(prefersReduced ? 'auto' : 'smooth');
    await updateActive((prev) => ({
      ...prev,
      currentExerciseIndex: index,
    }));
    scrollAppToTop('auto');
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

  const stepSet = async (setId: string, field: 'weightKg' | 'reps', delta: number) => {
    unlockAudio();
    haptics.stepperTick();
    await updateActive(prev => ({
      ...prev,
      exercises: prev.exercises.map((exercise, index) => index !== currentIdx ? exercise : {
        ...exercise,
        sets: exercise.sets.map(set => set.id !== setId ? set : {
          ...set,
          [field]: Math.max(0, Math.round((set[field] + delta) * 100) / 100),
        }),
      }),
    }));
  };

  const toggleSetCompleted = async (set: ActiveSet, setIndex: number) => {
    const nextCompleted = !set.completed;
    if (nextCompleted) {
      setJustCompletedSetId(set.id);
      const otherSetsAllDone = currentItem.sets.every(
        (s) => s.id === set.id || s.completed,
      );
      const setE1 = calculateE1Rm(set.weightKg, set.reps, {
        weightUnit: currentExercise.weightUnit,
        userBodyweightKg,
        bodyweightFactor: currentExercise.bodyweightFactor,
        isTimeBased: currentExercise.isTimeBased,
      });
      const isPr = !currentExercise.isTimeBased && prevBestE1Rm > 0 && setE1 > prevBestE1Rm;
      const setTier = currentExercise.isTimeBased
        ? null
        : evaluateStrengthLevel({
            exercise: currentExercise,
            weightKg: set.weightKg,
            reps: set.reps,
            e1RmOverride: setE1,
            userBodyweightKg,
            female,
            bodyForm,
          }).tier;
      const isLevelUp =
        !currentExercise.isTimeBased &&
        setTier !== null &&
        prevBestTierIdx >= 0 &&
        setTier.index > prevBestTierIdx;
      haptics.setComplete({ allSetsDone: otherSetsAllDone, isPr, isLevelUp });
    } else {
      haptics.setUnchecked();
      if (justCompletedSetId === set.id) {
        setJustCompletedSetId(null);
      }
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

    if (nextCompleted) {
      const nextOpenIdx = currentItem.sets.findIndex(
        (s, i) => i > setIndex && !s.completed,
      );
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (nextOpenIdx >= 0 && !prefersReduced) {
        window.setTimeout(() => {
          const nextSetEl = document.querySelector<HTMLElement>(
            `[data-set-index="${nextOpenIdx}"]`,
          );
          nextSetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    }
  };

  const markTooEasyAndBumpNext = async (completedSetId: string) => {
    haptics.progressionApplied('up');
    unlockAudio();
    const delta =
      currentExercise.weightUnit === 'assisted'
        ? -currentExercise.stepKg
        : currentExercise.stepKg;
    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        return {
          ...exState,
          sets: applyFollowSetAdjustment({
            sets: exState.sets,
            completedSetId,
            deltaKg: delta,
            rir: 'too_easy',
          }),
        };
      });
      return { ...prev, exercises: nextExercises };
    });
    setJustCompletedSetId(null);
  };

  const markLimitAndBoostRest = async (
    completedSetId: string,
    alsoDropNextWeight: boolean = false,
  ) => {
    haptics.progressionApplied('down');
    unlockAudio();
    const dropDelta =
      currentExercise.weightUnit === 'assisted'
        ? currentExercise.stepKg
        : -currentExercise.stepKg;

    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const nextSets = alsoDropNextWeight
          ? applyFollowSetAdjustment({
              sets: exState.sets,
              completedSetId,
              deltaKg: dropDelta,
              rir: 'limit',
            })
          : exState.sets.map((s) =>
              s.id === completedSetId ? { ...s, rir: 'limit' as const } : s,
            );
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
    haptics.progressionApplied('down');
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
          sets: applyFollowSetAdjustment({
            sets: exState.sets,
            completedSetId,
            deltaKg: dropDelta,
            rir: 'limit',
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

  const lastSetCompleted = Boolean(
    currentItem.sets[currentItem.sets.length - 1]?.completed,
  );

  const removeLastSet = async () => {
    if (currentItem.sets.length <= 1) return;
    if (currentItem.sets[currentItem.sets.length - 1]?.completed) return;
    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex, idx) => {
        if (idx !== currentIdx || ex.sets.length <= 1) return ex;
        if (ex.sets[ex.sets.length - 1]?.completed) return ex;
        return { ...ex, sets: ex.sets.slice(0, -1) };
      }),
    }));
  };

  const swapExercise = async (newExerciseId: string, makePermanent: boolean) => {
    const newEx = exercisesMap.get(newExerciseId);
    if (!newEx) return;
    const newHistory = getHistoryForExercise(newExerciseId, logs);
    const startWeightOverrideKg =
      newHistory.length === 0
        ? estimateSwapWeightKg({
            fromExercise: currentExercise,
            toExercise: newEx,
            currentWeightKg:
              currentItem.sets[0]?.weightKg ?? progression?.suggestedWeightKg ?? 0,
            userBodyweightKg,
          })
        : undefined;
    const newSets = buildActiveSetsForExercise({
      exercise: newEx,
      targetSets: currentItem.targetSets,
      minReps: currentItem.minReps,
      maxReps: currentItem.maxReps,
      historyNewestFirst: newHistory,
      userBodyweightKg,
      female,
      bodyForm,
      comebackMode: active.comebackMode,
      startWeightOverrideKg,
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
      const updatedSlots = currentTemplate.slots.map((s) =>
        s.slotId === currentSlot.slotId
          ? {
              ...s,
              primaryExerciseId: newExerciseId,
              alternativeExerciseIds: updatedAlts,
            }
          : s,
      );

      await db.templates.put({
        ...currentTemplate,
        slots: updatedSlots,
      });

      // Den dauerhaften Tausch zusätzlich im aktiven Plan spiegeln, damit er
      // nach einem Restore/Neustart nicht verloren geht.
      const owner = await db.settings.get('app');
      const profile = owner?.activeProfileId
        ? await db.profiles.get(owner.activeProfileId)
        : undefined;
      const plan = profile?.activePlanId
        ? await db.plans.get(profile.activePlanId)
        : undefined;
      if (plan && plan.units.some((unit) => unit.id === currentTemplate.id)) {
        await db.plans.put({
          ...plan,
          updatedAt: Date.now(),
          units: plan.units.map((unit) =>
            unit.id === currentTemplate.id
              ? {
                  ...unit,
                  slots: unit.slots.map((s) =>
                    s.slotId === currentSlot.slotId
                      ? {
                          ...s,
                          primaryExerciseId: newExerciseId,
                          alternativeExerciseIds: updatedAlts,
                        }
                      : s,
                  ),
                }
              : unit,
          ),
        });
      }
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
  const totalPlannedSetsInWorkout = active.exercises.reduce(
    (sum, ex) => sum + ex.sets.length,
    0,
  );
  const workoutProgressRatio =
    totalPlannedSetsInWorkout > 0
      ? Math.min(1, totalCompletedSetsInWorkout / totalPlannedSetsInWorkout)
      : 0;
  const allWorkoutSetsDone =
    totalPlannedSetsInWorkout > 0 &&
    active.exercises.every(
      (ex) => ex.sets.length > 0 && ex.sets.every((s) => s.completed),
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
    currentExercise.setup.seat &&
      `${language === 'en' ? 'Seat' : 'Sitz'} ${currentExercise.setup.seat}`,
    currentExercise.setup.pad &&
      `${language === 'en' ? 'Pad' : 'Polster'} ${currentExercise.setup.pad}`,
    currentExercise.setup.cable &&
      `${language === 'en' ? 'Pulley' : 'Rolle'} ${currentExercise.setup.cable}`,
    currentExercise.setup.handle && `${currentExercise.setup.handle}`,
  ].filter(Boolean) as string[];

  const unitLabel =
    currentExercise.weightUnit === 'per_hand'
      ? m.workout.kgPerHand
      : currentExercise.weightUnit === 'assisted'
        ? m.workout.kgAssist
        : currentExercise.weightUnit === 'bodyweight_plus'
          ? m.workout.kgAdded
          : 'kg';

  const repUnitShort = currentExercise.isTimeBased
    ? language === 'en'
      ? 'sec'
      : 'Sek.'
    : m.common.repsShort;
  const repWordPlural = currentExercise.isTimeBased
    ? language === 'en'
      ? 'Seconds'
      : 'Sekunden'
    : language === 'en'
      ? 'Reps'
      : 'Wiederholungen';

  const modeBadge =
    active.sessionMode === 'express'
      ? { label: m.workout.express, className: 'bg-[rgba(var(--app-action-rgb,126,178,232),0.15)] text-[var(--app-action,#7eb2e8)]' }
      : active.sessionMode === 'low_sleep' || active.lowSleepMode
        ? { label: m.workout.lowSleep, className: 'bg-status-warn/15 text-status-warn' }
        : null;

  const saveCardioInWorkout = async (
    payload: CardioSavePayload,
    editingId?: string,
  ) => {
    const entry: ActiveCardioEntry = {
      id: editingId ?? `ac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      machineId: payload.machineId,
      mode: payload.mode,
      durationMinutes: payload.durationMinutes,
      effort: payload.effort,
      metrics: payload.metrics,
      intervals: payload.intervals,
      completed: payload.startLiveRunner ? false : true,
      completedAt: payload.startLiveRunner ? undefined : Date.now(),
    };
    await updateActive((prev) => {
      const list = prev.cardioEntries ?? [];
      const nextList = editingId
        ? list.map((c) => (c.id === editingId ? entry : c))
        : [...list, entry];
      return { ...prev, cardioEntries: nextList };
    });
    if (payload.startLiveRunner) {
      setRunningCardio(entry);
    }
  };

  const toggleCardioCompleted = async (entryId: string) => {
    haptics.setComplete({});
    await updateActive((prev) => ({
      ...prev,
      cardioEntries: (prev.cardioEntries ?? []).map((c) =>
        c.id === entryId
          ? {
              ...c,
              completed: !c.completed,
              completedAt: !c.completed ? Date.now() : undefined,
            }
          : c,
      ),
    }));
  };

  const removeCardioFromWorkout = async (entryId: string) => {
    await updateActive((prev) => {
      const next = (prev.cardioEntries ?? []).filter((c) => c.id !== entryId);
      return { ...prev, cardioEntries: next.length > 0 ? next : undefined };
    });
  };

  const cardioEntries = active.cardioEntries ?? [];

  const handleCompleteCardioRun = async (completedMinutes: number) => {
    if (!runningCardio) return;
    const id = runningCardio.id;
    await updateActive((prev) => ({
      ...prev,
      cardioEntries: (prev.cardioEntries ?? []).map((c) =>
        c.id === id
          ? {
              ...c,
              durationMinutes: completedMinutes,
              completed: true,
              completedAt: Date.now(),
            }
          : c,
      ),
    }));
    setRunningCardio(null);
  };

  const addExerciseToSession = async (ex: Exercise) => {
    const hist = getHistoryForExercise(ex.id, logs);
    const sets = buildActiveSetsForExercise({
      exercise: ex,
      targetSets: 3,
      minReps: ex.isTimeBased ? 45 : 8,
      maxReps: ex.isTimeBased ? 60 : 12,
      historyNewestFirst: hist,
      userBodyweightKg,
      female,
      bodyForm,
      comebackMode: active.comebackMode,
    });
    const newSlotId = `adhoc_${ex.id}_${Date.now()}`;
    await updateActive((prev) => ({
      ...prev,
      currentExerciseIndex: prev.exercises.length,
      exercises: [
        ...prev.exercises,
        {
          slotId: newSlotId,
          exerciseId: ex.id,
          targetSets: 3,
          minReps: ex.isTimeBased ? 45 : 8,
          maxReps: ex.isTimeBased ? 60 : 12,
          restSeconds: 90,
          warmupEnabled: false,
          sets,
        },
      ],
    }));
    setAddExOpen(false);
    setAddExQuery('');
    setEquipFilter('all');
    setQuickCreateOpen(false);
    setQuickCreateName('');
    setQuickCreateBodyweight(false);
  };

  const quickCreateAndAddExercise = async () => {
    const cleanName = quickCreateName.trim();
    if (!cleanName) return;
    const customEx: Exercise = {
      id: `custom_${Date.now()}`,
      name: cleanName,
      primaryMuscle: quickCreateMuscle,
      secondaryMuscles: [],
      equipment: quickCreateBodyweight
        ? 'bodyweight'
        : equipFilter !== 'all'
          ? equipFilter
          : undefined,
      stepKg: 2.5,
      weightUnit: quickCreateBodyweight ? 'bodyweight_plus' : 'total',
      isUnilateral: false,
      setup: {},
      cues: [],
      isCustom: true,
    };
    await db.exercises.put(customEx);
    await addExerciseToSession(customEx);
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-48 space-y-3.5 animate-view-in">
      {/* Top Bar */}
      <header className="pt-1 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label={m.workout.backToOverview}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] border border-white/[0.11] text-ink-secondary active:bg-white/[0.15] active:scale-95 transition-all"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-semibold text-[var(--app-action,#7eb2e8)] truncate">
                  {currentTemplate
                    ? localizeTemplateText(currentTemplate.code, language)
                    : m.workout.training}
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
          </div>

          <button
            type="button"
            onClick={() => setFinishConfirmOpen(true)}
            className={`rounded-full px-4 py-2 text-[14px] font-semibold active:scale-95 transition-all ${
              allWorkoutSetsDone
                ? 'bg-accent-green text-black shadow-[0_6px_20px_rgba(48,209,88,0.28)]'
                : 'bg-white/[0.08] border border-white/[0.12] text-white active:bg-white/[0.14]'
            }`}
          >
            {m.workout.finish}
          </button>
        </div>

        {/* Subtle 2px session progress bar */}
        <div className="h-[2px] w-full rounded-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-300 ease-out"
            style={{
              width: `${Math.round(workoutProgressRatio * 100)}%`,
              backgroundColor: allWorkoutSetsDone
                ? '#30D158'
                : 'var(--app-action, #7eb2e8)',
            }}
          />
        </div>
      </header>

      {/* Horizontal Exercise Pill Bar (with Celebration Bounce on completion!) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {active.exercises.map((exState, idx) => {
          const allDone =
            exState.sets.length > 0 && exState.sets.every((s) => s.completed);
          const isCurrent = idx === currentIdx;
          const templateSlot = currentTemplate?.slots.find(
            (s) => s.slotId === exState.slotId,
          );
          const isSwapped = Boolean(
            templateSlot && templateSlot.primaryExerciseId !== exState.exerciseId,
          );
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
                    ? 'bg-white text-black shadow-[0_4px_14px_rgba(255,255,255,0.16)]'
                    : allDone
                      ? 'bg-[#122618]/90 border border-accent-green/25 text-accent-green'
                      : 'bg-white/[0.06] border border-white/[0.08] text-ink-secondary'
                }`}
              >
                <span>{idx + 1}</span>
                {allDone && !isCurrent && (
                  <Check className="h-3 w-3" strokeWidth={2.5} />
                )}
                {isSwapped && (
                  <span className="h-1.5 w-1.5 rounded-full bg-status-warn" />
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
        <button
          type="button"
          onClick={() => setAddExOpen(true)}
          aria-label={language === 'en' ? 'Add exercise to workout' : 'Übung zum Training hinzufügen'}
          className="h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.09] text-[12px] font-semibold text-ink-secondary flex items-center gap-1 shrink-0 active:bg-white/[0.14]"
        >
          <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
          <span>{language === 'en' ? 'Add' : 'Übung'}</span>
        </button>
        <button
          type="button"
          onClick={() => setCardioSheetState({ open: true })}
          aria-label={language === 'en' ? 'Add cardio finisher' : 'Cardio-Finisher hinzufügen'}
          className="h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.09] text-[12px] font-semibold text-ink-secondary flex items-center gap-1 shrink-0 active:bg-white/[0.14]"
        >
          <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
          <span>
            {cardioEntries.length > 0
              ? `Cardio (${cardioEntries.filter((c) => c.completed).length}/${cardioEntries.length})`
              : 'Cardio'}
          </span>
        </button>
      </div>

      {/* Borderless Exercise Header Card */}
      <section className="apple-surface rounded-[26px] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
              <span className="text-[12px] font-medium text-ink-secondary tabular-nums">
                {getMuscleLabel(currentExercise.primaryMuscle, language)} · {m.workout.rest}{' '}
                {formatRestClock(currentItem.restSeconds)}
              </span>
              {currentExercise.weightUnit === 'per_hand' && (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-white">
                  {m.workout.kgPerHand}
                </span>
              )}
              {currentExercise.weightUnit === 'assisted' && (
                <span className="rounded-full bg-status-warn/15 px-2 py-0.5 text-[10px] font-medium text-status-warn">
                  {m.workout.assisted}
                </span>
              )}
              {currentExercise.isUnilateral && (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-white">
                  {m.workout.unilateral}
                </span>
              )}
            </div>
            <h2 className="text-[20px] font-bold tracking-tight text-white leading-snug">
              {localizeExerciseName(currentExercise.id, currentExercise.name, language)}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {setupEntries.length === 0 && !currentExercise.setup.notes && (
              <button
                type="button"
                onClick={() => {
                  setSetupDraft({ ...currentExercise.setup });
                  setSetupOpen(true);
                }}
                aria-label={m.workout.setupAria}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-ink-secondary active:bg-white/[0.14] transition-colors"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCues((v) => !v)}
              aria-label={m.workout.cuesAria}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                showCues
                  ? 'bg-[var(--app-action,#7eb2e8)] border-transparent text-[#0b0c0f]'
                  : 'bg-white/[0.07] border-white/[0.09] text-ink-secondary active:bg-white/[0.14]'
              }`}
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSwapOpen(true)}
              className="h-9 px-3 rounded-full bg-white/[0.07] border border-white/[0.09] text-[12px] font-medium text-white flex items-center gap-1 active:bg-white/[0.14]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-status-warn" />
              {m.workout.busy}
            </button>
          </div>
        </div>

        {currentExercise.isUnilateral && (
          <p className="text-[12px] text-ink-secondary">
            {m.workout.unilateralHint}
          </p>
        )}

        {showCues && currentExercise.cues.length > 0 && (
          <div className="rounded-2xl bg-black/40 border border-white/[0.07] p-3 space-y-1.5">
            {currentExercise.cues.map((cue, idx) => (
              <p key={idx} className="text-[12px] leading-relaxed text-white/85">
                • {cue}
              </p>
            ))}
          </div>
        )}

        {/* Saved Setup Memory Row (only shown inline once values exist) */}
        {(setupEntries.length > 0 || currentExercise.setup.notes) && (
          <button
            type="button"
            onClick={() => {
              setSetupDraft({ ...currentExercise.setup });
              setSetupOpen(true);
            }}
            className="w-full rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2 text-left active:bg-white/[0.08]"
          >
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Settings2 className="h-3.5 w-3.5 text-ink-secondary shrink-0" />
              {setupEntries.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  {item}
                </span>
              ))}
              {currentExercise.setup.notes && (
                <span className="text-[11px] text-ink-secondary truncate">
                  {setupEntries.length > 0 ? '· ' : ''}
                  {currentExercise.setup.notes}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-[var(--app-action,#7eb2e8)] shrink-0">
              {m.common.change}
            </span>
          </button>
        )}

        {/* Coach Progression Strip */}
        {progression && (
          <div className="border-t border-white/[0.06] pt-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-white">
                {progression.headline}
              </p>
              {progression.badgeText && (
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    progression.status === 'increase_weight'
                      ? 'bg-accent-green/15 text-accent-green'
                      : progression.status === 'first_time'
                        ? 'bg-white/[0.08] border border-white/[0.1] text-white/80'
                        : 'bg-status-warn/15 text-status-warn'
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
              <p className="text-[12px] text-status-warn flex items-center gap-1.5 pt-0.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {m.workout.plateauHint}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Collapsible Warm-up Card */}
      {warmups.length > 0 && !currentItem.warmupDismissed && (
        <section className="apple-surface rounded-[22px] px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-ink-secondary">
              {m.workout.warmupTitle}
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
              {m.common.hide}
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
                currentExercise.weightUnit === 'per_hand'
                  ? language === 'en'
                    ? 'kg/hand'
                    : 'kg/Hand'
                  : 'kg';
              const wuLabel =
                language === 'en' && w.label.startsWith('Satz ')
                  ? `Set ${w.label.slice(5)}`
                  : w.label;
              return (
                <button
                  key={w.label}
                  type="button"
                  onClick={() =>
                    setWarmupsChecked((prev) => ({ ...prev, [key]: !checked }))
                  }
                  className={`rounded-xl px-3 py-2 border flex items-center justify-between text-left transition-colors ${
                    checked
                      ? 'bg-[#122618]/90 border-accent-green/25 text-accent-green'
                      : 'bg-white/[0.04] border-white/[0.07] text-white'
                  }`}
                >
                  <span className="text-[13px] font-medium tabular-nums">
                    {formatWeight(w.weightKg)} {wuUnit} × {w.reps}
                  </span>
                  <span className="text-[11px] opacity-75">{wuLabel}</span>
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
                ? `-${formatWeight(loadDiff)} ${m.workout.kgAssist}`
                : `+${formatWeight(loadDiff)} kg`;
            } else if (loadDiff === 0 && repDiff > 0) {
              ghostDeltaBadge = `+${repDiff} ${repUnitShort}`;
            }
          }

          const setE1 = set.completed
            ? calculateE1Rm(set.weightKg, set.reps, {
                weightUnit: currentExercise.weightUnit,
                userBodyweightKg,
                bodyweightFactor: currentExercise.bodyweightFactor,
                isTimeBased: currentExercise.isTimeBased,
              })
            : 0;
          const isSetPr =
            !currentExercise.isTimeBased &&
            set.completed &&
            prevBestE1Rm > 0 &&
            setE1 > prevBestE1Rm;
          const setTier =
            set.completed && !currentExercise.isTimeBased
              ? evaluateStrengthLevel({
                  exercise: currentExercise,
                  weightKg: set.weightKg,
                  reps: set.reps,
                  e1RmOverride: setE1,
                  userBodyweightKg,
                  female,
                  bodyForm,
                }).tier
              : null;
          const isSetLevelUp =
            !currentExercise.isTimeBased &&
            set.completed &&
            prevBestTierIdx >= 0 &&
            setTier !== null &&
            setTier.index > prevBestTierIdx;
          const justCheckedThis = set.completed && justCompletedSetId === set.id;

          return (
            <div key={set.id} data-set-index={idx} className="space-y-1.5">
              <div
                className={`relative overflow-hidden rounded-[22px] p-3.5 border transition-all duration-200 ${
                  set.completed
                    ? 'bg-[#102015]/90 border-accent-green/25 shadow-[inset_0_1px_0_rgba(48,209,88,0.18)]'
                    : isActiveFocus
                      ? 'bg-[linear-gradient(180deg,rgba(var(--app-action-rgb,126,178,232),0.14)_0%,rgba(22,22,26,0.92)_68%)] border-[rgba(var(--app-action-rgb,126,178,232),0.45)] shadow-[0_12px_30px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(var(--app-action-rgb,126,178,232),0.28)]'
                      : 'bg-white/[0.035] border-white/[0.06] opacity-[0.72]'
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
                      className={`inline-flex items-center gap-1.5 text-[13px] font-semibold tabular-nums ${
                        isActiveFocus
                          ? 'text-white'
                          : set.completed
                            ? 'text-accent-green'
                            : 'text-ink-secondary'
                      }`}
                    >
                      {isActiveFocus && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--app-action)' }}
                        />
                      )}
                      {m.workout.setLabel} {idx + 1}
                      {isActiveFocus && (
                        <span
                          className="text-[11px] font-semibold tracking-wide"
                          style={{ color: 'var(--app-action)' }}
                        >
                          · {language === 'en' ? 'Now' : 'Jetzt'}
                        </span>
                      )}
                    </span>

                    {isActiveFocus && progression && progression.status !== 'first_time' && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                          progression.status === 'increase_weight'
                            ? 'bg-accent-green/15 text-accent-green'
                            : progression.isPlateau || progression.status === 'consolidate'
                              ? 'bg-status-warn/15 text-status-warn'
                              : 'bg-white/[0.08] text-white/75'
                        }`}
                      >
                        {progression.status === 'increase_weight'
                          ? language === 'en'
                            ? `↑ ${progression.badgeText ?? 'Increase'} · Target hit`
                            : `↑ ${progression.badgeText ?? 'Steigern'} · Ziel erreicht`
                          : progression.isPlateau
                            ? language === 'en'
                              ? 'Hold · Form & rest'
                              : 'Halten · Technik & Pause'
                            : progression.status === 'consolidate'
                              ? language === 'en'
                                ? 'Hold · Clean reps'
                                : 'Halten · sauber bestätigen'
                              : language === 'en'
                                ? 'Hold · +1 rep'
                                : 'Halten · +1 Wdh.'}
                      </span>
                    )}

                    {currentExercise.weightUnit === 'bodyweight_plus' &&
                      set.weightKg === 0 && (
                        <span className="text-[12px] text-ink-secondary">
                          · {m.workout.bodyweight}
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
                        <StrengthTierPill
                          tier={setTier}
                          label={`${m.workout.levelUp} · ${
                            language === 'en'
                              ? ({
                                  beginner: 'Beginner',
                                  average: 'Average',
                                  intermediate: 'Intermediate',
                                  athletic: 'Athletic',
                                  elite: 'Elite',
                                }[setTier.id] ?? setTier.label)
                              : setTier.label
                          }`}
                          highlightShimmer
                          size="xs"
                        />
                      </SparkleBadge>
                    ) : isSetPr ? (
                      <SparkleBadge>
                        <span className="shimmer-badge shrink-0 rounded-full bg-accent-green/20 px-2 py-0.5 text-[10px] font-bold tracking-tight text-accent-green">
                          {m.workout.newPr}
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
                      ? `${m.workout.previous}: ${formatWeight(prevSet.weightKg)} × ${prevSet.reps}${currentExercise.isTimeBased ? ` ${repUnitShort}` : ''}`
                      : `${m.workout.target} ${currentItem.minReps}–${currentItem.maxReps}${currentExercise.isTimeBased ? ` ${repUnitShort}` : ''}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Weight Control with Tactile Mechanical Number Bump */}
                  <div className="flex-1 flex items-center rounded-2xl bg-black/35 border border-white/[0.07] p-1">
                    <button
                      type="button"
                      onClick={() => stepSet(set.id, 'weightKg', -currentExercise.stepKg)}
                      aria-label={language === 'en' ? 'Decrease weight' : 'Gewicht verringern'}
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
                          label: `${localizeExerciseName(currentExercise.id, currentExercise.name, language)} · ${m.workout.setLabel} ${idx + 1}`,
                        })
                      }
                      className="flex-1 h-11 flex flex-col items-center justify-center"
                    >
                      <TactileNumber
                        value={set.weightKg}
                        formatted={formatWeight(set.weightKg)}
                        className="text-[19px] font-bold tracking-tight text-white leading-none"
                      />
                      <span className="text-[10px] text-ink-secondary mt-0.5">
                        {unitLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepSet(set.id, 'weightKg', currentExercise.stepKg)}
                      aria-label={language === 'en' ? 'Increase weight' : 'Gewicht erhöhen'}
                      className="h-11 w-10 flex items-center justify-center rounded-xl text-white active:bg-white/[0.1]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Reps / Seconds Control with Tactile Mechanical Number Bump */}
                  <div className="w-[126px] flex items-center rounded-2xl bg-black/35 border border-white/[0.07] p-1">
                    <button
                      type="button"
                      onClick={() => stepSet(set.id, 'reps', -1)}
                      aria-label={
                        currentExercise.isTimeBased
                          ? language === 'en'
                            ? 'Decrease seconds'
                            : 'Sekunden verringern'
                          : language === 'en'
                            ? 'Decrease reps'
                            : 'Wiederholungen verringern'
                      }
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
                          label: `${repWordPlural} · ${m.workout.setLabel} ${idx + 1}`,
                        })
                      }
                      className="flex-1 h-11 flex flex-col items-center justify-center"
                    >
                      <TactileNumber
                        value={set.reps}
                        formatted={String(set.reps)}
                        className="text-[19px] font-bold tracking-tight text-white leading-none"
                      />
                      <span className="text-[10px] text-ink-secondary mt-0.5">
                        {repUnitShort}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepSet(set.id, 'reps', 1)}
                      aria-label={
                        currentExercise.isTimeBased
                          ? language === 'en'
                            ? 'Increase seconds'
                            : 'Sekunden erhöhen'
                          : language === 'en'
                            ? 'Increase reps'
                            : 'Wiederholungen erhöhen'
                      }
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
                      aria-label={
                        set.completed
                          ? language === 'en'
                            ? 'Reopen set'
                            : 'Satz öffnen'
                          : language === 'en'
                            ? 'Complete set'
                            : 'Satz abhaken'
                      }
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
                  className="w-full rounded-2xl bg-status-warn/12 px-3.5 py-2.5 text-[12px] font-medium text-status-warn flex items-center justify-between gap-2 active:bg-status-warn/20"
                >
                  <span>
                    {m.workout.underTarget} ({set.reps} &lt; {currentItem.minReps}{' '}
                    {repUnitShort})
                  </span>
                  <span className="font-semibold shrink-0">
                    {m.workout.nextSets} → {formatWeight(reducedNextWeight)}{' '}
                    {isAssisted ? m.workout.kgAssist : 'kg'}
                  </span>
                </button>
              )}

              {showLiveFeedbackBar && (
                <div className="grid grid-cols-2 gap-1.5 items-stretch">
                  <button
                    type="button"
                    onClick={() => markTooEasyAndBumpNext(set.id)}
                    className="rounded-2xl bg-white/[0.06] border border-white/[0.09] px-3 py-2 min-h-[48px] text-[var(--app-action,#7eb2e8)] flex flex-col items-center justify-center leading-tight active:bg-white/[0.12]"
                  >
                    <span className="text-[13px] font-semibold">
                      {m.workout.tooEasy}
                    </span>
                    <span className="text-[11px] opacity-75 whitespace-nowrap tabular-nums">
                      {hasFollowingOpenSet
                        ? `${isAssisted
                            ? `-${formatWeight(currentExercise.stepKg)}`
                            : `+${formatWeight(currentExercise.stepKg)}`} kg`
                        : language === 'en'
                          ? `next time ${isAssisted ? '-' : '+'}${formatWeight(currentExercise.stepKg)} kg`
                          : `nächstes Mal ${isAssisted ? '-' : '+'}${formatWeight(currentExercise.stepKg)} kg`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => markLimitAndBoostRest(set.id, false)}
                    className="rounded-2xl bg-white/[0.06] border border-white/[0.09] px-3 py-2 min-h-[48px] text-status-warn flex flex-col items-center justify-center leading-tight active:bg-white/[0.12]"
                  >
                    <span className="text-[13px] font-semibold">
                      {m.workout.rirLimit}
                    </span>
                    <span className="text-[11px] opacity-80 whitespace-nowrap tabular-nums">
                      {m.workout.plus30sRest}
                    </span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Add / Remove set row */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={removeLastSet}
            disabled={currentItem.sets.length <= 1 || lastSetCompleted}
            className="rounded-full bg-white/[0.06] border border-white/[0.09] px-4 py-2 text-[13px] font-medium text-ink-secondary disabled:opacity-35 active:bg-white/[0.12]"
          >
            {m.workout.removeSet}
          </button>
          {warmups.length > 0 && currentItem.warmupDismissed && (
            <button
              type="button"
              onClick={() =>
                updateActive((prev) => ({
                  ...prev,
                  exercises: prev.exercises.map((ex, i) =>
                    i === currentIdx ? { ...ex, warmupDismissed: false } : ex,
                  ),
                }))
              }
              className="rounded-full bg-white/[0.06] border border-white/[0.09] px-3 py-2 text-[13px] font-medium text-[var(--app-action,#7eb2e8)] active:bg-white/[0.12]"
            >
              {language === 'en' ? '+ Warm-up' : '+ Aufwärmen'}
            </button>
          )}
          <button
            type="button"
            onClick={addSet}
            className="rounded-full bg-white/[0.06] border border-white/[0.09] px-4 py-2 text-[13px] font-medium text-white active:bg-white/[0.12]"
          >
            {m.workout.addSet}
          </button>
        </div>
      </section>

      {/* Superset / Transition helper */}
      {supersetPartnerIndex !== null && (
        <button
          type="button"
          onClick={() => selectExercise(supersetPartnerIndex)}
          className="w-full rounded-[22px] bg-[rgba(var(--app-action-rgb,126,178,232),0.12)] border border-[rgba(var(--app-action-rgb,126,178,232),0.24)] px-4 py-3 flex items-center justify-between active:scale-[0.99]"
        >
          <div className="text-left min-w-0">
            <p className="text-[11px] font-semibold text-[var(--app-action,#7eb2e8)]">
              {m.workout.supersetSwitch}
            </p>
            <p className="text-[14px] font-medium text-white truncate">
              {m.workout.continueTo}{' '}
              {(() => {
                const partner = exercisesMap.get(
                  active.exercises[supersetPartnerIndex].exerciseId,
                );
                return partner
                  ? localizeExerciseName(partner.id, partner.name, language)
                  : m.workout.partnerExercise;
              })()}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 text-[var(--app-action,#7eb2e8)] shrink-0" />
        </button>
      )}

      {allCurrentSetsDone && smartNextExerciseIdx !== null && (
        <div className="fixed left-0 right-0 z-40 px-3 pointer-events-none bottom-[calc(max(14px,var(--safe-bottom))+76px)]">
          <button
            type="button"
            onClick={() => selectExercise(smartNextExerciseIdx)}
            className={`pointer-events-auto mx-auto max-w-md w-full rounded-[22px] border px-4 py-3 flex items-center justify-between active:scale-[0.99] shadow-[0_10px_30px_rgba(0,0,0,0.5)] ${
              isReturningToSkipped
                ? 'bg-status-warn/15 border-status-warn/25 backdrop-blur-xl'
                : 'bg-[#122618]/90 border-accent-green/25 backdrop-blur-xl'
            }`}
          >
            <div className="text-left min-w-0">
              <p
                className={`text-[12px] font-semibold ${
                  isReturningToSkipped ? 'text-status-warn' : 'text-accent-green'
                }`}
              >
                {isReturningToSkipped
                  ? language === 'en'
                    ? `Catch up skipped exercise ${smartNextExerciseIdx + 1}`
                    : `Übersprungene Übung ${smartNextExerciseIdx + 1} nachholen`
                  : currentItem.transitionHint ?? m.workout.allSetsDone}
              </p>
              <p className="text-[14px] font-medium text-white truncate">
                {isReturningToSkipped
                  ? m.workout.returnToPrefix
                  : m.workout.nextExercisePrefix}
                {(() => {
                  const nextEx = exercisesMap.get(
                    active.exercises[smartNextExerciseIdx].exerciseId,
                  );
                  return nextEx
                    ? localizeExerciseName(nextEx.id, nextEx.name, language)
                    : '';
                })()}
              </p>
            </div>
            <ArrowRight
              className={`h-5 w-5 shrink-0 ${
                isReturningToSkipped ? 'text-status-warn' : 'text-accent-green'
              }`}
            />
          </button>
        </div>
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
          {m.workout.prevExercise}
        </button>
        <span className="text-[12px] text-ink-tertiary tabular-nums">
          {m.workout.exerciseWord} {currentIdx + 1} {m.workout.ofWord}{' '}
          {active.exercises.length}
        </span>
        <button
          type="button"
          disabled={currentIdx >= active.exercises.length - 1}
          onClick={() => selectExercise(currentIdx + 1)}
          className="flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] font-medium text-ink-secondary disabled:opacity-30"
        >
          {m.workout.nextExercise}
          <ChevronDown className="h-4 w-4 -rotate-90" />
        </button>
      </div>

      {/* Optional Cardio Finisher Section */}
      {cardioEntries.length > 0 && (
        <section className="apple-surface rounded-[24px] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
              <p className="text-[13.5px] font-semibold text-white truncate">
                {language === 'en' ? 'Cardio finisher' : 'Cardio-Finisher'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCardioSheetState({ open: true })}
              className="text-[12px] font-semibold"
              style={{ color: 'var(--app-action)' }}
            >
              + {language === 'en' ? 'Add' : 'Weiteres'}
            </button>
          </div>
          <div className="space-y-2">
            {cardioEntries.map((ce) => {
              const metricsText = formatCardioMetricsInline(ce.metrics, language);
              return (
                <div
                  key={ce.id}
                  className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                    ce.completed
                      ? 'bg-[#122618]/70 border-accent-green/25'
                      : 'bg-white/[0.04] border-white/[0.08]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setCardioSheetState({ open: true, editingEntry: ce })}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-[13.5px] font-semibold text-white truncate">
                      {formatCardioBrief(ce, language)}
                    </p>
                    <p className="text-[11.5px] text-ink-secondary truncate">
                      {metricsText
                        ? metricsText
                        : ce.completed
                          ? language === 'en'
                            ? 'Completed · separate from strength volume'
                            : 'Erledigt · getrennt vom Kraft-Volumen'
                          : language === 'en'
                            ? 'Tap to edit or start timer'
                            : 'Tippen zum Anpassen oder Timer starten'}
                    </p>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!ce.completed && (
                      <button
                        type="button"
                        aria-label={language === 'en' ? `Start ${getCardioMachineName(ce.machineId, language)}` : `${getCardioMachineName(ce.machineId, language)} starten`}
                        onClick={() => setRunningCardio(ce)}
                        className="h-9 w-9 rounded-full bg-white/[0.09] text-white flex items-center justify-center active:bg-white/[0.18]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={ce.completed ? (language === 'en' ? 'Undo cardio' : 'Cardio öffnen') : (language === 'en' ? 'Mark cardio done' : 'Cardio abhaken')}
                      onClick={() => void toggleCardioCompleted(ce.id)}
                      className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
                        ce.completed
                          ? 'bg-accent-green text-black'
                          : 'bg-white/[0.08] border border-white/[0.12] text-ink-secondary'
                      }`}
                    >
                      <Check className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Equipment Busy Swap Sheet */}
      <ModalSheet
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        title={m.workout.swapTitle}
        subtitle={m.workout.swapSubtitle}
      >
        <div className="space-y-4 pb-3">
          {swapCandidates.configured.length > 0 && (
            <div className="space-y-2">
              <p className="text-[13px] font-semibold text-ink-secondary">
                {m.workout.swapRecommended}
              </p>
              {swapCandidates.configured.map((alt) => {
                const hist = getHistoryForExercise(alt.id, logs)[0];
                const lastWeight = hist
                  ? Math.max(...hist.sets.map((s) => s.weightKg))
                  : null;
                const currentWorkingWeight =
                  currentItem.sets[0]?.weightKg ?? progression?.suggestedWeightKg ?? 0;
                const convertedWeight =
                  estimateSwapWeightKg({
                    fromExercise: currentExercise,
                    toExercise: alt,
                    currentWeightKg: currentWorkingWeight,
                    userBodyweightKg,
                  }) ||
                  calibrateStartWeight({
                    defaultStartKg: alt.defaultStartKg,
                    stepKg: alt.stepKg,
                    weightUnit: alt.weightUnit,
                    userBodyweightKg,
                    female,
                    bodyForm,
                    primaryMuscle: alt.primaryMuscle,
                  });
                return (
                  <div
                    key={alt.id}
                    className="rounded-2xl bg-white/[0.06] p-3 space-y-2"
                  >
                    <div>
                      <p className="text-[15px] font-semibold text-white">
                        {localizeExerciseName(alt.id, alt.name, language)}
                      </p>
                      <p className="text-[12px] text-ink-secondary tabular-nums">
                        {lastWeight !== null
                          ? `${m.workout.lastWeight}: ${formatWeight(lastWeight)} kg`
                          : convertedWeight > 0
                            ? `${m.workout.referenceWeight}: ${formatWeight(convertedWeight)} kg`
                            : m.workout.noWeightSaved}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => swapExercise(alt.id, false)}
                        className="rounded-full bg-white py-2 text-[13px] font-semibold text-black"
                      >
                        {m.workout.todayOnly}
                      </button>
                      <button
                        type="button"
                        onClick={() => swapExercise(alt.id, true)}
                        className="rounded-full bg-white/[0.1] py-2 text-[13px] font-medium text-white"
                      >
                        {m.workout.permanentFav}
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
                {m.workout.swapOtherMuscles} (
                {getMuscleLabel(currentExercise.primaryMuscle, language)})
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
                      {localizeExerciseName(alt.id, alt.name, language)}
                    </span>
                    <span className="text-[12px] text-[var(--app-action,#7eb2e8)] font-medium">
                      {m.workout.today}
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
        title={m.workout.setupTitle}
        subtitle={localizeExerciseName(currentExercise.id, currentExercise.name, language)}
      >
        <div className="space-y-3 pb-2">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {m.workout.setupSeat}
              </label>
              <input
                type="text"
                value={setupDraft.seat ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, seat: e.target.value }))
                }
                placeholder={language === 'en' ? 'e.g. 4 / 30°' : 'z. B. 4 / 30°'}
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {m.workout.setupPad}
              </label>
              <input
                type="text"
                value={setupDraft.pad ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, pad: e.target.value }))
                }
                placeholder="2"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {m.workout.setupCable}
              </label>
              <input
                type="text"
                value={setupDraft.cable ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, cable: e.target.value }))
                }
                placeholder="5"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {m.workout.setupHandle}
              </label>
              <input
                type="text"
                value={setupDraft.handle ?? ''}
                onChange={(e) =>
                  setSetupDraft((s) => ({ ...s, handle: e.target.value }))
                }
                placeholder="Rope / close"
                className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-ink-secondary mb-1">
              {m.workout.setupNotes}
            </label>
            <input
              type="text"
              value={setupDraft.notes ?? ''}
              onChange={(e) =>
                setSetupDraft((s) => ({ ...s, notes: e.target.value }))
              }
              placeholder="..."
              className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
            />
          </div>

          <button
            type="button"
            onClick={saveSetup}
            className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black mt-2"
          >
            {m.workout.setupSave}
          </button>
        </div>
      </ModalSheet>

      {/* Finish / Discard Confirmation Sheet */}
      <ModalSheet
        open={finishConfirmOpen}
        onClose={() => setFinishConfirmOpen(false)}
        title={m.workout.finishTitle}
        subtitle={
          totalCompletedSetsInWorkout > 0
            ? totalCompletedSetsInWorkout < totalPlannedSetsInWorkout
              ? language === 'en'
                ? `Partial session: ${totalCompletedSetsInWorkout} of ${totalPlannedSetsInWorkout} sets completed. Open sets are ignored cleanly.`
                : `Teilweise abgeschlossen: ${totalCompletedSetsInWorkout} von ${totalPlannedSetsInWorkout} Sätzen erledigt. Offene Sätze werden sauber ignoriert.`
              : language === 'en'
                ? `All ${totalCompletedSetsInWorkout} sets completed. Ready to save.`
                : `Alle ${totalCompletedSetsInWorkout} Sätze erledigt. Bereit zum Speichern.`
            : m.workout.finishNoSets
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
              {m.workout.finishSave}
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
            {m.workout.finishDiscard}
          </button>
          <button
            type="button"
            onClick={() => setFinishConfirmOpen(false)}
            className="w-full h-12 rounded-full bg-white/[0.08] text-[15px] font-medium text-white"
          >
            {m.workout.keepTraining}
          </button>
        </div>
      </ModalSheet>

      {/* Spontaneous Add Exercise Sheet with Equipment Filter & Quick-Create */}
      <ModalSheet
        open={addExOpen}
        onClose={() => {
          setAddExOpen(false);
          setQuickCreateOpen(false);
        }}
        title={language === 'en' ? 'Add exercise' : 'Übung ergänzen'}
        subtitle={
          language === 'en'
            ? 'Adds the exercise to today’s workout only.'
            : 'Wird nur für das heutige Training angehängt.'
        }
      >
        {(() => {
          const q = addExQuery.trim();
          const filtered = allExercises.filter((ex) => {
            if (equipFilter !== 'all' && inferExerciseEquipment(ex) !== equipFilter) {
              return false;
            }
            if (!q) return true;
            const localized = localizeExerciseName(ex.id, ex.name, language);
            const muscle = getMuscleLabel(ex.primaryMuscle, language);
            return matchesExerciseSearch(ex, q, localized, muscle);
          });

          return (
            <div className="space-y-3 pb-2">
              <input
                type="search"
                value={addExQuery}
                onChange={(e) => setAddExQuery(e.target.value)}
                placeholder={language === 'en' ? 'Search exercises…' : 'Übung suchen…'}
                className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                {(
                  [
                    ['all', language === 'en' ? 'All' : 'Alle'],
                    ['machine', language === 'en' ? 'Machine' : 'Maschine'],
                    ['barbell', language === 'en' ? 'Barbell / EZ' : 'Langhantel / SZ'],
                    ['dumbbell', language === 'en' ? 'Dumbbell' : 'Kurzhantel'],
                    ['cable', language === 'en' ? 'Cable' : 'Kabel'],
                    ['bodyweight', language === 'en' ? 'Bodyweight' : 'Körpergewicht'],
                  ] as Array<['all' | EquipmentCategory, string]>
                ).map(([cat, lbl]) => {
                  const activeCat = equipFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEquipFilter(cat)}
                      className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                        activeCat
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] border border-white/[0.08] text-ink-secondary'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              {!quickCreateOpen ? (
                <>
                  <div className="max-h-[40dvh] overflow-y-auto rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06]">
                    {filtered.length > 0 ? (
                      filtered.map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => void addExerciseToSession(ex)}
                          className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-2 active:bg-white/[0.08]"
                        >
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium text-white truncate">
                              {localizeExerciseName(ex.id, ex.name, language)}
                            </p>
                            <p className="text-[11.5px] text-ink-secondary">
                              {getMuscleLabel(ex.primaryMuscle, language)}
                            </p>
                          </div>
                          <Plus className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-5 text-center space-y-2">
                        <p className="text-[13px] text-ink-secondary">
                          {language === 'en'
                            ? 'No matching exercise in catalog.'
                            : 'Keine passende Übung im Katalog gefunden.'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Subtle Quick-Create Escape Hatch */}
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCreateName(q);
                      setQuickCreateMuscle(currentExercise.primaryMuscle);
                      setQuickCreateBodyweight(equipFilter === 'bodyweight');
                      setQuickCreateOpen(true);
                    }}
                    className="w-full rounded-2xl border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 active:bg-white/[0.08] transition-colors"
                  >
                    <span className="text-[13px] text-ink-secondary truncate">
                      {q
                        ? language === 'en'
                          ? `Create “${q}” as custom exercise`
                          : `„${q}“ als eigene Übung anlegen`
                        : language === 'en'
                          ? 'Not listed? Create custom exercise'
                          : 'Nicht dabei? Eigene Übung anlegen'}
                    </span>
                    <span
                      className="text-[12px] font-semibold shrink-0"
                      style={{ color: 'var(--app-action)' }}
                    >
                      {language === 'en' ? 'New' : 'Neu'}
                    </span>
                  </button>
                </>
              ) : (
                <div className="rounded-2xl border border-white/[0.10] bg-white/[0.04] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-white">
                      {language === 'en' ? 'Quick-create exercise' : 'Eigene Übung anlegen'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setQuickCreateOpen(false)}
                      className="text-[12px] text-ink-secondary active:text-white"
                    >
                      {language === 'en' ? 'Back to list' : 'Zur Liste'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={quickCreateName}
                    onChange={(e) => setQuickCreateName(e.target.value)}
                    placeholder={
                      language === 'en'
                        ? 'e.g. Handstand Push-Ups or Plate Chest Press'
                        : 'z. B. Handstand-Liegestütze oder Plate-Brustpresse'
                    }
                    className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="relative h-[44px] rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3 flex items-center justify-between gap-1.5">
                      <span className="text-[13.5px] text-white truncate">
                        {getMuscleLabel(quickCreateMuscle, language)}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                      <select
                        aria-label={language === 'en' ? 'Target muscle' : 'Zielmuskel'}
                        value={quickCreateMuscle}
                        onChange={(e) => setQuickCreateMuscle(e.target.value as MuscleGroup)}
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                      >
                        {(Object.keys(MUSCLE_LABELS) as MuscleGroup[]).map((k) => (
                          <option key={k} value={k} className="bg-[#18181b] text-white">
                            {getMuscleLabel(k, language)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuickCreateBodyweight((v) => !v)}
                      className="h-[44px] rounded-2xl border text-[13px] font-medium transition-colors"
                      style={
                        quickCreateBodyweight
                          ? {
                              borderColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)',
                              backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.16)',
                              color: '#ffffff',
                            }
                          : {
                              borderColor: 'rgba(255, 255, 255, 0.10)',
                              backgroundColor: 'rgba(255, 255, 255, 0.06)',
                              color: 'rgba(255, 255, 255, 0.72)',
                            }
                      }
                    >
                      {language === 'en' ? 'Bodyweight' : 'Körpergewicht'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!quickCreateName.trim()}
                    onClick={() => void quickCreateAndAddExercise()}
                    className="w-full h-11 rounded-full bg-white text-[14.5px] font-semibold text-black disabled:opacity-40 active:scale-[0.98] transition-transform"
                  >
                    {language === 'en' ? 'Save & add to workout' : 'Speichern & hinzufügen'}
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </ModalSheet>

      {/* Apple Custom Number Pad */}
      <NumberPadSheet
        open={padState !== null}
        title={padState?.label ?? ''}
        unitLabel={padState?.field === 'weight' ? unitLabel : repUnitShort}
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

      {/* Cardio Finisher Picker & Live Timer */}
      <CardioPickerSheet
        open={cardioSheetState.open}
        onClose={() => setCardioSheetState({ open: false })}
        lang={language}
        modeVariant="log"
        initialValue={cardioSheetState.editingEntry}
        onSave={(payload) => {
          void saveCardioInWorkout(payload, cardioSheetState.editingEntry?.id);
        }}
        onDelete={
          cardioSheetState.editingEntry
            ? () => void removeCardioFromWorkout(cardioSheetState.editingEntry!.id)
            : undefined
        }
      />

      {runningCardio && (
        <CardioLiveRunner
          open
          onClose={() => setRunningCardio(null)}
          lang={language}
          key={runningCardio.id}
          entry={runningCardio}
          onActivityChange={onCardioActivityChange}
          workoutSessionId={active.sessionId ?? `workout:${active.startedAt}`}
          onComplete={(mins) => void handleCompleteCardioRun(mins)}
        />
      )}
    </div>
  );
};
