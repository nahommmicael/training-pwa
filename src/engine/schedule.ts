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
  status: DayScheduleStatus;
  templateId?: string;
  templateCode?: string;
  completedTitle?: string;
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
  remainingThisWeek: number;
  wasAutoShiftedToToday: boolean;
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

function getOrderedTemplateCycle(
  templates: WorkoutTemplate[],
  startTemplateId: string,
): WorkoutTemplate[] {
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  if (sorted.length === 0) return [];
  const idx = sorted.findIndex((t) => t.id === startTemplateId);
  if (idx <= 0) return sorted;
  return [...sorted.slice(idx), ...sorted.slice(0, idx)];
}

export function computeWeeklySchedule(params: {
  now?: Date;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  nextTemplateId: string;
  postponedDates?: string[];
  trainingWeekdays?: number[];
}): WeeklyScheduleResult {
  const {
    now = new Date(),
    logs,
    templates,
    nextTemplateId,
    postponedDates = [],
    trainingWeekdays = DEFAULT_TRAINING_WEEKDAYS,
  } = params;

  const monday = getMondayOfWeek(now);
  const todayKey = toLocalDateKey(now);
  const preferredSet = new Set(trainingWeekdays);
  const postponedSet = new Set(postponedDates);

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

    days.push({
      dayIndex: i,
      weekday,
      shortLabel: SHORT_LABELS[i],
      longLabel: LONG_LABELS[i],
      dateKey: key,
      dayOfMonth: d.getDate(),
      isToday,
      status: hasLog
        ? 'completed'
        : isToday && postponedSet.has(key)
          ? 'postponed'
          : 'rest',
      completedTitle: dayLogs?.[0]?.templateTitle,
    });
  }

  const completedThisWeek = logs.filter(
    (l) => l.finishedAt >= weekStartMs && l.finishedAt < weekEndMs,
  ).length;
  const targetPerWeek = 4;
  const remainingThisWeek = Math.max(0, targetPerWeek - completedThisWeek);
  const completedToday = days[todayIdx].status === 'completed';
  const isPostponedToday = postponedSet.has(todayKey);

  // Determine which remaining weekdays (todayIdx..4, Mo..Fr) get scheduled workouts
  const assignedIndices: number[] = [];
  if (remainingThisWeek > 0 && todayIdx <= 4) {
    // 1. Preferred base training days from today..Friday that aren't completed or postponed
    for (let i = todayIdx; i <= 4; i++) {
      if (assignedIndices.length >= remainingThisWeek) break;
      const d = days[i];
      if (d.status !== 'completed' && !(d.isToday && isPostponedToday) && preferredSet.has(d.weekday)) {
        assignedIndices.push(i);
      }
    }

    // 2. If preferred days aren't enough (e.g. Tuesday missed/postponed), recruit Wednesday (or other free weekday)
    if (assignedIndices.length < remainingThisWeek) {
      for (let i = todayIdx; i <= 4; i++) {
        if (assignedIndices.length >= remainingThisWeek) break;
        const d = days[i];
        if (
          d.status !== 'completed' &&
          !(d.isToday && isPostponedToday) &&
          !assignedIndices.includes(i)
        ) {
          assignedIndices.push(i);
        }
      }
    }

    assignedIndices.sort((a, b) => a - b);
  }

  const templateCycle = getOrderedTemplateCycle(templates, nextTemplateId);
  assignedIndices.forEach((dayIdx, slotOffset) => {
    const tpl = templateCycle[slotOffset % Math.max(1, templateCycle.length)];
    days[dayIdx].status = days[dayIdx].isToday ? 'due_today' : 'planned';
    if (tpl) {
      days[dayIdx].templateId = tpl.id;
      days[dayIdx].templateCode = tpl.code;
    }
  });

  // Check if today is a due training day that wasn't originally a preferred base day (auto-shifted!)
  const todayDay = days[todayIdx];
  const wasAutoShiftedToToday =
    todayDay.status === 'due_today' && !preferredSet.has(todayDay.weekday);

  const dueTemplate =
    todayDay.status === 'due_today' && todayDay.templateId
      ? templates.find((t) => t.id === todayDay.templateId) ?? templateCycle[0] ?? null
      : null;

  // Next future planned day in this week (strictly after today), or next Monday
  const nextFutureDay = days.find((d) => d.dayIndex > todayIdx && d.status === 'planned');
  const nextUpcomingTemplate =
    dueTemplate ??
    (nextFutureDay?.templateId
      ? templates.find((t) => t.id === nextFutureDay.templateId) ?? templateCycle[0] ?? null
      : templateCycle[0] ?? null);
  const nextUpcomingDayLabel = nextFutureDay
    ? nextFutureDay.longLabel
    : todayIdx >= 4 || remainingThisWeek === 0
      ? 'Montag'
      : LONG_LABELS[Math.min(4, todayIdx + 1)];

  let todayMode: TodayMode;
  let headline = '';
  let subline = '';

  if (completedToday) {
    todayMode = 'completed_today';
    headline = 'Heute erledigt';
    if (remainingThisWeek === 0) {
      subline = `Wochensoll 4/4 geschafft – nächste Woche geht’s am Montag mit ${
        templateCycle[0]?.code ?? 'dem nächsten Tag'
      } weiter.`;
    } else if (nextFutureDay) {
      subline = `Stark durchgezogen – am ${nextFutureDay.longLabel} steht ${
        nextFutureDay.templateCode ?? ''
      } an (noch ${remainingThisWeek} diese Woche).`;
    } else {
      subline = `Stark durchgezogen – erhol dich für deine nächste Einheit.`;
    }
  } else if (todayDay.status === 'due_today' && dueTemplate) {
    todayMode = 'training_due';
    headline = `Heute fällig: ${dueTemplate.code}`;
    if (wasAutoShiftedToToday) {
      subline = `Vom Ruhetag auf heute vorgezogen, damit dein Wochenende frei bleibt (${remainingThisWeek} ${
        remainingThisWeek === 1 ? 'Einheit' : 'Einheiten'
      } offen).`;
    } else if (remainingThisWeek === 1) {
      subline = `Letzte geplante Einheit dieser Woche vor dem freien Wochenende.`;
    } else {
      subline = `Noch ${remainingThisWeek} Einheiten diese Woche geplant.`;
    }
  } else if (todayIdx >= 5) {
    todayMode = 'weekend_free';
    if (completedThisWeek >= 4) {
      headline = 'Wochenziel 4/4 erreicht';
      subline = 'Perfekte Woche – genieß dein freies Wochenende.';
    } else if (completedThisWeek === 3) {
      headline = 'Wochen-Serie gesichert';
      subline = `3/4 Einheiten geschafft – freies Wochenende oder optional noch ${
        nextUpcomingTemplate?.code ?? 'eine Einheit'
      }.`;
    } else {
      headline = 'Freies Wochenende';
      subline = `Diese Woche ${completedThisWeek}/4 geschafft – wenn du Zeit hast, hol dir heute noch ${
        nextUpcomingTemplate?.code ?? 'dein Training'
      } für die Serie.`;
    }
  } else {
    todayMode = 'rest_day';
    headline = isPostponedToday
      ? 'Auf morgen verschoben'
      : 'Heute: Regeneration empfohlen';
    subline = isPostponedToday
      ? `Kein Stress – weiter am ${nextUpcomingDayLabel} mit ${
          nextUpcomingTemplate?.code ?? 'deinem Plan'
        }.`
      : `Muskeln wachsen in der Pause · Ziel: 7.000+ Schritte · Weiter am ${nextUpcomingDayLabel} mit ${
          nextUpcomingTemplate?.code ?? 'deinem Plan'
        }.`;
  }

  // Can postpone today on Mo-Do if today is due and shifting still leaves room in weekdays or user wants tomorrow
  const canPostponeToday =
    todayMode === 'training_due' && todayIdx <= 3 && !isPostponedToday;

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
    wasAutoShiftedToToday,
  };
}

function getSplitCategory(templateId: string): 'torso' | 'limbs' {
  return templateId.startsWith('limbs') ? 'limbs' : 'torso';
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
