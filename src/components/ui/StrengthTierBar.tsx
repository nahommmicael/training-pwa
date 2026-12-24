import React, { useEffect, useState } from 'react';
import { STRENGTH_TIERS, type StrengthLevelResult } from '../../engine/standards';
import { localizeTierLabel, useI18n } from '../../i18n';

interface StrengthTierBarProps {
  level: StrengthLevelResult;
  compact?: boolean;
  highlightShimmer?: boolean;
}

export const StrengthTierBar: React.FC<StrengthTierBarProps> = ({
  level,
  compact = false,
  highlightShimmer = false,
}) => {
  const { language } = useI18n();
  const isEn = language === 'en';
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setAnimatedPct(Math.min(98, Math.max(3, level.progressPct)));
    });
    return () => window.cancelAnimationFrame(id);
  }, [level.progressPct]);

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-tight ${level.tier.bgClass} ${level.tier.textClass} ${
            highlightShimmer ? 'shimmer-badge' : ''
          }`}
        >
          {localizeTierLabel(level.tier.label, language)}
        </span>
        <span className="min-w-0 text-right text-[11px] font-medium text-ink-secondary truncate tabular-nums">
          {isEn && level.nextTier && level.deltaWeightKg !== null
            ? `+${level.deltaWeightKg} kg to ${localizeTierLabel(level.nextTier.label, language)}`
            : isEn && !level.nextTier
              ? 'Top tier'
              : level.distanceText}
        </span>
      </div>

      {/* Multi-tier gradient track with glowing animated marker */}
      <div className="relative h-2 w-full rounded-full bg-surface-2 overflow-visible">
        <div
          className="absolute inset-0 rounded-full opacity-35"
          style={{
            background:
              'linear-gradient(90deg, #636366 0%, #0A84FF 28%, #32ADE6 52%, #30D158 76%, #FFD60A 100%)',
          }}
        />

        {/* Active filled portion clipped cleanly */}
        <div
          className="absolute inset-y-0 left-0 rounded-full overflow-hidden"
          style={{
            width: `${animatedPct}%`,
            transition: 'width 620ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: animatedPct > 0 ? `${(100 / animatedPct) * 100}%` : '100%',
              background:
                'linear-gradient(90deg, #8E8E93 0%, #0A84FF 28%, #32ADE6 52%, #30D158 76%, #FFD60A 100%)',
            }}
          />
        </div>

        {/* Subtle 5-tier tick marks */}
        {[20, 40, 60, 80].map((mark) => (
          <div
            key={mark}
            className="absolute top-0 bottom-0 w-[1.5px] bg-black/75"
            style={{ left: `${mark}%` }}
          />
        ))}

        {/* Glowing animated position dot */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-black"
          style={{
            left: `${animatedPct}%`,
            backgroundColor: level.tier.color,
            boxShadow: `0 0 10px ${level.tier.color}`,
            transition:
              'left 620ms cubic-bezier(0.22, 1, 0.36, 1), background-color 300ms ease',
          }}
        />
      </div>

      {!compact && (
        <div className="grid grid-cols-5 gap-1 text-[10px] text-ink-tertiary pt-0.5">
          {STRENGTH_TIERS.map((t) => {
            const shortEn: Record<string, string> = {
              beginner: 'Base',
              novice: 'Solid',
              intermediate: 'Adv.',
              advanced: 'Strong',
              elite: 'Elite',
            };
            const shortDe: Record<string, string> = {
              beginner: 'Basis',
              novice: 'Normal',
              intermediate: 'Fortg.',
              advanced: 'Stark',
              elite: 'Elite',
            };
            return (
              <span
                key={t.id}
                className={`truncate ${
                  t.index === 0
                    ? 'text-left'
                    : t.index === 4
                      ? 'text-right'
                      : 'text-center'
                } ${t.id === level.tier.id ? 'text-white font-semibold' : ''}`}
              >
                {isEn ? (shortEn[t.id] ?? t.shortLabel) : (shortDe[t.id] ?? t.shortLabel)}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
