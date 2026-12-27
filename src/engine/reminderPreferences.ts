export interface Supplement {
  id: number;
  name: string;
  dose: string;
  time: string;
  active: boolean;
  takenDate?: string;
}
export interface SupplementRoutine {
  items: Supplement[];
  dismissed: boolean;
  nextId: number;
}
export interface TrainingReminderPreferences {
  enabled: boolean;
  time: string;
}
export const FIRST_SUPPLEMENT_ID = 21000;
export const LAST_SUPPLEMENT_ID = 29999;
export const EMPTY_ROUTINE: SupplementRoutine = { items: [], dismissed: false, nextId: FIRST_SUPPLEMENT_ID };
export const DEFAULT_TRAINING_REMINDERS: TrainingReminderPreferences = { enabled: false, time: '10:00' };
export const SUPPLEMENT_LEGACY_KEY = 'supplement-routine-v1';
export const TRAINING_REMINDER_LEGACY_KEY = 'training-reminders-v1';

export function validReminderTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function normalizeRoutine(value: unknown): SupplementRoutine {
  if (!value || typeof value !== 'object') return EMPTY_ROUTINE;
  const data = value as Partial<SupplementRoutine>;
  const seen = new Set<number>();
  const items = (Array.isArray(data.items) ? data.items : []).filter(item => {
    if (!item || !Number.isInteger(item.id) || item.id < FIRST_SUPPLEMENT_ID || item.id > LAST_SUPPLEMENT_ID || seen.has(item.id) ||
      typeof item.name !== 'string' || !item.name.trim() || typeof item.time !== 'string' || !validReminderTime(item.time)) return false;
    seen.add(item.id);
    return true;
  }).map(item => ({
    id: item.id, name: item.name.trim(), dose: typeof item.dose === 'string' ? item.dose.trim() : '',
    time: item.time, active: item.active === true,
    takenDate: typeof item.takenDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.takenDate) ? item.takenDate : undefined,
  }));
  const nextId = Math.min(LAST_SUPPLEMENT_ID + 1, Math.max(FIRST_SUPPLEMENT_ID, Number.isInteger(data.nextId) ? data.nextId! : FIRST_SUPPLEMENT_ID, ...items.map(item => item.id + 1)));
  return { items, dismissed: data.dismissed === true, nextId };
}

export function normalizeTrainingReminders(value: unknown): TrainingReminderPreferences {
  const data = value && typeof value === 'object' ? value as Partial<TrainingReminderPreferences> : null;
  return { enabled: data?.enabled === true, time: typeof data?.time === 'string' && validReminderTime(data.time) ? data.time : DEFAULT_TRAINING_REMINDERS.time };
}
