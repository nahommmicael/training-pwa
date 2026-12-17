import type { WorkoutLog, WorkoutTemplate } from '../types/training';

export type DayScheduleStatus =
  | 'completed'
  | 'due_today'
  | 'planned'
  | 'rest'
  | 'postponed';

export interface ScheduledWeekDay {
  dayIndex: number; // 0 = Mo .. 6 = So
  weekday: number; // JS getDay(): 0 = So, 1 = Mo .. 6 = Sa
  shortLabel: string;
  longLabel: string;
  dateKey: string;
  dayOfMonth: number;
  isToday: boolean;
  isPast: boolean;
  isForced?: boolean;
  status: DayScheduleStatus;
  templateId?: string;
  templateCode?: string;
  completedTitle?: string;
  completedTemplateId?: string;
  completedVolumeKg?: number;
}

export type TodayMode =
  | 'training_due'
  | 'completed_today'
  | 'rest_day'
  | 'weekend_free';

export interface WeeklyScheduleResult {
  days: ScheduledWeekDay[];
  todayMode: TodayMode;
  todayKey: string;
  dueTemplate: WorkoutTemplate | null;
  nextUpcomingTemplate: WorkoutTemplate | null;
  nextUpcomingDayLabel: string | null;
  headline: string;
  subline: string;
  canPostponeToday: boolean;
  isPostponedToday: boolean;
  completedThisWeek: number;
  /** Exact count of remaining planned sessions visible in this week's calendar (from today..Sunday) */
  remainingThisWeek: number;
  /** Realistic weekly target accounting for mid-week start */
  weekTarget: number;
  wasAutoShiftedToToday: boolean;
  templateQueue: string[];
}

const SHORT_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const LONG_LABELS = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];

