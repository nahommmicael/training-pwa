import React from 'react';
import { Award, CheckCircle2 } from 'lucide-react';
import { formatWeight } from '../../engine/progression';
import type { WorkoutLog } from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';

interface WorkoutSummaryModalProps {
  summary: {
    log: WorkoutLog;
    prs: Array<{ name: string; e1Rm: number; weightKg: number; reps: number }>;
  } | null;
  onClose: () => void;
}

export const WorkoutSummaryModal: React.FC<WorkoutSummaryModalProps> = ({
  summary,
  onClose,
}) => {
  if (!summary) return null;
  const { log, prs } = summary;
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
          <CheckCircle2 className="h-6 w-6" />
          <span className="text-[16px] font-semibold">
            Sauber durchgezogen – Queue automatisch weitergeschaltet.
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">Dauer</p>
            <p className="mt-0.5 text-[18px] font-semibold text-white tabular-nums">
              {minutes} Min.
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">Sätze</p>
            <p className="mt-0.5 text-[18px] font-semibold text-white tabular-nums">
              {log.totalSets}
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3 text-center">
            <p className="text-[11px] text-ink-secondary">Volumen</p>
            <p className="mt-0.5 text-[18px] font-semibold text-white tabular-nums">
              {log.totalVolumeKg.toLocaleString('de-DE')} kg
            </p>
          </div>
        </div>

        {prs.length > 0 && (
          <div className="rounded-2xl border border-accent-green/30 bg-[#122618] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-accent-green">
              <Award className="h-4 w-4" />
              <p className="text-[13px] font-semibold">
                Neue Bestleistungen heute ({prs.length})
              </p>
            </div>
            {prs.map((pr) => (
              <div
                key={pr.name}
                className="flex items-center justify-between text-[13px]"
              >
                <span className="text-white truncate pr-2">{pr.name}</span>
                <span className="shrink-0 font-semibold text-accent-green tabular-nums">
                  {formatWeight(pr.weightKg)} kg × {pr.reps} (e1RM{' '}
                  {formatWeight(pr.e1Rm)})
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-13 py-3.5 rounded-2xl bg-accent-blue text-[16px] font-semibold text-white"
        >
          Fertig
        </button>
      </div>
    </ModalSheet>
  );
};
