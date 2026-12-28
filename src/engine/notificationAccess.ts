import { LocalNotifications } from '@capacitor/local-notifications';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNativeIos } from './nativeBridge';

export interface AppForegroundState {
  isActive: boolean;
  activeSince: number;
}

interface NotificationAccessPlugin {
  trialReminderDate(): Promise<{ at: number }>;
  openSettings(): Promise<{ opened: boolean }>;
  getAppState(): Promise<AppForegroundState>;
  addListener(event: 'appStateChange', listener: (state: AppForegroundState) => void): Promise<PluginListenerHandle>;
}

const native = registerPlugin<NotificationAccessPlugin>('NotificationAccess');

export async function openNotificationSettings(): Promise<boolean> {
  if (!isNativeIos()) return false;
  try { return (await native.openSettings()).opened; } catch { return false; }
}

/** UIKit records the real activation timestamp, including when WebKit was suspended. */
export function observeAppForeground(listener: (state: AppForegroundState) => void): () => void {
  let released = false;
  let nativeHandle: PluginListenerHandle | undefined;
  let state: AppForegroundState = { isActive: !document.hidden, activeSince: Date.now() };
  const publish = (next: AppForegroundState) => {
    if (released) return;
    state = next;
    listener(next);
  };
  const onVisibility = () => {
    if (document.hidden) publish({ ...state, isActive: false });
    else if (!isNativeIos()) publish({ isActive: true, activeSince: Date.now() });
    else void native.getAppState().then(publish).catch(() => publish({ isActive: true, activeSince: Date.now() }));
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (isNativeIos()) {
    void native.addListener('appStateChange', publish).then(handle => {
      if (released) void handle.remove();
      else nativeHandle = handle;
    }).catch(() => {});
    void native.getAppState().then(publish).catch(() => publish(state));
  } else publish(state);
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', onVisibility);
    void nativeHandle?.remove();
  };
}

/** Native confirmation closes the race between a resumed WKWebView tick and its lifecycle event. */
export async function foregroundAtRestExpiry(endsAt: number): Promise<boolean> {
  if (document.hidden) return false;
  if (!isNativeIos()) return true;
  try {
    const state = await native.getAppState();
    return state.isActive && state.activeSince < endsAt && !document.hidden;
  } catch { return false; }
}

export type NotificationAskStage = 'new' | 'later' | 'rest-shown' | 'done';
export type NotificationPermission = 'unknown' | 'unavailable' | 'prompt' | 'granted' | 'denied';

export function shouldOfferNotifications(permission: NotificationPermission, stage: NotificationAskStage, context: 'home' | 'rest'): boolean {
  if (permission !== 'prompt') return false;
  return context === 'home' ? stage === 'new' : stage === 'new' || stage === 'later';
}

const ASK_KEY = 'omus-notification-ask-v1';
export function readNotificationAskStage(): NotificationAskStage {
  try {
    const value = localStorage.getItem(ASK_KEY);
    if (value === 'later' || value === 'rest-shown' || value === 'done') return value;
  } catch { /* localStorage may be unavailable */ }
  return 'new';
}

export function saveNotificationAskStage(stage: NotificationAskStage): void {
  try { localStorage.setItem(ASK_KEY, stage); } catch { /* keep the in-memory stage */ }
}


const trialReminderId = 31001;
let reminderQueue = Promise.resolve();
export function syncTrialReminder(en: boolean, annual: boolean) {
  if (!isNativeIos()) return;
  reminderQueue = reminderQueue.then(async () => {
    const { at } = annual ? await native.trialReminderDate() : { at: 0 };
    if (at <= Date.now() || (await LocalNotifications.checkPermissions()).display !== 'granted') {
      await LocalNotifications.cancel({ notifications: [{ id: trialReminderId }] });
      return;
    }
    await LocalNotifications.schedule({ notifications: [{
      id: trialReminderId, title: 'OMUS Pro',
      body: en ? 'Your trial ends in two days. Review your subscription in your Apple Account.' :
        'Dein Testzeitraum endet in zwei Tagen. Prüfe dein Abo in deinem Apple Account.',
      schedule: { at: new Date(at) },
    }] });
  }).catch(() => { /* Notification availability never determines access. */ });
}

/** The bridge returns a date only for a verified annual seven-day introductory period. */
export async function hasActiveTrial(): Promise<boolean> {
  if (!isNativeIos()) return false;
  try {
    const { at } = await native.trialReminderDate();
    return at > 0 && at + 2 * 86400000 > Date.now();
  } catch { return false; }
}
