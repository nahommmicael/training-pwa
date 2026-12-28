import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureNotificationPermission, isNativeIos, readNotificationPermission } from './nativeBridge';
import {
  observeAppForeground, openNotificationSettings, readNotificationAskStage,
  saveNotificationAskStage, shouldOfferNotifications,
  type AppForegroundState, type NotificationPermission, type NotificationAskStage,
} from './notificationAccess';

export function useAppForeground(): AppForegroundState {
  const [state, setState] = useState<AppForegroundState>(() => ({
    isActive: !isNativeIos() && !document.hidden,
    activeSince: Date.now(),
  }));
  useEffect(() => observeAppForeground(setState), []);
  return state;
}

export interface NotificationAccessController {
  permission: NotificationPermission;
  busy: boolean;
  homeOffer: boolean;
  restOffer: boolean;
  later: () => void;
  dismissRest: () => void;
  request: () => Promise<boolean>;
  openSettings: () => Promise<boolean>;
}

export function useNotificationAccess(foreground: AppForegroundState, restInstance: string | null): NotificationAccessController {
  const [permission, setPermission] = useState<NotificationPermission>(isNativeIos() ? 'unknown' : 'unavailable');
  const [stage, setStage] = useState<NotificationAskStage>(readNotificationAskStage);
  const [restOfferFor, setRestOfferFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);
  const mark = useCallback((next: NotificationAskStage) => {
    saveNotificationAskStage(next);
    setStage(next);
  }, []);

  useEffect(() => {
    if (!foreground.isActive || updating.current) return;
    let cancelled = false;
    void readNotificationPermission().then(next => { if (!cancelled && !updating.current) setPermission(next); });
    return () => { cancelled = true; };
  }, [foreground.isActive, foreground.activeSince]);

  useEffect(() => {
    if (restInstance && shouldOfferNotifications(permission, stage, 'rest')) {
      setRestOfferFor(restInstance);
      mark('rest-shown');
    }
  }, [permission, stage, restInstance, mark]);

  const request = useCallback(async () => {
    if (updating.current) return false;
    updating.current = true;
    setBusy(true);
    mark('done');
    try {
      const granted = await ensureNotificationPermission();
      setPermission(await readNotificationPermission());
      return granted;
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }, [mark]);

  return {
    permission, busy, homeOffer: shouldOfferNotifications(permission, stage, 'home'),
    restOffer: permission === 'prompt' && restInstance !== null && restInstance === restOfferFor && stage === 'rest-shown',
    later: () => mark('later'), dismissRest: () => mark('done'), request, openSettings: openNotificationSettings,
  };
}
