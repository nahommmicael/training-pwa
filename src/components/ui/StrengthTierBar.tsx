import React, { useEffect, useState } from 'react';
import {
  STRENGTH_TIERS,
  type StrengthLevelResult,
  type StrengthTierMeta,
} from '../../engine/standards';
import { localizeTierLabel, useI18n } from '../../i18n';

export const MATERIAL_TIER_GRADIENT =
  'linear-gradient(90deg, #8e95a0 0%, #b6c2d4 28%, #cf9f72 52%, #d6e0ef 76%, #e8c97a 100%)';

export const MATERIAL_TIER_TRACK_GRADIENT =
  'linear-gradient(90deg, #6e747e 0%, #b6c2d4 28%, #cf9f72 52%, #d6e0ef 76%, #e8c97a 100%)';

export const StrengthTierPill: React.FC<{
  tier: StrengthTierMeta;
  label?: string;
  highlightShimmer?: boolean;
  size?: 'xs' | 'sm';
}> = ({ tier, label, highlightShimmer = false, size = 'sm' }) => {
  const { language } = useI18n();
  const displayLabel = label ?? localizeTierLabel(tier.label, language);
  const dotSize = size === 'xs' ? 5 : 5.5;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold tracking-tight ${
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${highlightShimmer ? 'shimmer-badge' : ''}`}
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.045)',
        color: 'rgba(255, 255, 255, 0.88)',
        border: `1px solid ${tier.borderColor}`,
      }}
    >
      <i
        aria-hidden="true"
        className="rounded-full shrink-0"
        style={{
          width: dotSize,
          height: dotSize,
          backgroundColor: tier.color,
          boxShadow: tier.index > 0 ? `0 0 6px ${tier.color}80` : undefined,
        }}
      />
      <span>{displayLabel}</span>
    </span>
  );
};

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
        <StrengthTierPill
          tier={level.tier}
          highlightShimmer={highlightShimmer}
        />
        <span className="min-w-0 text-right text-[11px] font-medium text-ink-secondary truncate tabular-nums">
          {isEn && level.nextTier && level.deltaWeightKg !== null
            ? `+${level.deltaWeightKg} kg to ${localizeTierLabel(level.nextTier.label, language)}`
            : isEn && !level.nextTier
              ? 'Top tier'
              : level.distanceText}
        </span>
      </div>

      {/* Multi-tier material gradient track with calm animated marker */}
      <div className="relative h-2 w-full rounded-full bg-surface-2 overflow-visible">
        <div
          className="absolute inset-0 rounded-full opacity-25"
          style={{
            background: MATERIAL_TIER_TRACK_GRADIENT,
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
              background: MATERIAL_TIER_GRADIENT,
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

        {/* Calm animated material position dot */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-black"
          style={{
            left: `${animatedPct}%`,
            backgroundColor: level.tier.color,
            boxShadow: `0 0 8px ${level.tier.color}88`,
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
              average: 'Solid',
              intermediate: 'Interm.',
              athletic: 'Strong',
              elite: 'Elite',
            };
            const shortDe: Record<string, string> = {
              beginner: 'Basis',
              average: 'Normal',
              intermediate: 'Fortg.',
              athletic: 'Stark',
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
