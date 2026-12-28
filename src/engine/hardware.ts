import { Capacitor, registerPlugin } from '@capacitor/core';
import { useEffect, useRef } from 'react';

interface RestChimeBridge {
  play(options: { volume: number; foregroundOnly?: boolean }): Promise<{ played: boolean; ducked?: boolean; foregroundRejected?: boolean }>;
}
const nativeRestChime = registerPlugin<RestChimeBridge>('RestChime');

let audioCtx: AudioContext | null = null;
let listenersBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
  }
  if (!listenersBound) {
    listenersBound = true;
    const resumeIfNeeded = () => {
      if (audioCtx && audioCtx.state !== 'running') {
        void audioCtx.resume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        resumeIfNeeded();
      }
    });
    window.addEventListener('pointerdown', resumeIfNeeded, { passive: true });
    window.addEventListener('touchstart', resumeIfNeeded, { passive: true });
  }
  return audioCtx;
}

/**
 * Unlocks Web Audio inside a user gesture on iPhone Safari without touching
 * HTMLAudioElement, so Spotify / Apple Music playback is never interrupted.
 * Handles both 'suspended' and iOS WebKit's non-standard 'interrupted' state.
 */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio context restriction errors
  }
}

/**
 * Clear, resonant Apple-style harmonic triad chime audible over gym music
 * without pausing Spotify/Apple Music. Awaits AudioContext resume on iOS Safari
 * (including after screen-lock 'interrupted' state).
 */
export function playTimerChime(
  soundEnabled: boolean,
  volume: number = 0.45,
  foregroundOnly = false,
): void {
  if (!soundEnabled || (foregroundOnly && typeof document !== 'undefined' && document.hidden)) return;
  const clampedVol = Math.max(0.05, Math.min(1, volume));
  void (async () => {
    try {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
        const res = await nativeRestChime.play({ volume: clampedVol, ...(foregroundOnly ? { foregroundOnly: true } : {}) }).catch(() => ({ played: false, foregroundRejected: foregroundOnly }));
        if (res.played || res.foregroundRejected) return;
      }
      if (foregroundOnly && typeof document !== 'undefined' && document.hidden) return;
      const ctx = getAudioContext();
      if (!ctx) return;

      if (ctx.state !== 'running') {
        await ctx.resume();
      }

      const now = ctx.currentTime + 0.02;
      // Rising clear A-major bell triad (A5 -> C#6 -> E6) scaled by user's volume slider
      const notes = [
        { freq: 880, delay: 0, duration: 0.26, peak: 0.58 * clampedVol },
        { freq: 1108.73, delay: 0.13, duration: 0.26, peak: 0.64 * clampedVol },
        { freq: 1318.51, delay: 0.27, duration: 0.42, peak: 0.7 * clampedVol },
      ];

      notes.forEach(({ freq, delay, duration, peak }) => {
        const start = now + delay;

        // Primary bell tone (triangle cuts cleanly through music)
        const oscMain = ctx.createOscillator();
        const gainMain = ctx.createGain();
        oscMain.type = 'triangle';
        oscMain.frequency.setValueAtTime(freq, start);

        gainMain.gain.setValueAtTime(0.0001, start);
        gainMain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
        gainMain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        oscMain.connect(gainMain);
        gainMain.connect(ctx.destination);
        oscMain.start(start);
        oscMain.stop(start + duration + 0.02);

        // Soft upper octave shimmer (sine)
        const oscOver = ctx.createOscillator();
        const gainOver = ctx.createGain();
        oscOver.type = 'sine';
        oscOver.frequency.setValueAtTime(freq * 2, start);

        gainOver.gain.setValueAtTime(0.0001, start);
        gainOver.gain.exponentialRampToValueAtTime(peak * 0.22, start + 0.01);
        gainOver.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.7);

        oscOver.connect(gainOver);
        gainOver.connect(ctx.destination);
        oscOver.start(start);
        oscOver.stop(start + duration * 0.72 + 0.02);
      });
    } catch {
      // Ignore Web Audio errors if blocked by browser policy
    }
  })();
}

/**
 * Keeps the iPhone 16 Pro screen awake during rest intervals when the app is visible,
 * and re-acquires the lock automatically when the user unlocks the phone after a set.
 */
export function useScreenWakeLock(enabled: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (
      !enabled ||
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator)
    ) {
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        if (sentinelRef.current && !sentinelRef.current.released) return;
        sentinelRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Battery saver or unsupported environment; fail silently
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinelRef.current && !sentinelRef.current.released) {
        void sentinelRef.current.release().catch(() => {});
      }
      sentinelRef.current = null;
    };
  }, [enabled]);
}
