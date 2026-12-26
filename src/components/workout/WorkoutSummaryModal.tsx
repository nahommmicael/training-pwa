import React, { useEffect, useState } from 'react';
import { Activity, Award, CheckCircle2, Flame, TrendingUp } from 'lucide-react';
import { formatCardioBrief, formatCardioMetricsInline } from '../../engine/cardio';
import { formatWeight } from '../../engine/progression';
import { getStrengthTierFact } from '../../engine/standards';
import type { WorkoutLog } from '../../types/training';
import { localizeExerciseByName, localizeTemplateText, localizeTierLabel, useI18n } from '../../i18n';
import { ActivityRing } from '../ui/ActivityRing';
import { ModalSheet } from '../ui/ModalSheet';
import { RollingNumber } from '../ui/RollingNumber';
import { SparkleBadge } from '../ui/SparkleBadge';

export interface WorkoutSummaryData {
  log: WorkoutLog;
  prs: Array<{ name: string; e1Rm: number; weightKg: number; reps: number }>;
  comparison: {
    volumeDeltaKg: number | null;
    volumeDeltaPct: number | null;
    newlyGreenMuscles: string[];
  };
  weekCompletedCount: number;
  weekTarget?: number;
  ghostWinsCount: number;
  tierUp?: {
    fromLabel: string;
    toLabel: string;
    tierIndex: number;
  };
}

interface WorkoutSummaryModalProps {
  summary: WorkoutSummaryData | null;
  onClose: () => void;
}

