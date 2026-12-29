import { useTabValue } from '../../engine/navigation';
import { isWorking } from '../../engine/setDetails';
import { useWeightData } from '../WeightProvider';
import { saveBodyMetric } from '../../db/saveBodyMetric';
import { DockedWorkoutAction } from '../ui/DockedWorkoutAction';
import { SupplementRoutine } from '../ui/SupplementRoutine';
import { NotificationSoftAsk } from '../ui/NotificationAccessCard';
import type { NotificationAccessController } from '../../engine/useNotificationAccess';
import { MotionDetails } from '../ui/MotionDetails';
import { MotionDisclosure } from '../ui/MotionDisclosure';
import { PreferredFreeDaysDetails } from '../ui/PreferredFreeDaysPicker';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Clock3,
  Layers,
  Moon,
  Play,
  RotateCcw,
  Scale,
  Share,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { db } from '../../db/database';
import { mirrorScheduleStateToActivePlan } from '../../db/planSync';
import { unlockAudio } from '../../engine/hardware';
import { calculateWaistDelta } from '../../engine/recomp';
import {
  applyDayTemplateChoiceInWeek,
  applyDominoShiftInWeek,
  autoBalanceWeekSchedule,
  buildAutoBalancedDayTemplates,
  checkComebackBreak,
  checkTimeRecoveryStatus,
  computeWeeklySchedule,
  formatGermanFullDate,
  getTemplateShortCode,
  moveSessionInWeek,
  reorderQueueForChoice,
  toLocalDateKey,
} from '../../engine/schedule';
import {
  calculateWeeklyStreak,
  getTodayTargetsInReach,
} from '../../engine/standards';
import { evaluateCoachInsight, dismissCoachInsight } from '../../engine/insights';
import { formatCardioBrief, type ActiveCardioEntry } from '../../engine/cardio';
import {
  estimatePersonalWorkoutDuration,
  getLatestUserBodyweightKg,
  logStandaloneCardioSession,
  planSessionWithTimeBudget,
  resolveSlotForSessionMode,
  startWorkoutFromTemplate,
} from '../../engine/workoutActions';
import {
  calibratePersonalPace,
  formatDurationRange,
  type SessionTimeBudgetConfig,
} from '../../engine/timeBudget';
import type { CardioActivityState } from '../../engine/workoutLiveActivity';
import { CardioLiveRunner, CardioPickerSheet, type CardioSavePayload } from './CardioSheet';
import { TimeBudgetSheet } from './TimeBudgetSheet';
import { TrainingBlockSheet } from '../plan/TrainingBlockSheet';
import { blockPhaseLabel, evaluateBlockStatus } from '../../engine/trainingBlock';
import { isNativeIos, haptics } from '../../engine/nativeBridge';
import {
  CIRCUMFERENCE_META,
  type ActiveWorkout,
  type AppSettings,
  type BodyMetric,
  type CircumferenceKey,
  type Exercise,
  type ExercisePreference,
  type PlanProgressionDefaults,
  type SessionMode,
  type TrainingPlan,
  type WorkoutLog,
  type WorkoutTemplate,
} from '../../types/training';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';
import {
  formatLocaleDate,
  getMeasureLabel,
  localizeExerciseName,
  localizeTemplateText,
  useI18n,
} from '../../i18n';

interface HomeViewProps {
  previewReadOnly?: boolean;
  templates: WorkoutTemplate[];
  exercises?: Exercise[];
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  settings: AppSettings;
  activePlan?: TrainingPlan | null;
  planProgressionDefaults?: PlanProgressionDefaults;
  excludedExerciseIds?: string[];
  excludedMovements?: string[];
  exercisePrefs?: ExercisePreference[];
  female?: boolean;
  bodyForm?: 'male' | 'female' | 'neutral';
  activeWorkout?: ActiveWorkout | null;
  onResumeWorkout?: () => void;
  notificationAccess?: NotificationAccessController;
  onEnableWorkoutReminders?: () => void;
  chooseLowSleep?: boolean;
  onLowSleepConsumed?: () => void;
  onCardioActivityChange?: (state: CardioActivityState | null) => void;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

export const HomeView: React.FC<HomeViewProps> = ({
  templates,
  exercises: exercisesProp,
  exercisesMap,
  logs,
  bodyMetrics,
  previewReadOnly = false,
  settings,
  activePlan,
  planProgressionDefaults,
  excludedExerciseIds,
  excludedMovements,
  exercisePrefs,
  female: femaleProp,
  bodyForm: bodyFormProp,
  activeWorkout = null,
  onResumeWorkout,
  notificationAccess,
  onEnableWorkoutReminders,
  chooseLowSleep = false, onLowSleepConsumed,
  onCardioActivityChange,
}) => {
  const { m, language, massUnit, weightText: formatWeight, numberText } = useI18n();
  const activeProfile = useLiveQuery(
    async () => {
      const byId = settings.activeProfileId
        ? await db.profiles.get(settings.activeProfileId)
        : undefined;
      return byId ?? (await db.profiles.toCollection().first()) ?? null;
    },
    [settings.activeProfileId],
  );
  const isFemale = femaleProp ?? activeProfile?.bodyForm === 'female';
  const calibrationBodyForm: 'male' | 'female' | 'neutral' =
    bodyFormProp ??
    (femaleProp !== undefined
      ? femaleProp
        ? 'female'
        : 'male'
      : activeProfile?.bodyForm ?? 'neutral');
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );

  const [forcePullForward, setForcePullForward] = useState(false);
  const [sessionMode, setSessionMode] = useTabValue<SessionMode>('sessionMode', chooseLowSleep ? 'low_sleep' : 'normal');
  useEffect(() => {
    if (chooseLowSleep) { setSessionMode('low_sleep'); onLowSleepConsumed?.(); }
  }, [chooseLowSleep, onLowSleepConsumed]);
  const [comebackEnabled, setComebackEnabled] = useTabValue<boolean | null>('comebackEnabled', null);
  const [sessionTimeBudgetRaw, setSessionTimeBudgetRaw] = useTabValue<string | null>('sessionTimeBudget', null);
  const sessionTimeBudget = useMemo<SessionTimeBudgetConfig | null>(() => {
    if (!sessionTimeBudgetRaw) return null;
    try {
      const parsed = JSON.parse(sessionTimeBudgetRaw) as Partial<SessionTimeBudgetConfig>;
      if (typeof parsed?.targetMinutes === 'number' && Number.isFinite(parsed.targetMinutes)) {
        return {
          targetMinutes: parsed.targetMinutes,
          prioritySlotIds: Array.isArray(parsed.prioritySlotIds) ? parsed.prioritySlotIds : [],
          keepCardio: parsed.keepCardio ?? true,
          allowSupersets: parsed.allowSupersets ?? true,
        };
      }
      return null;
    } catch {
      return null;
    }
  }, [sessionTimeBudgetRaw]);
  const setSessionTimeBudget = (cfg: SessionTimeBudgetConfig | null) => {
    setSessionTimeBudgetRaw(cfg ? JSON.stringify(cfg) : null);
  };
  const [budgetSheetOpen, setBudgetSheetOpen] = useState(false);
  const [blockSheetOpen, setBlockSheetOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weekPlannerOpen, setWeekPlannerOpen] = useState(false);
  const [cardioLogOpen, setCardioLogOpen] = useState(false);
  const [runningCardio, setRunningCardio] = useState<Omit<ActiveCardioEntry, 'completed' | 'completedAt'> | null>(null);
  const [cardioToast, setCardioToast] = useState<string | null>(null);

  const commitStandaloneCardio = async (
    entry: Omit<ActiveCardioEntry, 'completed' | 'completedAt'>,
  ) => {
    const saved = await logStandaloneCardioSession({
      entry,
      settings,
      lang: language,
    });
    const mins = saved.cardioEntries?.[0]?.durationMinutes ?? entry.durationMinutes;
    const load = saved.cardioEntries?.[0]?.estimatedLoad ?? 0;
    setCardioToast(
      language === 'en'
        ? `Saved · ${mins} min cardio (≈ ${load} load)`
        : `Gespeichert · ${mins} Min. Cardio (≈ ${load} Load)`,
    );
    window.setTimeout(() => setCardioToast(null), 3200);
  };

