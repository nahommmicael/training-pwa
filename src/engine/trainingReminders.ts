import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { isNativeIos } from './nativeBridge';
import { computeWeeklySchedule, getMondayOfWeek, toLocalDateKey } from './schedule';
import { estimateWorkoutMinutes } from './workoutActions';
import { localizeTemplateText } from '../i18n/catalog';
import type { AppSettings, Exercise, WorkoutLog, WorkoutTemplate } from '../types/training';

import { validReminderTime } from './reminderPreferences';
export { DEFAULT_TRAINING_REMINDERS, validReminderTime } from './reminderPreferences';
export type { TrainingReminderPreferences } from './reminderPreferences';

export type TrainingReminderStatus = 'disabled' | 'ready' | 'permission' | 'error' | 'web';

export interface PlannedTrainingReminder {
  id: number;
  dateKey: string;
  at: Date;
  title: string;
  body: string;
}

const LEDGER_KEY = 'training-reminder-ledger-v1';
// Date-based IDs in a separate namespace from rest (1001) and supplements (21000–29999).
const ID_BASE = 3_000_000;
const ID_LIMIT = 4_000_000;
const DAY_MS = 86_400_000;

export function isTrainingReminderId(id: number): boolean {
  return Number.isInteger(id) && id >= ID_BASE && id < ID_LIMIT;
}

function reminderId(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return ID_BASE + Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

interface PlanInput {
  now: Date;
  time: string;
  settings: AppSettings;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  hasActiveWorkout: boolean;
}

/**
 * The same planner used by the Training tab. The next week is calculated as
 * it would look with the currently known data (reconciled after every change).
 * Only concrete dated, planned units are eligible. No repeating weekdays.
 */
export function buildTrainingReminderPlan(input: PlanInput): PlannedTrainingReminder[] {
  const { now, settings, logs, templates, exercisesMap, hasActiveWorkout } = input;
  if (!validReminderTime(input.time) || templates.length === 0) return [];
  const [hour, minute] = input.time.split(':').map(Number);
  const lang = settings.language ?? 'de';
  const nextMonday = getMondayOfWeek(now);
  nextMonday.setDate(nextMonday.getDate() + 7);
  const todayKey = toLocalDateKey(now);
  const byId = new Map(templates.map(template => [template.id, template]));
  const reminders: PlannedTrainingReminder[] = [];

  for (const referenceDate of [now, nextMonday]) {
    const schedule = computeWeeklySchedule({
      ...settings, now: referenceDate, logs, templates, exercisesMap, lang,
    });
    for (const day of schedule.days) {
      if (day.isPast || (day.status !== 'due_today' && day.status !== 'planned')) continue;
      if (day.dateKey === todayKey && hasActiveWorkout) continue;
      const [year, month, date] = day.dateKey.split('-').map(Number);
      const at = new Date(year, month - 1, date, hour, minute, 0, 0);
      // A missed prior session can change the automatically balanced queue by
      // the reminder day even without app activity. Use the same planner as of
      // delivery with the currently known logs; actual future completions will
      // trigger a fresh reconciliation. Never add hypothesized extra days.
      const deliverySchedule = day.dateKey === todayKey ? schedule : computeWeeklySchedule({
        ...settings, now: at, logs, templates, exercisesMap, lang,
      });
      if (deliverySchedule.todayMode !== 'training_due') continue;
      const template = deliverySchedule.dueTemplate
        ? byId.get(deliverySchedule.dueTemplate.id) : undefined;
      if (!template || (template.slots.length === 0 && !template.cardioBlocks?.length)) continue;

      const name = localizeTemplateText(template.code || template.title, lang);
      const duration = estimateWorkoutMinutes(template.slots, 'normal', exercisesMap, template.cardioBlocks);
      reminders.push({
        id: reminderId(day.dateKey),
        dateKey: day.dateKey,
        at,
        title: lang === 'en' ? `${name} is on today` : `Heute steht ${name} an`,
        body: lang === 'en'
          ? `${duration > 0 ? `~${duration} min · ` : ''}Your training plan is ready.`
          : `${duration > 0 ? `~${duration} Min. · ` : ''}Dein Trainingsplan ist bereit.`,
      });
    }
  }
  return reminders;
}

// Dates whose previously planned reminder time has passed are treated as spent,
// including when the user has since cleared the notification from the lock screen.
type Ledger = Record<number, number>;
let sessionLedger: Ledger = {};
function readLedger(now: number): Ledger {
  try {
    const value = JSON.parse(localStorage.getItem(LEDGER_KEY) ?? '{}') as Ledger;
    sessionLedger = { ...sessionLedger, ...value };
  } catch { /* session fallback */ }
  for (const [key, at] of Object.entries(sessionLedger)) {
    if (!isTrainingReminderId(Number(key)) || !Number.isFinite(at) || at < now - 14 * DAY_MS) {
      delete sessionLedger[Number(key)];
    }
  }
  return { ...sessionLedger };
}

function persistLedger(ledger: Ledger): void {
  sessionLedger = { ...ledger };
  try { localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger)); } catch { /* session fallback */ }
}