export const DEFAULT_TRAINING_WEEKDAYS = [1, 2, 4, 5]; // Mo, Di, Do, Fr

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatGermanFullDate(date: Date): string {
  return date.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function getSplitCategory(templateId: string): 'torso' | 'limbs' {
  return templateId.startsWith('limbs') ? 'limbs' : 'torso';
}

/**
 * Ensures a valid, deduplicated ordered list of all template IDs.
 */
export function normalizeTemplateQueue(
  templates: WorkoutTemplate[],
  templateQueue?: string[],
  nextTemplateId?: string,
): string[] {
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  const validIds = sorted.map((t) => t.id);
  const validSet = new Set(validIds);
  if (validIds.length === 0) return [];

  if (templateQueue && templateQueue.length > 0) {
    const cleaned: string[] = [];
    for (const id of templateQueue) {
      if (validSet.has(id) && !cleaned.includes(id)) {
        cleaned.push(id);
      }
    }
    for (const id of validIds) {
      if (!cleaned.includes(id)) {
        cleaned.push(id);
      }
    }
    return cleaned;
  }

  const startIdx = nextTemplateId ? validIds.indexOf(nextTemplateId) : 0;
  if (startIdx <= 0) return validIds;
  return [...validIds.slice(startIdx), ...validIds.slice(0, startIdx)];
}

/**
 * Split-healing queue reorder:
 * When the user chooses `chosenTemplateId` for today, it moves to index 0,
 * the displaced workout moves directly to index 1 (next training day!),
 * and the rest interleaves Torso <-> Limbs so no workout is ever lost or doubled up!
 */
export function reorderQueueForChoice(
  templates: WorkoutTemplate[],
  currentQueue: string[] | undefined,
  chosenTemplateId: string,
  fallbackNextTemplateId?: string,
): string[] {
  const base = normalizeTemplateQueue(
    templates,
    currentQueue,
    fallbackNextTemplateId,
  );
  if (!base.includes(chosenTemplateId)) return base;

  const rest = base.filter((id) => id !== chosenTemplateId);
  const chosenCat = getSplitCategory(chosenTemplateId);
  const opp = rest.filter((id) => getSplitCategory(id) !== chosenCat);
  const same = rest.filter((id) => getSplitCategory(id) === chosenCat);

  const result: string[] = [chosenTemplateId];
  let wantOpp = true;
  while (opp.length > 0 || same.length > 0) {
    if (wantOpp && opp.length > 0) {
      result.push(opp.shift()!);
    } else if (!wantOpp && same.length > 0) {
      result.push(same.shift()!);
    } else if (opp.length > 0) {
      result.push(opp.shift()!);
    } else if (same.length > 0) {
      result.push(same.shift()!);
    }
    wantOpp = !wantOpp;
  }
  return result;
}

/**
 * Advances the queue cleanly after completing `completedTemplateId`:
 * Ensures the displaced/next workout becomes index 0 and sends the completed one to the back.
 */
export function advanceQueueAfterCompletion(
  templates: WorkoutTemplate[],
  currentQueue: string[] | undefined,
  completedTemplateId: string,
  fallbackNextTemplateId?: string,
): string[] {
  const aligned = reorderQueueForChoice(
    templates,
    currentQueue,
    completedTemplateId,
    fallbackNextTemplateId,
  );
  if (aligned.length <= 1) return aligned;
  return [...aligned.slice(1), aligned[0]];
}

export function computeWeeklySchedule(params: {
  now?: Date;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  nextTemplateId: string;
  templateQueue?: string[];
  postponedDates?: string[];
  forcedTrainingDates?: string[];
  trainingWeekdays?: number[];
  planStartDateKey?: string;
}): WeeklyScheduleResult {
  const {
    now = new Date(),
    logs,
    templates,
    nextTemplateId,
    templateQueue,
    postponedDates = [],
    forcedTrainingDates = [],
    trainingWeekdays = DEFAULT_TRAINING_WEEKDAYS,
    planStartDateKey,
  } = params;

  const monday = getMondayOfWeek(now);
  const mondayKey = toLocalDateKey(monday);
  const todayKey = toLocalDateKey(now);
  const preferredSet = new Set(trainingWeekdays);
  const postponedSet = new Set(postponedDates);
  const forcedSet = new Set(forcedTrainingDates);

  const templatesById = new Map(templates.map((t) => [t.id, t]));
  const queueIds = normalizeTemplateQueue(templates, templateQueue, nextTemplateId);

  // Map logs in current week by local dateKey (newest first on same day)
  const logsByDate = new Map<string, WorkoutLog[]>();
  const weekStartMs = monday.getTime();
  const weekEndMs = weekStartMs + 7 * 24 * 60 * 60 * 1000;

  for (const log of logs) {
    if (log.finishedAt >= weekStartMs && log.finishedAt < weekEndMs) {
      const k = toLocalDateKey(new Date(log.finishedAt));
      const arr = logsByDate.get(k) ?? [];
      arr.push(log);
      logsByDate.set(k, arr);
    }
  }

  const days: ScheduledWeekDay[] = [];
  let todayIdx = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const key = toLocalDateKey(d);
    const weekday = d.getDay();
    const isToday = key === todayKey;
    if (isToday) todayIdx = i;

    const dayLogs = logsByDate.get(key);
    const hasLog = Boolean(dayLogs && dayLogs.length > 0);
    const latestDayLog = dayLogs
      ? [...dayLogs].sort((a, b) => b.finishedAt - a.finishedAt)[0]
      : undefined;
    const completedTpl = latestDayLog
      ? templatesById.get(latestDayLog.templateId)
      : undefined;

    days.push({
      dayIndex: i,
      weekday,
      shortLabel: SHORT_LABELS[i],
      longLabel: LONG_LABELS[i],
      dateKey: key,
      dayOfMonth: d.getDate(),
      isToday,
      isPast: key < todayKey,
      isForced: forcedSet.has(key),
      status: hasLog
        ? 'completed'
        : postponedSet.has(key)
          ? 'postponed'
          : 'rest',
      templateId: hasLog ? latestDayLog?.templateId : undefined,
      templateCode: hasLog ? completedTpl?.code : undefined,
      completedTitle: latestDayLog?.templateTitle,
      completedTemplateId: latestDayLog?.templateId,
      completedVolumeKg: latestDayLog?.totalVolumeKg,
    });
  }

  // Determine earliest active date so mid-week onboarding (e.g. starting Thursday)
  // never fabricates missed workouts from Monday/Tuesday before the user had the app!
  let earliestKnownKey: string | null = planStartDateKey ?? null;
  for (const log of logs) {
    const k = toLocalDateKey(new Date(log.finishedAt));
    if (!earliestKnownKey || k < earliestKnownKey) earliestKnownKey = k;
  }
  for (const p of postponedDates) {
    if (!earliestKnownKey || p < earliestKnownKey) earliestKnownKey = p;
  }
  for (const f of forcedTrainingDates) {
    if (!earliestKnownKey || f < earliestKnownKey) earliestKnownKey = f;
  }

  let weekStartEffectiveIdx = 0;
  if (!earliestKnownKey) {
    // Brand new state with no logs/start date yet -> starts today
    weekStartEffectiveIdx = todayIdx;
  } else if (earliestKnownKey < mondayKey) {
    // Active since a previous week -> full Monday..Sunday week
    weekStartEffectiveIdx = 0;
  } else {
    const foundIdx = days.findIndex((d) => d.dateKey === earliestKnownKey);
    weekStartEffectiveIdx =
      foundIdx >= 0 ? Math.min(foundIdx, todayIdx) : todayIdx;
  }

  const completedThisWeek = days.filter((d) => d.status === 'completed').length;

  // Base regular training days in this week from weekStartEffectiveIdx..Friday
  let baseWeekTarget = 0;
  for (let i = weekStartEffectiveIdx; i <= 4; i++) {
    if (preferredSet.has(days[i].weekday)) {
      baseWeekTarget += 1;
    }
  }

  const postponedInWeekCount = days.filter(
    (d) => d.dayIndex >= weekStartEffectiveIdx && d.status === 'postponed',
  ).length;

  const remainingTargetForWeek = Math.max(0, baseWeekTarget - completedThisWeek);
  const completedToday = days[todayIdx].status === 'completed';
  const isPostponedToday = days[todayIdx].status === 'postponed';

  // Domino-Cascade Assignment from todayIdx..6 (Monday..Sunday):
  // 1) Preferred base weekdays (today..Fr) that aren't completed or postponed
  // 2) Free non-preferred weekdays (e.g. Wednesday) if a weekday session needs absorbing
  // 3) Weekend Domino Spillover (Sa, So) whenever the user explicitly postponed a day this week
  // 4) Explicit forcedTrainingDates tapped by the user in the weekly strip
  const assignedSet = new Set<number>();

  if (remainingTargetForWeek > 0) {
    // Pass 1: Preferred weekdays (today..Fr)
    for (let i = todayIdx; i <= 4; i++) {
      if (assignedSet.size >= remainingTargetForWeek) break;
      const d = days[i];
      if (
        d.status !== 'completed' &&
        d.status !== 'postponed' &&
        preferredSet.has(d.weekday)
      ) {
        assignedSet.add(i);
      }
    }

    // Pass 2: Open weekdays like Wednesday (today..Fr)
    if (assignedSet.size < remainingTargetForWeek) {
      for (let i = todayIdx; i <= 4; i++) {
        if (assignedSet.size >= remainingTargetForWeek) break;
        const d = days[i];
        if (
          d.status !== 'completed' &&
          d.status !== 'postponed' &&
          !assignedSet.has(i)
        ) {
          assignedSet.add(i);
        }
      }
    }

    // Pass 3: Domino Spillover onto Saturday & Sunday when user postponed a day this week!
    if (assignedSet.size < remainingTargetForWeek && postponedInWeekCount > 0) {
      for (let i = Math.max(todayIdx, 5); i <= 6; i++) {
        if (assignedSet.size >= remainingTargetForWeek) break;
        const d = days[i];
        if (
          d.status !== 'completed' &&
          d.status !== 'postponed' &&
          !assignedSet.has(i)
        ) {
          assignedSet.add(i);
        }
      }
    }
  }

  // Pass 4: Explicit user-forced training days (today..Sunday)
  for (let i = todayIdx; i <= 6; i++) {
    const d = days[i];
    if (d.isForced && d.status !== 'completed' && d.status !== 'postponed') {
      assignedSet.add(i);
    }
  }

  const assignedIndices = [...assignedSet].sort((a, b) => a - b);

  const templateCycle = queueIds
    .map((id) => templatesById.get(id))
    .filter((t): t is WorkoutTemplate => Boolean(t));

  assignedIndices.forEach((dayIdx, slotOffset) => {
    const tpl = templateCycle[slotOffset % Math.max(1, templateCycle.length)];
    days[dayIdx].status = days[dayIdx].isToday ? 'due_today' : 'planned';
    if (tpl) {
      days[dayIdx].templateId = tpl.id;
      days[dayIdx].templateCode = tpl.code;
    }
  });

  // Honest count of remaining planned sessions visible in the calendar this week!
  const remainingThisWeek = assignedIndices.length;
  const weekTarget = Math.max(
    baseWeekTarget,
    completedThisWeek + remainingThisWeek,
  );

  const todayDay = days[todayIdx];
  const wasAutoShiftedToToday =
    todayDay.status === 'due_today' && !preferredSet.has(todayDay.weekday);

  const dueTemplate =
    todayDay.status === 'due_today' && todayDay.templateId
      ? templatesById.get(todayDay.templateId) ?? templateCycle[0] ?? null
      : null;

  const futurePlannedDays = days.filter(
    (d) => d.dayIndex > todayIdx && d.status === 'planned',
  );
  const nextFutureDay = futurePlannedDays[0] ?? null;

  const nextUpcomingTemplate =
    dueTemplate ??
    (nextFutureDay?.templateId
      ? templatesById.get(nextFutureDay.templateId) ?? templateCycle[0] ?? null
      : templateCycle[0] ?? null);

  const nextUpcomingDayLabel = nextFutureDay
    ? nextFutureDay.longLabel
    : 'Montag';

  const plannedDayShorts = assignedIndices.map((idx) => days[idx].shortLabel);
  const plannedDaysText =
    plannedDayShorts.length > 0 ? ` (${plannedDayShorts.join(' & ')})` : '';

  let todayMode: TodayMode;
  let headline = '';
  let subline = '';

  if (completedToday) {
    todayMode = 'completed_today';
    headline = 'Heute erledigt';
    if (remainingThisWeek === 0) {
      subline = `Wochensoll ${completedThisWeek}/${weekTarget} geschafft – nächste Woche geht’s am Montag mit ${
        templateCycle[0]?.code ?? 'dem nächsten Tag'
      } weiter.`;
    } else if (nextFutureDay) {
      subline = `Stark durchgezogen – am ${nextFutureDay.longLabel} steht ${
        nextFutureDay.templateCode ?? ''
      } an (noch ${remainingThisWeek} ${
        remainingThisWeek === 1 ? 'Einheit' : 'Einheiten'
      } diese Woche).`;
    } else {
      subline = 'Stark durchgezogen – erhol dich für deine nächste Einheit.';
    }
  } else if (todayDay.status === 'due_today' && dueTemplate) {
    todayMode = 'training_due';
    headline = `Heute fällig: ${dueTemplate.code}`;
    if (todayIdx >= 5) {
      subline =
        remainingThisWeek === 1
          ? `Verschobene Einheit für heute eingeplant – danach hast du frei.`
          : `Verschobene Einheit heute · noch ${remainingThisWeek} Einheiten geplant${plannedDaysText}.`;
    } else if (wasAutoShiftedToToday) {
      subline = `Vom Ruhetag auf heute vorgezogen, damit dein Wochenende frei bleibt (${remainingThisWeek} ${
        remainingThisWeek === 1 ? 'Einheit' : 'Einheiten'
      } geplant${plannedDaysText}).`;
    } else if (remainingThisWeek === 1) {
      subline = `Letzte geplante Einheit dieser Woche vor dem freien Wochenende.`;
    } else {
      subline = `Noch ${remainingThisWeek} Einheiten diese Woche geplant${plannedDaysText}.`;
    }
  } else if (todayIdx >= 5 && !isPostponedToday) {
    todayMode = 'weekend_free';
    if (completedThisWeek >= Math.max(1, baseWeekTarget) && baseWeekTarget > 0) {
      headline = `Wochenziel ${completedThisWeek}/${weekTarget} erreicht`;
      subline = 'Perfekte Woche – genieß dein freies Wochenende.';
    } else if (completedThisWeek >= 3) {
      headline = 'Wochen-Serie gesichert';
      subline = `${completedThisWeek}/4 Einheiten geschafft – freies Wochenende oder optional noch ${
        nextUpcomingTemplate?.code ?? 'eine Einheit'
      }.`;
    } else {
      headline = 'Freies Wochenende';
      subline = nextFutureDay
        ? `Am ${nextFutureDay.longLabel} ist ${nextFutureDay.templateCode ?? ''} geplant – du kannst es auch vorziehen.`
        : `Wenn du Zeit hast, starte heute optional mit ${
            nextUpcomingTemplate?.code ?? 'deinem Training'
          }.`;
    }
  } else {
    todayMode = 'rest_day';
    if (isPostponedToday) {
      headline = nextFutureDay
        ? `Auf ${nextFutureDay.longLabel} verschoben`
        : 'Auf nächste Woche verschoben';
      if (futurePlannedDays.length >= 2) {
        const firstShift = futurePlannedDays[0];
        const secondShift = futurePlannedDays[1];
        subline = `${firstShift.templateCode ?? ''} rutscht auf ${firstShift.longLabel}, ${
          secondShift.templateCode ?? ''
        } auf ${secondShift.longLabel}.`;
      } else if (nextFutureDay) {
        subline = `Kein Stress – weiter am ${nextFutureDay.longLabel} mit ${
          nextFutureDay.templateCode ?? 'deinem Plan'
        }.`;
      } else {
        subline = `Kein Stress – nächste Woche geht’s am Montag mit ${
          nextUpcomingTemplate?.code ?? 'deinem Plan'
        } weiter.`;
      }
    } else {
      headline = 'Heute: Regeneration empfohlen';
      subline = `Muskeln wachsen in der Pause · Ziel: 7.000+ Schritte · Weiter am ${nextUpcomingDayLabel} mit ${
        nextUpcomingTemplate?.code ?? 'deinem Plan'
      }.`;
    }
  }

  const canPostponeToday = todayMode === 'training_due' && !isPostponedToday;

  return {
    days,
    todayMode,
    todayKey,
    dueTemplate,
    nextUpcomingTemplate,
    nextUpcomingDayLabel,
    headline,
    subline,
    canPostponeToday,
    isPostponedToday,
    completedThisWeek,
    remainingThisWeek,
    weekTarget,
    wasAutoShiftedToToday,
    templateQueue: queueIds,
  };
}

