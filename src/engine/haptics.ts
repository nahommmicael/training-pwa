import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticNotificationKind = 'success' | 'warning' | 'error';

export interface HapticHandle {
  cancel(): void;
}

export interface HapticsDriver {
  isSupported(): boolean;
  impact(style: HapticImpactStyle): void;
  notification(type: HapticNotificationKind): void;
  selectionStart(): void;
  selectionChanged(): void;
  selectionEnd(): void;
}

const IMPACT_MAP: Record<HapticImpactStyle, ImpactStyle> = {
  light: ImpactStyle.Light,
  medium: ImpactStyle.Medium,
  heavy: ImpactStyle.Heavy,
};

const NOTIFICATION_MAP: Record<HapticNotificationKind, NotificationType> = {
  success: NotificationType.Success,
  warning: NotificationType.Warning,
  error: NotificationType.Error,
};

const capacitorDriver: HapticsDriver = {
  isSupported() {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  },
  impact(style) {
    void Haptics.impact({ style: IMPACT_MAP[style] }).catch(() => {});
  },
  notification(type) {
    void Haptics.notification({ type: NOTIFICATION_MAP[type] }).catch(() => {});
  },
  selectionStart() {
    void Haptics.selectionStart().catch(() => {});
  },
  selectionChanged() {
    void Haptics.selectionChanged().catch(() => {});
  },
  selectionEnd() {
    void Haptics.selectionEnd().catch(() => {});
  },
};

let activeDriver: HapticsDriver = capacitorDriver;
let hapticsEnabled = true;
let selectionDepth = 0;
let activeSequenceCancel: (() => void) | null = null;
const lastTriggeredByChannel = new Map<string, number>();

const NOOP_HANDLE: HapticHandle = { cancel() {} };

export function __setHapticsDriverForTests(driver: HapticsDriver | null): void {
  activeDriver = driver ?? capacitorDriver;
  lastTriggeredByChannel.clear();
  selectionDepth = 0;
  activeSequenceCancel?.();
  activeSequenceCancel = null;
}

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
  if (!enabled) {
    activeSequenceCancel?.();
    activeSequenceCancel = null;
  }
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabled;
}

function prefersReducedMotion(): boolean {
  try {
    const mm =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia
        : typeof globalThis.matchMedia === 'function'
          ? globalThis.matchMedia
          : null;
    return mm ? mm('(prefers-reduced-motion: reduce)').matches : false;
  } catch {
    return false;
  }
}

function canFire(): boolean {
  if (!hapticsEnabled) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  return activeDriver.isSupported();
}

function shouldThrottle(channel: string, minIntervalMs: number): boolean {
  const now = Date.now();
  const prev = lastTriggeredByChannel.get(channel) ?? 0;
  if (now - prev < minIntervalMs) return true;
  lastTriggeredByChannel.set(channel, now);
  return false;
}

type SequenceStep =
  | { atMs: number; kind: 'impact'; style: HapticImpactStyle }
  | { atMs: number; kind: 'notification'; type: HapticNotificationKind }
  | { atMs: number; kind: 'selection' };

function runSequence(steps: SequenceStep[]): HapticHandle {
  if (!canFire() || steps.length === 0) return NOOP_HANDLE;

  // Avoid overlapping choreographies when the user rapidly triggers another celebration
  activeSequenceCancel?.();

  let cancelled = false;
  const timers: ReturnType<typeof setTimeout>[] = [];

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    for (const id of timers) globalThis.clearTimeout(id);
    timers.length = 0;
    if (activeSequenceCancel === cancel) activeSequenceCancel = null;
  };
  activeSequenceCancel = cancel;

  const fireStep = (step: SequenceStep) => {
    if (cancelled || !canFire()) return;
    if (step.kind === 'impact') activeDriver.impact(step.style);
    else if (step.kind === 'notification') activeDriver.notification(step.type);
    else hapticSelection();
  };

  for (const step of steps) {
    if (step.atMs <= 0) {
      fireStep(step);
    } else {
      const id = globalThis.setTimeout(() => fireStep(step), step.atMs);
      timers.push(id);
    }
  }

  return { cancel };
}

// ---------------------------------------------------------------------------
// Low-level primitives (re-exported by nativeBridge for full compatibility)
// ---------------------------------------------------------------------------

export function hapticImpact(style: HapticImpactStyle = 'light'): void {
  if (!canFire()) return;
  activeDriver.impact(style);
}

export function hapticNotification(type: HapticNotificationKind = 'success'): void {
  if (!canFire()) return;
  activeDriver.notification(type);
}

export function beginHapticSelection(): void {
  if (!canFire()) return;
  if (selectionDepth++ === 0) activeDriver.selectionStart();
}

export function endHapticSelection(): void {
  if (selectionDepth === 0) return;
  if (--selectionDepth === 0 && activeDriver.isSupported()) {
    activeDriver.selectionEnd();
  }
}

export function hapticSelection(): void {
  if (!canFire()) return;
  if (shouldThrottle('selection', 32)) return;
  const standalone = selectionDepth === 0;
  if (standalone) beginHapticSelection();
  activeDriver.selectionChanged();
  if (standalone) endHapticSelection();
}

// ---------------------------------------------------------------------------
// Semantic, HIG-aligned haptic choreography API
// ---------------------------------------------------------------------------

