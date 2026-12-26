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
export const REST_TIMER_ACTION_TYPE_ID = 'REST_TIMER_ACTIONS';
export const REST_TIMER_ADD_30S_ACTION_ID = 'ADD_30S';

let registeredActionLang: 'de' | 'en' | null = null;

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

async function ensureRestTimerActionType(language: 'de' | 'en'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (registeredActionLang === language) return;
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: REST_TIMER_ACTION_TYPE_ID,
          actions: [
            {
              id: REST_TIMER_ADD_30S_ACTION_ID,
              title: language === 'en' ? '+30s' : '+30 Sek.',
              foreground: false,
            },
          ],
        },
      ],
    });
    registeredActionLang = language;
  } catch {
    // Ignore on unsupported platforms
  }
}

export async function registerRestTimerActionListener(
  onAdd30Seconds: () => void | Promise<void>,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  try {
    const handle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        if (event.actionId === REST_TIMER_ADD_30S_ACTION_ID) {
          void onAdd30Seconds();
        }
      },
    );
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function scheduleRestTimerNotification(params: {
  endsAt: number;
  exerciseName: string;
  nextSetNumber?: number;
  totalSets?: number;
  language?: 'de' | 'en';
  soundEnabled?: boolean;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const {
    endsAt,
    exerciseName,
    nextSetNumber,
    totalSets,
    language = 'de',
    soundEnabled = true,
  } = params;

  await cancelRestTimerNotification();
  if (endsAt <= Date.now() + 1500) return;

  const granted = await ensureNotificationPermission();
  if (!granted) return;

  await ensureRestTimerActionType(language);

  const isEn = language === 'en';
  const cleanName = exerciseName.trim();
  const hasSetContext =
    typeof nextSetNumber === 'number' &&
    typeof totalSets === 'number' &&
    nextSetNumber >= 1 &&
    totalSets >= nextSetNumber;
  const title = hasSetContext
    ? isEn
      ? `Next up: Set ${nextSetNumber} of ${totalSets}`
      : `Bereit für Satz ${nextSetNumber} von ${totalSets}`
    : isEn
      ? 'Ready for the next set'
      : 'Bereit für den nächsten Satz';
  const body = cleanName
    ? isEn
      ? `${cleanName} · Rest complete, keep your rhythm.`
      : `${cleanName} · Pause vorbei, weiter im Rhythmus.`
    : isEn
      ? 'Rest complete. Keep your rhythm.'
      : 'Pause vorbei, weiter im Rhythmus.';

  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_TIMER_NOTIFICATION_ID,
          title,
          body,
          schedule: { at: new Date(endsAt), allowWhileIdle: true },
          sound: soundEnabled ? 'rest_chime.wav' : undefined,
          // TODO: Re-enable timeSensitive with a paid Apple Developer account.
          interruptionLevel: 'active',
          actionTypeId: REST_TIMER_ACTION_TYPE_ID,
        },
      ],
    });
  } catch {
    // Ignore scheduling failures gracefully
  }
}
