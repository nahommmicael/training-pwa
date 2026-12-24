import { describe, expect, it } from 'vitest';
import {
  cancelRestTimerNotification,
  configureNativeStatusBar,
  ensureNotificationPermission,
  hapticImpact,
  hapticNotification,
  hapticSelection,
  isNativeIos,
  REST_TIMER_NOTIFICATION_ID,
  scheduleRestTimerNotification,
} from '../nativeBridge';

describe('nativeBridge (web & vitest safe fallbacks)', () => {
  it('reports non-native in test/web environment and uses a stable notification ID', () => {
    expect(isNativeIos()).toBe(false);
    expect(REST_TIMER_NOTIFICATION_ID).toBe(1001);
  });

  it('no-ops cleanly without throwing for all haptic & notification calls on web', async () => {
    expect(() => hapticImpact('light')).not.toThrow();
    expect(() => hapticImpact('medium')).not.toThrow();
    expect(() => hapticNotification('success')).not.toThrow();
    expect(() => hapticSelection()).not.toThrow();

    await expect(configureNativeStatusBar()).resolves.toBeUndefined();
    await expect(ensureNotificationPermission()).resolves.toBe(false);
    await expect(cancelRestTimerNotification()).resolves.toBeUndefined();
    await expect(
      scheduleRestTimerNotification({
        endsAt: Date.now() + 90_000,
        exerciseName: 'Bench Press',
        language: 'en',
        soundEnabled: true,
      }),
    ).resolves.toBeUndefined();
  });
});