export const haptics = {
  /** Subtle debounced stepper tick for +/- weight & rep adjustments. */
  stepperTick(): void {
    if (!canFire() || shouldThrottle('stepper', 35)) return;
    activeDriver.impact('light');
  },

  /** Tactile 90° cardinal detent while rotating/stepping the 3D Muscle Atlas. */
  atlasSnap(): void {
    if (!canFire() || shouldThrottle('atlas-snap', 80)) return;
    activeDriver.impact('light');
  },

  /**
   * 3D Sculpture Onboarding Reveal:
   * Calm 2-beat architectural pulse synced to the thermal muscle bloom (350 ms + 1250 ms)
   * instead of a droning continuous vibration. Suppressed under Reduced Motion.
   */
  sculptureReveal(): HapticHandle {
    if (!canFire() || prefersReducedMotion()) return NOOP_HANDLE;
    return runSequence([
      { atMs: 360, kind: 'impact', style: 'light' },
      { atMs: 1240, kind: 'impact', style: 'medium' },
    ]);
  },

  /**
   * Earned Strength Tier Upgrade (Basalt -> Quartz -> Bronze -> Silver -> Gold):
   * 3 ascending beats synced with the metallic wave rising across the 3D sculpture.
   * Gold (tier 4) adds a crisp heavy anchor right before the success resolution.
   * Collapses to a single calm success pulse under Reduced Motion.
   */
  tierUpgrade(tierIndex = 1): HapticHandle {
    if (!canFire()) return NOOP_HANDLE;
    if (prefersReducedMotion()) {
      activeDriver.notification('success');
      return NOOP_HANDLE;
    }
    const isGold = tierIndex >= 4;
    return runSequence(
      isGold
        ? [
            { atMs: 280, kind: 'impact', style: 'light' },
            { atMs: 760, kind: 'impact', style: 'medium' },
            { atMs: 1220, kind: 'impact', style: 'heavy' },
            { atMs: 1380, kind: 'notification', type: 'success' },
          ]
        : [
            { atMs: 280, kind: 'impact', style: 'light' },
            { atMs: 760, kind: 'impact', style: 'medium' },
            { atMs: 1280, kind: 'notification', type: 'success' },
          ],
    );
  },

  /**
   * Set completion feedback scaled cleanly to significance:
   * - Normal set: solid medium impact
   * - Last set of exercise: clean success notification
   * - Personal Record in set: crisp 2-beat celebration (light -> success)
   * - Exercise strength tier level-up: 3-beat ascending cadence
   */
  setComplete(outcome: {
    allSetsDone?: boolean;
    isPr?: boolean;
    isLevelUp?: boolean;
  } = {}): HapticHandle {
    if (!canFire()) return NOOP_HANDLE;
    const reduced = prefersReducedMotion();

    if (outcome.isLevelUp) {
      if (reduced) {
        activeDriver.notification('success');
        return NOOP_HANDLE;
      }
      return runSequence([
        { atMs: 0, kind: 'impact', style: 'light' },
        { atMs: 90, kind: 'impact', style: 'medium' },
        { atMs: 200, kind: 'notification', type: 'success' },
      ]);
    }

    if (outcome.isPr) {
      if (reduced) {
        activeDriver.notification('success');
        return NOOP_HANDLE;
      }
      return runSequence([
        { atMs: 0, kind: 'impact', style: 'light' },
        { atMs: 85, kind: 'notification', type: 'success' },
      ]);
    }

    if (outcome.allSetsDone) {
      activeDriver.notification('success');
      return NOOP_HANDLE;
    }

    activeDriver.impact('medium');
    return NOOP_HANDLE;
  },

  /** Soft undo tap when unchecking a completed set. */
  setUnchecked(): void {
    if (!canFire()) return;
    activeDriver.impact('light');
  },

  /**
   * Applying a live progression adjustment:
   * - 'up' (bump weight): ascending light -> medium
   * - 'down' (deload / extra rest): settling medium -> light
   */
  progressionApplied(direction: 'up' | 'down' = 'up'): HapticHandle {
    if (!canFire()) return NOOP_HANDLE;
    if (prefersReducedMotion()) {
      activeDriver.impact('light');
      return NOOP_HANDLE;
    }
    return runSequence(
      direction === 'up'
        ? [
            { atMs: 0, kind: 'impact', style: 'light' },
            { atMs: 70, kind: 'impact', style: 'medium' },
          ]
        : [
            { atMs: 0, kind: 'impact', style: 'medium' },
            { atMs: 75, kind: 'impact', style: 'light' },
          ],
    );
  },

  /** Workout finish confirmation (PR / tier-up vs standard session). */
  workoutFinished(opts: { hasPr?: boolean; hasTierUp?: boolean } = {}): HapticHandle {
    if (!canFire()) return NOOP_HANDLE;
    if (opts.hasTierUp) {
      // TierUpgradeOverlay will play its own synced choreography when closed/opened;
      // give an immediate crisp confirmation now.
      activeDriver.notification('success');
      return NOOP_HANDLE;
    }
    if (opts.hasPr) {
      if (prefersReducedMotion()) {
        activeDriver.notification('success');
        return NOOP_HANDLE;
      }
      return runSequence([
        { atMs: 0, kind: 'impact', style: 'medium' },
        { atMs: 110, kind: 'notification', type: 'success' },
      ]);
    }
    activeDriver.impact('medium');
    return NOOP_HANDLE;
  },

  /** Rest timer finished. */
  restTimerDone(): void {
    if (!canFire()) return;
    activeDriver.notification('success');
  },

  /** Selection tick for segmented controls, pickers, sliders (throttled). */
  selection(): void {
    hapticSelection();
  },
};
