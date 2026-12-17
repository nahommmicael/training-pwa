import React, { useEffect, useRef, useState } from 'react';
import { Check, Volume2, VolumeX, X } from 'lucide-react';
import type { RestTimerState } from '../../types/training';
import { playTimerChime, unlockAudio } from '../../engine/hardware';

interface FloatingRestTimerProps {
  timer: RestTimerState | null;
  soundEnabled: boolean;
  soundVolume: number;
  onAdjustSeconds: (deltaSec: number) => void;
  onDismiss: () => void;
  onToggleSound: () => void;
}

export const FloatingRestTimer: React.FC<FloatingRestTimerProps> = ({
  timer,
  soundEnabled,
  soundVolume,
  onAdjustSeconds,
  onDismiss,
  onToggleSound,
}) => {
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const chimedEndsAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!timer) {
      setRemainingMs(0);
      return;
    }

    let frameId = 0;

    const update = () => {
      const remMs = Math.max(0, timer.endsAt - Date.now());
      setRemainingMs(remMs);
      if (remMs === 0 && chimedEndsAtRef.current !== timer.endsAt) {
        chimedEndsAtRef.current = timer.endsAt;
        playTimerChime(soundEnabled, soundVolume);
      }
      if (remMs > 0) {
        frameId = window.requestAnimationFrame(update);
      }
    };

    update();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        window.cancelAnimationFrame(frameId);
        update();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timer, soundEnabled, soundVolume]);

  const remainingSec = Math.ceil(remainingMs / 1000);

  useEffect(() => {
    if (!timer || remainingSec > 0) return;
    const autoClose = window.setTimeout(() => {
      onDismiss();
    }, 6500);
    return () => window.clearTimeout(autoClose);
  }, [timer, remainingSec, onDismiss]);

  if (!timer) return null;

  const isDone = remainingSec === 0;
  const totalMs = Math.max(1000, timer.durationSec * 1000);
  const ratio = Math.min(1, Math.max(0, remainingMs / totalMs));

  const ringSize = 40;
  const ringStroke = 3.2;
  const radius = (ringSize - ringStroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const mins = Math.floor(remainingSec / 60);
  const secs = String(remainingSec % 60).padStart(2, '0');

  return (
    <div className="fixed left-0 right-0 bottom-[calc(70px+var(--safe-bottom))] z-40 px-3 pointer-events-none">
      <div
        className={`pointer-events-auto mx-auto max-w-md rounded-[22px] overflow-hidden animate-timer-in transition-colors frosted-bar shadow-[0_14px_38px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.12)] ${
          isDone ? 'bg-[#112617]/88 animate-timer-done' : ''
        }`}
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Compact Circular SVG Countdown Ring */}
            <div
              className="relative flex items-center justify-center shrink-0"
              style={{ width: ringSize, height: ringSize }}
            >
              {isDone ? (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-green/20 text-accent-green animate-check-pop">
                  <Check className="h-4 w-4" strokeWidth={2.5} />
                </div>
              ) : (
                <>
                  <svg
                    width={ringSize}
                    height={ringSize}
                    viewBox={`0 0 ${ringSize} ${ringSize}`}
                    className="-rotate-90"
                  >
                    <circle
                      cx={ringSize / 2}
                      cy={ringSize / 2}
                      r={radius}
                      fill="none"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth={ringStroke}
                    />
                    <circle
                      cx={ringSize / 2}
                      cy={ringSize / 2}
                      r={radius}
                      fill="none"
                      stroke="#0A84FF"
                      strokeWidth={ringStroke}
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                  <span className="absolute text-[10px] font-bold text-white tabular-nums">
                    {mins}:{secs}
                  </span>
                </>
              )}
            </div>

            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-white truncate">
                {isDone ? 'Pause beendet – bereit!' : 'Satzpause'}
              </p>
              <p className="text-[11px] text-ink-secondary truncate">
                {timer.exerciseName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                if (!soundEnabled) {
                  playTimerChime(true, soundVolume);
                }
                onToggleSound();
              }}
              aria-label={soundEnabled ? 'Ton aus' : 'Ton an'}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.08] text-ink-secondary active:bg-white/[0.15]"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <VolumeX className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
            {!isDone && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onAdjustSeconds(-15);
                  }}
                  className="h-8 px-2.5 rounded-xl bg-white/[0.08] text-[12px] font-medium text-white tabular-nums active:bg-white/[0.16]"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onAdjustSeconds(15);
                  }}
                  className="h-8 px-2.5 rounded-xl bg-white/[0.08] text-[12px] font-medium text-white tabular-nums active:bg-white/[0.16]"
                >
                  +15s
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Timer schließen"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.08] text-ink-secondary active:bg-white/[0.16]"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
