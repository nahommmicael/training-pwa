import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';
export {
  beginHapticSelection,
  endHapticSelection,
  hapticImpact,
  hapticNotification,
  hapticSelection,
  haptics,
  isHapticsEnabled,
  setHapticsEnabled,
} from './haptics';

export const REST_TIMER_NOTIFICATION_ID = 1001;

export function isNativeIos(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export async function configureNativeStatusBar(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setOverlaysWebView({ overlay: true });
  } catch {
    // Ignore on unsupported platforms/simulators
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch {
    return false;
  }
}

export async function cancelRestTimerNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: REST_TIMER_NOTIFICATION_ID }],
    });
  } catch {
    // Ignore cancellation failures
  }
}

export async function scheduleRestTimerNotification(params: {
  endsAt: number;
  exerciseName: string;
  language?: 'de' | 'en';
  soundEnabled?: boolean;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { endsAt, exerciseName, language = 'de', soundEnabled = true } = params;

  await cancelRestTimerNotification();
  if (endsAt <= Date.now() + 1500) return;

  const granted = await ensureNotificationPermission();
  if (!granted) return;

  const isEn = language === 'en';
  const cleanName = exerciseName.trim();
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_TIMER_NOTIFICATION_ID,
          title: isEn ? 'Next set' : 'Nächster Satz',
          body: cleanName
            ? isEn
              ? `Rest is up. Continue with ${cleanName}.`
              : `Pause ist um. Weiter mit ${cleanName}.`
            : isEn
              ? 'Rest is up. Ready for your next set.'
              : 'Pause ist um. Bereit für deinen nächsten Satz.',
          schedule: { at: new Date(endsAt), allowWhileIdle: true },
          sound: soundEnabled ? 'default' : undefined,
        },
      ],
    });
  } catch {
    // Ignore scheduling failures gracefully
  }
}
