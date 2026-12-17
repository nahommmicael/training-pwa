import React, { useEffect, useRef, useState } from 'react';
import { Check, Volume2, VolumeX, X } from 'lucide-react';
import type { RestTimerState } from '../../types/training';
import { playTimerChime, unlockAudio } from '../../engine/hardware';

interface FloatingRestTimerProps {
  timer: RestTimerState | null;
  soundEnabled: boolean;
  onAdjustSeconds: (deltaSec: number) => void;
  onDismiss: () => void;
  onToggleSound: () => void;
}

export const FloatingRestTimer: React.FC<FloatingRestTimerProps> = ({
  timer,
  soundEnabled,
  onAdjustSeconds,
  onDismiss,
  onToggleSound,
}) => {
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const chimedEndsAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!timer) {
      setRemainingSec(0);
      return;
    }

    const update = () => {
      const rem = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
      setRemainingSec(rem);
      if (rem === 0 && chimedEndsAtRef.current !== timer.endsAt) {
        chimedEndsAtRef.current = timer.endsAt;
        playTimerChime(soundEnabled);
      }
    };

    update();
    const interval = window.setInterval(update, 250);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        update();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timer, soundEnabled]);

  useEffect(() => {
    if (!timer || remainingSec > 0) return;
    const autoClose = window.setTimeout(() => {
      onDismiss();
    }, 6500);
    return () => window.clearTimeout(autoClose);
  }, [timer, remainingSec, onDismiss]);

  if (!timer) return null;

  const isDone = remainingSec === 0;
  const pct =
    timer.durationSec > 0
      ? Math.min(100, Math.max(0, (remainingSec / timer.durationSec) * 100))
      : 0;

  const mins = Math.floor(remainingSec / 60);
  const secs = String(remainingSec % 60).padStart(2, '0');

  return (
    <div className="fixed left-0 right-0 bottom-[calc(68px+var(--safe-bottom))] z-40 px-3 pointer-events-none">
      <div
        className={`pointer-events-auto mx-auto max-w-md rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden transition-colors ${
          isDone
            ? 'bg-[#122618]/95 border-accent-green/40'
            : 'bg-[#1C1C1E]/95 border-white/10'
        }`}
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {isDone ? (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-green/20 text-accent-green">
                <Check className="h-4 w-4" strokeWidth={2.5} />
              </div>
            ) : (
              <span className="text-[22px] font-semibold tracking-tight text-white tabular-nums">
                {mins}:{secs}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-white truncate">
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
                onToggleSound();
              }}
              aria-label={soundEnabled ? 'Ton aus' : 'Ton an'}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-2 text-ink-secondary active:bg-surface-3"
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
                  className="h-8 px-2.5 rounded-xl bg-surface-2 text-[12px] font-medium text-white tabular-nums active:bg-surface-3"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onAdjustSeconds(15);
                  }}
                  className="h-8 px-2.5 rounded-xl bg-surface-2 text-[12px] font-medium text-white tabular-nums active:bg-surface-3"
                >
                  +15s
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Timer schließen"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-2 text-ink-secondary active:bg-surface-3"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="h-[3px] w-full bg-white/[0.06]">
          <div
            className={`h-full transition-all duration-200 ${
              isDone ? 'bg-accent-green w-full' : 'bg-accent-blue'
            }`}
            style={isDone ? undefined : { width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
