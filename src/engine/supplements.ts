import { LocalNotifications } from '@capacitor/local-notifications';
import { ensureNotificationPermission, isNativeIos } from './nativeBridge';
import { toLocalDateKey } from './schedule';

import { db } from '../db/database';
import { EMPTY_ROUTINE, FIRST_SUPPLEMENT_ID as FIRST_ID, LAST_SUPPLEMENT_ID as LAST_ID, type Supplement, type SupplementRoutine } from './reminderPreferences';
export type { Supplement, SupplementRoutine } from './reminderPreferences';
export { EMPTY_ROUTINE } from './reminderPreferences';

export type ReminderStatus = 'web' | 'ready' | 'permission' | 'error';
let notificationQueue: Promise<ReminderStatus> = Promise.resolve('ready');

export const SUPPLEMENT_PRESETS = [
  { name: 'Kreatin', dose: '5 g' }, { name: 'Protein', dose: '' },
  { name: 'Omega-3', dose: '' }, { name: 'Magnesium', dose: '' }, { name: 'Vitamin D3', dose: '' },
];

export async function loadRoutine(): Promise<SupplementRoutine> {
  return (await db.settings.get('app'))?.supplementRoutine ?? EMPTY_ROUTINE;
}

export async function saveRoutine(routine: SupplementRoutine): Promise<void> {
  await db.settings.update('app', { supplementRoutine: routine });
}

export function takenToday(item: Supplement, now = new Date()): boolean {
  return item.takenDate === toLocalDateKey(now);
}

export function allocateSupplementId(routine: SupplementRoutine): number {
  let id = Math.max(FIRST_ID, routine.nextId);
  while (routine.items.some(item => item.id === id)) id++;
  if (id > LAST_ID) throw new Error('Supplement ID limit reached');
  return id;
}

/** Replace only our own pending reminders; never touch rest notifications. */
export function syncSupplementNotifications(requestPermission = false, lang: 'de' | 'en' = 'de'): Promise<ReminderStatus> {
  if (!isNativeIos()) return Promise.resolve('web');
  notificationQueue = notificationQueue.catch(() => 'error' as const).then(async (): Promise<ReminderStatus> => {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.id >= FIRST_ID && n.id <= LAST_ID);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    const items = (await loadRoutine()).items.filter(item => item.active);
    if (!items.length) return 'ready';
    const allowed = requestPermission
      ? await ensureNotificationPermission()
      : (await LocalNotifications.checkPermissions()).display === 'granted';
    if (!allowed) return 'permission';
    await LocalNotifications.schedule({ notifications: items.map(item => {
      const [hour, minute] = item.time.split(':').map(Number);
      return {
        id: item.id,
        title: lang === 'en' ? 'Supplement routine' : 'Supplement-Routine',
        body: [item.name, item.dose].filter(Boolean).join(' · '),
        schedule: { on: { hour, minute, second: 0 }, repeats: true },
        interruptionLevel: 'active' as const,
      };
    }) });
    return 'ready';
  }).catch(() => 'error');
  return notificationQueue;
}