let revision = 0;
let queue: Promise<TrainingReminderStatus> = Promise.resolve('disabled');

/** Serialize mutations and let the latest planner snapshot supersede stale work. */
export function reconcileTrainingReminders(
  enabled: boolean,
  plan: PlannedTrainingReminder[],
): Promise<TrainingReminderStatus> {
  if (!isNativeIos()) return Promise.resolve('web');
  const currentRevision = ++revision;
  queue = queue.catch(() => 'error' as const).then(async (): Promise<TrainingReminderStatus> => {
    if (currentRevision !== revision) return 'ready';
    const now = Date.now();
    const ledger = readLedger(now);
    const pending = (await LocalNotifications.getPending()).notifications.filter(n => isTrainingReminderId(n.id));
    const delivered = (await LocalNotifications.getDeliveredNotifications().catch(() => ({ notifications: [] }))).notifications.filter(n => isTrainingReminderId(n.id));
    const eligible = new Map((enabled ? plan : []).map(item => [item.id, item]));
    const allowed = enabled && (await LocalNotifications.checkPermissions()).display === 'granted';
    if (currentRevision !== revision) return 'ready';

    for (const item of pending) {
      const scheduledAt = Number(item.extra?.atMs);
      if (Number.isFinite(scheduledAt) && scheduledAt > 0) ledger[item.id] = scheduledAt;
    }
    for (const item of delivered) ledger[item.id] = Math.min(ledger[item.id] ?? now, now);
    const spent = new Set(Object.entries(ledger).filter(([, at]) => at <= now).map(([id]) => Number(id)));
    const desired = new Map([...eligible].filter(([id, item]) =>
      allowed && !spent.has(id) && item.at.getTime() > now + 1000,
    ));
    const retained = new Set<number>();
    const cancel: { id: number }[] = [];

    for (const item of pending) {
      const match = desired.get(item.id);
      if (match && item.extra?.atMs === match.at.getTime() &&
          item.title === match.title && item.body === match.body) {
        retained.add(item.id);
        ledger[item.id] = match.at.getTime();
      } else {
        cancel.push({ id: item.id });
      }
    }

    if (cancel.length) await LocalNotifications.cancel({ notifications: cancel });
    for (const [key, at] of Object.entries(ledger)) {
      const id = Number(key);
      // A reminder canceled while still in the future can be planned again.
      // Keep every spent date, regardless of permission or schedule changes.
      if (at > Date.now() && !retained.has(id)) delete ledger[id];
    }
    persistLedger(ledger);

    const staleDelivered = delivered.filter(item => {
      const planned = eligible.get(item.id);
      return !allowed || !planned || item.title !== planned.title || item.body !== planned.body;
    });
    if (staleDelivered.length) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: staleDelivered });
    }
    if (currentRevision !== revision) return 'ready';

    const additions: LocalNotificationSchema[] = [];
    for (const [id, item] of desired) {
      if (retained.has(id) || (ledger[id] != null && ledger[id] <= Date.now()) || item.at.getTime() <= Date.now() + 1000) continue;
      additions.push({
        id,
        title: item.title,
        body: item.body,
        schedule: { at: item.at },
        interruptionLevel: 'active',
        extra: { kind: 'training-reminder', dateKey: item.dateKey, atMs: item.at.getTime() },
      });
    }
    if (additions.length) {
      await LocalNotifications.schedule({ notifications: additions });
      for (const item of additions) ledger[item.id] = Number(item.extra.atMs);
      persistLedger(ledger);
    }
    return !enabled ? 'disabled' : allowed ? 'ready' : 'permission';
  }).catch(() => 'error');
  return queue;
}