export const WorkoutSummaryModal: React.FC<WorkoutSummaryModalProps> = ({
  summary,
  onClose,
}) => {
  const { m, language, locale } = useI18n();
  const [ringCount, setRingCount] = useState(0);

  useEffect(() => {
    if (!summary) return;
    setRingCount(Math.max(0, summary.weekCompletedCount - 1));
    const timer = window.setTimeout(() => {
      setRingCount(summary.weekCompletedCount);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [summary]);

  if (!summary) return null;
  const { log, prs, comparison, ghostWinsCount, tierUp } = summary;
  const weekTarget = Math.max(1, summary.weekTarget ?? 4);
  const minutes = Math.max(1, Math.round(log.durationSec / 60));
  const cardioEntries = log.cardioEntries ?? [];
  const cardioMinutes = cardioEntries.reduce((sum, c) => sum + c.durationMinutes, 0);
  const cardioLoad = cardioEntries.reduce((sum, c) => sum + c.estimatedLoad, 0);
  const isCardioOnly = log.totalSets === 0 && cardioEntries.length > 0;
  const tierMaterial =
    tierUp &&
    (language === 'en'
      ? ['Basalt', 'Quartz', 'Bronze', 'Silver', 'Gold'][Math.min(4, Math.max(0, tierUp.tierIndex))]
      : ['Basalt', 'Quarz', 'Bronze', 'Silber', 'Gold'][Math.min(4, Math.max(0, tierUp.tierIndex))]);
  const tierAccent =
    tierUp && tierUp.tierIndex >= 4
      ? { bg: 'rgba(242, 196, 92, 0.13)', border: 'rgba(242, 196, 92, 0.34)', text: '#f2cb72' }
      : tierUp && tierUp.tierIndex === 3
        ? { bg: 'rgba(214, 224, 239, 0.13)', border: 'rgba(214, 224, 239, 0.32)', text: '#dce6f4' }
        : tierUp && tierUp.tierIndex === 2
          ? { bg: 'rgba(214, 162, 115, 0.13)', border: 'rgba(214, 162, 115, 0.32)', text: '#dfb388' }
          : { bg: 'rgba(196, 210, 228, 0.11)', border: 'rgba(196, 210, 228, 0.28)', text: '#dce6f2' };

  return (
    <ModalSheet
      open={Boolean(summary)}
      onClose={onClose}
      title={m.summary.title}
      subtitle={localizeTemplateText(log.templateTitle, language)}
    >
      <div className="space-y-4 pb-2">
        {/* Live-closing Weekly Activity Ring */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-black/40 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="animate-check-pop text-accent-green shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[15px] font-semibold text-white">
                {m.summary.greatJob}
              </p>
              <p className="text-[12px] text-ink-secondary">
                {summary.weekCompletedCount >= weekTarget
                  ? language === 'en'
                    ? `Weekly goal ${Math.min(summary.weekCompletedCount, weekTarget)}/${weekTarget} reached`
                    : `Wochenziel ${Math.min(summary.weekCompletedCount, weekTarget)}/${weekTarget} erreicht`
                  : language === 'en'
                    ? `${summary.weekCompletedCount} of ${weekTarget} sessions this week`
                    : `${summary.weekCompletedCount} von ${weekTarget} Einheiten diese Woche`}
              </p>
            </div>
          </div>
          <ActivityRing completed={ringCount} target={weekTarget} size={62} />
        </div>

        {/* Ruhiges Level-Up-Banner (Skulptur-Prestige-Aufstieg) */}
        {tierUp && tierAccent && (
          <div
            className="rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
            style={{
              backgroundColor: tierAccent.bg,
              border: `1px solid ${tierAccent.border}`,
            }}
          >
            <div className="min-w-0">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.12em]"
                style={{ color: tierAccent.text }}
              >
                {language === 'en' ? 'Sculpture upgraded' : 'Neues Kraftlevel'} · {tierMaterial}
              </p>
              <p className="text-[14px] font-semibold text-white mt-0.5 truncate">
                {localizeTierLabel(tierUp.fromLabel, language)} → {localizeTierLabel(tierUp.toLabel, language)}
              </p>
              <p className="text-[12px] text-white/70 mt-0.5">
                {getStrengthTierFact(tierUp.tierIndex, language).headline}
              </p>
            </div>
            <Award className="h-5 w-5 shrink-0" style={{ color: tierAccent.text }} />
          </div>
        )}

        {/* Rolling Numbers Stats */}
        {isCardioOnly ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">{m.summary.duration}</p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={minutes} suffix={` ${m.common.minShort}`} />
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">Cardio</p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={cardioMinutes} suffix={` ${m.common.minShort}`} />
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">
                {language === 'en' ? 'Est. load' : '≈ Belastung'}
              </p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={cardioLoad} />
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">{m.summary.duration}</p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={minutes} suffix={` ${m.common.minShort}`} />
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">
                {log.totalSets === 1 ? m.common.setSingular : m.common.setPlural}
              </p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={log.totalSets} />
              </p>
            </div>
            <div className="rounded-2xl bg-white/[0.06] p-3 text-center">
              <p className="text-[11px] text-ink-secondary">{m.summary.volume}</p>
              <p className="mt-0.5 text-[18px] font-semibold text-white">
                <RollingNumber value={log.totalVolumeKg} suffix=" kg" />
              </p>
            </div>
          </div>
        )}

        {/* Cardio finisher summary (kept separate from strength volume) */}
        {cardioEntries.length > 0 && (
          <div className="rounded-2xl bg-white/[0.045] border border-white/[0.08] px-3.5 py-2.5 space-y-1.5">
            <p className="text-[11.5px] font-semibold text-ink-secondary inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
              {language === 'en' ? 'Cardio · separate from strength' : 'Cardio · getrennt vom Kraft-Volumen'}
            </p>
            {cardioEntries.map((ce) => {
              const details = formatCardioMetricsInline(ce.metrics, language);
              return (
                <div key={ce.id} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-white truncate">
                    {formatCardioBrief(ce, language)}
                    {details ? ` · ${details}` : ''}
                  </span>
                  <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                    ≈ {ce.estimatedLoad}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Ghost-Pacer wins */}
        {ghostWinsCount > 0 && (
          <div className="rounded-2xl bg-accent-green/12 px-3.5 py-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-white">
              <Flame className="h-4 w-4 text-accent-green" />
              {m.summary.ghostDuel}
            </span>
            <span className="text-[13px] font-semibold text-accent-green tabular-nums">
              {ghostWinsCount}{' '}
              {ghostWinsCount === 1 ? m.common.setSingular : m.common.setPlural}{' '}
              {m.summary.stronger}
            </span>
          </div>
        )}

        {/* Comparison vs Previous Identical Session */}
        {comparison.volumeDeltaKg !== null && comparison.volumeDeltaPct !== null && (
          <div
            className={`rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 ${
              comparison.volumeDeltaKg >= 0
                ? 'bg-accent-blue/12'
                : 'bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <TrendingUp
                className={`h-4 w-4 shrink-0 ${
                  comparison.volumeDeltaKg >= 0
                    ? 'text-accent-blue'
                    : 'text-ink-secondary'
                }`}
              />
              <p className="text-[13px] font-medium text-white truncate">
                {m.summary.vsLast} {localizeTemplateText(log.templateTitle.split('·')[0].trim(), language)}
              </p>
            </div>
            <span
              className={`shrink-0 text-[13px] font-semibold tabular-nums ${
                comparison.volumeDeltaKg >= 0
                  ? 'text-accent-green'
                  : 'text-ink-secondary'
              }`}
            >
              {comparison.volumeDeltaKg >= 0 ? '+' : ''}
              {comparison.volumeDeltaKg.toLocaleString(locale)} kg (
              {comparison.volumeDeltaPct >= 0 ? '+' : ''}
              {comparison.volumeDeltaPct} %)
            </span>
          </div>
        )}

        {/* Newly green weekly volume muscle groups */}
        {comparison.newlyGreenMuscles.length > 0 && (
          <div className="rounded-2xl bg-[#112316] px-3.5 py-3 space-y-1.5">
            <p className="text-[12px] font-semibold text-accent-green">
              {m.summary.newlyGreen}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {comparison.newlyGreenMuscles.map((muscle) => (
                <SparkleBadge key={muscle}>
                  <span className="shimmer-badge rounded-full bg-accent-green/15 px-2.5 py-0.5 text-[12px] font-medium text-accent-green">
                    {muscle}
                  </span>
                </SparkleBadge>
              ))}
            </div>
          </div>
        )}

        {/* PR Badges with Award Sparkles */}
        {prs.length > 0 && (
          <div className="rounded-2xl bg-[#122618] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-accent-green">
              <Award className="h-4 w-4" />
              <p className="text-[13px] font-semibold">
                {m.summary.newPrs} ({prs.length})
              </p>
            </div>
            {prs.map((pr) => (
              <div
                key={pr.name}
                className="flex items-center justify-between text-[13px] gap-2"
              >
                <span className="text-white truncate">
                  {localizeExerciseByName(pr.name, language)}
                </span>
                <SparkleBadge>
                  <span className="shimmer-badge shrink-0 rounded-full bg-accent-green/15 px-2.5 py-0.5 text-[12px] font-semibold text-accent-green tabular-nums">
                    {formatWeight(pr.weightKg)} kg × {pr.reps}
                  </span>
                </SparkleBadge>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-[52px] rounded-full bg-white text-[16px] font-semibold text-black active:scale-[0.98] transition-transform"
        >
          {m.common.done}
        </button>
      </div>
    </ModalSheet>
  );
};
