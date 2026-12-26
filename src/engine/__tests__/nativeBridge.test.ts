import { describe, expect, it } from 'vitest';
import {
  cancelRestTimerNotification,
  configureNativeStatusBar,
  ensureNotificationPermission,
  hapticImpact,
  hapticNotification,
  hapticSelection,
  isNativeIos,
  registerRestTimerActionListener,
  REST_TIMER_ACTION_TYPE_ID,
  REST_TIMER_ADD_30S_ACTION_ID,
  REST_TIMER_NOTIFICATION_ID,
  scheduleRestTimerNotification,
} from '../nativeBridge';

describe('nativeBridge (web & vitest safe fallbacks)', () => {
  it('reports non-native in test/web environment and uses stable notification IDs', () => {
    expect(isNativeIos()).toBe(false);
    expect(REST_TIMER_NOTIFICATION_ID).toBe(1001);
    expect(REST_TIMER_ACTION_TYPE_ID).toBe('REST_TIMER_ACTIONS');
    expect(REST_TIMER_ADD_30S_ACTION_ID).toBe('ADD_30S');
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
        nextSetNumber: 2,
        totalSets: 3,
        language: 'en',
        soundEnabled: true,
      }),
    ).resolves.toBeUndefined();
    const cleanup = await registerRestTimerActionListener(() => {});
    expect(() => cleanup()).not.toThrow();
  });
});