export function checkMuscleRecoveryGuard(params: {
  nowMs?: number;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  candidateTemplate: WorkoutTemplate;
}): {
  shouldSuggestSwap: boolean;
  hoursSinceLast?: number;
  suggestedTemplate?: WorkoutTemplate;
  reason?: string;
} {
  const { nowMs = Date.now(), logs, templates, candidateTemplate } = params;
  if (logs.length === 0) return { shouldSuggestSwap: false };

  const latest = [...logs].sort((a, b) => b.finishedAt - a.finishedAt)[0];
  const hoursSinceLast = (nowMs - latest.finishedAt) / (1000 * 60 * 60);

  // Only warn if different day/later (> 6h) but < 42h since last workout of the SAME split category
  if (hoursSinceLast < 6 || hoursSinceLast >= 42) {
    return { shouldSuggestSwap: false };
  }

  const lastCat = getSplitCategory(latest.templateId);
  const candCat = getSplitCategory(candidateTemplate.id);
  if (lastCat !== candCat) {
    return { shouldSuggestSwap: false };
  }

  const oppositeCat = candCat === 'torso' ? 'limbs' : 'torso';
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  const suggestedTemplate = sorted.find(
    (t) => getSplitCategory(t.id) === oppositeCat,
  );
  if (!suggestedTemplate) return { shouldSuggestSwap: false };

  const roundedHours = Math.max(1, Math.round(hoursSinceLast));
  const area = candCat === 'torso' ? 'Oberkörper' : 'Unterkörper';
  return {
    shouldSuggestSwap: true,
    hoursSinceLast: roundedHours,
    suggestedTemplate,
    reason: `Dein letztes ${area}-Training ist erst ${roundedHours} Std. her. ${suggestedTemplate.code} lässt den ${area} voll erholen.`,
  };
}

export function checkComebackBreak(
  logs: WorkoutLog[],
  nowMs: number = Date.now(),
): { isComeback: boolean; daysPaused: number } {
  if (logs.length === 0) return { isComeback: false, daysPaused: 0 };
  const latest = [...logs].sort((a, b) => b.finishedAt - a.finishedAt)[0];
  const daysPaused = Math.floor((nowMs - latest.finishedAt) / (1000 * 60 * 60 * 24));
  return {
    isComeback: daysPaused >= 10,
    daysPaused,
  };
}
