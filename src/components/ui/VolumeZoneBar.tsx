import React, { useEffect, useState } from 'react';

interface VolumeZoneBarProps {
  label: string;
  completedSets: number;
  targetSets: number;
  delayMs?: number;
}

export const VolumeZoneBar: React.FC<VolumeZoneBarProps> = ({
  label,
  completedSets,
  targetSets,
  delayMs = 0,
}) => {
  const rawPct = Math.round(
    (completedSets / Math.max(1, targetSets)) * 100,
  );
  const clampedPct = Math.min(100, Math.max(0, rawPct));
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAnimatedPct(clampedPct);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [clampedPct, delayMs]);

  const zone =
    rawPct >= 80
      ? { text: 'Zielbereich', cls: 'text-accent-green' }
      : rawPct >= 40
        ? { text: 'Aufbau', cls: 'text-accent-blue' }
        : rawPct > 0
          ? { text: 'Start', cls: 'text-accent-amber' }
          : { text: 'Offen', cls: 'text-accent-red/85' };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="text-white/95 font-medium truncate">{label}</span>
        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span className={`text-[11px] font-semibold ${zone.cls}`}>
            {zone.text}
          </span>
          <span className="text-ink-secondary">
            <span className={rawPct >= 80 ? 'text-accent-green font-semibold' : 'text-white'}>
              {completedSets}
            </span>{' '}
            / {targetSets}
          </span>
        </div>
      </div>

      {/* Red -> Amber -> Blue -> Emerald Green progressive zone bar */}
      <div className="relative h-2 w-full rounded-full bg-surface-2 overflow-hidden">
        {/* Faint background guide showing zone colors */}
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            background:
              'linear-gradient(90deg, #FF453A 0%, #FF9F0A 32%, #0A84FF 62%, #30D158 92%)',
          }}
        />

        {/* Animated liquid fill clipped cleanly to progress */}
        <div
          className="relative h-full rounded-full overflow-hidden"
          style={{
            width: `${animatedPct > 0 ? Math.max(5, animatedPct) : 0}%`,
            transition: 'width 680ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width:
                animatedPct > 0
                  ? `${(100 / Math.max(5, animatedPct)) * 100}%`
                  : '100%',
              background:
                'linear-gradient(90deg, #FF453A 0%, #FF9F0A 30%, #0A84FF 60%, #30D158 88%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
