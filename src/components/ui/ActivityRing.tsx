import React, { useEffect, useState } from 'react';

interface ActivityRingProps {
  completed: number;
  target: number;
  size?: number;
}

export const ActivityRing: React.FC<ActivityRingProps> = ({
  completed,
  target,
  size = 56,
}) => {
  const strokeWidth = 5.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.min(1, Math.max(0, completed / Math.max(1, target)));
  const [animatedRatio, setAnimatedRatio] = useState(0);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setAnimatedRatio(ratio);
    });
    return () => window.cancelAnimationFrame(id);
  }, [ratio]);

  const offset = circumference * (1 - animatedRatio);
  const isClosed = target > 0 && completed >= target;
  const ringColor = isClosed ? '#30D158' : 'var(--app-action, #7eb2e8)';
  const trackColor = isClosed
    ? 'rgba(48, 209, 88, 0.14)'
    : 'rgba(var(--app-action-rgb, 126, 178, 232), 0.14)';

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition:
              'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease',
            filter: isClosed
              ? 'drop-shadow(0 0 6px rgba(48, 209, 88, 0.45))'
              : 'drop-shadow(0 0 5px rgba(var(--app-action-rgb, 126, 178, 232), 0.32))',
          }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[13px] font-bold text-white tabular-nums">
          {Math.min(completed, target)}/{target}
        </span>
      </div>
    </div>
  );
};
