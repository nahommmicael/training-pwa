import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Flame,
  Moon,
  Play,
  RotateCcw,
  Scale,
  Share,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { db } from '../../db/database';
import { unlockAudio } from '../../engine/hardware';
import { formatWeight } from '../../engine/progression';
import { calculateRolling7DayWeight, calculateWaistDelta } from '../../engine/recomp';
import {
  applyDayTemplateChoiceInWeek,
  applyDominoShiftInWeek,
  buildAutoBalancedDayTemplates,
  checkComebackBreak,
  checkTimeRecoveryStatus,
  computeWeeklySchedule,
  formatGermanFullDate,
  reorderQueueForChoice,
  toLocalDateKey,
} from '../../engine/schedule';
import {
  calculateWeeklyStreak,
  getTodayTargetsInReach,
} from '../../engine/standards';
import {
  exportFullBackup,
  getLatestUserBodyweightKg,
  startWorkoutFromTemplate,
} from '../../engine/workoutActions';
import type {
  AppSettings,
  BodyMetric,
  Exercise,
  SessionMode,
  WorkoutLog,
  WorkoutTemplate,
} from '../../types/training';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { NumberPadSheet } from '../ui/NumberPadSheet';

interface HomeViewProps {
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  settings: AppSettings;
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
  exercisesMap,
  logs,
  bodyMetrics,
  settings,
}) => {
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => a.order - b.order),
    [templates],
  );

  const [forcePullForward, setForcePullForward] = useState(false);
  const [sessionMode, setSessionMode] = useState<SessionMode>('normal');
  const [comebackEnabled, setComebackEnabled] = useState<boolean | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weekPlannerOpen, setWeekPlannerOpen] = useState(false);
  const [padTarget, setPadTarget] = useState<'weight' | 'waist' | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const now = useMemo(() => new Date(), []);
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
      }),
    [
      now,
      logs,
      sortedTemplates,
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
    () => getLatestUserBodyweightKg(bodyMetrics),
    [bodyMetrics],
  );

  const streakStats = useMemo(() => calculateWeeklyStreak(logs), [logs]);
  const weekCount = streakStats.currentWeekCount;

  const timeRecovery = useMemo(() => {
    if (!activeTemplate) return { kind: 'ready' as const };
    return checkTimeRecoveryStatus({
      nowMs: now.getTime(),
      logs,
      templates: sortedTemplates,
      candidateTemplate: activeTemplate,
    });
  }, [activeTemplate, logs, now, sortedTemplates]);

  const comebackInfo = useMemo(() => checkComebackBreak(logs), [logs]);
  const isComebackActive =
    comebackInfo.isComeback && (comebackEnabled ?? true);

  const todayMissions = useMemo(() => {
    if (!activeTemplate) return [];
    return getTodayTargetsInReach({
      template: activeTemplate,
      logs,
      exercisesMap,
      userBodyweightKg,
    });
  }, [activeTemplate, logs, exercisesMap, userBodyweightKg]);

  const weightSummary = useMemo(
    () => calculateRolling7DayWeight(bodyMetrics),
    [bodyMetrics],
  );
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
      (Date.now() - match.finishedAt) / (1000 * 60 * 60 * 24),
    );
    if (daysAgo === 0) return 'Heute zuletzt';
    if (daysAgo === 1) return 'Gestern zuletzt';
    return `Vor ${daysAgo} Tagen`;
  }, [activeTemplate, logs]);

  const showInstallHint = !isStandaloneMode() && !settings.installHintDismissed;

  const isRestOrDoneMode =
    !forcePullForward &&
    (schedule.todayMode === 'completed_today' ||
      schedule.todayMode === 'rest_day' ||
      schedule.todayMode === 'weekend_free');

  const isTorso = activeTemplate?.id.startsWith('torso') ?? true;
  const heroRadial = isRestOrDoneMode
    ? 'radial-gradient(120% 90% at 80% 0%, rgba(255,255,255,0.06) 0%, rgba(21,21,23,0) 65%)'
    : isTorso
      ? 'radial-gradient(120% 90% at 85% 0%, rgba(10,132,255,0.16) 0%, rgba(21,21,23,0) 68%)'
      : 'radial-gradient(120% 90% at 85% 0%, rgba(48,209,88,0.15) 0%, rgba(21,21,23,0) 68%)';

  const handleStart = async () => {
    if (!activeTemplate) return;
    unlockAudio();
    await startWorkoutFromTemplate({
      template: activeTemplate,
      sessionMode,
      comebackMode: isComebackActive,
      exercisesMap,
      logs,
      userBodyweightKg,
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

    await db.settings.put({
      ...settings,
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

    await db.settings.put({
      ...settings,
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

    await db.settings.put({
      ...settings,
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

  const handleAutoBalanceWeek = async () => {
    const balancedMap = buildAutoBalancedDayTemplates({
      openDateKeys: currentOpenDateKeys,
      completedTemplateIdsThisWeek,
      queueIds: schedule.templateQueue,
      templates: sortedTemplates,
    });

    const firstOpenDate = currentOpenDateKeys[0];
    const nextQueue =
      firstOpenDate && balancedMap[firstOpenDate]
        ? reorderQueueForChoice(
            sortedTemplates,
            schedule.templateQueue,
            balancedMap[firstOpenDate],
            settings.nextTemplateId,
          )
        : schedule.templateQueue;

    await db.settings.put({
      ...settings,
      nextTemplateId: nextQueue[0] ?? settings.nextTemplateId,
      templateQueue: nextQueue,
      weeklyOverride: {
        weekKey: schedule.weekKey,
        activeDates: currentOpenDateKeys,
        dayTemplates: balancedMap,
      },
    });
  };

  const handleDominoShiftToday = async () => {
    const shiftedDates = applyDominoShiftInWeek({
      fromDateKey: todayKey,
      days: schedule.days,
      currentOpenDateKeys,
    });

    const balancedMap = buildAutoBalancedDayTemplates({
      openDateKeys: shiftedDates,
      completedTemplateIdsThisWeek,
      queueIds: schedule.templateQueue,
      templates: sortedTemplates,
    });

    await db.settings.put({
      ...settings,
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

  const handleResetWeekToDefault = async () => {
    await db.settings.put({
      ...settings,
      weeklyOverride: undefined,
      postponedDates: [],
      forcedTrainingDates: [],
    });
    setForcePullForward(false);
  };

  const handleSaveBodyMetric = async (field: 'weight' | 'waist', val: number) => {
    if (val <= 0) return;
    const existing = bodyMetrics.find((m) => m.date === todayKey);
    const updated: BodyMetric = existing
      ? {
          ...existing,
          ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
        }
      : {
          id: `bm_${todayKey}_${Date.now()}`,
          date: todayKey,
          ...(field === 'weight' ? { weightKg: val } : { waistCm: val }),
          createdAt: Date.now(),
        };
    await db.bodyMetrics.put(updated);
  };

  const handleBackup = async () => {
    setBackupBusy(true);
    try {
      await exportFullBackup();
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-28 space-y-4">
      {/* Apple Clean Header: Real German Date + Large Bold Title + Ring */}
      <header className="pt-1 flex items-center justify-between gap-3 cascade-1">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-secondary capitalize">
            {todayFullDate}
          </p>
          <h1 className="text-[34px] font-bold tracking-tight text-white leading-tight">
            Training
          </h1>
          <div className="mt-1 flex items-center gap-2">
            {streakStats.streakWeeks > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-amber/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-amber tabular-nums">
                <Flame className="h-3 w-3" />
                {streakStats.streakWeeks}{' '}
                {streakStats.streakWeeks === 1 ? 'Woche' : 'Wochen'} Serie
              </span>
            ) : (
              <span className="text-[12px] text-ink-secondary tabular-nums">
                {schedule.weekTarget < 4
                  ? `Startwoche · ${schedule.weekTarget} ${
                      schedule.weekTarget === 1 ? 'Einheit' : 'Einheiten'
                    } geplant`
                  : Math.max(0, 3 - weekCount) > 0
                    ? `Noch ${3 - weekCount} ${
                        3 - weekCount === 1 ? 'Einheit' : 'Einheiten'
                      } bis Serie`
                    : 'Wochenziel aktiv'}
              </span>
            )}
          </div>
        </div>

        <ActivityRing
          completed={weekCount}
          target={Math.max(1, schedule.weekTarget)}
          size={60}
        />
      </header>

      {/* 7-Day Interactive Live Weekly Strip + Smart Status Sentence */}
      <section className="apple-surface rounded-[24px] p-4 space-y-3.5 cascade-2">
        <div className="grid grid-cols-7 gap-1">
          {schedule.days.map((day) => {
            const shortCode = day.templateCode
              ? day.templateCode
                  .replace('TORSO ', 'T')
                  .replace('LIMBS ', 'L')
              : null;

            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setWeekPlannerOpen(true)}
                aria-label={`${day.longLabel} in der Wochenplanung öffnen`}
                className={`flex flex-col items-center py-1.5 rounded-2xl transition-colors active:scale-95 ${
                  day.isToday
                    ? 'bg-white/[0.09]'
                    : 'active:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    day.isToday ? 'text-white' : 'text-ink-secondary'
                  }`}
                >
                  {day.shortLabel}
                </span>

                <div className="my-1.5 flex h-7 w-7 items-center justify-center rounded-full">
                  {day.status === 'completed' ? (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-green text-black">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </div>
                  ) : day.status === 'due_today' ? (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-white/10 text-[9px] font-bold text-white tabular-nums">
                      {shortCode ?? day.dayOfMonth}
                    </div>
                  ) : day.status === 'planned' ? (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-blue/15 text-[9px] font-semibold text-accent-blue tabular-nums">
                      {shortCode ?? day.dayOfMonth}
                    </div>
                  ) : day.status === 'postponed' ? (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.06] text-[10px] font-semibold text-ink-tertiary">
                      –
                    </div>
                  ) : (
                    <span className="text-[12px] font-medium text-ink-tertiary tabular-nums">
                      {day.dayOfMonth}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Smart Daily Status + Permanent "Woche planen" Pill */}
        <div className="border-t border-white/[0.06] pt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-white">
              {schedule.headline}
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
              {schedule.subline}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setWeekPlannerOpen(true)}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white active:bg-white/[0.14]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
            Woche planen
          </button>
        </div>
      </section>

      {/* iPhone Safari Homescreen hint */}
      {showInstallHint && (
        <div className="apple-surface rounded-[22px] p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Share className="mt-0.5 h-4 w-4 text-accent-blue shrink-0" strokeWidth={2} />
            <div>
              <p className="text-[14px] font-medium text-white">
                Als App auf dein iPhone legen
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                In Safari unten auf <span className="text-white">Teilen</span> →{' '}
                <span className="text-white">„Zum Home-Bildschirm“</span> tippen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              db.settings.put({ ...settings, installHintDismissed: true })
            }
            aria-label="Hinweis ausblenden"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-ink-secondary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Weekly backup reminder pill */}
      {settings.workoutsSinceBackup >= 4 && (
        <button
          type="button"
          onClick={handleBackup}
          disabled={backupBusy}
          className="w-full rounded-[20px] bg-accent-blue/12 px-4 py-3 flex items-center justify-between active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-2.5 text-left">
            <Download className="h-4 w-4 text-accent-blue shrink-0" />
            <div>
              <p className="text-[13px] font-medium text-white">
                Wochen-Backup empfohlen ({settings.workoutsSinceBackup} neue Trainings)
              </p>
              <p className="text-[11px] text-ink-secondary">
                Mit 1 Tap in Apple Dateien / iCloud sichern
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-accent-blue shrink-0" />
        </button>
      )}

      {/* Same-Muscle < 42h Swap Suggestion (calm Apple surface) */}
      {!isRestOrDoneMode &&
        timeRecovery.kind === 'same_muscle_soon' &&
        timeRecovery.suggestedTemplate && (
          <div className="apple-surface rounded-[22px] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Clock className="h-4 w-4 text-accent-amber shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-white">
                  {timeRecovery.headline}
                </p>
                <p className="text-[12px] text-ink-secondary leading-snug mt-0.5">
                  {timeRecovery.detail}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleSelectTemplateForToday(
                  timeRecovery.suggestedTemplate!.id,
                  false,
                )
              }
              className="shrink-0 rounded-full bg-white/[0.1] px-3 py-1.5 text-[12px] font-semibold text-white active:bg-white/[0.16]"
            >
              Tauschen
            </button>
          </div>
        )}

      {/* HERO CARD: Adaptive Rest/Done View OR Active Ready-to-Train Workout Card */}
      {isRestOrDoneMode && activeTemplate ? (
        <section
          className="apple-surface rounded-[28px] p-5 space-y-4 cascade-3"
          style={{ backgroundImage: heroRadial }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent-green">
                {schedule.todayMode === 'completed_today' ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4 text-accent-blue" />
                )}
                {schedule.todayMode === 'completed_today'
                  ? 'Training für heute geschafft'
                  : schedule.todayMode === 'weekend_free'
                    ? 'Wochenend-Pause'
                    : 'Regenerationstag'}
              </span>
              <h2 className="mt-1.5 text-[22px] font-bold tracking-tight text-white">
                Als Nächstes: {activeTemplate.code}
              </h2>
              <p className="text-[14px] text-ink-secondary">
                {activeTemplate.title} · geplanter Tag:{' '}
                <span className="text-white">{schedule.nextUpcomingDayLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setForcePullForward(true)}
              className="flex-1 h-12 rounded-full bg-white/[0.1] text-[14px] font-semibold text-white active:bg-white/[0.16] transition-colors"
            >
              Trotzdem heute vorziehen
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="h-12 px-4 rounded-full bg-white/[0.06] text-[13px] font-medium text-ink-secondary active:bg-white/[0.12]"
            >
              Andere Einheit
            </button>
          </div>
        </section>
      ) : (
        activeTemplate && (
          <section
            className="apple-surface rounded-[28px] p-4 space-y-4 cascade-3"
            style={{ backgroundImage: heroRadial }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-[12px] text-ink-secondary tabular-nums">
                  <span className="font-semibold text-white/90">
                    {activeTemplate.id === settings.nextTemplateId
                      ? 'An der Reihe'
                      : 'Ausgewählt'}
                  </span>
                  <span>·</span>
                  <span>
                    ~
                    {sessionMode === 'express'
                      ? Math.max(30, activeTemplate.estimatedMinutes - 17)
                      : activeTemplate.estimatedMinutes}{' '}
                    Min.
                  </span>
                  {lastPerformedForTemplate && (
                    <>
                      <span>·</span>
                      <span>{lastPerformedForTemplate}</span>
                    </>
                  )}
                </div>
                <h2 className="mt-1.5 text-[24px] font-bold tracking-tight text-white">
                  {activeTemplate.code}
                </h2>
                <p className="text-[14px] text-ink-secondary">
                  {activeTemplate.title}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white active:bg-white/[0.15]"
              >
                Wechseln
                <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
              </button>
            </div>

            {/* Today Targets in Reach */}
            {todayMissions.length > 0 && (
              <div className="rounded-2xl bg-black/40 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white/90">
                  <Target className="h-3.5 w-3.5 text-accent-green" />
                  Heute in Reichweite
                </div>
                {todayMissions.map((m) => (
                  <div
                    key={m.exerciseName}
                    className="flex items-center justify-between gap-2 text-[12px]"
                  >
                    <span className="text-ink-secondary truncate">
                      {m.exerciseName}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        m.accent === 'green'
                          ? 'bg-accent-green/15 text-accent-green'
                          : 'bg-[#32ADE6]/15 text-[#5AC8FA]'
                      }`}
                    >
                      {m.tag}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Flat Inset-Grouped Exercise Preview (no boxes-in-boxes!) */}
            <div className="divide-y divide-white/[0.06]">
              {activeTemplate.slots.map((slot, idx) => {
                const ex = exercisesMap.get(slot.primaryExerciseId);
                let setsCount = slot.targetSets;
                if (sessionMode === 'low_sleep') {
                  setsCount = Math.max(1, slot.targetSets - 1);
                } else if (sessionMode === 'express') {
                  setsCount = slot.warmupEnabled
                    ? Math.min(3, slot.targetSets)
                    : Math.max(2, slot.targetSets - 1);
                }

                return (
                  <div
                    key={slot.slotId}
                    className="py-2 flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-4 text-[12px] font-medium text-ink-tertiary tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-white/95 truncate">
                        {ex?.name ?? slot.primaryExerciseId}
                      </span>
                    </div>
                    <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                      {setsCount} × {slot.minReps}–{slot.maxReps}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* 3-Way Session Mode Selector (Normal | Wenig Schlaf | 35 Min. Express) */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 rounded-full bg-black/45 p-1">
                <button
                  type="button"
                  onClick={() => setSessionMode('normal')}
                  className={`h-8 rounded-full text-[12px] font-semibold transition-colors ${
                    sessionMode === 'normal'
                      ? 'bg-surface-3 text-white'
                      : 'text-ink-secondary'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setSessionMode('low_sleep')}
                  className={`h-8 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                    sessionMode === 'low_sleep'
                      ? 'bg-accent-amber/20 text-accent-amber'
                      : 'text-ink-secondary'
                  }`}
                >
                  <Moon className="h-3 w-3" />
                  Wenig Schlaf
                </button>
                <button
                  type="button"
                  onClick={() => setSessionMode('express')}
                  className={`h-8 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                    sessionMode === 'express'
                      ? 'bg-accent-blue/20 text-accent-blue'
                      : 'text-ink-secondary'
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  35-Min Express
                </button>
              </div>
              {sessionMode !== 'normal' && (
                <p className="text-center text-[11px] text-ink-secondary">
                  {sessionMode === 'low_sleep'
                    ? 'Heute -1 Satz pro Übung · Fokus auf saubere 2 RIR'
                    : 'Kürzere Pausen (60–90s) & gestraffte Isolationssätze'}
                </p>
              )}
            </div>

            {/* Optional Comeback Mode (>= 10 days break) */}
            {comebackInfo.isComeback && (
              <button
                type="button"
                onClick={() => setComebackEnabled(!isComebackActive)}
                className={`w-full rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-left transition-colors ${
                  isComebackActive ? 'bg-accent-blue/15' : 'bg-black/35'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent-blue shrink-0" />
                  <div>
                    <p className="text-[13px] font-medium text-white">
                      Sanfter Wiedereinstieg (-10 % Gewicht)
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      {comebackInfo.daysPaused} Tage Pause – schützt vor starkem Muskelkater
                    </p>
                  </div>
                </div>
                <span className="text-[12px] font-semibold text-accent-blue">
                  {isComebackActive ? 'Aktiv' : 'Aus'}
                </span>
              </button>
            )}

            {/* Time-Aware Systemic Recovery Note (< 18h since last session, non-blocking) */}
            {timeRecovery.kind === 'too_soon_after_session' && (
              <div className="rounded-2xl bg-black/40 px-3.5 py-2.5 flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-accent-amber shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-white">
                    {timeRecovery.headline}
                  </p>
                  <p className="text-[11px] text-ink-secondary leading-snug mt-0.5">
                    {timeRecovery.detail}
                  </p>
                </div>
              </div>
            )}

            {/* High-Contrast Apple White Pill Start CTA */}
            <button
              type="button"
              onClick={handleStart}
              className="w-full h-[54px] rounded-full bg-white text-[16px] font-semibold text-black flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(255,255,255,0.12)] active:scale-[0.98] transition-transform"
            >
              <Play className="h-4 w-4 fill-current" />
              Training starten
            </button>
          </section>
        )
      )}

      {/* Clean Borderless Körper-Check-In */}
      <section className="apple-surface rounded-[24px] p-4 space-y-2.5 cascade-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-ink-secondary" />
            <h3 className="text-[16px] font-semibold text-white">
              Körper-Check-In
            </h3>
          </div>
          {weightSummary.current7dAvg !== null && (
            <span className="text-[12px] text-ink-secondary tabular-nums">
              7-Tage-Ø {formatWeight(weightSummary.current7dAvg)} kg
            </span>
          )}
        </div>

        <div className="divide-y divide-white/[0.06]">
          <button
            type="button"
            onClick={() => setPadTarget('weight')}
            className="w-full py-2.5 flex items-center justify-between text-left active:opacity-75"
          >
            <span className="text-[14px] text-ink-secondary">Gewicht heute</span>
            <span className="text-[16px] font-semibold text-white tabular-nums">
              {todayMetric?.weightKg
                ? `${formatWeight(todayMetric.weightKg)} kg`
                : weightSummary.latestRawKg
                  ? `${formatWeight(weightSummary.latestRawKg)} kg`
                  : 'Eintragen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPadTarget('waist')}
            className="w-full py-2.5 flex items-center justify-between text-left active:opacity-75"
          >
            <span className="text-[14px] text-ink-secondary">
              Bauchumfang (alle 14 T.)
            </span>
            <span className="text-[16px] font-semibold text-white tabular-nums">
              {todayMetric?.waistCm
                ? `${formatWeight(todayMetric.waistCm)} cm`
                : waistSummary.latestWaistCm
                  ? `${formatWeight(waistSummary.latestWaistCm)} cm`
                  : 'Eintragen'}
            </span>
          </button>
        </div>
      </section>

      {/* Template Switcher Modal (live syncs weekly queue & calendar!) */}
      <ModalSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Trainingseinheit wählen"
        subtitle="Der Kalender oben passt sich sofort an und schiebt die verdrängte Einheit auf den nächsten Trainingstag."
      >
        <div className="space-y-2 pb-2">
          {sortedTemplates.map((tpl) => {
            const isSelected = activeTemplate?.id === tpl.id;
            const queueIdx = schedule.templateQueue.indexOf(tpl.id);
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  void handleSelectTemplateForToday(tpl.id, true);
                  setPickerOpen(false);
                }}
                className={`w-full rounded-2xl p-3.5 text-left flex items-center justify-between transition-colors ${
                  isSelected ? 'bg-accent-blue/15' : 'bg-white/[0.06]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-white">
                      {tpl.code}
                    </span>
                    {queueIdx === 0 && (
                      <span className="rounded-full bg-accent-blue/20 px-2 py-0.5 text-[10px] font-semibold text-accent-blue">
                        Dran
                      </span>
                    )}
                    {queueIdx === 1 && (
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
                        Danach
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-ink-secondary">{tpl.title}</p>
                </div>
                {isSelected && <Check className="h-5 w-5 text-accent-blue" />}
              </button>
            );
          })}
        </div>
      </ModalSheet>

      {/* Minimal Native-Apple "Woche planen" Sheet */}
      <ModalSheet
        open={weekPlannerOpen}
        onClose={() => setWeekPlannerOpen(false)}
        title="Woche planen"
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
                      {day.shortLabel}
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
                  ? 'Keine Einheiten geplant · Tage oben antippen'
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
                <p className="text-[12px] text-accent-amber leading-snug">
                  {schedule.balance.hasBackToBackSameCategory
                    ? 'Gleiche Muskelgruppe an 2 Tagen in Folge'
                    : `${schedule.balance.torsoCount}× Oberkörper vs. ${schedule.balance.limbsCount}× Unterkörper`}
                </p>
                {currentOpenDateKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleAutoBalanceWeek()}
                    className="shrink-0 text-[12px] font-semibold text-white active:opacity-70"
                  >
                    Ausbalancieren
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Clean Apple Inset-Grouped Day List with Segmented Controls */}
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
                              · Heute
                            </span>
                          )}
                        </p>
                      </div>

                      {isCompleted ? (
                        <span className="text-[12px] font-medium text-accent-green shrink-0">
                          {day.templateCode ?? 'Erledigt'} ✓
                        </span>
                      ) : (
                        <div className="flex items-center rounded-full bg-black/50 p-0.5 shrink-0">
                          {sortedTemplates.map((opt) => {
                            const codeShort = opt.code
                              .replace('TORSO ', 'T')
                              .replace('LIMBS ', 'L');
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
                  );
                })}
            </div>
          )}

          {/* Subtle Apple Sheet Footer Actions */}
          {(currentOpenDateKeys.includes(todayKey) ||
            schedule.hasCustomWeekOverride) && (
            <div className="flex items-center justify-between px-1 pt-0.5">
              {currentOpenDateKeys.includes(todayKey) ? (
                <button
                  type="button"
                  onClick={() => void handleDominoShiftToday()}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-blue active:opacity-70"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Heute auf morgen schieben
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
                  Zurücksetzen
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
            ? 'Morgengewicht (nüchtern)'
            : 'Bauchumfang (Bauchnabelhöhe)'
        }
        unitLabel={padTarget === 'weight' ? 'kg' : 'cm'}
        initialValue={
          padTarget === 'weight'
            ? todayMetric?.weightKg ?? weightSummary.latestRawKg ?? 80
            : todayMetric?.waistCm ?? waistSummary.latestWaistCm ?? 85
        }
        quickAdds={padTarget === 'weight' ? [0.1, 0.5, 1] : [0.5, 1, 2]}
        onConfirm={(val) => {
          if (padTarget) {
            void handleSaveBodyMetric(padTarget, val);
          }
        }}
        onClose={() => setPadTarget(null)}
      />
    </div>
  );
};
