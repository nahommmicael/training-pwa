import React from 'react';
import { Award, CheckCircle2, TrendingUp } from 'lucide-react';
import { formatWeight } from '../../engine/progression';
import type { WorkoutLog } from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';
import { RollingNumber } from '../ui/RollingNumber';

export interface WorkoutSummaryData {
  log: WorkoutLog;
  prs: Array<{ name: string; e1Rm: number; weightKg: number; reps: number }>;
  comparison: {
    volumeDeltaKg: number | null;
    volumeDeltaPct: number | null;
    newlyGreenMuscles: string[];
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
  if (!summary) return null;
  const { log, prs, comparison } = summary;
  const minutes = Math.max(1, Math.round(log.durationSec / 60));

  return (
    <ModalSheet
      open={Boolean(summary)}
      onClose={onClose}
      title="Einheit abgeschlossen"
      subtitle={log.templateTitle}
    >
      <div className="space-y-4 pb-2">
        <div className="flex items-center gap-2.5 text-accent-green">
          <div className="animate-check-pop">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <span className="text-[15px] font-semibold">
            Sauber durchgezogen – nächste Einheit steht bereit.
          </span>
        </div>

        {/* #13 Rolling Numbers Stats */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">Dauer</p>
            <p className="mt-0.5 text-[18px] font-semibold text-white">
              <RollingNumber value={minutes} suffix=" Min." />
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">
              {log.totalSets === 1 ? 'Satz' : 'Sätze'}
            </p>
            <p className="mt-0.5 text-[18px] font-semibold text-white">
              <RollingNumber value={log.totalSets} />
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">Volumen</p>
            <p className="mt-0.5 text-[18px] font-semibold text-white">
              <RollingNumber value={log.totalVolumeKg} suffix=" kg" />
            </p>
          </div>
        </div>

        {/* #10 Comparison vs Previous Identical Session */}
        {comparison.volumeDeltaKg !== null && comparison.volumeDeltaPct !== null && (
          <div
            className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2 ${
              comparison.volumeDeltaKg >= 0
                ? 'border-accent-blue/30 bg-accent-blue/10'
                : 'border-white/[0.08] bg-surface-2/80'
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
                Vergleich zur letzten {log.templateTitle.split('·')[0].trim()}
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
              {comparison.volumeDeltaKg.toLocaleString('de-DE')} kg (
              {comparison.volumeDeltaPct >= 0 ? '+' : ''}
              {comparison.volumeDeltaPct} %)
            </span>
          </div>
        )}

        {/* #10 Newly green weekly volume muscle groups */}
        {comparison.newlyGreenMuscles.length > 0 && (
          <div className="rounded-2xl border border-accent-green/30 bg-[#112316] px-3.5 py-3 space-y-1.5">
            <p className="text-[12px] font-semibold text-accent-green">
              Wochenziel jetzt im grünen Bereich
            </p>
            <div className="flex flex-wrap gap-1.5">
              {comparison.newlyGreenMuscles.map((muscle) => (
                <span
                  key={muscle}
                  className="shimmer-badge rounded-full bg-accent-green/15 px-2.5 py-0.5 text-[12px] font-medium text-accent-green"
                >
                  {muscle}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* #17 PR Badges with metallic shimmer */}
        {prs.length > 0 && (
          <div className="rounded-2xl border border-accent-green/35 bg-[#122618] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-accent-green">
              <Award className="h-4 w-4" />
              <p className="text-[13px] font-semibold">
                Neue Bestleistungen heute ({prs.length})
              </p>
            </div>
            {prs.map((pr) => (
              <div
                key={pr.name}
                className="flex items-center justify-between text-[13px] gap-2"
              >
                <span className="text-white truncate">{pr.name}</span>
                <span className="shimmer-badge shrink-0 rounded-full bg-accent-green/15 px-2.5 py-0.5 text-[12px] font-semibold text-accent-green tabular-nums">
                  {formatWeight(pr.weightKg)} kg × {pr.reps}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-13 py-3.5 rounded-2xl bg-accent-blue text-[16px] font-semibold text-white active:scale-[0.98] transition-transform"
        >
          Fertig
        </button>
      </div>
    </ModalSheet>
  );
};
