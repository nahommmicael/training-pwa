import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __setHapticsDriverForTests,
  haptics,
  isHapticsEnabled,
  setHapticsEnabled,
  type HapticsDriver,
} from '../haptics';

function createMockDriver(supported = true) {
  const events: string[] = [];
  const driver: HapticsDriver = {
    isSupported: () => supported,
    impact: (style) => events.push(`impact:${style}`),
    notification: (type) => events.push(`notification:${type}`),
    selectionStart: () => events.push('selection:start'),
    selectionChanged: () => events.push('selection:changed'),
    selectionEnd: () => events.push('selection:end'),
  };
  return { driver, events };
}

describe('haptics centralized service', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHapticsEnabled(true);
  });

  afterEach(() => {
    __setHapticsDriverForTests(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('routes signature moments to their presets and cancels native playback', async () => {
    const { driver, events } = createMockDriver(true);
    driver.texture = vi.fn(async () => true);
    driver.stopTexture = vi.fn();
    __setHapticsDriverForTests(driver);

    haptics.sandShift();
    vi.advanceTimersByTime(100);
    haptics.stoneClick();
    vi.advanceTimersByTime(100);
    haptics.setComplete({ isPr: true });
    vi.advanceTimersByTime(100);
    haptics.workoutFinished();
    vi.advanceTimersByTime(100);
    haptics.restTimerDone();
    vi.advanceTimersByTime(100);
    const handle = haptics.tierUpgrade(4);
    handle.cancel();
    await Promise.resolve();

    expect(vi.mocked(driver.texture).mock.calls.map(([preset]) => preset)).toEqual([
      'sandShift', 'stoneClick', 'weightLock', 'weightLock', 'restDone', 'goldPulse',
    ]);
    expect(driver.stopTexture).toHaveBeenLastCalledWith(vi.mocked(driver.texture).mock.calls.at(-1)?.[1]);
    expect(events).toEqual([]);
  });

  it('keeps quiet detents from interrupting signature patterns and respects cancellation', async () => {
    const { driver } = createMockDriver(true);
    driver.texture = vi.fn(async () => true);
    driver.stopTexture = vi.fn();
    __setHapticsDriverForTests(driver);

    haptics.sandShift();
    vi.advanceTimersByTime(100);
    haptics.detent();
    expect(driver.texture).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    haptics.detent();
    expect(driver.texture).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(100);
    const gold = haptics.tierUpgrade(4);
    vi.advanceTimersByTime(200);
    haptics.stoneClick();
    expect(driver.texture).toHaveBeenCalledTimes(3);
    gold.cancel();
    haptics.detent();
    expect(driver.texture).toHaveBeenCalledTimes(4);
    setHapticsEnabled(false);
    haptics.detent();
    expect(driver.texture).toHaveBeenCalledTimes(4);
    await Promise.resolve();
  });

  it('falls back silently if Core Haptics is unavailable', async () => {
    const { driver, events } = createMockDriver(true);
    driver.texture = vi.fn(async () => false);
    __setHapticsDriverForTests(driver);
    haptics.stoneClick();
    await Promise.resolve();
    expect(events).toEqual(['impact:medium']);
  });

  it('plays ascending beats for tierUpgrade and cancels cleanly on skip', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    const handle = haptics.tierUpgrade(4);
    vi.advanceTimersByTime(300);
    expect(events).toEqual(['impact:light']);

    // Cancel before the remaining beats fire (e.g. user tapped to skip)
    handle.cancel();
    vi.advanceTimersByTime(2000);
    expect(events).toEqual(['impact:light']);
  });

  it('plays full 4-beat gold cadence when not cancelled', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    haptics.tierUpgrade(4);
    vi.advanceTimersByTime(1500);
    expect(events).toEqual([
      'impact:light',
      'impact:medium',
      'impact:heavy',
      'notification:success',
    ]);
  });

  it('plays 2-beat architectural pulse for sculptureReveal', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    haptics.sculptureReveal();
    vi.advanceTimersByTime(1400);
    expect(events).toEqual(['impact:light', 'impact:medium']);
  });

  it('throttles rapid atlasSnap and stepperTick calls', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    haptics.atlasSnap();
    haptics.atlasSnap();
    haptics.atlasSnap();
    expect(events).toEqual(['impact:light']);

    vi.advanceTimersByTime(90);
    haptics.atlasSnap();
    expect(events).toEqual(['impact:light', 'impact:light']);
  });

  it('respects hapticsEnabled=false and cancels pending beats immediately', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    haptics.progressionApplied('up');
    expect(events).toEqual(['impact:light']);
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);

    vi.advanceTimersByTime(200);
    haptics.setComplete({ isPr: true });
    expect(events).toEqual(['impact:light']);
  });

  it('respects prefers-reduced-motion by suppressing reveal and collapsing tierUpgrade', () => {
    const { driver, events } = createMockDriver(true);
    __setHapticsDriverForTests(driver);

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));

    try {
      haptics.sculptureReveal();
      vi.advanceTimersByTime(2000);
      expect(events).toEqual([]);

      haptics.tierUpgrade(4);
      vi.advanceTimersByTime(2000);
      expect(events).toEqual(['notification:success']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
