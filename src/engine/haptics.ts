import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { playTexture, stopTexture, supportsTextureHaptics, type TexturePreset } from './textureHaptics';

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
  texture?(preset: TexturePreset, id: string): Promise<boolean>;
  stopTexture?(id?: string): void;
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
  texture(preset, id) { return playTexture(preset, id); },
  stopTexture,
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
let textureId = 0;
let textureBusyUntil = 0;
let goldBusyUntil = 0;
const TEXTURE_DURATION_MS: Record<TexturePreset, number> = {
  sandShift: 190, stoneClick: 35, goldPulse: 780, weightLock: 165, restDone: 250, detent: 25,
};
let activeTextureCancel: (() => void) | null = null;
let activeSequenceCancel: (() => void) | null = null;
const lastTriggeredByChannel = new Map<string, number>();

const NOOP_HANDLE: HapticHandle = { cancel() {} };

export function __setHapticsDriverForTests(driver: HapticsDriver | null): void {
  activeTextureCancel?.();
  activeDriver = driver ?? capacitorDriver;
  lastTriggeredByChannel.clear();
  textureBusyUntil = 0;
  goldBusyUntil = 0;
  selectionDepth = 0;
  activeSequenceCancel?.();
  activeSequenceCancel = null;
}

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabled = enabled;
  if (!enabled) {
    activeTextureCancel?.();
    activeDriver.stopTexture?.();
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

/** Native texture with one cancellable owner and a silent legacy fallback. */
function signature(preset: TexturePreset, fallback: () => HapticHandle, directSelection = false): HapticHandle {
  if (!canFire()) return NOOP_HANDLE;
  if (activeDriver === capacitorDriver && !supportsTextureHaptics()) return fallback();
  const driver = activeDriver;
  if (!driver.texture) return fallback();
  const now = Date.now();
  if (preset !== 'goldPulse' && now < goldBusyUntil) return NOOP_HANDLE;
  if (preset === 'detent' && now < textureBusyUntil) return NOOP_HANDLE;
  if (preset !== 'goldPulse' && shouldThrottle(directSelection ? 'region-texture' : 'texture', 90)) return NOOP_HANDLE;

  activeSequenceCancel?.();
  activeTextureCancel?.();
  const id = String(++textureId);
  textureBusyUntil = now + TEXTURE_DURATION_MS[preset];
  if (preset === 'goldPulse') goldBusyUntil = textureBusyUntil;
  let cancelled = false;
  let fallbackHandle: HapticHandle | undefined;
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    driver.stopTexture?.(id);
    fallbackHandle?.cancel();
    if (activeTextureCancel === cancel) {
      activeTextureCancel = null;
      textureBusyUntil = 0;
      goldBusyUntil = 0;
    }
  };
  activeTextureCancel = cancel;

  const onUnavailable = () => {
    if (!cancelled && canFire() && activeDriver === driver) fallbackHandle = fallback();
  };
  void driver.texture(preset, id).then((handled) => {
    if (!handled) onUnavailable();
  }).catch(onUnavailable);
  return { cancel };
}

function impactFallback(style: HapticImpactStyle): HapticHandle {
  activeDriver.impact(style);
  return NOOP_HANDLE;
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
  if (!canFire() || Date.now() < textureBusyUntil) return;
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
    haptics.detent();
  },

  /** Tactile 90° cardinal detent while rotating/stepping the 3D Muscle Atlas. */
  atlasSnap(): void {
    if (!canFire() || shouldThrottle('atlas-snap', 80)) return;
    haptics.detent();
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

  /** A very light tactile stop for precise, committed selections. */
  detent(): HapticHandle {
    return signature('detent', () => impactFallback('light'));
  },

  regionDetent(): HapticHandle {
    return signature('detent', () => impactFallback('light'), true);
  },

  /** Texture for an actual stone/theme change. */
  sandShift(): HapticHandle {
    if (prefersReducedMotion()) {
      if (canFire()) return impactFallback('light');
      return NOOP_HANDLE;
    }
    return signature('sandShift', () => impactFallback('light'));
  },

  /** Confirmation for completed sets and committed save actions. */
  stoneClick(): HapticHandle {
    return signature('stoneClick', () => impactFallback('medium'));
  },

  /** Gold swell on the visual peak; the overlay owns cancellation. */
  tierUpgrade(tierIndex = 1): HapticHandle {
    if (!canFire()) return NOOP_HANDLE;
    if (prefersReducedMotion()) {
      activeDriver.notification('success');
      return NOOP_HANDLE;
    }
    return signature('goldPulse', () => runSequence(
      tierIndex >= 4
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
    ));
  },

  /** PRs get the grounded double impulse. Level-up swell belongs to the overlay. */
  setComplete(outcome: {
    allSetsDone?: boolean;
    isPr?: boolean;
    isLevelUp?: boolean;
  } = {}): HapticHandle {
    if (outcome.isPr || outcome.isLevelUp) {
      return signature('weightLock', () => {
        if (prefersReducedMotion()) {
          activeDriver.notification('success');
          return NOOP_HANDLE;
        }
        return runSequence([
          { atMs: 0, kind: 'impact', style: 'medium' },
          { atMs: 110, kind: 'notification', type: 'success' },
        ]);
      });
    }
    return haptics.stoneClick();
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

  weightLock(): HapticHandle {
    return signature('weightLock', () => runSequence([
      { atMs: 0, kind: 'impact', style: 'medium' },
      { atMs: 110, kind: 'notification', type: 'success' },
    ]));
  },

  /** Grounded finish confirmation, including PRs. */
  workoutFinished(_opts: { hasPr?: boolean; hasTierUp?: boolean } = {}): HapticHandle {
    return haptics.weightLock();
  },

  /** Rest timer finished in the foreground. */
  restTimerDone(): void {
    signature('restDone', () => {
      activeDriver.notification('success');
      return NOOP_HANDLE;
    });
  },

  /** Selection tick for segmented controls, pickers, sliders (throttled). */
  selection(): void {
    haptics.detent();
  },
};
