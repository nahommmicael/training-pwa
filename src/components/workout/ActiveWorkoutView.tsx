import { progressionCopy } from './progressionCopy';
import { loadContext, setupForVariant } from '../../engine/exerciseHistory';
import {
  getSwapRecommendations,
  sanitizeSlotAlternatives,
  searchSwapExercises,
  type SwapCandidate,
} from '../../engine/exerciseSwap';
import { nextWorkingWeight, liveIncrease, hasCustomWeightStep, equipmentBaseKg, referenceLoad } from '../../engine/progression';
import { PlateSheet, SetOptions } from './SetTools';
import { plateBase } from '../../engine/plates';
import { feedbackOf, isWorking, quickExerciseLoad, typeOfSet } from '../../engine/setDetails';
import { displayStepKg } from '../../engine/weightUnits';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Disc3,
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
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCardioBrief,
  formatCardioMetricsInline,
  getCardioMachineName,
  type ActiveCardioEntry,
} from '../../engine/cardio';
import type { CardioActivityState } from '../../engine/workoutLiveActivity';
import {
  applyInWorkoutAdjustment,
  calibratePersonalPace,
  estimateActiveRemainingDuration,
  formatDurationRange,
} from '../../engine/timeBudget';
import { ActiveTimeRemainingSheet } from './ActiveTimeRemainingSheet';
import { CardioLiveRunner, CardioPickerSheet, type CardioSavePayload } from './CardioSheet';
import { db, saveExerciseSetup } from '../../db/database';
import { mirrorTemplateToActivePlan } from '../../db/planSync';
import {
  deleteCustomExercise,
  inspectCustomExerciseUsage,
  type CustomExerciseUsage,
} from '../../db/planSync';
import { markLocalStateDirty } from '../../cloud/syncEngine';
import { unlockAudio, useScreenWakeLock } from '../../engine/hardware';
import { scrollAppToTop } from '../../engine/scroll';
import { hapticNotification, haptics, hapticSelection } from '../../engine/nativeBridge';
import {
  applyFollowSetAdjustment,
  calculateE1Rm,
  calculateWarmupSets,
  estimateSwapWeightKg,
  evaluateExerciseProgression,
  isStrategyEligible,
} from '../../engine/progression';
import { evaluateStrengthLevel } from '../../engine/standards';
import {
  buildActiveSetsForExercise,
  getHistoryForExercise,
  swapRemaining,
} from '../../engine/workoutActions';
import {
  inferExerciseEquipment,
  rankExercisesBySearch,
  MUSCLE_LABELS,
  type ActiveSet,
  type ActiveWorkout,
  type EquipmentCategory,
  type EquipmentSetup,
  type Exercise,
  type ExercisePreference,
  type MuscleGroup,
  type PlanProgressionDefaults,
  type TrainingPlan,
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
import { MotionDisclosure } from '../ui/MotionDisclosure';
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
  planProgressionDefaults?: PlanProgressionDefaults;
  sourceTemplateKey?: TrainingPlan['sourceTemplateKey'];
  excludedExerciseIds?: string[];
  excludedMovements?: string[];
  exercisePrefs?: ExercisePreference[];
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
  planProgressionDefaults,
  sourceTemplateKey,
  excludedExerciseIds,
  excludedMovements,
  exercisePrefs,
  userBodyweightKg,
  female,
  bodyForm,
  onMinimize,
  onRequestFinish,
  onDiscardWorkout,
  onCardioActivityChange,
}) => {
  const { m, language, massUnit, weightText: formatWeight } = useI18n();
  useScreenWakeLock(true);

  const [elapsedSec, setElapsedSec] = useState(
    Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000)),
  );
  const [showCues, setShowCues] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapSearchOpen, setSwapSearchOpen] = useState(false);
  const [swapSearchQuery, setSwapSearchQuery] = useState('');
  const [pendingPermanentSwapId, setPendingPermanentSwapId] = useState<string | null>(null);
  const [addExOpen, setAddExOpen] = useState(false);
  const [pendingDeleteCustom, setPendingDeleteCustom] = useState<{
    ex: Exercise;
    usage: CustomExerciseUsage;
  } | null>(null);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);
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
  const [reasonOpen, setReasonOpen] = useState(false);
  const [variantName, setVariantName] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [timeRemainingOpen, setTimeRemainingOpen] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [tool, setTool] = useState<{ id: string; kind: 'type' | 'plates' }>();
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
        (exState.sets.length > 0 || !!exState.checkedWarmups) && exState.sets.every((s) => s.completed);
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

  const elapsedMinuteBucket = Math.floor(elapsedSec / 60);
  const paceCalibration = useMemo(
    () =>
      calibratePersonalPace({
        logs,
        templates,
        exercisesMap,
        targetTemplateId: active.templateId,
        targetSessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
        profileId: active.profileId,
      }),
    [logs, templates, exercisesMap, active.templateId, active.sessionMode, active.lowSleepMode, active.profileId],
  );

  const remainingEstimate = useMemo(
    () => {
      void elapsedMinuteBucket;
      return estimateActiveRemainingDuration({
        active,
        exercisesMap,
        calibration: paceCalibration,
        nowMs: Date.now(),
      });
    },
    [active, exercisesMap, paceCalibration, elapsedMinuteBucket],
  );

  const currentIdx = Math.min(
    Math.max(0, active.currentExerciseIndex),
    Math.max(0, active.exercises.length - 1),
  );
  const currentItem = active.exercises[currentIdx];
  const toolSet = currentItem?.sets.find(s => s.id === tool?.id);
  const catalogExercise = exercisesMap.get(currentItem?.exerciseId ?? '');
  const currentExercise = useMemo(() => {
    if (!catalogExercise) return undefined;
    const setup = setupForVariant(catalogExercise.setup, currentItem?.variantId ?? 'default');
    return setup === catalogExercise.setup ? catalogExercise : { ...catalogExercise, setup };
  }, [catalogExercise, currentItem?.variantId]);

  const currentTemplate = templates.find((t) => t.id === active.templateId);
  const currentSlot = currentTemplate?.slots.find(
    (s) => s.slotId === (currentItem?.planSlotId ?? currentItem?.slotId),
  );

  const historyNewestFirst = useMemo(() => {
    if (!currentItem) return [];
    return getHistoryForExercise(currentItem.exerciseId, logs);
  }, [currentItem, logs]);

  const evaluated = useMemo(() => {
    if (!currentItem || !currentExercise) return null;
    return evaluateExerciseProgression({
      exercise: currentExercise,
      logs,
      slot: {
        slotId: currentItem.planSlotId ?? currentItem.slotId,
        targetSets: currentItem.targetSets,
        nominalTargetSets:
          currentItem.nominalTargetSets ?? currentSlot?.targetSets ?? currentItem.targetSets,
        minReps: currentItem.minReps,
        maxReps: currentItem.maxReps,
        progression: currentItem.progression ?? currentSlot?.progression,
      },
      planDefaults: planProgressionDefaults,
      profileId: active.profileId,
      planId: active.planId,
      templateId: active.templateId,
      variantId: currentItem.variantId ?? 'default',
      sessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
      comebackMode: active.comebackMode,
      deloadMode: active.deloadMode,
      userBodyweightKg,
      female,
      bodyForm,
      lang: language,
      displayUnit: massUnit,
    });
  }, [
    currentItem,
    currentSlot,
    currentExercise,
    logs,
    planProgressionDefaults,
    active.profileId,
    active.planId,
    active.templateId,
    active.sessionMode,
    active.lowSleepMode,
    active.comebackMode,
    active.deloadMode,
    userBodyweightKg,
    female,
    bodyForm,
    language,
    massUnit,
  ]);

  const history = evaluated?.history ?? null;
  const progression = evaluated?.progression ?? null;

  const workingWeightForWarmup = useMemo(() => {
    if (!currentItem) return 0;
    const firstSetW = currentItem.sets.find(isWorking)?.weightKg ?? 0;
    if (firstSetW > 0) return firstSetW;
    return progression?.suggestedWeightKg ?? 0;
  }, [currentItem, progression]);

  const warmups = useMemo(() => {
    if (!currentItem?.warmupEnabled || !currentExercise || currentExercise.isTimeBased) {
      return [];
    }
    const suggested = calculateWarmupSets(workingWeightForWarmup, currentExercise.stepKg, {
      weightUnit: currentExercise.weightUnit,
      minWarmupKg: currentExercise.minWarmupKg,
      customWeightStep: hasCustomWeightStep(currentExercise),
      displayUnit: massUnit,
      baseKg: equipmentBaseKg(currentExercise, massUnit, female),
      userBodyweightKg,
      female,
      bodyForm,
      primaryMuscle: currentExercise.primaryMuscle,
    });
    const checked = currentItem.checkedWarmups ?? {};
    const indexes = new Set([...suggested.keys(), ...Object.keys(checked).map(Number)]);
    return [...indexes].sort((a,b) => a-b).map(index => ({
      index, label: suggested[index]?.label ?? `Satz ${index + 1}`, ...(checked[index] ?? suggested[index]),
    }));
  }, [currentItem, currentExercise, workingWeightForWarmup, userBodyweightKg, female, bodyForm, massUnit]);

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

  if (!currentItem || !currentExercise || !history) return null;

  const baseKg = equipmentBaseKg(currentExercise, massUnit, female);
  const stepWeight = (kg: number, direction: 1 | -1) =>
    baseKg + nextWorkingWeight(Math.max(0, kg - baseKg), direction, currentExercise.weightUnit,
      currentExercise.stepKg, hasCustomWeightStep(currentExercise), massUnit);

  const updateActive = async (updater: (prev: ActiveWorkout) => ActiveWorkout) => {
    await db.transaction('rw', db.activeWorkout, async () => {
      const current = await db.activeWorkout.get(active.id);
      if (current?.startedAt !== active.startedAt) return;
      const next = updater(current);
      await db.activeWorkout.put(next);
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

  const clampSetValue = (field: 'weightKg' | 'reps', value: number) => {
    const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
    return field === 'reps' ? Math.min(999, Math.round(safe)) : Math.min(1500, Math.round(safe * 10000) / 10000);
  };
  const updateSet = async (
    setId: string,
    patch: Partial<ActiveSet>,
    options?: { startTimer?: boolean; autoPropagateWeight?: number },
  ) => {
    unlockAudio();
    const safePatch = { ...patch };
    if (patch.weightKg !== undefined || patch.reps !== undefined) safePatch.manuallyEdited = true;
    if (patch.weightKg !== undefined) safePatch.weightKg = clampSetValue('weightKg', patch.weightKg);
    if (patch.reps !== undefined) safePatch.reps = clampSetValue('reps', patch.reps);
    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const nextSets = exState.sets.map((s, sIdx) => {
          if (s.id === setId) {
            return { ...s, ...safePatch };
          }
          if (
            options?.autoPropagateWeight !== undefined &&
            sIdx > 0 && isWorking(s) && !s.manuallyEdited && s.setType !== 'drop' &&
            !s.completed &&
            s.weightKg === 0
          ) {
            return { ...s, weightKg: clampSetValue('weightKg', options.autoPropagateWeight) };
          }
          return s;
        });
        return { ...exState, sets: nextSets };
      });

      const nextTimer = options?.startTimer
        ? {
            instanceId: `${prev.sessionId ?? prev.startedAt}:${setId}:${Date.now()}`,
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
          manuallyEdited: true,
          [field]: clampSetValue(field, field === 'weightKg'
            ? stepWeight(set.weightKg, delta > 0 ? 1 : -1) : set[field] + delta),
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
      const setE1 = !isWorking(set) ? 0 : calculateE1Rm(set.weightKg, set.reps, {
        weightUnit: currentExercise.weightUnit,
        userBodyweightKg,
        bodyweightFactor: currentExercise.bodyweightFactor,
        isTimeBased: currentExercise.isTimeBased,
      });
      const isPr = !currentExercise.isTimeBased && prevBestE1Rm > 0 && setE1 > prevBestE1Rm;
      const setTier = !isWorking(set) || currentExercise.isTimeBased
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
          nextCompleted && isWorking(set) && setIndex === 0 && set.weightKg > 0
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

  const loadDelta = (kg: number, direction: 1 | -1) => {
    const sign = currentExercise.weightUnit === 'assisted' ? (direction === 1 ? -1 : 1) : direction;
    return stepWeight(kg, sign) - kg;
  };

  const canBump = (kg: number, next = kg + loadDelta(kg, 1)) => liveIncrease(kg, next,
    currentExercise.weightUnit, userBodyweightKg, currentExercise.bodyweightFactor);

  const markTooEasyAndBumpNext = async (completedSetId: string) => {
    haptics.progressionApplied('up');
    unlockAudio();

    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const weight = exState.sets.find(s => s.id === completedSetId)?.weightKg ?? 0;
        return {
          ...exState,
          sets: applyFollowSetAdjustment({
            sets: exState.sets,
            completedSetId,
            deltaKg: loadDelta(weight, 1),
            secondsStep: currentExercise.isTimeBased ? 5 : undefined,
            allowIncrease: canBump,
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


    await updateActive((prev) => {
      const nextExercises = prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        const nextSets = alsoDropNextWeight
          ? applyFollowSetAdjustment({
              sets: exState.sets,
              completedSetId,
              deltaKg: loadDelta(exState.sets.find(s => s.id === completedSetId)?.weightKg ?? 0, -1),
              rir: 'limit',
            })
          : exState.sets.map((s) =>
              s.id === completedSetId ? { ...s, feedback: 'limit' as const } : s,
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


    await updateActive((prev) => ({
      ...prev,
      exercises: prev.exercises.map((exState, idx) => {
        if (idx !== currentIdx) return exState;
        return {
          ...exState,
          sets: applyFollowSetAdjustment({
            sets: exState.sets,
            completedSetId,
            deltaKg: loadDelta(exState.sets.find(s => s.id === completedSetId)?.weightKg ?? 0, -1),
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
      feedback: 'optimal', rir: null, setType: 'normal',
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
    if (!newEx || !currentItem.sets.some(s => !s.completed)) return;
    const swapProgression = currentItem.progression
      ? {
          ...(currentItem.progression.strategy ? { strategy: currentItem.progression.strategy } : {}),
          ...(currentItem.progression.targetRir !== undefined
            ? { targetRir: currentItem.progression.targetRir }
            : {}),
          ...(currentItem.progression.targetPercent1Rm !== undefined
            ? { targetPercent1Rm: currentItem.progression.targetPercent1Rm }
            : {}),
        }
      : undefined;
    const swapEval = evaluateExerciseProgression({
      exercise: newEx,
      logs,
      slot: {
        slotId: currentItem.planSlotId ?? currentItem.slotId,
        targetSets: currentItem.sets.length,
        nominalTargetSets: currentItem.nominalTargetSets ?? currentItem.targetSets,
        minReps: currentItem.minReps,
        maxReps: currentItem.maxReps,
        progression: swapProgression,
      },
      planDefaults: planProgressionDefaults,
      profileId: active.profileId,
      planId: active.planId,
      templateId: active.templateId,
      sessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
      comebackMode: active.comebackMode,
      deloadMode: active.deloadMode,
      userBodyweightKg,
      female,
      bodyForm,
      lang: language,
      displayUnit: massUnit,
    });
    const startWeightOverrideKg =
      swapEval.history.entries.length === 0
        ? estimateSwapWeightKg({
            fromExercise: currentExercise,
            toExercise: newEx, female, bodyForm, displayUnit: massUnit,
            currentWeightKg:
              currentItem.sets.find(isWorking)?.weightKg ?? progression?.suggestedWeightKg ?? 0,
            userBodyweightKg,
          })
        : undefined;
    const newSets = buildActiveSetsForExercise({
      exercise: newEx,
      targetSets: currentItem.sets.length,
      minReps: currentItem.minReps,
      maxReps: currentItem.maxReps,
      nominalTargetSets: currentItem.nominalTargetSets ?? currentItem.targetSets,
      historyNewestFirst: swapEval.history.entries,
      referenceOnly: swapEval.history.source === 'legacy',
      progression: swapEval.config,
      progressionResult: swapEval.progression,
      sessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
      userBodyweightKg,
      female,
      bodyForm,
      comebackMode: active.comebackMode,
      deloadMode: active.deloadMode,
      displayUnit: massUnit,
      startWeightOverrideKg,
    });

    let swapped = false;
    await updateActive(prev => {
      const current = prev.exercises[currentIdx];
      if (current?.slotId !== currentItem.slotId || current.exerciseId !== currentItem.exerciseId) return prev;
      const next = swapRemaining(prev, currentIdx, newExerciseId, newSets, startWeightOverrideKg, newEx);
      swapped = next !== prev;
      return next;
    });
    if (!swapped) return;
    haptics.stoneClick();
    scrollAppToTop('auto');

    if (makePermanent && currentTemplate && currentSlot) {
      const updatedAlts = sanitizeSlotAlternatives(
        newExerciseId,
        [currentSlot.primaryExerciseId, ...currentSlot.alternativeExerciseIds],
        exercisesMap,
      );
      const updatedSlots = currentTemplate.slots.map((s) =>
        s.slotId === currentSlot.slotId
          ? (() => {
              // Never carry over an exercise-specific 1RM or incompatible strategy when permanently swapping exercises.
              let nextProgression = s.progression;
              if (nextProgression) {
                const { reference1RmKg: _drop, ...rest } = nextProgression;
                if (rest.strategy && !isStrategyEligible(rest.strategy, newEx)) {
                  delete rest.strategy;
                  delete rest.targetPercent1Rm;
                }
                nextProgression = Object.keys(rest).length > 0 ? rest : undefined;
              }
              return {
                ...s,
                primaryExerciseId: newExerciseId,
                alternativeExerciseIds: updatedAlts,
                progression: nextProgression,
              };
            })()
          : s,
      );

      const updatedTemplate = {
        ...currentTemplate,
        slots: updatedSlots,
      };
      await db.templates.put(updatedTemplate);
      // Den dauerhaften Tausch zusätzlich im aktiven Plan (inkl. Revision & Block-Snapshot) spiegeln.
      await mirrorTemplateToActivePlan(updatedTemplate);
    }

    setJustCompletedSetId(null);
    setPendingPermanentSwapId(null);
    setSwapSearchQuery('');
    setSwapSearchOpen(false);
    setSwapOpen(false);
  };

  const en = language === 'en';
  const variantId = currentItem.variantId ?? 'default';
  const variants = currentExercise.setup.variants ?? [];
  const duplicateName = ['Standard', ...variants.map(v => v.name)]
    .some(name => name.toLowerCase() === variantName.trim().toLowerCase());
  const activeVariant = variants.find(v => v.id === variantId);
  const canChangeVariant = !currentItem.sets.some(s => s.completed && isWorking(s));
  const draftPlateLoaded = setupDraft.plateLoaded ?? (plateBase({ ...currentExercise, setup: setupDraft }, massUnit) !== undefined);
  const openSetup = () => {
    setVariantName('');
    setSetupDraft({ ...currentExercise.setup, variantId });
    setSetupOpen(true);
  };

  const saveSetup = async () => {
    const name = variantName.trim();
    if (setupDraft.variantId === 'new' && (!name || duplicateName)) return;
    const created = name ? { id: 'device_' + Date.now().toString(36), name } : undefined;
    const selected = created?.id ?? setupDraft.variantId ?? variantId;
    const setup: EquipmentSetup = {
      ...setupDraft,
      variantId: selected,
      variants: created ? [...variants, created] : setupDraft.variants,
      seat: setupDraft.seat?.trim().slice(0, 40) || undefined,
      pad: setupDraft.pad?.trim().slice(0, 40) || undefined,
      cable: setupDraft.cable?.trim().slice(0, 40) || undefined,
      handle: setupDraft.handle?.trim().slice(0, 40) || undefined,
      notes: setupDraft.notes?.trim().slice(0, 80) || undefined,
    };
    await db.transaction('rw', [db.activeWorkout, db.exercises, db.settings, db.profiles, db.exercisePrefs], async () => {
      const session = await db.activeWorkout.get('current');
      const item = session?.exercises[currentIdx];
      if (!session || session.startedAt !== active.startedAt || item?.slotId !== currentItem.slotId ||
          item.exerciseId !== currentExercise.id) return;
      if (selected !== variantId) {
        if (item.sets.some(s => s.completed && isWorking(s))) return;
        const exercise = { ...currentExercise, setup };
        const variantEval = evaluateExerciseProgression({
          exercise,
          logs,
          slot: {
            slotId: item.planSlotId ?? item.slotId,
            targetSets: item.sets.length,
            nominalTargetSets: item.nominalTargetSets ?? item.targetSets,
            minReps: item.minReps,
            maxReps: item.maxReps,
            progression: item.progression ?? currentSlot?.progression,
          },
          planDefaults: planProgressionDefaults,
          profileId: session.profileId,
          planId: session.planId,
          templateId: session.templateId,
          variantId: selected,
          sessionMode: session.sessionMode ?? (session.lowSleepMode ? 'low_sleep' : 'normal'),
          comebackMode: session.comebackMode,
          deloadMode: session.deloadMode,
          userBodyweightKg,
          female,
          bodyForm,
          lang: language,
          displayUnit: massUnit,
        });
        const fresh = buildActiveSetsForExercise({
          exercise, targetSets: item.sets.length, nominalTargetSets: item.nominalTargetSets ?? item.targetSets,
          minReps: item.minReps, maxReps: item.maxReps, historyNewestFirst: variantEval.history.entries,
          referenceOnly: variantEval.history.source === 'legacy',
          progression: variantEval.config, progressionResult: variantEval.progression,
          sessionMode: session.sessionMode ?? (session.lowSleepMode ? 'low_sleep' : 'normal'),
          userBodyweightKg, female, bodyForm,
          comebackMode: session.comebackMode, deloadMode: session.deloadMode, displayUnit: massUnit,
        });
        session.exercises[currentIdx] = {
          ...item, ...loadContext(exercise), swapEstimateKg: undefined,
          sets: item.sets.map((set, index) => set.completed || set.manuallyEdited || !isWorking(set) || set.setType === 'drop'
            ? set : { ...set, weightKg: fresh[index].weightKg, reps: fresh[index].reps }),
        };
        await db.activeWorkout.put(session);
      }
      await saveExerciseSetup(currentExercise.id, setup);
    });
    haptics.stoneClick();
    setSetupOpen(false);
  };

  const totalCompletedSetsInWorkout = active.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed && isWorking(s) && s.reps > 0).length,
    0,
  );
  const hasWarmups = active.exercises.some(item => Object.keys(item.checkedWarmups ?? {}).length > 0 ||
    item.sets.some(set => !isWorking(set) && set.completed && set.reps > 0));
  const totalPlannedSetsInWorkout = active.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter(isWorking).length,
    0,
  );
  const workoutProgressRatio =
    totalPlannedSetsInWorkout > 0
      ? Math.min(1, totalCompletedSetsInWorkout / totalPlannedSetsInWorkout)
      : 0;
  const allWorkoutSetsDone =
    totalPlannedSetsInWorkout > 0 &&
    active.exercises.every(
      (ex) => (ex.sets.length > 0 || !!ex.checkedWarmups) && ex.sets.every((s) => s.completed),
    );
  const allCurrentSetsDone =
    currentItem.sets.length > 0 && currentItem.sets.every((s) => s.completed);

  // Smart "Gerät besetzt" return-jump: if an earlier exercise was skipped, jump back to it first!
  const skippedEarlierIdx = active.exercises.findIndex(
    (ex, idx) =>
      idx < currentIdx &&
      ((!ex.sets.length && !ex.checkedWarmups) || ex.sets.some((s) => !s.completed)),
  );
  const nextLaterUnfinishedIdx = active.exercises.findIndex(
    (ex, idx) =>
      idx > currentIdx &&
      ((!ex.sets.length && !ex.checkedWarmups) || ex.sets.some((s) => !s.completed)),
  );
  const smartNextExerciseIdx =
    skippedEarlierIdx >= 0
      ? skippedEarlierIdx
      : nextLaterUnfinishedIdx >= 0
        ? nextLaterUnfinishedIdx
        : null;
  const isReturningToSkipped = skippedEarlierIdx >= 0;

  const nextOpenSetIdx = currentItem.sets.findIndex((s) => !s.completed);
  const nextWork = currentItem.sets.find(set => !set.completed && isWorking(set));
  const adjusted = progression && nextWork && (nextWork.manuallyEdited ||
    Math.abs(nextWork.weightKg - (currentItem.swapEstimateKg ?? progression.suggestedWeightKg)) > 0.0001 ||
    nextWork.reps !== progression.suggestedReps);
  const reference = history?.entries[0];
  const copy = progression && history && progressionCopy(history.source, reference, progression, en, massUnit);
  const lastSessionSets = !history || history.source === 'legacy' ? [] : history.entries[0]?.sets ?? [];

  const isSupersetPrev =
    currentIdx > 0 && active.exercises[currentIdx - 1]?.supersetWithNext;
  const supersetPartnerIndex = currentItem.supersetWithNext
    ? currentIdx + 1
    : isSupersetPrev
      ? currentIdx - 1
      : null;

  const openWorkoutExerciseIds = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i < active.exercises.length; i++) {
      if (i === currentIdx) continue;
      const exItem = active.exercises[i];
      if (!exItem.sets.length || exItem.sets.some((s) => !s.completed)) {
        ids.add(exItem.exerciseId);
      }
    }
    return ids;
  }, [active.exercises, currentIdx]);

  const swapRecommendations = useMemo(
    () =>
      getSwapRecommendations({
        currentExercise,
        slotPrimaryExerciseId: currentSlot?.primaryExerciseId,
        slotAlternativeIds: currentSlot?.alternativeExerciseIds,
        allExercises,
        exercisesMap,
        templates,
        logs,
        exclusions: {
          excludedExerciseIds,
          excludedMovements,
          exercisePrefs,
        },
        sourceTemplateKey,
        openWorkoutExerciseIds,
        lang: language,
        limit: 5,
      }),
    [
      currentExercise,
      currentSlot,
      allExercises,
      exercisesMap,
      templates,
      logs,
      excludedExerciseIds,
      excludedMovements,
      exercisePrefs,
      sourceTemplateKey,
      openWorkoutExerciseIds,
      language,
    ],
  );

  const swapSearchResults = useMemo(() => {
    if (!swapOpen) return [] as SwapCandidate[];
    const showSearch = swapSearchOpen || swapRecommendations.recommended.length === 0;
    if (!showSearch) return [] as SwapCandidate[];
    const recommendedIds = new Set(swapRecommendations.recommended.map((c) => c.exercise.id));
    return searchSwapExercises({
      query: swapSearchQuery,
      currentExercise,
      allExercises,
      exercisesMap,
      templates,
      logs,
      exclusions: {
        excludedExerciseIds,
        excludedMovements,
        exercisePrefs,
      },
      sourceTemplateKey,
      openWorkoutExerciseIds,
      lang: language,
      limit: 12,
    }).filter((c) => swapSearchQuery.trim().length > 0 || !recommendedIds.has(c.exercise.id));
  }, [
    swapOpen,
    swapSearchOpen,
    swapSearchQuery,
    swapRecommendations.recommended,
    currentExercise,
    allExercises,
    exercisesMap,
    templates,
    logs,
    excludedExerciseIds,
    excludedMovements,
    exercisePrefs,
    sourceTemplateKey,
    openWorkoutExerciseIds,
    language,
  ]);

  const busyDeferTargetIdx =
    nextLaterUnfinishedIdx >= 0
      ? nextLaterUnfinishedIdx
      : skippedEarlierIdx >= 0
        ? skippedEarlierIdx
        : null;

  const closeSwapSheet = () => {
    setSwapOpen(false);
    setPendingPermanentSwapId(null);
    setSwapSearchQuery('');
    setSwapSearchOpen(false);
  };

  const setupEntries = [
    activeVariant?.name,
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
      ? m.workout.kgPerHand.replace('kg', massUnit)
      : currentExercise.weightUnit === 'assisted'
        ? m.workout.kgAssist.replace('kg', massUnit)
        : currentExercise.weightUnit === 'bodyweight_plus'
          ? m.workout.kgAdded.replace('kg', massUnit)
          : massUnit;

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
    const newSlotId = `adhoc_${ex.id}_${Date.now()}`;
    const minReps = ex.isTimeBased ? 45 : 8;
    const maxReps = ex.isTimeBased ? 60 : 12;
    const adhocEval = evaluateExerciseProgression({
      exercise: ex,
      logs,
      slot: { slotId: newSlotId, targetSets: 3, minReps, maxReps },
      planDefaults: planProgressionDefaults,
      profileId: active.profileId,
      planId: active.planId,
      templateId: active.templateId,
      sessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
      comebackMode: active.comebackMode,
      deloadMode: active.deloadMode,
      userBodyweightKg,
      female,
      bodyForm,
      lang: language,
      displayUnit: massUnit,
    });
    const sets = buildActiveSetsForExercise({
      exercise: ex,
      targetSets: 3,
      minReps,
      maxReps,
      historyNewestFirst: adhocEval.history.entries,
      referenceOnly: adhocEval.history.source === 'legacy',
      progression: adhocEval.config,
      progressionResult: adhocEval.progression,
      sessionMode: active.sessionMode ?? (active.lowSleepMode ? 'low_sleep' : 'normal'),
      userBodyweightKg,
      female,
      bodyForm,
      comebackMode: active.comebackMode,
      deloadMode: active.deloadMode,
      displayUnit: massUnit,
    });
    await updateActive((prev) => ({
      ...prev,
      currentExerciseIndex: prev.exercises.length,
      exercises: [
        ...prev.exercises,
        {
          ...loadContext(ex),
          progression: adhocEval.config,
          slotId: newSlotId,
          exerciseId: ex.id,
          targetSets: 3,
          minReps,
          maxReps,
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
    const cleanName = quickCreateName.trim().slice(0, 72);
    if (!cleanName) return;
    const customEx: Exercise = {
      id: `custom_${Date.now()}`,
      name: cleanName,
      primaryMuscle: quickCreateMuscle,
      secondaryMuscles: [],
      ...quickExerciseLoad(equipFilter, quickCreateBodyweight),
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.08] border border-white/[0.11] text-ink-secondary active:bg-white/[0.15] active:scale-95 transition-all"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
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
                {active.timeBudget && (
                  <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-white/80 tabular-nums">
                    {active.timeBudget.targetMinutes} {m.common.minShort}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <p className="text-[20px] font-bold tracking-tight text-white tabular-nums">
                  {formatDuration(elapsedSec)}
                </p>
                {remainingEstimate.remainingMinutes > 0 && (
                  <button
                    type="button"
                    onClick={() => setTimeRemainingOpen(true)}
                    aria-label={
                      language === 'en'
                        ? 'View estimated remaining time and optional adjustments'
                        : 'Geschätzte Restdauer und optionale Anpassungen anzeigen'
                    }
                    className={`min-h-[44px] -my-2 inline-flex items-center gap-1 text-[12.5px] font-medium tabular-nums active:opacity-75 transition-opacity ${
                      remainingEstimate.overBudgetMinutes >= 4
                        ? 'text-status-warn'
                        : 'text-ink-secondary'
                    }`}
                  >
                    <span>
                      · {language === 'en' ? 'left' : 'noch'}{' '}
                      {formatDurationRange(
                        remainingEstimate.remainingMin,
                        remainingEstimate.remainingMax,
                        language,
                      )}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFinishConfirmOpen(true)}
            className={`min-h-11 rounded-full px-4 py-2 text-[14px] font-semibold active:scale-95 transition-all ${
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
            (exState.sets.length > 0 || !!exState.checkedWarmups) && exState.sets.every((s) => s.completed);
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
                className={`relative h-11 min-w-[44px] px-3 rounded-full text-[13px] font-semibold tabular-nums flex items-center justify-center gap-1 shrink-0 transition-colors ${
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
          className="h-11 px-3 rounded-full bg-white/[0.06] border border-white/[0.09] text-[12px] font-semibold text-ink-secondary flex items-center gap-1 shrink-0 active:bg-white/[0.14]"
        >
          <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
          <span>{language === 'en' ? 'Add' : 'Übung'}</span>
        </button>
        <button
          type="button"
          onClick={() => setCardioSheetState({ open: true })}
          aria-label={language === 'en' ? 'Add cardio finisher' : 'Cardio-Finisher hinzufügen'}
          className="h-11 px-3 rounded-full bg-white/[0.06] border border-white/[0.09] text-[12px] font-semibold text-ink-secondary flex items-center gap-1 shrink-0 active:bg-white/[0.14]"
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
                  {m.workout.kgPerHand.replace('kg', massUnit)}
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
                onClick={openSetup}
                aria-label={m.workout.setupAria}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-ink-secondary active:bg-white/[0.14] transition-colors"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCues((v) => !v)}
              aria-label={m.workout.cuesAria}
              className={`flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                showCues
                  ? 'bg-[var(--app-action,#7eb2e8)] border-transparent text-[#0b0c0f]'
                  : 'bg-white/[0.07] border-white/[0.09] text-ink-secondary active:bg-white/[0.14]'
              }`}
            >
              <Info className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={allCurrentSetsDone || !currentItem.sets.length}
              style={{ opacity: allCurrentSetsDone || !currentItem.sets.length ? 0.4 : 1 }}
              onClick={() => setSwapOpen(true)}
              className="h-11 px-3 rounded-full bg-white/[0.07] border border-white/[0.09] text-[12px] font-medium text-white flex items-center gap-1 active:bg-white/[0.14]"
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
            onClick={openSetup}
            className="w-full min-h-11 rounded-2xl bg-white/[0.04] border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2 text-left active:bg-white/[0.08]"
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
                {adjusted && nextWork
                  ? [en ? 'Next set' : 'Nächster Satz',
                    nextWork.weightKg || !currentExercise.isTimeBased ? formatWeight(nextWork.weightKg) + ' ' + unitLabel : '',
                    nextWork.reps + ' ' + repUnitShort].filter(Boolean).join(' · ')
                  : currentItem.swapEstimateKg && progression.status === 'first_time'
                  ? `${language === 'en' ? 'Estimated start' : 'Geschätzter Start'} · ${formatWeight(currentItem.swapEstimateKg)} ${unitLabel}`
                  : progression.headline}
              </p>
              {!adjusted && progression.badgeText && progression.status !== 'first_time' && (
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    progression.status === 'increase_weight'
                      ? 'bg-accent-green/15 text-accent-green'
                      : 'bg-status-warn/15 text-status-warn'
                  }`}
                >
                  {progression.status === 'increase_weight' && progression.strategy !== 'percent_1rm' ? '↑ ' : ''}
                  {progression.status === 'decrease_weight' && !progression.badgeText.startsWith('-') && !progression.badgeText.startsWith('+') && progression.strategy !== 'percent_1rm' ? '↓ ' : ''}
                  {progression.badgeText}
                </span>
              )}
            </div>
            {copy && (
              <button type="button" onClick={() => setReasonOpen(true)}
                className="min-h-11 w-full flex items-center justify-between gap-2 text-left text-[13px] text-ink-secondary active:text-white">
                <span>{adjusted
                  ? nextWork?.manuallyEdited ? (en ? 'Manually adjusted' : 'Manuell angepasst') : (en ? 'Adjusted during training' : 'Im Training angepasst')
                  : [copy.origin, copy.inlineCue, progression.status !== 'first_time' && copy.reason].filter(Boolean).join(' · ')}</span>
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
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
      {warmups.length > 0 && !currentItem.warmupDismissed && (() => {
        const checkedWarmupCount = warmups.filter((w) => !!currentItem.checkedWarmups?.[w.index]).length;
        return (
        <section className="apple-surface rounded-[22px] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[13px] font-semibold text-ink-secondary">
                {m.workout.warmupTitle}
              </span>
              {checkedWarmupCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-green/12 px-2 py-0.5 text-[10.5px] font-medium text-accent-green tabular-nums">
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {checkedWarmupCount}/{warmups.length}{' '}
                  {language === 'en' ? 'logged' : 'gespeichert'}
                </span>
              )}
            </div>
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
              className="text-[12px] font-medium text-ink-secondary shrink-0"
            >
              {m.common.hide}
            </button>
          </div>
          <div
            className={`mt-2 grid gap-2 ${
              warmups.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {warmups.map((w) => {
              const checked = !!currentItem.checkedWarmups?.[w.index];
              const wuUnit =
                currentExercise.weightUnit === 'per_hand'
                  ? language === 'en'
                    ? `${massUnit}/hand`
                    : `${massUnit}/Hand`
                  : massUnit;
              const wuLabel =
                language === 'en' && w.label.startsWith('Satz ')
                  ? `Set ${w.label.slice(5)}`
                  : w.label;
              return (
                <button
                  key={w.index}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => {
                    haptics.detent();
                    void updateActive(prev => ({ ...prev, exercises: prev.exercises.map((item, i) => {
                      if (i !== currentIdx) return item;
                      const checkedWarmups = { ...item.checkedWarmups };
                      if (checkedWarmups[w.index]) delete checkedWarmups[w.index];
                      else checkedWarmups[w.index] = { weightKg: w.weightKg, reps: w.reps, setType: 'warmup' };
                      return { ...item, checkedWarmups };
                    }) }));
                  }}
                  className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-left transition-colors ${
                    checked
                      ? 'bg-[#122618]/90 border-accent-green/25 text-accent-green'
                      : 'bg-white/[0.04] border-white/[0.07] text-white'
                  }`}
                >
                  <span className="text-[13px] font-medium tabular-nums truncate">
                    {formatWeight(w.weightKg)} {wuUnit} × {w.reps}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] opacity-80 shrink-0">
                    {checked && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                    {wuLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        );
      })()}

      {/* Working Sets (Active Set Focus + Ghost-Pacer + Tactile Bump + Ripple) */}
      <section className="space-y-2.5">
        {currentItem.sets.map((set, idx) => {
          const isActiveFocus = idx === nextOpenSetIdx;
          const isAssisted = currentExercise.weightUnit === 'assisted';
          const hasFollowingOpenSet = currentItem.sets
            .slice(idx + 1)
            .some(s => !s.completed && isWorking(s) && !s.manuallyEdited && s.setType !== 'drop');
          const showLiveFeedbackBar =
            set.completed &&
            justCompletedSetId === set.id &&
            isWorking(set) && feedbackOf(set) === 'optimal';
          const lowerLoad = set.weightKg + loadDelta(set.weightKg, -1);
          const missedMinReps =
            isWorking(set) && !currentExercise.isTimeBased && set.completed &&
            justCompletedSetId === set.id &&
            set.reps > 0 &&
            set.reps < currentItem.minReps &&
            hasFollowingOpenSet &&
            (isAssisted || (lowerLoad < set.weightKg && lowerLoad >= 0));
          const reducedNextWeight = Math.max(0, Math.round(lowerLoad * 100) / 100);

          const prevSet = isWorking(set) ? lastSessionSets[currentItem.sets.slice(0, idx).filter(isWorking).length] : undefined;

          // Ghost-Pacer delta on completed set
          let ghostDeltaBadge: string | null = null;
          if (set.completed && prevSet) {
            const loadDiff = isAssisted
              ? Math.round((prevSet.weightKg - set.weightKg) * 100) / 100
              : Math.round((set.weightKg - prevSet.weightKg) * 100) / 100;
            const repDiff = set.reps - prevSet.reps;
            if (loadDiff > 0) {
              ghostDeltaBadge = isAssisted
                ? `-${formatWeight(loadDiff)} ${m.workout.kgAssist.replace('kg', massUnit)}`
                : `+${formatWeight(loadDiff)} ${massUnit}`;
            } else if (loadDiff === 0 && repDiff > 0) {
              ghostDeltaBadge = `+${repDiff} ${repUnitShort}`;
            }
          }

          const setE1 = set.completed && isWorking(set)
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
            set.completed && isWorking(set) && !currentExercise.isTimeBased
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
                    {(() => {
                      const setKind = typeOfSet(set);
                      const workingNumber = currentItem.sets
                        .slice(0, idx)
                        .filter(isWorking).length + 1;
                      const badgeLabel = {
                        normal: String(workingNumber),
                        warmup: 'W',
                        drop: 'D',
                        failure: 'F',
                      }[setKind];
                      const badgeTone =
                        setKind === 'warmup'
                          ? 'bg-status-warn/10 border-status-warn/30 text-status-warn'
                          : setKind === 'failure'
                            ? 'bg-accent-red/12 border-accent-red/30 text-accent-red'
                            : setKind === 'drop'
                              ? 'bg-white/[0.09] border-white/[0.18] text-white'
                              : isActiveFocus
                                ? 'bg-[rgba(var(--app-action-rgb,126,178,232),0.10)] border-[rgba(var(--app-action-rgb,126,178,232),0.36)] text-[var(--app-action,#7eb2e8)]'
                                : 'bg-white/[0.06] border-white/[0.12] text-white/90';
                      return (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`${m.workout.setLabel} ${workingNumber} · ${language === 'en' ? 'Set type and RIR' : 'Satztyp und RIR'}`}
                          onClick={() => setTool({ kind: 'type', id: set.id })}
                          className={`inline-flex min-h-11 min-w-11 -my-1 items-center justify-center gap-1 rounded-xl border px-2.5 text-[13px] font-semibold tabular-nums transition-colors active:bg-white/15 ${badgeTone}`}
                        >
                          <span>{badgeLabel}</span>
                          {typeof set.rir === 'number' && (
                            <span className="text-[11px] font-medium text-white/75">
                              · RIR {set.rir}
                            </span>
                          )}
                          <ChevronDown
                            className="h-3 w-3 shrink-0 opacity-60"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })()}
                    {plateBase(currentExercise, massUnit) !== undefined && !set.completed && (
                      <button type="button" className="h-11 w-11 -my-1 grid place-items-center text-white/65 active:text-white"
                        aria-label={language === 'en' ? 'Plate calculator' : 'Scheibenrechner'}
                        onClick={() => setTool({ kind: 'plates', id: set.id })}><Disc3 size={18}/></button>
                    )}

                    {isActiveFocus && isWorking(set) && !adjusted && !currentExercise.isTimeBased && progression && progression.status !== 'first_time' && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                          progression.status === 'increase_weight'
                            ? 'bg-accent-green/15 text-accent-green'
                            : progression.isPlateau || progression.status === 'consolidate' || progression.status === 'decrease_weight'
                              ? 'bg-status-warn/15 text-status-warn'
                              : 'bg-white/[0.08] text-white/75'
                        }`}
                      >
                        {progression.status === 'increase_weight'
                          ? language === 'en'
                            ? `↑ ${progression.badgeText ?? 'Increase'} · Target hit`
                            : `↑ ${progression.badgeText ?? 'Steigern'} · Ziel erreicht`
                          : progression.status === 'decrease_weight'
                            ? language === 'en'
                              ? '↓ Ease load'
                              : '↓ Last senken'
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
                        · ≈ {formatWeight(Math.max(5, Math.round(userBodyweightKg - set.weightKg)))} {massUnit}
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
                      onClick={() => stepSet(set.id, 'weightKg', -displayStepKg(currentExercise.stepKg, massUnit))}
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
                      onClick={() => stepSet(set.id, 'weightKg', displayStepKg(currentExercise.stepKg, massUnit))}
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
                    {isAssisted ? m.workout.kgAssist.replace('kg', massUnit) : massUnit}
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
                      {!hasFollowingOpenSet ? (language === 'en' ? 'Save feedback' : 'Feedback speichern')
                        : currentExercise.isTimeBased ? '+5 s'
                        : !canBump(set.weightKg) ? (language === 'en' ? '+1 rep' : '+1 Wdh.')
                        : (isAssisted ? '−' : '+') + formatWeight(Math.abs(loadDelta(set.weightKg, 1))) + ' ' + massUnit}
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
                        className="h-11 w-11 rounded-full bg-white/[0.09] text-white flex items-center justify-center active:bg-white/[0.18]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={ce.completed ? (language === 'en' ? 'Undo cardio' : 'Cardio öffnen') : (language === 'en' ? 'Mark cardio done' : 'Cardio abhaken')}
                      onClick={() => void toggleCardioCompleted(ce.id)}
                      className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors ${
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

      {toolSet && tool?.kind === 'type' && <SetOptions set={toolSet} onClose={() => setTool(undefined)}
        save={(setType, rir) => updateSet(toolSet.id, { setType, rir, isWarmup: setType === 'warmup',
          feedback: toolSet.feedback ?? (typeof toolSet.rir === 'string' ? toolSet.rir : 'optimal') })} />}
      {toolSet && tool?.kind === 'plates' && <PlateSheet female={bodyForm ? bodyForm === 'female' : female} exercise={currentExercise} set={toolSet}
        onClose={() => setTool(undefined)} apply={async (base, weightKg) => {
          await saveExerciseSetup(currentExercise.id, { ...currentExercise.setup, plateBase: { ...currentExercise.setup.plateBase, [massUnit]: base } });
          await updateSet(toolSet.id, { weightKg });
        }} />}

      {/* Equipment Busy Swap Sheet */}
      <ModalSheet
        open={swapOpen}
        onClose={closeSwapSheet}
        title={m.workout.swapTitle}
        subtitle={localizeExerciseName(currentExercise.id, currentExercise.name, language)}
      >
        {(() => {
          const currentWorkingWeight =
            currentItem.sets.find(isWorking)?.weightKg ?? progression?.suggestedWeightKg ?? 0;
          const canMakePermanent = Boolean(currentTemplate && currentSlot);
          const deferTarget =
            busyDeferTargetIdx !== null ? active.exercises[busyDeferTargetIdx] : null;
          const deferTargetEx = deferTarget ? exercisesMap.get(deferTarget.exerciseId) : null;
          const completedCount = currentItem.sets.filter((s) => s.completed).length;

          const renderCandidateRow = (candidate: SwapCandidate) => {
            const alt = candidate.exercise;
            const hist = evaluateExerciseProgression({
              exercise: alt,
              logs,
              slot: {
                slotId: currentItem.planSlotId ?? currentItem.slotId,
                targetSets: currentItem.targetSets,
                minReps: currentItem.minReps,
                maxReps: currentItem.maxReps,
              },
              profileId: active.profileId,
              planId: active.planId,
              templateId: active.templateId,
            }).history.entries[0];
            const lastWeight = hist ? referenceLoad(hist.sets) : null;
            const altUnitSuffix =
              alt.weightUnit === 'per_hand'
                ? ` ${m.workout.kgPerHand.replace('kg', massUnit)}`
                : alt.weightUnit === 'assisted'
                  ? ` ${m.workout.kgAssist.replace('kg', massUnit)}`
                  : alt.weightUnit === 'bodyweight_plus'
                    ? ` ${m.workout.kgAdded.replace('kg', massUnit)}`
                    : ` ${massUnit}`;
            const convertedWeight =
              lastWeight === null
                ? estimateSwapWeightKg({
                    fromExercise: currentExercise,
                    toExercise: alt,
                    displayUnit: massUnit,
                    currentWeightKg: currentWorkingWeight,
                    userBodyweightKg,
                    female,
                    bodyForm,
                  })
                : 0;
            const loadLine = alt.isTimeBased
              ? en
                ? 'Time-based'
                : 'Zeitbasiert'
              : lastWeight !== null
                ? `${en ? 'Your last load' : 'Eigene Historie'}: ${formatWeight(lastWeight)}${altUnitSuffix}`
                : convertedWeight > 0
                  ? `${en ? 'Estimated (conservative)' : 'Geschätzt (konservativ)'}: ~${formatWeight(convertedWeight)}${altUnitSuffix}`
                  : en
                    ? 'No history yet · set load manually'
                    : 'Noch kein Verlauf · Last selbst wählen';

            const contextParts: string[] = [];
            if (candidate.origin === 'saved') {
              contextParts.push(en ? 'Saved' : 'Gespeichert');
            }
            if (candidate.differences.length > 0) {
              contextParts.push(...candidate.differences);
            }
            if (candidate.equipmentConfidence === 'unknown' && candidate.origin !== 'saved') {
              contextParts.push(en ? 'Check availability' : 'Verfügbarkeit prüfen');
            }
            if (candidate.alreadyPlannedOpen) {
              contextParts.push(en ? 'Later in workout' : 'Später im Plan');
            }

            const isConfirmingPermanent = pendingPermanentSwapId === alt.id;

            return (
              <div
                key={alt.id}
                className="rounded-2xl bg-white/[0.055] border border-white/[0.06] overflow-hidden"
              >
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => void swapExercise(alt.id, false)}
                    className="flex-1 min-h-[56px] px-3.5 py-3 text-left active:bg-white/[0.08] transition-colors"
                  >
                    <p className="text-[15px] font-semibold text-white leading-snug">
                      {localizeExerciseName(alt.id, alt.name, language)}
                    </p>
                    <p className="text-[12px] text-ink-secondary tabular-nums mt-0.5">
                      {loadLine}
                    </p>
                    {contextParts.length > 0 && (
                      <p className="text-[11.5px] text-ink-tertiary mt-0.5 leading-snug">
                        {contextParts.join(' · ')}
                      </p>
                    )}
                  </button>
                  {canMakePermanent && (
                    <button
                      type="button"
                      aria-expanded={isConfirmingPermanent}
                      onClick={() => {
                        haptics.detent();
                        setPendingPermanentSwapId((prev) => (prev === alt.id ? null : alt.id));
                      }}
                      className={`min-w-[68px] min-h-11 px-3 border-l border-white/[0.06] text-[12px] font-medium flex flex-col items-center justify-center active:bg-white/[0.08] transition-colors ${
                        isConfirmingPermanent
                          ? 'bg-white/[0.09] text-white'
                          : 'text-[var(--app-action,#7eb2e8)]'
                      }`}
                    >
                      <span>{en ? 'Plan' : 'Dauerhaft'}</span>
                    </button>
                  )}
                </div>

                {isConfirmingPermanent && canMakePermanent && (
                  <div className="border-t border-white/[0.08] bg-black/30 px-3.5 py-2.5 space-y-2">
                    <p className="text-[12px] text-white/85 leading-snug">
                      {en
                        ? `Replace the planned exercise in ${localizeTemplateText(currentTemplate!.code, language)} permanently? Your previous exercise stays saved as an alternative.`
                        : `Übung in ${localizeTemplateText(currentTemplate!.code, language)} dauerhaft ersetzen? Die bisherige Übung bleibt als Alternative gespeichert.`}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          haptics.detent();
                          setPendingPermanentSwapId(null);
                        }}
                        className="min-h-11 rounded-full bg-white/[0.08] text-[13px] font-medium text-white active:bg-white/[0.14]"
                      >
                        {en ? 'Cancel' : 'Abbrechen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void swapExercise(alt.id, true)}
                        className="min-h-11 rounded-full bg-white text-[13px] font-semibold text-black active:opacity-85"
                      >
                        {en ? 'Replace in plan' : 'Im Plan ersetzen'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          };

          const searchExpanded =
            swapSearchOpen || swapRecommendations.recommended.length === 0;

          return (
            <div className="space-y-4 pb-3">
              {deferTarget && busyDeferTargetIdx !== null && (
                <button
                  type="button"
                  onClick={() => {
                    haptics.detent();
                    closeSwapSheet();
                    void selectExercise(busyDeferTargetIdx);
                  }}
                  className="w-full min-h-[52px] rounded-2xl bg-white/[0.08] border border-white/[0.08] px-3.5 py-3 flex items-center justify-between gap-3 text-left active:bg-white/[0.13] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-white">
                      {en ? 'Come back later' : 'Später zurückkommen'}
                    </p>
                    <p className="text-[12px] text-ink-secondary truncate">
                      {en ? 'Continue with' : 'Weiter mit'}{' '}
                      {deferTargetEx
                        ? localizeExerciseName(deferTargetEx.id, deferTargetEx.name, language)
                        : deferTarget.exerciseId}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--app-action,#7eb2e8)]" />
                </button>
              )}

              <p className="text-[12.5px] leading-snug text-ink-secondary">
                {completedCount > 0
                  ? en
                    ? `${completedCount} completed ${completedCount === 1 ? 'set stays' : 'sets stay'} with this exercise. Tap an alternative to swap for today only.`
                    : `${completedCount} erledigte${completedCount === 1 ? 'r Satz bleibt' : ' Sätze bleiben'} bei dieser Übung. Tippe auf eine Alternative für heute.`
                  : en
                    ? 'Tap an alternative to swap for today only. Estimated loads are conservative — adjust anytime.'
                    : 'Tippe auf eine Alternative für heute. Geschätzte Lasten sind konservativ und jederzeit anpassbar.'}
              </p>

              {swapRecommendations.recommended.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-ink-secondary">
                    {en ? 'Suggested alternatives' : 'Passende Alternativen'}
                  </p>
                  <div className="space-y-2">
                    {swapRecommendations.recommended.map(renderCandidateRow)}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] px-3.5 py-3 space-y-1">
                  <p className="text-[14px] font-medium text-white">
                    {en
                      ? 'No direct alternative matched'
                      : 'Keine direkte Alternative gefunden'}
                  </p>
                  <p className="text-[12px] text-ink-secondary leading-snug">
                    {swapRecommendations.isHomePlan
                      ? en
                        ? 'No matching home-equipment alternative is available here. Search manually below or come back later.'
                        : 'Für dein Home-Setup passt hier keine automatische Alternative. Suche unten manuell oder komm später zurück.'
                      : en
                        ? 'Search all non-excluded exercises below or skip and come back later.'
                        : 'Suche unten eine freie Übung aus dem Katalog oder komm später zu diesem Gerät zurück.'}
                  </p>
                </div>
              )}

              {/* Manual search (Progressive Disclosure) */}
              <div className="rounded-2xl bg-white/[0.035] border border-white/[0.06] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={searchExpanded}
                  onClick={() => {
                    haptics.detent();
                    setSwapSearchOpen((v) => !v);
                  }}
                  className="min-h-11 w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-2 text-[13px] font-medium text-white">
                    <Search className="h-4 w-4 text-ink-secondary" />
                    {en ? 'Search another exercise' : 'Andere Übung suchen'}
                  </span>
                  {searchExpanded ? (
                    <ChevronUp className="h-4 w-4 text-ink-secondary shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-ink-secondary shrink-0" />
                  )}
                </button>

                <MotionDisclosure open={searchExpanded}>
                  <div className="border-t border-white/[0.06] px-3 py-3 space-y-2.5">
                    <div className="relative">
                      <input
                        type="search"
                        value={swapSearchQuery}
                        onChange={(e) => setSwapSearchQuery(e.target.value)}
                        placeholder={
                          en
                            ? 'Search exercise, muscle or equipment…'
                            : 'Übung, Muskel oder Gerät suchen…'
                        }
                        className="w-full rounded-xl bg-surface-2 pl-3 pr-9 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary"
                      />
                      {swapSearchQuery && (
                        <button
                          type="button"
                          aria-label={en ? 'Clear search' : 'Suche leeren'}
                          onClick={() => setSwapSearchQuery('')}
                          className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center text-ink-secondary"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {swapRecommendations.excludedCount > 0 && (
                      <p className="text-[11.5px] text-ink-tertiary">
                        {en
                          ? `${swapRecommendations.excludedCount} excluded ${swapRecommendations.excludedCount === 1 ? 'exercise is' : 'exercises are'} hidden.`
                          : `${swapRecommendations.excludedCount} ausgeschlossene ${swapRecommendations.excludedCount === 1 ? 'Übung wird' : 'Übungen werden'} ausgeblendet.`}
                      </p>
                    )}

                    {swapSearchResults.length > 0 ? (
                      <div className="space-y-2">
                        {swapSearchResults.map(renderCandidateRow)}
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-ink-secondary py-1">
                        {en
                          ? 'No matching exercises found.'
                          : 'Keine passenden Übungen gefunden.'}
                      </p>
                    )}
                  </div>
                </MotionDisclosure>
              </div>
            </div>
          );
        })()}
      </ModalSheet>

      <ModalSheet open={reasonOpen} onClose={() => setReasonOpen(false)}
        title={en ? 'Why this target?' : 'Warum dieses Ziel?'}
        subtitle={localizeExerciseName(currentExercise.id, currentExercise.name, language)}>
        <div className="space-y-3 pb-3 text-[15px]">
          {adjusted && <p>{en ? 'Original target' : 'Ursprüngliches Ziel'} · {progression?.headline}</p>}
          {copy && progression && (
            <p className="text-[13px] text-ink-secondary tabular-nums">
              {[
                copy.strategyName,
                copy.directionLabel,
                typeof progression.targetRir === 'number'
                  ? `${en ? 'Target' : 'Ziel'} RIR ${progression.targetRir}`
                  : null,
                progression.strategy === 'percent_1rm' && progression.targetPercent1Rm && copy.refText
                  ? `${progression.targetPercent1Rm} % · 1RM ${copy.refText} (${
                      progression.reference1RmSource === 'defined'
                        ? (en ? 'defined' : 'definiert')
                        : progression.reference1RmUncertain
                          ? (en ? 'rough estimate' : 'grob geschätzt')
                          : (en ? 'estimated' : 'geschätzt')
                    })`
                  : null,
              ].filter(Boolean).join(' · ')}
            </p>
          )}
          <p className="font-semibold">{copy?.origin} · {copy?.reason}</p>
          <p>{copy?.details}</p>
          {reference && (
            <div className="space-y-1 text-[14px] text-ink-secondary tabular-nums">
              <p>{[reference.finishedAt && new Date(reference.finishedAt).toLocaleDateString(en ? 'en-US' : 'de-DE'),
                reference.templateTitle, activeVariant?.name].filter(Boolean).join(' · ')}</p>
              <p>{reference.sets.length}{reference.plannedWorkSets ? ' / ' + reference.plannedWorkSets : ''} {en ? 'work sets' : 'Arbeitssätze'}
                {reference.minReps && reference.maxReps ? ' · ' + (reference.minReps === reference.maxReps ? reference.minReps : `${reference.minReps}–${reference.maxReps}`) + ' ' + repUnitShort : ''}
                {progression?.rirSummary ? ` · Ø RIR ${progression.rirSummary.avgRir}` : ''}</p>
              <p>{progression?.lastSummary}</p>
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
          {!currentExercise.isTimeBased && inferExerciseEquipment(currentExercise) !== 'bodyweight' && (
            <div className="space-y-2">
              <label className="block text-[13px] text-ink-secondary" htmlFor="equipment-variant">
                {en ? 'Equipment' : 'Gerät'}
              </label>
              <select id="equipment-variant" disabled={!canChangeVariant}
                value={setupDraft.variantId ?? 'default'}
                onChange={event => {
                  setVariantName('');
                  setSetupDraft(setupForVariant(currentExercise.setup, event.target.value));
                  hapticSelection();
                }}
                className="min-h-11 w-full rounded-xl bg-surface-2 px-3 text-base text-white disabled:opacity-60">
                <option value="default">Standard</option>
                {variants.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                <option value="new">{en ? 'New equipment…' : 'Neues Gerät …'}</option>
              </select>
              {setupDraft.variantId === 'new' && (
                <input type="text" maxLength={32} value={variantName} onChange={event => setVariantName(event.target.value)}
                  aria-label={en ? 'Equipment name' : 'Gerätename'} placeholder={en ? 'e.g. Cable 2' : 'z. B. Kabelzug 2'}
                  className="min-h-11 w-full rounded-xl bg-surface-2 px-3 text-base text-white" />
              )}
              {duplicateName && <p className="text-[12px] text-status-warn">
                {en ? 'Choose the existing equipment above.' : 'Wähle das vorhandene Gerät oben aus.'}
              </p>}
              {!canChangeVariant && <p className="text-[12px] text-ink-secondary">
                {en ? 'Choose equipment before the first work set.' : 'Gerät vor dem ersten Arbeitssatz auswählen.'}
              </p>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                {m.workout.setupSeat}
              </label>
              <input
                type="text"
                maxLength={40}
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
                maxLength={40}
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
                maxLength={40}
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
                maxLength={40}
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
              maxLength={80}
              value={setupDraft.notes ?? ''}
              onChange={(e) =>
                setSetupDraft((s) => ({ ...s, notes: e.target.value }))
              }
              placeholder="..."
              className="w-full rounded-xl bg-surface-2 px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.6)]"
            />
          </div>

          {inferExerciseEquipment(currentExercise) === 'machine' && currentExercise.weightUnit === 'total' && !currentExercise.isTimeBased && (
            <button type="button" role="switch" aria-checked={draftPlateLoaded}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-sm text-white/85"
              onClick={() => {
                haptics.detent();
                setSetupDraft(d => ({ ...d, plateLoaded: !draftPlateLoaded }));
              }}>
              {language === 'en' ? 'Plate-loaded machine' : 'Gerät mit Hantelscheiben'}
              <span className="text-[var(--app-action)]">{draftPlateLoaded
                ? language === 'en' ? 'On' : 'An' : language === 'en' ? 'Off' : 'Aus'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={setupDraft.variantId === 'new' && (!variantName.trim() || duplicateName)}
            onClick={saveSetup}
            className="w-full h-12 rounded-full bg-white text-[16px] font-semibold text-black mt-2 disabled:opacity-40"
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
            : hasWarmups
              ? language === 'en' ? 'Save warm-ups only, without working volume?' : 'Nur Aufwärmsätze ohne Arbeitsvolumen speichern?'
              : m.workout.finishNoSets
        }
      >
        <div className="space-y-2.5 pb-2">
          {(totalCompletedSetsInWorkout > 0 || hasWarmups) && (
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
          setPendingDeleteCustom(null);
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
          const eligible = allExercises.filter((ex) => {
            if (ex.isArchived) return false;
            if (equipFilter !== 'all' && inferExerciseEquipment(ex) !== equipFilter) {
              return false;
            }
            return true;
          });
          const filtered = rankExercisesBySearch(
            eligible,
            q,
            (ex) => localizeExerciseName(ex.id, ex.name, language),
            (ex) => getMuscleLabel(ex.primaryMuscle, language),
          );
          const customMatches = filtered.filter((ex) => ex.isCustom);
          const catalogMatches = filtered.filter((ex) => !ex.isCustom);

          const startDeleteCustom = async (ex: Exercise) => {
            haptics.selection();
            const usage = await inspectCustomExerciseUsage(ex.id);
            setPendingDeleteCustom({ ex, usage });
          };

          const confirmDeleteCustom = async () => {
            if (!pendingDeleteCustom || deletingCustomId) return;
            const { ex } = pendingDeleteCustom;
            setDeletingCustomId(ex.id);
            try {
              const res = await deleteCustomExercise(ex.id);
              if (res.deleted) {
                markLocalStateDirty();
                hapticNotification('warning');
              }
              setPendingDeleteCustom(null);
            } finally {
              setDeletingCustomId(null);
            }
          };

          return (
            <div className="space-y-3 pb-2">
              <input
                type="search"
                value={addExQuery}
                maxLength={80}
                onChange={(e) => setAddExQuery(e.target.value)}
                placeholder={language === 'en' ? 'Search exercises…' : 'Übung suchen…'}
                className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.10] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-2 focus:ring-[rgba(var(--app-action-rgb,126,178,232),0.55)]"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-7 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
                {(
                  [
                    ['all', language === 'en' ? 'All' : 'Alle'],
                    ['machine', language === 'en' ? 'Machine' : 'Maschine'],
                    ['barbell', language === 'en' ? 'Barbell / EZ' : 'Langhantel / SZ'],
                    ['dumbbell', language === 'en' ? 'Dumbbell' : 'Kurzhantel'],
                    ['cable', language === 'en' ? 'Cable' : 'Kabel'],
                    ['bodyweight', language === 'en' ? 'Bodyweight' : 'Körpergewicht'],
                    ['band', language === 'en' ? 'Band' : 'Widerstandsband'],
                  ] as Array<['all' | EquipmentCategory, string]>
                ).map(([cat, lbl]) => {
                  const activeCat = equipFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setEquipFilter(cat)}
                      className={`h-8 px-3 rounded-full text-[12px] font-semibold shrink-0 border transition-colors ${
                        activeCat
                          ? 'bg-white/[0.14] border-white/[0.24] text-white'
                          : 'bg-white/[0.04] border-white/[0.07] text-ink-secondary'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              {!quickCreateOpen ? (
                <>
                  <div data-dismiss-keyboard className="max-h-[40dvh] overflow-y-auto space-y-3 pr-0.5">
                    {customMatches.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary px-1">
                          {language === 'en'
                            ? `Custom exercises · ${customMatches.length}`
                            : `Eigene Übungen · ${customMatches.length}`}
                        </p>
                        <div className="rounded-2xl bg-white/[0.045] border border-white/[0.09] divide-y divide-white/[0.06] overflow-hidden">
                          {customMatches.map((ex) => {
                            const inActiveSession = active.exercises.some(
                              (item) => item.exerciseId === ex.id,
                            );
                            const isConfirming = pendingDeleteCustom?.ex.id === ex.id;
                            const usage = isConfirming ? pendingDeleteCustom.usage : null;
                            const blockedCode = usage?.soleSlotTemplateCodes[0];
                            const isDeleting = deletingCustomId === ex.id;

                            if (isConfirming && usage) {
                              const helperText = blockedCode
                                ? language === 'en'
                                  ? `Only exercise in ${localizeTemplateText(blockedCode, language)} — replace there first.`
                                  : `Einzige Übung in ${localizeTemplateText(blockedCode, language)} – dort zuerst ersetzen.`
                                : usage.templateCount > 0
                                  ? language === 'en'
                                    ? `Also removes from ${usage.templateCount} workout${usage.templateCount === 1 ? '' : 's'}.`
                                    : `Wird auch aus ${usage.templateCount} ${usage.templateCount === 1 ? 'Einheit' : 'Einheiten'} entfernt.`
                                  : language === 'en'
                                    ? 'Remove from your catalog?'
                                    : 'Aus deinem Katalog entfernen?';
                              return (
                                <div key={ex.id} className="px-3.5 py-3 bg-accent-red/[0.07] space-y-2">
                                  <div className="min-w-0">
                                    <p className="text-[13.5px] font-semibold text-white truncate">
                                      {localizeExerciseName(ex.id, ex.name, language)}
                                    </p>
                                    <p className="text-[11.5px] text-ink-secondary">{helperText}</p>
                                  </div>
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setPendingDeleteCustom(null)}
                                      className="h-8 px-3 rounded-full bg-white/[0.08] border border-white/[0.10] text-[12px] font-medium text-ink-secondary"
                                    >
                                      {language === 'en' ? 'Cancel' : 'Abbrechen'}
                                    </button>
                                    {!blockedCode && (
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => void confirmDeleteCustom()}
                                        className="h-8 px-3.5 rounded-full bg-accent-red/20 border border-accent-red/35 text-[12px] font-semibold text-accent-red"
                                      >
                                        {isDeleting ? '…' : language === 'en' ? 'Remove' : 'Entfernen'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div key={ex.id} className="flex items-center">
                                <button
                                  type="button"
                                  onClick={() => void addExerciseToSession(ex)}
                                  className="flex-1 min-w-0 px-3.5 py-3 text-left flex items-center justify-between gap-2 active:bg-white/[0.08]"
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
                                {!inActiveSession && (
                                  <>
                                    <div className="w-px h-5 bg-white/[0.08] shrink-0" />
                                    <button
                                      type="button"
                                      onClick={() => void startDeleteCustom(ex)}
                                      aria-label={
                                        language === 'en'
                                          ? `Remove ${ex.name}`
                                          : `${ex.name} entfernen`
                                      }
                                      className="w-11 h-11 shrink-0 flex items-center justify-center text-ink-tertiary active:text-accent-red active:bg-accent-red/12 transition-colors"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {catalogMatches.length > 0 && (
                      <div className="space-y-1.5">
                        {customMatches.length > 0 && (
                          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-tertiary px-1">
                            {language === 'en' ? 'Catalog' : 'Katalog'}
                          </p>
                        )}
                        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
                          {catalogMatches.map((ex) => (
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
                          ))}
                        </div>
                      </div>
                    )}

                    {customMatches.length === 0 && catalogMatches.length === 0 && (
                      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-4 py-5 text-center space-y-2">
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
                    maxLength={72}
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
            ? (currentExercise.weightUnit === 'per_hand' ? [1, 2, 4] : [1.25, currentExercise.stepKg, 5]).filter(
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

      <ActiveTimeRemainingSheet
        open={timeRemainingOpen}
        onClose={() => setTimeRemainingOpen(false)}
        active={active}
        exercisesMap={exercisesMap}
        calibration={paceCalibration}
        remaining={remainingEstimate}
        nowMs={Date.now()}
        lang={language}
        onApply={(preview) => {
          void updateActive((prev) => applyInWorkoutAdjustment(prev, preview));
        }}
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
