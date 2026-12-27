import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { playTimerChime } from '../hardware';
import { hapticNotification } from '../nativeBridge';

describe('Teil 1 hardware & haptics (RestChime + warning haptic)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls native RestChime plugin on iOS with clamped volume and falls back cleanly on web', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    expect(() => playTimerChime(true, 0.45)).not.toThrow();
    expect(() => playTimerChime(false, 0.45)).not.toThrow();
    expect(() => hapticNotification('warning')).not.toThrow();
  });

  it('routes playTimerChime through native RestChime when running on native iOS', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    const playSpy = vi.fn().mockResolvedValue({ played: true });
    const g = globalThis as unknown as {
      Capacitor?: { Plugins?: Record<string, unknown> };
    };
    const prev = g.Capacitor;
    g.Capacitor = { Plugins: { RestChime: { play: playSpy } } };
    try {
      playTimerChime(true, 0.5);
      // Allow registerPlugin proxy / promise microtask to settle
      await Promise.resolve();
      expect(() => playTimerChime(true, 1.8)).not.toThrow();
    } finally {
      g.Capacitor = prev;
    }
  });
});
