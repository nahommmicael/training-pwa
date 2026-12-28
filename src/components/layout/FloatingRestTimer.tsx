import React, { useEffect, useRef, useState } from 'react';
import { Check, Timer, Volume2, VolumeX, X } from 'lucide-react';
import type { RestTimerState } from '../../types/training';
import { playTimerChime, unlockAudio } from '../../engine/hardware';
import { haptics } from '../../engine/nativeBridge';
import { useI18n } from '../../i18n';
import { RestNotificationSoftAsk } from '../ui/NotificationAccessCard';
import type { NotificationAccessController } from '../../engine/useNotificationAccess';

interface FloatingRestTimerProps {
  timer: RestTimerState | null;
  notificationAccess?: NotificationAccessController;
  soundEnabled: boolean;
  soundVolume: number;
  compactBottom?: boolean;
  onAdjustSeconds: (deltaSec: number) => void;
  onDismiss: () => void;
  onToggleSound: () => void;
}

export const FloatingRestTimer: React.FC<FloatingRestTimerProps> = ({
  timer,
  notificationAccess,
  soundEnabled,
  soundVolume,
  compactBottom = false,
  onAdjustSeconds,
  onDismiss,
  onToggleSound,
}) => {
  const { m, language } = useI18n();
  const [remainingSec, setRemainingSec] = useState(0);
  const renderedSecond = useRef(-1);
  const countdownRing = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!timer) {
      setRemainingSec(0);
      renderedSecond.current = -1;
      return;
    }

    let frameId = 0;

    const update = () => {
      const remMs = Math.max(0, timer.endsAt - Date.now());
      const second = Math.ceil(remMs / 1000);
      if (renderedSecond.current !== second) {
        renderedSecond.current = second;
        setRemainingSec(second);
      }
      const ring = countdownRing.current;
      if (ring) {
        const length = 2 * Math.PI * 18.5;
        const ratio = Math.min(1, remMs / Math.max(1000, timer.durationSec * 1000));
        ring.style.strokeDashoffset = String(length * (1 - ratio));
      }
      if (remMs > 0) {
        frameId = window.requestAnimationFrame(update);
      }
    };

    update();
    const onVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
        return;
      }
      window.cancelAnimationFrame(frameId);
      update();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timer]);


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
  const ratio = Math.min(1, Math.max(0, remainingSec * 1000 / totalMs));

  const ringSize = 40;
  const ringStroke = 3;
  const radius = (ringSize - ringStroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const mins = Math.floor(remainingSec / 60);
  const secs = String(remainingSec % 60).padStart(2, '0');

  return (
    <div
      className={`fixed left-0 right-0 z-40 px-3 pointer-events-none transition-[bottom] duration-200 motion-reduce:transition-none ${
        compactBottom
          ? 'bottom-[max(14px,var(--safe-bottom))]'
          : 'bottom-[calc(70px+var(--safe-bottom))]'
      }`}
    >
      <div
        className={`pointer-events-auto mx-auto max-w-md rounded-[22px] overflow-hidden animate-timer-in transition-colors motion-reduce:animate-none motion-reduce:transition-none frosted-bar border shadow-[0_14px_38px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.12)] ${
          isDone
            ? 'bg-[#102416]/90 border-accent-green/30 animate-timer-done motion-reduce:animate-none'
            : 'border-white/[0.11]'
        }`}
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Compact Circular Signal-Green Countdown Ring */}
            <div
              className="relative flex items-center justify-center shrink-0"
              style={{ width: ringSize, height: ringSize }}
            >
              {isDone ? (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-green/20 text-accent-green animate-check-pop motion-reduce:animate-none">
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
                      stroke="rgba(48,209,88,0.18)"
                      strokeWidth={ringStroke}
                    />
                    <circle
                      cx={ringSize / 2}
                      cy={ringSize / 2}
                      r={radius}
                      fill="none"
                      ref={countdownRing}
                      stroke="#30D158"
                      strokeWidth={ringStroke}
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                    />
                  </svg>
                  <Timer
                    className="absolute h-4 w-4 text-accent-green"
                    strokeWidth={2}
                  />
                </>
              )}
            </div>

            <div className="min-w-0">
              {isDone ? (
                <p className="text-[14px] font-semibold text-accent-green truncate">
                  {m.restTimer.doneReady}
                </p>
              ) : (
                <div className="flex items-baseline gap-1.5 min-w-0">
                  <span className="text-[17px] font-bold tracking-tight text-accent-green tabular-nums leading-none">
                    {mins}:{secs}
                  </span>
                  <span className="text-[12px] font-medium text-white/70 truncate">
                    {m.restTimer.pause}
                  </span>
                </div>
              )}
              <p className="text-[11px] text-ink-secondary truncate mt-0.5">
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
              aria-label={soundEnabled ? m.restTimer.soundOff : m.restTimer.soundOn}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-ink-secondary active:bg-white/[0.15]"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>
            {!isDone && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    haptics.detent();
                    onAdjustSeconds(-15);
                  }}
                  className="h-8 px-2.5 rounded-full bg-white/[0.07] border border-white/[0.09] text-[12px] font-medium text-white tabular-nums active:bg-white/[0.16]"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    haptics.detent();
                    onAdjustSeconds(15);
                  }}
                  className="h-8 px-2.5 rounded-full bg-white/[0.07] border border-white/[0.09] text-[12px] font-medium text-white tabular-nums active:bg-white/[0.16]"
                >
                  +15s
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (!isDone) haptics.detent();
                onDismiss();
              }}
              aria-label={m.restTimer.closeTimer}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] border border-white/[0.09] text-ink-secondary active:bg-white/[0.16]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
        {!isDone && notificationAccess && <RestNotificationSoftAsk access={notificationAccess} lang={language} />}
      </div>
    </div>
  );
};