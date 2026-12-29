import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Clock3 } from 'lucide-react';
import { haptics } from '../../engine/nativeBridge';
import {
  buildInWorkoutAdjustmentPreview,
  formatDurationRange,
  type ActiveRemainingEstimate,
  type InWorkoutAdjustmentPreview,
  type PersonalPaceCalibration,
} from '../../engine/timeBudget';
import { localizeExerciseName } from '../../i18n';
import type { ActiveWorkout, Exercise } from '../../types/training';
import { ModalSheet } from '../ui/ModalSheet';

interface ActiveTimeRemainingSheetProps {
  open: boolean;
  onClose: () => void;
  active: ActiveWorkout;
  exercisesMap: ReadonlyMap<string, Exercise>;
  calibration: PersonalPaceCalibration;
  remaining: ActiveRemainingEstimate;
  nowMs: number;
  lang: 'de' | 'en';
  onApply: (preview: InWorkoutAdjustmentPreview) => void;
}

const QUICK_REMAINING_OPTIONS = [10, 15, 20, 30] as const;

export const ActiveTimeRemainingSheet: React.FC<ActiveTimeRemainingSheetProps> = ({
  open,
  onClose,
  active,
  exercisesMap,
  calibration,
  remaining,
  nowMs,
  lang,
  onApply,
}) => {
  const isEn = lang === 'en';
  const defaultTargetRemaining = useMemo(() => {
    if (
      active.timeBudget?.targetMinutes !== undefined &&
      remaining.overBudgetMinutes >= 3
    ) {
      return Math.max(5, active.timeBudget.targetMinutes - remaining.elapsedMinutes);
    }
    return null;
  }, [active.timeBudget?.targetMinutes, remaining.overBudgetMinutes, remaining.elapsedMinutes]);

  const [selectedTarget, setSelectedTarget] = useState<number | null>(defaultTargetRemaining);

  useEffect(() => {
    if (open) {
      setSelectedTarget(defaultTargetRemaining);
    }
  }, [open, defaultTargetRemaining]);

  const preview = useMemo<InWorkoutAdjustmentPreview | null>(() => {
    if (selectedTarget === null) return null;
    return buildInWorkoutAdjustmentPreview({
      active,
      targetRemainingMinutes: selectedTarget,
      exercisesMap,
      calibration,
      nowMs,
      lang,
    });
  }, [selectedTarget, active, exercisesMap, calibration, nowMs, lang]);

  const projectedClock = useMemo(() => {
    const endAt = preview
      ? nowMs + preview.projectedRemainingMinutes * 60_000
      : remaining.projectedEndAt;
    const d = new Date(endAt);
    return d.toLocaleTimeString(isEn ? 'en-US' : 'de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [preview, nowMs, remaining.projectedEndAt, isEn]);

  const hasApplicableChanges = Boolean(
    preview && (preview.adjustments.length > 0 || preview.omitUncompletedCardio),
  );

  const handleConfirm = () => {
    if (!preview || !hasApplicableChanges) return;
    haptics.stoneClick();
    onApply(preview);
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={isEn ? 'Remaining time' : 'Restdauer'}
      subtitle={
        isEn
          ? 'Completed sets and warm-ups are never modified.'
          : 'Bereits abgehakte Sätze und Warm-ups bleiben unverändert.'
      }
      footer={
        hasApplicableChanges && preview ? (
          <button
            type="button"
            onClick={handleConfirm}
            className="w-full h-[50px] rounded-full bg-white text-[15px] font-semibold text-black flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Check className="h-4 w-4" strokeWidth={2.4} />
            {isEn
              ? `Apply preview (save ~${preview.savedMinutes} min)`
              : `Änderungen übernehmen (spart ~${preview.savedMinutes} Min.)`}
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4 pb-2">
        {/* Calm Remaining Overview */}
        <div className="rounded-[20px] bg-white/[0.04] border border-white/[0.07] p-3.5 grid grid-cols-3 gap-2 text-center tabular-nums">
          <div>
            <p className="text-[11px] text-ink-secondary">
              {isEn ? 'Elapsed' : 'Vergangen'}
            </p>
            <p className="mt-0.5 text-[16px] font-bold text-white">
              {remaining.elapsedMinutes} {isEn ? 'min' : 'Min.'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-ink-secondary">
              {isEn ? 'Remaining' : 'Noch ca.'}
            </p>
            <p
              className={`mt-0.5 text-[16px] font-bold ${
                remaining.overBudgetMinutes >= 4 ? 'text-status-warn' : 'text-white'
              }`}
            >
              {formatDurationRange(
                preview ? preview.projectedRemainingMin : remaining.remainingMin,
                preview ? preview.projectedRemainingMax : remaining.remainingMax,
                lang,
              )}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-ink-secondary">
              {isEn ? 'Est. finish' : 'Fertig ca.'}
            </p>
            <p className="mt-0.5 text-[16px] font-bold text-white">{projectedClock}</p>
          </div>
        </div>

        {active.timeBudget && (
          <div className="flex items-center justify-between gap-2 px-1 text-[12.5px] text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
              {isEn
                ? `Session budget: ${active.timeBudget.targetMinutes} min`
                : `Zeitbudget: ${active.timeBudget.targetMinutes} Min.`}
            </span>
            {remaining.overBudgetMinutes >= 3 ? (
              <span className="font-semibold text-status-warn tabular-nums">
                +{remaining.overBudgetMinutes} {isEn ? 'min over' : 'Min. drüber'}
              </span>
            ) : (
              <span className="font-medium text-accent-green">
                {isEn ? 'On track' : 'Im Rahmen'}
              </span>
            )}
          </div>
        )}

        {/* Optional Target Remaining Window */}
        <div className="space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-secondary px-0.5">
            {isEn ? 'Need to finish sooner? Preview:' : 'Schneller fertig werden? Vorschau:'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                haptics.selection();
                setSelectedTarget(null);
              }}
              aria-pressed={selectedTarget === null}
              className={`min-h-11 px-3.5 rounded-full text-[13px] font-semibold transition-colors border ${
                selectedTarget === null
                  ? 'bg-white text-black border-transparent'
                  : 'bg-white/[0.06] border-white/[0.08] text-ink-secondary active:bg-white/[0.12]'
              }`}
            >
              {isEn ? 'Keep as is' : 'Wie geplant'}
            </button>
            {QUICK_REMAINING_OPTIONS.filter(
              (mins) => mins < remaining.remainingMinutes + 5,
            ).map((mins) => {
              const activeOpt = selectedTarget === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    haptics.selection();
                    setSelectedTarget(mins);
                  }}
                  aria-pressed={activeOpt}
                  className={`min-h-11 px-3.5 rounded-full text-[13px] font-semibold tabular-nums transition-colors border ${
                    activeOpt
                      ? 'border-transparent'
                      : 'bg-white/[0.06] border-white/[0.08] text-ink-secondary active:bg-white/[0.12]'
                  }`}
                  style={
                    activeOpt
                      ? {
                          backgroundColor: 'rgba(var(--app-action-rgb), 0.24)',
                          borderColor: 'rgba(var(--app-action-rgb), 0.45)',
                          color: 'var(--app-action)',
                        }
                      : undefined
                  }
                >
                  {isEn ? `${mins} min left` : `Noch ${mins} Min.`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Adjustment Preview Details */}
        {preview && (
          <div className="space-y-2.5">
            {preview.conflictReason && (
              <div className="rounded-[18px] bg-status-warn/10 border border-status-warn/25 p-3 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-status-warn shrink-0 mt-0.5" />
                <p className="text-[12.5px] leading-relaxed text-white/90">
                  {preview.conflictReason}
                </p>
              </div>
            )}

            {hasApplicableChanges ? (
              <div className="rounded-[20px] bg-[#1C1C1F] p-3.5 space-y-2">
                <p className="text-[12.5px] font-semibold text-white">
                  {isEn ? 'Suggested changes (open work only)' : 'Vorschlag (nur offene Übungen)'}
                </p>
                <div className="divide-y divide-white/[0.06]">
                  {preview.adjustments.map((adj) => {
                    const ex = exercisesMap.get(adj.exerciseId);
                    const name = localizeExerciseName(
                      adj.exerciseId,
                      ex?.name ?? adj.exerciseId,
                      lang,
                    );
                    const desc =
                      adj.action === 'skip_exercise'
                        ? isEn
                          ? 'Skip today'
                          : 'Heute auslassen'
                        : adj.action === 'trim_sets'
                          ? `${adj.fromSets} → ${adj.toSets} ${adj.toSets === 1 ? (isEn ? 'set' : 'Satz') : (isEn ? 'sets' : 'Sätze')}`
                          : adj.action === 'pair_superset'
                            ? isEn
                              ? 'Pair superset (⇄)'
                              : 'Als Supersatz (⇄)'
                            : `${Math.round(adj.fromRestSec / 60 * 10) / 10} → ${Math.round(adj.toRestSec / 60 * 10) / 10} ${isEn ? 'min rest' : 'Min. Pause'}`;
                    return (
                      <div
                        key={adj.slotId}
                        className="py-2 flex items-center justify-between gap-2 text-[13px]"
                      >
                        <span className="text-white/90 truncate">{name}</span>
                        <span className="shrink-0 text-[12px] text-ink-secondary tabular-nums">
                          {desc}
                        </span>
                      </div>
                    );
                  })}
                  {preview.omitUncompletedCardio && (
                    <div className="py-2 flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-white/90">
                        {isEn ? 'Planned cardio' : 'Geplantes Cardio'}
                      </span>
                      <span className="shrink-0 text-[12px] text-ink-secondary">
                        {isEn ? 'Skip today' : 'Heute auslassen'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-ink-secondary px-1">
                {isEn
                  ? 'Your remaining workout already fits this window.'
                  : 'Deine verbleibende Einheit passt bereits in dieses Zeitfenster.'}
              </p>
            )}
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
