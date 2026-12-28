import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ensureNotificationPermission, readNotificationPermission, scheduleRestTimerNotification } from '../nativeBridge';
import { shouldOfferNotifications } from '../notificationAccess';

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core');
  return { ...actual, Capacitor: { ...actual.Capacitor, isNativePlatform: () => true, getPlatform: () => 'ios' } };
});
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {
  checkPermissions: vi.fn(), requestPermissions: vi.fn(), cancel: vi.fn(async () => {}),
  registerActionTypes: vi.fn(async () => {}), schedule: vi.fn(async () => ({ notifications: [] })),
} }));

const input = () => ({ endsAt: Date.now() + 90_000, exerciseName: 'Bench Press' });

describe('notification permission and contextual soft ask', () => {
  beforeEach(() => vi.clearAllMocks());

  it('offers the home soft ask once and preserves the native prompt if the user chooses later', () => {
    expect(shouldOfferNotifications('prompt', 'new', 'home')).toBe(true);
    expect(shouldOfferNotifications('prompt', 'later', 'home')).toBe(false);
    expect(shouldOfferNotifications('prompt', 'later', 'rest')).toBe(true);
    expect(shouldOfferNotifications('prompt', 'rest-shown', 'rest')).toBe(false);
    expect(shouldOfferNotifications('denied', 'new', 'home')).toBe(false);
    expect(shouldOfferNotifications('granted', 'later', 'rest')).toBe(false);
  });

  it('schedules passively and never consumes the undetermined permission on the first set', async () => {
    vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: 'prompt' });
    await scheduleRestTimerNotification(input());
    expect(LocalNotifications.requestPermissions).not.toHaveBeenCalled();
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
    vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: 'granted' });
    await scheduleRestTimerNotification(input());
    expect(LocalNotifications.schedule).toHaveBeenCalledOnce();
    expect(LocalNotifications.requestPermissions).not.toHaveBeenCalled();
  });

  it('calls the native dialog only for an explicit request and never repeats a denied permission', async () => {
    vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: 'prompt' });
    vi.mocked(LocalNotifications.requestPermissions).mockResolvedValue({ display: 'granted' });
    expect(await Promise.all([ensureNotificationPermission(), ensureNotificationPermission()])).toEqual([true, true]);
    expect(LocalNotifications.requestPermissions).toHaveBeenCalledOnce();
    vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: 'denied' });
    expect(await readNotificationPermission()).toBe('denied');
    expect(await ensureNotificationPermission()).toBe(false);
    expect(LocalNotifications.requestPermissions).toHaveBeenCalledOnce();
  });
});
