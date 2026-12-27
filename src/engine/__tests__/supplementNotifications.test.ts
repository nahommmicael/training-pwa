import 'fake-indexeddb/auto';
import { db, DEFAULT_SETTINGS } from '../../db/database';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ensureNotificationPermission } from '../nativeBridge';
import { syncSupplementNotifications } from '../supplements';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: vi.fn(async () => ({ notifications: [{ id: 1001 }, { id: 21000 }] })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => ({ notifications: [] })),
    checkPermissions: vi.fn(async () => ({ display: 'granted' })),
  },
}));
vi.mock('../nativeBridge', () => ({
  isNativeIos: () => true,
  ensureNotificationPermission: vi.fn(async () => true),
}));

const active = { id: 21000, name: 'Kreatin', dose: '5 g', time: '07:35', active: true };
async function withItems(items: typeof active[]) {
  await db.settings.put({ ...DEFAULT_SETTINGS, supplementRoutine: { items, dismissed: true, nextId: 21002 } });
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('supplement notification reconciliation', () => {
  it('only cancels supplement IDs and schedules active items daily at their local time', async () => {
    await withItems([active, { ...active, id: 21001, active: false }]);
    expect(await syncSupplementNotifications()).toBe('ready');
    expect(LocalNotifications.cancel).toHaveBeenCalledWith({ notifications: [{ id: 21000 }] });
    expect(LocalNotifications.schedule).toHaveBeenCalledWith({ notifications: [{
      id: 21000, title: 'Supplement-Routine', body: 'Kreatin · 5 g',
      schedule: { on: { hour: 7, minute: 35, second: 0 }, repeats: true },
      interruptionLevel: 'active',
    }] });
  });
  it('cancels reminders after disabling the last supplement', async () => {
    await withItems([{ ...active, active: false }]);
    expect(await syncSupplementNotifications()).toBe('ready');
    expect(LocalNotifications.cancel).toHaveBeenCalled();
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
  });
  it('reports denied permission without scheduling', async () => {
    await withItems([active]);
    vi.mocked(ensureNotificationPermission).mockResolvedValueOnce(false);
    expect(await syncSupplementNotifications(true)).toBe('permission');
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
  });
});
