import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIconOptIn, getCurrentIcon, ICON_SETTLE_MS, iconForTheme, setIcon } from '../appIcon';

describe('Onboarding app icon opt-in', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('only offers a different supported icon and never writes while browsing', () => {
    const change = vi.fn();
    const flow = createIconOptIn(change);
    for (const theme of ['graphite', 'rose', 'blue', 'beige'] as const) {
      expect(flow.visible(theme)).toBe(false);
      expect(flow.visible(theme, iconForTheme(theme))).toBe(false);
      expect(flow.visible(theme, 'graphit')).toBe(theme !== 'graphite');
    }
    expect(change).not.toHaveBeenCalled();
  });

  it('queues consent on Continue and waits for reveal completion and screen settle', async () => {
    const change = vi.fn().mockResolvedValue(true);
    const flow = createIconOptIn(change);
    flow.queue('blue', 'graphit', true);
    expect(change).not.toHaveBeenCalled();
    flow.settle(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(change).not.toHaveBeenCalled();
    flow.settle(true);
    await vi.advanceTimersByTimeAsync(ICON_SETTLE_MS - 1);
    expect(change).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('blue');
    flow.settle(true);
    flow.queue('rose', 'blue', true);
    flow.settle(true);
    await vi.runAllTimersAsync();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('supports an immediate reveal completion, with cleanup and restart under StrictMode', async () => {
    const change = vi.fn().mockResolvedValue(true);
    const flow = createIconOptIn(change);
    flow.queue('beige', 'graphit', true);
    const cleanup = flow.settle(true);
    cleanup?.();
    flow.settle(true);
    flow.settle(true);
    await vi.advanceTimersByTimeAsync(ICON_SETTLE_MS);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('beige');
  });

  it('cancels the timer on departure and respects changed consent or theme on return', async () => {
    const change = vi.fn().mockResolvedValue(true);
    const flow = createIconOptIn(change);
    flow.queue('blue', 'graphit', true);
    const cleanup = flow.settle(true);
    await vi.advanceTimersByTimeAsync(100);
    cleanup?.();
    flow.cancel();
    await vi.runAllTimersAsync();
    flow.queue('blue', 'graphit', false);
    flow.settle(true);
    flow.queue('rose', 'rose', true);
    flow.settle(true);
    await vi.runAllTimersAsync();
    expect(change).not.toHaveBeenCalled();
    flow.queue('rose', 'graphit', true);
    flow.settle(true);
    await vi.runAllTimersAsync();
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('rose');
  });

  it('contains native failures and falls back safely on the web', async () => {
    const change = vi.fn().mockRejectedValue(new Error('cancelled'));
    const flow = createIconOptIn(change);
    flow.queue('rose', 'blue', true);
    flow.settle(true);
    await vi.runAllTimersAsync();
    expect(change).toHaveBeenCalledTimes(1);
    expect(flow.visible('rose', 'blue')).toBe(false);
    expect((await getCurrentIcon()).supported).toBe(false);
    await expect(setIcon('rose')).resolves.toBe(false);
    const web = createIconOptIn();
    web.queue('rose', 'graphit', true);
    web.settle(true);
    await vi.runAllTimersAsync();
    expect(web.visible('rose', 'graphit')).toBe(false);
  });
});