  const handleCardioSave = (payload: CardioSavePayload) => {
    const entry = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      machineId: payload.machineId,
      mode: payload.mode,
      durationMinutes: payload.durationMinutes,
      effort: payload.effort,
      metrics: payload.metrics,
      intervals: payload.intervals,
    };
    if (payload.startLiveRunner) {
      setRunningCardio(entry);
    } else {
      void commitStandaloneCardio(entry);
    }
  };
  const [padTarget, setPadTarget] = useState<'weight' | CircumferenceKey | null>(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [undoShiftSnapshot, setUndoShiftSnapshot] = useState<{
    weeklyOverride: AppSettings['weeklyOverride'];
    postponedDates: AppSettings['postponedDates'];
    forcedTrainingDates: AppSettings['forcedTrainingDates'];
    label?: string;
  } | null>(null);
  const [exercisePreviewExpanded, setExercisePreviewExpanded] = useTabValue<boolean>('exercisePreviewExpanded', false);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const todayFullDate = useMemo(() => formatGermanFullDate(now), [now]);
  const todayKey = useMemo(() => toLocalDateKey(now), [now]);

  const schedule = useMemo(
    () =>
      computeWeeklySchedule({
        now,
        logs,
        templates: sortedTemplates,
        nextTemplateId: settings.nextTemplateId,
        templateQueue: settings.templateQueue,
        hasCustomQueue: settings.hasCustomQueue,
        weeklyOverride: settings.weeklyOverride,
        postponedDates: settings.postponedDates,
        forcedTrainingDates: settings.forcedTrainingDates,
        trainingWeekdays: settings.trainingWeekdays,
        planStartDateKey: settings.planStartDateKey,
        exercisesMap,
        preferredFreeWeekdays: settings.preferredFreeWeekdays,
        lang: language,
      }),
    [
      now,
      logs,
      sortedTemplates,
      exercisesMap,
      language,
      settings.preferredFreeWeekdays,
      settings.nextTemplateId,
      settings.templateQueue,
      settings.hasCustomQueue,
      settings.weeklyOverride,
      settings.postponedDates,
      settings.forcedTrainingDates,
      settings.trainingWeekdays,
      settings.planStartDateKey,
    ],
  );

  const activeTemplate = useMemo(() => {
    const id =
      schedule.dueTemplate?.id ??
      schedule.nextUpcomingTemplate?.id ??
      schedule.templateQueue[0] ??
      settings.nextTemplateId;
    return sortedTemplates.find((t) => t.id === id) ?? sortedTemplates[0] ?? null;
  }, [schedule, settings.nextTemplateId, sortedTemplates]);

  const userBodyweightKg = useMemo(
    () => getLatestUserBodyweightKg(bodyMetrics, calibrationBodyForm),
    [bodyMetrics, calibrationBodyForm],
  );

  const streakWeeklyTarget = Math.max(1, Math.min(3, schedule.weekTarget));
  const streakStats = useMemo(
    () => calculateWeeklyStreak(logs, now.getTime(), streakWeeklyTarget),
    [logs, now, streakWeeklyTarget],
  );
  const weekCount = streakStats.currentWeekCount;

  const timeRecovery = useMemo(() => {
    if (!activeTemplate) return { kind: 'ready' as const };
    return checkTimeRecoveryStatus({
      nowMs: now.getTime(),
      logs,
      templates: sortedTemplates,
      candidateTemplate: activeTemplate,
      exercisesMap,
      lang: language,
      bodyForm: calibrationBodyForm,
    });
  }, [activeTemplate, exercisesMap, language, logs, now, sortedTemplates, calibrationBodyForm]);

  const comebackInfo = useMemo(() => checkComebackBreak(logs), [logs]);
  const isComebackActive =
    comebackInfo.isComeback && (comebackEnabled ?? true);

  const isActiveBlockDeload =
    activePlan?.activeBlock?.status === 'active' &&
    activePlan.activeBlock.currentPhase === 'deload';

  const blockEvaluation = useMemo(() => {
    if (previewReadOnly || !activePlan?.activeBlock || activePlan.activeBlock.status !== 'active') {
      return null;
    }
    return evaluateBlockStatus({
      plan: activePlan,
      logs,
      exercises: exercisesProp ?? [...exercisesMap.values()],
      exercisesMap,
      excludedExerciseIds,
      excludedMovements,
      exercisePrefs,
      userBodyweightKg,
      nowMs: now.getTime(),
      lang: language,
    });
  }, [
    previewReadOnly,
    activePlan,
    logs,
    exercisesProp,
    exercisesMap,
    excludedExerciseIds,
    excludedMovements,
    exercisePrefs,
    userBodyweightKg,
    now,
    language,
  ]);

  const todayMissions = useMemo(() => {
    if (!activeTemplate) return [];
    return getTodayTargetsInReach({
      profileId: activeProfile?.id ?? settings.activeProfileId,
      planId: activeProfile?.activePlanId,
      planProgressionDefaults,
      sessionMode,
      comebackMode: isComebackActive,
      deloadMode: isActiveBlockDeload,
      template: activeTemplate,
      logs,
      exercisesMap,
      userBodyweightKg,
      female: isFemale,
      bodyForm: calibrationBodyForm,
      lang: language,
      displayUnit: massUnit,
    });
  }, [activeTemplate, logs, exercisesMap, userBodyweightKg, isFemale, calibrationBodyForm, language, massUnit, activeProfile?.id, activeProfile?.activePlanId, settings.activeProfileId, planProgressionDefaults, sessionMode, isComebackActive, isActiveBlockDeload]);

  const [coachDismissed, setCoachDismissed] = useState<Record<string, number>>({});
  const coachInsight = useMemo(() => {
    if (activeWorkout) return null;
    return evaluateCoachInsight({
      logs,
      templates: sortedTemplates,
      exercisesMap,
      schedule,
      bodyMetrics,
      nowMs: now.getTime(),
      userBodyweightKg,
      dismissedMap: coachDismissed,
      lang: language,
      isDeloadActive: isActiveBlockDeload,
    });
  }, [
    activeWorkout,
    logs,
    sortedTemplates,
    exercisesMap,
    schedule,
    bodyMetrics,
    now,
    coachDismissed,
    userBodyweightKg,
    language,
    isActiveBlockDeload,
  ]);

  const todayIsSunday =
    schedule.days.find((d) => d.isToday)?.dayIndex === 6;

  const weights = useWeightData(bodyMetrics, previewReadOnly);
  const hideWeight = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('progress-options:' + (settings.activeProfileId ?? 'local')) ?? '{}').hidden === true;
    } catch { return false; }
  }, [settings.activeProfileId]);
  const waistSummary = useMemo(
    () => calculateWaistDelta(bodyMetrics),
    [bodyMetrics],
  );

  const todayMetric = bodyMetrics.find((m) => m.date === todayKey);

  const lastPerformedForTemplate = useMemo(() => {
    if (!activeTemplate) return null;
    const match = [...logs]
      .filter((l) => l.templateId === activeTemplate.id)
      .sort((a, b) => b.finishedAt - a.finishedAt)[0];
    if (!match) return null;
    const daysAgo = Math.floor(
      (now.getTime() - match.finishedAt) / (1000 * 60 * 60 * 24),
    );
    if (language === 'en') {
      if (daysAgo <= 0) return 'Last done today';
      if (daysAgo === 1) return 'Last done yesterday';
      return `${daysAgo}d ago`;
    }
    if (daysAgo <= 0) return 'Heute zuletzt';
    if (daysAgo === 1) return 'Gestern zuletzt';
    return `Vor ${daysAgo} Tagen`;
  }, [activeTemplate, language, logs, now]);

  const showInstallHint =
    !isStandaloneMode() && !settings.installHintDismissed && !isNativeIos();

  const isRestOrDoneMode =
    !forcePullForward &&
    (schedule.todayMode === 'completed_today' ||
      schedule.todayMode === 'rest_day' ||
      schedule.todayMode === 'weekend_free');

  const heroRadial = isRestOrDoneMode
    ? 'radial-gradient(120% 90% at 80% 0%, rgba(255,255,255,0.05) 0%, rgba(21,21,23,0) 65%)'
    : 'radial-gradient(120% 90% at 85% 0%, rgba(var(--app-action-rgb), 0.16) 0%, rgba(21,21,23,0) 68%)';

  const paceCalibration = useMemo(
    () =>
      calibratePersonalPace({
        logs,
        templates: sortedTemplates,
        exercisesMap,
        targetTemplateId: activeTemplate?.id,
        targetSessionMode: sessionMode,
        profileId: activeProfile?.id ?? settings.activeProfileId,
        nowMs: now.getTime(),
      }),
    [logs, sortedTemplates, exercisesMap, activeTemplate?.id, sessionMode, activeProfile?.id, settings.activeProfileId, now],
  );

  const personalEstimate = useMemo(() => {
    if (!activeTemplate) return null;
    return estimatePersonalWorkoutDuration({
      template: activeTemplate,
      sessionMode,
      exercisesMap,
      logs,
      templates: sortedTemplates,
      profileId: activeProfile?.id ?? settings.activeProfileId,
      nowMs: now.getTime(),
      calibrationOverride: paceCalibration,
    });
  }, [activeTemplate, sessionMode, exercisesMap, logs, sortedTemplates, activeProfile?.id, settings.activeProfileId, now, paceCalibration]);

  const sanitizedSessionBudget = useMemo<SessionTimeBudgetConfig | null>(() => {
    if (!sessionTimeBudget || !activeTemplate) return null;
    const validIds = new Set(activeTemplate.slots.map((s) => s.slotId));
    return {
      ...sessionTimeBudget,
      prioritySlotIds: (sessionTimeBudget.prioritySlotIds ?? []).filter((id) => validIds.has(id)),
    };
  }, [sessionTimeBudget, activeTemplate]);

  const activeBudgetPlan = useMemo(() => {
    if (!activeTemplate || !sanitizedSessionBudget) return null;
    return planSessionWithTimeBudget({
      template: activeTemplate,
      budget: sanitizedSessionBudget,
      baseSessionMode: sessionMode,
      exercisesMap,
      logs,
      templates: sortedTemplates,
      profileId: activeProfile?.id ?? settings.activeProfileId,
      nowMs: now.getTime(),
      lang: language,
      calibrationOverride: paceCalibration,
    });
  }, [activeTemplate, sanitizedSessionBudget, sessionMode, exercisesMap, logs, sortedTemplates, activeProfile?.id, settings.activeProfileId, now, language, paceCalibration]);

  const handleStart = async () => {
    if (!activeTemplate) return;
    unlockAudio();
    await startWorkoutFromTemplate({
      template: activeTemplate,
      sessionMode,
      budgetPlan: activeBudgetPlan ?? undefined,
      comebackMode: isComebackActive,
      displayUnit: massUnit,
      exercisesMap,
      logs,
      userBodyweightKg,
      female: isFemale,
      bodyForm: calibrationBodyForm,
    });
  };

  const currentOpenDateKeys = useMemo(
    () =>
      schedule.days
        .filter((d) => d.status === 'due_today' || d.status === 'planned')
        .map((d) => d.dateKey),
    [schedule.days],
  );

  const currentOpenDayTemplates = useMemo(() => {
    const map: Record<string, string> = {};
    for (const d of schedule.days) {
      if ((d.status === 'due_today' || d.status === 'planned') && d.templateId) {
        map[d.dateKey] = d.templateId;
      }
    }
    return map;
  }, [schedule.days]);

  const completedTemplateIdsThisWeek = useMemo(
    () =>
      schedule.days
        .filter((d) => d.status === 'completed' && d.completedTemplateId)
        .map((d) => d.completedTemplateId!),
    [schedule.days],
  );

  const handleSelectTemplateForToday = async (
    chosenId: string,
    pullForwardIfRest: boolean = false,
  ) => {
    const nextQueue = reorderQueueForChoice(
      sortedTemplates,
      schedule.templateQueue,
      chosenId,
      settings.nextTemplateId,
    );

    const openDates = new Set(currentOpenDateKeys);
    if (pullForwardIfRest && schedule.todayMode !== 'completed_today') {
      openDates.add(todayKey);
    }
    const sortedOpen = [...openDates].sort();

    const nextDayTemplates = sortedOpen.includes(todayKey)
      ? applyDayTemplateChoiceInWeek({
          targetDateKey: todayKey,
          chosenTemplateId: chosenId,
          openDateKeys: sortedOpen,
          currentDayTemplates: currentOpenDayTemplates,
          queueIds: nextQueue,
          templates: sortedTemplates,
        })
      : buildAutoBalancedDayTemplates({
          openDateKeys: sortedOpen,
          completedTemplateIdsThisWeek,
          queueIds: nextQueue,
          templates: sortedTemplates,
        });

    await db.settings.update('app', {
      nextTemplateId: nextQueue[0] ?? chosenId,
      templateQueue: nextQueue,
      hasCustomQueue: true,
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: sortedOpen,
        dayTemplates: nextDayTemplates,
      },
      postponedDates: (settings.postponedDates ?? []).filter((d) => d !== todayKey),
    });

    if (pullForwardIfRest) {
      setForcePullForward(true);
    }
  };

  const handleToggleDayInWeek = async (dateKey: string) => {
    const dayObj = schedule.days.find((d) => d.dateKey === dateKey);
    if (!dayObj || dayObj.isPast || dayObj.status === 'completed') return;

    const nextSet = new Set(currentOpenDateKeys);
    if (nextSet.has(dateKey)) {
      nextSet.delete(dateKey);
    } else {
      nextSet.add(dateKey);
    }
    const nextOpenDates = [...nextSet].sort();

    // Auto-balance all remaining open days so removing 1 or 2 days NEVER causes 2x/3x Leg Day!
    const balancedMap = buildAutoBalancedDayTemplates({
      openDateKeys: nextOpenDates,
      completedTemplateIdsThisWeek,
      queueIds: schedule.templateQueue,
      templates: sortedTemplates,
    });

    await db.settings.update('app', {
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: nextOpenDates,
        dayTemplates: balancedMap,
      },
      postponedDates: [],
      forcedTrainingDates: [],
    });

    if (dateKey === todayKey && !nextSet.has(todayKey)) {
      setForcePullForward(false);
    }
  };

  const handleSetDayTemplateInWeek = async (
    dateKey: string,
    chosenTemplateId: string,
  ) => {
    const updatedMap = applyDayTemplateChoiceInWeek({
      targetDateKey: dateKey,
      chosenTemplateId,
      openDateKeys: currentOpenDateKeys,
      currentDayTemplates: currentOpenDayTemplates,
      queueIds: schedule.templateQueue,
      templates: sortedTemplates,
    });

    const firstOpenDate = currentOpenDateKeys[0];
    const nextQueue =
      firstOpenDate && updatedMap[firstOpenDate]
        ? reorderQueueForChoice(
            sortedTemplates,
            schedule.templateQueue,
            updatedMap[firstOpenDate],
            settings.nextTemplateId,
          )
        : schedule.templateQueue;

    await db.settings.update('app', {
      nextTemplateId: nextQueue[0] ?? settings.nextTemplateId,
      templateQueue: nextQueue,
      hasCustomQueue: true,
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: currentOpenDateKeys,
        dayTemplates: updatedMap,
      },
    });
  };

  const autoBalanceResult = useMemo(
    () =>
      autoBalanceWeekSchedule({
        days: schedule.days,
        openDateKeys: currentOpenDateKeys,
        currentDayTemplates: currentOpenDayTemplates,
        queueIds: schedule.templateQueue,
        templates: sortedTemplates,
        exercisesMap,
        todayIndex: schedule.days.findIndex((d) => d.dateKey === todayKey),
        preferredFreeWeekdays: settings.preferredFreeWeekdays,
      }),
    [
      settings.preferredFreeWeekdays,
      schedule.days,
      currentOpenDateKeys,
      currentOpenDayTemplates,
      schedule.templateQueue,
      sortedTemplates,
      exercisesMap,
      todayKey,
    ],
  );

  const handleAutoBalanceWeek = async () => {
    if (!autoBalanceResult.changed) return;
    const firstOpenDate = autoBalanceResult.activeDates[0];
    const nextQueue =
      firstOpenDate && autoBalanceResult.dayTemplates[firstOpenDate]
        ? reorderQueueForChoice(
            sortedTemplates,
            schedule.templateQueue,
            autoBalanceResult.dayTemplates[firstOpenDate],
            settings.nextTemplateId,
          )
        : schedule.templateQueue;

    await db.settings.update('app', {
      nextTemplateId: nextQueue[0] ?? settings.nextTemplateId,
      templateQueue: nextQueue,
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: autoBalanceResult.activeDates,
        dayTemplates: autoBalanceResult.dayTemplates,
      },
    });
  };

  const handleDominoShiftToday = async () => {
    setUndoShiftSnapshot({
      weeklyOverride: settings.weeklyOverride,
      postponedDates: settings.postponedDates,
      forcedTrainingDates: settings.forcedTrainingDates,
    });
    const shiftedDates = applyDominoShiftInWeek({
      fromDateKey: todayKey,
      days: schedule.days,
      currentOpenDateKeys,
      preferredFreeWeekdays: settings.preferredFreeWeekdays,
    });

    const balancedMap = buildAutoBalancedDayTemplates({
      openDateKeys: shiftedDates,
      completedTemplateIdsThisWeek,
      queueIds: schedule.templateQueue,
      templates: sortedTemplates,
    });

    await db.settings.update('app', {
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: shiftedDates,
        dayTemplates: balancedMap,
      },
      postponedDates: [],
      forcedTrainingDates: [],
    });
    setForcePullForward(false);
  };

  const handleMoveSessionInWeek = async (fromDateKey: string, toDateKey: string) => {
    const activeDisplaced =
      settings.weeklyOverride?.weekKey === schedule.weekKey
        ? settings.weeklyOverride.displacedTemplates
        : undefined;
    const moved = moveSessionInWeek({
      fromDateKey,
      toDateKey,
      days: schedule.days,
      currentOpenDateKeys,
      currentDayTemplates: currentOpenDayTemplates,
      currentDisplacedTemplates: activeDisplaced,
      fallbackTemplateId: settings.nextTemplateId,
    });
    if (!moved.changed) return;

    const fromDay = schedule.days.find((d) => d.dateKey === fromDateKey);
    const toDay = schedule.days.find((d) => d.dateKey === toDateKey);
    const fromLabel = fromDay?.shortLabel ?? '';
    const toLabel = toDay?.shortLabel ?? '';
    const label = moved.replacedTemplateId
      ? language === 'en'
        ? `${fromLabel} → ${toLabel} (replaced ${toLabel} for this week)`
        : `${fromLabel} → ${toLabel} (${toLabel} für diese Woche ersetzt)`
      : language === 'en'
        ? `${fromLabel} → ${toLabel} moved`
        : `${fromLabel} → ${toLabel} verschoben`;

    setUndoShiftSnapshot({
      weeklyOverride: settings.weeklyOverride,
      postponedDates: settings.postponedDates,
      forcedTrainingDates: settings.forcedTrainingDates,
      label,
    });

    await db.settings.update('app', {
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: moved.activeDates,
        dayTemplates: moved.dayTemplates,
        displacedTemplates:
          Object.keys(moved.displacedTemplates).length > 0
            ? moved.displacedTemplates
            : undefined,
      },
      postponedDates: [],
      forcedTrainingDates: [],
    });

    haptics.stoneClick();
    if (fromDateKey === todayKey && !moved.activeDates.includes(todayKey)) {
      setForcePullForward(false);
    }
  };

  const handleUndoShift = async () => {
    if (!undoShiftSnapshot) return;
    await db.settings.update('app', {
      weeklyOverride: undoShiftSnapshot.weeklyOverride,
      postponedDates: undoShiftSnapshot.postponedDates,
      forcedTrainingDates: undoShiftSnapshot.forcedTrainingDates,
    });
    setUndoShiftSnapshot(null);
  };

  const handleResetWeekToDefault = async () => {
    await db.settings.update('app', {
      weeklyOverride: undefined,
      postponedDates: [],
      forcedTrainingDates: [],
    });
    setForcePullForward(false);
  };

  const latestMeasureValue = (key: CircumferenceKey): number | null => {
    const sorted = [...bodyMetrics].sort((a, b) => b.date.localeCompare(a.date));
    for (const entry of sorted) {
      const v = key === 'waist' ? entry.waistCm : entry.extraMeasures?.[key];
      if (typeof v === 'number' && v > 0) return v;
    }
    return null;
  };
  const focusMeasure: CircumferenceKey = settings.trackedMeasures?.[0] ?? 'waist';
  const latestFocusMeasureVal = useMemo(() => latestMeasureValue(focusMeasure), [bodyMetrics, focusMeasure]);
  const optionalCheckInMeasures: CircumferenceKey[] = ['thigh', 'arm'].filter(
    (k): k is CircumferenceKey => k !== focusMeasure,
  );
  const showDedicatedHipRow = focusMeasure !== 'hip';

  const handleSaveBodyMetric = async (field: 'weight' | CircumferenceKey, val: number) => {
    if (previewReadOnly) return;
    await saveBodyMetric(settings.activeProfileId, field, val, weights.write);
  };

  return (
    <div className="home-training-screen home-glass-context mx-auto max-w-md px-4 pt-safe space-y-4">
      {/* Labor-Clean Header: Date + Bold Training Title + ActivityRing */}
      <header data-motion-header className="pt-1 flex items-center justify-between gap-3 cascade-1">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-secondary capitalize">
            {language === 'en'
              ? formatLocaleDate(new Date(), 'en', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })
              : todayFullDate}
          </p>
          <h1 className="text-[32px] font-bold tracking-[-0.04em] text-white leading-[1.15]">
            {m.home.title}
          </h1>
        </div>

        <ActivityRing
          completed={weekCount}
          target={Math.max(1, schedule.weekTarget)}
          size={56}
        />
      </header>

      {!activeWorkout && !previewReadOnly && notificationAccess && onEnableWorkoutReminders && (
        <NotificationSoftAsk access={notificationAccess} lang={language} onEnableReminders={onEnableWorkoutReminders} />
      )}

      {/* Labor-Style 7-Day Week Panel with Main-App Glass Surface */}
      <section className="apple-surface rounded-[24px] p-4 space-y-3 cascade-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-white">
              {language === 'en' ? 'This week' : 'Diese Woche'}
            </h2>
            {streakStats.streakWeeks > 0 && (
              <span className="text-[12px] font-medium text-ink-secondary tabular-nums truncate">
                {streakStats.streakWeeks} {language === 'en' ? 'wk streak' : 'Wo. in Folge'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setWeekPlannerOpen(true)}
            className="inline-flex min-h-[40px] -my-2 px-1 items-center gap-1.5 text-[13px] font-semibold active:opacity-70 transition-opacity shrink-0"
            style={{ color: 'var(--app-action)' }}
          >
            <CalendarDays className="h-4 w-4" />
            {m.home.planWeek}
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {schedule.days.map((day) => {
            const tplForDay = day.templateId
              ? templates.find((t) => t.id === day.templateId)
              : undefined;
            const shortCode =
              day.templateCode || tplForDay
                ? getTemplateShortCode(
                    tplForDay?.code ?? day.templateCode,
                    tplForDay?.shortCode,
                  )
                : null;
            const isHighlighted = day.status === 'due_today' || day.isToday;

            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setWeekPlannerOpen(true)}
                aria-label={
                  language === 'en'
                    ? `Open ${day.longLabel} in week planner`
                    : `${day.longLabel} in der Wochenplanung öffnen`
                }
                className={`flex flex-col items-center py-1.5 rounded-[16px] transition-colors active:scale-95 ${
                  day.status === 'due_today'
                    ? 'bg-white/[0.10] ring-1 ring-white/[0.16]'
                    : day.isToday
                      ? 'bg-white/[0.06]'
                      : 'active:bg-white/[0.05]'
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    isHighlighted ? 'text-white' : 'text-ink-secondary'
                  }`}
                >
                  {language === 'en'
                    ? ({ Mo: 'Mon', Di: 'Tue', Mi: 'Wed', Do: 'Thu', Fr: 'Fri', Sa: 'Sat', So: 'Sun' }[
                        day.shortLabel
                      ] ?? day.shortLabel)
                    : day.shortLabel}
                </span>
                <span
                  className={`mt-0.5 text-[13px] font-semibold tabular-nums ${
                    isHighlighted ? 'text-white' : 'text-white/75'
                  }`}
                >
                  {day.dayOfMonth}
                </span>
                <div className="mt-1 flex h-6 w-6 items-center justify-center rounded-full">
                  {day.status === 'completed' ? (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-green text-black">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : day.status === 'due_today' || day.status === 'planned' ? (
                    <span
                      className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold tabular-nums"
                      style={{
                        backgroundColor: 'rgba(var(--app-action-rgb), 0.18)',
                        color: 'var(--app-action)',
                      }}
                    >
                      {shortCode ?? '•'}
                    </span>
                  ) : (
                    <span className="text-[12px] text-ink-tertiary">·</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="border-t border-white/[0.07] pt-2.5 text-[12px] leading-relaxed text-ink-secondary">
          <strong className="font-medium text-white/90">
            {schedule.todayMode === 'training_due' && activeTemplate
              ? language === 'en'
                ? `Up today: ${localizeTemplateText(activeTemplate.code, language)}`
                : `Heute dran: ${localizeTemplateText(activeTemplate.code, language)}`
              : schedule.headline}
          </strong>
          {schedule.subline ? ` · ${schedule.subline}` : ''}
        </div>
        {undoShiftSnapshot && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-[12px]" role="status">
            <span className="text-ink-secondary truncate">
              {undoShiftSnapshot.label ??
                (language === 'en' ? 'Session shifted' : 'Termin verschoben')}
            </span>
            <button
              type="button"
              onClick={() => void handleUndoShift()}
              className="inline-flex shrink-0 items-center gap-1 font-semibold active:opacity-70"
              style={{ color: 'var(--app-action)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {m.home.undo}
            </button>
          </div>
        )}
        {activePlan?.activeBlock?.status === 'active' && blockEvaluation && (
          <button
            type="button"
            onClick={() => {
              haptics.selection();
              setBlockSheetOpen(true);
            }}
            className="w-full min-h-11 -mb-1 border-t border-white/[0.07] pt-2.5 flex items-center justify-between gap-2 text-left text-[12px] active:opacity-75 transition-opacity"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Layers
                className="h-3.5 w-3.5 shrink-0"
                style={{
                  color:
                    activePlan.activeBlock.currentPhase === 'deload'
                      ? '#FF9F0A'
                      : 'var(--app-action)',
                }}
              />
              <span className="text-white/90 font-medium truncate">
                {activePlan.activeBlock.name}
              </span>
              <span className="text-ink-secondary tabular-nums shrink-0">
                ·{' '}
                {activePlan.activeBlock.currentPhase === 'deload'
                  ? `${blockEvaluation.progress.deloadCompletedSessions}/${blockEvaluation.progress.deloadTargetSessions} ${
                      language === 'en' ? 'recovery' : 'Erholung'
                    }`
                  : `${blockEvaluation.progress.completedSessions}/${blockEvaluation.progress.targetSessions}`}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              {blockEvaluation.proposal ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                  style={{
                    backgroundColor:
                      blockEvaluation.proposal.kind === 'deload_suggestion'
                        ? 'rgba(255, 159, 10, 0.18)'
                        : blockEvaluation.proposal.kind === 'block_complete'
                          ? 'rgba(48, 209, 88, 0.18)'
                          : 'rgba(var(--app-action-rgb), 0.18)',
                    color:
                      blockEvaluation.proposal.kind === 'deload_suggestion'
                        ? '#FF9F0A'
                        : blockEvaluation.proposal.kind === 'block_complete'
                          ? '#30D158'
                          : 'var(--app-action)',
                  }}
                >
                  {blockEvaluation.proposal.kind === 'block_complete'
                    ? language === 'en'
                      ? 'Complete'
                      : 'Ziel erreicht'
                    : language === 'en'
                      ? 'Preview'
                      : 'Vorschau'}
                </span>
              ) : (
                <span className="text-ink-tertiary">
                  {blockPhaseLabel(activePlan.activeBlock.currentPhase, language)}
                </span>
              )}
              <ChevronRight className="h-3.5 w-3.5 text-ink-tertiary" />
            </span>
          </button>
        )}
      </section>

      {/* iPhone Safari Homescreen hint */}
      {showInstallHint && (
        <div className="apple-surface rounded-[22px] p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Share className="mt-0.5 h-4 w-4 text-app-action shrink-0" strokeWidth={2} />
            <div>
              <p className="text-[14px] font-medium text-white">
                {language === 'en'
                  ? 'Add to your iPhone Home Screen'
                  : 'Als App auf dein iPhone legen'}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                {language === 'en' ? (
                  <>
                    In Safari, tap <span className="text-white">Share</span> →{' '}
                    <span className="text-white">“Add to Home Screen”</span>.
                  </>
                ) : (
                  <>
                    In Safari unten auf <span className="text-white">Teilen</span> →{' '}
                    <span className="text-white">„Zum Home-Bildschirm“</span> tippen.
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              db.settings.update('app', { installHintDismissed: true })
            }
            aria-label={language === 'en' ? 'Dismiss notice' : 'Hinweis ausblenden'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-ink-secondary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Zentrale Coach-Insight (max. 1 ruhiger Impuls) */}
      {coachInsight && (
        <section className="apple-surface rounded-[22px] p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-white">
                {coachInsight.headline}
              </p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-secondary">
                {coachInsight.body}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            {(() => {
              const swapTarget =
                timeRecovery.suggestedTemplate ??
                (coachInsight.suggestedTemplateId
                  ? sortedTemplates.find((t) => t.id === coachInsight.suggestedTemplateId)
                  : undefined);
              const validSwapTarget =
                swapTarget && swapTarget.id !== activeTemplate?.id ? swapTarget : undefined;
              const canShowAction =
                Boolean(coachInsight.action) &&
                (coachInsight.action !== 'swap' || Boolean(validSwapTarget));
              if (!canShowAction) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (coachInsight.action === 'low_sleep') {
                      setSessionMode('low_sleep');
                    } else if (coachInsight.action === 'open_plan') {
                      setWeekPlannerOpen(true);
                    } else if (coachInsight.action === 'swap' && validSwapTarget) {
                      void handleSelectTemplateForToday(validSwapTarget.id, false);
                    }
                  }}
                  className="rounded-full px-3 py-1.5 text-[12px] font-semibold text-white active:opacity-70"
                  style={{ backgroundColor: 'rgba(var(--app-action-rgb), 0.16)' }}
                >
                  {coachInsight.actionLabel ?? (language === 'en' ? 'Ok' : 'Ok')}
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => {
                dismissCoachInsight(coachInsight.kind);
                setCoachDismissed((d) => ({ ...d, [coachInsight.kind]: now.getTime() }));
              }}
              className="text-[12px] font-medium text-ink-secondary active:text-white"
            >
              {language === 'en' ? 'Dismiss' : m.common.hide}
            </button>
          </div>
        </section>
      )}

      {/* LIVE SESSION CARD (replaces Hero Card while a workout is minimized) */}
      {activeWorkout && onResumeWorkout ? (
        (() => {
          const runningTemplate = templates.find(
            (t) => t.id === activeWorkout.templateId,
          );
          const doneSets = activeWorkout.exercises.reduce(
            (sum, ex) => sum + ex.sets.filter((s) => s.completed && isWorking(s)).length,
            0,
          );
          const totalSets = activeWorkout.exercises.reduce(
            (sum, ex) => sum + ex.sets.filter(isWorking).length,
            0,
          );
          const currentEx =
            activeWorkout.exercises[activeWorkout.currentExerciseIndex];
          const currentExName = currentEx
            ? localizeExerciseName(
                currentEx.exerciseId,
                exercisesMap.get(currentEx.exerciseId)?.name ?? currentEx.exerciseId,
                language,
              )
            : undefined;

          return (
            <section
              className="apple-surface rounded-[28px] p-5 space-y-4 cascade-3"
              style={{
                backgroundImage:
                  'radial-gradient(120% 90% at 100% 0%, rgba(48, 209, 88, 0.14), transparent 62%)',
              }}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent-green">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-green opacity-60" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-green" />
                    </span>
                    {m.home.liveRunning}
                  </span>
                  <span className="text-[12px] font-medium text-ink-secondary tabular-nums">
                    {doneSets}/{totalSets} {m.common.setPlural}
                  </span>
                </div>

                <h2 className="pt-0.5 text-[24px] font-bold tracking-[-0.03em] text-white leading-tight">
                  {runningTemplate
                    ? localizeTemplateText(runningTemplate.code, language)
                    : m.home.liveRunning}
                </h2>
                {currentExName && (
                  <p className="text-[13px] text-ink-secondary truncate">
                    {m.home.currentExercise}: {currentExName}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onResumeWorkout}
                className="w-full h-[50px] rounded-full bg-accent-green text-[15px] font-semibold text-black flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(48,209,88,0.22)] active:scale-[0.98] transition-transform"
              >
                <Play className="h-4 w-4 fill-current" />
                {m.home.resume}
              </button>
            </section>
          );
        })()
      ) : activeTemplate ? (
        <section
          className="apple-surface rounded-[28px] p-5 space-y-4 cascade-3"
          style={{
            backgroundImage: isRestOrDoneMode
              ? 'linear-gradient(125deg, rgba(var(--app-action-rgb), 0.08), transparent 65%)'
              : heroRadial,
          }}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[12px] font-semibold uppercase tracking-[0.04em]"
                style={{
                  color:
                    schedule.todayMode === 'completed_today'
                      ? '#30D158'
                      : 'var(--app-action)',
                }}
              >
                {schedule.todayMode === 'completed_today'
                  ? language === 'en'
                    ? 'Done today'
                    : 'Heute erledigt'
                  : isRestOrDoneMode
                    ? schedule.todayMode === 'weekend_free'
                      ? language === 'en'
                        ? 'Weekend rest'
                        : 'Wochenend-Pause'
                      : language === 'en'
                        ? 'Recovery day'
                        : 'Regenerationstag'
                    : activeTemplate.id === settings.nextTemplateId
                      ? m.home.dueToday
                      : language === 'en'
                        ? 'Selected'
                        : 'Ausgewählt'}
              </span>

              <div className="flex items-center gap-2">
                {!isRestOrDoneMode && (
                  <button
                    type="button"
                    onClick={() => void handleDominoShiftToday()}
                    className="inline-flex min-h-[40px] -my-2 px-1.5 items-center gap-1.5 text-[13px] font-semibold active:opacity-70 transition-opacity"
                    style={{ color: 'var(--app-action)' }}
                  >
                    <CalendarRange className="h-3.5 w-3.5" />
                    {m.home.shift}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex min-h-[40px] -my-2 px-1.5 items-center gap-1 text-[13px] font-medium text-ink-secondary active:opacity-70 transition-opacity"
                >
                  {m.home.switchUnit}
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {isRestOrDoneMode && (
              <p className="text-[12.5px] text-ink-secondary">
                {m.home.nextSession} · {schedule.nextUpcomingDayLabel}
              </p>
            )}

            <h2 className="pt-0.5 text-[25px] font-bold tracking-[-0.03em] text-white leading-tight">
              {localizeTemplateText(activeTemplate.code, language)}
            </h2>
            {activeTemplate.title &&
              activeTemplate.title.trim() !== activeTemplate.code.trim() && (
                <p className="text-[13.5px] text-ink-secondary">
                  {localizeTemplateText(activeTemplate.title, language)}
                </p>
              )}

            {/* Compact Labor Metrics Strip */}
            {(() => {
              const shownEstimate = activeBudgetPlan?.estimate ?? personalEstimate;
              const planTargetSets = activeTemplate.slots.map((s) => s.targetSets);
              const totalSetsCount = activeBudgetPlan
                ? activeBudgetPlan.slots.reduce((sum, item) => sum + item.targetSets, 0)
                : activeTemplate.slots.reduce(
                    (sum, slot, index) =>
                      sum +
                      resolveSlotForSessionMode(slot, sessionMode, { index, planTargetSets })
                        .targetSets,
                    0,
                  );
              const exercisesCount = activeBudgetPlan
                ? activeBudgetPlan.slots.length
                : activeTemplate.slots.length;
              return (
                <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-secondary tabular-nums">
                  <button
                    type="button"
                    onClick={() => setBudgetSheetOpen(true)}
                    aria-label={
                      language === 'en'
                        ? 'Adjust session duration or time budget'
                        : 'Trainingsdauer prüfen oder Zeitbudget festlegen'
                    }
                    className={`inline-flex min-h-[44px] -my-2.5 items-center gap-1.5 rounded-full active:opacity-75 transition-opacity ${
                      activeBudgetPlan
                        ? activeBudgetPlan.fitsBudget
                          ? 'font-semibold'
                          : 'font-semibold text-status-warn'
                        : 'text-white/85'
                    }`}
                    style={
                      activeBudgetPlan && activeBudgetPlan.fitsBudget
                        ? { color: 'var(--app-action)' }
                        : undefined
                    }
                  >
                    <Clock3 className="h-3.5 w-3.5 opacity-85" />
                    <span>
                      {shownEstimate
                        ? formatDurationRange(
                            shownEstimate.minMinutes,
                            shownEstimate.maxMinutes,
                            language,
                          )
                        : `${activeTemplate.estimatedMinutes} ${m.common.minShort}`}
                    </span>
                    <ChevronDown className="h-3 w-3 opacity-65" />
                  </button>
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 opacity-80" />
                    {totalSetsCount} {m.common.setPlural}
                  </span>
                  <span>
                    {exercisesCount} {m.common.exercises}
                  </span>
                  {lastPerformedForTemplate && <span>· {lastPerformedForTemplate}</span>}
                </div>
              );
            })()}
          </div>

          {/* 3-Way Labor Session Mode Selector with Sliding Pill */}
          <SlidingSegmentedControl
            index={sessionMode === 'low_sleep' ? 1 : sessionMode === 'express' ? 2 : 0}
            count={3}
            label="Trainingsmodus"
            role="group"
            className="relative grid grid-cols-3 rounded-full bg-black/50 p-1 border border-white/[0.08]"
            pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full"
            pillStyle={{
                backgroundColor:
                  sessionMode === 'low_sleep'
                    ? 'rgba(255, 159, 10, 0.20)'
                    : sessionMode === 'express'
                      ? 'rgba(var(--app-action-rgb), 0.22)'
                      : 'rgba(255, 255, 255, 0.14)',
                boxShadow:
                  sessionMode === 'normal'
                    ? 'inset 0 1px 0 rgba(255, 255, 255, 0.12)'
                    : undefined,
              }}>
            <button
              type="button"
              aria-pressed={sessionMode === 'normal'}
              onClick={() => setSessionMode('normal')}
              className={`relative z-10 min-h-[44px] rounded-full text-[12px] font-semibold transition-colors ${
                sessionMode === 'normal' ? 'text-white' : 'text-ink-secondary'
              }`}
            >
              {m.home.normal}
            </button>
            <button
              type="button"
              aria-pressed={sessionMode === 'low_sleep'}
              onClick={() => setSessionMode('low_sleep')}
              className={`relative z-10 min-h-[44px] rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                sessionMode === 'low_sleep'
                  ? 'text-status-warn'
                  : 'text-ink-secondary'
              }`}
            >
              <Moon className="h-3 w-3" />
              {m.home.lowSleep}
            </button>
            <button
              type="button"
              aria-pressed={sessionMode === 'express'}
              onClick={() => setSessionMode('express')}
              className={`relative z-10 min-h-[44px] rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                sessionMode === 'express'
                  ? 'text-white'
                  : 'text-ink-secondary'
              }`}
              style={
                sessionMode === 'express'
                  ? { color: 'var(--app-action)' }
                  : undefined
              }
            >
              <Zap className="h-3 w-3" />
              {m.home.express}
            </button>
          </SlidingSegmentedControl>

          {sessionMode === 'low_sleep' && !activeBudgetPlan && (
            <p className="text-[13px] leading-snug text-ink-secondary">{m.home.lowSleepHint}</p>
          )}
          {sessionMode === 'express' && !activeBudgetPlan && (
            <div className="flex items-center justify-between gap-2 text-[12.5px] text-ink-secondary">
              <span className="leading-snug">
                {language === 'en'
                  ? 'Shorter rests & trimmed late sets.'
                  : 'Kürzere Pausen & gestraffte späte Sätze.'}
              </span>
              <button
                type="button"
                onClick={() => setBudgetSheetOpen(true)}
                className="inline-flex min-h-[44px] -my-2.5 shrink-0 items-center font-semibold active:opacity-75"
                style={{ color: 'var(--app-action)' }}
              >
                {language === 'en' ? 'Set budget' : 'Zeitbudget'}
              </button>
            </div>
          )}
          {activeBudgetPlan && (
            <div
              className={`rounded-2xl px-3 py-2 flex items-center justify-between gap-2 border ${
                activeBudgetPlan.fitsBudget
                  ? 'bg-black/35 border-white/[0.08]'
                  : 'bg-status-warn/10 border-status-warn/25'
              }`}
            >
              <button
                type="button"
                onClick={() => setBudgetSheetOpen(true)}
                className="min-w-0 flex-1 min-h-[36px] text-left active:opacity-75"
              >
                <p
                  className={`text-[12.5px] font-semibold truncate ${
                    activeBudgetPlan.fitsBudget ? 'text-white' : 'text-status-warn'
                  }`}
                >
                  {language === 'en'
                    ? `Time budget ${activeBudgetPlan.budgetMinutes} min${activeBudgetPlan.fitsBudget ? '' : ` · min. ~${activeBudgetPlan.minFeasibleMinutes} min`}`
                    : `Zeitbudget ${activeBudgetPlan.budgetMinutes} Min.${activeBudgetPlan.fitsBudget ? '' : ` · mind. ~${activeBudgetPlan.minFeasibleMinutes} Min.`}`}
                </p>
                <p className="text-[11.5px] text-ink-secondary truncate">
                  {activeBudgetPlan.summaryChanges.slice(0, 2).join(' · ')}
                </p>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setBudgetSheetOpen(true)}
                  className="min-h-[44px] -my-2 px-2 text-[12px] font-semibold active:opacity-75"
                  style={{ color: 'var(--app-action)' }}
                >
                  {m.common.change}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setSessionTimeBudget(null);
                  }}
                  aria-label={language === 'en' ? 'Clear time budget' : 'Zeitbudget zurücksetzen'}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.07] text-ink-secondary active:bg-white/[0.15]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Optional Comeback Mode (>= 10 days break) */}
          {comebackInfo.isComeback && (
            <button
              type="button"
              onClick={() => setComebackEnabled(!isComebackActive)}
              className="w-full rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-left transition-colors border border-white/[0.06]"
              style={{
                backgroundColor: isComebackActive
                  ? 'rgba(var(--app-action-rgb), 0.15)'
                  : 'rgba(0, 0, 0, 0.35)',
              }}
            >
              <div className="flex items-center gap-2">
                <Sparkles
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--app-action)' }}
                />
                <div>
                  <p className="text-[13px] font-medium text-white">{m.home.comebackTitle}</p>
                  <p className="text-[11px] text-ink-secondary">
                    {language === 'en'
                      ? `After ${comebackInfo.daysPaused} days off · optional`
                      : `Nach ${comebackInfo.daysPaused} Tagen Pause · optional`}
                  </p>
                </div>
              </div>
              <span
                className="text-[12px] font-semibold"
                style={{ color: 'var(--app-action)' }}
              >
                {isComebackActive ? m.home.comebackActive : m.home.comebackOff}
              </span>
            </button>
          )}

          {/* Time-Aware Systemic Recovery Note (< 18h since last session, non-blocking) */}
          {timeRecovery.kind === 'too_soon_after_session' && (
            <div className="rounded-2xl bg-black/40 px-3.5 py-2.5 flex items-start gap-2.5">
              <Clock className="h-4 w-4 text-status-warn shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-white">{timeRecovery.headline}</p>
                <p className="text-[11px] text-ink-secondary leading-snug mt-0.5">
                  {timeRecovery.detail}
                </p>
              </div>
            </div>
          )}


          {/* Primary CTA */}
          {isRestOrDoneMode ? (
            <button
              type="button"
              onClick={() => setForcePullForward(true)}
              className="w-full h-[50px] rounded-full bg-white/[0.11] border border-white/[0.12] text-[15px] font-semibold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              <Play className="h-4 w-4 fill-current" />
              {m.home.pullForward}
            </button>
          ) : (
            <DockedWorkoutAction onClick={handleStart} context={localizeTemplateText(activeTemplate.code, language)}>
              <Play className="h-4 w-4 fill-current" />
              {m.home.startTraining}
            </DockedWorkoutAction>
          )}

          {/* Today Targets in Reach */}
          {!isRestOrDoneMode && todayMissions.length > 0 && (
            <div className="rounded-2xl bg-black/35 border border-white/[0.06] px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white/90">
                <Target className="h-3.5 w-3.5 text-accent-green" />
                {m.home.inReach}
              </div>
              {todayMissions.map((mission) => (
                <div
                  key={mission.exerciseId}
                  className="flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <p className="text-ink-secondary truncate">
                      {localizeExerciseName(mission.exerciseId, mission.exerciseName, language)}
                    </p>
                    <p className="text-[10.5px] text-ink-tertiary truncate">{mission.detail}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      mission.accent === 'green'
                        ? 'bg-accent-green/15 text-accent-green'
                        : 'bg-[#32ADE6]/15 text-[#5AC8FA]'
                    }`}
                  >
                    {mission.tag}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Labor-Style Exercise Preview (initial 3 + expandable) */}
          <div className="space-y-1">
            {(() => {
              const planTargetSets = activeTemplate.slots.map((s) => s.targetSets);
              const previewItems = activeBudgetPlan
                ? activeBudgetPlan.slots.map((item) => ({
                    slot: item.slot,
                    setsCount: item.targetSets,
                    supersetWithNext: item.supersetWithNext,
                  }))
                : activeTemplate.slots.map((slot, index) => ({
                    slot,
                    setsCount: resolveSlotForSessionMode(slot, sessionMode, {
                      index,
                      planTargetSets,
                    }).targetSets,
                    supersetWithNext: Boolean(slot.supersetWithNext),
                  }));
              const rows = previewItems.map((item, idx) => {
                const { slot, setsCount, supersetWithNext } = item;
                const ex = exercisesMap.get(slot.primaryExerciseId);

                return (
                  <div
                    key={slot.slotId}
                    className="py-2.5 flex items-center justify-between gap-2 text-[13.5px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-4 text-[12px] font-medium text-ink-tertiary tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-white/95 truncate">
                        {localizeExerciseName(
                          slot.primaryExerciseId,
                          ex?.name ?? slot.primaryExerciseId,
                          language,
                        )}
                      </span>
                      {supersetWithNext && (
                        <span
                          className="shrink-0 text-[11px] font-semibold text-ink-tertiary"
                          title={language === 'en' ? 'Superset' : 'Supersatz'}
                        >
                          ⇄
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                      {setsCount} × {slot.minReps}–{slot.maxReps}
                    </span>
                  </div>
                );
              });
              const activeCardioBlocks = activeBudgetPlan
                ? activeBudgetPlan.cardioBlocks
                : activeTemplate.cardioBlocks ?? [];

              return (
                <>
                  <div className="divide-y divide-white/[0.06]">
                    {rows.slice(0, 3)}
                    {rows.length > 3 && (
                      <MotionDisclosure open={exercisePreviewExpanded}>
                        <div className="divide-y divide-white/[0.06]">{rows.slice(3)}</div>
                      </MotionDisclosure>
                    )}
                  </div>
                  {rows.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setExercisePreviewExpanded((expanded) => !expanded)}
                      aria-expanded={exercisePreviewExpanded}
                      className="inline-flex min-h-10 items-center gap-1.5 text-[12.5px] font-medium text-ink-secondary active:opacity-75"
                    >
                      {exercisePreviewExpanded
                        ? m.home.showLess
                        : `${m.home.showMore} (${rows.length - 3})`}
                      {exercisePreviewExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  {activeBudgetPlan && activeBudgetPlan.omittedSlots.length > 0 && (
                    <p className="pt-1 text-[11.5px] text-ink-tertiary leading-snug">
                      {language === 'en' ? 'Skipped today (plan unchanged): ' : 'Heute ausgelassen (Plan unverändert): '}
                      {activeBudgetPlan.omittedSlots
                        .map((o) =>
                          localizeExerciseName(
                            o.slot.primaryExerciseId,
                            exercisesMap.get(o.slot.primaryExerciseId)?.name ??
                              o.slot.primaryExerciseId,
                            language,
                          ),
                        )
                        .join(', ')}
                    </p>
                  )}
                  {activeCardioBlocks.length > 0 && (
                    <div className="pt-1.5 flex flex-wrap gap-1.5">
                      {activeCardioBlocks.map((cb) => (
                        <span
                          key={cb.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-white/85"
                        >
                          <Activity className="h-3 w-3 shrink-0" style={{ color: 'var(--app-action)' }} />
                          {formatCardioBrief(cb, language)}
                        </span>
                      ))}
                    </div>
                  )}
                  {activeBudgetPlan?.cardioOmitted && (
                    <p className="pt-1 text-[11.5px] text-ink-tertiary">
                      {language === 'en'
                        ? 'Planned cardio skipped today.'
                        : 'Geplantes Cardio heute ausgelassen.'}
                    </p>
                  )}
                </>
              );
            })()}
          </div>

        </section>
      ) : null}

      {/* Kompakter Körper-Check-In (ruhig, eine Zeile) */}
      <button
        type="button"
        onClick={() => setCheckInOpen(true)}
        className="apple-surface w-full rounded-[20px] px-4 min-h-11 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cascade-4"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Scale className="h-4 w-4 text-ink-secondary shrink-0" />
          <span className="text-[14px] font-medium text-white truncate">
            {m.home.bodyCheckIn}
          </span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          <span className="text-[13px] text-ink-secondary tabular-nums">
            {hideWeight ? '•••' : weights.latest ? `${formatWeight(weights.latest.weightKg)} ${massUnit}` : language === 'en' ? 'Log' : 'Eintragen'}
          </span>
          <ChevronRight className="h-4 w-4 text-ink-secondary" />
        </span>
      </button>

      <SupplementRoutine placement="home" lang={language} />

      {/* Körper-Check-In Sheet */}
      <ModalSheet
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        title={m.home.bodyCheckIn}
      >
        <div className="space-y-3 pb-2">
          <div className="divide-y divide-white/[0.06]">
            <button
              type="button"
              onClick={() => setPadTarget('weight')}
              className="w-full min-h-11 flex items-center justify-between text-left active:opacity-75"
            >
              <span className="flex flex-col gap-1 py-1">
                <span className="text-[13px] text-ink-secondary">{language === 'en' ? 'Body weight' : 'Körpergewicht'}</span>
                <span className="text-[15px] font-medium text-white tabular-nums">{weights.label ?? m.home.logValue}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-secondary" />
            </button>

            <button
              type="button"
              onClick={() => setPadTarget(focusMeasure)}
              className="w-full min-h-11 flex items-center justify-between text-left active:opacity-75"
            >
              <span className="text-[14px] text-ink-secondary">
                {getMeasureLabel(focusMeasure, language)} ({m.home.everyTwoToFourWeeks})
              </span>
              <span className="text-[16px] font-semibold text-white tabular-nums">
                {(focusMeasure === 'waist'
                  ? todayMetric?.waistCm
                  : todayMetric?.extraMeasures?.[focusMeasure])
                  ? `${numberText(
                      (focusMeasure === 'waist'
                        ? todayMetric?.waistCm
                        : todayMetric?.extraMeasures?.[focusMeasure])!,
                    )} cm`
                  : latestFocusMeasureVal
                    ? `${numberText(latestFocusMeasureVal)} cm`
                    : focusMeasure === 'waist' && waistSummary.latestWaistCm
                      ? `${numberText(waistSummary.latestWaistCm)} cm`
                      : m.home.logValue}
              </span>
            </button>

            {showDedicatedHipRow && (
              <button
                type="button"
                onClick={() => setPadTarget('hip')}
                className="w-full min-h-11 flex items-center justify-between text-left active:opacity-75"
              >
                <span className="text-[14px] text-ink-secondary">
                  {getMeasureLabel('hip', language)}{' '}
                  <span className="text-ink-tertiary">({m.common.optional})</span>
                </span>
                <span className="text-[16px] font-semibold text-white tabular-nums">
                  {todayMetric?.extraMeasures?.hip
                    ? `${numberText(todayMetric.extraMeasures.hip)} cm`
                    : latestMeasureValue('hip')
                      ? `${numberText(latestMeasureValue('hip')!)} cm`
                      : m.home.logValue}
                </span>
              </button>
            )}
          </div>

          <MotionDetails
            className="rounded-2xl bg-white/[0.03] border border-white/[0.07]"
            summaryClassName="flex items-center justify-between w-full cursor-pointer list-none px-3.5 py-2.5 text-[13.5px] font-medium text-ink-secondary hover:text-white transition"
            summary={<>
              <span>{m.home.moreMeasuresOptional}</span>
              <ChevronDown className="h-4 w-4 text-ink-tertiary motion-details-chevron" />
            </>}
          >
            <div className="px-3.5 pb-1 divide-y divide-white/[0.06]">
              {optionalCheckInMeasures.map((mKey) => {
                const todayVal =
                  mKey === 'waist' ? todayMetric?.waistCm : todayMetric?.extraMeasures?.[mKey];
                const latestVal = latestMeasureValue(mKey);
                return (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => setPadTarget(mKey)}
                    className="w-full min-h-11 flex items-center justify-between text-left active:opacity-75"
                  >
                    <span className="text-[14px] text-ink-secondary">
                      {getMeasureLabel(mKey, language)}
                    </span>
                    <span className="text-[15px] font-semibold text-white tabular-nums">
                      {todayVal
                        ? `${numberText(todayVal)} cm`
                        : latestVal
                          ? `${numberText(latestVal)} cm`
                          : m.home.logValue}
                    </span>
                  </button>
                );
              })}
            </div>
          </MotionDetails>
        </div>
      </ModalSheet>

      {/* Template Switcher Modal (live syncs weekly queue & calendar!) */}
      <ModalSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={language === 'en' ? 'Choose workout session' : 'Trainingseinheit wählen'}
        subtitle={
          language === 'en'
            ? 'Your weekly schedule updates automatically and shifts the replaced session to the next day.'
            : 'Der Kalender oben passt sich sofort an und schiebt die verdrängte Einheit auf den nächsten Trainingstag.'
        }
      >
        <div className="space-y-2 pb-2">
          {sortedTemplates.map((tpl) => {
            const isSelected = activeTemplate?.id === tpl.id;
            const queueIdx = schedule.templateQueue.indexOf(tpl.id);
            const tplEst = estimatePersonalWorkoutDuration({
              template: tpl,
              sessionMode,
              exercisesMap,
              logs,
              templates: sortedTemplates,
              profileId: activeProfile?.id ?? settings.activeProfileId,
              nowMs: now.getTime(),
            });
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  void handleSelectTemplateForToday(tpl.id, true);
                  setPickerOpen(false);
                }}
                className="w-full rounded-2xl p-3.5 text-left flex items-center justify-between gap-2 transition-colors"
                style={{
                  backgroundColor: isSelected
                    ? 'rgba(var(--app-action-rgb), 0.15)'
                    : 'rgba(255, 255, 255, 0.06)',
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-white truncate">
                      {localizeTemplateText(tpl.code, language)}
                    </span>
                    {queueIdx === 0 && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0"
                        style={{
                          backgroundColor: 'rgba(var(--app-action-rgb), 0.2)',
                          color: 'var(--app-action)',
                        }}
                      >
                        {language === 'en' ? 'Up next' : 'Dran'}
                      </span>
                    )}
                    {queueIdx === 1 && (
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-ink-secondary shrink-0">
                        {language === 'en' ? 'After' : 'Danach'}
                      </span>
                    )}
                  </div>
                  {tpl.title && tpl.title.trim() !== tpl.code.trim() && (
                    <p className="text-[13px] text-ink-secondary truncate">
                      {localizeTemplateText(tpl.title, language)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[12px] text-ink-secondary tabular-nums">
                    {formatDurationRange(tplEst.minMinutes, tplEst.maxMinutes, language)}
                  </span>
                  {isSelected && <Check className="h-5 w-5" style={{ color: 'var(--app-action)' }} />}
                </div>
              </button>
            );
          })}
        </div>
      </ModalSheet>

      {/* Minimal Native-Apple "Woche planen" Sheet */}
      <ModalSheet
        open={weekPlannerOpen}
        onClose={() => setWeekPlannerOpen(false)}
        title={m.home.planWeek}
      >
        <div className="space-y-5 pb-1">
          {/* 7 Circular Apple Clock-Style Day Toggles */}
          <div className="space-y-3">
            <div className="grid grid-cols-7 gap-1">
              {schedule.days.map((day) => {
                const isCompleted = day.status === 'completed';
                const isActive =
                  day.status === 'due_today' || day.status === 'planned';
                const disabled = day.isPast || isCompleted;

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleToggleDayInWeek(day.dateKey)}
                    className="flex flex-col items-center gap-1.5 py-0.5 active:scale-95 transition-transform disabled:active:scale-100"
                  >
                    <span
                      className={`text-[11px] font-medium ${
                        day.isToday
                          ? 'text-white'
                          : disabled
                            ? 'text-ink-tertiary/60'
                            : 'text-ink-secondary'
                      }`}
                    >
                      {language === 'en'
                        ? ({ Mo: 'Mon', Di: 'Tue', Mi: 'Wed', Do: 'Thu', Fr: 'Fri', Sa: 'Sat', So: 'Sun' }[
                            day.shortLabel
                          ] ?? day.shortLabel)
                        : day.shortLabel}
                    </span>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums transition-colors ${
                        isCompleted
                          ? 'bg-accent-green/20 text-accent-green'
                          : isActive
                            ? 'bg-white text-black'
                            : disabled
                              ? 'text-ink-tertiary/45'
                              : 'bg-white/[0.07] text-white/75'
                      } ${
                        !isActive && !isCompleted && !disabled &&
                        settings.preferredFreeWeekdays?.includes(day.weekday)
                          ? 'border border-dashed border-white/35'
                          : ''
                      }`}
                    >
                      {isCompleted ? (
                        <Check className="h-4 w-4" strokeWidth={2.5} />
                      ) : (
                        day.dayOfMonth
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quiet Typographic Balance Line (only surfaces action if unbalanced) */}
            {schedule.balance.isBalanced ? (
              <p className="text-center text-[12px] text-ink-secondary tabular-nums">
                {schedule.balance.totalSessions === 0
                  ? language === 'en'
                    ? 'No sessions planned · tap days above'
                    : 'Keine Einheiten geplant · Tage oben antippen'
                  : language === 'en'
                    ? `${schedule.balance.totalSessions} ${schedule.balance.totalSessions === 1 ? 'session' : 'sessions'} · ${schedule.balance.torsoCount}× upper, ${schedule.balance.limbsCount}× lower`
                    : `${schedule.balance.totalSessions} ${
                        schedule.balance.totalSessions === 1
                          ? 'Einheit'
                          : 'Einheiten'
                      } · ${schedule.balance.torsoCount}× Oberkörper, ${
                        schedule.balance.limbsCount
                      }× Unterkörper`}
              </p>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-black/40 px-3.5 py-2.5">
                <p className="text-[12px] text-status-warn leading-snug">
                  {schedule.balance.hasBackToBackSameCategory
                    ? language === 'en'
                      ? 'Same muscle group on 2 consecutive days'
                      : 'Gleiche Muskelgruppe an 2 Tagen in Folge'
                    : language === 'en'
                      ? `${schedule.balance.torsoCount}× upper vs. ${schedule.balance.limbsCount}× lower`
                      : `${schedule.balance.torsoCount}× Oberkörper vs. ${schedule.balance.limbsCount}× Unterkörper`}
                </p>
                {autoBalanceResult.changed && (
                  <button
                    type="button"
                    onClick={() => void handleAutoBalanceWeek()}
                    className="shrink-0 text-[12px] font-semibold text-white active:opacity-70"
                  >
                    {language === 'en' ? 'Auto-balance' : 'Ausbalancieren'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Clean Apple Inset-Grouped Day List with Segmented Controls */}
          {undoShiftSnapshot && (
            <div
              role="status"
              className="rounded-2xl bg-black/45 border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px]"
            >
              <span className="text-ink-secondary truncate">
                {undoShiftSnapshot.label ??
                  (language === 'en' ? 'Session shifted' : 'Termin verschoben')}
              </span>
              <button
                type="button"
                onClick={() => void handleUndoShift()}
                className="inline-flex shrink-0 items-center gap-1 font-semibold active:opacity-70"
                style={{ color: 'var(--app-action)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {m.home.undo}
              </button>
            </div>
          )}

          {schedule.days.some(
            (d) =>
              d.status === 'completed' ||
              d.status === 'due_today' ||
              d.status === 'planned',
          ) && (
            <div className="rounded-[20px] bg-[#1C1C1F] divide-y divide-white/[0.06]">
              {schedule.days
                .filter(
                  (d) =>
                    d.status === 'completed' ||
                    d.status === 'due_today' ||
                    d.status === 'planned',
                )
                .map((day) => {
                  const isCompleted = day.status === 'completed';

                  return (
                    <div
                      key={day.dateKey}
                      className="px-3.5 py-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-white truncate">
                          {day.longLabel}
                          {day.isToday && (
                            <span className="text-[12px] font-normal text-ink-secondary">
                              {' '}
                              · {language === 'en' ? 'Today' : 'Heute'}
                            </span>
                          )}
                        </p>
                      </div>

                      {isCompleted ? (
                        <span className="text-[12px] font-medium text-accent-green shrink-0">
                          {day.templateCode ?? (language === 'en' ? 'Done' : 'Erledigt')} ✓
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!day.isPast && (
                            <div className="relative inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.06] border border-white/[0.08] px-2 text-[11px] font-medium text-ink-secondary">
                              <span>→</span>
                              <select
                                aria-label={
                                  language === 'en'
                                    ? `Move ${day.longLabel} to another day`
                                    : `${day.longLabel} verschieben`
                                }
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    void handleMoveSessionInWeek(day.dateKey, e.target.value);
                                  }
                                }}
                                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                              >
                                <option value="">
                                  {language === 'en' ? 'Move to…' : 'Verschieben nach…'}
                                </option>
                                {schedule.days
                                  .filter(
                                    (target) =>
                                      target.dateKey !== day.dateKey &&
                                      !target.isPast &&
                                      target.status !== 'completed',
                                  )
                                  .map((target) => {
                                    const occupied =
                                      target.status === 'due_today' ||
                                      target.status === 'planned';
                                    return (
                                      <option
                                        key={target.dateKey}
                                        value={target.dateKey}
                                        className="bg-[#18181b] text-white"
                                      >
                                        {target.longLabel}
                                        {occupied
                                          ? language === 'en'
                                            ? ' (replace for this week)'
                                            : ' (für diese Woche ersetzen)'
                                          : ''}
                                      </option>
                                    );
                                  })}
                              </select>
                            </div>
                          )}
                          {sortedTemplates.length >= 5 ? (
                            <div className="relative inline-flex h-8 max-w-[152px] items-center gap-1.5 rounded-full bg-black/50 border border-white/[0.09] px-3 shrink-0">
                              <span className="text-[12px] font-semibold text-white truncate">
                                {(() => {
                                  const currentOpt =
                                    sortedTemplates.find((t) => t.id === day.templateId) ??
                                    sortedTemplates[0];
                                  return currentOpt
                                    ? localizeTemplateText(currentOpt.code, language)
                                    : '•';
                                })()}
                              </span>
                              <ChevronDown className="h-3.5 w-3.5 text-ink-secondary shrink-0" />
                              <select
                                aria-label={`${day.longLabel} ${
                                  language === 'en' ? 'workout' : 'Einheit'
                                }`}
                                value={day.templateId ?? sortedTemplates[0]?.id ?? ''}
                                onChange={(e) =>
                                  void handleSetDayTemplateInWeek(
                                    day.dateKey,
                                    e.target.value,
                                  )
                                }
                                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-[16px]"
                              >
                                {sortedTemplates.map((opt) => (
                                  <option
                                    key={opt.id}
                                    value={opt.id}
                                    className="bg-[#18181b] text-white"
                                  >
                                    {localizeTemplateText(opt.code, language)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div className="flex items-center rounded-full bg-black/50 p-0.5 shrink-0">
                              {sortedTemplates.map((opt) => {
                                const codeShort = getTemplateShortCode(opt.code, opt.shortCode);
                                const isChosen = day.templateId === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      void handleSetDayTemplateInWeek(
                                        day.dateKey,
                                        opt.id,
                                      )
                                    }
                                    className={`h-7 min-w-[34px] px-2 rounded-full text-[11px] font-semibold tabular-nums transition-colors ${
                                      isChosen
                                        ? 'bg-[#323236] text-white shadow-sm'
                                        : 'text-ink-secondary active:text-white'
                                    }`}
                                  >
                                    {codeShort}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}

          <PreferredFreeDaysDetails
            className="rounded-[20px] bg-[#1C1C1F]"
            value={settings.preferredFreeWeekdays}
            isEn={language === 'en'}
            title={language === 'en' ? 'Preferred free days' : 'Bevorzugt freie Tage'}
            subtitle={
              language === 'en'
                ? 'For shifting & balancing · change anytime'
                : 'Für Verschieben & Ausbalancieren · jederzeit änderbar'
            }
            hint={
              language === 'en'
                ? 'Kept free when shifting if possible, still selectable above in the planner.'
                : 'Bleiben beim Verschieben möglichst frei, oben im Planer aber jederzeit wählbar.'
            }
            onChange={(next) => {
              void db.settings.update('app', { preferredFreeWeekdays: next });
              void mirrorScheduleStateToActivePlan({ preferredFreeWeekdays: next });
            }}
          />

          {/* Subtle Apple Sheet Footer Actions */}
          {(currentOpenDateKeys.includes(todayKey) ||
            schedule.hasCustomWeekOverride) && (
            <div className="flex items-center justify-between px-1 pt-0.5">
              {currentOpenDateKeys.includes(todayKey) && !todayIsSunday ? (
                <button
                  type="button"
                  onClick={() => void handleDominoShiftToday()}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-app-action active:opacity-70"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  {language === 'en' ? 'Move today to tomorrow' : 'Heute auf morgen schieben'}
                </button>
              ) : (
                <span />
              )}

              {schedule.hasCustomWeekOverride && (
                <button
                  type="button"
                  onClick={() => void handleResetWeekToDefault()}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-secondary active:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {language === 'en' ? 'Reset' : 'Zurücksetzen'}
                </button>
              )}
            </div>
          )}
        </div>
      </ModalSheet>

      <NumberPadSheet
        open={padTarget !== null}
        title={
          padTarget === 'weight'
            ? m.home.morningWeightTitle
            : padTarget
              ? language === 'en'
                ? getMeasureLabel(padTarget, 'en')
                : `${CIRCUMFERENCE_META[padTarget].label} (${CIRCUMFERENCE_META[padTarget].tip})`
              : ''
        }
        unitLabel={padTarget === 'weight' ? 'kg' : 'cm'}
        initialValue={
          padTarget === 'weight'
            ? weights.latest?.weightKg ?? 80
            : padTarget
              ? (padTarget === 'waist'
                  ? todayMetric?.waistCm ?? waistSummary.latestWaistCm
                  : todayMetric?.extraMeasures?.[padTarget]) ??
                latestMeasureValue(padTarget) ??
                (padTarget === 'hip' ? 95 : padTarget === 'thigh' ? 56 : padTarget === 'arm' ? 32 : 85)
              : 85
        }
        quickAdds={padTarget === 'weight' ? [0.1, 0.5, 1] : [0.5, 1, 2]}
        onConfirm={(val) => {
          if (padTarget) {
            void handleSaveBodyMetric(padTarget, val);
          }
        }}
        onClose={() => setPadTarget(null)}
      />

      {/* Quiet standalone Cardio quick-log row */}
      <div className="flex flex-col items-center gap-1.5 pt-1">
        <button
          type="button"
          onClick={() => setCardioLogOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/[0.08] px-3.5 py-2 text-[12.5px] font-medium text-ink-secondary active:bg-white/[0.1] active:text-white transition-colors"
        >
          <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
          {language === 'en' ? 'Log cardio (optional)' : 'Cardio loggen (optional)'}
        </button>
        {cardioToast && (
          <p role="status" className="text-[12px] font-medium text-accent-green">
            {cardioToast}
          </p>
        )}
      </div>

      {activeTemplate && personalEstimate && (
        <TimeBudgetSheet
          open={budgetSheetOpen}
          onClose={() => setBudgetSheetOpen(false)}
          template={activeTemplate}
          sessionMode={sessionMode}
          exercisesMap={exercisesMap}
          logs={logs}
          templates={sortedTemplates}
          profileId={activeProfile?.id ?? settings.activeProfileId}
          nowMs={now.getTime()}
          baseEstimate={personalEstimate}
          calibration={paceCalibration}
          currentBudget={sanitizedSessionBudget}
          lang={language}
          onApply={(cfg) => setSessionTimeBudget(cfg)}
        />
      )}

      <CardioPickerSheet
        open={cardioLogOpen}
        onClose={() => setCardioLogOpen(false)}
        lang={language}
        modeVariant="log"
        onSave={handleCardioSave}
      />

      {runningCardio && (
        <CardioLiveRunner
          open
          onClose={() => setRunningCardio(null)}
          lang={language}
          key={runningCardio.id}
          entry={runningCardio}
          onActivityChange={onCardioActivityChange}
          onComplete={(mins) => {
            void commitStandaloneCardio({ ...runningCardio, durationMinutes: mins });
            setRunningCardio(null);
          }}
        />
      )}

      {activePlan && !previewReadOnly && (
        <TrainingBlockSheet
          open={blockSheetOpen}
          onClose={() => setBlockSheetOpen(false)}
          plan={activePlan}
          logs={logs}
          exercises={exercisesProp ?? [...exercisesMap.values()]}
          exercisesMap={exercisesMap}
          excludedExerciseIds={excludedExerciseIds}
          excludedMovements={excludedMovements}
          exercisePrefs={exercisePrefs}
          userBodyweightKg={userBodyweightKg}
          onChooseLowSleepForToday={() => setSessionMode('low_sleep')}
          onStatusMessage={(msg) => {
            setCardioToast(msg);
            window.setTimeout(() => setCardioToast(null), 3200);
          }}
        />
      )}
    </div>
  );
};
